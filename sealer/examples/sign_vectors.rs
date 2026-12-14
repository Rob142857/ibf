//! Makes the ML-DSA-87 fields of the test vectors from the fixed test seeds (A = bytes 0..31, B = 32..63).
//! Usage: cargo run --example sign_vectors -- <release_digest> <edition_hash> <edition_isbn_hash>   (JSON on stdout)
use ibf_seal::keys::{self, CTX_EDITION, CTX_RELEASE, CTX_REVOKE, CTX_ROTATE};

const PUBLISHER: &str = "did:example:IBF-TEST-PUBLISHER";
const ROTATE_AT: &str = "2026-12-16T00:00:00Z";
const REVOKE_AT: &str = "2026-12-20T00:00:00Z";

fn seed(start: u8) -> [u8; 32] {
    let mut s = [0u8; 32];
    for (i, b) in s.iter_mut().enumerate() {
        *b = start + i as u8;
    }
    s
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let raw = |h: &str| hex::decode(h).expect("hex");
    let (sa, sb) = (seed(0), seed(32));
    let (pka, pkb) = (keys::public_key(&sa), keys::public_key(&sb));
    let fpa = keys::fingerprint(&pka);
    let s = |ctx: &[u8], m: &[u8]| hex::encode(keys::sign(&sa, ctx, m).unwrap());
    let out = serde_json::json!({
        "release_digest": a[0], "edition_hash": a[1], "edition_isbn_hash": a[2],
        "public_key_hex": hex::encode(&pka),
        "fingerprint": fpa,
        "signature_hex": s(CTX_RELEASE, &raw(&a[0])),
        "signature_wrong_context_hex": s(b"", &raw(&a[0])),
        "edition_signature_hex": s(CTX_EDITION, &raw(&a[1])),
        "edition_isbn_signature_hex": s(CTX_EDITION, &raw(&a[2])),
        "key_b": {"public_key_hex": hex::encode(&pkb), "fingerprint": keys::fingerprint(&pkb)},
        "endorsement_signature_hex": s(CTX_ROTATE, &keys::rotate_message(PUBLISHER, &fpa, ROTATE_AT, &pkb)),
        "revocation_signature_hex": s(CTX_REVOKE, &keys::revoke_message(&fpa, REVOKE_AT)),
    });
    println!("{}", serde_json::to_string(&out).unwrap());
}
