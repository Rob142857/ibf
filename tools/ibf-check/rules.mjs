// IBF package rules K1..K11 over an in-memory file set: runs in Node, Workers and browsers. No fs, no Buffer, no network. Apache-2.0.
//   checkFiles(V, schemas) -> results   (V = virtual file set, see memoryFiles(); schemas = { name: schemaObject })
import { sha3Hex } from "./lib/crypto.mjs";
import { utf8, cat } from "./lib/bytes.mjs";
const join = (...a) => a.filter((x) => x !== "" && x !== undefined).join("/").replace(/\/+/g, "/").replace(/^\.\//, "").replace(/\/$/, "");

/** A virtual file set from a Map or object of relative path -> Uint8Array (or string). Directories are implied by the paths. */
export function memoryFiles(files) {
  const m = new Map(files instanceof Map ? files : Object.entries(files));
  const key = (p) => String(p).replace(/\/+/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  const bytes = (p) => { const v = m.get(key(p)); if (v === undefined) throw new Error("no such file: " + p); return typeof v === "string" ? utf8(v) : v; };
  const dirs = (d) => { const pre = key(d) ? key(d) + "/" : ""; const out = new Set(); for (const k of m.keys()) if (k.startsWith(pre)) out.add(k.slice(pre.length).split("/")[0]); return [...out].sort(); };
  return {
    bytes, text: (p) => new TextDecoder("utf-8", { fatal: true }).decode(bytes(p)), size: (p) => bytes(p).length,
    exists: (p) => m.has(key(p)) || [...m.keys()].some((k) => k.startsWith(key(p) + "/")) || key(p) === "",
    isDir: (p) => key(p) === "" || ([...m.keys()].some((k) => k.startsWith(key(p) + "/"))),
    list: (d) => dirs(d),
  };
}

const sha3 = (buf) => sha3Hex(buf);
const jcsStr = (o) => {
  if (Array.isArray(o)) return "[" + o.map(jcsStr).join(",") + "]";
  if (o && typeof o === "object") return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}";
  return JSON.stringify(o);
};
const jcs = (o) => utf8(jcsStr(o));
// eslint-disable-next-line no-control-regex
// B2: C0 and C1 controls, bidi overrides/isolates, zero-width space and marks, word joiner, BOM, tag characters, unassigned code points (ZWNJ/ZWJ stay: Persian needs them)
const CTRL = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}\p{Cn}]/u;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9]{4,6}(?:\/[rtfchp][0-9]{2,3}(?:\/w[0-9]{2,4})?)?$/;
const RANKV = { public: 0, plan: 1, private: 2 };

// ---- a small JSON Schema (2020-12) checker for the keywords the format's schemas use
export function validate(schema, value, root = schema, path = "") {
  const errs = [];
  const err = (m) => errs.push(`${path || "/"}: ${m}`);
  if (schema.$ref) {
    const name = schema.$ref.replace(/^#\/\$defs\//, "");
    const target = root.$defs?.[name];
    if (!target) { err(`unknown $ref ${schema.$ref}`); return errs; }
    return validate(target, value, root, path);
  }
  if ("const" in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) err(`must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) err(`must be one of ${JSON.stringify(schema.enum)}`);
  if (schema.type) {
    const types = [].concat(schema.type);
    const t = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
    const ok = types.some((x) => x === t || (x === "number" && typeof value === "number") || (x === "integer" && Number.isInteger(value)));
    if (!ok) { err(`must be ${types.join(" or ")}`); return errs; }
  }
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) err(`does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && [...value].length < schema.minLength) err(`shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) err(`longer than ${schema.maxLength}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) err(`below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) err(`above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) err(`fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) err(`more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errs.push(...validate(schema.items, v, root, `${path}/${i}`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const k of schema.required || []) if (!(k in value)) err(`lacks "${k}"`);
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errs.push(...validate(props[k], v, root, `${path}/${k}`));
      else if (schema.additionalProperties === false) err(`has unknown field "${k}"`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") errs.push(...validate(schema.additionalProperties, v, root, `${path}/${k}`));
    }
  }
  if (schema.anyOf && !schema.anyOf.some((sub) => validate(sub, value, root, path).length === 0)) err("matches none of the allowed forms");
  if (schema.not && validate(schema.not, value, root, path).length === 0) err("is not allowed here");
  if (schema.if) {
    if (validate(schema.if, value, root, path).length === 0 && schema.then) errs.push(...validate(schema.then, value, root, path));
  }
  return errs;
}


export function checkFiles(V, S) {
  const R = [];
  const add = (rule, ok, what = "", piece = "") => R.push({ rule, ok: !!ok, what: ok ? "" : what, piece, note: "" });
  const info = (rule, note) => R.push({ rule, ok: true, what: "", piece: "", note });
  const val = (name, obj) => (S[name] ? validate(S[name], obj) : [`schema "${name}" not found`]);
  const P = (...a) => join(...a);
  const readJson = (p) => JSON.parse(V.text(p));
  const readJsonl = (p) => V.text(p).split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`${p}: line ${i + 1} is not JSON`); } });
  if (!V.exists(P("book.json"))) return [{ rule: "K1", ok: false, what: "book.json missing", piece: "" }];
  const book = readJson(P("book.json"));
  const coll = book.collection || "";
  // D1/D16 (C3): a well-formed ibf/<number> this checker does not know is UNKNOWN VERSION, never PASS. Known: v0.2 and v0.3.
  if (typeof book.format === "string" && /^ibf\/[0-9]/.test(book.format) && !["ibf/0.2", "ibf/0.3"].includes(book.format))
    return [{ rule: "K2", ok: false, what: `book.json: format "${book.format.slice(0, 20)}" is not a version this checker knows`, piece: "book.json", unknownVersion: true }];
  // Profile text-book/1: same format, no page images (profile draft 17 Dec 2026). Until the shipped schemas list it, the same
  // change is made in memory: book.schema accepts the profile, and the leaf schema loses `image` (leaf-text.schema.json if present).
  const isText = book.profile === "text-book/1";
  if (isText) {
    if (S.book?.properties?.profile?.const === "page-image-book/1") S.book = { ...S.book, properties: { ...S.book.properties, profile: { enum: ["page-image-book/1", "text-book/1"] } } };
    if (!S["leaf-text"] && S.leaf) {
      const { image, width, height, ...props } = S.leaf.properties;
      S["leaf-text"] = { ...S.leaf, required: S.leaf.required.filter((k) => k !== "image"), properties: props };
    }
  }
  let e = val("book", book);
  add("K2", !e.length, "book.json: " + e.slice(0, 3).join("; "), "book.json");

  // pieces
  const leaves = {}, lines = {}, words = {}, ids = new Set();
  const pdir = P(book.files?.pieces || "pieces/");
  const files = V.exists(pdir) ? V.list(pdir).filter((f) => f.endsWith(".jsonl")).sort() : [];
  add("K1", files.length, "no pieces/*.jsonl files");
  let textOk = true;
  for (const f of files) {
    const n = f.slice(0, -6);
    for (const r of readJsonl(join(pdir, f))) {
      const er = val(r.kind === "leaf" ? (isText ? "leaf-text" : "leaf") : "line", r);
      add("K2", !er.length, er.slice(0, 2).join("; "), r.id || f);
      const rid = r.id || "";
      if (!ID_RE.test(rid)) add("K4", false, "id does not match the grammar exactly (no trailing characters)", rid);
      if (ids.has(rid)) add("K4", false, "duplicate id", rid);
      ids.add(rid);
      if (!rid.startsWith(coll + "/")) add("K4", false, `id not in collection ${coll}`, rid);
      if (r.kind === "leaf") { leaves[rid] = r; add("K4", rid.split("/")[1] === n, "leaf id does not match file name", rid); }
      else if (r.kind === "line") {
        lines[rid] = r;
        for (const t of [r.text ?? "", ...(r.words || []).map((w) => w.text ?? "")]) {
          if (t !== t.normalize("NFC") || CTRL.test(t)) { add("K3", false, "text not NFC, or has a control, bidi-override, zero-width, tag or unassigned character (B2)", rid); textOk = false; }
        }
        for (const w of r.words || []) {
          words[w.id] = w;
          if (!String(w.id).startsWith(rid + "/")) add("K4", false, "word id not under its line", w.id);
        }
        if (r.words?.length && r.words.map((w) => w.text).join(" ") !== r.text) add("K3", false, "line text is not its words joined by one space", rid);
      }
    }
  }
  if (textOk) info("K3", "all text NFC, no control characters");
  for (const lid of Object.keys(lines)) if (!(lid.split("/").slice(0, 2).join("/") in leaves)) add("K4", false, "line whose leaf is absent", lid);
  const dw = book.digit_width;
  if (dw) add("K4", Object.keys(leaves).every((i) => i.split("/")[1].length === dw.leaf) && Object.keys(lines).every((i) => i.split("/")[2].length - 1 === dw.line), "digit width not fixed or not as declared in book.json");
  info("K4", `id grammar checked for ${Object.keys(leaves).length} leaves, ${Object.keys(lines).length} lines, ${Object.keys(words).length} words`);
  const c = book.counts || {};
  add("K5", !Object.keys(c).length || ((c.leaves ?? Object.keys(leaves).length) === Object.keys(leaves).length && (c.lines ?? Object.keys(lines).length) === Object.keys(lines).length && (c.words ?? Object.keys(words).length) === Object.keys(words).length), "counts in book.json do not match the pieces");

  // layers
  const anchors = new Set([...Object.keys(leaves), ...Object.keys(lines), ...Object.keys(words)]);
  const bvis = book.visibility ?? "private";
  const pvis = {};
  for (const [i, r] of [...Object.entries(leaves), ...Object.entries(lines)]) pvis[i] = r.visibility ?? bvis;
  for (const i of Object.keys(words)) pvis[i] = pvis[i.split("/").slice(0, 3).join("/")] ?? bvis;
  const anchorFloor = (anc) => Math.max(0, ...(anc || []).map((a) => RANKV[pvis[a] ?? pvis[a.split("/").slice(0, 3).join("/")] ?? bvis]));
  const layerVis = {};
  // v0.3 applies B2 (and NFC) to every sealed string, layer values included. v0.2 does not, so here it is a NOTE (never a FAIL) that counts them.
  let b2Values = 0, b2Example = "";
  const scanB2 = (v, id) => { if (typeof v === "string") { if (/[\u0000-\u0008\u000a-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u.test(v) || v !== v.normalize("NFC")) { b2Values++; if (!b2Example) b2Example = id; } } else if (Array.isArray(v)) v.forEach((x) => scanB2(x, id)); else if (v && typeof v === "object") Object.values(v).forEach((x) => scanB2(x, id)); };
  for (const L of book.layers || []) {
    layerVis[L.name] = L.visibility;
    const lp = P(L.file);
    if (!V.exists(lp)) { add("K6", false, "layer file missing", L.file); continue; }
    if (book.visibility === "public" && L.visibility !== "public") add("K6", false, "non-public layer in a public export (rule L2)", L.name);
    for (const r of readJsonl(lp)) {
      const er = val("layer-record", r);
      add("K6", !er.length, er.slice(0, 2).join("; "), r.id || "");
      scanB2(r.value, r.id || ""); scanB2(r.sources, r.id || "");
      for (const a of r.anchors || []) if (!anchors.has(a)) add("K6", false, "anchor does not exist: " + a, r.id || "");
      if (r.layer !== L.name) add("K6", false, "record layer name differs from file layer", r.id || "");
      if ((RANKV[r.visibility ?? "private"] ?? 2) < RANKV[L.visibility]) add("K6", false, "record is more public than its layer (Y5)", r.id || "");
      if ((RANKV[r.visibility ?? "private"] ?? 2) < anchorFloor(r.anchors)) add("K6", false, "record is more public than the least public piece it is anchored on (Y9)", r.id || "");
    }
  }
  if (b2Values) R.unshift({ rule: "K3", ok: true, what: "", piece: "", note: `${b2Values} layer value(s) hold a control character (a newline, for example) or are not NFC (first: ${b2Example}). v0.2 allows it; v0.3 sealing refuses it.` });
  // text_basis: a live correction's `before` must occur in the anchored line's text when the book is as-printed, its `after` when corrected
  const basis = book.text_basis;
  const key = basis === "as-printed" ? "before" : "after";
  for (const L of book.layers || []) {
    const lp = P(L.file);
    if (!V.exists(lp)) continue;
    for (const r of readJsonl(lp)) {
      if (r.kind === "correction" && r.value && typeof r.value === "object" && r.status === "live") {
        for (const a of r.anchors || []) if (lines[a] && typeof r.value[key] === "string" && !lines[a].text.includes(r.value[key])) add("K6", false, `correction ${key} not found in the line text (text_basis=${basis})`, r.id || "");
      }
    }
  }
  info("K6", "layers checked");

  // lexicon entities: schema, duplicate ids, nothing non-public in a public export
  const lx = P(book.files?.lexicon || "lexicon/entities.jsonl");
  if (V.exists(lx)) {
    const seenE = new Set();
    for (const r of readJsonl(lx)) {
      const er = val("entity", r);
      add("K2", !er.length, er.slice(0, 2).join("; "), r.id || "entity");
      if (seenE.has(r.id)) add("K4", false, "duplicate entity id", r.id);
      seenE.add(r.id);
      if (book.visibility === "public" && (r.visibility ?? "public") !== "public") add("K11", false, "non-public entity in a public export", r.id || "");
    }
  }

  // images
  const ip = P(book.files?.images || "images.json");
  if (isText) {
    // text-book/1: B7t. No images.json, no media, no `image`/`width`/`height`/`box` on a leaf; K1 and K7 are inverted.
    add("K1", !V.exists(P("images.json")) && !V.exists(P("media")) && !book.files?.images, "text-book/1 must not have images.json, media/ or files.images");
    const bad = Object.values(leaves).filter((l) => "image" in l || "width" in l || "height" in l || "box" in l).map((l) => l.id);
    add("K7", !bad.length, `text-book/1 leaf carries image data (B7t): ${bad.slice(0, 5).join(", ")}`);
    add("K7", !V.exists(ip), "text-book/1 must not have an images file");
  } else if (V.exists(ip)) {
    const im = readJson(ip);
    e = val("images", im);
    add("K7", !e.length, e.slice(0, 2).join("; "), "images.json");
    const have = new Set(Object.keys(im.leaves || {}));
    const miss = Object.keys(leaves).map((l) => l.split("/")[1]).filter((n) => !have.has(n));
    add("K7", !miss.length, `leaves without an image entry: ${miss.slice(0, 5).join(", ")}`);
  } else add("K7", false, "images.json missing");

  // search chunks
  const entVis = {};
  const lxp = P(book.files?.lexicon || "lexicon/entities.jsonl");
  if (V.exists(lxp)) for (const e2 of readJsonl(lxp)) entVis[e2.id] = e2.visibility ?? "public";
  const sp = P(book.files?.search_chunks || "search/chunks.jsonl");
  if (V.exists(sp)) {
    const rank = { public: 0, plan: 1, private: 2 };
    for (const r of readJsonl(sp)) {
      const er = val("search-chunk", r);
      add("K8", !er.length, er.slice(0, 2).join("; "), r.id || "");
      for (const a of r.anchors || []) if (!anchors.has(a)) add("K8", false, "chunk anchor does not exist: " + a, r.id || "");
      let lv;
      if (r.layer === "lexicon") {
        lv = entVis[r.entity];
        if (lv === undefined) { add("K8", false, "lexicon chunk names an entity that is not in lexicon/entities.jsonl", r.id || ""); continue; }
      } else lv = layerVis[r.layer] ?? (r.layer === "base" ? "public" : "private");
      if (rank[r.visibility ?? "private"] < rank[lv]) add("K8", false, "chunk is more public than its layer (rule S17/S19)", r.id || "");
      if (r.layer !== "lexicon" && rank[r.visibility ?? "private"] < anchorFloor(r.anchors)) add("K8", false, "chunk is more public than the least public piece it is anchored on (Y9, Q4)", r.id || "");
    }
    const mp = P(book.files?.embeddings_manifest || "search/embeddings-manifest.json");
    if (V.exists(mp)) {
      const m = readJson(mp);
      e = val("embeddings-manifest", m);
      add("K8", !e.length, e.slice(0, 2).join("; "), "embeddings-manifest.json");
      add("K8", m.chunks_hash === sha3(V.bytes(sp)), "embeddings manifest chunks_hash does not match chunks.jsonl");
    }
  }
  info("K8", "search chunks checked");

  // seal
  const sd = P(book.files?.seal || "seal/");
  const mf = join(sd, "manifest.json");
  if (V.exists(mf)) {
    const man = readJson(mf);
    e = val("seal-manifest", man);
    add("K9", !e.length, e.slice(0, 2).join("; "), "seal/manifest.json");
    const pub = man.public || [];
    const idsPub = pub.map((p) => p.id);
    add("K9", JSON.stringify(idsPub) === JSON.stringify([...idsPub].sort()) && new Set(idsPub).size === idsPub.length, "manifest ids not sorted/unique");
    add("K9", man.count === pub.length + (man.gated || []).length, "manifest count does not match entries");
    for (const p of pub) {
      let piece;
      if (leaves[p.id]) {
        const l = leaves[p.id];
        piece = isText ? { id: p.id, kind: "leaf", printed_page: l.printed_page } : { id: p.id, kind: "leaf", printed_page: l.printed_page, image: { media_type: l.image.media_type, sha3_384: l.image.sha3_384, bytes: l.image.bytes, source_sha256: l.image.source_sha256 ?? "" } };
      } else if (lines[p.id]) {
        const l = lines[p.id];
        piece = { id: p.id, kind: "line", zone: l.zone, text: l.text };
      } else { add("K9", false, "sealed id not in pieces", p.id); continue; }
      add("K9", sha3(cat(utf8("IBF_PIECE_v1"), jcs(piece))) === p.h, "piece hash mismatch", p.id);
    }
    const rp = join(sd, "release.json");
    if (V.exists(rp)) for (const need of ["release.sig", "publisher-key.json"]) { const q = join(sd, need); add("K9", V.exists(q) && V.size(q) > 0, "sealed release has no " + need + " (signatures are verified by the sealing tool)", need); }
    if (V.exists(rp)) {
      const rel = readJson(rp);
      e = val("seal-release", rel);
      add("K9", !e.length, e.slice(0, 2).join("; "), "seal/release.json");
      add("K9", rel.manifest_hash === sha3(cat(utf8("IBF_MANIFEST_v1"), jcs(man))) && rel.count === man.count, "release payload does not match the manifest");
    }
    info("K9", "seal manifest checked (the release root needs Merkle v2: the sealing tool's code, not redone here)");
    const edir = join(sd, "editions");
    for (const f of V.exists(edir) ? V.list(edir).filter((x) => x.endsWith(".json")) : []) {
      const ed = readJson(join(edir, f));
      e = val("ibf-edition", ed);
      add("K10", !e.length, e.slice(0, 2).join("; "), f);
      if (ed.isbn) {
        const d = ed.isbn;
        const sum = [...d.slice(0, 12)].reduce((a, x, i) => a + Number(x) * (i % 2 === 0 ? 1 : 3), 0);
        add("K10", (10 - (sum % 10)) % 10 === Number(d[12]), "ISBN check digit wrong", f);
        add("K10", !!ed.sealed_release, "ISBN on an edition with no sealed_release", f);
      }
      add("K10", !ed.edition_id || ed.edition_id.startsWith(coll + "."), "edition_id not in this collection", f);
      add("K10", f.slice(0, -5) === ed.edition_id, "edition file name must be <edition_id>.json (got " + f + ")", f);
      if (ed.sealed_release) {
        const sig = join(edir, f.slice(0, -5) + ".sig");
        add("K10", V.exists(sig) && V.size(sig) > 0, "sealed edition has no " + f.slice(0, -5) + ".sig beside it (the signature itself is verified by the sealing tool)", f);
      }
    }
  }

  // K11
  if (book.visibility === "public") {
    let bad = 0;
    const walk = (d) => V.list(d).flatMap((n) => { const p = join(d, n); return V.isDir(p) ? walk(p) : [p]; });
    for (const f of walk("").filter((x) => x.endsWith(".jsonl"))) {
      for (const r of readJsonl(f)) if ((r.visibility ?? "public") !== "public") { add("K11", false, "non-public record in a public export", r.id || f.split("/").pop()); bad++; }
    }
    if (V.exists(ip)) for (const [k, v] of Object.entries(readJson(ip).leaves || {})) if ((v.visibility ?? "public") !== "public") { add("K11", false, "non-public image in a public export", k); bad++; }
    if (!bad) info("K11", "nothing non-public in this public export");
  }
  return R;
}

export function summary(results) {
  const rules = [...new Set(results.map((r) => r.rule))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  return rules.map((rule) => {
    const rr = results.filter((r) => r.rule === rule);
    const fails = rr.filter((r) => !r.ok);
    return { rule, status: fails.length ? "FAIL" : "PASS", what: fails.length ? "" : rr.find((r) => r.note)?.note || "", fails: fails.map((f) => ({ message: f.what, piece: f.piece })) };
  });
}

export function report(results) {
  return summary(results).flatMap((s) => (s.status === "PASS" ? [`PASS ${s.rule}${s.what ? ": " + s.what : ""}`] : s.fails.map((f) => `FAIL ${s.rule}: ${f.message}${f.piece ? " [" + f.piece + "]" : ""}`))).join("\n");
}
