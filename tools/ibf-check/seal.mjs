// verifySeal: the full seal check for an IBF v0.2 package (both profiles), in pure JavaScript. Same rules as `ibf-seal verify`
// (S0..S6 in sealer/src/verify.rs), written from docs/SEALING.md and the Rust rules text. Runs in Node, Workers and browsers:
// no fs, no Buffer, no network. Apache-2.0.
//
//   verifySeal(files, publisherKeyJson, { now, pin, noMedia, caps }) ->
//     { result: "PASS"|"FAIL"|"PARTIAL"|"UNKNOWN_VERSION", rules:[{rule, ok, status, what, piece}], trusted, partial:[], notes:[], info:{} }
//
//   files            Map / plain object of relative path -> Uint8Array|string, or a memoryFiles() set.
//   publisherKeyJson a publisher-key.json (ibf-publisher-key/1) you got from a channel you trust (the key history the Worker pinned),
//                    or null. With it the signer is confirmed (trusted:true). Without it the result can be at best PARTIAL (NOT PROVEN).
//   opts.now         ISO "YYYY-MM-DDTHH:MM:SSZ" (or a Date). Used only for NOTES (a release asserted in the future, a key revoked since).
//   opts.pin         a key fingerprint; with a trusted history it must be in it, without one it must be the signing key.
//   opts.noMedia     image files are not in the package: image hashes come from the piece records, unchecked (result is then PARTIAL).
//   opts.expect      { collection, release, release_digest }: what the caller asked for. Any given field that differs is a FAIL (stops rollback and swaps).
//   opts.caps        { maxFiles, maxFileBytes, maxTotalBytes, maxLeaves, maxKeys } (defaults below).
//
// PASS means: every piece rebuilds to the sealed hash, the Merkle v2 root and release digest recompute, the ML-DSA-87 signature
// (context ibf-release-v1) verifies under a key in the history inside its validity window, any edition record is signed and matches,
// AND the signer was confirmed by the pinned history. It does NOT mean the book is true, only that these bytes are what was sealed.
import { sha3Hex, mldsaVerify } from "./lib/crypto.mjs";
import { utf8, cat, fromHex } from "./lib/bytes.mjs";
import { strictParse } from "./strictjson.mjs";

export { sha3Hex };

const CAPS = { maxFiles: 20000, maxFileBytes: 20 * 1048576, maxTotalBytes: 128 * 1048576, maxLeaves: 500000, maxKeys: 32 };
const HEX96 = /^[0-9a-f]{96}$/;
const isHex96 = (s) => typeof s === "string" && HEX96.test(s);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
class Fail extends Error { constructor(rule, piece, msg) { super(msg); this.rule = rule; this.piece = piece || "-"; } }
const fail = (rule, piece, msg) => new Fail(rule, piece, msg);
const str = (o, k) => (isObj(o) && typeof o[k] === "string" ? o[k] : undefined);

// ---- id grammar (sealer/src/ids.rs)
const slug = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const isCollection = (s) => s.length >= 3 && s.length <= 64 && slug(s);
const isReleaseTag = (s) => s.length > 0 && s.length <= 128 && s.split("/").every((seg) => /^[a-z0-9][a-z0-9._-]*$/.test(seg));
function parsePieceId(s) {
  if (typeof s !== "string") return null;
  const p = s.split("/");
  if (p.length < 2 || p.length > 3 || !slug(p[0]) || !/^[0-9]{4,6}$/.test(p[1])) return null;
  if (p.length === 2) return { collection: p[0], leaf: p[1], line: undefined, kind: "leaf" };
  return /^[rtfchp][0-9]{2,3}$/.test(p[2]) ? { collection: p[0], leaf: p[1], line: p[2], kind: "line" } : null;
}
function parseEditionId(s) {
  const i = typeof s === "string" ? s.indexOf(".") : -1;
  if (i < 0) return null;
  const c = s.slice(0, i), r = s.slice(i + 1);
  return slug(c) && /^r[1-9][0-9]{0,3}$/.test(r) ? { collection: c, n: Number(r.slice(1)) } : null;
}
function isUtcTime(s) {
  const m = typeof s === "string" && /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})Z$/.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= dim && h < 24 && mi < 60 && se < 60;
}
function isbn13Ok(s) {
  if (!/^[0-9]{13}$/.test(s)) return false;
  const sum = [...s.slice(0, 12)].reduce((a, c, i) => a + Number(c) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}

// ---- canonical bytes (sealer/src/canon.rs): text rule B2, JCS subset, tagged hashes
const B2 = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
function checkText(s) {
  if (s !== s.normalize("NFC")) throw new Error("text is not Unicode NFC (refused, never normalised)");
  const m = B2.exec(s);
  if (m) throw new Error("text holds a character the format bans (B2): U+" + m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0"));
}
function jcs(v) {
  if (v === null) throw new Error("null is not allowed (an absent value is the empty string)");
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error("integer outside +/-(2^53-1), or a float");
    return String(v);
  }
  if (typeof v === "string") { checkText(v); return JSON.stringify(v); }
  if (Array.isArray(v)) return "[" + v.map(jcs).join(",") + "]";
  if (isObj(v)) {
    const ks = Object.keys(v).sort();
    return "{" + ks.map((k) => { if (!/^[\x00-\x7f]*$/.test(k)) throw new Error("object keys must be ASCII"); return JSON.stringify(k) + ":" + jcs(v[k]); }).join(",") + "}";
  }
  throw new Error("value cannot be canonicalised");
}
const tagged = (tag, v) => sha3Hex(utf8(tag + jcs(v)));
const pieceHash = (p) => tagged("IBF_PIECE_v1", p);

// ---- Merkle v2 (sealer/src/merkle.rs)
const H = (s) => sha3Hex(utf8(s));
function plainRoot(leaves) {
  if (!leaves.every(isHex96)) throw new Error("merkle leaf must be exactly 96 lowercase hex characters");
  if (!leaves.length) return H("IBF_EMPTY_v2");
  const hs = leaves.map((l) => H("IBF_LEAF_v2" + l));
  const sub = (lo, hi) => {
    if (hi - lo === 1) return hs[lo];
    let k = 1; while (k * 2 < hi - lo) k *= 2;
    return H("IBF_NODE_v2" + sub(lo, lo + k) + sub(lo + k, hi));
  };
  return sub(0, hs.length);
}
const releaseRootOf = (leaves) => H("IBF_ROOT_v2" + leaves.length + ":" + plainRoot(leaves));

// ---- loading
const isPlain = (v) => v instanceof Map || (isObj(v) && typeof v.bytes !== "function" && !(v instanceof Uint8Array));
function loadFiles(files, caps) {
  const out = new Map();
  let total = 0;
  const add = (path, data) => {
    const b = typeof data === "string" ? utf8(data) : data;
    if (!(b instanceof Uint8Array)) throw new Error("file " + path + " is not bytes");
    if (b.length > caps.maxFileBytes) throw new Error(`${path} is larger than ${caps.maxFileBytes} bytes`);
    total += b.length;
    if (total > caps.maxTotalBytes) throw new Error(`the package is larger than ${caps.maxTotalBytes} bytes in total`);
    if (out.size >= caps.maxFiles) throw new Error(`more than ${caps.maxFiles} files`);
    out.set(path, b);
  };
  if (files instanceof Map || isPlain(files)) {
    for (const [k, v] of files instanceof Map ? files : Object.entries(files)) add(String(k), v);
  } else if (files && typeof files.list === "function") { // a memoryFiles() set
    const walk = (d) => { for (const n of files.list(d)) { const p = d ? d + "/" + n : n; if (files.isDir(p)) walk(p); else add(p, files.bytes(p)); } };
    walk("");
  } else throw new Error("files must be a Map, an object of path -> bytes, or a memoryFiles() set");
  return out;
}
function safeRelPath(n) {
  if (!n) return "empty path";
  if (n.includes("\\")) return "backslash in path " + JSON.stringify(n);
  if (n.startsWith("/")) return "absolute path " + JSON.stringify(n);
  if (/^[A-Za-z]:/.test(n)) return "drive path " + JSON.stringify(n);
  if (n.includes("\0")) return "NUL in path";
  for (const p of n.split("/")) if (p === "" || p === "." || p === "..") return `path part ${JSON.stringify(p)} is not allowed in ${JSON.stringify(n)}`;
  return "";
}
const fold = (n) => n.normalize("NFC").toLowerCase().normalize("NFC");
function hasBytes(u8, pat) {
  const f = pat[0];
  outer: for (let i = u8.indexOf(f); i >= 0 && i + pat.length <= u8.length; i = u8.indexOf(f, i + 1)) {
    for (let j = 1; j < pat.length; j++) if (u8[i + j] !== pat[j]) continue outer;
    return true;
  }
  return false;
}
const parse = (bytes, what, rule) => {
  try { return strictParse(bytes, { maxBytes: 20 * 1048576 }); } catch (e) { throw fail(rule, "-", `${what} is not valid JSON: ${e.message}`); }
};
function onlyKeys(v, required, optional, what, rule) {
  if (!isObj(v)) throw fail(rule, "-", `${what} is not an object`);
  for (const k of required) if (!(k in v)) throw fail(rule, "-", `${what} lacks ${k}`);
  for (const k of Object.keys(v)) if (!required.includes(k) && !optional.includes(k)) throw fail(rule, "-", `${what} has an unknown field ${k}`);
}
function hex96Field(v, k, what, rule, allowEmpty = false) {
  const s = v[k];
  if (typeof s !== "string") throw fail(rule, "-", `${what}.${k} must be a string`);
  if (!((allowEmpty && s === "") || HEX96.test(s))) throw fail(rule, "-", `${what}.${k} must be 96 lowercase hex characters`);
}
function countField(v, what, rule) {
  const n = v.count;
  if (!Number.isSafeInteger(n) || n < 0) throw fail(rule, "-", `${what}.count must be a whole number`);
  return n;
}
function strictSigHex(raw) {
  if (typeof raw !== "string" || !raw.endsWith("\n")) throw "must end with exactly one newline";
  const t = raw.slice(0, -1);
  if (!/^[0-9a-f]{9254}$/.test(t)) throw "must be 9254 lowercase hex characters";
  return t;
}
const text = (bytes, what, rule) => { try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw fail(rule, "-", `${what} is not text`); } };

function checkReleaseShape(r) {
  onlyKeys(r, ["format", "publisher", "collection", "release", "count", "release_root", "manifest_hash", "prev_release_root", "sig_alg", "text_basis", "rights_claim"], ["embeddings_manifest_hash"], "release", "S0");
  if (r.format !== "ibf-release/1") throw fail("S0", "-", "release format must be ibf-release/1");
  if (r.sig_alg !== "ML-DSA-87") throw fail("S0", "-", "sig_alg must be ML-DSA-87 for a v1 seal");
  if (r.text_basis !== "as-printed" && r.text_basis !== "corrected") throw fail("S0", "-", "release text_basis must be as-printed or corrected");
  if (typeof r.publisher !== "string" || !r.publisher) throw fail("S0", "-", "release publisher must be a non-empty string");
  countField(r, "release", "S0");
  hex96Field(r, "release_root", "release", "S0");
  hex96Field(r, "manifest_hash", "release", "S0");
  hex96Field(r, "prev_release_root", "release", "S0", true);
  if ("embeddings_manifest_hash" in r) hex96Field(r, "embeddings_manifest_hash", "release", "S0", true);
  const rc = r.rights_claim;
  onlyKeys(rc, ["claimant", "basis", "asserted_at"], [], "rights_claim", "S0");
  for (const k of ["claimant", "basis"]) if (typeof rc[k] !== "string") throw fail("S0", "-", `rights_claim.${k} must be a string`);
  if (!isUtcTime(rc.asserted_at)) throw fail("S0", "-", "rights_claim.asserted_at must be RFC 3339 UTC with a Z suffix (YYYY-MM-DDTHH:MM:SSZ)");
}

// ---- key history (sealer/src/hist.rs, SEALING.md section 9)
const mlv = (pkHex, ctx, msg, sig) => mldsaVerify(pkHex, ctx, msg, sig);
function parseHist(kf, caps) {
  const f = (m) => fail("S3", "-", m);
  onlyKeys(kf, ["format", "publisher", "sig_alg", "keys"], [], "publisher-key.json", "S3");
  if (kf.format !== "ibf-publisher-key/1" || kf.sig_alg !== "ML-DSA-87") throw f("publisher-key.json format or sig_alg is wrong");
  if (typeof kf.publisher !== "string" || !kf.publisher) throw f("publisher-key.json publisher must be a non-empty string");
  if (!Array.isArray(kf.keys) || !kf.keys.length) throw f("publisher-key.json keys must be a non-empty list");
  if (kf.keys.length > caps.maxKeys) throw f(`publisher-key.json holds more than ${caps.maxKeys} keys`);
  const h = { publisher: kf.publisher, pks: [], fps: [], valid_from: [], revoked: kf.keys.map(() => null) };
  kf.keys.forEach((k, i) => {
    onlyKeys(k, ["fingerprint", "public_key", "valid_from"], ["endorsement", "revocation"], "key entry", "S3");
    let pk; try { pk = fromHex(k.public_key); } catch { throw f("a public_key is not hex"); }
    const fp = sha3Hex(pk);
    if (k.fingerprint !== fp) throw f("a key entry fingerprint is not the SHA3-384 of its public key");
    if (h.fps.includes(fp)) throw f(`key ${fp.slice(0, 16)} appears twice in the history`);
    if (!isUtcTime(k.valid_from)) throw f("a key entry valid_from is not a UTC time");
    if (i > 0) {
      if (k.valid_from < h.valid_from[i - 1]) throw f("valid_from goes backwards in the history");
      if (!("endorsement" in k)) throw f(`key ${fp.slice(0, 16)} has no endorsement by the key before it`);
      onlyKeys(k.endorsement, ["by", "signature"], [], "endorsement", "S3");
      if (k.endorsement.by !== h.fps[i - 1]) throw f("an endorsement is not by the previous key");
      let sig; try { sig = fromHex(k.endorsement.signature); } catch { sig = new Uint8Array(0); }
      const msg = cat(utf8("IBF_KEYROTATE_v1"), utf8(`${h.publisher}|${h.fps[i - 1]}|${k.valid_from}|`), pk);
      if (!mlv(h.pks[i - 1], "ibf-key-rotate-v1", msg, sig)) throw f(`the endorsement of key ${fp.slice(0, 16)} does not verify`);
    } else if ("endorsement" in k) throw f("the first key cannot carry an endorsement");
    h.pks.push(k.public_key.toLowerCase());
    h.fps.push(fp);
    h.valid_from.push(k.valid_from);
  });
  kf.keys.forEach((k, i) => {
    if (!("revocation" in k)) return;
    onlyKeys(k.revocation, ["revoked_at", "signature"], [], "revocation", "S3");
    const at = k.revocation.revoked_at;
    if (!isUtcTime(at)) throw f("revoked_at is not a UTC time");
    let sig; try { sig = fromHex(k.revocation.signature); } catch { sig = new Uint8Array(0); }
    const msg = cat(utf8("IBF_KEYREVOKE_v1"), utf8(`${h.fps[i]}|${at}`));
    let ok = false;
    for (let j = i; j < h.pks.length && !ok; j++) ok = mlv(h.pks[j], "ibf-key-revoke-v1", msg, sig);
    if (!ok) throw f(`the revocation of key ${h.fps[i].slice(0, 16)} does not verify`);
    h.revoked[i] = at;
  });
  for (let i = 1; i < h.pks.length; i++) if (h.revoked[i - 1] && h.valid_from[i] >= h.revoked[i - 1]) throw f(`key ${h.fps[i].slice(0, 16)} was endorsed at or after its endorser was revoked (${h.revoked[i - 1]})`);
  return h;
}
const isPrefixOf = (a, b) => a.publisher === b.publisher && a.pks.length <= b.pks.length && a.pks.every((x, i) => x === b.pks[i]) && a.valid_from.every((x, i) => x === b.valid_from[i]);
const findSigner = (h, ctx, msg, sig) => { for (let i = h.pks.length - 1; i >= 0; i--) if (mlv(h.pks[i], ctx, msg, sig)) return i; return -1; };
const hexBytes = (s) => fromHex(s);

// ---- pieces (sealer/src/pieces.rs)
function sealedPiece(rec, collection, image, textOnly) {
  if (!isObj(rec) || typeof rec.id !== "string") throw new Error("record has no id");
  const pid = parsePieceId(rec.id);
  if (!pid) throw new Error("id does not follow the id grammar");
  if (pid.collection !== collection) throw new Error(`id is not in collection ${collection}`);
  if (rec.kind === "line") {
    if (pid.kind !== "line") throw new Error("a line record needs a line id");
    if (typeof rec.zone !== "string") throw new Error("line has no zone");
    if (typeof rec.text !== "string") throw new Error("line has no text");
    if (rec.zone.length !== 1 || !"rtfchp".includes(rec.zone) || !pid.line.startsWith(rec.zone)) throw new Error("line zone does not match its id");
    checkText(rec.text);
    return { id: rec.id, kind: "line", zone: rec.zone, text: rec.text };
  }
  if (rec.kind === "leaf") {
    if (pid.kind !== "leaf") throw new Error("a leaf record needs a leaf id");
    if (typeof rec.printed_page !== "string") throw new Error("leaf has no printed_page");
    checkText(rec.printed_page);
    if (textOnly) {
      for (const k of ["image", "width", "height", "box"]) if (k in rec) throw new Error(`a text-book/1 leaf must not carry "${k}" (B7t)`);
      return { id: rec.id, kind: "leaf", printed_page: rec.printed_page };
    }
    const im = rec.image;
    if (!isObj(im)) throw new Error("leaf has no image");
    if (typeof im.media_type !== "string") throw new Error("image has no media_type");
    if (!["image/webp", "image/png", "image/jpeg"].includes(im.media_type)) throw new Error("image media_type is not one of webp, png, jpeg");
    let sha, bytes;
    if (image) [sha, bytes] = image;
    else {
      if (typeof im.sha3_384 !== "string") throw new Error("image has no sha3_384");
      if (!Number.isSafeInteger(im.bytes) || im.bytes < 0) throw new Error("image has no bytes");
      sha = im.sha3_384; bytes = im.bytes;
    }
    if (!isHex96(sha) || !(bytes > 0)) throw new Error("image hash must be 96 lowercase hex characters and bytes must be above 0");
    let src = "";
    if ("source_sha256" in im) {
      if (typeof im.source_sha256 !== "string") throw new Error("source_sha256 must be a string");
      src = im.source_sha256;
    }
    if (src && !/^[0-9a-f]{64}$/.test(src)) throw new Error("source_sha256 must be 64 lowercase hex characters");
    return { id: rec.id, kind: "leaf", printed_page: rec.printed_page, image: { media_type: im.media_type, sha3_384: sha, bytes, source_sha256: src } };
  }
  throw new Error("kind must be leaf or line");
}

function loadBook(F) {
  const b = F.get("book.json");
  if (!b) throw fail("S0", "-", "book.json is missing");
  const book = parse(b, "book.json", "S0");
  if (!isObj(book) || typeof book.collection !== "string" || !isCollection(book.collection)) throw fail("S0", "-", "book.json collection is not a valid collection id");
  if (typeof book.release !== "string" || !isReleaseTag(book.release)) throw fail("S0", "-", "book.json release is not a valid release tag");
  if (book.text_basis !== "as-printed" && book.text_basis !== "corrected") throw fail("S0", "-", "book.json text_basis must be as-printed or corrected");
  return book;
}

function loadPieces(F, book, noMedia, caps) {
  const collection = book.collection;
  let textOnly;
  if (book.profile === undefined || book.profile === "page-image-book/1") textOnly = false;
  else if (book.profile === "text-book/1") textOnly = true;
  else throw fail("S0", "-", `book.json profile ${JSON.stringify(book.profile)} is not page-image-book/1 or text-book/1`);
  if (textOnly && (F.has("images.json") || [...F.keys()].some((k) => k.startsWith("media/")))) throw fail("S1", "-", "a text-book/1 package must have no images.json and no media/ (K1)");
  const images = F.has("images.json") ? parse(F.get("images.json"), "images.json", "S1") : null;
  const out = new Map();
  const files = [...F.keys()].filter((k) => k.startsWith("pieces/") && k.endsWith(".jsonl")).sort();
  if (!files.length) throw fail("S1", "-", "no pieces/*.jsonl files in the package");
  for (const f of files) {
    const stem = f.slice("pieces/".length, -".jsonl".length);
    const txt = text(F.get(f), f, "S1");
    for (const line of txt.split("\n")) {
      if (!line.replace(/[ \t\r]/g, "")) continue; // only JSON whitespace; a lone U+FEFF line is NOT blank (Rust trim keeps it)
      let rec;
      try { rec = strictParse(line, { maxBytes: 20 * 1048576 }); } catch (e) { throw fail("S1", "-", `${f}: not valid JSON: ${e.message}`); }
      const id = isObj(rec) && typeof rec.id === "string" ? rec.id : "-";
      const pid = parsePieceId(id);
      if (!pid) throw fail("S1", id, "id does not follow the id grammar");
      if (pid.leaf !== stem) throw fail("S1", id, `piece is in ${f} but its leaf is ${pid.leaf}`);
      let image = null;
      if (pid.kind === "leaf" && !textOnly) {
        const ent = isObj(images) && isObj(images.leaves) ? images.leaves[pid.leaf] : undefined;
        const rel = isObj(ent) ? ent.file : undefined;
        let data = null;
        if (typeof rel === "string") {
          const bad = safeRelPath(rel);
          if (bad) throw fail("S1", id, `images.json path ${JSON.stringify(rel)} is not a safe relative path`);
          data = F.get(rel) ?? null;
        }
        if (data) {
          const sha = sha3Hex(data);
          const im = rec.image;
          if (!isObj(im) || im.sha3_384 !== sha || im.bytes !== data.length) throw fail("S1", id, "the stored image bytes do not match the hash and size in the piece record");
          image = [sha, data.length];
        } else if (!noMedia) throw fail("S1", id, "the image file is missing from the package");
      }
      let sp;
      try { sp = sealedPiece(rec, collection, image, textOnly); } catch (e) { throw fail("S1", id, e.message); }
      if (out.has(id)) throw fail("S1", id, "duplicate piece id");
      out.set(id, sp);
      if (out.size > caps.maxLeaves) throw fail("S1", "-", `more than ${caps.maxLeaves} pieces`);
    }
  }
  return out;
}

// ---- the rules
function loadSeal(F) {
  const get = (rel) => { const b = F.get(rel); if (!b) throw fail("S0", "-", `${rel} is missing`); return b; };
  const manifest = parse(get("seal/manifest.json"), "seal/manifest.json", "S0");
  const release = parse(get("seal/release.json"), "seal/release.json", "S0");
  const keyfile = parse(get("seal/publisher-key.json"), "seal/publisher-key.json", "S0");
  let sigHex;
  try { sigHex = strictSigHex(text(get("seal/release.sig"), "seal/release.sig", "S0")); } catch (m) { if (m instanceof Fail) throw m; throw fail("S0", "-", "seal/release.sig: " + m); }
  onlyKeys(manifest, ["format", "collection", "release", "count", "public", "gated"], [], "manifest", "S0");
  if (manifest.format !== "ibf-manifest/1") throw fail("S0", "-", "manifest format must be ibf-manifest/1");
  const mc = manifest.collection;
  if (typeof mc !== "string" || !isCollection(mc) || typeof manifest.release !== "string" || !isReleaseTag(manifest.release)) throw fail("S0", "-", "manifest collection or release does not follow the grammar");
  countField(manifest, "manifest", "S0");
  if (!Array.isArray(manifest.public)) throw fail("S0", "-", "manifest.public must be an array");
  for (const e of manifest.public) {
    onlyKeys(e, ["id", "h"], [], "manifest.public entry", "S0");
    const p = parsePieceId(e.id);
    if (!p || p.collection !== mc) throw fail("S0", String(e.id), "id does not follow the id grammar for this collection");
    try { hex96Field(e, "h", "manifest.public entry", "S0"); } catch (x) { throw fail("S0", e.id, x.message); }
  }
  if (!Array.isArray(manifest.gated)) throw fail("S0", "-", "manifest.gated must be an array");
  for (const g of manifest.gated) if (!isHex96(g)) throw fail("S0", "-", "a manifest.gated entry is not 96 lowercase hex characters");
  checkReleaseShape(release);
  if (release.collection !== mc || release.release !== manifest.release) throw fail("S0", "-", "release and manifest name a different collection or release");
  return { manifest, release, sigHex, keyfile };
}

function ruleS1(F, l, opts, caps, sink) {
  const pub = l.manifest.public;
  if (opts.noMedia) for (const k of F.keys()) if (k.startsWith("media/")) throw fail("S1", "-", "image files are declared absent (noMedia) but the package carries " + k);
  let prev = null;
  const lw = new Set(), pw = new Set();
  for (const e of pub) {
    if (prev !== null && prev >= e.id) throw fail("S1", e.id, "manifest ids are not unique and in byte order");
    prev = e.id;
    const p = parsePieceId(e.id);
    lw.add(p.leaf.length);
    if (p.line) pw.add(p.line.length);
  }
  if (lw.size > 1 || pw.size > 1) throw fail("S1", "-", "digit width of leaf or line ids is not fixed across the collection");
  const book = loadBook(F);
  if (book.collection !== l.manifest.collection) throw fail("S1", "-", "book.json collection differs from the manifest");
  const pieces = loadPieces(F, book, opts.noMedia, caps);
  for (const e of pub) {
    const piece = pieces.get(e.id);
    if (!piece) throw fail("S1", e.id, "a sealed piece is not in the package");
    let h;
    try { h = pieceHash(piece); } catch (x) { throw fail("S1", e.id, x.message); }
    if (h !== e.h) throw fail("S1", e.id, "recomputed piece hash differs from the manifest");
  }
  const sealed = new Set(pub.map((e) => e.id));
  for (const id of pieces.keys()) if (!sealed.has(id)) throw fail("S1", id, "the package holds a piece that is not in the sealed manifest (gated text must not ship in a public package)");
  sink.book = book;
  return `${pub.length} public pieces: canonical bytes, ids and hashes match${opts.noMedia ? " (image files not in package, image hash taken from the record)" : ""}`;
}

function ruleS2(l, sink) {
  const pub = l.manifest.public, gated = l.manifest.gated;
  const leaves = pub.map((e) => e.h).concat(gated);
  const seen = new Set();
  for (let i = 0; i < leaves.length; i++) {
    if (seen.has(leaves[i])) throw i < pub.length ? fail("S2", pub[i].id, "two leaves are identical; leaves must be unique") : fail("S2", "-", `two leaves are identical (gated entry number ${i - pub.length + 1}); leaves must be unique`);
    seen.add(leaves[i]);
  }
  if (gated.some((g, i) => i > 0 && gated[i - 1] > g)) throw fail("S2", "-", "manifest.gated is not sorted");
  const n = leaves.length;
  if (l.manifest.count !== n) throw fail("S2", "-", "manifest count differs from the number of leaves");
  if (l.release.count !== n) throw fail("S2", "-", "release count differs from the number of leaves");
  const root = releaseRootOf(leaves);
  if (l.release.release_root !== root) throw fail("S2", "-", "recomputed release_root differs from the release payload");
  let mh;
  try { mh = tagged("IBF_MANIFEST_v1", l.manifest); } catch (x) { throw fail("S2", "-", x.message); }
  if (l.release.manifest_hash !== mh) throw fail("S2", "-", "recomputed manifest_hash differs from the release payload");
  sink.root = root;
  return `${n} unique leaves, count bound, release_root ${root.slice(0, 16)}`;
}

function ruleS3(F, l, trusted, opts, caps, sink) {
  let digest;
  try { digest = tagged("IBF_RELEASE_v1", l.release); } catch (x) { throw fail("S3", "-", x.message); }
  sink.digest = digest;
  const book = sink.book ?? loadBook(F);
  if (book.text_basis !== l.release.text_basis) throw fail("S3", "-", "release text_basis differs from book.json text_basis");
  if (book.release !== l.release.release) throw fail("S3", "-", "release tag differs from book.json release");
  const bundle = parseHist(l.keyfile, caps);
  if (bundle.publisher !== l.release.publisher) throw fail("S3", "-", "publisher-key.json names a different publisher than the release");
  let eff = bundle;
  if (trusted) {
    const th = (() => { try { return parseHist(trusted, caps); } catch (x) { throw fail("S3", "-", "trusted key history: " + x.message); } })();
    if (th.publisher !== bundle.publisher) throw fail("S3", "-", "the trusted key history is for a different publisher");
    if (!isPrefixOf(bundle, th)) throw fail("S3", "-", "the bundle's key history is not a prefix of the trusted one (forked or rewritten history)");
    eff = th;
  }
  const sig = hexBytes(l.sigHex), msg = hexBytes(digest);
  const si = findSigner(eff, "ibf-release-v1", msg, sig);
  if (si < 0) throw fail("S3", "-", "the signature does not verify (ML-DSA-87, context ibf-release-v1) under any key in the key history");
  sink.fingerprint = eff.fps[si];
  sink.hist = eff;
  const asserted = l.release.rights_claim.asserted_at;
  if (asserted < eff.valid_from[si]) throw fail("S3", "-", `the release was asserted at ${asserted}, before its signing key's valid_from ${eff.valid_from[si]}`);
  const next = eff.valid_from[si + 1];
  if (next !== undefined && asserted >= next) throw fail("S3", "-", `the release was asserted at ${asserted}, after the next key took over at ${next}: a rotated-out key cannot sign new releases`);
  const rev = eff.revoked[si];
  if (rev && asserted >= rev) throw fail("S3", "-", `the release was asserted at ${asserted}, after its signing key was revoked at ${rev}`);
  if (rev) sink.notes.push(`the signing key was revoked at ${rev}, after this release was asserted`);
  if (opts.now && asserted > opts.now) sink.notes.push(`the release says it was asserted at ${asserted}, which is after now (${opts.now})`);
  const pin = opts.pin;
  let how;
  if (trusted && pin) {
    if (!eff.fps.includes(pin)) throw fail("S3", "-", "the pinned fingerprint is not in the trusted key history");
    sink.trusted = true; how = "pinned, trusted key history";
  } else if (trusted) { sink.trusted = true; how = "trusted key history"; }
  else if (pin) {
    if (pin !== eff.fps[si]) throw fail("S3", "-", "the pinned fingerprint is not the key that signed this release (give a trusted key history to follow a rotation)");
    sink.trusted = true; how = "pinned";
    sink.notes.push("rotation and revocation NOT CHECKED: no trusted key history was given (a pin alone cannot see a revocation)");
  } else {
    sink.notes.push("NOT PROVEN: the signer is only the key the bundle names; give a pin or a publisher-key.json from a source you trust");
    sink.notes.push("rotation and revocation NOT CHECKED: no trusted key history was given");
    how = "signer NOT confirmed";
  }
  return `release_digest ${digest.slice(0, 16)}..., signature valid under key ${eff.fps[si].slice(0, 16)}... (${how})`;
}

function checkEditionShape(e, name, collection) {
  onlyKeys(e, ["format", "collection", "edition", "edition_id", "form", "sealed_release", "release_digest", "isbn"], ["publisher"], name, "S5");
  if (e.format !== "ibf-edition/1" || e.collection !== collection) throw fail("S5", "-", `${name}: format or collection is wrong`);
  const id = typeof e.edition_id === "string" ? e.edition_id : "";
  const p = parseEditionId(id);
  if (!p || p.collection !== collection) throw fail("S5", id, `${name}: edition_id must be <collection>.r<N> with the collection of this book`);
  if (name !== `seal/editions/${id}.json`) throw fail("S5", id, `${name}: the file must be named <edition_id>.json`);
  if (typeof e.edition !== "string" || ("publisher" in e && typeof e.publisher !== "string")) throw fail("S5", id, `${name}: edition and publisher must be strings`);
  if (!["bundle", "epub", "pdf"].includes(e.form)) throw fail("S5", id, `${name}: form must be bundle, epub or pdf`);
  try { hex96Field(e, "sealed_release", name, "S5"); hex96Field(e, "release_digest", name, "S5"); } catch (x) { throw fail("S5", id, x.message); }
  const isbn = typeof e.isbn === "string" ? e.isbn : "x";
  if (isbn !== "" && !isbn13Ok(isbn)) throw fail("S5", id, `${name}: ISBN is not 13 digits with a correct check digit`);
}

function ruleS5(F, l, sink) {
  const collection = l.manifest.collection, asserted = l.release.rights_claim.asserted_at, hist = sink.hist;
  let found = null, n = 0;
  for (const f of [...F.keys()].filter((k) => k.startsWith("seal/editions/") && k.endsWith(".json")).sort()) {
    n++;
    const e = parse(F.get(f), f, "S5");
    checkEditionShape(e, f, collection);
    const id = e.edition_id;
    const sigBytes = F.get(f.slice(0, -5) + ".sig");
    if (!sigBytes) throw fail("S5", id, "the edition record is unsigned (no .sig file)");
    let sigHex;
    try { sigHex = strictSigHex(text(sigBytes, "edition .sig", "S5")); } catch (m) { if (m instanceof Fail) throw m; throw fail("S5", id, "edition .sig: " + m); }
    let eh;
    try { eh = tagged("IBF_EDITION_v1", e); } catch (x) { throw fail("S5", id, x.message); }
    const si = findSigner(hist, "ibf-edition-v1", hexBytes(eh), hexBytes(sigHex));
    if (si < 0) throw fail("S5", id, "the edition record is edited or unsigned: its signature does not verify (ML-DSA-87, context ibf-edition-v1)");
    if (hist.revoked[si] && asserted >= hist.revoked[si]) throw fail("S5", id, `the edition was signed with a key revoked at ${hist.revoked[si]}`);
    if (e.sealed_release === l.release.release_root) {
      if (e.release_digest !== sink.digest) throw fail("S5", id, "release_digest is not this release's release_digest");
      if (!sink.editionHash) { sink.editionHash = eh; sink.editionId = id; }
      found = `edition ${id}: signed, matches the release, edition_hash ${eh.slice(0, 16)}...`;
    }
  }
  return n > 0 && !found ? null : found;
}

/** The whole check. Never throws: any surprise is a FAIL with the reason. */
export function verifySeal(files, publisherKeyJson = null, opts = {}) {
  if (!opts || typeof opts !== "object") opts = {};
  const caps = { ...CAPS }; for (const k of Object.keys(CAPS)) { const v = opts.caps?.[k]; if (Number.isFinite(v) && v > 0) caps[k] = v; } // only finite positive numbers override a cap
  const o = { pin: opts.pin || "", noMedia: Boolean(opts.noMedia), now: opts.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now.toISOString().replace(/\.\d+Z$/, "Z") : (typeof opts.now === "string" ? opts.now : "") };
  const rules = [];
  const sink = { notes: [], trusted: false };
  const partial = [];
  const rec = (rule, status, what, piece = "-") => rules.push({ rule, ok: status === "pass" || status === "skip", status, what, piece });
  const done = (result) => ({
    result, rules, trusted: sink.trusted, partial, notes: sink.notes,
    info: { release_root: sink.root ?? "", release_digest: sink.digest ?? "", signer_fingerprint: sink.fingerprint ?? "", edition_id: sink.editionId ?? "", edition_hash: sink.editionHash ?? "", collection: sink.collection ?? "", release: sink.releaseTag ?? "", count: sink.count ?? 0 },
  });
  const step = (rule, fn) => { try { const m = fn(); rec(rule, "pass", m); return true; } catch (e) { rec(rule, "fail", e instanceof Fail ? e.message : "unexpected: " + (e?.message ?? e), e instanceof Fail ? e.piece : "-"); return false; } };
  const notRun = (rs, why) => { for (const r of rs) rec(r, "not-run", "not run: " + why); };
  let F;
  try {
    F = loadFiles(files, caps);
    const names = [...F.keys()];
    for (const n of names) { const bad = safeRelPath(n); if (bad) throw new Error(bad); }
    const seen = new Map();
    for (const n of names) { const k = fold(n); if (seen.has(k)) throw new Error(`${JSON.stringify(seen.get(k))} and ${JSON.stringify(n)} are the same name after case and Unicode folding`); seen.set(k, n); }
  } catch (e) {
    rec("S0", "fail", "package cannot be read: " + e.message);
    notRun(["S1", "S2", "S3", "S4", "S5", "S6"], "S0 failed");
    return done("FAIL");
  }
  // a format we do not know is not a failure of the book: say so and stop
  for (const [path, re] of [["seal/manifest.json", /^ibf-manifest\/(\d+)$/], ["seal/release.json", /^ibf-release\/(\d+)$/], ["seal/publisher-key.json", /^ibf-publisher-key\/(\d+)$/]]) {
    const b = F.get(path);
    if (!b) continue;
    let fmt;
    try { fmt = strictParse(b, { maxBytes: caps.maxFileBytes }).format; } catch { continue; }
    const m = typeof fmt === "string" ? re.exec(fmt) : null;
    if (m && /^([2-9]|[1-9][0-9]+)$/.test(m[1])) { rec("S0", "fail", `${path} is format ${fmt}: this checker verifies v0.2 seals (format /1) only`); notRun(["S1", "S2", "S3", "S4", "S5", "S6"], "unknown version"); return done("UNKNOWN_VERSION"); }
  }
  let l = null;
  if (!step("S0", () => {
    l = loadSeal(F);
    for (const [k, b] of F) {
      if (k.startsWith("media/") || !(k.endsWith(".json") || k.endsWith(".jsonl"))) continue;
      if (hasBytes(b, utf8("ibf-gated-salts/1"))) throw fail("S0", "-", `${k} holds gated salts; a package must never carry them`);
    }
    sink.collection = l.manifest.collection; sink.releaseTag = l.manifest.release; sink.count = l.manifest.count;
    return "seal files present, fields and id grammar correct";
  })) { notRun(["S1", "S2", "S3", "S4", "S5", "S6"], "S0 failed"); return done("FAIL"); }
  step("S1", () => ruleS1(F, l, o, caps, sink));
  if (o.noMedia) partial.push("image files not in the package: image hashes taken from the piece records, not recomputed");
  step("S2", () => ruleS2(l, sink));
  const s3 = step("S3", () => ruleS3(F, l, publisherKeyJson, o, caps, sink));
  rec("S4", "skip", "anchoring is not part of v1 (no timestamp proof is checked)");
  if (!s3) rec("S5", "not-run", "not run: S3 failed, so there is no key history to check the edition signature against");
  else {
    let r5 = null, e5 = null;
    try { r5 = ruleS5(F, l, sink); } catch (e) { e5 = e; }
    if (e5) rec("S5", "fail", e5 instanceof Fail ? e5.message : "unexpected: " + e5.message, e5 instanceof Fail ? e5.piece : "-");
    else if (r5) rec("S5", "pass", r5);
    else rec("S5", "skip", "no edition record for this release");
  }
  rec("S6", "skip", "no granted-reader salts given");
  { const ex = opts.expect; // the caller says which book it asked for: a genuine older release or another book must not pass as the asked-for one
    if (ex && typeof ex === "object") {
      const bad = [["collection", sink.collection], ["release", sink.releaseTag], ["release_digest", sink.digest]].filter(([k, v]) => ex[k] !== undefined && ex[k] !== v);
      if (bad.length) rec("EXPECT", "fail", "this package is not the one asked for: " + bad.map(([k, v]) => `${k} is ${JSON.stringify(v)}, expected ${JSON.stringify(ex[k])}`).join("; "));
      else rec("EXPECT", "pass", "collection, release and digest are the ones asked for");
    } }
  if (rules.some((r) => r.status === "fail" || r.status === "not-run")) return done("FAIL");
  if (!sink.trusted) { partial.push("the signer was not confirmed by a pin or a trusted key history (NOT PROVEN)"); return done("PARTIAL"); }
  return done(partial.length ? "PARTIAL" : "PASS");
}
