// K13, first part: the sealed forms of v0.3 (spec rev 2, sections 1.1 to 1.6). Runtime-neutral: no file access, no network.
//   checkForm(piece, { collection, profile }) -> { ok, errors: [string] }     one sealed piece
//   checkIdWidths(ids)                   -> { ok, errors }                    rule I-d over all page ids and line locals
//   checkCH1(s)                          -> null or the reason                 one string (CH1, CH2)
// What this does NOT do yet: the manifest rules M1 to M5, hashing (PV-H1), DF1 to DF7 and LM1/LM4 (they need a whole package), and the
// forms `entity` and `provenance` (their field tables are still OPEN in the spec; a piece of those kinds FAILS here as "not implemented"
// so nothing is silently passed). Every error names the field.
const HEX = (n) => new RegExp(`^[0-9a-f]{${n}}$`);
const VIS = ["public", "plan", "private"];
const SAFE_MAX = 9007199254740991;
const COLL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LOCAL = /^[a-z0-9]+([._-][a-z0-9]+)*(\/[a-z0-9]+([._-][a-z0-9]+)*){0,3}$/;       // I-f
const RESERVED = /^(con|nul|aux|prn|com[0-9]|lpt[0-9])$/;
const AUX_KINDS = ["book", "entity", "layer", "prov", "range", "file", "blob", "aidx"];
const LANG = /^$|^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?(-[a-z0-9]{5,8})*$/;      // BCP 47, canonical case (CH5)
const DIRS = ["ltr", "rtl", "ttb-ltr", "ttb-rtl", ""];
const HOW_SURE = ["consensus", "plausible", "speculative"];
const RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const JOINING = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Nko}\p{Script=Mandaic}\p{Script=Phags_Pa}]/u;

// ---- CH1 / CH2: the one character list. NFC is Node's or the browser's Unicode version, not always 16.0 (CH3 notes the version in the payload).
const FORBIDDEN = [[0x00, 0x1f], [0x7f, 0x9f], [0x202a, 0x202e], [0x2066, 0x2069], [0x200e, 0x200f], [0x200b, 0x200b], [0x2060, 0x2064], [0xfeff, 0xfeff],
  [0xe0000, 0xe007f], [0xad, 0xad], [0x34f, 0x34f], [0x61c, 0x61c], [0x115f, 0x1160], [0x180e, 0x180e], [0x2028, 0x2029], [0x206a, 0x206f],
  [0x3164, 0x3164], [0xffa0, 0xffa0], [0xfff9, 0xfffc], [0xfdd0, 0xfdef], [0xfe00, 0xfe0f], [0xe0100, 0xe01ef]];   // the last two: noncharacters; variation selectors (see below)
const hex = (c) => "U+" + c.toString(16).toUpperCase().padStart(4, "0");
export function checkCH1(s) {
  if (typeof s !== "string") return "not a string";
  if (s.normalize("NFC") !== s) return "not NFC";
  const cps = Array.from(s);
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i].codePointAt(0);
    if (c >= 0xd800 && c <= 0xdfff) return "lone surrogate";
    if ((c & 0xfffe) === 0xfffe) return "noncharacter " + hex(c);
    if (/\p{Co}/u.test(cps[i])) return "private-use character " + hex(c);
    if ((c === 0x200c || c === 0x200d)) {   // CH2: only between letters of a joining script
      if (!(i > 0 && i < cps.length - 1 && JOINING.test(cps[i - 1]) && JOINING.test(cps[i + 1]))) return hex(c) + " not between joining-script letters";
      continue;
    }
    for (const [a, b] of FORBIDDEN) if (c >= a && c <= b) return "forbidden character " + hex(c);   // variation selectors are refused whole: the table of standardized sequences is not built (fails closed)
  }
  return null;
}

// ---- JCS subset (1.1): objects, arrays, strings, integers, booleans. No floats, no null, ASCII keys.
function jcsErr(v, path = "value") {
  if (v === null) return path + ": null is not allowed";
  if (typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isSafeInteger(v) && String(v).length <= 16 ? null : path + ": not an integer inside 2^53-1";
  if (typeof v === "string") { const r = checkCH1(v); return r ? path + ": " + r : null; }
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const e = jcsErr(v[i], path + "[" + i + "]"); if (e) return e; } return null; }
  if (typeof v === "object") { for (const k of Object.keys(v)) { if (!/^[\x20-\x7e]*$/.test(k)) return path + ": key is not ASCII"; const e = jcsErr(v[k], path + "." + k); if (e) return e; } return null; }
  return path + ": unsupported type";
}
const jcsStr = (o) => Array.isArray(o) ? "[" + o.map(jcsStr).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}" : JSON.stringify(o);

// ---- field type tests; each returns an error text or null
const isS = (v) => typeof v === "string";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const T = {
  s: (v) => (isS(v) ? null : "must be a string"),
  S: (v) => (isS(v) && v !== "" ? null : "must be a non-empty string"),   // string, empty not allowed
  i: (v) => (Number.isSafeInteger(v) && v >= 0 && v <= SAFE_MAX ? null : "must be an integer from 0 to 2^53-1"),
  b: (v) => (typeof v === "boolean" ? null : "must be true or false"),
  as: (v) => (Array.isArray(v) && v.every(isS) ? null : "must be a list of strings"),
  AS: (v) => (Array.isArray(v) && v.length > 0 && v.every((x) => isS(x) && x !== "") ? null : "must be a non-empty list of non-empty strings"),
  sources: (v) => (Array.isArray(v) && v.length > 0 && v.every((x) => (isS(x) && x !== "") || isObj(x)) ? null : "must be a non-empty list of strings or objects"),
  lang: (v) => (isS(v) && LANG.test(v) ? null : "must be a BCP 47 tag in canonical case, or empty"),
  dir: (v) => (DIRS.includes(v) ? null : "must be ltr, rtl, ttb-ltr, ttb-rtl or empty"),
  vis: (v) => (VIS.includes(v) ? null : "must be public, plan or private"),
  h96: (v) => (isS(v) && HEX(96).test(v) ? null : "must be 96 lowercase hex"),
  path: (v) => (isS(v) && v.length > 0 && !/^[\\/]|^[A-Za-z]:|(^|\/)\.\.(\/|$)|[\\\x00-\x1f]/.test(v) ? null : "must be a relative package path (no leading slash, drive, .. or backslash)"),
  any: () => null,
};
const enumT = (list) => (v) => (list.includes(v) ? null : "must be one of " + list.join(", "));

// ---- ids
export function idError(id, collection, kind) {
  if (!isS(id)) return "id must be a string";
  const m = /^([^/]+)\/(.*)$/.exec(id);
  if (!m || !COLL.test(m[1]) || m[1].length < 3 || m[1].length > 64) return "id has no valid collection part";
  if (collection && m[1] !== collection) return "id belongs to collection " + m[1] + ", not " + collection;
  const rest = m[2];
  if (rest.startsWith("~")) {
    const mm = /^~([a-z]+)\/(.+)$/.exec(rest);
    if (!mm || !AUX_KINDS.includes(mm[1])) return "id has an unknown ~kind";
    const local = mm[2];
    if (local.length > 96) return "id local is longer than 96 characters";
    if (local.includes(":")) return "id contains a colon (I-f)";
    if (!LOCAL.test(local)) return "id local breaks I-f";
    if (local.split("/").some((seg) => RESERVED.test(seg))) return "id has a Windows reserved segment";
    return null;
  }
  if (!/^[0-9]{4,6}(\/[rtfchp][0-9]{2,3})?$/.test(rest)) return "id is not a page or line id (I-c)";
  return null;
}

// ---- the tables (1.6). [name, test, only-if] ; fields are listed in the order of the spec
const PIECE_ID = (v) => (isS(v) && !idError(v, "") ? null : "must be a piece id");
const FORMS = {
  leaf: { auxKind: null, f: [["printed_page", T.s]], image: true },
  line: { auxKind: null, f: [["zone", T.S], ["text", T.s], ["dir", T.dir], ["lang", T.lang]] },
  book: { auxKind: "book", f: [["title", T.S], ["authors", (v) => (Array.isArray(v) && v.length > 0 && v.every((a) => isObj(a) && Object.keys(a).sort().join() === "name,role" && isS(a.role) && a.role && isS(a.name) && a.name) ? null : "must be a non-empty list of {role, name}, both non-empty")],
    ["licence", T.S], ["profile", enumT(["page-image-book/1", "text-book/1"])], ["text_basis", enumT(["as-printed", "corrected"])], ["language", (v) => (T.AS(v) || (v.every((x) => LANG.test(x)) ? null : "must be BCP 47 tags"))],
    ["cite_template", T.s], ["visibility", T.vis], ["zones_used", (v) => (T.as(v) || (v.every((z) => /^[rtfchp]$/.test(z)) ? null : "zones are r t f c h p"))], ["lang", T.lang], ["dir", T.dir],
    ["translation_of", (v) => (isS(v) && /^$|^[a-z0-9]+(-[a-z0-9]+)*\.r[1-9][0-9]{0,3}~[0-9a-f]{32}$/.test(v) ? null : "must be <edition_id>~<32 hex> or empty")]] },
  "layer-record": { auxKind: "layer", f: [["layer", T.S], ["rkind", (v) => (T.S(v) || (v === "other" ? "other is not allowed in a sealed edition" : null))], ["anchors", (v) => (Array.isArray(v) && v.length > 0 && v.every((x) => PIECE_ID(x) === null) ? null : "must be a non-empty list of piece ids")],
    ["value", (v) => jcsErr(v) || (new TextEncoder().encode(jcsStr(v)).length > 16384 ? "JCS form is over 16,384 bytes" : null)], ["how_sure", enumT(HOW_SURE)], ["made_by", T.S], ["checked_by", T.S], ["sources", T.sources],
    ["licence", T.S], ["visibility", T.vis], ["release", T.S], ["recipe", T.s], ["lang", T.lang], ["dir", T.dir]] },
  range: { auxKind: "range", f: [["label", T.S], ["type", enumT(["chapter", "section", "hymn", "plate", "volume", "other"])], ["first", T.S], ["last", T.S], ["parent", T.s], ["lang", T.lang], ["dir", T.dir]] },
  file: { auxKind: "file", f: [["path", T.path], ["sha3_384", T.h96], ["bytes", T.i]] },
  blob: { auxKind: "blob", f: [["media_type", T.S], ["bytes", T.i], ["sha3_384", T.h96], ["role", T.S], ["description", T.S], ["licence", T.S], ["source", T.S], ["anchors", (v) => (T.as(v) || (v.every((x) => PIECE_ID(x) === null) ? null : "must be piece ids"))],
    ["lang", T.lang], ["dir", T.dir], ["text_exact", T.b]] },
  aidx: { auxKind: "aidx", f: [["anchor", (v) => (T.S(v) || PIECE_ID(v))], ["records", (v) => (T.AS(v) || (v.every((x, i) => i === 0 || v[i - 1] < x) ? null : "must be in byte order, no repeats"))]] },
};
const NOT_YET = ["entity"];
const TIME = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]Z$/;
const realTime = (t) => isS(t) && TIME.test(t) && new Date(t).toISOString().slice(0, 19) + "Z" === t;
const exactKeys = (o, keys) => isObj(o) && Object.keys(o).sort().join() === [...keys].sort().join();
const STEP_KEYS = ["time", "action", "actor", "recipe", "input_hash", "output_hash", "note"];
const ACTIONS = ["scan", "ocr", "typed", "proofread", "correct", "translate", "import", "check", "seal"];
const h96e = (v) => (isS(v) && /^([0-9a-f]{96})?$/.test(v));
const stepErr = (st, i) => {
  if (!exactKeys(st, STEP_KEYS)) return `steps[${i}]: keys must be exactly ${STEP_KEYS.join(", ")}`;
  if (!realTime(st.time)) return `steps[${i}].time: must be a real YYYY-MM-DDTHH:MM:SSZ`;
  if (!ACTIONS.includes(st.action)) return `steps[${i}].action: must be one of ${ACTIONS.join(", ")}`;
  const a = st.actor;
  if (!exactKeys(a, ["kind", "name", "tool", "tool_version"]) || !["human", "machine", "ai"].includes(a.kind) || !isS(a.name) || !a.name || !isS(a.tool) || !isS(a.tool_version)) return `steps[${i}].actor: must be {kind human|machine|ai, name (non-empty), tool, tool_version}`;
  if (!isS(st.recipe) || !isS(st.note) || !h96e(st.input_hash) || !h96e(st.output_hash)) return `steps[${i}]: recipe and note are strings; input_hash and output_hash are 96 hex or empty`;
  return null;
};
FORMS.provenance = { auxKind: "prov", f: [["anchors", (v) => (Array.isArray(v) && v.length > 0 && v.every((x) => PIECE_ID(x) === null) ? null : "must be a non-empty list of piece ids")],
  ["source", (v) => (exactKeys(v, ["ref", "page", "scan_sha256"]) && isS(v.ref) && v.ref && isS(v.page) && isS(v.scan_sha256) && /^([0-9a-f]{64})?$/.test(v.scan_sha256) ? null : "must be {ref (non-empty), page, scan_sha256 (64 hex or empty)}")],
  ["steps", (v) => { if (!Array.isArray(v) || !v.length) return "must be a non-empty list"; for (let i = 0; i < v.length; i++) { const e = stepErr(v[i], i); if (e) return e; if (i && v[i].time < v[i - 1].time) return `steps[${i}]: steps must be in time order (PR1)`; } return null; }],
  ["changes", (v) => (Array.isArray(v) && v.every((c) => exactKeys(c, ["anchor", "before_h", "after_h"]) && PIECE_ID(c.anchor) === null && h96e(c.before_h) && isS(c.after_h) && /^[0-9a-f]{96}$/.test(c.after_h)) ? null : "must be a list of {anchor, before_h (96 hex or empty), after_h (96 hex)}")],
  ["how_sure", enumT(HOW_SURE)], ["visibility", T.vis]] };

/** The engine's Unicode version against the 16.0 the spec names (CH3). NFC is judged by the engine, so a mismatch is a WARN the caller should print. */
export function unicodeNote(version = typeof process !== "undefined" && process.versions && process.versions.unicode) {
  const v = version || "unknown";
  return { engine: v, spec: "16.0", match: v === "16.0", message: v === "16.0" ? "" : `WARN Unicode: this checker's engine has Unicode ${v}; the spec names 16.0, so an NFC verdict on a rare character may differ (CH3)` };
}

/** One sealed piece. opts: { collection, profile } (profile decides whether a leaf carries `image`); optional { recipes: Set of recipe names, ids: Set of every piece id } switch on the PR1 recipe and K14 anchor checks. */
export function checkForm(piece, opts = {}) {
  const errors = [];
  const bad = (m) => errors.push(m);
  if (!isObj(piece)) return { ok: false, errors: ["piece is not an object"] };
  const kind = piece.kind;
  if (NOT_YET.includes(kind)) return { ok: false, errors: [`form "${kind}" is not implemented in this checker yet (its field table is OPEN in the spec)`] };
  const F = FORMS[kind];
  if (!F) return { ok: false, errors: [`unknown kind ${isS(kind) ? JSON.stringify(kind.slice(0, 24)) : "(missing)"}`] };
  if ("status" in piece) bad("status: no sealed form carries a status (PV6)");   // named separately; it would also fail as an unknown field
  const expected = new Set(["id", "kind", ...F.f.map((x) => x[0])]);
  if (F.image && opts.profile !== "text-book/1") expected.add("image");
  for (const k of Object.keys(piece)) if (!expected.has(k) && k !== "status") bad(`${k}: field is not in the sealed form of ${kind} (PV9)`);
  for (const k of expected) if (k !== "image" && !(k in piece)) bad(`${k}: missing`);
  // id and kind
  const ie = idError(piece.id, opts.collection);
  if (ie) bad("id: " + ie);
  else {
    const rest = piece.id.slice(piece.id.indexOf("/") + 1);
    if (kind === "leaf" && !/^[0-9]{4,6}$/.test(rest)) bad("id: a leaf id is <coll>/<digits>");
    if (kind === "line" && !/^[0-9]{4,6}\/[rtfchp][0-9]{2,3}$/.test(rest)) bad("id: a line id is <leaf id>/<zone><digits>");
    if (F.auxKind && !rest.startsWith("~" + F.auxKind + "/")) bad(`id: a ${kind} id is <coll>/~${F.auxKind}/...`);
    if (kind === "book" && rest !== "~book/facts") bad("id: the book id is <coll>/~book/facts");
    if (kind === "layer-record" && piece.layer && !rest.startsWith("~layer/" + piece.layer + "/")) bad("id: the layer part of the id must equal `layer`");
    if (kind === "line" && isS(piece.zone) && piece.zone !== rest.split("/")[1]?.[0]) bad("zone: must equal the id's zone letter");
  }
  // fields
  for (const [name, test] of F.f) { if (!(name in piece)) continue; const e = test(piece[name]); if (e) bad(`${name}: ${e}`); }
  // leaf image
  if (F.image) {
    if (opts.profile === "text-book/1") { if ("image" in piece) bad("image: must be absent in a text-book/1 leaf"); }
    else if (!("image" in piece)) bad("image: required for page-image-book/1");
    else if (!isObj(piece.image)) bad("image: must be an object");
    else {
      const im = piece.image;
      for (const k of Object.keys(im)) if (!["media_type", "sha3_384", "bytes", "source_sha256"].includes(k)) bad(`image.${k}: field is not in the sealed form (PV9)`);
      if (!["image/webp", "image/png", "image/jpeg"].includes(im.media_type)) bad("image.media_type: must be image/webp, image/png or image/jpeg");
      if (!(isS(im.sha3_384) && HEX(96).test(im.sha3_384))) bad("image.sha3_384: must be 96 lowercase hex");
      if (!(Number.isSafeInteger(im.bytes) && im.bytes > 0)) bad("image.bytes: must be an integer above 0");
      if (!(isS(im.source_sha256) && /^([0-9a-f]{64})?$/.test(im.source_sha256))) bad("image.source_sha256: must be 64 lowercase hex or empty");
    }
  }
  if (kind === "provenance") {   // PR1 recipes, K14 anchors: only when the caller hands in the package's recipe names and piece ids
    if (Array.isArray(piece.steps)) for (const [i, st] of piece.steps.entries()) {
      if (st && ["ocr", "translate", "correct"].includes(st.action) && st.actor && ["ai", "machine"].includes(st.actor.kind)) {
        if (!st.recipe) bad(`steps[${i}].recipe: an ${st.action} step by ${st.actor.kind} must carry a recipe (PR1)`);
        else if (opts.recipes && !opts.recipes.has(st.recipe)) bad(`steps[${i}].recipe: "${String(st.recipe).slice(0, 40)}" is not in recipes.log (PR1)`);
      }
    }
    if (opts.ids) {
      for (const a of Array.isArray(piece.anchors) ? piece.anchors : []) if (!opts.ids.has(a)) bad(`anchors: ${String(a).slice(0, 60)} is not a piece of this edition (K14)`);
      for (const c of Array.isArray(piece.changes) ? piece.changes : []) if (c && !opts.ids.has(c.anchor)) bad(`changes: ${String(c.anchor).slice(0, 60)} is not a piece of this edition (K14)`);
    }
  }
  // CH1 on every string, CH5 rtl rule (the layer-record `value` is checked inside its own test)
  for (const [k, v] of Object.entries(piece)) {
    if (k === "value" || k === "image") continue;
    const e = jcsErr(v, k); if (e) bad(e);
  }
  if (kind === "line" && isS(piece.text) && RTL_LETTER.test(piece.text) && piece.dir !== "rtl") bad("dir: a line with right-to-left text must declare dir rtl (CH5)");
  return { ok: errors.length === 0, errors };
}

/** I-d: one width for all leaf numbers and one for all line locals. ids: any list of page and line ids. */
export function checkIdWidths(ids) {
  const leafW = new Set(), lineW = new Set();
  for (const id of ids) {
    const m = /^[^/]+\/([0-9]+)(?:\/[rtfchp]([0-9]+))?$/.exec(id);
    if (!m) continue;
    if (m[2] === undefined) leafW.add(m[1].length); else lineW.add(m[2].length);
  }
  const errors = [];
  if (leafW.size > 1) errors.push("leaf numbers use mixed widths: " + [...leafW].sort().join(", "));
  if (lineW.size > 1) errors.push("line locals use mixed widths: " + [...lineW].sort().join(", "));
  return { ok: !errors.length, errors };
}
