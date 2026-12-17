// Class V walker: MP4 (ISO BMFF), narrow profile. Allow-lists at every level; every mdat byte must belong to exactly one sample; no decode of codecs
// except one NAL-type scan of the H.264 samples (SEI user data carries encoder settings). Honest limit: a pass says "structure checked", not "safe to play".
const fail = (why) => ({ ok: false, why }), good = { ok: true, why: "" };
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const latin1 = (b, s, e) => { let o = ""; for (let i = s; i < e; i++) o += String.fromCharCode(b[i]); return o; };
const MAX_SECONDS = 14400, MAX_DEPTH = 10, MAX_BOXES = 100000, MAX_SAMPLES = 1000000, MAX_TRACKS = 2;
const BRANDS = new Set(["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1"]);
// fixed, version-free tool strings that ffmpeg writes even with -fflags +bitexact; anything else names a person's software or version and FAILS
export const ALLOWED_COMPRESSORS = ["", "Lavc libx264"];
const HANDLER_NAMES = { vide: ["VideoHandler", "VideoHandle", ""], soun: ["SoundHandler", ""] };
class Bad extends Error {}
const no = (m) => { throw new Bad(m); };

export function mp4(b) {
  const V = dv(b); let boxCount = 0;
  const u32 = (i) => V.getUint32(i, false), u16 = (i) => V.getUint16(i, false), i32 = (i) => V.getInt32(i, false);
  /** the boxes in [s,e): {t, s (start), c (content start), e (end)}; sizes must be 32-bit, nothing 0 or 1, exactly filling [s,e) */
  function boxes(s, e, depth) {
    if (depth > MAX_DEPTH) no("boxes nested deeper than 10");
    const out = [];
    while (s < e) {
      if (++boxCount > MAX_BOXES) no("more than 100,000 boxes");
      if (s + 8 > e) no("truncated box");
      const size = u32(s), t = latin1(b, s + 4, s + 8);
      if (size === 0) no(`box "${t}" has size 0 (to end of file): not allowed`);
      if (size === 1) no(`box "${t}" has a 64-bit size: not allowed in this profile`);
      if (size < 8 || s + size > e) no(`box "${t}" overruns its parent`);
      out.push({ t, s, c: s + 8, e: s + size });
      s += size;
    }
    return out;
  }
  const only = (list, allowed, where) => { for (const x of list) if (!allowed.includes(x.t)) no(`box "${x.t}" in ${where} is not on the allow-list`); };
  const one = (list, t, where) => { const f = list.filter((x) => x.t === t); if (f.length !== 1) no(`${where} needs exactly one "${t}" (found ${f.length})`); return f[0]; };
  const opt = (list, t, where) => { const f = list.filter((x) => x.t === t); if (f.length > 1) no(`${where} has two "${t}"`); return f[0]; };
  const full = (x) => { if (x.e - x.c < 4) no(`"${x.t}" too short`); return { ver: b[x.c], flags: (b[x.c + 1] << 16) | (b[x.c + 2] << 8) | b[x.c + 3], p: x.c + 4 }; };

  const top = boxes(0, b.length, 0);
  if (!top.length) no("empty file"); only(top, ["ftyp", "moov", "mdat", "free"], "the file (fragmented files, sidx, uuid, meta and others are refused)");
  if (!top.length || top[0].t !== "ftyp") no("ftyp must be the first box");
  const ftyp = one(top, "ftyp", "the file"), moov = one(top, "moov", "the file"), mdat = one(top, "mdat", "the file");
  for (const f of top.filter((x) => x.t === "free")) for (let i = f.c; i < f.e; i++) if (b[i] !== 0) no("free box is not all zeros");
  // ftyp
  if ((ftyp.e - ftyp.c) < 8 || (ftyp.e - ftyp.c) % 4) no("ftyp malformed");
  if (!BRANDS.has(latin1(b, ftyp.c, ftyp.c + 4))) no(`major brand "${latin1(b, ftyp.c, ftyp.c + 4)}" not allowed`);
  for (let i = ftyp.c + 8; i < ftyp.e; i += 4) if (!BRANDS.has(latin1(b, i, i + 4))) no(`compatible brand "${latin1(b, i, i + 4)}" not allowed`);
  // moov
  const mc = boxes(moov.c, moov.e, 1);
  only(mc, ["mvhd", "trak", "udta"], "moov (cmov, iods, meta, uuid, mvex and others are refused)");
  const mvhd = one(mc, "mvhd", "moov"); const mv = full(mvhd);
  if (mv.ver !== 0 || mvhd.e - mvhd.c !== 100) no("mvhd must be version 0");
  if (u32(mv.p) !== 0 || u32(mv.p + 4) !== 0) no("mvhd creation/modification time is not zero (dates identify the author)");
  const mvTs = u32(mv.p + 8); if (!mvTs) no("mvhd timescale is zero");
  if (u32(mv.p + 16) !== 0x00010000 || u16(mv.p + 20) !== 0x0100) no("mvhd rate/volume not default");
  const udta = opt(mc, "udta", "moov");
  if (udta) { // only ffmpeg's empty shape: udta { meta { hdlr(mdir), empty ilst } }
    const uc = boxes(udta.c, udta.e, 2); only(uc, ["meta"], "udta (location atoms, tags and others are refused)"); const meta = one(uc, "meta", "udta");
    const mm = boxes(meta.c + 4, meta.e, 3); only(mm, ["hdlr", "ilst"], "meta");
    const il = opt(mm, "ilst", "meta"); if (il && il.e - il.c !== 0) no("meta/ilst holds items (tags are refused)");
  }
  const traks = mc.filter((x) => x.t === "trak"); if (!traks.length || traks.length > MAX_TRACKS) no("needs one or two tracks (one video and/or one audio)");
  const seen = new Set(); const ranges = []; let maxDur = 0; let videoSamples = null;
  for (const tk of traks) {
    const tc = boxes(tk.c, tk.e, 2);
    only(tc, ["tkhd", "edts", "mdia"], "trak (udta, meta, tref and others are refused)");
    const tkhd = one(tc, "tkhd", "trak"); const th = full(tkhd);
    if (th.ver !== 0 || tkhd.e - tkhd.c !== 84) no("tkhd must be version 0");
    if (!(th.flags & 1)) no("a disabled track is not allowed"); if (th.flags & ~7) no("tkhd flags not allowed");
    if (u32(th.p) !== 0 || u32(th.p + 4) !== 0) no("tkhd creation/modification time is not zero");
    const ag = u16(th.p + 28 + 8 + 2); if (ag > 1) no("tkhd alternate group not allowed");
    const md = boxes(one(tc, "mdia", "trak").c, one(tc, "mdia", "trak").e, 3);
    only(md, ["mdhd", "hdlr", "minf"], "mdia");
    const mdhd = one(md, "mdhd", "mdia"), mh = full(mdhd);
    if (mh.ver !== 0 || mdhd.e - mdhd.c !== 24 && mdhd.e - mdhd.c !== 24 + 0) { if (mdhd.e - mdhd.c !== 24) no("mdhd must be version 0"); }
    if (u32(mh.p) !== 0 || u32(mh.p + 4) !== 0) no("mdhd creation/modification time is not zero");
    const ts = u32(mh.p + 8), dur = u32(mh.p + 12); if (!ts) no("mdhd timescale is zero");
    if (dur / ts > MAX_SECONDS) no("track is longer than 4 hours"); maxDur = Math.max(maxDur, dur / ts);
    if (u16(mh.p + 16) !== 0x55c4) no("mdhd language is not undetermined (und)");
    const hdlr = one(md, "hdlr", "mdia"); const type = latin1(b, hdlr.c + 8, hdlr.c + 12);
    if (!HANDLER_NAMES[type]) no(`track handler "${type}" not allowed (text, metadata, timecode and other tracks are refused)`);
    if (seen.has(type)) no(`two ${type} tracks`); seen.add(type);
    let hn = latin1(b, hdlr.c + 24, hdlr.e); hn = hn.replace(/\0+$/, "");
    if (!HANDLER_NAMES[type].includes(hn)) no(`handler name "${hn.slice(0, 40)}" is not the fixed value`);
    // edit list: at most one trivial edit
    const edts = opt(tc, "edts", "trak");
    if (edts) {
      const ec = boxes(edts.c, edts.e, 3); only(ec, ["elst"], "edts"); const el = one(ec, "elst", "edts"); const eh = full(el);
      if (eh.ver !== 0 || u32(eh.p) !== 1 || el.e - eh.p !== 4 + 12) no("an edit list may hold exactly one entry (version 0)");
      const seg = u32(eh.p + 4), mt = i32(eh.p + 8), rate = u32(eh.p + 12);
      if (rate !== 0x00010000) no("edit list rate is not 1.0"); if (mt < 0 || mt / ts > 1) no("edit list start is not a small priming offset");
      if (seg / mvTs > dur / ts + 0.0001) no("edit list is longer than the track");
    }
    const mi = boxes(md.find((x) => x.t === "minf").c, md.find((x) => x.t === "minf").e, 4);
    only(mi, [type === "vide" ? "vmhd" : "smhd", "dinf", "stbl"], "minf");
    const dinf = one(mi, "dinf", "minf"), dc = boxes(dinf.c, dinf.e, 5); only(dc, ["dref"], "dinf"); const dref = one(dc, "dref", "dinf"); full(dref);
    if (u32(dref.c + 4) !== 1) no("dref must hold exactly one entry");
    const de = boxes(dref.c + 8, dref.e, 6); if (de.length !== 1 || de[0].t !== "url " || de[0].e - de[0].c !== 4 || b[de[0].c + 3] !== 1) no("dref entry must be a self-contained url (no external data)");
    const sb = boxes(one(mi, "stbl", "minf").c, one(mi, "stbl", "minf").e, 5);
    only(sb, ["stsd", "stts", "stss", "ctts", "stsc", "stsz", "stco", "sgpd", "sbgp"], "stbl (co64, sdtp, edits and others are refused)");
    // sample entry
    const stsd = one(sb, "stsd", "stbl"); full(stsd); if (u32(stsd.c + 4) !== 1) no("stsd must hold one sample entry");
    const se = boxes(stsd.c + 8, stsd.e, 6); const ent = se[0]; if (se.length !== 1) no("stsd entry");
    let lenSize = 0;
    if (type === "vide") {
      if (ent.t !== "avc1") no(`video codec "${ent.t}" not allowed (H.264 avc1 only)`);
      { const n = b[ent.c + 42]; if (n > 31) no("avc1 compressor name length"); const nm = latin1(b, ent.c + 43, ent.c + 43 + n);
        for (let i = ent.c + 43 + n; i < ent.c + 74; i++) if (b[i] !== 0) no("avc1 compressor name field holds bytes after the name");
        if (!ALLOWED_COMPRESSORS.includes(nm)) no(`avc1 compressor name "${nm.slice(0, 40)}" is not on the allow-list (it names the encoder)`); }
      const sc = boxes(ent.c + 78, ent.e, 7); only(sc, ["avcC", "btrt", "pasp", "colr"], "avc1");
      const avcC = one(sc, "avcC", "avc1"); lenSize = (b[avcC.c + 4] & 3) + 1;
      const colr = opt(sc, "colr", "avc1"); if (colr && latin1(b, colr.c, colr.c + 4) !== "nclx") no("colr must be nclx (no ICC profile)");
    } else {
      if (ent.t !== "mp4a") no(`audio codec "${ent.t}" not allowed (AAC mp4a only)`);
      const sc = boxes(ent.c + 28, ent.e, 7); only(sc, ["esds", "btrt"], "mp4a");
    }
    // sample tables: every sample's byte range, from stsc / stsz / stco
    const stsz = one(sb, "stsz", "stbl"), sz = full(stsz); if (u32(sz.p) !== 0) no("stsz with one fixed sample size is not allowed");
    const nS = u32(sz.p + 4); if (nS > MAX_SAMPLES || stsz.e - (sz.p + 8) !== nS * 4) no("stsz entry count does not match its size");
    const stco = one(sb, "stco", "stbl"); const co = full(stco); const nC = u32(co.p); if (stco.e - (co.p + 4) !== nC * 4) no("stco entry count does not match its size");
    const stsc = one(sb, "stsc", "stbl"); const sc2 = full(stsc); const nE = u32(sc2.p); if (stsc.e - (sc2.p + 4) !== nE * 12 || nE < 1) no("stsc entry count does not match its size");
    const stts = one(sb, "stts", "stbl"), st = full(stts); const nT = u32(st.p); if (stts.e - (st.p + 4) !== nT * 8) no("stts entry count does not match its size");
    let cnt = 0, delta = 0; for (let k = 0; k < nT; k++) { cnt += u32(st.p + 4 + k * 8); delta += u32(st.p + 4 + k * 8) * u32(st.p + 8 + k * 8); if (cnt > MAX_SAMPLES) no("too many samples"); }
    if (cnt !== nS) no("stts sample count differs from stsz"); if (Math.abs(delta / ts - dur / ts) > 1.5 && delta !== dur) { /* declared equals counted, within edit-list priming */ if (Math.abs(delta - dur) > ts) no("track duration differs from the sum of sample durations"); }
    let s = 0; const first = []; for (let k = 0; k < nE; k++) first.push([u32(sc2.p + 4 + k * 12), u32(sc2.p + 8 + k * 12)]);
    for (let k = 0; k < nE; k++) { if (k === 0 && first[0][0] !== 1) no("stsc must start at chunk 1"); if (k && first[k][0] <= first[k - 1][0]) no("stsc chunks not ascending"); if (first[k][1] !== 1 && first[k][1] < 1) no("stsc samples per chunk"); if (u32(sc2.p + 12 + k * 12) !== 1) no("stsc sample description index must be 1"); }
    const samples = []; let sIdx = 0;
    for (let c = 0; c < nC; c++) {
      let spc = 0; for (let k = 0; k < nE; k++) if (first[k][0] <= c + 1) spc = first[k][1];
      let off = u32(co.p + 4 + c * 4);
      for (let q = 0; q < spc; q++) { if (sIdx >= nS) no("more samples in chunks than in stsz"); const len = u32(sz.p + 8 + sIdx * 4); samples.push([off, len]); off += len; sIdx++; }
    }
    if (sIdx !== nS) no("chunks hold fewer samples than stsz says");
    for (const [o, l] of samples) { if (o < mdat.c || o + l > mdat.e) no("a sample points outside mdat"); ranges.push([o, o + l]); }
    if (type === "vide") videoSamples = { samples, lenSize };
    if (type === "vide" || type === "soun") { /* ok */ }
  }
  // full coverage of mdat: sorted ranges must tile [mdat.c, mdat.e) exactly (no gaps = no hidden bytes, no overlap)
  ranges.sort((x, y) => x[0] - y[0]); let pos = mdat.c;
  for (const [s, e] of ranges) { if (s !== pos) no(s > pos ? `mdat has ${s - pos} bytes that no sample covers (hidden data)` : "samples overlap in mdat"); pos = e; }
  if (pos !== mdat.e) no(`mdat has ${mdat.e - pos} bytes at its end that no sample covers`);
  // H.264 NAL types: only slices (1 non-IDR, 5 IDR); SEI (6) carries encoder settings and free text, AUD and others are refused
  if (videoSamples) for (const [o, l] of videoSamples.samples) {
    let p = o; const end = o + l; const ls = videoSamples.lenSize;
    while (p < end) { if (p + ls > end) no("H.264 sample is cut short"); let n = 0; for (let k = 0; k < ls; k++) n = n * 256 + b[p + k]; p += ls; if (!n || p + n > end) no("H.264 NAL length overruns its sample"); const nt = b[p] & 31; if (nt !== 1 && nt !== 5) no(`H.264 NAL type ${nt} not on the allow-list (6 = SEI, which can carry encoder settings and text)`); p += n; }
  }
  return good;
}
export function checkMp4(b) { try { return mp4(b); } catch (e) { return e instanceof Bad ? fail(e.message) : fail("parser error: " + e.message); } }
