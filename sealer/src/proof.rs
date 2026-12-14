//! Inclusion proofs for one piece.
use crate::canon::*;
use crate::merkle;
use crate::pieces::*;
use crate::pkg::Package;
use crate::seal::leaves_of;
use serde_json::{json, Value};

pub fn make_proof(pkg: &Package, piece_id: &str) -> R<Value> {
    let get = |rel: &str| pkg.read(rel).ok_or_else(|| Fail::new("P0", "-", format!("{rel} is missing")));
    let manifest = parse_json(&get("seal/manifest.json")?, "manifest", "P0")?;
    let release = parse_json(&get("seal/release.json")?, "release", "P0")?;
    let public = manifest["public"].as_array().ok_or_else(|| Fail::new("P0", "-", "manifest.public missing"))?;
    let idx = public
        .iter()
        .position(|e| str_field(e, "id") == Some(piece_id))
        .ok_or_else(|| Fail::new("P0", piece_id, "not a public piece of this release"))?;
    let gated: Vec<String> = manifest["gated"].as_array().map(|a| a.iter().filter_map(|g| g.as_str().map(String::from)).collect()).unwrap_or_default();
    let leaves = leaves_of(public.iter().map(|e| str_field(e, "h").unwrap_or("").to_string()), &gated);
    let book = load_book(pkg)?;
    let pieces = load_pieces(pkg, &book, true)?;
    let piece = pieces.get(piece_id).ok_or_else(|| Fail::new("P0", piece_id, "the piece is not in the package"))?;
    let h = piece_hash(piece).map_err(|m| Fail::new("P0", piece_id, m))?;
    if Some(h.as_str()) != str_field(&public[idx], "h") {
        return Err(Fail::new("P0", piece_id, "the piece in the package no longer matches the manifest"));
    }
    let siblings = merkle::inclusion_path(&leaves, idx).ok_or_else(|| Fail::new("P0", piece_id, "no proof for this leaf"))?;
    Ok(json!({
        "format": "ibf-proof/1",
        "collection": manifest["collection"],
        "release": manifest["release"],
        "piece_id": piece_id,
        "piece": piece,
        "h": h,
        "leaf_index": idx,
        "leaf_count": leaves.len(),
        "siblings": siblings,
        "release_root": release["release_root"],
    }))
}

/// Check a proof against a release root you trust (taken from a verified release payload, never
/// from the proof file itself).
pub fn check_proof(proof: &Value, trusted_root: &str, expect: Option<(&str, &str)>) -> R<String> {
    let id = str_field(proof, "piece_id").unwrap_or("-").to_string();
    let f = |m: &str| Fail::new("P1", id.clone(), m.to_string());
    if str_field(proof, "format") != Some("ibf-proof/1") {
        return Err(f("format must be ibf-proof/1"));
    }
    if let Some((c, r)) = expect {
        if str_field(proof, "collection") != Some(c) || str_field(proof, "release") != Some(r) {
            return Err(f("the proof is for a different collection or release than the verified one"));
        }
    }
    let piece = proof.get("piece").ok_or_else(|| f("no piece"))?;
    if str_field(piece, "id") != Some(id.as_str()) {
        return Err(f("piece id differs from piece_id"));
    }
    let h = piece_hash(piece).map_err(|m| f(&m))?;
    if str_field(proof, "h") != Some(h.as_str()) {
        return Err(f("recomputed piece hash differs from h"));
    }
    let idx = proof["leaf_index"].as_u64().ok_or_else(|| f("leaf_index missing"))? as usize;
    let count = proof["leaf_count"].as_u64().ok_or_else(|| f("leaf_count missing"))? as usize;
    let sibs: Option<Vec<String>> = proof["siblings"].as_array().map(|a| a.iter().map(|s| s.as_str().unwrap_or("").to_string()).collect());
    let sibs = sibs.ok_or_else(|| f("siblings missing"))?;
    if !merkle::check_inclusion(&h, idx, count, &sibs, trusted_root) {
        return Err(f("the inclusion proof does not reach the release root"));
    }
    Ok(format!("{id}: piece hash {}... is leaf {idx} of {count} in release root {}...", &h[..16], &trusted_root[..16]))
}
