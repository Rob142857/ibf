use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

fn bin() -> Command {
    Command::new(env!("CARGO_BIN_EXE_ibf-seal"))
}

fn run(args: &[&str]) -> Output {
    bin().args(args).output().unwrap()
}

fn out(o: &Output) -> String {
    format!("{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr))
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

fn all_files(d: &Path, acc: &mut Vec<PathBuf>) {
    for e in std::fs::read_dir(d).unwrap() {
        let p = e.unwrap().path();
        if p.is_dir() {
            all_files(&p, acc)
        } else {
            acc.push(p)
        }
    }
}

const ANI_ROOT: &str = "f8f112827a2d13e4f61979dc95f65303c34404baa8b4c4c54599a2e3814518f72de04a4da690053b6cb9d2b86d2735fe";

#[test]
fn cli_round_trip_never_shows_the_seed_and_exit_codes_are_honest() {
    let d = tempfile::tempdir().unwrap();
    let pkg = d.path().join("pkg");
    copy_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample"), &pkg);
    let seedf = d.path().join("test.seed");
    let seeds = seedf.to_str().unwrap();

    let k = run(&["keygen", "--out", seeds]);
    assert!(k.status.success());
    let fp = String::from_utf8_lossy(&k.stdout).trim().to_string();
    assert_eq!(fp.len(), 96);
    assert_eq!(std::fs::read(&seedf).unwrap().len(), 32);
    assert_eq!(run(&["keygen", "--out", seeds]).status.code(), Some(2), "keygen never overwrites a seed");
    assert_eq!(String::from_utf8_lossy(&run(&["fingerprint", "--seed", seeds]).stdout).trim(), fp);

    let seed_raw = std::fs::read(&seedf).unwrap();
    let seed_hex = hex::encode(&seed_raw);

    let pk = pkg.to_str().unwrap();
    let s = run(&[
        "seal", pk, "--seed", seeds, "--collection", "ani-1913-v2", "--release", "stage0/ani-1913-v2/2026-11-25c", "--edition", "1",
        "--publisher", "did:example:IBF-THROWAWAY-TEST", "--rights-basis", "public-domain: published 1913", "--asserted-at", "2026-12-15T00:00:00Z",
    ]);
    assert!(s.status.success(), "{}", out(&s));
    assert!(out(&s).contains(ANI_ROOT));
    for f in ["manifest.json", "release.json", "release.sig", "publisher-key.json", "editions/ani-1913-v2.r1.json", "editions/ani-1913-v2.r1.sig"] {
        assert!(pkg.join("seal").join(f).is_file(), "{f}");
    }

    // no pin, no trusted history: every rule passes but the answer is NOT PROVEN (exit 3), never a plain pass
    let v = run(&["verify", pk]);
    assert_eq!(v.status.code(), Some(3), "{}", out(&v));
    assert!(out(&v).contains("NOT PROVEN"));
    assert!(!out(&v).contains("RESULT: PASS"));
    let v = run(&["verify", pk, "--pin", &fp]);
    assert_eq!(v.status.code(), Some(0), "{}", out(&v));
    assert!(out(&v).contains("RESULT: PASS (all rules pass)"));
    let kh = pkg.join("seal/publisher-key.json");
    assert_eq!(run(&["verify", pk, "--key-history", kh.to_str().unwrap()]).status.code(), Some(0));
    assert_eq!(run(&["verify", pk, "--pin", &"a".repeat(96)]).status.code(), Some(1));
    let j = run(&["verify", pk, "--json"]);
    assert!(out(&j).contains("\"ok\": true"));

    // proof + verify-proof
    let pf = d.path().join("proof.json");
    let p = run(&["proof", pk, "ani-1913-v2/0016/t02", "--out", pf.to_str().unwrap()]);
    assert!(p.status.success(), "{}", out(&p));
    let vp = run(&["verify-proof", pf.to_str().unwrap(), "--root", ANI_ROOT]);
    assert_eq!(vp.status.code(), Some(0), "{}", out(&vp));
    // from a package: needs a pin or a trusted key history, otherwise NOT PROVEN (exit 3)
    let np = run(&["verify-proof", pf.to_str().unwrap(), "--package", pk]);
    assert_eq!(np.status.code(), Some(3), "{}", out(&np));
    assert!(out(&np).contains("NOT PROVEN"));
    let vp = run(&["verify-proof", pf.to_str().unwrap(), "--package", pk, "--pin", &fp]);
    assert_eq!(vp.status.code(), Some(0), "{}", out(&vp));
    assert_eq!(run(&["verify-proof", pf.to_str().unwrap(), "--package", pk, "--pin", &"a".repeat(96)]).status.code(), Some(2));
    assert_eq!(run(&["verify-proof", pf.to_str().unwrap(), "--root", &"b".repeat(96)]).status.code(), Some(1));

    // the seed appears nowhere: not in any output, not in any file of the package
    let mut files = vec![];
    all_files(&pkg, &mut files);
    for f in files {
        let b = std::fs::read(&f).unwrap();
        assert!(!b.windows(32).any(|w| w == seed_raw.as_slice()), "raw seed in {}", f.display());
        assert!(!String::from_utf8_lossy(&b).contains(&seed_hex), "hex seed in {}", f.display());
    }
    for o in [&k, &s, &v, &p, &vp] {
        assert!(!out(o).contains(&seed_hex));
    }

    // a changed word is refused, with rule id and piece id, exit 1
    let pieces = pkg.join("pieces/0016.jsonl");
    let t = std::fs::read_to_string(&pieces).unwrap().replace("gods", "godz");
    std::fs::write(&pieces, t).unwrap();
    let v = run(&["verify", pk, "--pin", &fp]);
    assert_eq!(v.status.code(), Some(1));
    let o = out(&v);
    assert!(o.contains("FAIL S1 [ani-1913-v2/0016/t01]"), "{o}");
    assert!(o.contains("RESULT: FAILED"));
    // grant: one salt only (no gated pieces here, so it is refused)
    assert_eq!(run(&["grant", "nope.json", "x/0001", "--out", d.path().join("g.json").to_str().unwrap()]).status.code(), Some(2));
}

#[test]
fn seed_from_stdin_and_hex_seed_file_work() {
    let d = tempfile::tempdir().unwrap();
    let hexf = d.path().join("hex.seed");
    std::fs::write(&hexf, format!("{}\n", hex::encode([3u8; 32]))).unwrap();
    let a = run(&["fingerprint", "--seed", hexf.to_str().unwrap()]);
    let mut c = bin().args(["fingerprint", "--seed", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    c.stdin.take().unwrap().write_all(&[3u8; 32]).unwrap();
    let b = c.wait_with_output().unwrap();
    assert_eq!(a.stdout, b.stdout);
    // a bad seed never echoes its content
    let bad = d.path().join("bad.seed");
    std::fs::write(&bad, "this-is-secret-but-wrong").unwrap();
    let e = run(&["fingerprint", "--seed", bad.to_str().unwrap()]);
    assert_eq!(e.status.code(), Some(2));
    assert!(!out(&e).contains("secret"));
}

#[test]
fn verify_zip_bundle_via_cli_and_refuse_unreadable() {
    let d = tempfile::tempdir().unwrap();
    let pkg = d.path().join("pkg");
    copy_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample"), &pkg);
    let seedf = d.path().join("s.seed");
    run(&["keygen", "--out", seedf.to_str().unwrap()]);
    let s = run(&[
        "seal", pkg.to_str().unwrap(), "--seed", seedf.to_str().unwrap(), "--collection", "ani-1913-v2", "--release", "stage0/ani-1913-v2/2026-11-25c",
        "--edition", "2", "--publisher", "did:example:X", "--rights-basis", "test",
    ]);
    assert!(s.status.success(), "{}", out(&s));
    assert!(out(&s).contains("ani-1913-v2.r2"));
    // zip the seal/ folder only
    let zf = d.path().join("bundle.zip");
    {
        let mut w = zip::ZipWriter::new(std::fs::File::create(&zf).unwrap());
        let o = zip::write::SimpleFileOptions::default();
        let mut files = vec![];
        all_files(&pkg.join("seal"), &mut files);
        for f in files {
            let rel = f.strip_prefix(&pkg).unwrap().to_string_lossy().replace('\\', "/");
            w.start_file(rel, o).unwrap();
            w.write_all(&std::fs::read(&f).unwrap()).unwrap();
        }
        w.finish().unwrap();
    }
    let fpr = String::from_utf8_lossy(&run(&["fingerprint", "--seed", seedf.to_str().unwrap()]).stdout).trim().to_string();
    let r = run(&["verify", zf.to_str().unwrap(), "--seal-only", "--pin", &fpr]);
    assert_eq!(r.status.code(), Some(0), "{}", out(&r));
    assert!(out(&r).contains("PARTIAL"), "a seal-only result says it is partial");
    assert!(out(&r).contains("SKIP S1"));
    assert_eq!(run(&["verify", zf.to_str().unwrap(), "--pin", &fpr]).status.code(), Some(1), "a bundle without pieces is not 'verified' unless --seal-only says so");
    assert_eq!(run(&["verify", d.path().join("nope").to_str().unwrap()]).status.code(), Some(2));
}

#[test]
fn cli_range_proof_and_one_file_bundle() {
    let d = tempfile::tempdir().unwrap();
    let pkg = d.path().join("pkg");
    copy_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample"), &pkg);
    let seedf = d.path().join("test.seed");
    let seeds = seedf.to_str().unwrap();
    let k = run(&["keygen", "--out", seeds]);
    let fp = String::from_utf8_lossy(&k.stdout).trim().to_string();
    let pk = pkg.to_str().unwrap();
    let s = run(&[
        "seal", pk, "--seed", seeds, "--collection", "ani-1913-v2", "--release", "stage0/ani-1913-v2/2026-11-25c", "--edition", "1",
        "--publisher", "did:example:IBF-TEST", "--rights-basis", "test data", "--asserted-at", "2026-12-15T00:00:00Z",
    ]);
    assert!(s.status.success(), "{}", out(&s));

    // a whole page as one range proof, checked against the root, then against the package with a pin
    let pf = d.path().join("range.json");
    let p = run(&["proof-range", pk, "--prefix", "ani-1913-v2/0016", "--out", pf.to_str().unwrap()]);
    assert!(p.status.success(), "{}", out(&p));
    let vp = run(&["verify-proof", pf.to_str().unwrap(), "--root", ANI_ROOT]);
    assert_eq!(vp.status.code(), Some(0), "{}", out(&vp));
    assert!(out(&vp).contains("consecutive leaves"));
    assert_eq!(run(&["verify-proof", pf.to_str().unwrap(), "--root", &"b".repeat(96)]).status.code(), Some(1));
    let vp = run(&["verify-proof", pf.to_str().unwrap(), "--package", pk, "--pin", &fp]);
    assert_eq!(vp.status.code(), Some(0), "{}", out(&vp));

    // the one-file bundle: no pin = NOT PROVEN (3), right pin = 0, wrong pin = 1
    let bf = d.path().join("bundle.json");
    let b = run(&["proof-range", pk, "--from", "ani-1913-v2/0016/r01", "--to", "ani-1913-v2/0016/t02", "--bundle", "--out", bf.to_str().unwrap()]);
    assert!(b.status.success(), "{}", out(&b));
    let v = run(&["verify-bundle", bf.to_str().unwrap()]);
    assert_eq!(v.status.code(), Some(3), "{}", out(&v));
    assert!(out(&v).contains("NOT PROVEN"));
    let v = run(&["verify-bundle", bf.to_str().unwrap(), "--pin", &fp]);
    assert_eq!(v.status.code(), Some(0), "{}", out(&v));
    let v = run(&["verify-bundle", bf.to_str().unwrap(), "--pin", &"a".repeat(96)]);
    assert_eq!(v.status.code(), Some(1), "{}", out(&v));
    // a single-piece bundle works too
    let bf1 = d.path().join("bundle1.json");
    assert!(run(&["proof", pk, "ani-1913-v2/0016/t02", "--bundle", "--out", bf1.to_str().unwrap()]).status.success());
    assert_eq!(run(&["verify-bundle", bf1.to_str().unwrap(), "--pin", &fp]).status.code(), Some(0));
    // the bundle is small: no package, no images
    assert!(std::fs::metadata(&bf).unwrap().len() < 120_000);
}

#[test]
fn cli_unknown_version_is_exit_4_never_pass_or_plain_fail() {
    let d = tempfile::tempdir().unwrap();
    let w = |name: &str, body: &str| {
        let p = d.path().join(name);
        std::fs::write(&p, body).unwrap();
        p
    };
    let proof = w("p.json", r#"{"format":"ibf-proof/9"}"#);
    let r = run(&["verify-proof", proof.to_str().unwrap(), "--root", &"a".repeat(96)]);
    assert_eq!(r.status.code(), Some(4), "{}", out(&r));
    assert!(out(&r).contains("UNKNOWN VERSION"));
    let bundle = w("b.json", r#"{"format":"ibf-bundle/2"}"#);
    let r = run(&["verify-bundle", bundle.to_str().unwrap()]);
    assert_eq!(r.status.code(), Some(4), "{}", out(&r));
    let inner = w("b2.json", r#"{"format":"ibf-bundle/1","proof":{"format":"ibf-proof/3"},"release":{}}"#);
    assert_eq!(run(&["verify-bundle", inner.to_str().unwrap()]).status.code(), Some(4));
    // a package whose release payload is a version this tool does not read
    let pkg = d.path().join("pkg");
    copy_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ani-sample"), &pkg);
    std::fs::create_dir_all(pkg.join("seal")).unwrap();
    std::fs::write(pkg.join("seal/release.json"), r#"{"format":"ibf-release/2"}"#).unwrap();
    let r = run(&["verify", pkg.to_str().unwrap()]);
    assert_eq!(r.status.code(), Some(4), "{}", out(&r));
}
