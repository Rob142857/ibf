// Container walkers for IBF v0.3 blob and image checks (rule AT4): walk the WHOLE container to its logical end.
// Promise: "well-formed container of the declared type, nothing hidden after the end, no location/author metadata".
// NOT promised: that the codec stream inside is safe (nothing is decoded). A type with no walker is a FAIL.
//   checkMedia(mediaType, bytes) -> { ok, why }      Apache-2.0, no dependencies.
import { unzlibSync } from "fflate";
import { bytesEq, cat } from "./lib/bytes.mjs";
// view helpers: plain Uint8Array in, same behaviour in Node, Workers and browsers (no Buffer)
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u32be = (b, i) => dv(b).getUint32(i, false), u32le = (b, i) => dv(b).getUint32(i, true);
const u16be = (b, i) => dv(b).getUint16(i, false), u16le = (b, i) => dv(b).getUint16(i, true);
const latin1 = (b, s = 0, e = b.length) => { let o = ""; for (let i = s; i < Math.min(e, b.length); i++) o += String.fromCharCode(b[i]); return o; };
const crc32 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (b) => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const fail = (why) => ({ ok: false, why }), good = { ok: true, why: "" };

// a second format's signature at head or tail
const FOREIGN = [["PK\x03\x04", "zip"], ["PK\x05\x06", "zip"], ["<html", "html"], ["<script", "script"], ["MZ", "exe"], ["\x7fELF", "elf"]];
function foreign(b, own) {
  const head = latin1(b, 0, 8), tail = latin1(b, Math.max(0, b.length - 4096)).toLowerCase();
  for (const [sig, n] of FOREIGN) { if (n !== own && head.startsWith(sig)) return n; if (tail.includes("<script") || tail.includes("<html") || tail.includes("pk\x05\x06")) return "embedded " + n; }
  return "";
}

// ---- Allow-lists, not deny-lists (Fable review C1, 17 Dec). Anything not named FAILS. ----
const MAX_SIDE = 16384, MAX_PIXELS = 50e6, MAX_DECODED = 268435456;   // LM6: per side, pixels, decoded bytes (read from headers)
const PNG_OK = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "gAMA", "sRGB", "cHRM", "pHYs", "sBIT"]); // no tIME, eXIf, text, iCCP, APNG, CgBI/iDOT
const PNG_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const PNG_CH = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
function png(b) {
  if (!bytesEq(b.subarray(0, 8), Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return fail("not a PNG signature");
  let i = 8, first = true, sawPlte = false, idatState = 0 /* 0 none, 1 in run, 2 closed */, w = 0, h = 0, depth = 0, ct = 0, nIdat = 0;
  const idat = [];
  while (i < b.length) {
    if (i + 12 > b.length) return fail("truncated PNG chunk");
    const len = u32be(b, i), type = latin1(b, i + 4, i + 8);
    if (len > 0x7fffffff || i + 12 + len > b.length) return fail("PNG chunk overruns the file");
    if (first && type !== "IHDR") return fail("PNG does not start with IHDR");
    if (crc32(b.subarray(i + 4, i + 8 + len)) !== u32be(b, i + 8 + len)) return fail(`PNG ${type} CRC wrong`);
    if (!PNG_OK.has(type)) return fail(`PNG chunk ${type} not on the allow-list`);
    const d = b.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") {
      if (!first || len !== 13) return fail("PNG IHDR wrong");
      w = u32be(d, 0); h = u32be(d, 4); depth = d[8]; ct = d[9];
      if (!w || !h || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) return fail("PNG size is zero or over the cap (16384 per side, 50 megapixels)");
      if (!PNG_DEPTHS[ct]?.includes(depth)) return fail("PNG colour type / bit depth not valid");
      if (h * Math.ceil((w * PNG_CH[ct] * depth) / 8) > MAX_DECODED) return fail("PNG decoded size is over 268,435,456 bytes (LM6)");
      if (d[10] !== 0 || d[11] !== 0) return fail("PNG compression/filter method not 0");
      if (d[12] !== 0) return fail("PNG interlace not allowed (Adam7 differs between viewers)");
    } else if (first) return fail("PNG does not start with IHDR");
    first = false;
    if (type === "PLTE") { if (idatState || sawPlte) return fail("PNG PLTE out of order"); sawPlte = true; if (len % 3 || !len || len > 768) return fail("PNG PLTE length"); }
    if (type === "tRNS" && idatState) return fail("PNG tRNS after IDAT");
    if (type === "IDAT") { if (idatState === 2) return fail("PNG IDAT chunks not consecutive"); idatState = 1; idat.push(d); nIdat++; }
    else if (idatState === 1 && type !== "IEND") idatState = 2;
    if (type === "IEND") {
      if (len !== 0) return fail("PNG IEND not empty");
      if (i + 12 !== b.length) return fail("bytes after PNG IEND");
      if (!nIdat) return fail("PNG has no image data");
      if (ct === 3 && !sawPlte) return fail("PNG palette image without PLTE");
      const expected = h * (1 + Math.ceil((w * PNG_CH[ct] * depth) / 8));
      let raw; try { const outb = new Uint8Array(expected + 1); const got = unzlibSync(cat(...idat), { out: outb }); raw = got; } catch { return fail("PNG image data does not inflate to the declared size"); }
      return raw.length === expected ? good : fail("PNG image data is not exactly width x height (bytes hidden in the stream)");
    }
    i += 12 + len;
  }
  return fail("PNG has no IEND");
}

// JPEG allow-list: SOI, APP0 JFIF (no thumbnail), DQT, DHT, SOF0/SOF2, DRI, SOS (+RSTn inside data), EOI. No fill bytes, COM, APPn, DNL.
function jpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return fail("not a JPEG");
  let i = 2, scans = 0, sof = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return fail("JPEG marker expected (bytes between segments)");
    const m = b[i + 1]; i += 2;
    if (m === 0xff || m === 0x00) return fail("JPEG fill bytes");
    if (m === 0xd9) return scans ? (i === b.length ? good : fail("bytes after JPEG EOI")) : fail("JPEG ends before image data");
    if (i + 2 > b.length) return fail("truncated JPEG");
    const len = u16be(b, i);
    if (len < 2 || i + len > b.length) return fail("JPEG segment overruns the file");
    if (m === 0xe0) { if (i === 4 && latin1(b, i + 2, i + 7) === "JFIF\0" && len === 16 && b[i + 14] === 0 && b[i + 15] === 0) { i += len; continue; } return fail("JPEG APP0 is not a plain JFIF without thumbnail"); }
    else if (m === 0xdb || m === 0xc4 || m === 0xdd) { /* allowed */ }
    else if (m === 0xc0 || m === 0xc2) {
      if (sof) return fail("JPEG has two frames");
      sof = true; const hh = u16be(b, i + 3), ww = u16be(b, i + 5), nc = b[i + 7];
      if (!hh || !ww || ww > MAX_SIDE || hh > MAX_SIDE || ww * hh > MAX_PIXELS || b[i + 2] !== 8 || nc < 1 || nc > 4) return fail("JPEG frame header not allowed (16384 per side, 50 megapixels, 8-bit, 1 to 4 components)");
      if (ww * hh * nc > MAX_DECODED) return fail("JPEG decoded size is over 268,435,456 bytes (LM6)");
    } else if (m === 0xda) {
      if (!sof) return fail("JPEG scan before frame");
      if (++scans > 16) return fail("JPEG has more than 16 scans");
      i += len;
      for (;;) { if (i >= b.length) return fail("JPEG data not terminated"); if (b[i] === 0xff) { const n = b[i + 1]; if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { i += 2; continue; } break; } i++; }
      continue;
    } else return fail(`JPEG marker 0xff${m.toString(16)} not on the allow-list (Exif, XMP, ICC, comment, thumbnail, other)`);
    i += len;
  }
  return fail("JPEG has no EOI");
}

const WEBP_OK = new Set(["VP8 ", "VP8L", "VP8X", "ALPH"]); // no EXIF/XMP /ICCP, no animation
function webp(b) {
  if (b.length < 20 || latin1(b, 0, 4) !== "RIFF" || latin1(b, 8, 12) !== "WEBP") return fail("not a WebP");
  if (u32le(b, 4) + 8 !== b.length) return fail("WebP RIFF size does not equal the file size (bytes after the end or truncated)");
  let i = 12, n = 0, vp8x = null, alph = false, dim = null;
  while (i < b.length) {
    if (i + 8 > b.length) return fail("truncated WebP chunk");
    const t = latin1(b, i, i + 4), len = u32le(b, i + 4), end = i + 8 + len + (len & 1);
    if (end > b.length) return fail("WebP chunk overruns the file");
    if (!WEBP_OK.has(t)) return fail(`WebP chunk "${t}" not on the allow-list`);
    if (len & 1 && b[end - 1] !== 0) return fail("WebP pad byte not zero");
    const d = b.subarray(i + 8, i + 8 + len);
    if (t === "VP8X") { if (n !== 0 || len !== 10) return fail("WebP VP8X misplaced"); vp8x = { flags: d[0], w: 1 + (d[4] | (d[5] << 8) | (d[6] << 16)), h: 1 + (d[7] | (d[8] << 8) | (d[9] << 16)) }; if (d[0] & ~0x10 || d[1] || d[2] || d[3]) return fail("WebP VP8X flags announce more than alpha"); }
    if (t === "ALPH") alph = true;
    if (t === "VP8L") { if (len < 5 || d[0] !== 0x2f) return fail("WebP VP8L signature"); const v = u32le(d, 1); dim = { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
    if (t === "VP8 ") { if (len < 10 || d[3] !== 0x9d || d[4] !== 0x01 || d[5] !== 0x2a) return fail("WebP VP8 start code"); dim = { w: u16le(d, 6) & 0x3fff, h: u16le(d, 8) & 0x3fff }; }
    i = end; n++;
  }
  if (!dim) return fail("WebP has no image chunk");
  if (dim.w * dim.h > MAX_PIXELS || dim.w > MAX_SIDE || dim.h > MAX_SIDE) return fail("WebP over the pixel cap");
  if (dim.w * dim.h * 4 > MAX_DECODED) return fail("WebP decoded size is over 268,435,456 bytes (LM6)");
  if (vp8x && (vp8x.w !== dim.w || vp8x.h !== dim.h)) return fail("WebP canvas size differs from the bitstream size");
  if (vp8x ? Boolean(vp8x.flags & 0x10) !== alph : alph) return fail("WebP alpha flag disagrees with the chunks present");
  return good;
}

// ---- text types (class T): csv, tsv, json (AT4d + Fable M1/M2) ----
import { strictParse } from "./strictjson.mjs";
const MAX_COLS = 1024, MAX_ROWS = 1e6;
function table(sep) {
  return (b) => {
    let t; try { t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b); } catch { return fail("not valid UTF-8"); }
    if (t.charCodeAt(0) === 0xfeff) return fail("byte order mark");
    if (t !== t.normalize("NFC")) return fail("text is not NFC");
    if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u.test(t)) return fail("control or banned character (B2); CR is refused");
    if (sep === "," && t.includes("\t")) return fail("TAB is only the TSV separator");
    const rows = t.endsWith("\n") ? t.slice(0, -1).split("\n") : t.split("\n");
    if (rows.length > MAX_ROWS) return fail("too many rows");
    let cols = -1;
    for (let r = 0; r < rows.length; r++) {
      const cells = [];
      if (sep === "\t") { if (rows[r].includes('"')) return fail("quote in TSV"); cells.push(...rows[r].split("\t")); }
      else { // RFC 4180 on one line (embedded newlines are not allowed: they would hide rows)
        const line = rows[r]; let i = 0;
        for (;;) {
          if (line[i] === '"') { let v = ""; i++; for (;;) { if (i >= line.length) return fail(`row ${r + 1}: unterminated quote (multi-line cells are not allowed)`); if (line[i] === '"') { if (line[i + 1] === '"') { v += '"'; i += 2; continue; } i++; break; } v += line[i++]; } cells.push(v); }
          else { let j = line.indexOf(",", i); if (j < 0) j = line.length; const v = line.slice(i, j); if (v.includes('"')) return fail(`row ${r + 1}: stray quote`); cells.push(v); i = j; }
          if (i >= line.length) break; if (line[i] !== ",") return fail(`row ${r + 1}: bad cell end`); i++; if (i === line.length) { cells.push(""); break; }
        }
      }
      if (cols < 0) cols = cells.length; else if (cells.length !== cols) return fail(`row ${r + 1}: ${cells.length} columns, expected ${cols}`);
      if (cols > MAX_COLS) return fail("too many columns");
      for (const c of cells) { if (/^\s*[=+\-@]/.test(c) && !/^\s*[+-]?(0|[1-9][0-9]*)(\.[0-9]+)?\s*$/.test(c)) return fail(`row ${r + 1}: cell starts with a formula character (= + - @)`); if (/^\s*</.test(c)) return fail(`row ${r + 1}: cell begins with < (AT4)`); }
    }
    return rows.length ? good : fail("empty table");
  };
}
const jsonWalker = (b) => { try { strictParse(b, { maxBytes: 20971520 }); return good; } catch (e) { return fail("JSON: " + e.message); } };
import { wav, flac, ogg } from "./media-audio.mjs";
import { checkMp4 } from "./media-mp4.mjs";
import { checkWebm } from "./media-webm.mjs";
const TYPES = { "video/webm": checkWebm, "video/mp4": checkMp4, "audio/wav": wav, "audio/flac": flac, "audio/ogg": ogg, "text/csv": table(","), "text/tab-separated-values": table("\t"), "application/json": jsonWalker, "image/png": png, "image/jpeg": jpeg, "image/webp": webp };
const OWN = { "video/webm": "webm", "video/mp4": "mp4", "audio/wav": "wav", "audio/flac": "flac", "audio/ogg": "ogg", "text/csv": "csv", "text/tab-separated-values": "tsv", "application/json": "json", "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" };
export function checkMedia(mediaType, bytes) {
  const walker = TYPES[mediaType];
  if (!walker) return fail(`no structural check for ${mediaType}: FAIL, not a note`);
  const f = foreign(bytes, OWN[mediaType]); if (f) return fail(`second format found: ${f}`);
  try { return walker(bytes); } catch (e) { return fail("parser error: " + e.message); }
}
export const supportedTypes = () => Object.keys(TYPES);

// Conformance classes: a checker may claim "text+images" without claiming video. Each media type sits in exactly one class.
// Letters follow the v0.3 draft: T text and images, A audio, V video, D document (PDF/A-1b/2b only), M model (glb, optional).
export const CLASS_OF = {
  "image/png": "T", "image/jpeg": "T", "image/webp": "T", "text/csv": "T", "text/tab-separated-values": "T", "application/json": "T",
  "audio/flac": "A", "audio/ogg": "A", "audio/wav": "A",
  "video/mp4": "V", "video/webm": "V",
};   // not in v0.3 (D27): audio/mpeg, application/pdf (class D is reserved: no checker may claim it), model/gltf-binary (class M is dropped)
export const classesImplemented = () => [...new Set(supportedTypes().map((t) => CLASS_OF[t]))].sort();
