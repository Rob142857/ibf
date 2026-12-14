//! Publisher key history (`seal/publisher-key.json`): parsing, checking, trusted-copy comparison.
use crate::ids::is_utc_time;
use crate::keys::{self, CTX_REVOKE, CTX_ROTATE, SIG_ALG};
use crate::pieces::{str_field, Fail, R};
use serde_json::Value;

pub struct Hist {
    pub publisher: String,
    pub pks: Vec<Vec<u8>>,
    pub fps: Vec<String>,
    pub valid_from: Vec<String>,
    pub revoked: Vec<Option<String>>,
}

fn f(m: impl Into<String>) -> Fail {
    Fail::new("S3", "-", m)
}

fn exact(v: &Value, required: &[&str], optional: &[&str], what: &str) -> R<()> {
    let m = v.as_object().ok_or_else(|| f(format!("{what} is not an object")))?;
    for k in required {
        if !m.contains_key(*k) {
            return Err(f(format!("{what} lacks {k}")));
        }
    }
    for k in m.keys() {
        if !required.contains(&k.as_str()) && !optional.contains(&k.as_str()) {
            return Err(f(format!("{what} has an unknown field {k}")));
        }
    }
    Ok(())
}

/// Parse and fully check a history: fingerprints, no repeated key, endorsements, revocations,
/// and that no key was endorsed by a key at or after that key's revocation time.
pub fn parse(kf: &Value) -> R<Hist> {
    exact(kf, &["format", "publisher", "sig_alg", "keys"], &[], "publisher-key.json")?;
    if str_field(kf, "format") != Some("ibf-publisher-key/1") || str_field(kf, "sig_alg") != Some(SIG_ALG) {
        return Err(f("publisher-key.json format or sig_alg is wrong"));
    }
    let publisher = str_field(kf, "publisher").filter(|p| !p.is_empty()).ok_or_else(|| f("publisher-key.json publisher must be a non-empty string"))?.to_string();
    let ks = kf["keys"].as_array().filter(|a| !a.is_empty()).ok_or_else(|| f("publisher-key.json keys must be a non-empty list"))?;
    let mut h = Hist { publisher, pks: vec![], fps: vec![], valid_from: vec![], revoked: vec![None; ks.len()] };
    for (i, k) in ks.iter().enumerate() {
        exact(k, &["fingerprint", "public_key", "valid_from"], &["endorsement", "revocation"], "key entry")?;
        let pk = hex::decode(str_field(k, "public_key").unwrap_or("")).map_err(|_| f("a public_key is not hex"))?;
        let fp = keys::fingerprint(&pk);
        if str_field(k, "fingerprint") != Some(fp.as_str()) {
            return Err(f("a key entry fingerprint is not the SHA3-384 of its public key"));
        }
        if h.pks.contains(&pk) {
            return Err(f(format!("key {} appears twice in the history", &fp[..16])));
        }
        let vf = str_field(k, "valid_from").unwrap_or("");
        if !is_utc_time(vf) {
            return Err(f("a key entry valid_from is not a UTC time"));
        }
        if i > 0 {
            if vf < h.valid_from[i - 1].as_str() {
                return Err(f("valid_from goes backwards in the history"));
            }
            let e = k.get("endorsement").ok_or_else(|| f(format!("key {} has no endorsement by the key before it", &fp[..16])))?;
            exact(e, &["by", "signature"], &[], "endorsement")?;
            if str_field(e, "by") != Some(h.fps[i - 1].as_str()) {
                return Err(f("an endorsement is not by the previous key"));
            }
            let sig = hex::decode(str_field(e, "signature").unwrap_or("")).unwrap_or_default();
            let msg = keys::rotate_message(&h.publisher, &h.fps[i - 1], vf, &pk);
            if !keys::verify(&h.pks[i - 1], CTX_ROTATE, &msg, &sig) {
                return Err(f(format!("the endorsement of key {} does not verify", &fp[..16])));
            }
        } else if k.get("endorsement").is_some() {
            return Err(f("the first key cannot carry an endorsement"));
        }
        h.pks.push(pk);
        h.fps.push(fp);
        h.valid_from.push(vf.to_string());
    }
    for (i, k) in ks.iter().enumerate() {
        if let Some(r) = k.get("revocation") {
            exact(r, &["revoked_at", "signature"], &[], "revocation")?;
            let at = str_field(r, "revoked_at").unwrap_or("");
            if !is_utc_time(at) {
                return Err(f("revoked_at is not a UTC time"));
            }
            let sig = hex::decode(str_field(r, "signature").unwrap_or("")).unwrap_or_default();
            let msg = keys::revoke_message(&h.fps[i], at);
            if !(i..ks.len()).any(|j| keys::verify(&h.pks[j], CTX_REVOKE, &msg, &sig)) {
                return Err(f(format!("the revocation of key {} does not verify", &h.fps[i][..16])));
            }
            h.revoked[i] = Some(at.to_string());
        }
    }
    for i in 1..h.pks.len() {
        if let Some(at) = &h.revoked[i - 1] {
            if h.valid_from[i].as_str() >= at.as_str() {
                return Err(f(format!("key {} was endorsed at or after its endorser was revoked ({at})", &h.fps[i][..16])));
            }
        }
    }
    Ok(h)
}

impl Hist {
    /// True if `self` (the bundle's history) is the same as, or an older prefix of, `trusted`.
    pub fn is_prefix_of(&self, trusted: &Hist) -> bool {
        self.publisher == trusted.publisher
            && self.pks.len() <= trusted.pks.len()
            && self.pks.iter().zip(&trusted.pks).all(|(a, b)| a == b)
            && self.valid_from.iter().zip(&trusted.valid_from).all(|(a, b)| a == b)
    }

    /// Index of the newest key whose signature verifies.
    pub fn find_signer(&self, ctx: &[u8], msg: &[u8], sig: &[u8]) -> Option<usize> {
        (0..self.pks.len()).rev().find(|&i| keys::verify(&self.pks[i], ctx, msg, sig))
    }
}
