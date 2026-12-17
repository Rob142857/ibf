// Container walkers for IBF v0.3 blob and image checks (rule AT4): walk the WHOLE container to its logical end.
// Promise: "well-formed container of the declared type, nothing hidden after the end, no location/author metadata".
// NOT promised: that the codec stream inside is safe (nothing is decoded). A type with no walker is a FAIL.
//   checkMedia(mediaType, bytes) -> { ok, why }      Apache-2.0, no dependencies.
import { createHash } from "node:crypto";
const A = (s) => Buffer.from(s, "latin1");
const crc32 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (b) => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const fail = (why) => ({ ok: false, why }), good = { ok: true, why: "" };

// a second format's signature at head or tail
const FOREIGN = [["PK\x03\x04", "zip"], ["PK\x05\x06", "zip"], ["<html", "html"], ["<script", "script"], ["MZ", "exe"], ["\x7fELF", "elf"]];
function foreign(b, own) {
  const head = b.subarray(0, 8).toString("latin1"), tail = b.subarray(Math.max(0, b.length - 4096)).toString("latin1").toLowerCase();
  for (const [sig, n] of FOREIGN) { if (n !== own && head.startsWith(sig)) return n; if (tail.includes("<script") || tail.includes("<html") || tail.includes("pk\x05\x06")) return "embedded " + n; }
  return "";
}

const PNG_OK = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "sBIT", "bKGD", "hIST", "pHYs", "sPLT", "tIME", "acTL", "fcTL", "fdAT"]); // no eXIf, tEXt, zTXt, iTXt, iCCP
function png(b) {
  if (!b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return fail("not a PNG signature");
  let i = 8, first = true, sawData = false;
  while (i < b.length) {
    if (i + 12 > b.length) return fail("truncated PNG chunk");
    const len = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8);
    if (len > 0x7fffffff || i + 12 + len > b.length) return fail("PNG chunk overruns the file");
    if (first && type !== "IHDR") return fail("PNG does not start with IHDR"); first = false;
    if (crc32(b.subarray(i + 4, i + 8 + len)) !== b.readUInt32BE(i + 8 + len)) return fail(`PNG ${type} CRC wrong`);
    if (!PNG_OK.has(type)) return fail(`PNG chunk ${type} not allowed (metadata or unknown)`);
    if (type === "IDAT") sawData = true;
    i += 12 + len;
    if (type === "IEND") return i === b.length ? (sawData ? good : fail("PNG has no image data")) : fail("bytes after PNG IEND");
  }
  return fail("PNG has no IEND");
}

function jpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return fail("not a JPEG");
  let i = 2, sos = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return fail("JPEG marker expected");
    while (b[i] === 0xff) i++;
    const m = b[i++];
    if (m === 0xd9) return sos ? (i === b.length ? good : fail("bytes after JPEG EOI")) : fail("JPEG ends before image data");
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) continue;
    if (i + 2 > b.length) return fail("truncated JPEG");
    const len = b.readUInt16BE(i);
    if (len < 2 || i + len > b.length) return fail("JPEG segment overruns the file");
    if (m === 0xe1 || m === 0xed || m === 0xe2 || m === 0xfe || (m >= 0xe3 && m <= 0xef && m !== 0xe0 && m !== 0xee)) return fail(`JPEG segment 0x${m.toString(16)} (Exif/XMP/IPTC/ICC/comment/other) not allowed`);
    if (m === 0xe0 && !/^JFIF\0/.test(b.toString("latin1", i + 2, i + 7))) return fail("JPEG APP0 is not JFIF");
    i += len;
    if (m === 0xda) { // entropy-coded data until the next real marker
      sos = true;
      for (;;) { if (i >= b.length) return fail("JPEG data not terminated"); if (b[i] === 0xff && b[i + 1] !== 0x00 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7)) break; i++; }
    }
  }
  return fail("JPEG has no EOI");
}

const WEBP_OK = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"]); // no EXIF, XMP , ICCP
function webp(b) {
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") return fail("not a WebP");
  if (b.readUInt32LE(4) + 8 !== b.length) return fail("WebP RIFF size does not equal the file size (bytes after the end or truncated)");
  let i = 12, n = 0;
  while (i < b.length) {
    if (i + 8 > b.length) return fail("truncated WebP chunk");
    const t = b.toString("latin1", i, i + 4), len = b.readUInt32LE(i + 4), end = i + 8 + len + (len & 1);
    if (end > b.length) return fail("WebP chunk overruns the file");
    if (!WEBP_OK.has(t)) return fail(`WebP chunk "${t}" not allowed (metadata or unknown)`);
    if (t === "VP8X" && (b[i + 8] & 0x2c)) return fail("WebP VP8X flags announce ICC/EXIF/XMP");
    i = end; n++;
  }
  return n ? good : fail("WebP has no chunks");
}

const TYPES = { "image/png": png, "image/jpeg": jpeg, "image/webp": webp };
const OWN = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" };
export function checkMedia(mediaType, bytes) {
  const walker = TYPES[mediaType];
  if (!walker) return fail(`no structural check for ${mediaType}: FAIL, not a note`);
  const f = foreign(bytes, OWN[mediaType]); if (f) return fail(`second format found: ${f}`);
  try { return walker(bytes); } catch (e) { return fail("parser error: " + e.message); }
}
export const supportedTypes = () => Object.keys(TYPES);

// Conformance classes (Vesta, 17 Dec): a checker may claim "text+images" without claiming video. Each media type sits in exactly one class.
// Letters follow Jacinta's v0.3 draft: T text and images, A audio, V video, D document (PDF/A-1b/2b only), M model (glb, optional).
export const CLASS_OF = {
  "image/png": "T", "image/jpeg": "T", "image/webp": "T", "text/csv": "T", "text/tab-separated-values": "T", "application/json": "T",
  "audio/flac": "A", "audio/ogg": "A", "audio/wav": "A", "audio/mpeg": "A",
  "video/mp4": "V", "video/webm": "V",
  "application/pdf": "D", "model/gltf-binary": "M",
};
export const classesImplemented = () => [...new Set(supportedTypes().map((t) => CLASS_OF[t]))].sort();
