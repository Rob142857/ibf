//! Key history in `seal/publisher-key.json`: rotation (new key endorsed by the old) and revocation.
use crate::ids::is_utc_time;
use crate::keys::{self, CTX_REVOKE, CTX_ROTATE};
use serde_json::{json, Value};
use std::path::Path;

fn load(dir: &Path) -> Result<Value, String> {
    let b = std::fs::read(dir.join("seal/publisher-key.json")).map_err(|_| "seal/publisher-key.json not found; seal the package first".to_string())?;
    crate::canon::parse_strict(&b).map_err(|e| format!("seal/publisher-key.json: {e}"))
}

fn save(dir: &Path, v: &Value) -> Result<(), String> {
    std::fs::write(dir.join("seal/publisher-key.json"), crate::seal::pretty(v)).map_err(|e| format!("cannot write publisher-key.json: {}", e.kind()))
}

/// Add a new key to the history, endorsed by the current (last) key. Needs both seeds.
pub fn rotate(dir: &Path, old: &[u8; 32], new: &[u8; 32], at: &str) -> Result<String, String> {
    if !is_utc_time(at) {
        return Err("--at must be a UTC time like 2026-12-15T00:00:00Z".into());
    }
    let mut kf = load(dir)?;
    let old_pk = keys::public_key(old);
    let new_pk = keys::public_key(new);
    let publisher = kf["publisher"].as_str().ok_or("publisher-key.json has no publisher")?.to_string();
    let ks = kf["keys"].as_array_mut().ok_or("publisher-key.json has no keys")?;
    if ks.last().and_then(|k| k["public_key"].as_str()) != Some(&hex::encode(&old_pk)) {
        return Err("the old seed is not the current key in the history".into());
    }
    if ks.iter().any(|k| k["public_key"].as_str() == Some(&hex::encode(&new_pk))) {
        return Err("the new key is already in the history".into());
    }
    let last_from = ks.last().and_then(|k| k["valid_from"].as_str()).unwrap_or("").to_string();
    if at < last_from.as_str() {
        return Err("--at is earlier than the current key's valid_from".into());
    }
    let msg = keys::rotate_message(&publisher, &keys::fingerprint(&old_pk), at, &new_pk);
    let sig = keys::sign(old, CTX_ROTATE, &msg)?;
    ks.push(json!({
        "fingerprint": keys::fingerprint(&new_pk),
        "public_key": hex::encode(&new_pk),
        "valid_from": at,
        "endorsement": {"by": keys::fingerprint(&old_pk), "signature": hex::encode(sig)},
    }));
    save(dir, &kf)?;
    Ok(keys::fingerprint(&new_pk))
}

/// Record that the key with fingerprint `target` is revoked from `at`. Signed by the signer's seed,
/// which must be that key or a later key in the history.
pub fn revoke(dir: &Path, signer: &[u8; 32], target: &str, at: &str) -> Result<(), String> {
    if !is_utc_time(at) {
        return Err("--at must be a UTC time like 2026-12-15T00:00:00Z".into());
    }
    let mut kf = load(dir)?;
    let spk = hex::encode(keys::public_key(signer));
    let ks = kf["keys"].as_array_mut().ok_or("publisher-key.json has no keys")?;
    let ti = ks.iter().position(|k| k["fingerprint"].as_str() == Some(target)).ok_or("no key with that fingerprint in the history")?;
    let si = ks.iter().position(|k| k["public_key"].as_str() == Some(&spk)).ok_or("the signing seed is not in the history")?;
    if si < ti {
        return Err("the signing key must be the revoked key or a later key".into());
    }
    let msg = keys::revoke_message(target, at);
    let sig = keys::sign(signer, CTX_REVOKE, &msg)?;
    ks[ti]["revocation"] = json!({"revoked_at": at, "signature": hex::encode(sig)});
    save(dir, &kf)
}
