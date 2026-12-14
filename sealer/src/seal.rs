//! The sealer: reads a package folder and writes `seal/`.
use crate::canon::*;
use crate::ids::*;
use crate::keys::{self, CTX_EDITION, CTX_RELEASE, SIG_ALG};
use crate::merkle;
use crate::pieces::*;
use crate::pkg::Package;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

pub struct SealParams {
    pub collection: String,
    pub release: String,
    pub edition: u32,
    pub publisher: String,
    pub rights_basis: String,
    pub asserted_at: String,
    pub prev_release_root: String,
    pub gated_ids: Vec<String>,
    pub decoys: usize,
    /// Where the private gated salts go (outside the package). Required when anything is gated.
    pub gated_out: Option<PathBuf>,
}

#[derive(Debug)]
pub struct SealOutput {
    pub count: usize,
    pub release_root: String,
    pub release_digest: String,
    pub manifest_hash: String,
    pub edition_hash: String,
    pub edition_id: String,
    pub fingerprint: String,
    /// Publisher-private gated salts, to be saved OUTSIDE the package (None if nothing is gated).
    pub gated_salts: Option<Value>,
}

/// Path of an edition record inside the package: `seal/editions/<edition_id>.json` (signature: `.sig`).
pub fn edition_file_name(edition_id: &str) -> String {
    format!("seal/editions/{edition_id}.json")
}

pub fn pretty(v: &Value) -> Vec<u8> {
    let mut s = serde_json::to_string_pretty(v).expect("json");
    s.push('\n');
    s.into_bytes()
}

/// Build the manifest value from public entries (already sorted by id) and gated entries (sorted).
pub fn build_manifest(collection: &str, release: &str, public: &[(String, String)], gated: &[String]) -> Value {
    json!({
        "format": "ibf-manifest/1",
        "collection": collection,
        "release": release,
        "count": public.len() + gated.len(),
        "public": public.iter().map(|(i, h)| json!({"id": i, "h": h})).collect::<Vec<_>>(),
        "gated": gated,
    })
}

pub fn leaves_of(public_h: impl Iterator<Item = String>, gated: &[String]) -> Vec<String> {
    public_h.chain(gated.iter().cloned()).collect()
}

pub fn build_release(p: &SealParams, count: usize, root: &str, mhash: &str, text_basis: &str) -> Value {
    json!({
        "format": "ibf-release/1",
        "publisher": p.publisher,
        "collection": p.collection,
        "release": p.release,
        "count": count,
        "release_root": root,
        "manifest_hash": mhash,
        "prev_release_root": p.prev_release_root,
        "sig_alg": SIG_ALG,
        "text_basis": text_basis,
        "embeddings_manifest_hash": "",
        "rights_claim": {"claimant": p.publisher, "basis": p.rights_basis, "asserted_at": p.asserted_at},
    })
}

pub fn build_edition(collection: &str, edition: u32, root: &str, digest: &str) -> Value {
    json!({
        "format": "ibf-edition/1",
        "collection": collection,
        "edition": format!("Digital edition {edition}.0"),
        "edition_id": format!("{collection}.r{edition}"),
        "form": "bundle",
        "sealed_release": root,
        "release_digest": digest,
        "isbn": "",
    })
}

fn key_entry(pk: &[u8], valid_from: &str) -> Value {
    json!({"fingerprint": keys::fingerprint(pk), "public_key": hex::encode(pk), "valid_from": valid_from})
}

/// Resolve the salts path to an absolute canonical one and refuse it if it is inside the package.
fn resolve_outside(pkg_dir: &Path, out: &Path) -> Result<PathBuf, String> {
    let name = out.file_name().ok_or("--gated-out must name a file")?;
    let parent = match out.parent() {
        Some(p) if !p.as_os_str().is_empty() => p.to_path_buf(),
        _ => PathBuf::from("."),
    };
    let parent = std::path::absolute(&parent).map_err(|_| "cannot resolve --gated-out".to_string())?;
    let parent = parent.canonicalize().map_err(|_| "the folder of --gated-out does not exist".to_string())?;
    let full = parent.join(name);
    let pkg = pkg_dir.canonicalize().map_err(|_| "cannot resolve the package folder".to_string())?;
    if full.starts_with(&pkg) {
        return Err("--gated-out must be outside the package folder".into());
    }
    Ok(full)
}

pub fn seal(dir: &Path, seed: &[u8; 32], p: &SealParams, rng: &mut dyn FnMut(usize) -> Result<Vec<u8>, String>) -> Result<SealOutput, String> {
    let pkg = Package::dir(dir)?;
    let fail = |f: Fail| f.to_string();
    if !is_collection(&p.collection) || !is_release_tag(&p.release) {
        return Err("the collection id or the release tag does not follow the grammar".into());
    }
    if !(1..=9999).contains(&p.edition) {
        return Err("--edition must be 1..9999".into());
    }
    if !is_utc_time(&p.asserted_at) {
        return Err("asserted_at must be RFC 3339 UTC like 2026-12-15T00:00:00Z".into());
    }
    if !p.prev_release_root.is_empty() && !is_hex96(&p.prev_release_root) {
        return Err("prev release root must be 96 hex characters or empty".into());
    }
    if p.publisher.is_empty() {
        return Err("--publisher must not be empty".into());
    }
    let book = load_book(&pkg).map_err(fail)?;
    if str_field(&book, "collection") != Some(p.collection.as_str()) {
        return Err("--collection does not match book.json".into());
    }
    if str_field(&book, "release") != Some(p.release.as_str()) {
        return Err("--release does not match book.json release".into());
    }
    let text_basis = str_field(&book, "text_basis").unwrap_or("").to_string();
    let pieces = load_pieces(&pkg, &book, false).map_err(fail)?;
    for g in &p.gated_ids {
        if !pieces.contains_key(g) {
            return Err(format!("gated id {g} is not a piece in the package"));
        }
    }
    let mut public: Vec<(String, String)> = Vec::new(); // BTreeMap iteration is byte order of id
    let mut gated: Vec<String> = Vec::new();
    let mut salts = Map::new();
    for (id, piece) in &pieces {
        if p.gated_ids.contains(id) {
            let salt = rng(32)?;
            gated.push(gated_commitment(piece, &salt)?);
            salts.insert(id.clone(), Value::String(hex::encode(salt)));
        } else {
            public.push((id.clone(), piece_hash(piece)?));
        }
    }
    for _ in 0..p.decoys {
        gated.push(hex::encode(rng(48)?));
    }
    gated.sort();
    let leaves = leaves_of(public.iter().map(|x| x.1.clone()), &gated);
    let mut seen = std::collections::BTreeSet::new();
    for l in &leaves {
        if !seen.insert(l) {
            return Err("two leaves are identical; leaves must be unique".into());
        }
    }
    let salts_path = if salts.is_empty() {
        None
    } else {
        let o = p.gated_out.as_ref().ok_or("--gated-out is required when pieces are gated (the salts must be kept outside the package)")?;
        Some(resolve_outside(dir, o)?)
    };
    let root = merkle::release_root_of(&leaves)?;
    let manifest = build_manifest(&p.collection, &p.release, &public, &gated);
    let mhash = manifest_hash(&manifest)?;
    let release = build_release(p, leaves.len(), &root, &mhash, &text_basis);
    let digest = release_digest(&release)?;
    let sig = keys::sign(seed, CTX_RELEASE, &hex::decode(&digest).map_err(|e| e.to_string())?)?;
    let edition = build_edition(&p.collection, p.edition, &root, &digest);
    let ehash = edition_hash(&edition)?;
    let esig = keys::sign(seed, CTX_EDITION, &hex::decode(&ehash).map_err(|e| e.to_string())?)?;
    let pk = keys::public_key(seed);

    // publisher-key.json: keep the history; refuse a key that is not the current one.
    let keyfile = match pkg.read("seal/publisher-key.json") {
        Some(b) => {
            let mut kf = parse_strict(&b).map_err(|e| format!("seal/publisher-key.json: {e}"))?;
            let last = kf.get("keys").and_then(|k| k.as_array()).and_then(|a| a.last()).and_then(|k| str_field(k, "public_key")).unwrap_or("");
            if last != hex::encode(&pk) {
                return Err("the seed is not the current key in seal/publisher-key.json; rotate the key first".into());
            }
            if str_field(&kf, "publisher") != Some(p.publisher.as_str()) {
                return Err("--publisher differs from seal/publisher-key.json".into());
            }
            kf["format"] = json!("ibf-publisher-key/1");
            kf
        }
        None => json!({"format": "ibf-publisher-key/1", "publisher": p.publisher, "sig_alg": SIG_ALG,
               "keys": [key_entry(&pk, &p.asserted_at)]}),
    };

    // Build the whole new seal/ in memory.
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    for f in pkg.list("seal/editions") {
        if let Some(b) = pkg.read(&f) {
            files.insert(f, b);
        }
    }
    let ef = edition_file_name(&build_edition_id(&p.collection, p.edition));
    files.insert("seal/manifest.json".into(), pretty(&manifest));
    files.insert("seal/release.json".into(), pretty(&release));
    files.insert("seal/release.sig".into(), format!("{}\n", hex::encode(&sig)).into_bytes());
    files.insert(ef.clone(), pretty(&edition));
    files.insert(format!("{}.sig", ef.trim_end_matches(".json")), format!("{}\n", hex::encode(&esig)).into_bytes());
    files.insert("seal/publisher-key.json".into(), pretty(&keyfile));

    let gated_salts = if salts.is_empty() {
        None
    } else {
        Some(json!({"format": "ibf-gated-salts/1", "collection": p.collection, "release": p.release, "salts": Value::Object(salts)}))
    };
    // Self-check before anything is written: the package as it will be must verify.
    let opts = crate::verify::VerifyOpts { gated_salts: gated_salts.as_ref().map(salts_map).transpose()?, ..Default::default() };
    let res = crate::verify::verify(&Package::Overlay(dir.to_path_buf(), files.clone()), &opts);
    if !res.ok() {
        return Err(format!("self-check failed, nothing written: {}", res.first_failure().map(|f| f.to_string()).unwrap_or_default()));
    }

    // 1. The salts first (create-new, owner-only): without them no reader can ever be granted a piece.
    if let (Some(sp), Some(g)) = (&salts_path, &gated_salts) {
        write_private_new(sp, &pretty(g))?;
    }
    // 2. seal/ goes to a new folder beside it, then swaps in.
    let newd = dir.join("seal.new");
    let oldd = dir.join("seal.old");
    let _ = std::fs::remove_dir_all(&newd);
    let _ = std::fs::remove_dir_all(&oldd);
    let werr = |e: std::io::Error| format!("cannot write the seal ({}); the gated salts file, if any, was already written", e.kind());
    for (rel, bytes) in &files {
        let path = newd.join(rel.trim_start_matches("seal/"));
        std::fs::create_dir_all(path.parent().unwrap()).map_err(werr)?;
        std::fs::write(&path, bytes).map_err(werr)?;
    }
    let cur = dir.join("seal");
    if cur.exists() {
        std::fs::rename(&cur, &oldd).map_err(werr)?;
    }
    if let Err(e) = std::fs::rename(&newd, &cur) {
        if oldd.exists() {
            let _ = std::fs::rename(&oldd, &cur);
        }
        return Err(werr(e));
    }
    let _ = std::fs::remove_dir_all(&oldd);
    Ok(SealOutput {
        count: leaves.len(),
        release_root: root,
        release_digest: digest,
        manifest_hash: mhash,
        edition_hash: ehash,
        edition_id: build_edition_id(&p.collection, p.edition),
        fingerprint: keys::fingerprint(&pk),
        gated_salts,
    })
}

fn build_edition_id(collection: &str, n: u32) -> String {
    format!("{collection}.r{n}")
}

/// Create a file that must not exist yet, owner-only where the OS allows.
pub fn write_private_new(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let mut oo = std::fs::OpenOptions::new();
    oo.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        oo.mode(0o600);
    }
    let mut f = oo.open(path).map_err(|e| format!("cannot create {} (it must not exist yet): {}", path.display(), e.kind()))?;
    f.write_all(bytes).map_err(|e| e.to_string())?;
    f.sync_all().ok();
    Ok(())
}

/// One piece's salt, as a salts file of its own, to hand to one reader.
pub fn grant_one(v: &Value, piece_id: &str) -> Result<Value, String> {
    let salt = v.get("salts").and_then(|s| s.get(piece_id)).ok_or("no salt for that piece id in the salts file")?;
    let mut o = serde_json::Map::new();
    o.insert(piece_id.to_string(), salt.clone());
    Ok(json!({"format": "ibf-gated-salts/1", "collection": v["collection"], "release": v["release"], "salts": Value::Object(o)}))
}

/// Parse a gated-salts file into id -> 32-byte salt.
pub fn salts_map(v: &Value) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let m = v.get("salts").and_then(|s| s.as_object()).ok_or("gated-salts file has no salts object")?;
    let mut out = BTreeMap::new();
    for (k, val) in m {
        let b = hex::decode(val.as_str().unwrap_or("")).map_err(|_| "a salt is not hex".to_string())?;
        if b.len() != 32 {
            return Err("a salt must be 32 bytes".into());
        }
        out.insert(k.clone(), b);
    }
    Ok(out)
}
