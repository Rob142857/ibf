//! IBF Merkle tree, version 2 (RFC 6962 shape, IBF's own tags).
//!
//! Split a list of n leaves at the largest power of two below n (no duplicated node); the
//! number of leaves is bound into the root. All hashing is SHA3-384 over the ASCII text
//! `tag || hex || hex` (the hex strings are hashed as text, not as raw bytes).
use crate::canon::{is_hex96, sha3_hex};

pub const LEAF_TAG: &str = "IBF_LEAF_v2";
pub const NODE_TAG: &str = "IBF_NODE_v2";
pub const EMPTY_TAG: &str = "IBF_EMPTY_v2";
pub const ROOT_TAG: &str = "IBF_ROOT_v2";

fn h(s: &str) -> String {
    sha3_hex(s.as_bytes())
}
fn hash_leaf(leaf: &str) -> String {
    h(&format!("{LEAF_TAG}{leaf}"))
}
fn hash_node(l: &str, r: &str) -> String {
    h(&format!("{NODE_TAG}{l}{r}"))
}

/// Largest power of two strictly below n (n >= 2).
fn pow2_below(n: usize) -> usize {
    let mut k = 1;
    while k * 2 < n {
        k *= 2;
    }
    k
}

fn subtree(hs: &[String]) -> String {
    if hs.len() == 1 {
        return hs[0].clone();
    }
    let k = pow2_below(hs.len());
    hash_node(&subtree(&hs[..k]), &subtree(&hs[k..]))
}

fn check(leaves: &[String]) -> Result<(), String> {
    if leaves.iter().all(|l| is_hex96(l)) {
        Ok(())
    } else {
        Err("merkle leaf must be exactly 96 lowercase hex characters".into())
    }
}

pub fn plain_root(leaves: &[String]) -> Result<String, String> {
    check(leaves)?;
    if leaves.is_empty() {
        return Ok(h(EMPTY_TAG));
    }
    let hs: Vec<String> = leaves.iter().map(|l| hash_leaf(l)).collect();
    Ok(subtree(&hs))
}

/// `SHA3-384("IBF_ROOT_v2" || count (decimal) || ":" || plain_root)`.
pub fn bound_root(count: usize, plain_root: &str) -> String {
    h(&format!("{ROOT_TAG}{count}:{plain_root}"))
}

/// The release root: tree root with the leaf count bound in.
pub fn release_root_of(leaves: &[String]) -> Result<String, String> {
    Ok(bound_root(leaves.len(), &plain_root(leaves)?))
}

fn walk(m: usize, d: &[String]) -> Vec<String> {
    if d.len() == 1 {
        return Vec::new();
    }
    let k = pow2_below(d.len());
    if m < k {
        let mut p = walk(m, &d[..k]);
        p.push(subtree(&d[k..]));
        p
    } else {
        let mut p = walk(m - k, &d[k..]);
        p.push(subtree(&d[..k]));
        p
    }
}

/// Audit path for `index`, leaf level first.
pub fn inclusion_path(leaves: &[String], index: usize) -> Option<Vec<String>> {
    if index >= leaves.len() || check(leaves).is_err() {
        return None;
    }
    let hs: Vec<String> = leaves.iter().map(|l| hash_leaf(l)).collect();
    Some(walk(index, &hs))
}

/// Verify an inclusion proof (RFC 9162 section 2.1.3.2) against the bound release root.
pub fn check_inclusion(leaf: &str, index: usize, count: usize, siblings: &[String], root: &str) -> bool {
    if count < 1 || index >= count {
        return false;
    }
    if !is_hex96(leaf) || !is_hex96(root) || !siblings.iter().all(|s| is_hex96(s)) {
        return false;
    }
    let mut f = index;
    let mut s = count - 1;
    let mut r = hash_leaf(leaf);
    for p in siblings {
        if s == 0 {
            return false;
        }
        if f & 1 == 1 || f == s {
            r = hash_node(p, &r);
            if f & 1 == 0 {
                while f & 1 == 0 && f != 0 {
                    f >>= 1;
                    s >>= 1;
                }
            }
        } else {
            r = hash_node(&r, p);
        }
        f >>= 1;
        s >>= 1;
    }
    s == 0 && bound_root(count, &r) == root
}

// ---- range proofs (ibf-proof/2): any run of consecutive leaves, tree and root unchanged ----

/// The subtree hashes that cover everything OUTSIDE the leaf indexes `lo..=hi`, left to right.
/// With the leaves of the run itself, they rebuild the same release root as the full tree.
pub fn range_support(leaves: &[String], lo: usize, hi: usize) -> Option<Vec<String>> {
    if lo > hi || hi >= leaves.len() || check(leaves).is_err() {
        return None;
    }
    let hs: Vec<String> = leaves.iter().map(|l| hash_leaf(l)).collect();
    let mut out = Vec::new();
    support_rec(&hs, 0, hs.len(), lo, hi, &mut out);
    Some(out)
}

fn support_rec(hs: &[String], s: usize, e: usize, lo: usize, hi: usize, out: &mut Vec<String>) {
    if e <= lo || s > hi {
        out.push(subtree(&hs[s..e]));
        return;
    }
    if e - s == 1 {
        return;
    }
    let k = pow2_below(e - s);
    support_rec(hs, s, s + k, lo, hi, out);
    support_rec(hs, s + k, e, lo, hi, out);
}

fn verify_rec(
    s: usize,
    e: usize,
    lo: usize,
    known: &[String],
    support: &mut std::slice::Iter<'_, String>,
) -> Option<String> {
    let hi = lo + known.len() - 1;
    if e <= lo || s > hi {
        return support.next().cloned();
    }
    if e - s == 1 {
        return Some(hash_leaf(&known[s - lo]));
    }
    let k = pow2_below(e - s);
    let l = verify_rec(s, s + k, lo, known, support)?;
    let r = verify_rec(s + k, e, lo, known, support)?;
    Some(hash_node(&l, &r))
}

/// Check a run of consecutive leaves (`known`, starting at index `lo`) plus the outside subtree
/// hashes against the bound release root. Every supplied hash must be used, none may be left over.
pub fn check_range(known: &[String], lo: usize, count: usize, support: &[String], root: &str) -> bool {
    if known.is_empty() || count < 1 || lo >= count || known.len() > count - lo {
        return false;
    }
    if !is_hex96(root) || !known.iter().all(|l| is_hex96(l)) || !support.iter().all(|s| is_hex96(s)) {
        return false;
    }
    let mut it = support.iter();
    let r = match verify_rec(0, count, lo, known, &mut it) {
        Some(r) => r,
        None => return false,
    };
    it.next().is_none() && bound_root(count, &r) == root
}
