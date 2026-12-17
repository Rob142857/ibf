//! Writes vectors/ibf-proof2-bundle-vectors-v1.json: complete good and bad ibf-proof/2 and
//! ibf-bundle/1 cases from two sealed TEST packages (seeds are fixed, nothing is secret).
//! cargo run -q --example range_vectors > vectors/ibf-proof2-bundle-vectors-v1.json
use ibf_seal::bundle;
use ibf_seal::keys;
use ibf_seal::pkg::Package;
use ibf_seal::proof::{self, Select};
use ibf_seal::seal::{self, SealParams};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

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

fn seal_pkg(gated: Vec<String>, decoys: usize, tmp: &Path) -> (PathBuf, seal::SealOutput) {
    let d = tmp.join(if gated.is_empty() { "plain" } else { "gated" });
    copy_dir(&PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample"), &d);
    let p = SealParams {
        collection: "ani-1913-v2".into(),
        release: "stage0/ani-1913-v2/2026-11-25c".into(),
        edition: 1,
        publisher: "did:example:IBF-TEST".into(),
        rights_basis: "test data".into(),
        asserted_at: "2026-12-15T00:00:00Z".into(),
        prev_release_root: String::new(),
        gated_out: if gated.is_empty() { None } else { Some(tmp.join("salts.json")) },
        gated_ids: gated,
        decoys,
    };
    let mut ctr = 0u8;
    let out = seal::seal(&d, &[9u8; 32], &p, &mut |n| {
        ctr = ctr.wrapping_add(1);
        Ok(vec![ctr; n])
    })
    .unwrap();
    (d, out)
}

type Mut = Box<dyn Fn(&mut Value)>;

fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let fp = keys::fingerprint(&keys::public_key(&[9u8; 32]));
    let exp = ("ani-1913-v2", "stage0/ani-1913-v2/2026-11-25c");
    let mut sets = Vec::new();
    for (label, gated, decoys) in [("plain", vec![], 0usize), ("gated", vec!["ani-1913-v2/0016/t02".to_string()], 2usize)] {
        let (dir, out) = seal_pkg(gated, decoys, tmp.path());
        let pkg = Package::dir(&dir).unwrap();
        let man: Value = serde_json::from_slice(&std::fs::read(dir.join("seal/manifest.json")).unwrap()).unwrap();
        let ids: Vec<String> = man["public"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap().to_string()).collect();
        let mut proofs = Vec::new();
        let mut add = |name: &str, p: Value, note: &str| {
            let r = proof::check_any(&p, &out.release_root, Some(exp));
            let expect = match &r {
                Ok((_, true)) => "PASS",
                Ok((_, false)) => "PARTIAL",
                Err(_) => "FAIL",
            };
            proofs.push(json!({"name": name, "note": note, "expect": expect, "proof": p}));
        };
        let selectors: Vec<(String, Select)> = vec![
            ("page prefix 0016".into(), Select::Prefix("ani-1913-v2/0016")),
            ("first piece only".into(), Select::Range(&ids[0], &ids[0])),
            ("whole public list".into(), Select::Range(&ids[0], ids.last().unwrap())),
            ("last public piece only".into(), Select::Range(ids.last().unwrap(), ids.last().unwrap())),
            ("middle two pieces".into(), Select::Range(&ids[1], &ids[2])),
        ];
        for (n, s) in selectors {
            let p = proof::make_range_proof(&pkg, s).unwrap();
            add(&format!("good: {n}"), p, "made by the sealer from the signed package");
        }
        let base = proof::make_range_proof(&pkg, Select::Range(&ids[1], &ids[2])).unwrap();
        let muts: Vec<(&str, Mut)> = vec![
            ("drop a piece from the run", Box::new(|v| { v["pieces"].as_array_mut().unwrap().remove(1); })),
            ("change a piece id", Box::new(|v| { v["pieces"][0]["id"] = "ani-1913-v2/0099".into(); })),
            ("swap two pieces", Box::new(|v| { v["pieces"].as_array_mut().unwrap().swap(0, 1); })),
            ("before neighbour removed", Box::new(|v| { v["before"] = Value::Null; })),
            ("after neighbour removed", Box::new(|v| { v["after"] = Value::Null; })),
            ("run_start shifted", Box::new(|v| { v["run_start"] = 2.into(); })),
            ("leaf_count wrong", Box::new(|v| { v["leaf_count"] = 99.into(); })),
            ("support dropped", Box::new(|v| { let a = v["support"].as_array_mut().unwrap(); if !a.is_empty() { a.remove(0); } else { v["leaf_count"] = 99.into(); } })),
            ("extra support hash", Box::new(|v| { v["support"].as_array_mut().unwrap().push("a".repeat(96).into()); })),
            ("selector prefix leaves a neighbour inside", Box::new(|v| { v["selector"] = json!({"prefix": "ani-1913-v2/0016"}); })),
            ("selector range does not match the run", Box::new(|v| { v["selector"] = json!({"range": ["ani-1913-v2/0016", "ani-1913-v2/0016"]}); })),
            ("format says proof/1", Box::new(|v| { v["format"] = "ibf-proof/1".into(); })),
            ("wrong collection", Box::new(|v| { v["collection"] = "other".into(); })),
        ];
        for (n, f) in muts {
            let mut t = base.clone();
            f(&mut t);
            add(&format!("bad: {n}"), t, "a mutated copy of 'middle two pieces'");
        }
        // bundles
        let mut bundles = Vec::new();
        let good = [
            ("page prefix 0016", proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap()),
            ("one piece, proof/1", proof::make_proof(&pkg, "ani-1913-v2/0016/t03").unwrap()),
        ];
        for (n, p) in good {
            let b = bundle::make_bundle(&pkg, p).unwrap();
            for (pin, label2) in [(Some(fp.clone()), "with the right pin"), (None, "no pin"), (Some("a".repeat(96)), "wrong pin")] {
                let r = bundle::check_bundle(&b, pin.clone(), None);
                let expect = if !r.signed || !r.proof_ok { "FAIL" } else if !r.trusted { "NOT PROVEN" } else if !r.complete_tail { "PARTIAL" } else { "PASS" };
                bundles.push(json!({"name": format!("{n}, {label2}"), "expect": expect, "pin": pin, "bundle": b}));
            }
            let m: Vec<(&str, Mut)> = vec![
                ("release_root changed inside release", Box::new(|v| { v["release"]["release_root"] = "b".repeat(96).into(); })),
                ("signature last digit changed", Box::new(|v| { let s = v["release_sig"].as_str().unwrap().to_string(); let c = if s.as_bytes()[s.len() - 2] == b'0' { '1' } else { '0' }; v["release_sig"] = format!("{}{}\n", &s[..s.len() - 2], c).into(); })),
                ("publisher changed inside release", Box::new(|v| { v["release"]["publisher"] = "did:example:someone-else".into(); })),
                ("proof piece changed", Box::new(|v| { if v["proof"]["format"] == "ibf-proof/2" { v["proof"]["pieces"][0]["id"] = "ani-1913-v2/0016/zz".into(); } else { v["proof"]["piece"]["id"] = "ani-1913-v2/0016/zz".into(); } })),
                ("proof release_root differs from the release payload's", Box::new(|v| { v["proof"]["release_root"] = "b".repeat(96).into(); })),
                ("bundle format wrong", Box::new(|v| { v["format"] = "ibf-bundle/2".into(); })),
            ];
            for (n2, f) in m {
                let mut t = b.clone();
                f(&mut t);
                let r = bundle::check_bundle(&t, Some(fp.clone()), None);
                let expect = if !r.signed || !r.proof_ok { "FAIL" } else if !r.trusted { "NOT PROVEN" } else { "PASS" };
                assert_eq!(expect, "FAIL", "{n2} must fail");
                bundles.push(json!({"name": format!("bad: {n2} ({n})"), "expect": expect, "pin": fp, "bundle": t}));
            }
        }
        sets.push(json!({
            "label": label,
            "release_root": out.release_root,
            "release_digest": out.release_digest,
            "fingerprint": fp,
            "collection": exp.0,
            "release": exp.1,
            "public_ids": ids,
            "proofs": proofs,
            "bundles": bundles,
        }));
    }
    let doc = json!({
        "format": "ibf-proof2-bundle-vectors/1",
        "note": "TEST DATA. Seeds are fixed (all bytes 9). Each case says what a correct checker must answer: PASS, PARTIAL (proof sound, end of the run not proven to be the end of the public pieces), NOT PROVEN (bundle sound, signer not confirmed), FAIL. For proofs: check against the set's release_root. For bundles: check with the case's pin.",
        "sets": sets,
    });
    print!("{}", String::from_utf8(seal::pretty(&doc)).unwrap());
}
