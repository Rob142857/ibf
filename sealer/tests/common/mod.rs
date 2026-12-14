#![allow(dead_code)]
use ibf_seal::pkg::Package;
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub fn vectors() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/vectors/ibf-seal-vectors-v2.json");
    serde_json::from_slice(&std::fs::read(p).expect("vectors file")).expect("vectors json")
}

pub fn test_seed() -> [u8; 32] {
    let mut s = [0u8; 32];
    for (i, b) in s.iter_mut().enumerate() {
        *b = i as u8;
    }
    s
}

pub fn s(v: &Value, k: &str) -> String {
    v[k].as_str().unwrap().to_string()
}

fn pretty(v: &Value) -> Vec<u8> {
    serde_json::to_vec_pretty(v).unwrap()
}

/// The package files (no seal/) for the vector fixture: 3 public pieces and 1 gated piece, with media.
pub fn package_files(v: &Value) -> BTreeMap<String, Vec<u8>> {
    let mut f = BTreeMap::new();
    let man = &v["manifest"];
    f.insert(
        "book.json".into(),
        pretty(&json!({"format": "ibf/0.2", "collection": man["collection"], "release": man["release"], "text_basis": "as-printed"})),
    );
    f.insert(
        "images.json".into(),
        pretty(&json!({"collection": man["collection"], "visibility": "public", "leaves": {"0016": {"file": "media/0016.webp"}}})),
    );
    f.insert("media/0016.webp".into(), v["image"]["bytes_utf8"].as_str().unwrap().as_bytes().to_vec());
    let mut lines: Vec<String> = v["pieces_public"].as_array().unwrap().iter().map(|p| serde_json::to_string(&p["piece"]).unwrap()).collect();
    lines.push(serde_json::to_string(&v["piece_gated"]["piece"]).unwrap());
    f.insert("pieces/0016.jsonl".into(), (lines.join("\n") + "\n").into_bytes());
    f
}

/// Package files plus the seal/ files from the vectors (signature included).
pub fn sealed_files(v: &Value) -> BTreeMap<String, Vec<u8>> {
    let mut f = package_files(v);
    let sig = &v["signature"];
    f.insert("seal/manifest.json".into(), pretty(&v["manifest"]));
    f.insert("seal/release.json".into(), pretty(&v["release_payload"]));
    f.insert("seal/release.sig".into(), format!("{}\n", s(sig, "signature_hex")).into_bytes());
    f.insert(
        "seal/publisher-key.json".into(),
        pretty(&json!({"format": "ibf-publisher-key/1", "publisher": v["release_payload"]["publisher"], "sig_alg": "ML-DSA-87",
            "keys": [{"fingerprint": sig["fingerprint"], "public_key": sig["public_key_hex"], "valid_from": "2026-12-15T00:00:00Z"}]})),
    );
    f.insert("seal/editions/ani-1913-v2.r1.json".into(), pretty(&v["edition"]));
    f.insert("seal/editions/ani-1913-v2.r1.sig".into(), format!("{}\n", s(sig, "edition_signature_hex")).into_bytes());
    f.insert("seal/editions/ani-1913-v2.r2.json".into(), pretty(&v["edition_isbn"]));
    f.insert("seal/editions/ani-1913-v2.r2.sig".into(), format!("{}\n", s(sig, "edition_isbn_signature_hex")).into_bytes());
    f
}

pub fn salts(v: &Value) -> BTreeMap<String, Vec<u8>> {
    let mut m = BTreeMap::new();
    m.insert(s(&v["piece_gated"]["piece"], "id"), hex::decode(s(&v["piece_gated"], "salt_hex")).unwrap());
    m
}

pub fn fp_a(v: &Value) -> String {
    s(&v["signature"], "fingerprint")
}

/// The trusted key history from the vectors (A revoked at 2026-12-20, B endorsed by A).
pub fn trusted_history(v: &Value) -> Value {
    v["key_history"]["document"].clone()
}

pub fn mem(files: BTreeMap<String, Vec<u8>>) -> Package {
    Package::Mem(files)
}

/// Edit one JSON file in a file map.
pub fn edit(files: &mut BTreeMap<String, Vec<u8>>, name: &str, f: impl FnOnce(&mut Value)) {
    let mut v: Value = serde_json::from_slice(&files[name]).unwrap();
    f(&mut v);
    files.insert(name.into(), pretty(&v));
}
