//! Canonical bytes, hashes and domain tags (formats v1, Merkle tags in `merkle.rs`).
use serde_json::Value;
use sha3::{Digest, Sha3_384};
use unicode_normalization::is_nfc;

pub const TAG_PIECE: &str = "IBF_PIECE_v1";
pub const TAG_GATED: &str = "IBF_GATED_PIECE_v1";
pub const TAG_MANIFEST: &str = "IBF_MANIFEST_v1";
pub const TAG_RELEASE: &str = "IBF_RELEASE_v1";
pub const TAG_EDITION: &str = "IBF_EDITION_v1";
pub const TAG_KEY_ROTATE: &str = "IBF_KEYROTATE_v1";
pub const TAG_KEY_REVOKE: &str = "IBF_KEYREVOKE_v1";

/// Parse JSON strictly: duplicate object keys, invalid UTF-8 and invalid or lone UTF-16 escapes are
/// refused. (Numbers are checked later, when the value is canonicalised: integer tokens only.)
pub fn parse_strict(bytes: &[u8]) -> Result<Value, String> {
    use serde::de::Deserialize;
    let mut de = serde_json::Deserializer::from_slice(bytes);
    let v = Strict::deserialize(&mut de).map_err(|e| e.to_string())?;
    de.end().map_err(|e| e.to_string())?;
    Ok(v.0)
}

struct Strict(Value);

impl<'de> serde::Deserialize<'de> for Strict {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        use serde::de::{MapAccess, SeqAccess, Visitor};
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Strict;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("any JSON value")
            }
            fn visit_unit<E>(self) -> Result<Strict, E> {
                Ok(Strict(Value::Null))
            }
            fn visit_bool<E>(self, b: bool) -> Result<Strict, E> {
                Ok(Strict(Value::Bool(b)))
            }
            fn visit_i64<E>(self, n: i64) -> Result<Strict, E> {
                Ok(Strict(Value::from(n)))
            }
            fn visit_u64<E>(self, n: u64) -> Result<Strict, E> {
                Ok(Strict(Value::from(n)))
            }
            fn visit_f64<E>(self, n: f64) -> Result<Strict, E> {
                Ok(Strict(serde_json::Number::from_f64(n).map(Value::Number).unwrap_or(Value::Null)))
            }
            fn visit_str<E>(self, s: &str) -> Result<Strict, E> {
                Ok(Strict(Value::String(s.to_string())))
            }
            fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Strict, A::Error> {
                let mut v = Vec::new();
                while let Some(x) = a.next_element::<Strict>()? {
                    v.push(x.0);
                }
                Ok(Strict(Value::Array(v)))
            }
            fn visit_map<A: MapAccess<'de>>(self, mut a: A) -> Result<Strict, A::Error> {
                let mut m = serde_json::Map::new();
                while let Some((k, v)) = a.next_entry::<String, Strict>()? {
                    if m.insert(k.clone(), v.0).is_some() {
                        return Err(serde::de::Error::custom(format!("duplicate object key {k:?}")));
                    }
                }
                Ok(Strict(Value::Object(m)))
            }
        }
        d.deserialize_any(V)
    }
}

/// SHA3-384, lowercase hex.
pub fn sha3_hex(bytes: &[u8]) -> String {
    hex::encode(Sha3_384::digest(bytes))
}

pub fn sha3_raw(bytes: &[u8]) -> Vec<u8> {
    Sha3_384::digest(bytes).to_vec()
}

pub fn is_hex96(s: &str) -> bool {
    s.len() == 96 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

const MAX_INT: i64 = (1i64 << 53) - 1;

/// Text rule (spec B2): Unicode NFC and none of: C0 or C1 controls (U+0000-001F, U+007F-009F), bidi
/// override or isolate (U+202A-202E, U+2066-2069, U+200E, U+200F), zero-width space, word joiner or
/// invisible operator (U+200B, U+2060-2064), byte-order mark (U+FEFF), tag characters (U+E0000-E007F).
/// U+200C and U+200D are allowed. Never normalises. NOT checked here: "unassigned code point" (needs a
/// Unicode table the checker pins; reported as a limit in the docs).
pub fn check_text(s: &str) -> Result<(), String> {
    if !is_nfc(s) {
        return Err("text is not Unicode NFC (refused, never normalised)".into());
    }
    let banned = |c: char| {
        let u = c as u32;
        u < 0x20
            || (0x7F..=0x9F).contains(&u)
            || (0x202A..=0x202E).contains(&u)
            || (0x2066..=0x2069).contains(&u)
            || u == 0x200E
            || u == 0x200F
            || u == 0x200B
            || (0x2060..=0x2064).contains(&u)
            || u == 0xFEFF
            || (0xE0000..=0xE007F).contains(&u)
    };
    if let Some(c) = s.chars().find(|c| banned(*c)) {
        return Err(format!("text holds a character the format bans (B2): U+{:04X}", c as u32));
    }
    Ok(())
}

/// JCS (RFC 8785) over the IBF subset: objects, arrays, strings, integers within +/-(2^53-1),
/// booleans. No floats, no null. Keys must be ASCII. Strings must already be NFC with no controls.
pub fn jcs(v: &Value) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    write_value(v, &mut out)?;
    Ok(out)
}

fn write_str(s: &str, out: &mut Vec<u8>) {
    out.push(b'"');
    for c in s.chars() {
        match c {
            '"' => out.extend_from_slice(b"\\\""),
            '\\' => out.extend_from_slice(b"\\\\"),
            '\u{8}' => out.extend_from_slice(b"\\b"),
            '\u{9}' => out.extend_from_slice(b"\\t"),
            '\u{a}' => out.extend_from_slice(b"\\n"),
            '\u{c}' => out.extend_from_slice(b"\\f"),
            '\u{d}' => out.extend_from_slice(b"\\r"),
            c if (c as u32) < 0x20 => out.extend_from_slice(format!("\\u{:04x}", c as u32).as_bytes()),
            c => {
                let mut buf = [0u8; 4];
                out.extend_from_slice(c.encode_utf8(&mut buf).as_bytes());
            }
        }
    }
    out.push(b'"');
}

fn write_value(v: &Value, out: &mut Vec<u8>) -> Result<(), String> {
    match v {
        Value::Null => Err("null is not allowed (an absent value is the empty string)".into()),
        Value::Bool(b) => {
            out.extend_from_slice(if *b { b"true" } else { b"false" });
            Ok(())
        }
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                if i.abs() > MAX_INT {
                    return Err("integer outside +/-(2^53-1)".into());
                }
                out.extend_from_slice(i.to_string().as_bytes());
                Ok(())
            } else if let Some(u) = n.as_u64() {
                if u > MAX_INT as u64 {
                    return Err("integer outside +/-(2^53-1)".into());
                }
                out.extend_from_slice(u.to_string().as_bytes());
                Ok(())
            } else {
                Err("floats are not allowed".into())
            }
        }
        Value::String(s) => {
            check_text(s)?;
            write_str(s, out);
            Ok(())
        }
        Value::Array(a) => {
            out.push(b'[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(b',');
                }
                write_value(x, out)?;
            }
            out.push(b']');
            Ok(())
        }
        Value::Object(m) => {
            let mut keys: Vec<&String> = m.keys().collect();
            keys.sort_by(|a, b| a.as_bytes().cmp(b.as_bytes()));
            out.push(b'{');
            for (i, k) in keys.iter().enumerate() {
                if !k.is_ascii() {
                    return Err("object keys must be ASCII".into());
                }
                if i > 0 {
                    out.push(b',');
                }
                write_str(k, out);
                out.push(b':');
                write_value(&m[*k], out)?;
            }
            out.push(b'}');
            Ok(())
        }
    }
}

/// `SHA3-384(tag || JCS(v))`, lowercase hex.
pub fn tagged_hash(tag: &str, v: &Value) -> Result<String, String> {
    let mut b = tag.as_bytes().to_vec();
    b.extend(jcs(v)?);
    Ok(sha3_hex(&b))
}

/// Public piece hash `h`.
pub fn piece_hash(piece: &Value) -> Result<String, String> {
    tagged_hash(TAG_PIECE, piece)
}

/// Gated commitment `g = SHA3-384("IBF_GATED_PIECE_v1" || salt || JCS(piece))`.
pub fn gated_commitment(piece: &Value, salt: &[u8]) -> Result<String, String> {
    if salt.len() != 32 {
        return Err("salt must be 32 bytes".into());
    }
    let mut b = TAG_GATED.as_bytes().to_vec();
    b.extend_from_slice(salt);
    b.extend(jcs(piece)?);
    Ok(sha3_hex(&b))
}

pub fn manifest_hash(m: &Value) -> Result<String, String> {
    tagged_hash(TAG_MANIFEST, m)
}
pub fn release_digest(r: &Value) -> Result<String, String> {
    tagged_hash(TAG_RELEASE, r)
}
pub fn edition_hash(e: &Value) -> Result<String, String> {
    tagged_hash(TAG_EDITION, e)
}
