// Class V walker: WebM (EBML / Matroska subset), narrow profile. Every element must be on the allow-list for its parent; unknown sizes, Attachments,
// Chapters, ContentEncodings, free-form Tags and everything not named FAIL. Honest limit: structure checked; the VP8/VP9/Opus frames are not decoded.
const fail = (why) => ({ ok: false, why }), good = { ok: true, why: "" };
const latin1 = (b, s, e) => { let o = ""; for (let i = s; i < e; i++) o += String.fromCharCode(b[i]); return o; };
const MAX_DEPTH = 8, MAX_ELEMENTS = 1000000, MAX_SECONDS = 14400;
// fixed, version-free strings ffmpeg writes even with -fflags +bitexact
export const ALLOWED_APPS = ["", "Lavf"];
export const ALLOWED_ENCODERS = ["Lavc libvpx-vp9", "Lavc libvpx", "Lavc libopus"];
class Bad extends Error {}
const no = (m) => { throw new Bad(m); };
const uint = (v) => { if (v.length < 1 || v.length > 8) no("integer element has a bad length"); let n = 0; for (const x of v) n = n * 256 + x; if (n > Number.MAX_SAFE_INTEGER) no("integer too large"); return n; };
const str = (v) => latin1(v, 0, v.length);
const eqUint = (...ok) => (v) => { if (!ok.includes(uint(v))) no("value not allowed"); };
const zeros = (v) => { for (const x of v) if (x) no("Void element is not all zeros"); };
const M = (children) => ({ master: true, children });
const U = (check) => ({ check: check ?? ((v) => { uint(v); }) });
const F = () => ({ check: (v) => { if (v.length !== 4 && v.length !== 8 && v.length !== 0) no("float length"); } });
const VOID = { check: zeros };

const COLOUR = M(Object.fromEntries([0x55b1, 0x55b2, 0x55b3, 0x55b4, 0x55b5, 0x55b6, 0x55b7, 0x55b8, 0x55b9, 0x55ba, 0x55bb, 0x55bc, 0x55bd].map((id) => [id, U()])));
const SCHEMA = {
  0x1a45dfa3: M({ 0x4286: U(eqUint(1)), 0x42f7: U(eqUint(1)), 0x42f2: U(eqUint(4)), 0x42f3: U(eqUint(8)), 0x4282: { check: (v) => { if (str(v) !== "webm") no('DocType is not "webm"'); } }, 0x4287: U((v) => { if (uint(v) > 4) no("DocTypeVersion"); }), 0x4285: U((v) => { if (uint(v) > 4) no("DocTypeReadVersion"); }) }),
  0x18538067: M({
    0xec: VOID,
    0x114d9b74: M({ 0x4dbb: M({ 0x53ab: { check: () => {} }, 0x53ac: U() }), 0xec: VOID }),
    0x1549a966: M({ 0x2ad7b1: U(), 0x4489: F(), 0x4d80: { check: (v) => { if (!ALLOWED_APPS.includes(str(v))) no(`MuxingApp "${str(v).slice(0, 40)}" is not on the allow-list`); } }, 0x5741: { check: (v) => { if (!ALLOWED_APPS.includes(str(v))) no(`WritingApp "${str(v).slice(0, 40)}" is not on the allow-list`); } }, 0xec: VOID }),
    0x1654ae6b: M({ 0xae: M({
      0xd7: U(), 0x73c5: U(), 0x83: U(eqUint(1, 2)), 0x86: { check: (v) => { if (!["V_VP8", "V_VP9", "A_OPUS"].includes(str(v))) no(`codec "${str(v).slice(0, 20)}" not allowed (VP8, VP9, Opus)`); } },
      0x23e383: U(), 0x9c: U(eqUint(0)), 0xb9: U(eqUint(1)), 0x88: U(eqUint(1)), 0x55ee: U(eqUint(0)), 0x22b59c: { check: (v) => { if (str(v) !== "und") no("track language is not und"); } },
      0xe0: M({ 0xb0: U(), 0xba: U(), 0x9a: U(eqUint(0, 2)), 0x55b0: COLOUR }), 0xe1: M({ 0x9f: U(), 0xb5: F(), 0x6264: U() }),
      0x63a2: { check: (v) => { if (v.length > 16384) no("CodecPrivate over 16 KiB"); } }, 0x56aa: U(), 0x56bb: U(), 0xec: VOID }), 0xec: VOID }),
    0x1254c367: M({ 0x7373: M({ 0x63c0: M({ 0x63c5: U() }), 0x67c8: M({ 0x45a3: { check: () => {} }, 0x4487: { check: () => {} } }) }) }),
    0x1c53bb6b: M({ 0xbb: M({ 0xb3: U(), 0xb7: M({ 0xf7: U(), 0xf1: U(), 0xf0: U(), 0xb2: U() }) }) }),
    0x1f43b675: M({ 0xe7: U(), 0xa3: { check: () => {} }, 0xa0: M({ 0xa1: { check: () => {} }, 0x9b: U(), 0xfb: { check: () => {} }, 0x75a2: { check: (v) => { if (v.length < 1 || v.length > 8) no("DiscardPadding length"); } } }), 0xec: VOID }),
  }),
};
const TAG_VALUE = { DURATION: (s) => /^\d\d:\d\d:\d\d\.\d{9}\0*$/.test(s), ENCODER: (s) => ALLOWED_ENCODERS.includes(s.replace(/\0+$/, "")) };

export function webm(b) {
  let count = 0; const tracks = new Map(); let scale = 1000000, durationTicks = 0, segStart = 0;
  const idLen = (x) => (x & 0x80 ? 1 : x & 0x40 ? 2 : x & 0x20 ? 3 : x & 0x10 ? 4 : 0);
  function head(p, end) {
    if (p >= end) no("truncated element");
    const il = idLen(b[p]); if (!il) no("element id longer than 4 bytes"); if (p + il >= end) no("truncated element");
    let id = 0; for (let k = 0; k < il; k++) id = id * 256 + b[p + k];
    let sl = 1, m = 0x80; while (sl <= 8 && !(b[p + il] & m)) { m >>= 1; sl++; } if (sl > 8) no("element size longer than 8 bytes");
    if (p + il + sl > end) no("truncated element");
    let sz = b[p + il] & (m - 1), allOnes = (b[p + il] & (m - 1)) === m - 1;
    for (let k = 1; k < sl; k++) { sz = sz * 256 + b[p + il + k]; if (b[p + il + k] !== 255) allOnes = false; }
    if (allOnes) no("element with unknown size is not allowed in a stored file");
    if (sz > Number.MAX_SAFE_INTEGER) no("element too large");
    const c = p + il + sl; if (c + sz > end) no("element overruns its parent");
    return { id, c, e: c + sz };
  }
  function walk(s, e, schema, depth, ctx) {
    if (depth > MAX_DEPTH) no("elements nested deeper than 8");
    const seen = new Set();
    while (s < e) {
      if (++count > MAX_ELEMENTS) no("more than 1,000,000 elements");
      const h = head(s, e); const spec = schema[h.id];
      if (!spec) no(`element 0x${h.id.toString(16)} in ${ctx} is not on the allow-list (Attachments, Chapters, ContentEncodings, Cues extras, linked segments, SegmentUID, DateUTC, Title, track names and others are refused)`);
      if (h.id !== 0xec && h.id !== 0xe7 && h.id !== 0xa3 && h.id !== 0xa0 && h.id !== 0xbb && h.id !== 0xae && h.id !== 0x1f43b675 && h.id !== 0x4dbb && h.id !== 0x7373 && h.id !== 0x67c8) { if (seen.has(h.id)) no(`two 0x${h.id.toString(16)} elements in ${ctx}`); seen.add(h.id); }
      const data = b.subarray(h.c, h.e);
      if (spec.master) {
        // Tags: only DURATION and ENCODER SimpleTags with fixed value shapes
        if (h.id === 0x67c8) { const inner = {}; walk(h.c, h.e, spec.children, depth + 1, "SimpleTag"); checkSimpleTag(h.c, h.e); }
        else walk(h.c, h.e, spec.children, depth + 1, "0x" + h.id.toString(16));
        if (h.id === 0xae) trackEntry(h.c, h.e);
        if (h.id === 0x1549a966) info(h.c, h.e);
      } else spec.check(data);
      s = h.e;
    }
  }
  function kids(s, e) { const out = []; while (s < e) { const h = head(s, e); out.push(h); s = h.e; } return out; }
  function checkSimpleTag(s, e) { let name = "", val = ""; for (const k of kids(s, e)) { if (k.id === 0x45a3) name = latin1(b, k.c, k.e); if (k.id === 0x4487) val = latin1(b, k.c, k.e); } if (!TAG_VALUE[name]) no(`tag "${name.slice(0, 30)}" is not on the allow-list (only DURATION and ENCODER)`); if (!TAG_VALUE[name](val)) no(`tag ${name} has a value that is not allowed`); }
  function trackEntry(s, e) { let num = 0, type = 0; for (const k of kids(s, e)) { if (k.id === 0xd7) num = Number(latin1(b, k.c, k.e).split("").reduce((a, c) => a * 256 + c.charCodeAt(0), 0)); if (k.id === 0x83) type = b[k.e - 1]; } if (!num || !type) no("track lacks a number or type"); if ([...tracks.values()].includes(type)) no("two tracks of one kind"); tracks.set(num, type); if (tracks.size > 2) no("more than two tracks"); }
  function info(s, e) { for (const k of kids(s, e)) { if (k.id === 0x2ad7b1) { scale = 0; for (let i = k.c; i < k.e; i++) scale = scale * 256 + b[i]; } if (k.id === 0x4489) { const v = new DataView(b.buffer, b.byteOffset + k.c, k.e - k.c); durationTicks = k.e - k.c === 4 ? v.getFloat32(0) : v.getFloat64(0); } } }

  // file = EBML header, then exactly one Segment that runs to the end of the file
  const h0 = head(0, b.length); if (h0.id !== 0x1a45dfa3) no("file does not start with an EBML header");
  walk(0, h0.e, { 0x1a45dfa3: SCHEMA[0x1a45dfa3] }, 0, "file");
  const hs = head(h0.e, b.length); if (hs.id !== 0x18538067) no("the EBML header is not followed by a Segment");
  if (hs.e !== b.length) no("bytes after the Segment");
  segStart = hs.c;
  walk(hs.c, hs.e, SCHEMA[0x18538067].children, 1, "Segment");
  // SeekHead entries must point at the element they name
  for (const sh of kids(hs.c, hs.e).filter((x) => x.id === 0x114d9b74)) for (const sk of kids(sh.c, sh.e)) if (sk.id === 0x4dbb) {
    let id = 0, pos = 0; for (const k of kids(sk.c, sk.e)) { if (k.id === 0x53ab) { for (let i = k.c; i < k.e; i++) id = id * 256 + b[i]; } if (k.id === 0x53ac) { for (let i = k.c; i < k.e; i++) pos = pos * 256 + b[i]; } }
    const t = head(segStart + pos, hs.e); if (t.id !== id) no("SeekHead points at the wrong element");
  }
  if (!tracks.size) no("no tracks");
  if ((durationTicks * scale) / 1e9 > MAX_SECONDS) no("longer than 4 hours");
  // clusters: no lacing; blocks name a known track
  for (const cl of kids(hs.c, hs.e).filter((x) => x.id === 0x1f43b675)) for (const el of kids(cl.c, cl.e)) {
    const blocks = el.id === 0xa3 ? [el] : el.id === 0xa0 ? kids(el.c, el.e).filter((x) => x.id === 0xa1) : [];
    for (const bl of blocks) { if (bl.e - bl.c < 4) no("block too short"); const tn = b[bl.c]; if (!(tn & 0x80) || !tracks.has(tn & 0x7f)) no("block names an unknown track"); if (b[bl.c + 3] & 0x06) no("laced blocks are not allowed"); }
  }
  return good;
}
export function checkWebm(b) { try { return webm(b); } catch (e) { return e instanceof Bad ? fail(e.message) : fail("parser error: " + e.message); } }
