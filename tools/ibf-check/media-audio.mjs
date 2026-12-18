// Class A walkers: WAV (PCM/float), FLAC, Ogg (Opus only in v0.3; Vorbis is refused, one stream). Allow-lists; every byte accounted for; no decode.
// The honest limit: audio samples can carry hidden data (low bits, unused bits, codec padding). A pass says "structure checked", not "safe".
const fail = (why) => ({ ok: false, why }), good = { ok: true, why: "" };
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u32le = (b, i) => dv(b).getUint32(i, true), u16le = (b, i) => dv(b).getUint16(i, true);
const latin1 = (b, s = 0, e = b.length) => { let o = ""; for (let i = s; i < Math.min(e, b.length); i++) o += String.fromCharCode(b[i]); return o; };
const MAX_SECONDS = 14400; // 4 hours
// Vendor and encoder strings that identify only the (fixed, bit-exact) tool are allowed; anything else FAILS (they can name a person's software).
export const ALLOWED_VENDORS = ["", "ffmpeg"];
export const ALLOWED_COMMENTS = ["encoder=Lavc libopus"];

// ---------------- WAV ----------------
export function wav(b) {
  if (b.length < 44 || latin1(b, 0, 4) !== "RIFF") return fail("not a WAV (RIFF only; RF64 and BW64 are refused)");
  if (latin1(b, 8, 12) !== "WAVE") return fail("RIFF form is not WAVE");
  if (u32le(b, 4) + 8 !== b.length) return fail("RIFF size does not equal the file size (bytes after the end or truncated)");
  let i = 12, fmt = null, data = null, nfact = 0;
  while (i < b.length) {
    if (i + 8 > b.length) return fail("truncated WAV chunk");
    const id = latin1(b, i, i + 4), size = u32le(b, i + 4), end = i + 8 + size + (size & 1);
    if (end > b.length) return fail("WAV chunk overruns the file");
    if (size & 1 && b[end - 1] !== 0) return fail("WAV pad byte not zero");
    if (id === "fmt ") {
      if (fmt) return fail("two fmt chunks"); if (data) return fail("fmt after data");
      if (![16, 18, 40].includes(size)) return fail("WAV fmt chunk size not allowed");
      const tag = u16le(b, i + 8), ch = u16le(b, i + 10), sr = u32le(b, i + 12), br = u32le(b, i + 16), ba = u16le(b, i + 20), bits = u16le(b, i + 22);
      let code = tag;
      if (size === 18 && u16le(b, i + 24) !== 0) return fail("WAV fmt extension bytes present");
      if (tag === 0xfffe) {
        if (size !== 40 || u16le(b, i + 24) !== 22) return fail("WAV extensible fmt malformed");
        code = u16le(b, i + 32); const g = [...b.subarray(i + 34, i + 48)].map((x) => x.toString(16).padStart(2, "0")).join("");
        if (g !== "000000001000800000aa00389b71") return fail("WAV extensible subformat is not a standard GUID");
        if (u16le(b, i + 26) > bits) return fail("WAV valid bits exceed container bits");
      } else if (size === 40) return fail("WAV fmt size 40 needs the extensible tag");
      if (code !== 1 && code !== 3) return fail("WAV is not PCM or IEEE float (other codecs are not allowed)");
      if (ch < 1 || ch > 8 || sr < 8000 || sr > 192000) return fail("WAV channels or sample rate out of range");
      if (code === 1 ? ![8, 16, 24, 32].includes(bits) : ![32, 64].includes(bits)) return fail("WAV bit depth not allowed");
      if (ba !== ch * (bits / 8) || br !== sr * ba) return fail("WAV block align or byte rate does not agree with the format");
      fmt = { ch, sr, ba };
    } else if (id === "data") {
      if (!fmt) return fail("data before fmt"); if (data) return fail("two data chunks");
      if (size === 0 || size === 0xffffffff) return fail("WAV data size is zero or unknown");
      if (size % fmt.ba) return fail("WAV data is not a whole number of frames");
      if (size / fmt.ba / fmt.sr > MAX_SECONDS) return fail("WAV is longer than 4 hours");
      data = true;
    } else if (id === "fact") { if (size !== 4 || nfact++) return fail("WAV fact chunk not allowed"); }
    else return fail(`WAV chunk "${id}" not on the allow-list (bext, iXML, LIST and others are refused)`);
    i = end;
  }
  return fmt && data ? good : fail("WAV lacks fmt or data");
}

// ---------------- FLAC ----------------
const crc8 = (b, s, e) => { let c = 0; for (let i = s; i < e; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff; } return c; };
const T16 = (() => { const t = new Uint16Array(256); for (let n = 0; n < 256; n++) { let c = n << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff; t[n] = c; } return t; })();
const crc16 = (b, s, e) => { let c = 0; for (let i = s; i < e; i++) c = ((c << 8) & 0xffff) ^ T16[((c >> 8) ^ b[i]) & 255]; return c; };
const BS = [0, 192, 576, 1152, 2304, 4608, -6, -7, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
const SR = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000, -8, -16, -17, 0];
const SS = [0, 8, 12, 0, 16, 20, 24, 0];
const CH = [1, 2, 3, 4, 5, 6, 7, 8, 2, 2, 2];

/** Parse a frame header at s. Returns {len, blocksize, sampleRate, bps, ch, num, varSize} or null when it is not a valid header (CRC-8 included). */
function flacHeader(b, s, end) {
  if (s + 6 > end || b[s] !== 0xff || (b[s + 1] & 0xfe) !== 0xf8) return null;
  const varSize = (b[s + 1] & 1) === 1, bsc = b[s + 2] >> 4, src = b[s + 2] & 15, chc = b[s + 3] >> 4, ssc = (b[s + 3] >> 1) & 7;
  if (b[s + 3] & 1 || chc > 10 || bsc === 0 || src === 15 || ssc === 3 || ssc === 7) return null;
  let p = s + 4; const first = b[p];
  let n = first < 0x80 ? 1 : first < 0xc0 ? 0 : first < 0xe0 ? 2 : first < 0xf0 ? 3 : first < 0xf8 ? 4 : first < 0xfc ? 5 : first < 0xfe ? 6 : first === 0xfe ? 7 : 0;
  if (!n) return null; let num = n === 1 ? first : first & (0x7f >> n);
  for (let k = 1; k < n; k++) { const x = b[p + k]; if ((x & 0xc0) !== 0x80) return null; num = num * 64 + (x & 0x3f); }
  p += n;
  let blocksize = BS[bsc]; if (blocksize === -6) { blocksize = b[p] + 1; p += 1; } else if (blocksize === -7) { blocksize = ((b[p] << 8) | b[p + 1]) + 1; p += 2; }
  let sr = SR[src]; if (sr === -8) { sr = b[p] * 1000; p += 1; } else if (sr === -16) { sr = (b[p] << 8) | b[p + 1]; p += 2; } else if (sr === -17) { sr = ((b[p] << 8) | b[p + 1]) * 10; p += 2; }
  if (p + 1 > end || crc8(b, s, p) !== b[p]) return null;
  return { len: p + 1 - s, blocksize, sampleRate: sr, bps: SS[ssc], ch: CH[chc], num, varSize };
}

export function flac(b) {
  if (latin1(b, 0, 4) !== "fLaC") return fail("not FLAC (an ID3 tag in front is refused)");
  let i = 4, nb = 0, last = false, meta = 0, info = null, nComments = 0;
  while (!last) {
    if (i + 4 > b.length) return fail("truncated FLAC metadata");
    const t = b[i] & 0x7f; last = (b[i] & 0x80) !== 0; const len = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
    if (i + 4 + len > b.length) return fail("FLAC metadata block overruns the file");
    if (++nb > 16) return fail("more than 16 FLAC metadata blocks");
    if (nb === 1 && t !== 0) return fail("FLAC does not start with STREAMINFO");
    if (t === 0) {
      if (nb !== 1 || len !== 34) return fail("FLAC STREAMINFO misplaced or wrong size");
      const o = i + 4, v = dv(b); const hi = v.getUint32(o + 10, false), lo = v.getUint32(o + 14, false);
      info = { minBlock: u16be(b, o), maxBlock: u16be(b, o + 2), sampleRate: hi >>> 12, ch: ((hi >> 9) & 7) + 1, bps: (((hi >> 4) & 31) + 1), total: (hi & 15) * 2 ** 32 + lo };
      if (info.sampleRate < 1 || info.sampleRate > 655350) return fail("FLAC sample rate out of range");
    } else if (t === 1) { if (b.subarray(i + 4, i + 4 + len).some((x) => x !== 0) || len > 65536) return fail("FLAC PADDING is not all zeros or too large"); }
    else if (t === 4) {
      if (++nComments > 1) return fail("more than one FLAC VORBIS_COMMENT block (08b)");
      const e = vorbisComments(b.subarray(i + 4, i + 4 + len), false);
      if (e) return fail("FLAC comment block: " + e);
    } else return fail(`FLAC metadata block type ${t} not on the allow-list (pictures, cue sheets, seek tables and application data are refused)`);
    meta += 4 + len; i += 4 + len;
  }
  if (meta > 65536 + 4) return fail("FLAC metadata is over 64 KiB");
  if (!info) return fail("no STREAMINFO");
  // KNOWN LIMIT: a CRC-16 over data+crc is 0, so run(s) of ZERO bytes after a frame (or at the end) are invisible to this check. They carry no data but their length.
  // frames: find each header (CRC-8), take the frame to the next header and prove it with CRC-16; the last frame must end exactly at the end of the file
  const end = b.length; let s = i, samples = 0, frames = 0, expectNum = 0;
  if (s >= end) return fail("FLAC has no audio frames");
  for (;;) {
    const hd = flacHeader(b, s, end); if (!hd) return fail(`FLAC frame header at byte ${s} is not valid`);
    if (hd.varSize ? hd.num !== samples : hd.num !== expectNum) return fail("FLAC frame numbers are not in order");
    if (hd.sampleRate && hd.sampleRate !== info.sampleRate) return fail("FLAC frame sample rate disagrees with STREAMINFO");
    if (hd.bps && hd.bps !== info.bps) return fail("FLAC frame bit depth disagrees with STREAMINFO");
    if (hd.ch !== info.ch && !(hd.ch === 2 && info.ch === 2)) return fail("FLAC frame channels disagree with STREAMINFO");
    let nxt = -1;
    // candidate next frames, in order; the first whose preceding bytes close this frame with a correct CRC-16 wins
    for (let q = s + hd.len + 2; q + 2 <= end; q++) {
      if (b[q] !== 0xff || (b[q + 1] & 0xfe) !== 0xf8) continue;
      const nh = flacHeader(b, q, end); if (!nh) continue;
      const wantNum = hd.varSize ? samples + hd.blocksize : expectNum + 1; if (nh.num !== wantNum) continue;
      if (crc16(b, s, q - 2) === ((b[q - 2] << 8) | b[q - 1])) { nxt = q; break; }
    }
    samples += hd.blocksize; frames++; expectNum++;
    if (nxt < 0) { // last frame: must close exactly at the end of the file
      if (end - s < hd.len + 2 || crc16(b, s, end - 2) !== ((b[end - 2] << 8) | b[end - 1])) return fail("FLAC last frame does not end at the end of the file (bytes after the audio, or a damaged frame)");
      break;
    }
    s = nxt;
  }
  if (info.total && samples !== info.total) return fail("FLAC frames hold a different number of samples than STREAMINFO says");
  if (samples / info.sampleRate > MAX_SECONDS) return fail("FLAC is longer than 4 hours");
  return good;
}
const u16be = (b, i) => dv(b).getUint16(i, false);

/** Vorbis-style comment block (FLAC VORBIS_COMMENT, Ogg OpusTags/vorbis comment). Returns "" if acceptable, else why not. framing: Vorbis packets end with one framing bit. */
function vorbisComments(d, framing) {
  const v = dv(d); if (d.length < 8) return "too short";
  const vl = v.getUint32(0, true); if (4 + vl + 4 > d.length) return "vendor overruns";
  const vendor = new TextDecoder("utf-8", { fatal: false }).decode(d.subarray(4, 4 + vl));
  if (!ALLOWED_VENDORS.includes(vendor)) return `vendor string "${vendor.slice(0, 40)}" is not on the allow-list`;
  let p = 4 + vl; const n = v.getUint32(p, true); p += 4; if (n > 4) return "too many comments";
  for (let k = 0; k < n; k++) {
    if (p + 4 > d.length) return "comment overruns"; const l = v.getUint32(p, true); p += 4; if (p + l > d.length) return "comment overruns";
    const c = new TextDecoder("utf-8", { fatal: false }).decode(d.subarray(p, p + l)); p += l;
    if (!ALLOWED_COMMENTS.includes(c)) return `comment "${c.slice(0, 40)}" is not on the allow-list (no free text, no pictures)`;
  }
  if (framing) { if (p + 1 !== d.length || d[p] !== 1) return "Vorbis framing bit missing or bytes after it"; } else if (p !== d.length) return "bytes after the comments";
  return "";
}

// ---------------- Ogg (Opus or Vorbis, one logical stream) ----------------
const T32 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? ((c << 1) ^ 0x04c11db7) >>> 0 : (c << 1) >>> 0; t[n] = c >>> 0; } return t; })();
const crcOgg = (b, s, e) => { let c = 0; for (let i = s; i < e; i++) { const x = i >= s + 22 && i < s + 26 ? 0 : b[i]; c = (((c << 8) >>> 0) ^ T32[((c >>> 24) ^ x) & 255]) >>> 0; } return c; };

export function ogg(b) {
  let i = 0, page = 0, serial = null, packet = [], packets = [], lastGranule = 0n, eos = false;
  while (i < b.length) {
    if (eos) return fail("bytes after the last Ogg page");
    if (i + 27 > b.length || latin1(b, i, i + 4) !== "OggS" || b[i + 4] !== 0) return fail(`Ogg page ${page}: bad capture pattern or version`);
    const flags = b[i + 5], ns = b[i + 26]; if (i + 27 + ns > b.length) return fail("truncated Ogg page");
    let len = 0; for (let k = 0; k < ns; k++) len += b[i + 27 + k]; const end = i + 27 + ns + len; if (end > b.length) return fail("Ogg page overruns the file");
    if (flags & ~7) return fail("Ogg header flags not allowed");
    const ser = u32le(b, i + 14), seq = u32le(b, i + 18);
    if (serial === null) serial = ser; else if (ser !== serial) return fail("more than one Ogg logical stream (a second serial number is a hidden stream)");
    if (seq !== page) return fail("Ogg page sequence not in order");
    if ((flags & 2) !== (page === 0 ? 2 : 0)) return fail("Ogg BOS flag only on the first page");
    if (page > 0 && (flags & 1) !== (packet.length ? 1 : 0)) return fail("Ogg continuation flag does not match the packet state");
    if (crcOgg(b, i, end) !== u32le(b, i + 22)) return fail(`Ogg page ${page} CRC wrong`);
    lastGranule = dv(b).getBigInt64(i + 6, true);
    let p = i + 27 + ns;
    for (let k = 0; k < ns; k++) { const l = b[i + 27 + k]; packet.push(b.subarray(p, p + l)); p += l; if (l < 255) { const tot = packet.reduce((a, c) => a + c.length, 0); const m = new Uint8Array(tot); let o = 0; for (const c of packet) { m.set(c, o); o += c.length; } if (packets.length < 3) packets.push(m); else packets.push(null); packet = []; } }
    if (flags & 4) eos = true;
    i = end; page++;
  }
  if (!eos) return fail("Ogg stream has no end-of-stream page");
  if (packet.length) return fail("Ogg ends inside a packet");
  const p0 = packets[0], p1 = packets[1];
  if (!p0 || !p1) return fail("Ogg has no header packets");
  let rate;
  if (latin1(p0, 0, 8) === "OpusHead") {
    if (p0.length !== 19 || p0[8] !== 1 || p0[18] !== 0 || p0[9] < 1 || p0[9] > 2) return fail("OpusHead not allowed (version 1, mapping family 0, 1 or 2 channels)");
    if (latin1(p1, 0, 8) !== "OpusTags") return fail("second packet is not OpusTags");
    if (p1.length > 16384) return fail("comment header is over 16 KiB");
    const e = vorbisComments(p1.subarray(8), false); if (e) return fail("OpusTags: " + e);
    rate = 48000;
  } else if (p0[0] === 1 && latin1(p0, 1, 7) === "vorbis") {
    return fail("Ogg Vorbis is not allowed in v0.3: Opus only (AT3)");
  } else if (false) {   // the Vorbis walker is kept for a later GV6 decision; unreachable
    if (p0.length !== 30 || u32le(p0, 7) !== 0) return fail("Vorbis identification header not allowed");
    if (p1[0] !== 3 || latin1(p1, 1, 7) !== "vorbis") return fail("second packet is not a Vorbis comment header");
    if (p1.length > 16384) return fail("comment header is over 16 KiB");
    const e = vorbisComments(p1.subarray(7), true); if (e) return fail("Vorbis comments: " + e);
    if (!packets[2] || packets[2][0] !== 5 || latin1(packets[2], 1, 7) !== "vorbis") return fail("third packet is not the Vorbis setup header");
    rate = u32le(p0, 12);
  } else return fail("Ogg stream is neither Opus nor Vorbis");
  if (lastGranule < 0n || Number(lastGranule) / rate > MAX_SECONDS) return fail("Ogg is longer than 4 hours or has no valid end position");
  return good;
}
