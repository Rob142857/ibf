//! Writes vectors/ibf-proof2-bundle-vectors-v1.json: complete good and bad ibf-proof/2 and
//! ibf-bundle/1 cases from two sealed TEST packages (seeds are fixed, nothing is secret).
//! cargo run -q --example range_vectors > vectors/ibf-proof2-bundle-vectors-v1.json
use ibf_seal::bundle;
use ibf_seal::keyhist;
use ibf_seal::keys;
use ibf_seal::pkg::Package;
use ibf_seal::proof::{self, Expect, Select};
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
        // red-team F-06: a range that ends at a leaf id, but whose run stops at the leaf record
        {
            let leaf = ids.iter().find(|i| ibf_seal::ids::parse_piece_id(i).map(|p| p.line.is_none()).unwrap_or(false)).unwrap().clone();
            // an honest proof of [leaf, first line] (support and neighbours are correct) that CLAIMS to be the whole leaf
            let first_line = ids.iter().find(|i| i.starts_with(&format!("{leaf}/"))).unwrap().clone();
            let mut cut = proof::make_range_proof(&pkg, Select::Range(&leaf, &first_line)).unwrap();
            cut["selector"] = json!({"range": [leaf, leaf]});
            add("bad: range ends at a leaf but the run stops at the leaf record (F-06)", cut, "a hand-cut proof; any checker must FAIL it");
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
        // red-team F-01: the citation is an input; a valid bundle for something else must FAIL
        {
            let page = proof::make_range_proof(&pkg, Select::Prefix("ani-1913-v2/0016")).unwrap();
            let b = bundle::make_bundle(&pkg, page).unwrap();
            let digest = ibf_seal::canon::release_digest(&b["release"]).unwrap();
            let one = bundle::make_bundle(&pkg, proof::make_proof(&pkg, "ani-1913-v2/0016/t03").unwrap()).unwrap();
            let mut no_ed = b.clone();
            no_ed.as_object_mut().unwrap().remove("edition");
            no_ed.as_object_mut().unwrap().remove("edition_sig");
            let cases: Vec<(&str, &Value, Value, Expect)> = vec![
                ("cited page and edition and digest match", &b, json!({"expect_prefix": "ani-1913-v2/0016", "expect_edition": "ani-1913-v2.r1", "expect_digest": &digest[..32]}), Expect { prefix: Some("ani-1913-v2/0016".into()), edition_id: Some("ani-1913-v2.r1".into()), digest: Some(digest[..32].to_string()), ..Default::default() }),
                ("cited a different page", &b, json!({"expect_prefix": "ani-1913-v2/0017"}), Expect { prefix: Some("ani-1913-v2/0017".into()), ..Default::default() }),
                ("cited a different edition", &b, json!({"expect_edition": "ani-1913-v2.r2"}), Expect { edition_id: Some("ani-1913-v2.r2".into()), ..Default::default() }),
                ("cited a different release digest", &b, json!({"expect_digest": "0".repeat(32)}), Expect { digest: Some("0".repeat(32)), ..Default::default() }),
                ("cited edition but the bundle holds no edition record", &no_ed, json!({"expect_edition": "ani-1913-v2.r1"}), Expect { edition_id: Some("ani-1913-v2.r1".into()), ..Default::default() }),
                ("cited piece matches", &one, json!({"expect_piece": "ani-1913-v2/0016/t03"}), Expect { piece: Some("ani-1913-v2/0016/t03".into()), ..Default::default() }),
                ("cited another piece", &one, json!({"expect_piece": "ani-1913-v2/0016/t02"}), Expect { piece: Some("ani-1913-v2/0016/t02".into()), ..Default::default() }),
            ];
            for (n, bb, cite, ex) in cases {
                let r = bundle::check_bundle_expect(bb, Some(fp.clone()), None, &ex);
                let expect = if !r.signed || !r.proof_ok { "FAIL" } else if !r.trusted { "NOT PROVEN" } else if !r.complete_tail { "PARTIAL" } else { "PASS" };
                bundles.push(json!({"name": format!("citation: {n}"), "expect": expect, "pin": fp, "cite": cite, "bundle": bb}));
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

    // ---- multi-key histories: rotation and revocation (bundle cases only) ----
    let mk = |tag: &str, seed: [u8; 32], asserted: &str, dir: &Path| -> seal::SealOutput {
        let _ = tag;
        let p = SealParams {
            collection: "ani-1913-v2".into(),
            release: "stage0/ani-1913-v2/2026-11-25c".into(),
            edition: 1,
            publisher: "did:example:IBF-TEST".into(),
            rights_basis: "test data".into(),
            asserted_at: asserted.into(),
            prev_release_root: String::new(),
            gated_ids: vec![],
            gated_out: None,
            decoys: 0,
        };
        seal::seal(dir, &seed, &p, &mut |n| Ok(vec![7u8; n])).unwrap()
    };
    let fpk = |s: &[u8; 32]| keys::fingerprint(&keys::public_key(s));
    let (sa, sb) = ([1u8; 32], [2u8; 32]);
    let (fa, fb) = (fpk(&sa), fpk(&sb));
    let read_kf = |d: &Path| -> Value { serde_json::from_slice(&std::fs::read(d.join("seal/publisher-key.json")).unwrap()).unwrap() };
    let fixture_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample");
    let mut mkb = Vec::new();
    let mut push = |name: &str, b: &Value, pin: Option<String>, kh: Option<Value>, expect: &str| {
        let r = bundle::check_bundle(b, pin.clone(), kh.clone());
        let got = if !r.signed || !r.proof_ok { "FAIL" } else if !r.trusted { "NOT PROVEN" } else if !r.complete_tail { "PARTIAL" } else { "PASS" };
        assert_eq!(got, expect, "{name}");
        mkb.push(json!({"name": name, "expect": expect, "pin": pin, "key_history": kh, "bundle": b}));
    };
    // 1. rotation A -> B, release signed by B
    let d1 = tmp.path().join("rot");
    copy_dir(&fixture_dir, &d1);
    mk("a", sa, "2026-12-15T00:00:00Z", &d1);
    keyhist::rotate(&d1, &sa, &sb, "2026-12-16T00:00:00Z").unwrap();
    mk("b", sb, "2026-12-16T00:00:00Z", &d1);
    let pkg1 = Package::dir(&d1).unwrap();
    let kh1 = read_kf(&d1);
    let b1 = bundle::make_bundle(&pkg1, proof::make_range_proof(&pkg1, Select::Prefix("ani-1913-v2/0016")).unwrap()).unwrap();
    push("rotation: pin on the NEW key (signer)", &b1, Some(fb.clone()), None, "PASS");
    push("rotation: pin on the OLD key, no trusted history", &b1, Some(fa.clone()), None, "FAIL");
    push("rotation: pin on the OLD key with the trusted history", &b1, Some(fa.clone()), Some(kh1.clone()), "PASS");
    push("rotation: no pin, trusted history", &b1, None, Some(kh1.clone()), "PASS");
    push("rotation: no pin, no history", &b1, None, None, "NOT PROVEN");
    // a trusted history that is NOT a continuation of the bundle's (a fork): the bundle names only key B, the trusted file only key A
    let d1b = tmp.path().join("forkbase");
    copy_dir(&fixture_dir, &d1b);
    mk("a", sa, "2026-12-15T00:00:00Z", &d1b);
    let kh_only_a = read_kf(&d1b);
    push("rotation: trusted history is a different fork (only key A, bundle shows A then B: not a prefix of the trusted one)", &b1, None, Some(kh_only_a), "FAIL");
    // 2. revocation of A at 14 Dec; release signed by A and asserted 15 Dec (after the revocation) must fail
    let d2 = tmp.path().join("revoked");
    copy_dir(&fixture_dir, &d2);
    mk("a", sa, "2026-12-15T00:00:00Z", &d2);
    keyhist::revoke(&d2, &sa, &fa, "2026-12-14T00:00:00Z").unwrap();
    let pkg2 = Package::dir(&d2).unwrap();
    let kh2 = read_kf(&d2);
    let b2 = bundle::make_bundle(&pkg2, proof::make_proof(&pkg2, "ani-1913-v2/0016/t03").unwrap()).unwrap();
    push("revocation: release asserted AFTER the key was revoked (pin)", &b2, Some(fa.clone()), Some(kh2.clone()), "FAIL");
    // 3. same revocation, release asserted BEFORE it: accepted (documented limit: asserted_at is the publisher's own claim)
    let d3 = tmp.path().join("backdated");
    copy_dir(&fixture_dir, &d3);
    mk("a", sa, "2026-12-10T00:00:00Z", &d3);
    keyhist::revoke(&d3, &sa, &fa, "2026-12-14T00:00:00Z").unwrap();
    let pkg3 = Package::dir(&d3).unwrap();
    let kh3 = read_kf(&d3);
    let b3 = bundle::make_bundle(&pkg3, proof::make_proof(&pkg3, "ani-1913-v2/0016/t03").unwrap()).unwrap();
    push("revocation: release asserted BEFORE the revocation (accepted, see SEALING section 9)", &b3, Some(fa.clone()), Some(kh3.clone()), "PASS");
    sets.push(json!({
        "label": "multikey",
        "note": "Bundles only. `key_history` is the trusted publisher-key.json the checker was given (null = none). Keys: seed A = bytes of 1, seed B = bytes of 2.",
        "fingerprint_a": fa,
        "fingerprint_b": fb,
        "bundles": mkb,
    }));

    let doc = json!({
        "format": "ibf-proof2-bundle-vectors/1",
        "note": "TEST DATA. Seeds are fixed (all bytes 9). Each case says what a correct checker must answer: PASS, PARTIAL (proof sound, end of the run not proven to be the end of the public pieces), NOT PROVEN (bundle sound, signer not confirmed), FAIL. For proofs: check against the set's release_root. For bundles: check with the case's pin.",
        "sets": sets,
    });
    print!("{}", String::from_utf8(seal::pretty(&doc)).unwrap());
}
