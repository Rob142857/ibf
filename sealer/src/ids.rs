//! Id grammar (from the IBF v0.2 schemas). Hand-written so there is no regex dependency.

fn alnum(c: char) -> bool {
    c.is_ascii_lowercase() || c.is_ascii_digit()
}

/// `^[a-z0-9]+(?:-[a-z0-9]+)*$` (no length bound).
fn slug(s: &str) -> bool {
    !s.is_empty() && s.split('-').all(|p| !p.is_empty() && p.chars().all(alnum))
}

/// Collection id: slug, 3..=64 chars.
pub fn is_collection(s: &str) -> bool {
    (3..=64).contains(&s.len()) && slug(s)
}

/// Release tag: `^[a-z0-9][a-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)*$`, at most 128 chars.
pub fn is_release_tag(s: &str) -> bool {
    s.len() <= 128
        && !s.is_empty()
        && s.split('/').all(|seg| {
            let mut ch = seg.chars();
            match ch.next() {
                Some(c) if alnum(c) => ch.all(|c| alnum(c) || c == '.' || c == '_' || c == '-'),
                _ => false,
            }
        })
}

fn digits(s: &str, lo: usize, hi: usize) -> bool {
    (lo..=hi).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit())
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum PieceKind {
    Leaf,
    Line,
}

/// Parsed piece id.
pub struct PieceId<'a> {
    pub collection: &'a str,
    pub leaf: &'a str,
    pub line: Option<&'a str>,
    pub kind: PieceKind,
}

/// `<collection>/<4..6 digits>` (leaf) or `<collection>/<4..6 digits>/<[rtfchp]><2..3 digits>` (line).
pub fn parse_piece_id(s: &str) -> Option<PieceId<'_>> {
    let parts: Vec<&str> = s.split('/').collect();
    if parts.len() < 2 || parts.len() > 3 || !slug(parts[0]) || !digits(parts[1], 4, 6) {
        return None;
    }
    if parts.len() == 2 {
        return Some(PieceId { collection: parts[0], leaf: parts[1], line: None, kind: PieceKind::Leaf });
    }
    let l = parts[2];
    let mut ch = l.chars();
    match ch.next() {
        Some(z) if "rtfchp".contains(z) && digits(&l[1..], 2, 3) => {
            Some(PieceId { collection: parts[0], leaf: parts[1], line: Some(l), kind: PieceKind::Line })
        }
        _ => None,
    }
}

/// Edition id: `<collection>.r<N>`, N = 1..9999 with no leading zero.
pub fn parse_edition_id(s: &str) -> Option<(&str, u32)> {
    let (c, r) = s.split_once('.')?;
    if !slug(c) {
        return None;
    }
    let n = r.strip_prefix('r')?;
    if n.is_empty() || n.len() > 4 || n.starts_with('0') || !n.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some((c, n.parse().ok()?))
}

/// RFC 3339 UTC with a Z suffix, whole seconds: `YYYY-MM-DDTHH:MM:SSZ`. Sorts as text.
pub fn is_utc_time(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 20 || b[4] != b'-' || b[7] != b'-' || b[10] != b'T' || b[13] != b':' || b[16] != b':' || b[19] != b'Z' {
        return false;
    }
    let num = |a: usize, z: usize| s[a..z].bytes().all(|c| c.is_ascii_digit()).then(|| s[a..z].parse::<u32>().unwrap());
    match (num(0, 4), num(5, 7), num(8, 10), num(11, 13), num(14, 16), num(17, 19)) {
        (Some(y), Some(mo), Some(d), Some(h), Some(mi), Some(se)) => {
            let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
            let dim = match mo {
                1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
                4 | 6 | 9 | 11 => 30,
                2 => if leap { 29 } else { 28 },
                _ => return false,
            };
            (1..=dim).contains(&d) && h < 24 && mi < 60 && se < 60
        }
        _ => false,
    }
}

/// ISBN-13 check digit.
pub fn isbn13_ok(s: &str) -> bool {
    if s.len() != 13 || !s.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    let d: Vec<u32> = s.bytes().map(|b| (b - b'0') as u32).collect();
    let sum: u32 = d[..12].iter().enumerate().map(|(i, x)| if i % 2 == 0 { *x } else { x * 3 }).sum();
    (10 - sum % 10) % 10 == d[12]
}
