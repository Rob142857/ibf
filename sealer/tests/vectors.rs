mod common;
use common::*;
use ibf_seal::canon::*;
use ibf_seal::ids::*;
use ibf_seal::keys::{self, CTX_RELEASE};
use ibf_seal::merkle;
use ibf_seal::pieces::sealed_piece;
use ibf_seal::seal::{self, SealParams};
use ibf_seal::verify::{verify, Status, VerifyOpts};
use serde_json::Value;

fn gen(n: usize) -> Vec<String> {
    (0..n).map(|i| sha3_hex(format!("ibf-test-leaf-{i}").as_bytes())).collect()
}

#[test]
fn piece_hashes_match_vectors_s1() {
    let v = vectors();
    for p in v["pieces_public"].as_array().unwrap() {
        assert_eq!(String::from_utf8(jcs(&p["piece"]).unwrap()).unwrap(), s(p, "jcs"));
        assert_eq!(piece_hash(&p["piece"]).unwrap(), s(p, "h"));
    }
}

#[test]
fn gated_commitment_matches_and_is_salted_s6() {
    let v = vectors();
    let g = &v["piece_gated"];
    let salt = hex::decode(s(g, "salt_hex")).unwrap();
    assert_eq!(gated_commitment(&g["piece"], &salt).unwrap(), s(g, "commitment"));
    assert_ne!(s(g, "commitment"), s(g, "unsalted_would_be"));
    assert_eq!(piece_hash(&g["piece"]).unwrap(), s(g, "unsalted_would_be"));
}

#[test]
fn merkle_v2_roots_and_proofs_s2() {
    let v = vectors();
    for c in v["merkle"]["cases"].as_array().unwrap() {
        let n = c["n"].as_u64().unwrap() as usize;
        let ls = gen(n);
        assert_eq!(merkle::plain_root(&ls).unwrap(), s(c, "plain_root"), "plain root n={n}");
        assert_eq!(merkle::release_root_of(&ls).unwrap(), s(c, "release_root"), "release root n={n}");
    }
    for p in v["merkle"]["proofs"].as_array().unwrap() {
        let n = p["n"].as_u64().unwrap() as usize;
        let i = p["index"].as_u64().unwrap() as usize;
        let ls = gen(n);
        let sibs: Vec<String> = p["siblings"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(merkle::inclusion_path(&ls, i).unwrap(), sibs);
        assert!(merkle::check_inclusion(&ls[i], i, n, &sibs, &s(p, "release_root")));
        // a proof for the wrong index or count must fail
        assert!(!merkle::check_inclusion(&ls[i], (i + 1) % n, n, &sibs, &s(p, "release_root")) || n == 1);
        assert!(!merkle::check_inclusion(&ls[i], i, n + 1, &sibs, &s(p, "release_root")));
    }
}

#[test]
fn v2_does_not_collide_on_a_repeated_last_leaf() {
    let a = gen(3);
    let mut b = a.clone();
    b.push(a[2].clone());
    assert_ne!(merkle::release_root_of(&a).unwrap(), merkle::release_root_of(&b).unwrap());
    assert_ne!(merkle::plain_root(&a).unwrap(), merkle::plain_root(&b).unwrap());
}

#[test]
fn manifest_release_edition_hashes_match_vectors() {
    let v = vectors();
    let leaves: Vec<String> = v["leaves_in_order"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
    assert_eq!(merkle::release_root_of(&leaves).unwrap(), s(&v, "release_root"));
    assert_eq!(manifest_hash(&v["manifest"]).unwrap(), s(&v, "manifest_hash"));
    assert_eq!(String::from_utf8(jcs(&v["manifest"]).unwrap()).unwrap(), s(&v, "manifest_jcs"));
    assert_eq!(release_digest(&v["release_payload"]).unwrap(), s(&v, "release_digest"));
    assert_eq!(edition_hash(&v["edition"]).unwrap(), s(&v, "edition_hash"));
    for p in v["inclusion_proofs"].as_array().unwrap() {
        let i = p["leaf_index"].as_u64().unwrap() as usize;
        let sibs: Vec<String> = p["siblings"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert!(merkle::check_inclusion(&s(p, "leaf"), i, leaves.len(), &sibs, &s(&v, "release_root")));
    }
}

#[test]
fn signature_is_the_vector_deterministic_and_verifies_s3() {
    let v = vectors();
    let sig = &v["signature"];
    let digest = hex::decode(s(&v, "release_digest")).unwrap();
    let seed = test_seed();
    assert_eq!(hex::encode(keys::public_key(&seed)), s(sig, "public_key_hex"));
    assert_eq!(keys::fingerprint(&keys::public_key(&seed)), s(sig, "fingerprint"));
    let made = keys::sign(&seed, CTX_RELEASE, &digest).unwrap();
    assert_eq!(hex::encode(&made), s(sig, "signature_hex"), "deterministic variant must repeat exactly");
    let pk = hex::decode(s(sig, "public_key_hex")).unwrap();
    assert!(keys::verify(&pk, CTX_RELEASE, &digest, &made));
    assert_eq!(made.len(), 4627);
    assert_eq!(pk.len(), 2592);
    // wrong context
    let wrong = hex::decode(s(sig, "signature_wrong_context_hex")).unwrap();
    assert!(!keys::verify(&pk, CTX_RELEASE, &digest, &wrong));
    // flipped bit
    let mut bad = made.clone();
    bad[0] ^= 1;
    assert!(!keys::verify(&pk, CTX_RELEASE, &digest, &bad));
    // wrong message
    assert!(!keys::verify(&pk, CTX_RELEASE, &digest[1..], &made));
}

#[test]
fn full_package_from_vectors_passes_every_rule() {
    let v = vectors();
    let f = sealed_files(&v);
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    for r in &rep.results {
        println!("{:?} {} {}", r.status, r.rule, r.msg);
    }
    assert!(rep.ok());
    for rule in ["S0", "S1", "S2", "S3", "S5", "S6"] {
        assert_eq!(rep.status_of(rule), Some(Status::Pass), "{rule}");
    }
    assert_eq!(rep.status_of("S4"), Some(Status::Skip));
    assert!(!rep.trusted && !rep.proven(), "no pin and no trusted history: rules pass but the signer is NOT PROVEN");
    assert_eq!(rep.release_root.as_deref(), Some(s(&v, "release_root").as_str()));
    assert_eq!(rep.edition_hash.as_deref(), Some(s(&v, "edition_hash").as_str()));
}

#[test]
fn sealer_reproduces_the_vectors() {
    let v = vectors();
    let dir = tempfile::tempdir().unwrap();
    let outdir = tempfile::tempdir().unwrap();
    let salts_out = outdir.path().join("salts.json");
    for (k, b) in package_files(&v) {
        let p = dir.path().join(&k);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, b).unwrap();
    }
    let params = SealParams {
        collection: s(&v["manifest"], "collection"),
        release: s(&v["manifest"], "release"),
        edition: 1,
        publisher: s(&v["release_payload"], "publisher"),
        rights_basis: s(&v["release_payload"]["rights_claim"], "basis"),
        asserted_at: s(&v["release_payload"]["rights_claim"], "asserted_at"),
        prev_release_root: String::new(),
        gated_ids: vec![s(&v["piece_gated"]["piece"], "id")],
        decoys: 1,
        gated_out: Some(salts_out.clone()),
    };
    let salt = hex::decode(s(&v["piece_gated"], "salt_hex")).unwrap();
    let decoy = hex::decode(s(&v, "decoy")).unwrap();
    let mut rng = |n: usize| -> Result<Vec<u8>, String> { Ok(if n == 32 { salt.clone() } else { decoy.clone() }) };
    let out = seal::seal(dir.path(), &test_seed(), &params, &mut rng).unwrap();
    assert_eq!(out.release_root, s(&v, "release_root"));
    assert_eq!(out.release_digest, s(&v, "release_digest"));
    assert_eq!(out.manifest_hash, s(&v, "manifest_hash"));
    assert_eq!(out.edition_hash, s(&v, "edition_hash"));
    assert_eq!(out.fingerprint, s(&v["signature"], "fingerprint"));
    let sig = std::fs::read_to_string(dir.path().join("seal/release.sig")).unwrap();
    assert_eq!(sig.trim(), s(&v["signature"], "signature_hex"));
    let esig = std::fs::read_to_string(dir.path().join("seal/editions/ani-1913-v2.r1.sig")).unwrap();
    assert_eq!(esig.trim(), s(&v["signature"], "edition_signature_hex"), "edition signature equals the vector");
    assert!(!dir.path().join("seal.new").exists() && !dir.path().join("seal.old").exists());
    // the salts file is returned to the caller and never written inside the package
    assert!(out.gated_salts.is_some());
    assert!(salts_out.is_file(), "salts are written first, outside the package");
    assert!(!dir.path().join("seal").read_dir().unwrap().any(|e| e.unwrap().file_name().to_string_lossy().contains("salt")));
    // and the package it wrote verifies as a folder
    let rep = verify(&ibf_seal::pkg::Package::Dir(dir.path().to_path_buf()), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert!(rep.ok());
}

// ---------------- negatives: each is refused, by the rule named in the vectors ----------------

fn neg<'a>(v: &'a Value, name: &str) -> &'a Value {
    v["negatives"].as_array().unwrap().iter().find(|n| n["name"] == name).unwrap_or_else(|| panic!("no negative {name}"))
}

fn failing_rule(rep: &ibf_seal::verify::Report) -> Vec<&'static str> {
    rep.results.iter().filter(|r| r.status == Status::Fail).map(|r| r.rule).collect()
}

#[test]
fn negative_non_nfc_text_is_refused_s1() {
    let v = vectors();
    let n = neg(&v, "non_nfc_text");
    assert!(jcs(&n["piece"]).is_err());
    assert!(sealed_piece(&n["piece"], "ani-1913-v2", None, false).is_err());
    // in a package: refused, never normalised
    let mut f = sealed_files(&v);
    let line = serde_json::to_string(&n["piece"]).unwrap();
    let cur = String::from_utf8(f["pieces/0016.jsonl"].clone()).unwrap();
    f.insert("pieces/0016.jsonl".into(), format!("{cur}{line}\n").into_bytes());
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S1"));
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/0016/t09");
}

#[test]
fn negative_control_character_is_refused_s1() {
    let v = vectors();
    let n = neg(&v, "control_character");
    assert!(jcs(&n["piece"]).is_err());
    assert!(sealed_piece(&n["piece"], "ani-1913-v2", None, false).is_err());
}

#[test]
fn negative_changed_text_is_refused_s1() {
    let v = vectors();
    let mut f = sealed_files(&v);
    let cur = String::from_utf8(f["pieces/0016.jsonl"].clone()).unwrap().replace("Papyrus", "Papyrvs");
    f.insert("pieces/0016.jsonl".into(), cur.into_bytes());
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S1"]);
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/0016/r01");
}

#[test]
fn negative_changed_image_bytes_is_refused_s1() {
    let v = vectors();
    let mut f = sealed_files(&v);
    f.insert("media/0016.webp".into(), b"other bytes".to_vec());
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S1"));
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/0016");
}

#[test]
fn negative_unsealed_piece_in_a_public_package_is_refused_s1() {
    let v = vectors();
    let f = sealed_files(&v); // contains the gated piece text
    let rep = verify(&mem(f), &VerifyOpts::default()); // no salts: the gated text must not be in a public package
    assert!(failing_rule(&rep).contains(&"S1"));
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/0016/f01");
}

#[test]
fn negative_duplicate_leaf_is_refused_s2() {
    let v = vectors();
    let n = neg(&v, "duplicate_leaf");
    assert_ne!(s(n, "release_root_of_leaves"), s(n, "release_root_without_the_repeat")); // v2 has no silent collision
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/manifest.json", |m| {
        let last = m["gated"].as_array().unwrap().last().unwrap().clone();
        m["gated"].as_array_mut().unwrap().push(last);
        m["count"] = 6.into();
    });
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S2"));
    assert!(rep.results.iter().any(|r| r.rule == "S2" && r.msg.contains("unique")));
}

#[test]
fn negative_duplicate_public_hash_is_refused_s2() {
    let v = vectors();
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/manifest.json", |m| {
        // two ids with the same hash
        let h = m["public"][0]["h"].clone();
        m["public"][1]["h"] = h;
    });
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S2"));
}

#[test]
fn negative_count_mismatch_is_refused_s2() {
    let v = vectors();
    let n = neg(&v, "count_mismatch");
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/manifest.json", |m| m["count"] = n["manifest_count"].clone());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S2"));
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/release.json", |r| r["count"] = n["manifest_count"].clone());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S2"));
}

#[test]
fn negative_wrong_root_is_refused_s2() {
    let v = vectors();
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/release.json", |r| r["release_root"] = "0".repeat(96).into());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S2"));
}

#[test]
fn negative_wrong_signature_is_refused_s3() {
    let v = vectors();
    let mut f = sealed_files(&v);
    let sig = s(&v["signature"], "signature_hex");
    let flipped = format!("{}{}", if sig.starts_with('0') { "1" } else { "0" }, &sig[1..]);
    f.insert("seal/release.sig".into(), format!("{flipped}\n").into_bytes());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
}

#[test]
fn negative_wrong_context_is_refused_s3() {
    let v = vectors();
    let n = neg(&v, "wrong_context");
    assert_eq!(n["expect"], "S3");
    let mut f = sealed_files(&v);
    f.insert("seal/release.sig".into(), format!("{}\n", s(&v["signature"], "signature_wrong_context_hex")).into_bytes());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
}

#[test]
fn negative_text_basis_mismatch_is_refused_s3() {
    let v = vectors();
    let n = neg(&v, "text_basis_mismatch");
    let mut f = sealed_files(&v);
    edit(&mut f, "book.json", |b| b["text_basis"] = n["release_text_basis"].clone());
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
    assert!(rep.results.iter().any(|r| r.rule == "S3" && r.msg.contains("text_basis")));
}

#[test]
fn pin_must_be_the_signing_key_and_confirms_it_s3() {
    let v = vectors();
    let f = sealed_files(&v);
    let rep = verify(&mem(f.clone()), &VerifyOpts { seal_only: true, pin: Some("0".repeat(96)), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
    let rep = verify(&mem(f.clone()), &VerifyOpts { seal_only: true, pin: Some(fp_a(&v)), ..Default::default() });
    assert!(rep.ok() && rep.proven());
    assert!(rep.notes.iter().any(|n| n.contains("NOT CHECKED")), "a pin alone cannot see revocation: said so");
    // seal-only reports S1 as skipped and the result as partial
    assert_eq!(rep.status_of("S1"), Some(Status::Skip));
    assert!(!rep.partial.is_empty());
    // the key B fingerprint does not pin a release signed by A unless a trusted history is given
    let fb = s(&v["key_history"], "key_b_fingerprint");
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, pin: Some(fb), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
}

#[test]
fn trusted_key_history_confirms_and_takes_revocations_from_it_s3() {
    let v = vectors();
    let f = sealed_files(&v);
    let th = trusted_history(&v);
    // release asserted 2026-12-15, key A revoked 2026-12-20: the release stands
    let rep = verify(&mem(f.clone()), &VerifyOpts { seal_only: true, key_history: Some(th.clone()), ..Default::default() });
    assert!(rep.proven(), "{:?}", rep.results);
    assert!(rep.notes.is_empty());
    // a pin that is any key of the trusted history is accepted, one that is not is refused
    let fb = s(&v["key_history"], "key_b_fingerprint");
    let rep = verify(&mem(f.clone()), &VerifyOpts { seal_only: true, key_history: Some(th.clone()), pin: Some(fb), ..Default::default() });
    assert!(rep.proven());
    let rep = verify(&mem(f.clone()), &VerifyOpts { seal_only: true, key_history: Some(th.clone()), pin: Some("1".repeat(96)), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S3"]);
    // a trusted history for another publisher, or a damaged one, is refused
    let mut other = th.clone();
    other["publisher"] = "did:example:someone-else".into();
    assert_eq!(failing_rule(&verify(&mem(f.clone()), &VerifyOpts { seal_only: true, key_history: Some(other), ..Default::default() })), vec!["S3"]);
    let mut bad = th.clone();
    let sg = bad["keys"][1]["endorsement"]["signature"].as_str().unwrap().to_string();
    bad["keys"][1]["endorsement"]["signature"] = format!("{}{}", if sg.starts_with('0') { "1" } else { "0" }, &sg[1..]).into();
    assert_eq!(failing_rule(&verify(&mem(f.clone()), &VerifyOpts { seal_only: true, key_history: Some(bad), ..Default::default() })), vec!["S3"]);
    // key B signed nothing here, but the history parses and B is endorsed by A: B's key entry is valid
    let h = ibf_seal::hist::parse(&th).unwrap();
    assert_eq!(h.pks.len(), 2);
    assert_eq!(h.revoked[0].as_deref(), Some("2026-12-20T00:00:00Z"));
}

#[test]
fn endorsement_and_revocation_messages_match_the_vectors_s3() {
    let v = vectors();
    let kh = &v["key_history"];
    let pka = hex::decode(s(&v["signature"], "public_key_hex")).unwrap();
    let pkb = hex::decode(s(kh, "key_b_public_key_hex")).unwrap();
    let publisher = s(&v["release_payload"], "publisher");
    let rot = keys::rotate_message(&publisher, &keys::fingerprint(&pka), "2026-12-16T00:00:00Z", &pkb);
    assert_eq!(hex::encode(rot), s(kh, "rotate_message_hex"));
    assert_eq!(hex::encode(keys::revoke_message(&keys::fingerprint(&pka), "2026-12-20T00:00:00Z")), s(kh, "revoke_message_hex"));
    // key B's seed gives key B's public key
    let mut sb = [0u8; 32];
    for (i, b) in sb.iter_mut().enumerate() {
        *b = 32 + i as u8;
    }
    assert_eq!(hex::encode(keys::public_key(&sb)), s(kh, "key_b_public_key_hex"));
}

#[test]
fn signature_file_must_be_strict_s0() {
    let v = vectors();
    let sig = s(&v["signature"], "signature_hex");
    for bad in [sig.to_uppercase() + "\n", sig.clone(), format!("{sig}\n\n"), format!(" {sig}\n")] {
        let mut f = sealed_files(&v);
        f.insert("seal/release.sig".into(), bad.into_bytes());
        let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
        assert_eq!(rep.status_of("S0"), Some(Status::Fail));
    }
}

#[test]
fn edition_unsigned_or_edited_is_refused_s5() {
    let v = vectors();
    // unsigned
    let mut f = sealed_files(&v);
    f.remove("seal/editions/ani-1913-v2.r1.sig");
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S5"]);
    assert!(rep.results.iter().any(|r| r.rule == "S5" && r.msg.contains("unsigned")));
    // edited ISBN (still a valid check digit)
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/editions/ani-1913-v2.r1.json", |e| e["isbn"] = "9780306406157".into());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S5"]);
    // a second record dropped in by someone else, signed by nobody
    let mut f = sealed_files(&v);
    let mut e = v["edition_isbn"].clone();
    e["edition_id"] = "ani-1913-v2.r3".into();
    f.insert("seal/editions/ani-1913-v2.r3.json".into(), serde_json::to_vec(&e).unwrap());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S5"]);
    // wrong file name
    let mut f = sealed_files(&v);
    let b = f.remove("seal/editions/ani-1913-v2.r1.json").unwrap();
    f.insert("seal/editions/some-release-tag.json".into(), b);
    assert_eq!(failing_rule(&verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() })), vec!["S5"]);
}

#[test]
fn isbn_edition_vector_is_signed_and_passes_s5() {
    let v = vectors();
    let e = &v["edition_isbn"];
    assert_eq!(edition_hash(e).unwrap(), s(&v, "edition_isbn_hash"));
    assert!(isbn13_ok(&s(e, "isbn")));
    let rep = verify(&mem(sealed_files(&v)), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(rep.status_of("S5"), Some(Status::Pass));
}

#[test]
fn gated_salts_file_in_a_package_is_refused_s0() {
    let v = vectors();
    let mut f = sealed_files(&v);
    f.insert("seal/extra.json".into(), br#"{"format":"ibf-gated-salts/1","salts":{}}"#.to_vec());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(rep.status_of("S0"), Some(Status::Fail));
}

#[test]
fn duplicate_keys_and_floats_in_input_are_refused() {
    let v = vectors();
    // duplicate key in book.json
    let mut f = sealed_files(&v);
    f.insert("book.json".into(), br#"{"collection":"ani-1913-v2","collection":"x","release":"r","text_basis":"as-printed"}"#.to_vec());
    let rep = verify(&mem(f), &VerifyOpts { gated_salts: Some(salts(&v)), ..Default::default() });
    assert!(!rep.ok());
    assert!(parse_strict(br#"{"a":1,"a":2}"#).is_err());
    assert!(parse_strict(br#"{"a":"\ud800"}"#).is_err(), "lone surrogate escape");
    for t in ["5.0", "1e0", "-0", "1.5"] {
        let val = parse_strict(t.as_bytes()).unwrap();
        assert!(jcs(&val).is_err(), "{t} must not be canonicalised");
    }
    assert!(jcs(&parse_strict(b"9007199254740992").unwrap()).is_err());
    assert!(jcs(&parse_strict(b"9007199254740991").unwrap()).is_ok());
}

#[test]
fn special_characters_are_sealed_as_utf8_with_minimal_escapes() {
    let v = vectors();
    let p = v["pieces_public"].as_array().unwrap().iter().find(|p| p["piece"]["id"] == "ani-1913-v2/0016/t02").unwrap();
    let j = jcs(&p["piece"]).unwrap();
    assert_eq!(hex::encode(&j), s(p, "jcs_utf8_hex"));
    let t = String::from_utf8(j).unwrap();
    assert!(t.contains("\\\"q\\\"") && t.contains("\\\\") && t.contains('\u{2028}') && t.contains('\u{13080}') && t.contains('/') && !t.contains("\\u"));
    // the leaf whose source_sha256 is empty
    let l = &v["piece_leaf_empty_source"];
    assert_eq!(piece_hash(&l["piece"]).unwrap(), s(l, "h"));
    let sealed = sealed_piece(&l["piece"], "ani-1913-v2", None, false).unwrap();
    assert_eq!(piece_hash(&sealed).unwrap(), s(l, "h"));
}

#[test]
fn omitting_the_embeddings_field_changes_the_digest() {
    let v = vectors();
    assert_ne!(s(&v, "release_digest_if_embeddings_field_omitted"), s(&v, "release_digest"));
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/release.json", |r| {
        r.as_object_mut().unwrap().remove("embeddings_manifest_hash");
    });
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(failing_rule(&rep).contains(&"S3"), "an absent embeddings_manifest_hash is not the same release");
}

#[test]
fn proof_index_beyond_count_is_refused() {
    let v = vectors();
    let n = &v["merkle"]["negative_proofs"][0];
    assert!(!merkle::check_inclusion(&s(n, "leaf"), n["index"].as_u64().unwrap() as usize, 1, &[], &s(n, "release_root")));
}

#[test]
fn negative_sig_alg_other_than_87_is_refused_s0() {
    let v = vectors();
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/release.json", |r| r["sig_alg"] = "ML-DSA-65".into());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(rep.status_of("S0"), Some(Status::Fail));
    assert!(!rep.ok());
}

#[test]
fn negative_edition_id_prefix_wrong_is_refused_s5() {
    let v = vectors();
    let n = neg(&v, "edition_id_prefix_wrong");
    let mut f = sealed_files(&v);
    let name = "seal/editions/ani-1913-v2.r1.json".to_string();
    edit(&mut f, &name, |e| e["edition_id"] = n["edition_id"].clone());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S5"]);
}

#[test]
fn negative_edition_not_matching_release_or_bad_isbn_s5() {
    let v = vectors();
    let name = "seal/editions/ani-1913-v2.r1.json".to_string();
    let mut f = sealed_files(&v);
    edit(&mut f, &name, |e| e["sealed_release"] = "1".repeat(96).into());
    assert_eq!(failing_rule(&verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() })), vec!["S5"]);
    let mut f = sealed_files(&v);
    edit(&mut f, &name, |e| e["isbn"] = "9780306406158".into()); // wrong check digit
    assert_eq!(failing_rule(&verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() })), vec!["S5"]);
    assert!(isbn13_ok("9780306406157"));
    assert!(!isbn13_ok("9780306406158"));
}

#[test]
fn negative_bad_id_grammar_is_refused_s0() {
    let v = vectors();
    let n = neg(&v, "bad_id_grammar");
    for id in n["ids"].as_array().unwrap() {
        assert!(parse_piece_id(id.as_str().unwrap()).is_none(), "{id} must be refused");
    }
    for ok in ["ani-1913-v2/0016", "ani-1913-v2/0016/t01", "ani-1913-v2/123456/p100"] {
        assert!(parse_piece_id(ok).is_some(), "{ok}");
    }
    let mut f = sealed_files(&v);
    edit(&mut f, "seal/manifest.json", |m| m["public"][0]["id"] = "ani-1913-v2/16".into());
    let rep = verify(&mem(f), &VerifyOpts { seal_only: true, ..Default::default() });
    assert_eq!(rep.status_of("S0"), Some(Status::Fail));
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/16");
}

#[test]
fn id_and_time_grammar() {
    assert!(is_collection("ani-1913-v2") && !is_collection("Ani") && !is_collection("ab") && !is_collection("a--b1"));
    assert!(is_release_tag("stage0/ani-1913-v2/2026-11-25c") && !is_release_tag("/x") && !is_release_tag("a//b"));
    assert!(parse_edition_id("ani-1913-v2.r1").is_some() && parse_edition_id("ani-1913-v2.r0").is_none() && parse_edition_id("ani-1913-v2@1.0").is_none());
    assert!(is_utc_time("2026-12-15T00:00:00Z") && !is_utc_time("2026-12-15T00:00:00+00:00") && !is_utc_time("2026-12-15"));
}

#[test]
fn negative_wrong_salt_is_refused_s6() {
    let v = vectors();
    let n = neg(&v, "wrong_salt");
    let mut salts = salts(&v);
    salts.insert(s(n, "piece_id"), hex::decode(s(n, "salt_hex")).unwrap());
    let rep = verify(&mem(sealed_files(&v)), &VerifyOpts { gated_salts: Some(salts), ..Default::default() });
    assert_eq!(failing_rule(&rep), vec!["S6"]);
    assert_eq!(rep.first_failure().unwrap().piece, "ani-1913-v2/0016/f01");
}

#[test]
fn missing_seal_files_are_refused_and_the_rest_not_run_s0() {
    let v = vectors();
    let mut f = sealed_files(&v);
    f.remove("seal/release.sig");
    let rep = verify(&mem(f), &VerifyOpts::default());
    assert!(!rep.ok());
    assert_eq!(rep.status_of("S0"), Some(Status::Fail));
    assert_eq!(rep.status_of("S3"), Some(Status::NotRun));
}
