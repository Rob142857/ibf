//! A package is a folder or a zip bundle. Reads only; both readers are hardened.
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use unicode_normalization::UnicodeNormalization;

/// 20 MiB per file, 2 GiB in total, 100,000 files (folders and zips alike).
pub const MAX_FILE: u64 = 20_971_520;
pub const MAX_TOTAL: u64 = 2_147_483_648;
pub const MAX_FILES: usize = 100_000;

pub enum Package {
    Dir(PathBuf),
    Mem(BTreeMap<String, Vec<u8>>),
    /// A folder whose `seal/` is replaced by `extra` (used to self-check a seal before it is written).
    Overlay(PathBuf, BTreeMap<String, Vec<u8>>),
}

/// A relative path inside a package: no empty parts, `.`, `..`, drive letters, absolute or backslash forms.
pub fn safe_rel_path(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("empty path".into());
    }
    if name.contains('\\') {
        return Err(format!("backslash in path {name:?}"));
    }
    if name.starts_with('/') {
        return Err(format!("absolute path {name:?}"));
    }
    let b = name.as_bytes();
    if b.len() >= 2 && b[1] == b':' && b[0].is_ascii_alphabetic() {
        return Err(format!("drive path {name:?}"));
    }
    if name.contains('\0') {
        return Err("NUL in path".into());
    }
    for part in name.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return Err(format!("path part {part:?} is not allowed in {name:?}"));
        }
    }
    Ok(())
}

/// Names that would collide when extracted on a case-folding or normalising file system.
fn fold(name: &str) -> String {
    name.nfc().collect::<String>().to_lowercase().nfc().collect()
}

/// Refuse names that differ only by case or by Unicode normalisation form.
pub fn check_folded_unique<'a>(names: impl Iterator<Item = &'a str>) -> Result<(), String> {
    let mut seen = std::collections::BTreeMap::new();
    for n in names {
        if let Some(o) = seen.insert(fold(n), n.to_string()) {
            return Err(format!("{o:?} and {n:?} are the same name after case and Unicode folding"));
        }
    }
    Ok(())
}

impl Package {
    pub fn open(path: &Path) -> Result<Package, String> {
        if path.is_dir() {
            return Package::dir(path);
        }
        if path.is_file() {
            let f = std::fs::File::open(path).map_err(|e| format!("cannot open {}: {}", path.display(), e.kind()))?;
            return Package::from_zip(f);
        }
        Err(format!("{} is neither a folder nor a zip file", path.display()))
    }

    /// A folder, checked like a zip: no symbolic links, the same size and count caps, no folded duplicates.
    pub fn dir(path: &Path) -> Result<Package, String> {
        let mut out = Vec::new();
        let mut total = 0u64;
        walk(path, "", 0, &mut out, &mut total)?;
        if out.len() > MAX_FILES {
            return Err(format!("folder holds more than {MAX_FILES} files"));
        }
        check_folded_unique(out.iter().map(|s| s.as_str()))?;
        Ok(Package::Dir(path.to_path_buf()))
    }

    pub fn from_zip<R: Read + std::io::Seek>(r: R) -> Result<Package, String> {
        let mut z = zip::ZipArchive::new(r).map_err(|e| format!("not a readable zip: {e}"))?;
        // The library merges entries that share a name; refuse such archives (zip64 too), overlapping
        // entries, and any archive comment that could hide a second end-of-central-directory record.
        if z.has_duplicate_names() {
            return Err("zip holds the same name twice".into());
        }
        if z.comment().windows(4).any(|w| w == b"PK\x05\x06" || w == b"PK\x06\x06" || w == b"PK\x06\x07") {
            return Err("zip comment contains an end-of-central-directory signature".into());
        }
        if z.has_overlapping_files().map_err(|e| format!("bad zip: {e}"))? {
            return Err("zip entries overlap".into());
        }
        if z.len() > MAX_FILES {
            return Err(format!("zip holds more than {MAX_FILES} files"));
        }
        let mut files = BTreeMap::new();
        let mut total: u64 = 0;
        for i in 0..z.len() {
            let mut e = z.by_index(i).map_err(|e| format!("bad zip entry: {e}"))?;
            let name = String::from_utf8(e.name_raw().to_vec()).map_err(|_| "zip entry name is not UTF-8".to_string())?;
            if name.ends_with('/') {
                safe_rel_path(name.trim_end_matches('/'))?;
                continue;
            }
            safe_rel_path(&name)?;
            if e.is_symlink() {
                return Err(format!("zip entry {name:?} is a symbolic link"));
            }
            if e.size() > MAX_FILE {
                return Err(format!("zip entry {name:?} is larger than {MAX_FILE} bytes"));
            }
            let mut buf = Vec::new();
            (&mut e).take(MAX_FILE + 1).read_to_end(&mut buf).map_err(|e| format!("cannot read {name:?}: {e}"))?;
            if buf.len() as u64 > MAX_FILE {
                return Err(format!("zip entry {name:?} expands past {MAX_FILE} bytes"));
            }
            total += buf.len() as u64;
            if total > MAX_TOTAL {
                return Err(format!("zip expands past {MAX_TOTAL} bytes in total"));
            }
            if files.insert(name.clone(), buf).is_some() {
                return Err(format!("zip holds {name:?} twice"));
            }
        }
        check_folded_unique(files.keys().map(|s| s.as_str()))?;
        Ok(Package::Mem(files))
    }

    pub fn read(&self, rel: &str) -> Option<Vec<u8>> {
        if safe_rel_path(rel).is_err() {
            return None;
        }
        match self {
            Package::Dir(d) => read_file(&d.join(rel)),
            Package::Mem(m) => m.get(rel).cloned(),
            Package::Overlay(d, extra) => {
                if rel == "seal" || rel.starts_with("seal/") {
                    extra.get(rel).cloned()
                } else {
                    read_file(&d.join(rel))
                }
            }
        }
    }

    pub fn exists(&self, rel: &str) -> bool {
        self.read(rel).is_some()
    }

    /// Relative paths (forward slashes) of files under `prefix/`, sorted.
    pub fn list(&self, prefix: &str) -> Vec<String> {
        let pre = format!("{}/", prefix.trim_end_matches('/'));
        self.list_all().into_iter().filter(|k| k.starts_with(&pre)).collect()
    }

    pub fn list_all(&self) -> Vec<String> {
        match self {
            Package::Mem(m) => m.keys().cloned().collect(),
            Package::Dir(d) => dir_files(d),
            Package::Overlay(d, extra) => {
                let mut v: Vec<String> = dir_files(d).into_iter().filter(|k| !k.starts_with("seal/")).collect();
                v.extend(extra.keys().cloned());
                v.sort();
                v
            }
        }
    }
}

fn dir_files(d: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut total = 0u64;
    let _ = walk(d, "", 0, &mut out, &mut total);
    out.sort();
    out
}

fn read_file(p: &Path) -> Option<Vec<u8>> {
    let md = std::fs::symlink_metadata(p).ok()?;
    if !md.is_file() || md.len() > MAX_FILE {
        return None;
    }
    std::fs::read(p).ok()
}

fn walk(dir: &Path, rel: &str, depth: usize, out: &mut Vec<String>, total: &mut u64) -> Result<(), String> {
    if depth > 16 {
        return Err("folder nesting is deeper than 16".into());
    }
    let rd = std::fs::read_dir(dir).map_err(|e| format!("cannot read folder {}: {}", dir.display(), e.kind()))?;
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        let md = std::fs::symlink_metadata(e.path()).map_err(|e| e.to_string())?;
        if md.file_type().is_symlink() {
            return Err(format!("{r:?} is a symbolic link; packages must not contain links"));
        }
        if md.is_dir() {
            walk(&e.path(), &r, depth + 1, out, total)?;
        } else if md.is_file() {
            if md.len() > MAX_FILE {
                return Err(format!("{r:?} is larger than {MAX_FILE} bytes"));
            }
            *total += md.len();
            if *total > MAX_TOTAL {
                return Err("folder is larger than 2 GiB in total".into());
            }
            out.push(r);
            if out.len() > MAX_FILES {
                return Err(format!("folder holds more than {MAX_FILES} files"));
            }
        }
    }
    Ok(())
}
