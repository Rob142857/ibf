import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMedia, supportedTypes } from "../media.mjs";
import { deflateSync } from "node:zlib";
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
const chunk = (t, d = Buffer.alloc(0)) => { const h = Buffer.alloc(8); h.writeUInt32BE(d.length); h.write(t, 4, "latin1"); const body = Buffer.concat([h.subarray(4), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([h.subarray(0, 4), body, c]); };
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
const png = (extra = []) => Buffer.concat([SIG, chunk("IHDR", ihdr), ...extra, chunk("IDAT", deflateSync(Buffer.from([0, 0]))), chunk("IEND")]);
const seg = (m, d) => Buffer.concat([Buffer.from([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255]), d]);
const jpg = (extra = []) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")), seg(0xdb, Buffer.alloc(65, 1)), seg(0xc0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])), ...extra, seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
const webp = (chunks) => { const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]); const h = Buffer.alloc(8); h.write("RIFF"); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, body]); };
const wc = (t, d) => { const h = Buffer.alloc(8); h.write(t); h.writeUInt32LE(d.length, 4); return Buffer.concat([h, d, d.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
// LM6 (D24): per-side and decoded-byte caps, and D27: no class claims for types that are not in v0.3
test("png 16-bit RGBA 8000x5000 is over the decoded-bytes cap", () => { const h = Buffer.from([0, 0, 0x1f, 0x40, 0, 0, 0x13, 0x88, 16, 6, 0, 0, 0]); assert.match(checkMedia("image/png", Buffer.concat([SIG, chunk("IHDR", h), chunk("IEND")])).why, /decoded size/); });
test("jpeg 20000 px wide is over the per-side cap", () => { const b = jpg(); const i = b.indexOf(Buffer.from([0xff, 0xc0])); b.writeUInt16BE(20000, i + 5); assert.match(checkMedia("image/jpeg", b).why, /16384 per side/); });
test("CLASS_OF holds no mpeg, pdf or gltf", async () => { const { CLASS_OF } = await import("../media.mjs"); for (const t of ["audio/mpeg", "application/pdf", "model/gltf-binary"]) assert.equal(CLASS_OF[t], undefined, t); });
// extra refusals from the Fable review of 17 Dec
test("refuse png tIME", () => assert.equal(checkMedia("image/png", png([chunk("tIME", Buffer.alloc(7))])).ok, false));
test("refuse png APNG", () => assert.equal(checkMedia("image/png", png([chunk("acTL", Buffer.alloc(8))])).ok, false));
test("refuse png with extra bytes inside the zlib stream", () => { const b = Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from([0, 0, 9, 9]))), chunk("IEND")]); const r = checkMedia("image/png", b); assert.equal(r.ok, false); assert.match(r.why, /exactly|inflate/); });
test("refuse png over the pixel cap", () => { const big = Buffer.from(ihdr); big.writeUInt32BE(20000, 0); assert.equal(checkMedia("image/png", Buffer.concat([SIG, chunk("IHDR", big), chunk("IDAT", deflateSync(Buffer.alloc(2))), chunk("IEND")])).ok, false); });
test("refuse jpeg with 0xFF fill", () => assert.equal(checkMedia("image/jpeg", Buffer.concat([jpg().subarray(0, 2), Buffer.from([0xff]), jpg().subarray(2)])).ok, false));
const good = (n, t, b) => test("good " + n, () => assert.equal(checkMedia(t, b).ok, true, checkMedia(t, b).why));
const bad = (n, t, b, re) => test("refuse " + n, () => { const r = checkMedia(t, b); assert.equal(r.ok, false); if (re) assert.match(r.why, re); });
good("png", "image/png", png());
bad("png with bytes after IEND", "image/png", Buffer.concat([png(), Buffer.from("x")]), /after/);
bad("png with eXIf", "image/png", png([chunk("eXIf", Buffer.from("GPS"))]), /allow-list/);
bad("png with tEXt", "image/png", png([chunk("tEXt", Buffer.from("a\0b"))]), /allow-list/);
bad("png bad crc", "image/png", (() => { const b = png(); b[b.length - 20] ^= 1; return b; })(), /CRC/);
bad("png with zip at the tail", "image/png", Buffer.concat([png().subarray(0, -12), chunk("IEND"), Buffer.from("PK\x05\x06")]));
bad("html declared as png", "image/png", Buffer.from("<html><script>alert(1)</script>"));
good("jpeg", "image/jpeg", jpg());
bad("jpeg with Exif", "image/jpeg", jpg([seg(0xe1, Buffer.from("Exif\0\0GPS"))]), /allow-list/);
bad("jpeg with comment", "image/jpeg", jpg([seg(0xfe, Buffer.from("hi"))]), /allow-list/);
bad("jpeg with bytes after EOI", "image/jpeg", Buffer.concat([jpg(), Buffer.from("PK\x03\x04")]));
good("webp", "image/webp", webp([wc("VP8L", Buffer.from([0x2f, 0, 0, 0, 0]))]));
bad("webp with EXIF", "image/webp", webp([wc("VP8L", Buffer.from([0x2f, 0, 0, 0, 0])), wc("EXIF", Buffer.from("GPS!"))]), /allow-list/);
bad("webp riff size short", "image/webp", Buffer.concat([webp([wc("VP8L", Buffer.from([0x2f, 0, 0, 0, 0]))]), Buffer.from("junk")]), /RIFF size/);
bad("type with no walker", "application/pdf", Buffer.from("%PDF-1.4"), /no structural check/);
test("supported types", () => assert.ok(supportedTypes().includes("image/png")));
import { CLASS_OF, classesImplemented } from "../media.mjs";
test("every implemented type has a class", () => { for (const t of supportedTypes()) assert.ok(CLASS_OF[t], t); assert.deepEqual(classesImplemented(), ["A", "T", "V"]); });

// class T text types
const T = (s) => Buffer.from(s, "utf8");
test("csv good", () => assert.equal(checkMedia("text/csv", T('a,b\n1,"x, y"\n-5,ok\n')).ok, true));
test("tsv good", () => assert.equal(checkMedia("text/tab-separated-values", T("a\tb\n1\t2\n")).ok, true));
test("json good", () => assert.equal(checkMedia("application/json", T('{"a":[1,2]}')).ok, true));
for (const [n, t, s] of [["csv formula", "text/csv", "a,b\n=1+1,x\n"], ["csv CR", "text/csv", "a,b\r\n1,2\r\n"], ["csv ragged", "text/csv", "a,b\n1\n"], ["csv multi-line cell", "text/csv", 'a,b\n"x\ny",2\n'], ["csv BOM", "text/csv", "﻿a,b\n"], ["csv not NFC", "text/csv", "é,b\n"], ["tsv formula", "text/tab-separated-values", "a\t@b\n"], ["tsv ragged", "text/tab-separated-values", "a\tb\n1\n"], ["json duplicate key", "application/json", '{"a":1,"a":2}'], ["json float", "application/json", '{"a":1.5}']])
  test("refuse " + n, () => assert.equal(checkMedia(t, T(s)).ok, false));
test("csv negative number ok", () => assert.equal(checkMedia("text/csv", T("a\n-5\n")).ok, true));
