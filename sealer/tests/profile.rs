//! Profile text-book/1: a leaf seals as {id, kind, printed_page} with no image key, and the sealer
//! refuses a package whose profile and leaf records disagree. Test data only.
use ibf_seal::pkg::Package;
use ibf_seal::seal::{self, SealParams};
use ibf_seal::verify::{verify, VerifyOpts};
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
fn params() -> SealParams {
    SealParams {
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
    }
}
fn set_profile(d: &Path, profile: &str) {
    let p = d.join("book.json");
    let mut b: Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
    b["profile"] = profile.into();
    if profile == "text-book/1" {
        b["files"].as_object_mut().map(|f| f.remove("images"));
    }
    std::fs::write(p, serde_json::to_vec_pretty(&b).unwrap()).unwrap();
}
fn strip_images(d: &Path) {
    let _ = std::fs::remove_file(d.join("images.json"));
    let _ = std::fs::remove_dir_all(d.join("media"));
    let f = d.join("pieces/0016.jsonl");
    let out: Vec<String> = std::fs::read_to_string(&f)
        .unwrap()
        .lines()
        .map(|l| {
            let mut v: Value = serde_json::from_str(l).unwrap();
            if v["kind"] == "leaf" {
                for k in ["image", "width", "height", "box"] {
                    v.as_object_mut().unwrap().remove(k);
                }
            }
            serde_json::to_string(&v).unwrap()
        })
        .collect();
    std::fs::write(f, out.join("\n") + "\n").unwrap();
}
fn text_copy() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    set_profile(d.path(), "text-book/1");
    strip_images(d.path());
    d
}
fn seal_it(d: &Path) -> Result<seal::SealOutput, String> {
    seal::seal(d, &[9u8; 32], &params(), &mut |n| Ok(vec![7u8; n]))
}

#[test]
fn text_book_leaf_seals_without_an_image_key_and_verifies() {
    let d = text_copy();
    let out = seal_it(d.path()).unwrap();
    let pkg = Package::dir(d.path()).unwrap();
    let rep = verify(&pkg, &VerifyOpts::default());
    assert!(rep.ok(), "{:?}", rep.results);
    // the sealed leaf is exactly {id, kind, printed_page}
    let book: Value = serde_json::from_slice(&pkg.read("book.json").unwrap()).unwrap();
    let pieces = ibf_seal::pieces::load_pieces(&pkg, &book, false).unwrap();
    assert_eq!(pieces["ani-1913-v2/0016"], json!({"id": "ani-1913-v2/0016", "kind": "leaf", "printed_page": "342"}));
    // a different tree from the page-image form of the same text
    assert_ne!(out.release_root, "f8f112827a2d13e4f61979dc95f65303c34404baa8b4c4c54599a2e3814518f72de04a4da690053b6cb9d2b86d2735fe");
}

#[test]
fn profile_and_leaf_records_must_agree() {
    // text-book/1 with an images.json
    let d = text_copy();
    std::fs::write(d.path().join("images.json"), b"{}").unwrap();
    assert!(seal_it(d.path()).unwrap_err().contains("images.json"));
    // text-book/1 with media/
    let d = text_copy();
    std::fs::create_dir_all(d.path().join("media")).unwrap();
    std::fs::write(d.path().join("media/0016.webp"), b"x").unwrap();
    assert!(seal_it(d.path()).is_err());
    // text-book/1 leaf that still carries an image, a width, a box
    for key in ["image", "width", "height", "box"] {
        let d = text_copy();
        let f = d.path().join("pieces/0016.jsonl");
        let s = std::fs::read_to_string(&f).unwrap();
        let mut lines: Vec<String> = s.lines().map(String::from).collect();
        let mut v: Value = serde_json::from_str(&lines[0]).unwrap();
        v[key] = if key == "image" { json!({"media_type": "image/webp", "sha3_384": "a".repeat(96), "bytes": 5}) } else { json!([1, 2, 3, 4]) };
        lines[0] = serde_json::to_string(&v).unwrap();
        std::fs::write(&f, lines.join("\n") + "\n").unwrap();
        let e = seal_it(d.path()).unwrap_err();
        assert!(e.contains("B7t") || e.contains(key), "{key}: {e}");
    }
    // page-image-book/1 whose leaf has no image
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    strip_images(d.path());
    assert!(seal_it(d.path()).is_err());
    // an unknown profile
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    set_profile(d.path(), "other-book/9");
    assert!(seal_it(d.path()).unwrap_err().contains("profile"));
    // the page-image form still seals to the known root
    let d = tempfile::tempdir().unwrap();
    copy_dir(&fixture(), d.path());
    assert!(seal_it(d.path()).is_ok());
}
