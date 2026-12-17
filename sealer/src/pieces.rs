//! Read a package's book.json and pieces/, and build the sealed form of each piece.
use crate::canon::{check_text, is_hex96, sha3_hex};
use crate::ids::{is_collection, is_release_tag, parse_piece_id, PieceKind};
use crate::pkg::{safe_rel_path, Package};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fmt;

/// A failed rule: the rule id, the piece id it concerns ("-" when none) and a plain message.
#[derive(Debug, Clone)]
pub struct Fail {
    pub rule: &'static str,
    pub piece: String,
    pub msg: String,
}

impl Fail {
    pub fn new(rule: &'static str, piece: impl Into<String>, msg: impl Into<String>) -> Fail {
        Fail { rule, piece: piece.into(), msg: msg.into() }
    }
}

impl fmt::Display for Fail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} [{}] {}", self.rule, self.piece, self.msg)
    }
}

pub type R<T> = Result<T, Fail>;

pub fn parse_json(bytes: &[u8], what: &str, rule: &'static str) -> R<Value> {
    crate::canon::parse_strict(bytes).map_err(|e| Fail::new(rule, "-", format!("{what} is not valid JSON: {e}")))
}

pub fn str_field<'a>(v: &'a Value, k: &str) -> Option<&'a str> {
    v.get(k).and_then(|x| x.as_str())
}

/// Read and check book.json (the fields the seal relies on).
pub fn load_book(pkg: &Package) -> R<Value> {
    let b = pkg.read("book.json").ok_or_else(|| Fail::new("S0", "-", "book.json is missing"))?;
    let book = parse_json(&b, "book.json", "S0")?;
    let coll = str_field(&book, "collection").unwrap_or("");
    if !is_collection(coll) {
        return Err(Fail::new("S0", "-", "book.json collection is not a valid collection id"));
    }
    if !is_release_tag(str_field(&book, "release").unwrap_or("")) {
        return Err(Fail::new("S0", "-", "book.json release is not a valid release tag"));
    }
    match str_field(&book, "text_basis") {
        Some("as-printed") | Some("corrected") => {}
        _ => return Err(Fail::new("S0", "-", "book.json text_basis must be as-printed or corrected")),
    }
    Ok(book)
}

fn image_path_for(images: &Value, leaf: &str) -> Option<String> {
    images.get("leaves")?.get(leaf)?.get("file")?.as_str().map(|s| s.to_string())
}

/// Build the sealed form of one record. `image` overrides the record's own image hash and size.
pub fn sealed_piece(rec: &Value, collection: &str, image: Option<(String, u64)>, text_only: bool) -> Result<Value, String> {
    let id = str_field(rec, "id").ok_or("record has no id")?;
    let pid = parse_piece_id(id).ok_or("id does not follow the id grammar")?;
    if pid.collection != collection {
        return Err(format!("id is not in collection {collection}"));
    }
    match str_field(rec, "kind") {
        Some("line") => {
            if pid.kind != PieceKind::Line {
                return Err("a line record needs a line id".into());
            }
            let zone = str_field(rec, "zone").ok_or("line has no zone")?;
            let text = rec.get("text").and_then(|t| t.as_str()).ok_or("line has no text")?;
            if zone.len() != 1 || !"rtfchp".contains(zone) || !pid.line.unwrap().starts_with(zone) {
                return Err("line zone does not match its id".into());
            }
            check_text(text)?;
            Ok(json!({"id": id, "kind": "line", "zone": zone, "text": text}))
        }
        Some("leaf") => {
            if pid.kind != PieceKind::Leaf {
                return Err("a leaf record needs a leaf id".into());
            }
            let pp = rec.get("printed_page").and_then(|t| t.as_str()).ok_or("leaf has no printed_page")?;
            check_text(pp)?;
            if text_only {
                // profile text-book/1 (B7t): no image of any kind; the sealed leaf is {id, kind, printed_page}
                for k in ["image", "width", "height", "box"] {
                    if rec.get(k).is_some() {
                        return Err(format!("a text-book/1 leaf must not carry {k:?} (B7t)"));
                    }
                }
                return Ok(json!({"id": id, "kind": "leaf", "printed_page": pp}));
            }
            let im = rec.get("image").ok_or("leaf has no image")?;
            let mt = str_field(im, "media_type").ok_or("image has no media_type")?;
            if !["image/webp", "image/png", "image/jpeg"].contains(&mt) {
                return Err("image media_type is not one of webp, png, jpeg".into());
            }
            let (sha, bytes) = match image {
                Some(x) => x,
                None => (
                    str_field(im, "sha3_384").ok_or("image has no sha3_384")?.to_string(),
                    im.get("bytes").and_then(|b| b.as_u64()).ok_or("image has no bytes")?,
                ),
            };
            if !is_hex96(&sha) || bytes == 0 {
                return Err("image hash must be 96 lowercase hex characters and bytes must be above 0".into());
            }
            let src = match im.get("source_sha256") {
                None => "",
                Some(Value::String(x)) => x.as_str(),
                Some(_) => return Err("source_sha256 must be a string".into()),
            };
            if !src.is_empty() && !(src.len() == 64 && src.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))) {
                return Err("source_sha256 must be 64 lowercase hex characters".into());
            }
            Ok(json!({"id": id, "kind": "leaf", "printed_page": pp,
                      "image": {"media_type": mt, "sha3_384": sha, "bytes": bytes, "source_sha256": src}}))
        }
        _ => Err("kind must be leaf or line".into()),
    }
}

/// Load every piece in pieces/*.jsonl as its sealed form, keyed by id. Hashes stored image bytes
/// itself. With `no_media`, a missing media file falls back to the record's own hash (unchecked).
pub fn load_pieces(pkg: &Package, book: &Value, no_media: bool) -> R<BTreeMap<String, Value>> {
    let collection = str_field(book, "collection").unwrap_or("");
    let text_only = match str_field(book, "profile") {
        None | Some("page-image-book/1") => false,
        Some("text-book/1") => true,
        Some(other) => return Err(Fail::new("S0", "-", format!("book.json profile {other:?} is not page-image-book/1 or text-book/1"))),
    };
    if text_only && (pkg.exists("images.json") || !pkg.list("media").is_empty()) {
        return Err(Fail::new("S1", "-", "a text-book/1 package must have no images.json and no media/ (K1)"));
    }
    let images = match pkg.read("images.json") {
        Some(b) => parse_json(&b, "images.json", "S1")?,
        None => Value::Null,
    };
    let mut out: BTreeMap<String, Value> = BTreeMap::new();
    let files: Vec<String> = pkg.list("pieces").into_iter().filter(|f| f.ends_with(".jsonl")).collect();
    if files.is_empty() {
        return Err(Fail::new("S1", "-", "no pieces/*.jsonl files in the package"));
    }
    for f in files {
        let stem = f.trim_start_matches("pieces/").trim_end_matches(".jsonl").to_string();
        let bytes = pkg.read(&f).ok_or_else(|| Fail::new("S1", "-", format!("cannot read {f}")))?;
        let text = std::str::from_utf8(&bytes).map_err(|_| Fail::new("S1", "-", format!("{f} is not UTF-8")))?;
        for line in text.split('\n') {
            if line.trim().is_empty() {
                continue;
            }
            let rec: Value = crate::canon::parse_strict(line.as_bytes()).map_err(|e| Fail::new("S1", "-", format!("{f}: not valid JSON: {e}")))?;
            let id = str_field(&rec, "id").unwrap_or("-").to_string();
            let (pleaf, pkind) = {
                let pid = parse_piece_id(&id).ok_or_else(|| Fail::new("S1", id.clone(), "id does not follow the id grammar"))?;
                (pid.leaf.to_string(), pid.kind)
            };
            if pleaf != stem {
                return Err(Fail::new("S1", id, format!("piece is in {f} but its leaf is {pleaf}")));
            }
            let mut image = None;
            if pkind == PieceKind::Leaf && !text_only {
                let rel = image_path_for(&images, &pleaf);
                let data = match &rel {
                    Some(r) if safe_rel_path(r).is_ok() => pkg.read(r),
                    Some(r) => return Err(Fail::new("S1", id, format!("images.json path {r:?} is not a safe relative path"))),
                    None => None,
                };
                match data {
                    Some(d) => {
                        let sha = sha3_hex(&d);
                        let im = rec.get("image");
                        let rec_sha = im.and_then(|i| str_field(i, "sha3_384")).unwrap_or("");
                        let rec_len = im.and_then(|i| i.get("bytes")).and_then(|b| b.as_u64()).unwrap_or(0);
                        if rec_sha != sha || rec_len != d.len() as u64 {
                            return Err(Fail::new("S1", id, "the stored image bytes do not match the hash and size in the piece record"));
                        }
                        image = Some((sha, d.len() as u64));
                    }
                    None if no_media => {}
                    None => return Err(Fail::new("S1", id, "the image file is missing from the package")),
                }
            }
            let sp = sealed_piece(&rec, collection, image, text_only).map_err(|m| Fail::new("S1", id.clone(), m))?;
            if out.insert(id.clone(), sp).is_some() {
                return Err(Fail::new("S1", id, "duplicate piece id"));
            }
        }
    }
    Ok(out)
}

/// A piece shown in a proof must have EXACTLY the sealed fields and no others (red-team F-11), so a viewer
/// can never show an unsealed field under a PASS.
pub fn check_sealed_shape(p: &Value) -> Result<(), String> {
    let m = p.as_object().ok_or("a proof piece is not an object")?;
    let keys: Vec<&str> = m.keys().map(|k| k.as_str()).collect();
    let want = |ks: &[&str]| -> Result<(), String> {
        let mut a: Vec<&str> = keys.clone();
        let mut b: Vec<&str> = ks.to_vec();
        a.sort();
        b.sort();
        if a == b {
            Ok(())
        } else {
            Err(format!("a proof piece has fields {a:?}, the sealed form has exactly {b:?}"))
        }
    };
    match p.get("kind").and_then(|k| k.as_str()) {
        Some("line") => want(&["id", "kind", "zone", "text"]),
        Some("leaf") => {
            if p.get("image").is_some() {
                want(&["id", "kind", "printed_page", "image"])?;
                let im = p["image"].as_object().ok_or("image is not an object")?;
                let mut ik: Vec<&str> = im.keys().map(|k| k.as_str()).collect();
                ik.sort();
                if ik != ["bytes", "media_type", "sha3_384", "source_sha256"] {
                    return Err("a proof leaf's image has fields other than the sealed form".into());
                }
                Ok(())
            } else {
                want(&["id", "kind", "printed_page"])
            }
        }
        _ => Err("a proof piece has no kind of leaf or line".into()),
    }
}
