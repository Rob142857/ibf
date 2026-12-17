//! The checker. Offline. Rules S0..S6 (formats section 7 is S1..S7; S7 "no mostly valid" is the
//! way this report works: every failure names its rule and piece id and the exit code is not 0).
//!
//!  S0 package shape: seal files present, parse, fields and id grammar.
//!  S1 pieces: canonical bytes (NFC, no controls, JCS subset), `h` recomputed, ids unique and sorted,
//!     image bytes hashed, nothing unsealed in the package.
//!  S2 leaves unique, `count`, `release_root` (Merkle v2) and `manifest_hash` recomputed.
//!  S3 release payload: `release_digest` recomputed, text_basis, signature (ML-DSA-87, context
//!     `ibf-release-v1`) under the key history, revocation, optional pin.
//!  S4 anchor: not part of v1 (reported as skipped).
//!  S5 edition record: edition_id, ISBN check digit, sealed_release and release_digest match.
//!  S6 granted reader: with the reader's salts, each gated piece's commitment is in the manifest.
use crate::canon::*;
use crate::ids::*;
use crate::hist::{self, Hist};
use crate::keys::{CTX_EDITION, CTX_RELEASE, SIG_ALG};
use crate::merkle;
use crate::pieces::*;
use crate::pkg::Package;
use crate::seal::leaves_of;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub struct VerifyOpts {
    pub pin: Option<String>,
    /// The package holds only `seal/` (an API bundle): piece and image checks are not run.
    pub seal_only: bool,
    /// Pieces present but image files are not: take the image hash from the piece record, unchecked.
    pub no_media: bool,
    /// id -> 32-byte salt, for a granted reader (S6) or the publisher's own full package.
    pub gated_salts: Option<BTreeMap<String, Vec<u8>>>,
    /// A publisher-key.json from a source you trust (the publisher's own site, a registry). The
    /// bundle's own history must be a prefix of it; revocations are taken from it.
    pub key_history: Option<Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Pass,
    Fail,
    Skip,
    NotRun,
}

#[derive(Debug, Clone)]
pub struct RuleResult {
    pub rule: &'static str,
    pub status: Status,
    pub piece: String,
    pub msg: String,
}

#[derive(Default, Debug)]
pub struct Report {
    pub results: Vec<RuleResult>,
    pub release_root: Option<String>,
    pub release_digest: Option<String>,
    pub edition_hash: Option<String>,
    pub fingerprint: Option<String>,
    pub notes: Vec<String>,
    /// The signing key was confirmed by a pin or a trusted key history.
    pub trusted: bool,
    /// Parts of the package that were not checked (--seal-only, --no-media).
    pub partial: Vec<String>,
    pub unicode_version: String,
}

impl Report {
    pub fn ok(&self) -> bool {
        !self.results.iter().any(|r| matches!(r.status, Status::Fail | Status::NotRun))
    }
    /// Every rule passed AND the signer was confirmed by a pin or a trusted key history.
    pub fn proven(&self) -> bool {
        self.ok() && self.trusted
    }
    pub fn first_failure(&self) -> Option<Fail> {
        self.results
            .iter()
            .find(|r| r.status == Status::Fail)
            .map(|r| Fail::new(r.rule, r.piece.clone(), r.msg.clone()))
    }
    pub fn status_of(&self, rule: &str) -> Option<Status> {
        self.results.iter().find(|r| r.rule == rule).map(|r| r.status)
    }
    fn push(&mut self, rule: &'static str, r: Result<String, Fail>) {
        match r {
            Ok(m) => self.results.push(RuleResult { rule, status: Status::Pass, piece: "-".into(), msg: m }),
            Err(f) => self.results.push(RuleResult { rule, status: Status::Fail, piece: f.piece, msg: f.msg }),
        }
    }
    fn skip(&mut self, rule: &'static str, msg: &str) {
        self.results.push(RuleResult { rule, status: Status::Skip, piece: "-".into(), msg: msg.into() });
    }
    fn not_run(&mut self, rule: &'static str, why: &str) {
        self.results.push(RuleResult { rule, status: Status::NotRun, piece: "-".into(), msg: format!("not run: {why}") });
    }
}

fn only_keys(v: &Value, required: &[&str], optional: &[&str], what: &str, rule: &'static str) -> R<()> {
    let m = v.as_object().ok_or_else(|| Fail::new(rule, "-", format!("{what} is not an object")))?;
    for k in required {
        if !m.contains_key(*k) {
            return Err(Fail::new(rule, "-", format!("{what} lacks {k}")));
        }
    }
    for k in m.keys() {
        if !required.contains(&k.as_str()) && !optional.contains(&k.as_str()) {
            return Err(Fail::new(rule, "-", format!("{what} has an unknown field {k}")));
        }
    }
    Ok(())
}

fn hex96_field(v: &Value, k: &str, what: &str, rule: &'static str, allow_empty: bool) -> R<()> {
    let s = v.get(k).and_then(|x| x.as_str()).ok_or_else(|| Fail::new(rule, "-", format!("{what}.{k} must be a string")))?;
    if (allow_empty && s.is_empty()) || is_hex96(s) {
        Ok(())
    } else {
        Err(Fail::new(rule, "-", format!("{what}.{k} must be 96 lowercase hex characters")))
    }
}

fn count_field(v: &Value, what: &str, rule: &'static str) -> R<u64> {
    let n = v.get("count").and_then(|c| c.as_u64()).ok_or_else(|| Fail::new(rule, "-", format!("{what}.count must be a whole number")))?;
    if n > 9007199254740991 {
        return Err(Fail::new(rule, "-", format!("{what}.count is above 2^53-1")));
    }
    Ok(n)
}

/// A signature file is lowercase hex of exactly 9254 characters plus one newline.
fn strict_sig_hex(raw: &str) -> Result<String, String> {
    let t = raw.strip_suffix('\n').ok_or("must end with exactly one newline")?;
    if t.len() != 9254 || !t.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err("must be 9254 lowercase hex characters".into());
    }
    Ok(t.to_string())
}

struct Loaded {
    manifest: Value,
    release: Value,
    sig_hex: String,
    keyfile: Value,
}

fn check_release_shape(release: &Value) -> R<()> {
    only_keys(
        release,
        &["format", "publisher", "collection", "release", "count", "release_root", "manifest_hash", "prev_release_root", "sig_alg", "text_basis", "rights_claim"],
        &["embeddings_manifest_hash"],
        "release",
        "S0",
    )?;
    if str_field(release, "format") != Some("ibf-release/1") {
        return Err(Fail::new("S0", "-", "release format must be ibf-release/1"));
    }
    if str_field(release, "sig_alg") != Some(SIG_ALG) {
        return Err(Fail::new("S0", "-", "sig_alg must be ML-DSA-87 for a v1 seal"));
    }
    if !matches!(str_field(release, "text_basis"), Some("as-printed") | Some("corrected")) {
        return Err(Fail::new("S0", "-", "release text_basis must be as-printed or corrected"));
    }
    if str_field(release, "publisher").map(|p| p.is_empty()).unwrap_or(true) {
        return Err(Fail::new("S0", "-", "release publisher must be a non-empty string"));
    }
    count_field(release, "release", "S0")?;
    hex96_field(release, "release_root", "release", "S0", false)?;
    hex96_field(release, "manifest_hash", "release", "S0", false)?;
    hex96_field(release, "prev_release_root", "release", "S0", true)?;
    if release.get("embeddings_manifest_hash").is_some() {
        hex96_field(release, "embeddings_manifest_hash", "release", "S0", true)?;
    }
    let rc = &release["rights_claim"];
    only_keys(rc, &["claimant", "basis", "asserted_at"], &[], "rights_claim", "S0")?;
    for k in ["claimant", "basis"] {
        if rc.get(k).and_then(|x| x.as_str()).is_none() {
            return Err(Fail::new("S0", "-", format!("rights_claim.{k} must be a string")));
        }
    }
    if !is_utc_time(str_field(rc, "asserted_at").unwrap_or("")) {
        return Err(Fail::new("S0", "-", "rights_claim.asserted_at must be RFC 3339 UTC with a Z suffix (YYYY-MM-DDTHH:MM:SSZ)"));
    }
    Ok(())
}

fn load_seal(pkg: &Package) -> R<Loaded> {
    let get = |rel: &str| pkg.read(rel).ok_or_else(|| Fail::new("S0", "-", format!("{rel} is missing")));
    let manifest = parse_json(&get("seal/manifest.json")?, "seal/manifest.json", "S0")?;
    let release = parse_json(&get("seal/release.json")?, "seal/release.json", "S0")?;
    let keyfile = parse_json(&get("seal/publisher-key.json")?, "seal/publisher-key.json", "S0")?;
    let sig_raw = String::from_utf8(get("seal/release.sig")?).map_err(|_| Fail::new("S0", "-", "seal/release.sig is not text"))?;
    let sig_hex = strict_sig_hex(&sig_raw).map_err(|m| Fail::new("S0", "-", format!("seal/release.sig: {m}")))?;

    only_keys(&manifest, &["format", "collection", "release", "count", "public", "gated"], &[], "manifest", "S0")?;
    if str_field(&manifest, "format") != Some("ibf-manifest/1") {
        return Err(Fail::new("S0", "-", "manifest format must be ibf-manifest/1"));
    }
    let mc = str_field(&manifest, "collection").unwrap_or("");
    if !is_collection(mc) || !is_release_tag(str_field(&manifest, "release").unwrap_or("")) {
        return Err(Fail::new("S0", "-", "manifest collection or release does not follow the grammar"));
    }
    count_field(&manifest, "manifest", "S0")?;
    for e in manifest["public"].as_array().ok_or_else(|| Fail::new("S0", "-", "manifest.public must be an array"))? {
        only_keys(e, &["id", "h"], &[], "manifest.public entry", "S0")?;
        let id = str_field(e, "id").unwrap_or("");
        match parse_piece_id(id) {
            Some(p) if p.collection == mc => {}
            _ => return Err(Fail::new("S0", id, "id does not follow the id grammar for this collection")),
        }
        hex96_field(e, "h", "manifest.public entry", "S0", false).map_err(|f| Fail::new("S0", id, f.msg))?;
    }
    for g in manifest["gated"].as_array().ok_or_else(|| Fail::new("S0", "-", "manifest.gated must be an array"))? {
        if !g.as_str().map(is_hex96).unwrap_or(false) {
            return Err(Fail::new("S0", "-", "a manifest.gated entry is not 96 lowercase hex characters"));
        }
    }

    check_release_shape(&release)?;
    if str_field(&release, "collection") != Some(mc) || str_field(&release, "release") != str_field(&manifest, "release") {
        return Err(Fail::new("S0", "-", "release and manifest name a different collection or release"));
    }
    Ok(Loaded { manifest, release, sig_hex, keyfile })
}

fn rule_s1(
    pkg: &Package,
    l: &Loaded,
    opts: &VerifyOpts,
    pieces_out: &mut Option<BTreeMap<String, Value>>,
) -> R<String> {
    let public = l.manifest["public"].as_array().unwrap();
    let mut prev: Option<&str> = None;
    let (mut lw, mut pw): (BTreeSet<usize>, BTreeSet<usize>) = (BTreeSet::new(), BTreeSet::new());
    for e in public {
        let id = str_field(e, "id").unwrap();
        if let Some(p) = prev {
            if p.as_bytes() >= id.as_bytes() {
                return Err(Fail::new("S1", id, "manifest ids are not unique and in byte order"));
            }
        }
        prev = Some(id);
        let p = parse_piece_id(id).unwrap();
        lw.insert(p.leaf.len());
        if let Some(x) = p.line {
            pw.insert(x.len());
        }
    }
    if lw.len() > 1 || pw.len() > 1 {
        return Err(Fail::new("S1", "-", "digit width of leaf or line ids is not fixed across the collection"));
    }
    if opts.seal_only {
        return Err(Fail::new("S1", "-", "__seal_only__"));
    }
    let book = load_book(pkg).map_err(|f| Fail::new("S1", f.piece, f.msg))?;
    if str_field(&book, "collection") != str_field(&l.manifest, "collection") {
        return Err(Fail::new("S1", "-", "book.json collection differs from the manifest"));
    }
    let pieces = load_pieces(pkg, &book, opts.no_media)?;
    for e in public {
        let id = str_field(e, "id").unwrap();
        let piece = pieces.get(id).ok_or_else(|| Fail::new("S1", id, "a sealed piece is not in the package"))?;
        let h = piece_hash(piece).map_err(|m| Fail::new("S1", id, m))?;
        if Some(h.as_str()) != str_field(e, "h") {
            return Err(Fail::new("S1", id, "recomputed piece hash differs from the manifest"));
        }
    }
    let sealed: BTreeSet<&str> = public.iter().map(|e| str_field(e, "id").unwrap()).collect();
    for id in pieces.keys() {
        if !sealed.contains(id.as_str()) {
            let known = opts.gated_salts.as_ref().map(|s| s.contains_key(id)).unwrap_or(false);
            if !known {
                return Err(Fail::new("S1", id.clone(), "the package holds a piece that is not in the sealed manifest (gated text must not ship in a public package)"));
            }
        }
    }
    let n = public.len();
    *pieces_out = Some(pieces);
    Ok(format!("{n} public pieces: canonical bytes, ids and hashes match{}", if opts.no_media { " (image files not in package, image hash taken from the record)" } else { "" }))
}

fn rule_s2(l: &Loaded, rep: &mut Report) -> R<String> {
    let public = l.manifest["public"].as_array().unwrap();
    let gated: Vec<String> = l.manifest["gated"].as_array().unwrap().iter().map(|g| g.as_str().unwrap().to_string()).collect();
    let leaves = leaves_of(public.iter().map(|e| str_field(e, "h").unwrap().to_string()), &gated);
    let mut seen = BTreeSet::new();
    for (i, x) in leaves.iter().enumerate() {
        if !seen.insert(x.as_str()) {
            return Err(match public.get(i).and_then(|e| str_field(e, "id")) {
                Some(id) => Fail::new("S2", id, "two leaves are identical; leaves must be unique"),
                None => Fail::new("S2", "-", format!("two leaves are identical (gated entry number {}); leaves must be unique", i - public.len() + 1)),
            });
        }
    }
    let mut sorted = gated.clone();
    sorted.sort();
    if sorted != gated {
        return Err(Fail::new("S2", "-", "manifest.gated is not sorted"));
    }
    let n = leaves.len() as u64;
    if count_field(&l.manifest, "manifest", "S2")? != n {
        return Err(Fail::new("S2", "-", "manifest count differs from the number of leaves"));
    }
    if count_field(&l.release, "release", "S2")? != n {
        return Err(Fail::new("S2", "-", "release count differs from the number of leaves"));
    }
    let root = merkle::release_root_of(&leaves).map_err(|m| Fail::new("S2", "-", m))?;
    if str_field(&l.release, "release_root") != Some(root.as_str()) {
        return Err(Fail::new("S2", "-", "recomputed release_root differs from the release payload"));
    }
    let mh = manifest_hash(&l.manifest).map_err(|m| Fail::new("S2", "-", m))?;
    if str_field(&l.release, "manifest_hash") != Some(mh.as_str()) {
        return Err(Fail::new("S2", "-", "recomputed manifest_hash differs from the release payload"));
    }
    rep.release_root = Some(root.clone());
    Ok(format!("{n} unique leaves, count bound, release_root {}", &root[..16]))
}

fn rule_s3(pkg: Option<&Package>, l: &Loaded, opts: &VerifyOpts, rep: &mut Report) -> R<(String, Hist)> {
    let digest = release_digest(&l.release).map_err(|m| Fail::new("S3", "-", m))?;
    rep.release_digest = Some(digest.clone());
    if let (false, Some(pkg)) = (opts.seal_only, pkg) {
        let book = load_book(pkg).map_err(|f| Fail::new("S3", f.piece, f.msg))?;
        if str_field(&book, "text_basis") != str_field(&l.release, "text_basis") {
            return Err(Fail::new("S3", "-", "release text_basis differs from book.json text_basis"));
        }
        if str_field(&book, "release") != str_field(&l.release, "release") {
            return Err(Fail::new("S3", "-", "release tag differs from book.json release"));
        }
    } else {
        rep.partial.push("book.json checks in S3 (text_basis, release tag) not run (--seal-only)".into());
    }
    let bundle = hist::parse(&l.keyfile)?;
    if Some(bundle.publisher.as_str()) != str_field(&l.release, "publisher") {
        return Err(Fail::new("S3", "-", "publisher-key.json names a different publisher than the release"));
    }
    let eff = match &opts.key_history {
        Some(t) => {
            let th = hist::parse(t).map_err(|f| Fail::new("S3", "-", format!("trusted key history: {}", f.msg)))?;
            if th.publisher != bundle.publisher {
                return Err(Fail::new("S3", "-", "the trusted key history is for a different publisher"));
            }
            if !bundle.is_prefix_of(&th) {
                return Err(Fail::new("S3", "-", "the bundle's key history is not a prefix of the trusted one (forked or rewritten history)"));
            }
            th
        }
        None => bundle,
    };
    let sig = hex::decode(&l.sig_hex).map_err(|_| Fail::new("S3", "-", "seal/release.sig is not hex"))?;
    let msg = hex::decode(&digest).unwrap();
    let signer = eff.find_signer(CTX_RELEASE, &msg, &sig).ok_or_else(|| {
        Fail::new("S3", "-", "the signature does not verify (ML-DSA-87, context ibf-release-v1) under any key in the key history")
    })?;
    rep.fingerprint = Some(eff.fps[signer].clone());
    {
        // validity window (red-team F-04): a key signs only from its own valid_from until the next key takes over
        let asserted = str_field(&l.release["rights_claim"], "asserted_at").unwrap_or("");
        if asserted < eff.valid_from[signer].as_str() {
            return Err(Fail::new("S3", "-", format!("the release was asserted at {asserted}, before its signing key's valid_from {}", eff.valid_from[signer])));
        }
        if let Some(next) = eff.valid_from.get(signer + 1) {
            if asserted >= next.as_str() {
                return Err(Fail::new("S3", "-", format!("the release was asserted at {asserted}, after the next key took over at {next}: a rotated-out key cannot sign new releases")));
            }
        }
    }
    if let Some(at) = &eff.revoked[signer] {
        let asserted = str_field(&l.release["rights_claim"], "asserted_at").unwrap_or("");
        if asserted >= at.as_str() {
            return Err(Fail::new("S3", "-", format!("the release was asserted at {asserted}, after its signing key was revoked at {at}")));
        }
    }
    let how = match (&opts.key_history, &opts.pin) {
        (Some(_), Some(pin)) => {
            if !eff.fps.contains(pin) {
                return Err(Fail::new("S3", "-", "the pinned fingerprint is not in the trusted key history"));
            }
            rep.trusted = true;
            "pinned, trusted key history"
        }
        (Some(_), None) => {
            rep.trusted = true;
            "trusted key history"
        }
        (None, Some(pin)) => {
            if pin != &eff.fps[signer] {
                return Err(Fail::new("S3", "-", "the pinned fingerprint is not the key that signed this release (give --key-history to follow a rotation)"));
            }
            rep.trusted = true;
            rep.notes.push("rotation and revocation NOT CHECKED: no trusted key history was given (a pin alone cannot see a revocation)".into());
            "pinned"
        }
        (None, None) => {
            rep.notes.push("NOT PROVEN: the signer is only the key the bundle names; give --pin <fingerprint> or --key-history <publisher-key.json from a source you trust>".into());
            rep.notes.push("rotation and revocation NOT CHECKED: no trusted key history was given".into());
            "signer NOT confirmed"
        }
    };
    let m = format!("release_digest {}..., signature valid under key {}... ({how})", &digest[..16], &eff.fps[signer][..16]);
    Ok((m, eff))
}

fn check_edition_shape(e: &Value, name: &str, collection: &str) -> R<()> {
    only_keys(e, &["format", "collection", "edition", "edition_id", "form", "sealed_release", "release_digest", "isbn"], &["publisher"], name, "S5")?;
    if str_field(e, "format") != Some("ibf-edition/1") || str_field(e, "collection") != Some(collection) {
        return Err(Fail::new("S5", "-", format!("{name}: format or collection is wrong")));
    }
    let id = str_field(e, "edition_id").unwrap_or("");
    match parse_edition_id(id) {
        Some((c, _)) if c == collection => {}
        _ => return Err(Fail::new("S5", id, format!("{name}: edition_id must be <collection>.r<N> with the collection of this book"))),
    }
    if name != format!("seal/editions/{id}.json") {
        return Err(Fail::new("S5", id, format!("{name}: the file must be named <edition_id>.json")));
    }
    if str_field(e, "edition").is_none() || e.get("publisher").map(|p| !p.is_string()).unwrap_or(false) {
        return Err(Fail::new("S5", id, format!("{name}: edition and publisher must be strings")));
    }
    if !matches!(str_field(e, "form"), Some("bundle") | Some("epub") | Some("pdf")) {
        return Err(Fail::new("S5", id, format!("{name}: form must be bundle, epub or pdf")));
    }
    hex96_field(e, "sealed_release", name, "S5", false)?;
    hex96_field(e, "release_digest", name, "S5", false)?;
    let isbn = str_field(e, "isbn").unwrap_or("x");
    if !isbn.is_empty() && !isbn13_ok(isbn) {
        return Err(Fail::new("S5", id, format!("{name}: ISBN is not 13 digits with a correct check digit")));
    }
    Ok(())
}

fn rule_s5(pkg: &Package, l: &Loaded, rep: &mut Report, hist: &Hist) -> R<Option<String>> {
    let collection = str_field(&l.manifest, "collection").unwrap();
    let asserted = str_field(&l.release["rights_claim"], "asserted_at").unwrap_or("").to_string();
    let mut found: Option<String> = None;
    let mut n = 0;
    for f in pkg.list("seal/editions").into_iter().filter(|f| f.ends_with(".json")) {
        n += 1;
        let e = parse_json(&pkg.read(&f).unwrap_or_default(), &f, "S5")?;
        check_edition_shape(&e, &f, collection)?;
        let id = str_field(&e, "edition_id").unwrap_or("-").to_string();
        // every edition record must be signed by a key in the history
        let sig_name = format!("{}.sig", f.trim_end_matches(".json"));
        let raw = pkg.read(&sig_name).ok_or_else(|| Fail::new("S5", id.clone(), "the edition record is unsigned (no .sig file)"))?;
        let sig_hex = String::from_utf8(raw).map_err(|_| Fail::new("S5", id.clone(), "edition .sig is not text"))?;
        let sig_hex = strict_sig_hex(&sig_hex).map_err(|m| Fail::new("S5", id.clone(), format!("edition .sig: {m}")))?;
        let eh = edition_hash(&e).map_err(|m| Fail::new("S5", id.clone(), m))?;
        let signer = hist
            .find_signer(CTX_EDITION, &hex::decode(&eh).unwrap(), &hex::decode(&sig_hex).unwrap())
            .ok_or_else(|| Fail::new("S5", id.clone(), "the edition record is edited or unsigned: its signature does not verify (ML-DSA-87, context ibf-edition-v1)"))?;
        if let Some(at) = &hist.revoked[signer] {
            if asserted.as_str() >= at.as_str() {
                return Err(Fail::new("S5", id, format!("the edition was signed with a key revoked at {at}")));
            }
        }
        if str_field(&e, "sealed_release") == str_field(&l.release, "release_root") {
            if str_field(&e, "release_digest") != rep.release_digest.as_deref() {
                return Err(Fail::new("S5", id, "release_digest is not this release's release_digest"));
            }
            if rep.edition_hash.is_none() {
                rep.edition_hash = Some(eh.clone());
            }
            found = Some(format!("edition {id}: signed, matches the release, edition_hash {}...", &eh[..16]));
        }
    }
    if n > 0 && found.is_none() {
        return Ok(None);
    }
    Ok(found)
}

fn rule_s6(l: &Loaded, salts: &BTreeMap<String, Vec<u8>>, pieces: &Option<BTreeMap<String, Value>>) -> R<String> {
    let gated: BTreeSet<&str> = l.manifest["gated"].as_array().unwrap().iter().map(|g| g.as_str().unwrap()).collect();
    let pieces = pieces.as_ref().ok_or_else(|| Fail::new("S6", "-", "the granted pieces were not loaded (S1 did not pass or --seal-only)"))?;
    for (id, salt) in salts {
        let p = pieces.get(id).ok_or_else(|| Fail::new("S6", id.clone(), "the granted piece is not in the package"))?;
        let g = gated_commitment(p, salt).map_err(|m| Fail::new("S6", id.clone(), m))?;
        if !gated.contains(g.as_str()) {
            return Err(Fail::new("S6", id.clone(), "the commitment recomputed from this piece and salt is not in the manifest's gated list"));
        }
    }
    Ok(format!("{} granted piece(s): commitment found in the manifest", salts.len()))
}

pub fn verify(pkg: &Package, opts: &VerifyOpts) -> Report {
    let mut rep = Report { unicode_version: format!("{}.{}.{}", unicode_normalization::UNICODE_VERSION.0, unicode_normalization::UNICODE_VERSION.1, unicode_normalization::UNICODE_VERSION.2), ..Default::default() };
    let l = match load_seal(pkg).and_then(|l| no_salt_files(pkg).map(|_| l)) {
        Ok(l) => {
            rep.push("S0", Ok("seal files present, fields and id grammar correct".into()));
            l
        }
        Err(f) => {
            rep.push("S0", Err(f));
            for r in ["S1", "S2", "S3", "S4", "S5", "S6"] {
                rep.not_run(r, "S0 failed");
            }
            return rep;
        }
    };
    let mut pieces = None;
    match rule_s1(pkg, &l, opts, &mut pieces) {
        Err(f) if f.msg == "__seal_only__" => {
            rep.skip("S1", "NOT CHECKED: piece bytes and images (--seal-only); only id grammar, order and uniqueness were checked");
            rep.partial.push("pieces and images (S1) not checked (--seal-only)".into());
        }
        r => {
            if opts.no_media {
                rep.partial.push("image files not in the package: image hashes taken from the piece records, not recomputed".into());
            }
            rep.push("S1", r)
        }
    }
    let r2 = rule_s2(&l, &mut rep);
    rep.push("S2", r2);
    let hist = match rule_s3(Some(pkg), &l, opts, &mut rep) {
        Ok((m, h)) => {
            rep.push("S3", Ok(m));
            Some(h)
        }
        Err(f) => {
            rep.push("S3", Err(f));
            None
        }
    };
    rep.skip("S4", "anchoring is not part of v1 (no timestamp proof is checked)");
    match &hist {
        None => rep.not_run("S5", "S3 failed, so there is no key history to check the edition signature against"),
        Some(h) => match rule_s5(pkg, &l, &mut rep, h) {
            Ok(Some(m)) => rep.push("S5", Ok(m)),
            Ok(None) => rep.skip("S5", "no edition record for this release"),
            Err(f) => rep.push("S5", Err(f)),
        },
    }
    match &opts.gated_salts {
        Some(_) if pieces.is_none() && !opts.seal_only => rep.not_run("S6", "S1 did not load the package pieces"),
        Some(s) => {
            let r = rule_s6(&l, s, &pieces);
            rep.push("S6", r)
        }
        None => rep.skip("S6", "no granted-reader salts given"),
    }
    rep
}

/// A published package must not carry a gated-salts file.
fn no_salt_files(pkg: &Package) -> R<()> {
    for f in pkg.list_all() {
        if f.starts_with("media/") || !(f.ends_with(".json") || f.ends_with(".jsonl")) {
            continue;
        }
        if let Some(b) = pkg.read(&f) {
            if b.windows(17).any(|w| w == b"ibf-gated-salts/1") {
                return Err(Fail::new("S0", "-", format!("{f} holds gated salts; a package must never carry them")));
            }
        }
    }
    Ok(())
}

/// Check a release payload, its signature and a key history without a package (a proof bundle):
/// shape, `release_digest`, ML-DSA-87 signature under the key history, revocation, pin.
pub fn verify_release_only(release: &Value, sig_raw: &str, keyfile: &Value, opts: &VerifyOpts) -> Report {
    verify_release_hist(release, sig_raw, keyfile, opts).0
}

/// As `verify_release_only`, also returning the key history the signature was checked under.
pub fn verify_release_hist(release: &Value, sig_raw: &str, keyfile: &Value, opts: &VerifyOpts) -> (Report, Option<Hist>) {
    let mut rep = Report::default();
    let shaped = check_release_shape(release)
        .and_then(|_| strict_sig_hex(sig_raw).map_err(|m| Fail::new("S0", "-", format!("release signature: {m}"))));
    let sig_hex = match shaped {
        Ok(s) => {
            rep.push("S0", Ok("release payload shape and signature file correct".into()));
            s
        }
        Err(f) => {
            rep.push("S0", Err(f));
            rep.not_run("S3", "S0 failed");
            return (rep, None);
        }
    };
    let l = Loaded { manifest: Value::Null, release: release.clone(), sig_hex, keyfile: keyfile.clone() };
    let o = VerifyOpts { seal_only: true, pin: opts.pin.clone(), key_history: opts.key_history.clone(), ..Default::default() };
    let mut hist = None;
    match rule_s3(None, &l, &o, &mut rep) {
        Ok((m, h)) => {
            rep.push("S3", Ok(m));
            hist = Some(h);
        }
        Err(f) => rep.push("S3", Err(f)),
    }
    rep.release_root = release["release_root"].as_str().map(String::from);
    rep.release_digest = release_digest(release).ok();
    (rep, hist)
}

/// Check ONE signed edition record against an already-checked release and key history (a bundle).
/// Returns the edition id. The edition must be signed by a key in the history, must not be signed by a
/// key revoked before the release was asserted, and must name this release's root and digest.
pub fn check_edition_record(e: &Value, sig_raw: &str, release: &Value, hist: &Hist) -> R<String> {
    let collection = str_field(release, "collection").unwrap_or("");
    let id = str_field(e, "edition_id").unwrap_or("-").to_string();
    check_edition_shape(e, &format!("seal/editions/{id}.json"), collection)?;
    let sig_hex = strict_sig_hex(sig_raw).map_err(|m| Fail::new("S5", id.clone(), format!("edition signature: {m}")))?;
    let eh = edition_hash(e).map_err(|m| Fail::new("S5", id.clone(), m))?;
    let signer = hist
        .find_signer(CTX_EDITION, &hex::decode(&eh).unwrap(), &hex::decode(&sig_hex).unwrap())
        .ok_or_else(|| Fail::new("S5", id.clone(), "the edition record's signature does not verify under the key history"))?;
    let asserted = str_field(&release["rights_claim"], "asserted_at").unwrap_or("");
    if let Some(at) = &hist.revoked[signer] {
        if asserted >= at.as_str() {
            return Err(Fail::new("S5", id, format!("the edition was signed with a key revoked at {at}")));
        }
    }
    if str_field(e, "sealed_release") != str_field(release, "release_root") {
        return Err(Fail::new("S5", id, "the edition record names a different release root"));
    }
    if str_field(e, "release_digest") != release_digest(release).ok().as_deref() {
        return Err(Fail::new("S5", id, "the edition record names a different release digest"));
    }
    Ok(id)
}
