//! `ibf-bundle/1`: one small file that holds a proof (ibf-proof/1 or /2), the release payload,
//! its signature and the publisher key history. With it, a checker needs no package and no
//! network: it checks the signature under the key history, then the proof against the signed root.
//! The bundle proves nothing about WHO the publisher is: give the check a fingerprint you
//! already trust (`pin`), or a key history from a source you trust.
use crate::pieces::*;
use crate::pkg::Package;
use crate::proof;
use crate::verify::{verify_release_only, Status, VerifyOpts};
use serde_json::{json, Value};

pub const FORMAT: &str = "ibf-bundle/1";

pub fn make_bundle(pkg: &Package, proof: Value) -> R<Value> {
    let get = |rel: &str| pkg.read(rel).ok_or_else(|| Fail::new("B0", "-", format!("{rel} is missing")));
    let release = parse_json(&get("seal/release.json")?, "release", "B0")?;
    let keyfile = parse_json(&get("seal/publisher-key.json")?, "publisher-key", "B0")?;
    let sig = String::from_utf8(get("seal/release.sig")?).map_err(|_| Fail::new("B0", "-", "release.sig is not text"))?;
    if proof["release_root"] != release["release_root"] {
        return Err(Fail::new("B0", "-", "the proof was made for a different release root than this package's release"));
    }
    Ok(json!({
        "format": FORMAT,
        "proof": proof,
        "release": release,
        "release_sig": sig,
        "publisher_key": keyfile,
    }))
}

pub struct BundleReport {
    pub signed: bool,
    pub trusted: bool,
    pub proof_ok: bool,
    pub complete_tail: bool,
    pub lines: Vec<String>,
    pub notes: Vec<String>,
}

pub fn check_bundle(b: &Value, pin: Option<String>, key_history: Option<Value>) -> BundleReport {
    let mut r = BundleReport { signed: false, trusted: false, proof_ok: false, complete_tail: true, lines: vec![], notes: vec![] };
    let bad = |r: &mut BundleReport, m: &str| r.lines.push(format!("FAIL B0 {m}"));
    if b.get("format").and_then(|x| x.as_str()) != Some(FORMAT) {
        bad(&mut r, "format must be ibf-bundle/1");
        return r;
    }
    let (release, keyfile, sig) = (&b["release"], &b["publisher_key"], b["release_sig"].as_str().unwrap_or(""));
    let rep = verify_release_only(release, sig, keyfile, &VerifyOpts { pin, key_history, ..Default::default() });
    for x in &rep.results {
        r.lines.push(format!("{} {} {}", if x.status == Status::Pass { "PASS" } else { "FAIL" }, x.rule, x.msg));
    }
    r.notes.extend(rep.notes.iter().cloned());
    r.signed = rep.ok();
    r.trusted = rep.trusted;
    if !r.signed {
        return r;
    }
    let root = release["release_root"].as_str().unwrap_or("").to_string();
    let coll = release["collection"].as_str().unwrap_or("").to_string();
    let rel = release["release"].as_str().unwrap_or("").to_string();
    let p = &b["proof"];
    if p["release_root"] != release["release_root"] {
        r.lines.push("FAIL B1 the proof's release_root differs from the release payload's".into());
        return r;
    }
    let res = match p["format"].as_str() {
        Some("ibf-proof/1") => proof::check_proof(p, &root, Some((&coll, &rel))).map(|m| (m, true)),
        Some("ibf-proof/2") => proof::check_range_proof(p, &root, Some((&coll, &rel))),
        _ => Err(Fail::new("B0", "-", "the proof inside must be ibf-proof/1 or ibf-proof/2")),
    };
    match res {
        Ok((m, complete)) => {
            r.proof_ok = true;
            r.complete_tail = complete;
            r.lines.push(format!("PASS P {m}"));
        }
        Err(f) => r.lines.push(format!("FAIL {f}")),
    }
    r
}
