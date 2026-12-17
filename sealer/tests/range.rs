//! ibf-proof/2 (range proofs) and ibf-bundle/1 (one-file proof bundles). Test data only.
use ibf_seal::bundle;
use ibf_seal::keys;
use ibf_seal::merkle;
use ibf_seal::pkg::Package;
use ibf_seal::proof::{self, Select};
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
fn params(gated: Vec<String>, decoys: usize) -> SealParams {
    SealParams {
        collection: "ani-1913-v2".into(),
        release: "stage0/ani-1913-v2/2026-11-25c".into(),
        edition: 1,
        publisher: "did:example:IBF-TEST".into(),
        rights_basis: "test data".into(),
        asserted_at: "2026-12-15T00:00:00Z".into(),
        prev_release_root: String::new(),
        gated_ids: gated,
        decoys,
        gated_out: None,
    }
}
fn sealed(gated: Vec<String>, decoys: usize) -> (tempfile::TempDir, seal::SealOutput) {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let mut p = params(gated, decoys);
    let od = tempfile::tempdir().unwrap();
    if !p.gated_ids.is_empty() {
        p.gated_out = Some(od.path().join("salts.json"));
    }
    let out = seal::seal(d.path(), &[9u8; 32], &p, &mut |n| ibf_seal::util::random_bytes(n)).unwrap();
    (d, out)
}
const EXP: (&str, &str) = ("ani-1913-v2", "stage0/ani-1913-v2/2026-11-25c");

fn leaf(i: usize) -> String {
    ibf_seal::canon::sha3_hex(format!("test-leaf-{i}").as_bytes())
}

#[test]
fn merkle_range_every_run_of_every_size_1_to_20() {
    for n in 1..=20usize {
        let leaves: Vec<String> = (0..n).map(leaf).collect();
        let root = merkle::release_root_of(&leaves).unwrap();
        for lo in 0..n {
            for hi in lo..n {
                let sup = merkle::range_support(&leaves, lo, hi).unwrap();
                assert!(merkle::check_range(&leaves[lo..=hi], lo, n, &sup, &root), "n={n} {lo}..{hi}");
                // a missing or an extra supplied hash is refused
                if !sup.is_empty() {
                    assert!(!merkle::check_range(&leaves[lo..=hi], lo, n, &sup[1..], &root));
                    let mut more = sup.clone();
                    more.push(sup[0].clone());
                    assert!(!merkle::check_range(&leaves[lo..=hi], lo, n, &more, &root));
                    let mut swapped = sup.clone();
                    swapped[0] = leaf(999);
                    assert!(!merkle::check_range(&leaves[lo..=hi], lo, n, &swapped, &root));
                }
                // a changed leaf, a shifted start, a wrong count are refused
                let mut bad = leaves[lo..=hi].to_vec();
                bad[0] = leaf(1000);
                assert!(!merkle::check_range(&bad, lo, n, &sup, &root));
                if lo + 1 < n {
                    assert!(!merkle::check_range(&leaves[lo..=hi], lo + 1, n, &sup, &root));
                }
                assert!(!merkle::check_range(&leaves[lo..=hi], lo, n + 1, &sup, &root));
            }
        }
        // one-leaf range support equals an inclusion path's node set in size
        for i in 0..n {
            let sup = merkle::range_support(&leaves, i, i).unwrap();
            assert_eq!(sup.len(), merkle::inclusion_path(&leaves, i).unwrap().len());
        }
    }
}

#[test]
fn page_proof_names_both_neighbours_and_fails_when_tampered() {
    let (d, out) = sealed(vec![], 0);
    let pkg = Package::dir(d.path()).unwrap();
    let man: Value = serde_json::from_slice(&std::fs::read(d.path().join("seal/manifest.json")).unwrap()).unwrap();
    let ids: Vec<String> = man["public"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap().to_string()).collect();
    assert_eq!(ids.len(), 5);
    // every consecutive run, by range
    for lo in 0..ids.len() {
        for hi in lo..ids.len() {
            let p = proof::make_range_proof(&pkg, Select::Range(&ids[lo], &ids[hi])).unwrap();
            let (msg, complete) = proof::check_range_proof(&p, &out.release_root, Some(EXP)).unwrap_or_else(|e| panic!("{lo}..{hi}: {e}"));
            assert!(complete, "{msg}");
            // a range that ends at the LEAF id runs through the lines under it (red-team F-06)
            let end = lo + p["pieces"].as_array().unwrap().len() - 1;
            assert!(end >= hi);
            assert_eq!(p["run_start"].as_u64().unwrap() as usize, lo);
            assert_eq!(p["before"].is_null(), lo == 0);
            assert_eq!(p["after"].is_null(), end == ids.len() - 1);
        }
    }
    // a whole page: the leaf and every line under it
    let p = proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap();
    assert!(proof::check_range_proof(&p, &out.release_root, Some(EXP)).is_ok());
    // wrong root, wrong release
    assert!(proof::check_range_proof(&p, &"a".repeat(96), None).is_err());
    assert!(proof::check_range_proof(&p, &out.release_root, Some(("ani-1913-v2", "other"))).is_err());
    // a middle run: tamper in turn
    let mid = proof::make_range_proof(&pkg, Select::Range(&ids[1], &ids[2])).unwrap();
    assert!(proof::check_range_proof(&mid, &out.release_root, None).is_ok());
    let cases: Vec<(&str, Box<dyn Fn(&mut Value)>)> = vec![
        ("drop a piece from the run", Box::new(|v| { v["pieces"].as_array_mut().unwrap().remove(1); })),
        ("change a piece", Box::new(|v| { v["pieces"][0]["id"] = "ani-1913-v2/0099".into(); })),
        ("swap two pieces", Box::new(|v| { v["pieces"].as_array_mut().unwrap().swap(0, 1); })),
        ("hide the before neighbour", Box::new(|v| { v["before"] = Value::Null; })),
        ("hide the after neighbour", Box::new(|v| { v["after"] = Value::Null; })),
        ("shift run_start", Box::new(|v| { v["run_start"] = 2.into(); })),
        ("wrong leaf_count", Box::new(|v| { v["leaf_count"] = 6.into(); })),
        ("empty support", Box::new(|v| { v["support"] = json!([]); })),
        ("extra support", Box::new(|v| { v["support"].as_array_mut().unwrap().push("a".repeat(96).into()); })),
        ("selector the run does not match", Box::new(|v| { v["selector"] = json!({"range": ["ani-1913-v2/0016", "ani-1913-v2/0016"]}); })),
        ("wrong format", Box::new(|v| { v["format"] = "ibf-proof/1".into(); })),
    ];
    for (name, f) in cases {
        let mut t = mid.clone();
        f(&mut t);
        assert!(proof::check_range_proof(&t, &out.release_root, None).is_err(), "{name} must be refused");
    }
}

#[test]
fn prefix_selector_refuses_a_run_that_leaves_a_neighbour_inside() {
    let (d, out) = sealed(vec![], 0);
    let pkg = Package::dir(d.path()).unwrap();
    let man: Value = serde_json::from_slice(&std::fs::read(d.path().join("seal/manifest.json")).unwrap()).unwrap();
    let ids: Vec<String> = man["public"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap().to_string()).collect();
    // a run of the first two pieces that claims to be the whole page 0016
    let mut p = proof::make_range_proof(&pkg, Select::Range(&ids[0], &ids[1])).unwrap();
    p["selector"] = json!({"prefix": "ani-1913-v2/0016"});
    let e = proof::check_range_proof(&p, &out.release_root, None).unwrap_err();
    assert!(e.msg.contains("not complete"), "{e}");
}

#[test]
fn hidden_tail_is_reported_not_proven_complete() {
    // seal with gated pieces and decoys: the entry after the last public piece is a hidden leaf
    let (d, out) = sealed(vec!["ani-1913-v2/0016/t02".into()], 2);
    let pkg = Package::dir(d.path()).unwrap();
    let man: Value = serde_json::from_slice(&std::fs::read(d.path().join("seal/manifest.json")).unwrap()).unwrap();
    let ids: Vec<String> = man["public"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap().to_string()).collect();
    let last = ids.last().unwrap();
    let p = proof::make_range_proof(&pkg, Select::Range(last, last)).unwrap();
    assert!(p["after"].get("hidden").is_some());
    let (msg, complete) = proof::check_range_proof(&p, &out.release_root, Some(EXP)).unwrap();
    assert!(!complete, "{msg}");
    assert!(msg.contains("NOT proven"), "{msg}");
    // a run that ends before the public pieces end still names its neighbour
    let p = proof::make_range_proof(&pkg, Select::Range(&ids[0], &ids[1])).unwrap();
    assert!(proof::check_range_proof(&p, &out.release_root, Some(EXP)).unwrap().1);
    // a named piece cannot be passed off as hidden to hide a public id: the verifier then marks the tail incomplete
    let mut q = proof::make_range_proof(&pkg, Select::Range(&ids[0], &ids[1])).unwrap();
    let h = ibf_seal::canon::piece_hash(&q["after"]["piece"]).unwrap();
    q["after"] = json!({"hidden": h});
    assert!(!proof::check_range_proof(&q, &out.release_root, None).unwrap().1);
}

#[test]
fn bundle_round_trip_pin_and_tamper() {
    let (d, out) = sealed(vec![], 0);
    let pkg = Package::dir(d.path()).unwrap();
    let fp = keys::fingerprint(&keys::public_key(&[9u8; 32]));
    for p in [
        proof::make_proof(&pkg, "ani-1913-v2/0016/t03").unwrap(),
        proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap(),
    ] {
        let b = bundle::make_bundle(&pkg, p).unwrap();
        // no pin: the proof and the signature are sound, but the signer is not confirmed
        let r = bundle::check_bundle(&b, None, None);
        assert!(r.signed && r.proof_ok && !r.trusted, "{:?}", r.lines);
        // the right pin: proven
        let r = bundle::check_bundle(&b, Some(fp.clone()), None);
        assert!(r.signed && r.proof_ok && r.trusted, "{:?}", r.lines);
        // a wrong pin: refused
        let r = bundle::check_bundle(&b, Some("a".repeat(96)), None);
        assert!(!(r.signed && r.trusted), "{:?}", r.lines);
        // the release root changed inside the bundle: the signature no longer matches the release
        let mut t = b.clone();
        t["release"]["release_root"] = "b".repeat(96).into();
        assert!(!bundle::check_bundle(&t, Some(fp.clone()), None).signed);
        // the proof swapped for one built over another root
        let mut t = b.clone();
        t["proof"]["release_root"] = "b".repeat(96).into();
        let _ = out.release_root.len();
        assert!(!bundle::check_bundle(&t, Some(fp.clone()), None).proof_ok, "B1: the proof's root field must equal the signed release's");
        // a changed piece inside the proof is refused
        let mut t = b.clone();
        if t["proof"]["format"] == "ibf-proof/2" {
            t["proof"]["pieces"][0]["id"] = "ani-1913-v2/0016/zz".into();
        } else {
            t["proof"]["piece"]["id"] = "ani-1913-v2/0016/zz".into();
        }
        assert!(!bundle::check_bundle(&t, Some(fp.clone()), None).proof_ok);
        // a broken signature
        let mut t = b.clone();
        let sig = t["release_sig"].as_str().unwrap().to_string();
        t["release_sig"] = format!("{}0\n", &sig[..sig.len() - 2]).into();
        assert!(!bundle::check_bundle(&t, Some(fp.clone()), None).signed);
    }
}

#[test]
fn rust_matches_the_python_range_vectors() {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/vectors/ibf-range-vectors-v1.json");
    let v: Value = serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap();
    let mut runs = 0;
    for c in v["cases"].as_array().unwrap() {
        let n = c["n"].as_u64().unwrap() as usize;
        let leaves: Vec<String> = (0..n).map(|i| ibf_seal::canon::sha3_hex(format!("ibf-test-leaf-{i}").as_bytes())).collect();
        let root = c["release_root"].as_str().unwrap();
        assert_eq!(merkle::release_root_of(&leaves).unwrap(), root, "n={n}");
        for r in c["runs"].as_array().unwrap() {
            let (lo, hi) = (r["lo"].as_u64().unwrap() as usize, r["hi"].as_u64().unwrap() as usize);
            let want: Vec<String> = r["support"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
            assert_eq!(merkle::range_support(&leaves, lo, hi).unwrap(), want, "n={n} {lo}..{hi}");
            assert!(merkle::check_range(&leaves[lo..=hi], lo, n, &want, root));
            runs += 1;
        }
    }
    assert!(runs >= 200, "{runs}");
}
