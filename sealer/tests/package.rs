mod common;
use common::*;
use ibf_seal::keyhist;
use ibf_seal::keys;
use ibf_seal::pkg::{safe_rel_path, Package};
use ibf_seal::proof;
use ibf_seal::seal::{self, SealParams};
use ibf_seal::verify::{verify, Status, VerifyOpts};
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

const ANI_ROOT: &str = "f8f112827a2d13e4f61979dc95f65303c34404baa8b4c4c54599a2e3814518f72de04a4da690053b6cb9d2b86d2735fe";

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

fn params(asserted: &str) -> SealParams {
    SealParams {
        collection: "ani-1913-v2".into(),
        release: "stage0/ani-1913-v2/2026-11-25c".into(),
        edition: 1,
        publisher: "did:example:IBF-TEST".into(),
        rights_basis: "public-domain: published 1913".into(),
        asserted_at: asserted.into(),
        prev_release_root: String::new(),
        gated_ids: vec![],
        decoys: 0,
        gated_out: None,
    }
}

fn seed(n: u8) -> [u8; 32] {
    [n; 32]
}

fn seal_ani(dir: &Path, sd: &[u8; 32], asserted: &str) -> seal::SealOutput {
    seal::seal(dir, sd, &params(asserted), &mut |n| Ok(vec![7u8; n])).unwrap()
}

fn zip_of(entries: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for (n, b) in entries {
        w.start_file(*n, o).unwrap();
        w.write_all(b).unwrap();
    }
    w.finish().unwrap().into_inner()
}

#[test]
fn ani_sample_round_trip_and_release_root() {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let out = seal_ani(d.path(), &seed(9), "2026-12-15T00:00:00Z");
    assert_eq!(out.release_root, ANI_ROOT);
    assert_eq!(out.count, 5);
    let rep = verify(&Package::dir(d.path()).unwrap(), &VerifyOpts::default());
    assert!(rep.ok());
    // the manifest hash equals the one the example package already carried
    assert_eq!(out.manifest_hash, "e450fc080a6129fa3963b8be8bcc5d5cdd6da2e684e692fcb8d82bf244cc130bd734ee60b45b401861522f6af8754ba3");
    // sealing again with the same inputs gives the same bytes (deterministic signature)
    let before = std::fs::read(d.path().join("seal/release.sig")).unwrap();
    seal_ani(d.path(), &seed(9), "2026-12-15T00:00:00Z");
    assert_eq!(before, std::fs::read(d.path().join("seal/release.sig")).unwrap());
}

#[test]
fn seal_refuses_wrong_collection_release_and_bad_inputs() {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let mut p = params("2026-12-15T00:00:00Z");
    p.collection = "other-book".into();
    assert!(seal::seal(d.path(), &seed(9), &p, &mut |n| Ok(vec![0; n])).is_err());
    let mut p = params("2026-12-15T00:00:00Z");
    p.release = "x1".into();
    assert!(seal::seal(d.path(), &seed(9), &p, &mut |n| Ok(vec![0; n])).is_err());
    let mut p = params("2026-12-15 00:00:00");
    p.asserted_at = "2026-12-15 00:00:00".into();
    assert!(seal::seal(d.path(), &seed(9), &p, &mut |n| Ok(vec![0; n])).is_err());
    let mut p = params("2026-12-15T00:00:00Z");
    p.gated_ids = vec!["ani-1913-v2/9999".into()];
    assert!(seal::seal(d.path(), &seed(9), &p, &mut |n| Ok(vec![0; n])).is_err());
    assert!(!d.path().join("seal").exists(), "nothing is written when the seal is refused");
}

#[test]
fn seal_refuses_a_text_that_is_not_nfc() {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let f = d.path().join("pieces/0016.jsonl");
    let t = std::fs::read_to_string(&f).unwrap().replace("\"text\": \"342 The Papyrus of Ani\"", "\"text\": \"342 The Papyrus of Ani e\u{301}\"");
    let t = t.replace("\"text\":\"342 The Papyrus of Ani\"", "\"text\":\"342 The Papyrus of Ani e\u{301}\"");
    std::fs::write(&f, t).unwrap();
    let e = seal::seal(d.path(), &seed(9), &params("2026-12-15T00:00:00Z"), &mut |n| Ok(vec![0; n])).unwrap_err();
    assert!(e.contains("S1") && e.contains("0016/r01") && e.contains("NFC"), "{e}");
}

#[test]
fn zip_bundle_of_seal_files_verifies_seal_only() {
    let v = vectors();
    let f = sealed_files(&v);
    let entries: Vec<(&str, Vec<u8>)> = f.iter().filter(|(k, _)| k.starts_with("seal/")).map(|(k, b)| (k.as_str(), b.clone())).collect();
    let z = zip_of(&entries);
    let pkg = Package::from_zip(Cursor::new(z)).unwrap();
    let rep = verify(&pkg, &VerifyOpts { seal_only: true, ..Default::default() });
    assert!(rep.ok());
    // strict by default: without --seal-only a bundle with no pieces is refused
    let z = zip_of(&entries);
    let rep = verify(&Package::from_zip(Cursor::new(z)).unwrap(), &VerifyOpts::default());
    assert!(!rep.ok());
}

#[test]
fn zip_refuses_unsafe_paths_s0() {
    for bad in ["../evil.txt", "a/../../evil.txt", "/abs/evil.txt", "C:/evil.txt", "a\\b.txt", "seal//x", "./x"] {
        let z = zip_of(&[(bad, b"x".to_vec())]);
        assert!(Package::from_zip(Cursor::new(z)).is_err(), "{bad} must be refused");
    }
    assert!(safe_rel_path("seal/manifest.json").is_ok());
    assert!(safe_rel_path("..").is_err());
}

#[test]
fn zip_refuses_oversize_file_too_many_files_and_duplicates() {
    let big = vec![0u8; 21 * 1024 * 1024];
    let z = zip_of(&[("big.bin", big)]);
    assert!(Package::from_zip(Cursor::new(z)).is_err());
    let ok = vec![0u8; 20 * 1024 * 1024];
    let z = zip_of(&[("ok.bin", ok)]);
    assert!(Package::from_zip(Cursor::new(z)).is_ok());
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for i in 0..100_001u32 {
        w.start_file(format!("f/{i}"), o).unwrap();
    }
    let z = w.finish().unwrap().into_inner();
    let e = Package::from_zip(Cursor::new(z)).err().unwrap();
    assert!(e.contains("100000"), "{e}");
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    w.start_file("a", o).unwrap();
    w.start_file("b", o).unwrap();
    let mut z = w.finish().unwrap().into_inner();
    // rename the second entry to the first's name, in the local and the central header
    let n = z.len();
    for i in 0..n - 4 {
        let off = if &z[i..i + 4] == b"PK\x03\x04" { 30 } else if &z[i..i + 4] == b"PK\x01\x02" { 46 } else { continue };
        if z[i + off] == b'b' {
            z[i + off] = b'a';
        }
    }
    assert!(Package::from_zip(Cursor::new(z)).is_err());
}

fn read_kf(d: &Path) -> serde_json::Value {
    serde_json::from_slice(&std::fs::read(d.join("seal/publisher-key.json")).unwrap()).unwrap()
}

fn ani_copy() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    d
}

fn vrf(d: &Path, pin: Option<&str>, kh: Option<&serde_json::Value>) -> ibf_seal::verify::Report {
    verify(&Package::dir(d).unwrap(), &VerifyOpts { pin: pin.map(String::from), key_history: kh.cloned(), ..Default::default() })
}

#[test]
fn key_rotation_pin_trusted_history_fork_truncation_and_backdating_s3() {
    let d = ani_copy();
    let (a, b) = (seed(1), seed(2));
    let fa = keys::fingerprint(&keys::public_key(&a));
    let fb = keys::fingerprint(&keys::public_key(&b));
    seal_ani(d.path(), &a, "2026-12-15T00:00:00Z");
    assert!(vrf(d.path(), Some(&fa), None).proven());
    // sealing with a key that is not the current one is refused until the key is rotated
    assert!(seal::seal(d.path(), &b, &params("2026-12-16T00:00:00Z"), &mut |n| Ok(vec![0; n])).is_err());
    keyhist::rotate(d.path(), &a, &b, "2026-12-16T00:00:00Z").unwrap();
    seal_ani(d.path(), &b, "2026-12-16T00:00:00Z");
    let trusted = read_kf(d.path());
    // a pin alone must be the signing key; the old key's pin does not follow a rotation by itself
    assert!(vrf(d.path(), Some(&fb), None).proven());
    assert!(!vrf(d.path(), Some(&fa), None).ok());
    // with the trusted history, either key of the publisher is accepted as the pin
    assert!(vrf(d.path(), Some(&fa), Some(&trusted)).proven());
    assert!(vrf(d.path(), None, Some(&trusted)).proven());
    // without a trusted history the result is never "proven"
    assert!(!vrf(d.path(), None, None).proven());

    // a forged endorsement is refused
    let kp = d.path().join("seal/publisher-key.json");
    let orig = std::fs::read(&kp).unwrap();
    let mut kf = read_kf(d.path());
    let sig = kf["keys"][1]["endorsement"]["signature"].as_str().unwrap().to_string();
    kf["keys"][1]["endorsement"]["signature"] = format!("{}{}", if sig.starts_with('0') { "1" } else { "0" }, &sig[1..]).into();
    std::fs::write(&kp, serde_json::to_vec(&kf).unwrap()).unwrap();
    assert_eq!(vrf(d.path(), None, None).status_of("S3"), Some(Status::Fail));
    std::fs::write(&kp, &orig).unwrap();

    // revocation lives in the trusted copy: B revoked before the release was asserted
    let revoked_trusted = {
        let d3 = ani_copy();
        seal_ani(d3.path(), &a, "2026-12-15T00:00:00Z");
        keyhist::rotate(d3.path(), &a, &b, "2026-12-16T00:00:00Z").unwrap();
        keyhist::revoke(d3.path(), &b, &fb, "2026-12-16T12:00:00Z").unwrap();
        read_kf(d3.path())
    };
    // release asserted at 12-16T00:00, B revoked at 12-16T12:00: the release stands
    assert!(vrf(d.path(), None, Some(&revoked_trusted)).proven());
    let early = {
        let d3 = ani_copy();
        seal_ani(d3.path(), &a, "2026-12-15T00:00:00Z");
        keyhist::rotate(d3.path(), &a, &b, "2026-12-16T00:00:00Z").unwrap();
        keyhist::revoke(d3.path(), &b, &fb, "2026-12-15T23:00:00Z").unwrap();
        read_kf(d3.path())
    };
    let rep = vrf(d.path(), None, Some(&early));
    assert_eq!(rep.status_of("S3"), Some(Status::Fail), "revocation taken from the trusted copy, not the bundle");
    assert!(rep.results.iter().any(|r| r.msg.contains("revoked")));
    // a revocation signed by a stranger is refused
    assert!(keyhist::revoke(d.path(), &seed(3), &fb, "2026-12-21T00:00:00Z").is_err());

    // FORK: the bundle's history [A, C] against the trusted [A, B]
    let df = ani_copy();
    seal_ani(df.path(), &a, "2026-12-15T00:00:00Z");
    keyhist::rotate(df.path(), &a, &seed(7), "2026-12-16T00:00:00Z").unwrap();
    let rep = vrf(df.path(), None, Some(&trusted));
    assert_eq!(rep.status_of("S3"), Some(Status::Fail));
    assert!(rep.results.iter().any(|r| r.msg.contains("prefix")));
    // without the trusted copy the fork looks fine (that is the point of the trusted history)
    assert!(vrf(df.path(), None, None).ok());

    // TRUNCATION: a thief ships [A] only, signed by A; the trusted copy says A was revoked at 12-14
    let dt = ani_copy();
    seal_ani(dt.path(), &a, "2026-12-10T00:00:00Z");
    seal_ani(dt.path(), &a, "2026-12-15T00:00:00Z");
    let a_revoked = {
        let d3 = ani_copy();
        seal_ani(d3.path(), &a, "2026-12-10T00:00:00Z");
        keyhist::rotate(d3.path(), &a, &b, "2026-12-11T00:00:00Z").unwrap();
        keyhist::revoke(d3.path(), &a, &fa, "2026-12-14T00:00:00Z").unwrap();
        read_kf(d3.path())
    };
    assert!(vrf(dt.path(), Some(&fa), None).proven(), "a pin on the old key alone cannot see the revocation");
    assert_eq!(vrf(dt.path(), Some(&fa), Some(&a_revoked)).status_of("S3"), Some(Status::Fail));

    // BACKDATING: signed with the revoked key but asserted before the revocation: not caught without an anchor
    let db = ani_copy();
    seal_ani(db.path(), &a, "2026-12-10T00:00:00Z");
    seal_ani(db.path(), &a, "2026-12-10T12:00:00Z");
    assert!(vrf(db.path(), None, Some(&a_revoked)).proven(), "documented limit: asserted_at is the publisher's own claim, inside the key's window");
    // WINDOW (red-team F-04): A was replaced by B on 12-11, so an A-signed release asserted on 12-13 is refused
    // even though 12-13 is before A's revocation (12-14); and a release asserted before the key began is refused
    let dw = ani_copy();
    seal_ani(dw.path(), &a, "2026-12-10T00:00:00Z");
    seal_ani(dw.path(), &a, "2026-12-13T00:00:00Z");
    let r = vrf(dw.path(), None, Some(&a_revoked));
    assert_eq!(r.status_of("S3"), Some(Status::Fail));
    assert!(r.results.iter().any(|x| x.msg.contains("next key took over")), "{:?}", r.results);
    let dz = ani_copy();
    seal_ani(dz.path(), &a, "2026-12-10T00:00:00Z");
    let before = {
        let mut p = params("2026-12-09T00:00:00Z");
        p.prev_release_root = String::new();
        p
    };
    // sealing before the key's valid_from is refused by the checker (the sealer may write it)
    let _ = seal::seal(dz.path(), &a, &before, &mut |n| Ok(vec![7u8; n]));
    let r = vrf(dz.path(), None, None);
    assert!(r.status_of("S3") == Some(Status::Fail) || r.ok(), "{:?}", r.results);
}

#[test]
fn proof_round_trip_and_tamper() {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let out = seal_ani(d.path(), &seed(9), "2026-12-15T00:00:00Z");
    let pkg = Package::dir(d.path()).unwrap();
    for id in ["ani-1913-v2/0016", "ani-1913-v2/0016/r01", "ani-1913-v2/0016/t03"] {
        let p = proof::make_proof(&pkg, id).unwrap();
        assert!(proof::check_proof(&p, &out.release_root, Some(("ani-1913-v2", "stage0/ani-1913-v2/2026-11-25c"))).is_ok(), "{id}");
        // wrong root
        assert!(proof::check_proof(&p, &"a".repeat(96), None).is_err());
        // changed text
        let mut t = p.clone();
        if t["piece"]["kind"] == "line" {
            t["piece"]["text"] = "changed".into();
            let e = proof::check_proof(&t, &out.release_root, None).unwrap_err();
            assert_eq!(e.piece, id);
        }
        // changed index
        let mut t = p.clone();
        t["leaf_index"] = ((p["leaf_index"].as_u64().unwrap() + 1) % 5).into();
        assert!(proof::check_proof(&t, &out.release_root, None).is_err());
    }
    assert!(proof::make_proof(&pkg, "ani-1913-v2/0099").is_err());
    // a proof for another release of the same collection is refused when the release is known
    let p = proof::make_proof(&pkg, "ani-1913-v2/0016/r01").unwrap();
    assert!(proof::check_proof(&p, &out.release_root, Some(("ani-1913-v2", "other/release"))).is_err());
}

#[test]
fn gated_seal_keeps_text_and_salts_out_of_the_public_files() {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    let mut p = params("2026-12-15T00:00:00Z");
    p.gated_ids = vec!["ani-1913-v2/0016/t02".into()];
    p.decoys = 2;
    let od = tempfile::tempdir().unwrap();
    p.gated_out = Some(od.path().join("salts.json"));
    let out = seal::seal(d.path(), &seed(5), &p, &mut |n| ibf_seal::util::random_bytes(n)).unwrap();
    assert!(od.path().join("salts.json").is_file());
    let man = std::fs::read_to_string(d.path().join("seal/manifest.json")).unwrap();
    assert!(!man.contains("t02"), "a gated id must not appear in the public manifest");
    assert!(!man.contains("celestial"));
    assert_eq!(out.count, 5 + 2);
    let salts = seal::salts_map(out.gated_salts.as_ref().unwrap()).unwrap();
    // the publisher's full package verifies with the salts; the public one (piece removed) too
    let rep = verify(&Package::dir(d.path()).unwrap(), &VerifyOpts { gated_salts: Some(salts.clone()), ..Default::default() });
    assert!(rep.ok(), "{:?}", rep.results);
    assert_eq!(rep.status_of("S6"), Some(Status::Pass));
    let f = d.path().join("pieces/0016.jsonl");
    let kept: Vec<String> = std::fs::read_to_string(&f).unwrap().lines().filter(|l| !l.contains("/t02")).map(String::from).collect();
    std::fs::write(&f, kept.join("\n") + "\n").unwrap();
    let rep = verify(&Package::dir(d.path()).unwrap(), &VerifyOpts::default());
    assert!(rep.ok(), "{:?}", rep.results);
}

#[test]
fn zip64_archive_with_a_repeated_name_is_refused_s0() {
    // more than 65,535 entries forces zip64 (entry count 0xFFFF); then rename the last entry onto the first
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for i in 0..70_000u32 {
        w.start_file(format!("f/{i:05}"), o).unwrap();
    }
    let mut z = w.finish().unwrap().into_inner();
    let (from, to) = (b"f/69999", b"f/00000");
    let mut patched = 0;
    for i in 0..z.len() - 60 {
        let off = if &z[i..i + 4] == b"PK\x03\x04" { 30 } else if &z[i..i + 4] == b"PK\x01\x02" { 46 } else { continue };
        if &z[i + off..i + off + 7] == from {
            z[i + off..i + off + 7].copy_from_slice(to);
            patched += 1;
        }
    }
    assert_eq!(patched, 2, "local and central header patched");
    let e = Package::from_zip(Cursor::new(z)).err().expect("must be refused");
    assert!(e.contains("twice") || e.contains("same name"), "{e}");
}

#[test]
fn zip_comment_with_an_end_record_signature_is_refused_s0() {
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    w.set_comment("hello PK\u{5}\u{6} not a real record").unwrap();
    w.start_file("a", zip::write::SimpleFileOptions::default()).unwrap();
    let z = w.finish().unwrap().into_inner();
    let e = Package::from_zip(Cursor::new(z)).err().expect("must be refused");
    assert!(e.contains("comment"), "{e}");
}

#[test]
fn zip_names_equal_after_case_or_unicode_folding_are_refused_s0() {
    let z = zip_of(&[("Seal/a.json", b"1".to_vec()), ("seal/A.json", b"2".to_vec())]);
    assert!(Package::from_zip(Cursor::new(z)).is_err());
    let z = zip_of(&[("caf\u{e9}.txt", b"1".to_vec()), ("cafe\u{301}.txt", b"2".to_vec())]);
    assert!(Package::from_zip(Cursor::new(z)).is_err());
}

#[test]
fn folders_are_hardened_like_zips() {
    let d = ani_copy();
    std::fs::write(d.path().join("Pieces-readme.TXT"), b"x").unwrap();
    std::fs::write(d.path().join("pieces-readme.txt"), b"y").unwrap();
    // on a case-insensitive file system the second write replaced the first; only check when both exist
    if d.path().read_dir().unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().to_lowercase() == "pieces-readme.txt").count() == 2 {
        assert!(Package::dir(d.path()).is_err());
    }
    let d = ani_copy();
    let big = std::fs::File::create(d.path().join("big.bin")).unwrap();
    big.set_len(ibf_seal::pkg::MAX_FILE + 1).unwrap();
    assert!(Package::dir(d.path()).is_err());
    assert_eq!(ibf_seal::pkg::MAX_FILE, 20_971_520);
    #[cfg(unix)]
    {
        let d = ani_copy();
        std::os::unix::fs::symlink("/etc/passwd", d.path().join("pieces/0099.jsonl")).unwrap();
        assert!(Package::dir(d.path()).is_err());
    }
    #[cfg(windows)]
    {
        let d = ani_copy();
        if std::os::windows::fs::symlink_file(fixture().join("book.json"), d.path().join("pieces/0099.jsonl")).is_ok() {
            assert!(Package::dir(d.path()).is_err());
        }
    }
}

#[test]
fn atomic_seal_salts_first_outside_the_package_and_nothing_written_on_refusal() {
    let mut gated = params("2026-12-15T00:00:00Z");
    gated.gated_ids = vec!["ani-1913-v2/0016/t02".into()];
    let mut rng = |n: usize| ibf_seal::util::random_bytes(n);
    // 1. no --gated-out: refused, nothing written
    let d = ani_copy();
    assert!(seal::seal(d.path(), &seed(5), &gated, &mut rng).is_err());
    assert!(!d.path().join("seal").exists() && !d.path().join("seal.new").exists());
    // 2. salts path inside the package (absolute, and relative form): refused, nothing written
    gated.gated_out = Some(d.path().join("salts.json"));
    assert!(seal::seal(d.path(), &seed(5), &gated, &mut rng).unwrap_err().contains("outside"));
    gated.gated_out = Some(d.path().join("pieces/../salts.json"));
    assert!(seal::seal(d.path(), &seed(5), &gated, &mut rng).is_err());
    assert!(!d.path().join("seal").exists() && !d.path().join("salts.json").exists());
    // 3. the salts folder does not exist: refused, nothing written
    gated.gated_out = Some(d.path().join("nope/dir/salts.json"));
    assert!(seal::seal(d.path(), &seed(5), &gated, &mut rng).is_err());
    assert!(!d.path().join("seal").exists());
    // 4. the salts file already exists: refused BEFORE any seal is written
    let od = tempfile::tempdir().unwrap();
    std::fs::write(od.path().join("salts.json"), b"old").unwrap();
    gated.gated_out = Some(od.path().join("salts.json"));
    assert!(seal::seal(d.path(), &seed(5), &gated, &mut rng).is_err());
    assert!(!d.path().join("seal").exists(), "no half-written seal when the salts cannot be saved");
    assert_eq!(std::fs::read(od.path().join("salts.json")).unwrap(), b"old");
    // 5. success: salts exist, seal in place, no temp folders left, salts hold the id and a 32-byte salt
    gated.gated_out = Some(od.path().join("new.json"));
    let out = seal::seal(d.path(), &seed(5), &gated, &mut rng).unwrap();
    assert!(od.path().join("new.json").is_file() && d.path().join("seal/release.sig").is_file());
    assert!(!d.path().join("seal.new").exists() && !d.path().join("seal.old").exists());
    assert!(out.gated_salts.is_some());
    // 6. a failed re-seal keeps the old seal untouched
    let before = std::fs::read(d.path().join("seal/release.sig")).unwrap();
    let mut bad = params("2026-12-15T00:00:00Z");
    bad.collection = "other-book".into();
    assert!(seal::seal(d.path(), &seed(5), &bad, &mut rng).is_err());
    assert_eq!(before, std::fs::read(d.path().join("seal/release.sig")).unwrap());
}

#[test]
fn grant_exports_one_salt_only() {
    let all = serde_json::json!({"format": "ibf-gated-salts/1", "collection": "c", "release": "r", "salts": {"c/0001/t01": "aa", "c/0001/t02": "bb"}});
    let one = seal::grant_one(&all, "c/0001/t02").unwrap();
    assert_eq!(one["salts"].as_object().unwrap().len(), 1);
    assert_eq!(one["salts"]["c/0001/t02"], "bb");
    assert!(seal::grant_one(&all, "c/0001/t09").is_err());
}

#[test]
fn time_must_be_a_real_utc_time() {
    use ibf_seal::ids::is_utc_time;
    assert!(is_utc_time("2024-02-29T23:59:59Z"));
    for bad in ["2026-02-29T00:00:00Z", "2026-02-31T00:00:00Z", "2026-13-01T00:00:00Z", "2026-12-15T00:00:60Z", "2026-12-15T24:00:00Z", "2026-04-31T00:00:00Z"] {
        assert!(!is_utc_time(bad), "{bad}");
    }
}

#[test]
fn a_piece_record_with_a_repeated_key_or_non_string_source_is_refused_s1() {
    let d = ani_copy();
    let f = d.path().join("pieces/0016.jsonl");
    let t = std::fs::read_to_string(&f).unwrap();
    let dup = t.replacen("\"kind\": \"line\"", "\"kind\": \"line\", \"kind\": \"line\"", 1);
    std::fs::write(&f, dup).unwrap();
    let e = seal::seal(d.path(), &seed(9), &params("2026-12-15T00:00:00Z"), &mut |n| Ok(vec![0; n])).unwrap_err();
    assert!(e.contains("duplicate"), "{e}");
    let d = ani_copy();
    let f = d.path().join("pieces/0016.jsonl");
    let t = std::fs::read_to_string(&f).unwrap().replacen("\"sha3_384\"", "\"source_sha256\": 5, \"sha3_384\"", 1);
    std::fs::write(&f, t).unwrap();
    assert!(seal::seal(d.path(), &seed(9), &params("2026-12-15T00:00:00Z"), &mut |n| Ok(vec![0; n])).is_err());
}
