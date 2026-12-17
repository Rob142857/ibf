//! Answers to the Fable red-team (17 Dec 2026) that touch the sealer: F-01, F-04 (window), F-05, F-06, F-11.
use ibf_seal::bundle;
use ibf_seal::canon::check_text;
use ibf_seal::pkg::Package;
use ibf_seal::proof::{self, Expect, Select};
use ibf_seal::seal::{self, SealParams};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn fixture() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample")
}
fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        let p = to.join(e.file_name());
        if e.path().is_dir() {
            copy_dir(&e.path(), &p);
        } else {
            std::fs::copy(e.path(), p).unwrap();
        }
    }
}
fn sealed() -> (tempfile::TempDir, seal::SealOutput) {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let p = SealParams {
        collection: "ani-1913-v2".into(),
        release: "stage0/ani-1913-v2/2026-11-25c".into(),
        edition: 1,
        publisher: "did:example:IBF-TEST".into(),
        rights_basis: "test data".into(),
        asserted_at: "2026-12-15T00:00:00Z".into(),
        prev_release_root: String::new(),
        gated_ids: vec![],
        decoys: 0,
        gated_out: None,
    };
    let out = seal::seal(d.path(), &[9u8; 32], &p, &mut |n| Ok(vec![7u8; n])).unwrap();
    (d, out)
}
const EXP: (&str, &str) = ("ani-1913-v2", "stage0/ani-1913-v2/2026-11-25c");
fn fp() -> String {
    ibf_seal::keys::fingerprint(&ibf_seal::keys::public_key(&[9u8; 32]))
}

#[test]
fn f11_text_rule_matches_b2_and_proof_pieces_may_not_carry_extra_fields() {
    for c in ['\u{202E}', '\u{2066}', '\u{200E}', '\u{200B}', '\u{2060}', '\u{FEFF}', '\u{0085}', '\u{007F}', '\u{E0041}'] {
        assert!(check_text(&format!("a{c}b")).is_err(), "U+{:04X} must be refused", c as u32);
    }
    assert!(check_text("a\u{200C}b\u{200D}c").is_ok(), "ZWNJ and ZWJ are allowed (Persian)");
    assert!(check_text("a\u{2028}b").is_ok(), "U+2028 is not in B2");
    let (d, out) = sealed();
    let pkg = Package::dir(d.path()).unwrap();
    let mut p = proof::make_proof(&pkg, "ani-1913-v2/0016/t03").unwrap();
    assert!(proof::check_proof(&p, &out.release_root, None).is_ok());
    p["piece"]["note"] = "an unsealed field".into();
    assert!(proof::check_proof(&p, &out.release_root, None).is_err());
    let mut r = proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap();
    r["pieces"][1]["extra"] = 1.into();
    assert!(proof::check_range_proof(&r, &out.release_root, None).is_err());
}

#[test]
fn f06_a_range_that_ends_at_a_leaf_runs_through_its_lines() {
    let (d, out) = sealed();
    let pkg = Package::dir(d.path()).unwrap();
    let leaf = "ani-1913-v2/0016";
    let p = proof::make_range_proof(&pkg, Select::Range(leaf, leaf)).unwrap();
    assert!(p["pieces"].as_array().unwrap().len() > 1, "the leaf's lines are in the run");
    assert!(proof::check_range_proof(&p, &out.release_root, Some(EXP)).is_ok());
    // a hand-made proof that stops at the leaf record alone, claiming the same selector, is refused
    let one = proof::make_range_proof(&pkg, Select::Range(leaf, leaf)).unwrap();
    let mut cut = proof::make_range_proof(&pkg, Select::Prefix(leaf)).unwrap();
    cut["selector"] = json!({"range": [leaf, leaf]});
    cut["pieces"] = json!([one["pieces"][0].clone()]);
    cut["after"] = json!({"piece": one["pieces"][1].clone()});
    assert!(proof::check_range_proof(&cut, &out.release_root, None).is_err());
    // a range whose last id is a LINE still ends exactly at that line
    let l = proof::make_range_proof(&pkg, Select::Range(leaf, "ani-1913-v2/0016/r01")).unwrap();
    assert!(proof::check_range_proof(&l, &out.release_root, Some(EXP)).is_ok());
}

#[test]
fn f05_the_result_says_completeness_assumes_a_sorted_manifest() {
    let (d, out) = sealed();
    let pkg = Package::dir(d.path()).unwrap();
    let p = proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap();
    let (msg, _) = proof::check_range_proof(&p, &out.release_root, Some(EXP)).unwrap();
    assert!(msg.contains("order NOT audited"), "{msg}");
}

#[test]
fn f01_the_checker_takes_the_citation_and_fails_a_proof_for_something_else() {
    let (d, _out) = sealed();
    let pkg = Package::dir(d.path()).unwrap();
    let pin = Some(fp());
    let page = proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap();
    let b = bundle::make_bundle(&pkg, page).unwrap();
    assert!(b["edition"].is_object(), "the bundle carries the signed edition record");
    let ok = |ex: Expect| bundle::check_bundle_expect(&b, pin.clone(), None, &ex);
    let digest = ibf_seal::canon::release_digest(&b["release"]).unwrap();
    // the right citation passes
    let r = ok(Expect { prefix: Some("ani-1913-v2/0016".into()), edition_id: Some("ani-1913-v2.r1".into()), digest: Some(digest[..32].to_string()), ..Default::default() });
    assert!(r.signed && r.proof_ok && r.trusted, "{:?}", r.lines);
    // a valid proof for a DIFFERENT passage must not pass
    let r = ok(Expect { prefix: Some("ani-1913-v2/0017".into()), ..Default::default() });
    assert!(!r.proof_ok, "{:?}", r.lines);
    let r = ok(Expect { range: Some(("ani-1913-v2/0016".into(), "ani-1913-v2/0016/t02".into())), ..Default::default() });
    assert!(!r.proof_ok, "{:?}", r.lines);
    // a different EDITION, a different RELEASE DIGEST
    let r = ok(Expect { edition_id: Some("ani-1913-v2.r2".into()), ..Default::default() });
    assert!(!r.proof_ok, "{:?}", r.lines);
    let r = ok(Expect { digest: Some("0".repeat(32)), ..Default::default() });
    assert!(!(r.signed && r.proof_ok), "{:?}", r.lines);
    let r = ok(Expect { digest: Some("ab".into()), ..Default::default() });
    assert!(!(r.signed && r.proof_ok), "a digest shorter than 16 characters is refused");
    // a single-piece proof for another piece than the one cited
    let one = proof::make_proof(&pkg, "ani-1913-v2/0016/t03").unwrap();
    let b1 = bundle::make_bundle(&pkg, one).unwrap();
    let r = bundle::check_bundle_expect(&b1, pin.clone(), None, &Expect { piece: Some("ani-1913-v2/0016/t02".into()), ..Default::default() });
    assert!(!r.proof_ok, "{:?}", r.lines);
    let r = bundle::check_bundle_expect(&b1, pin.clone(), None, &Expect { piece: Some("ani-1913-v2/0016/t03".into()), ..Default::default() });
    assert!(r.proof_ok && r.trusted, "{:?}", r.lines);
    // a bundle with no edition record cannot answer an edition citation
    let mut nb: Value = b.clone();
    nb.as_object_mut().unwrap().remove("edition");
    nb.as_object_mut().unwrap().remove("edition_sig");
    let r = bundle::check_bundle_expect(&nb, pin.clone(), None, &Expect { edition_id: Some("ani-1913-v2.r1".into()), ..Default::default() });
    assert!(!r.signed, "{:?}", r.lines);
    // a tampered edition record is refused
    let mut tb: Value = b.clone();
    tb["edition"]["isbn"] = "9780306406157".into();
    let r = bundle::check_bundle(&tb, pin.clone(), None);
    assert!(!r.signed, "{:?}", r.lines);
}

#[test]
fn f06_an_honest_proof_that_stops_short_of_the_leaf_s_lines_is_refused() {
    let (d, out) = sealed();
    let pkg = Package::dir(d.path()).unwrap();
    let leaf = "ani-1913-v2/0016";
    let mut p = proof::make_range_proof(&pkg, Select::Range(leaf, "ani-1913-v2/0016/r01")).unwrap();
    assert!(proof::check_range_proof(&p, &out.release_root, None).is_ok());
    p["selector"] = json!({"range": [leaf, leaf]});
    let e = proof::check_range_proof(&p, &out.release_root, None).unwrap_err();
    assert!(e.msg.contains("ends at a leaf"), "{e}");
}
