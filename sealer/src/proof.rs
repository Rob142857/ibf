//! Inclusion proofs for one piece.
use crate::canon::*;
use crate::merkle;
use crate::ids::{parse_piece_id, PieceKind};
use crate::pieces::*;
use crate::pkg::Package;
use crate::seal::leaves_of;
use serde_json::{json, Value};

pub fn make_proof(pkg: &Package, piece_id: &str) -> R<Value> {
    let get = |rel: &str| pkg.read(rel).ok_or_else(|| Fail::new("P0", "-", format!("{rel} is missing")));
    let manifest = parse_json(&get("seal/manifest.json")?, "manifest", "P0")?;
    let release = parse_json(&get("seal/release.json")?, "release", "P0")?;
    let public = manifest["public"].as_array().ok_or_else(|| Fail::new("P0", "-", "manifest.public missing"))?;
    let idx = public
        .iter()
        .position(|e| str_field(e, "id") == Some(piece_id))
        .ok_or_else(|| Fail::new("P0", piece_id, "not a public piece of this release"))?;
    let gated: Vec<String> = manifest["gated"].as_array().map(|a| a.iter().filter_map(|g| g.as_str().map(String::from)).collect()).unwrap_or_default();
    let leaves = leaves_of(public.iter().map(|e| str_field(e, "h").unwrap_or("").to_string()), &gated);
    let book = load_book(pkg)?;
    let pieces = load_pieces(pkg, &book, true)?;
    let piece = pieces.get(piece_id).ok_or_else(|| Fail::new("P0", piece_id, "the piece is not in the package"))?;
    let h = piece_hash(piece).map_err(|m| Fail::new("P0", piece_id, m))?;
    if Some(h.as_str()) != str_field(&public[idx], "h") {
        return Err(Fail::new("P0", piece_id, "the piece in the package no longer matches the manifest"));
    }
    let siblings = merkle::inclusion_path(&leaves, idx).ok_or_else(|| Fail::new("P0", piece_id, "no proof for this leaf"))?;
    Ok(json!({
        "format": "ibf-proof/1",
        "collection": manifest["collection"],
        "release": manifest["release"],
        "piece_id": piece_id,
        "piece": piece,
        "h": h,
        "leaf_index": idx,
        "leaf_count": leaves.len(),
        "siblings": siblings,
        "release_root": release["release_root"],
    }))
}

/// Check a proof against a release root you trust (taken from a verified release payload, never
/// from the proof file itself).
pub fn check_proof(proof: &Value, trusted_root: &str, expect: Option<(&str, &str)>) -> R<String> {
    let id = str_field(proof, "piece_id").unwrap_or("-").to_string();
    let f = |m: &str| Fail::new("P1", id.clone(), m.to_string());
    if str_field(proof, "format") != Some("ibf-proof/1") {
        return Err(f("format must be ibf-proof/1"));
    }
    if let Some((c, r)) = expect {
        if str_field(proof, "collection") != Some(c) || str_field(proof, "release") != Some(r) {
            return Err(f("the proof is for a different collection or release than the verified one"));
        }
    }
    let piece = proof.get("piece").ok_or_else(|| f("no piece"))?;
    check_sealed_shape(piece).map_err(|m| f(&m))?;
    if str_field(piece, "id") != Some(id.as_str()) {
        return Err(f("piece id differs from piece_id"));
    }
    let h = piece_hash(piece).map_err(|m| f(&m))?;
    if str_field(proof, "h") != Some(h.as_str()) {
        return Err(f("recomputed piece hash differs from h"));
    }
    let idx = proof["leaf_index"].as_u64().ok_or_else(|| f("leaf_index missing"))? as usize;
    let count = proof["leaf_count"].as_u64().ok_or_else(|| f("leaf_count missing"))? as usize;
    let sibs: Option<Vec<String>> = proof["siblings"].as_array().map(|a| a.iter().map(|s| s.as_str().unwrap_or("").to_string()).collect());
    let sibs = sibs.ok_or_else(|| f("siblings missing"))?;
    if !merkle::check_inclusion(&h, idx, count, &sibs, trusted_root) {
        return Err(f("the inclusion proof does not reach the release root"));
    }
    Ok(format!("{id}: piece hash {}... is leaf {idx} of {count} in release root {}...", &h[..16], &trusted_root[..16]))
}

// ---- ibf-proof/2: one proof for a run of consecutive pieces, with its two neighbours ----

fn piece_by_id<'a>(pieces: &'a std::collections::BTreeMap<String, Value>, id: &str) -> R<&'a Value> {
    pieces.get(id).ok_or_else(|| Fail::new("P0", id, "the piece is not in the package"))
}

/// A run of public pieces named by `from`..=`to` (ids in byte order), or by one `prefix`
/// (the id itself and everything below it, so a leaf and all its lines).
/// Work caps for a range proof (red-team DOS): a checker never does unbounded work for attacker-supplied lists.
pub const MAX_PROOF_PIECES: usize = 20_000;
pub const MAX_PROOF_SUPPORT: usize = 256;

pub enum Select<'a> {
    Range(&'a str, &'a str),
    Prefix(&'a str),
}

pub fn make_range_proof(pkg: &Package, sel: Select) -> R<Value> {
    let get = |rel: &str| pkg.read(rel).ok_or_else(|| Fail::new("P0", "-", format!("{rel} is missing")));
    let manifest = parse_json(&get("seal/manifest.json")?, "manifest", "P0")?;
    let release = parse_json(&get("seal/release.json")?, "release", "P0")?;
    let public = manifest["public"].as_array().ok_or_else(|| Fail::new("P0", "-", "manifest.public missing"))?;
    let ids: Vec<&str> = public.iter().map(|e| str_field(e, "id").unwrap_or("")).collect();
    let (lo, hi, selector) = match sel {
        Select::Range(a, b) => {
            let lo = ids.iter().position(|i| *i == a).ok_or_else(|| Fail::new("P0", a, "not a public piece of this release"))?;
            let hi = ids.iter().position(|i| *i == b).ok_or_else(|| Fail::new("P0", b, "not a public piece of this release"))?;
            if lo > hi {
                return Err(Fail::new("P0", a, "the first id sorts after the last id"));
            }
            // red-team F-06: a range that ends at a LEAF id runs through the last line under that leaf
            let mut hi = hi;
            if parse_piece_id(b).map(|p| p.kind == PieceKind::Leaf).unwrap_or(false) {
                while hi + 1 < ids.len() && ids[hi + 1].starts_with(&format!("{b}/")) {
                    hi += 1;
                }
            }
            (lo, hi, json!({"range": [a, b]}))
        }
        Select::Prefix(p) => {
            let inside = |i: &str| i == p || (i.len() > p.len() && i.starts_with(p) && i.as_bytes()[p.len()] == b'/');
            let lo = ids.iter().position(|i| inside(i)).ok_or_else(|| Fail::new("P0", p, "no public piece has this id or sits under it"))?;
            let hi = ids.iter().rposition(|i| inside(i)).unwrap();
            if !ids[lo..=hi].iter().all(|i| inside(i)) {
                return Err(Fail::new("P0", p, "the pieces under this id are not consecutive in this release"));
            }
            (lo, hi, json!({"prefix": p}))
        }
    };
    let gated: Vec<String> = manifest["gated"].as_array().map(|a| a.iter().filter_map(|g| g.as_str().map(String::from)).collect()).unwrap_or_default();
    let leaves = leaves_of(public.iter().map(|e| str_field(e, "h").unwrap_or("").to_string()), &gated);
    let book = load_book(pkg)?;
    let all = load_pieces(pkg, &book, true)?;
    let mut run = Vec::new();
    for (k, id) in ids[lo..=hi].iter().enumerate() {
        let p = piece_by_id(&all, id)?;
        if Some(piece_hash(p).map_err(|m| Fail::new("P0", *id, m))?.as_str()) != str_field(&public[lo + k], "h") {
            return Err(Fail::new("P0", *id, "the piece in the package no longer matches the manifest"));
        }
        run.push(p.clone());
    }
    // the neighbour just before and just after: a named piece, a hidden entry, or none at the ends
    let nb = |idx: usize| -> R<Value> {
        if idx < ids.len() {
            Ok(json!({"piece": piece_by_id(&all, ids[idx])?.clone()}))
        } else {
            Ok(json!({"hidden": leaves[idx]}))
        }
    };
    let before = if lo == 0 { Value::Null } else { nb(lo - 1)? };
    let after = if hi + 1 >= leaves.len() { Value::Null } else { nb(hi + 1)? };
    let k_lo = if lo == 0 { 0 } else { lo - 1 };
    let k_hi = if hi + 1 >= leaves.len() { hi } else { hi + 1 };
    let support = merkle::range_support(&leaves, k_lo, k_hi).ok_or_else(|| Fail::new("P0", "-", "no range proof for this run"))?;
    Ok(json!({
        "format": "ibf-proof/2",
        "collection": manifest["collection"],
        "release": manifest["release"],
        "selector": selector,
        "leaf_count": leaves.len(),
        "run_start": lo,
        "before": before,
        "pieces": run,
        "after": after,
        "support": support,
        "release_root": release["release_root"],
    }))
}

/// Check a range proof against a release root you trust. Returns a plain line on success.
/// `complete_tail` is false when the next entry after the run is hidden: the run is then proven
/// to be consecutive leaves of the release, but the end of the selector cannot be shown to be
/// the end of the public pieces (a hidden entry may be a gated piece or a public piece whose id
/// was withheld; the release does not say how many leaves are public).
pub fn check_range_proof(proof: &Value, trusted_root: &str, expect: Option<(&str, &str)>) -> R<(String, bool)> {
    let f = |m: &str| Fail::new("P2", "-", m.to_string());
    if str_field(proof, "format") != Some("ibf-proof/2") {
        return Err(f("format must be ibf-proof/2"));
    }
    if let Some((c, r)) = expect {
        if str_field(proof, "collection") != Some(c) || str_field(proof, "release") != Some(r) {
            return Err(f("the proof is for a different collection or release than the verified one"));
        }
    }
    let count = proof["leaf_count"].as_u64().ok_or_else(|| f("leaf_count missing"))? as usize;
    let start = proof["run_start"].as_u64().ok_or_else(|| f("run_start missing"))? as usize;
    let run = proof["pieces"].as_array().ok_or_else(|| f("pieces missing"))?;
    if run.len() > MAX_PROOF_PIECES || proof["support"].as_array().map(|a| a.len()).unwrap_or(0) > MAX_PROOF_SUPPORT {
        return Err(f("the proof is larger than this checker accepts (pieces or support list too long)"));
    }
    if run.is_empty() {
        return Err(f("the run has no pieces"));
    }
    let hash_of = |p: &Value, what: &str| -> R<(String, String)> {
        check_sealed_shape(p).map_err(|m| Fail::new("P2", "-", format!("{what}: {m}")))?;
        let id = str_field(p, "id").ok_or_else(|| f(&format!("{what}: piece has no id")))?.to_string();
        let h = piece_hash(p).map_err(|m| Fail::new("P2", id.clone(), m))?;
        Ok((id, h))
    };
    let mut known: Vec<String> = Vec::new();
    let mut ids: Vec<String> = Vec::new();
    let mut lo = start;
    let nb = |v: &Value, what: &str| -> R<Option<(Option<String>, String)>> {
        if v.is_null() {
            return Ok(None);
        }
        match (v.get("piece"), v.get("hidden").and_then(|h| h.as_str())) {
            (Some(p), None) => {
                let (id, h) = hash_of(p, what)?;
                Ok(Some((Some(id), h)))
            }
            (None, Some(h)) => Ok(Some((None, h.to_string()))),
            _ => Err(f(&format!("{what} must be null, a piece, or a hidden hash"))),
        }
    };
    let before = nb(&proof["before"], "before")?;
    let after = nb(&proof["after"], "after")?;
    match (&before, start) {
        (None, 0) => {}
        (Some(_), s) if s > 0 => {
            lo = s - 1;
        }
        _ => return Err(f("before is null if and only if the run starts at index 0")),
    }
    let mut before_id: Option<String> = None;
    if let Some((id, h)) = &before {
        match id {
            Some(id) => before_id = Some(id.clone()),
            None => return Err(f("the piece just before a run of public pieces must be named")),
        }
        known.push(h.clone());
    }
    for p in run {
        let (id, h) = hash_of(p, "pieces")?;
        ids.push(id);
        known.push(h);
    }
    if start + run.len() > count {
        return Err(f("the run is longer than the release"));
    }
    let mut after_id: Option<String> = None;
    let mut complete_tail = true;
    match (&after, start + run.len() == count) {
        (None, true) => {}
        (Some((id, h)), false) => {
            match id {
                Some(id) => after_id = Some(id.clone()),
                None => complete_tail = false,
            }
            known.push(h.clone());
        }
        _ => return Err(f("after is null if and only if the run ends at the last leaf")),
    }
    // ids ascend in byte order and are all public; the neighbours sit outside the run
    let mut chain: Vec<&String> = Vec::new();
    if let Some(b) = &before_id {
        chain.push(b);
    }
    chain.extend(ids.iter());
    if let Some(a) = &after_id {
        chain.push(a);
    }
    if !chain.windows(2).all(|w| w[0].as_bytes() < w[1].as_bytes()) {
        return Err(f("piece ids are not strictly ascending in byte order"));
    }
    // the selector says what the run is meant to be: check the neighbours are outside it
    let sel = &proof["selector"];
    if let Some(p) = sel.get("prefix").and_then(|x| x.as_str()) {
        let inside = |i: &str| i == p || (i.len() > p.len() && i.starts_with(p) && i.as_bytes()[p.len()] == b'/');
        if !ids.iter().all(|i| inside(i)) {
            return Err(f("a piece in the run is not under the selector prefix"));
        }
        if before_id.as_deref().map(inside).unwrap_or(false) || after_id.as_deref().map(inside).unwrap_or(false) {
            return Err(f("a neighbour is under the selector prefix: the run is not complete"));
        }
    } else if let Some(r) = sel.get("range").and_then(|x| x.as_array()) {
        let a = r.first().and_then(|x| x.as_str()).unwrap_or("");
        let b = r.get(1).and_then(|x| x.as_str()).unwrap_or("");
        if ids.first().map(|s| s.as_str()) != Some(a) {
            return Err(f("the run does not start at the selector's first id"));
        }
        let under_b = |i: &str| i == b || (i.len() > b.len() && i.starts_with(b) && i.as_bytes()[b.len()] == b'/');
        if parse_piece_id(b).map(|p| p.kind == PieceKind::Leaf).unwrap_or(false) {
            // F-06: the last id is a leaf, so the run must end on that leaf or a line under it, and nothing under it may follow
            if !ids.last().map(|i| under_b(i)).unwrap_or(false) || after_id.as_deref().map(under_b).unwrap_or(false) {
                return Err(f("the range ends at a leaf, so the run must end with that leaf or its last line and no piece under it may follow"));
            }
        } else if ids.last().map(|s| s.as_str()) != Some(b) {
            return Err(f("the run does not end at the selector's last id"));
        }
    } else {
        return Err(f("selector must be {prefix} or {range}"));
    }
    let support: Vec<String> = proof["support"].as_array().ok_or_else(|| f("support missing"))?.iter().map(|s| s.as_str().unwrap_or("").to_string()).collect();
    if !merkle::check_range(&known, lo, count, &support, trusted_root) {
        return Err(f("the range proof does not reach the release root"));
    }
    let msg = format!(
        "{} piece(s) {}..{} are consecutive leaves {}..{} of {} in release root {}...; neighbours: before {}, after {}. Completeness holds if the release's manifest is sorted by id (order NOT audited here; a full verify audits it)",
        run.len(),
        ids.first().unwrap(),
        ids.last().unwrap(),
        start,
        start + run.len() - 1,
        count,
        &trusted_root[..16],
        before_id.as_deref().unwrap_or("none (run starts the release)"),
        match (&after_id, &after) {
            (Some(a), _) => a.clone(),
            (None, Some(_)) => "a hidden entry (end of the selector NOT proven to be the end of the public pieces)".into(),
            (None, None) => "none (run ends the release)".into(),
        }
    );
    Ok((msg, complete_tail))
}

/// Check either proof format. The bool is false only for a range proof whose end is not proven
/// to be the end of the public pieces (the next entry is hidden).
pub fn check_any(proof: &Value, trusted_root: &str, expect: Option<(&str, &str)>) -> R<(String, bool)> {
    match str_field(proof, "format") {
        Some("ibf-proof/2") => check_range_proof(proof, trusted_root, expect),
        _ => check_proof(proof, trusted_root, expect).map(|m| (m, true)),
    }
}

// ---- red-team F-01: the checker takes the CITATION as input ----

/// What the person who is checking expects the proof to be about. Any field set must match what the proof
/// (and the signed release and edition record) really say, or the check FAILS: a valid proof for another
/// passage, edition or release must never pass for the one that was cited.
#[derive(Default, Clone)]
pub struct Expect {
    /// `ibf-proof/2`: the selector must be exactly this prefix.
    pub prefix: Option<String>,
    /// `ibf-proof/2`: the selector must be exactly this range.
    pub range: Option<(String, String)>,
    /// `ibf-proof/1`: the proved piece must be this id.
    pub piece: Option<String>,
    /// The signed edition record's `edition_id`.
    pub edition_id: Option<String>,
    /// A prefix (at least 16 hex characters) of the signed `release_digest`.
    pub digest: Option<String>,
}

pub fn check_selector_expect(proof: &Value, e: &Expect) -> R<()> {
    let f = |m: &str| Fail::new("P3", "-", m.to_string());
    let sel = &proof["selector"];
    if let Some(p) = &e.prefix {
        if sel.get("prefix").and_then(|x| x.as_str()) != Some(p.as_str()) {
            return Err(f("the proof's selector is not the cited prefix: a proof for another passage"));
        }
    }
    if let Some((a, b)) = &e.range {
        let r = sel.get("range").and_then(|x| x.as_array());
        let ok = r.map(|r| r.first().and_then(|x| x.as_str()) == Some(a.as_str()) && r.get(1).and_then(|x| x.as_str()) == Some(b.as_str())).unwrap_or(false);
        if !ok {
            return Err(f("the proof's selector is not the cited range: a proof for another passage"));
        }
    }
    if let Some(p) = &e.piece {
        if str_field(proof, "piece_id") != Some(p.as_str()) {
            return Err(f("the proof is for a different piece than the one cited"));
        }
    }
    if (e.prefix.is_some() || e.range.is_some()) && str_field(proof, "format") != Some("ibf-proof/2") {
        return Err(f("a cited run needs an ibf-proof/2"));
    }
    Ok(())
}
