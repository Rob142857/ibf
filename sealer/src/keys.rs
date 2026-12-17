//! ML-DSA-87 (FIPS 204) signing and verifying through the RustCrypto `ml-dsa` crate.
//! The signing seed is read from a file or stdin, never printed, never logged, never copied.
use crate::canon::sha3_hex;
use ml_dsa::{EncodedSignature, EncodedVerifyingKey, ExpandedSigningKey, MlDsa87, VerifyingKey};
use std::io::Read;
use zeroize::Zeroizing;

pub const SIG_ALG: &str = "ML-DSA-87";
pub const CTX_RELEASE: &[u8] = b"ibf-release-v1";
pub const CTX_EDITION: &[u8] = b"ibf-edition-v1";
pub const CTX_ROTATE: &[u8] = b"ibf-key-rotate-v1";
pub const CTX_REVOKE: &[u8] = b"ibf-key-revoke-v1";

pub type Seed = Zeroizing<[u8; 32]>;

/// Read a seed: 32 raw bytes, or 64 hex characters (surrounding whitespace allowed).
/// `-` reads stdin. Error messages never include seed content.
pub fn read_seed(path: &str) -> Result<Seed, String> {
    let mut raw = Zeroizing::new(Vec::new());
    if path == "-" {
        std::io::stdin().lock().take(4096).read_to_end(&mut raw).map_err(|_| "cannot read the seed from stdin".to_string())?;
    } else {
        let f = std::fs::File::open(path).map_err(|_| "cannot open the seed file".to_string())?;
        f.take(4096).read_to_end(&mut raw).map_err(|_| "cannot read the seed file".to_string())?;
    }
    let mut seed = Zeroizing::new([0u8; 32]);
    if raw.len() == 32 {
        seed.copy_from_slice(&raw);
        return Ok(seed);
    }
    let txt = std::str::from_utf8(&raw).map_err(|_| "the seed must be 32 raw bytes or 64 hex characters".to_string())?;
    let t = Zeroizing::new(txt.trim().to_string());
    if t.len() == 64 {
        if let Ok(b) = hex::decode(t.as_str()) {
            let b = Zeroizing::new(b);
            seed.copy_from_slice(&b);
            return Ok(seed);
        }
    }
    Err("the seed must be 32 raw bytes or 64 hex characters".into())
}

/// ML-DSA-87 keeps large arrays on the stack; Windows main threads (1 MB) and test threads (2 MB)
/// are too small, so each crypto call runs on its own thread with a roomy stack.
fn big_stack<T: Send>(f: impl FnOnce() -> T + Send) -> T {
    std::thread::scope(|s| {
        std::thread::Builder::new().stack_size(64 * 1024 * 1024).spawn_scoped(s, f).expect("crypto thread").join().expect("crypto thread panicked")
    })
}

fn signing_key(seed: &[u8; 32]) -> ExpandedSigningKey<MlDsa87> {
    let mut xi: ml_dsa::Seed = (*seed).into();
    let k = ExpandedSigningKey::<MlDsa87>::from_seed(&xi);
    // wipe the extra copy of the seed
    for b in xi.iter_mut() {
        unsafe { std::ptr::write_volatile(b, 0) };
    }
    std::sync::atomic::compiler_fence(std::sync::atomic::Ordering::SeqCst);
    k
}

/// Message signed to endorse a new key: tag, publisher, old fingerprint, valid_from, then the raw new public key.
pub fn rotate_message(publisher: &str, old_fp: &str, valid_from: &str, new_pk: &[u8]) -> Vec<u8> {
    let mut m = crate::canon::TAG_KEY_ROTATE.as_bytes().to_vec();
    m.extend_from_slice(format!("{publisher}|{old_fp}|{valid_from}|").as_bytes());
    m.extend_from_slice(new_pk);
    m
}

/// Message signed to revoke a key: tag then `<fingerprint>|<revoked_at>`.
pub fn revoke_message(fp: &str, at: &str) -> Vec<u8> {
    let mut m = crate::canon::TAG_KEY_REVOKE.as_bytes().to_vec();
    m.extend_from_slice(format!("{fp}|{at}").as_bytes());
    m
}

/// Raw public key bytes (2592 bytes) for a seed.
pub fn public_key(seed: &[u8; 32]) -> Vec<u8> {
    big_stack(|| signing_key(seed).verifying_key().encode().to_vec())
}

/// SHA3-384 of the raw public key, lowercase hex.
pub fn fingerprint(pk: &[u8]) -> String {
    sha3_hex(pk)
}

/// Deterministic ML-DSA-87 signature (FIPS 204 section 5.2, deterministic variant) with a context string.
pub fn sign(seed: &[u8; 32], ctx: &[u8], msg: &[u8]) -> Result<Vec<u8>, String> {
    big_stack(|| {
        let sk = signing_key(seed);
        let sig = sk.sign_deterministic(msg, ctx).map_err(|_| "signing failed (context too long?)".to_string())?;
        Ok(sig.encode().to_vec())
    })
}

/// Verify an ML-DSA-87 signature. False for any malformed input.
pub fn verify(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    big_stack(|| verify_inner(pk, ctx, msg, sig))
}

fn verify_inner(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    let Ok(vk_enc) = <&EncodedVerifyingKey<MlDsa87>>::try_from(pk) else { return false };
    let vk = VerifyingKey::<MlDsa87>::decode(vk_enc);
    let Ok(sig_enc) = <&EncodedSignature<MlDsa87>>::try_from(sig) else { return false };
    let Some(sig) = ml_dsa::Signature::<MlDsa87>::decode(sig_enc) else { return false };
    vk.verify_with_context(msg, ctx, &sig)
}

/// Write a fresh random seed. Refuses to overwrite. Owner-only permissions where the OS allows.
/// Returns the public key fingerprint and a list of plain warnings the caller MUST show to the person.
pub fn keygen(out: &str) -> Result<(String, Vec<String>), String> {
    use std::io::Write;
    let mut seed = Zeroizing::new([0u8; 32]);
    getrandom::getrandom(&mut seed[..]).map_err(|_| "the operating system could not give random bytes".to_string())?;
    let mut oo = std::fs::OpenOptions::new();
    oo.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        oo.mode(0o600);
    }
    let mut f = oo.open(out).map_err(|e| format!("cannot create the seed file (it must not exist yet): {}", e.kind()))?;
    f.write_all(&seed[..]).map_err(|_| "cannot write the seed file".to_string())?;
    f.sync_all().ok();
    drop(f);
    let mut warnings = Vec::new();
    #[cfg(windows)]
    if let Err(m) = restrict_windows(out) {
        warnings.push(format!("WARNING: could not make the seed file owner-only ({m}). Anyone with access to this folder may be able to read it. Move it to a private folder or fix the permissions now."));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(out).map(|m| m.permissions().mode() & 0o777).unwrap_or(0o777);
        if mode & 0o077 != 0 {
            warnings.push(format!("WARNING: the seed file permissions are {mode:o}, not owner-only (600). Fix them now."));
        }
    }
    let abs = std::fs::canonicalize(out).unwrap_or_else(|_| std::path::PathBuf::from(out));
    if let Some(w) = synced_folder_warning(&abs) {
        warnings.push(w);
    }
    let fp = fingerprint(&public_key(&seed));
    warnings.push(format!(
        "SEED WRITTEN: {}\n  - This file is your signing key in plain form. Anyone who copies it can sign as you. Keep it on an encrypted disk or a hardware-backed store.\n  - This is your ONLY copy. There is NO recovery: if you lose it, nobody (not us) can restore it. You would start a new key and a new history, and readers will see the break.\n  - Back it up NOW: an encrypted copy kept offline, not in a synced folder and not in a repository.\n  - Signing is deterministic (FIPS 204 allows it). Sign only on a machine you trust.\n  - The line printed on standard output is your public key fingerprint. When the registry shows a fingerprint for you, compare it with this one and keep a copy offline.",
        abs.display()
    ));
    Ok((fp, warnings))
}

/// A warning when `path` sits inside a folder that a sync service copies off the machine, or inside a git work tree.
pub fn synced_folder_warning(path: &std::path::Path) -> Option<String> {
    let lower = |c: &std::ffi::OsStr| c.to_string_lossy().to_lowercase();
    for c in path.components() {
        let n = lower(c.as_os_str());
        if n.starts_with("onedrive") || n == "dropbox" || n.starts_with("icloud") || n == "mobile documents" || n.starts_with("google drive") || n == "googledrive" || n == "box" || n == "sync" {
            return Some(format!("WARNING: the seed file is inside a synced folder ({}). A sync service copies it to the cloud and to other devices. Move it to a local, private, encrypted place and delete this copy.", c.as_os_str().to_string_lossy()));
        }
    }
    let mut dir = path.parent();
    while let Some(d) = dir {
        if d.join(".git").exists() {
            return Some("WARNING: the seed file is inside a git work tree. A commit or a push would publish your signing key. Move it outside the repository.".into());
        }
        dir = d.parent();
    }
    None
}

/// Windows: drop inherited permissions, grant only the current user, then READ the result back and refuse to call it done
/// unless nobody else is listed.
#[cfg(windows)]
fn restrict_windows(path: &str) -> Result<(), String> {
    let user = std::env::var("USERNAME").map_err(|_| "no USERNAME in the environment".to_string())?;
    let st = std::process::Command::new("icacls")
        .arg(path)
        .arg("/inheritance:r")
        .arg("/grant:r")
        .arg(format!("{user}:F"))
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| format!("icacls could not run: {}", e.kind()))?;
    if !st.success() {
        return Err("icacls failed".into());
    }
    let out = std::process::Command::new("icacls").arg(path).output().map_err(|e| format!("icacls could not run: {}", e.kind()))?;
    let text = String::from_utf8_lossy(&out.stdout).to_lowercase();
    for bad in ["everyone", "builtin\\users", "authenticated users"] {
        if text.contains(bad) {
            return Err(format!("{bad} still has access"));
        }
    }
    Ok(())
}
