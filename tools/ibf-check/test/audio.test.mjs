// Class A walkers against small REAL files made by ffmpeg (the clean-export recipe commands), and mutated copies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMedia } from "../media.mjs";
import F from "./audio-fixtures.mjs";
const raw = (k) => new Uint8Array(Buffer.from(F[k], "base64"));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const ok = (n, t, b) => test("good " + n, () => { const r = checkMedia(t, b); assert.equal(r.ok, true, r.why); });
const no = (n, t, b, re) => test("refuse " + n, () => { const r = checkMedia(t, b); assert.equal(r.ok, false, "should have failed"); if (re) assert.match(r.why, re); });
const flip = (b, i) => { const c = Uint8Array.from(b); c[i] ^= 1; return c; };
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

// recipe output (bit-exact, metadata stripped)
ok("flac (recipe)", "audio/flac", raw("s.flac")); ok("opus (recipe)", "audio/ogg", raw("s.opus"));
// ffmpeg's default WAV already is a clean RIFF here, but with a title it grows a LIST chunk
no("wav with LIST/INFO (ffmpeg default with a tag)", "audio/wav", raw("titled.wav"), /LIST/);
ok("wav", "audio/wav", (() => { const w = new Uint8Array(44 + 400); const v = dv(w); w.set([...Buffer.from("RIFF")], 0); v.setUint32(4, 36 + 400, true); w.set([...Buffer.from("WAVEfmt ")], 8); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w.set([...Buffer.from("data")], 36); v.setUint32(40, 400, true); return w; })());
const goodWav = () => { const w = new Uint8Array(44 + 400); const v = dv(w); w.set([...Buffer.from("RIFF")], 0); v.setUint32(4, 36 + 400, true); w.set([...Buffer.from("WAVEfmt ")], 8); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w.set([...Buffer.from("data")], 36); v.setUint32(40, 400, true); return w; };
no("wav with bytes after the end", "audio/wav", cat(goodWav(), new Uint8Array([1])), /RIFF size/);
no("wav compressed codec (tag 2)", "audio/wav", (() => { const w = goodWav(); dv(w).setUint16(20, 2, true); return w; })(), /PCM or IEEE/);
no("wav data size 0xFFFFFFFF", "audio/wav", (() => { const w = goodWav(); dv(w).setUint32(40, 0xffffffff, true); return w; })());
no("wav RF64", "audio/wav", (() => { const w = goodWav(); w.set([...Buffer.from("RF64")], 0); return w; })(), /RIFF/);
no("wav wrong byte rate", "audio/wav", (() => { const w = goodWav(); dv(w).setUint32(28, 1, true); return w; })(), /byte rate/);

// FLAC
no("flac with one flipped audio byte (CRC-16)", "audio/flac", flip(raw("s.flac"), raw("s.flac").length - 10));
no("flac with a non-zero byte appended", "audio/flac", cat(raw("s.flac"), new Uint8Array([1])), /end of the file|not valid/);
no("flac with ID3 in front", "audio/flac", cat(Buffer.from("ID3\x04\0\0\0\0\0\0"), raw("s.flac")), /not FLAC/);
no("flac vendor Lavf (default ffmpeg, no bitexact)", "audio/flac", raw("nb.flac"), /vendor/);
no("flac PICTURE block", "audio/flac", (() => { const f = raw("s.flac"); const o = Uint8Array.from(f); /* turn the first non-STREAMINFO block type into 6 (PICTURE) */ o[42] = (o[42] & 0x80) | 6; return o; })(), /not on the allow-list|comment|PADDING/);
// Ogg
no("opus default ffmpeg (no bitexact, has extra data)", "audio/ogg", raw("nb.opus"), /OpusTags|vendor|comment/);
no("opus with a flipped byte (page CRC)", "audio/ogg", flip(raw("s.opus"), 60), /CRC/);
no("opus with trailing bytes", "audio/ogg", cat(raw("s.opus"), new Uint8Array([0x4f, 0x67, 0x67, 0x53])), /after the last|OggS|truncated/);
no("opus chained stream (two copies)", "audio/ogg", cat(raw("s.opus"), raw("s.opus")), /after the last/);
test("vorbis is refused: Opus only in v0.3 (D22)", () => { if (!F["s.ogg"]) return; const r = checkMedia("audio/ogg", raw("s.ogg")); assert.equal(r.ok, false); assert.match(r.why, /Opus only/); });
test("flac: a second VORBIS_COMMENT block is refused (D23)", () => {
  const f = raw("s.flac"), blk = (last) => Uint8Array.from([(last ? 0x80 : 0) | 4, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0]);
  const withN = (n) => cat(f.subarray(0, 4), Uint8Array.from([f[4] & 0x7f]), f.subarray(5, 42), ...Array.from({ length: n }, () => blk(false)), f.subarray(42));
  const r = checkMedia("audio/flac", withN(2)); assert.equal(r.ok, false); assert.match(r.why, /more than one FLAC VORBIS_COMMENT|comment block/);
});
