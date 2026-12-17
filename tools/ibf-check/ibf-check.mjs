#!/usr/bin/env node
// IBF package checker, v0.2 rules K1..K11, plus K12 (signature) only through the sealer, never re-done here. Apache-2.0.
// Reads a book package folder and the JSON Schemas of the format. Offline, no dependencies.
//   node tools/ibf-check/ibf-check.mjs <package-dir> [--schemas <dir>] [--key-history <file>] [--json]
//   exit 0 = every rule PASS, 1 = any FAIL, 2 = the package cannot be read
// Schemas: --schemas <dir>, else env IBF_SCHEMAS, else spec/schemas in this repo.
// Rules (REQUIREMENTS section 11): K1 layout; K2 schemas; K3 NFC text + line = words joined by one space; K4 id grammar/unique/parents/width;
// K5 counts; K6 layers (valid, anchors exist, no non-public layer in a public export); K7 images; K8 search chunks; K9 seal manifest piece hashes;
// K10 edition record + ISBN; K11 a public export holds nothing non-public. (K12, the anchor path and signature, is the sealing tool's.)
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, basename, resolve, relative, delimiter, isAbsolute } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const DEFAULT_SCHEMAS = fileURLToPath(new URL("../../spec/schemas", import.meta.url)); // the schemas that ship in this repo
const sha3 = (buf) => createHash("sha3-384").update(buf).digest("hex");
const jcsStr = (o) => {
  if (Array.isArray(o)) return "[" + o.map(jcsStr).join(",") + "]";
  if (o && typeof o === "object") return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}";
  return JSON.stringify(o);
};
const jcs = (o) => Buffer.from(jcsStr(o), "utf8");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const readJsonl = (p) => readFileSync(p, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => {
  try { return JSON.parse(l); } catch { throw new Error(`${p}: line ${i + 1} is not JSON`); }
});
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

export function loadSchemas(dir) {
  const out = {};
  for (const f of readdirSync(dir)) if (f.endsWith(".schema.json")) out[f.slice(0, -12)] = readJson(join(dir, f));
  return out;
}

export function check(pkg, schemaDir = process.env.IBF_SCHEMAS || DEFAULT_SCHEMAS) {
  const R = [];
  const add = (rule, ok, what = "", piece = "") => R.push({ rule, ok: !!ok, what: ok ? "" : what, piece, note: "" });
  const info = (rule, note) => R.push({ rule, ok: true, what: "", piece: "", note });
  const S = loadSchemas(schemaDir);
  const val = (name, obj) => (S[name] ? validate(S[name], obj) : [`schema "${name}" not found in ${schemaDir}`]);
  const P = (...a) => join(pkg, ...a);
  if (!existsSync(P("book.json"))) return [{ rule: "K1", ok: false, what: "book.json missing", piece: "" }];
  const book = readJson(P("book.json"));
  const coll = book.collection || "";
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
  const files = existsSync(pdir) ? readdirSync(pdir).filter((f) => f.endsWith(".jsonl")).sort() : [];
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
  for (const L of book.layers || []) {
    layerVis[L.name] = L.visibility;
    const lp = P(L.file);
    if (!existsSync(lp)) { add("K6", false, "layer file missing", L.file); continue; }
    if (book.visibility === "public" && L.visibility !== "public") add("K6", false, "non-public layer in a public export (rule L2)", L.name);
    for (const r of readJsonl(lp)) {
      const er = val("layer-record", r);
      add("K6", !er.length, er.slice(0, 2).join("; "), r.id || "");
      for (const a of r.anchors || []) if (!anchors.has(a)) add("K6", false, "anchor does not exist: " + a, r.id || "");
      if (r.layer !== L.name) add("K6", false, "record layer name differs from file layer", r.id || "");
      if ((RANKV[r.visibility ?? "private"] ?? 2) < RANKV[L.visibility]) add("K6", false, "record is more public than its layer (Y5)", r.id || "");
      if ((RANKV[r.visibility ?? "private"] ?? 2) < anchorFloor(r.anchors)) add("K6", false, "record is more public than the least public piece it is anchored on (Y9)", r.id || "");
    }
  }
  // text_basis: a live correction's `before` must occur in the anchored line's text when the book is as-printed, its `after` when corrected
  const basis = book.text_basis;
  const key = basis === "as-printed" ? "before" : "after";
  for (const L of book.layers || []) {
    const lp = P(L.file);
    if (!existsSync(lp)) continue;
    for (const r of readJsonl(lp)) {
      if (r.kind === "correction" && r.value && typeof r.value === "object" && r.status === "live") {
        for (const a of r.anchors || []) if (lines[a] && typeof r.value[key] === "string" && !lines[a].text.includes(r.value[key])) add("K6", false, `correction ${key} not found in the line text (text_basis=${basis})`, r.id || "");
      }
    }
  }
  info("K6", "layers checked");

  // lexicon entities: schema, duplicate ids, nothing non-public in a public export
  const lx = P(book.files?.lexicon || "lexicon/entities.jsonl");
  if (existsSync(lx)) {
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
    add("K1", !existsSync(P("images.json")) && !existsSync(P("media")) && !book.files?.images, "text-book/1 must not have images.json, media/ or files.images");
    const bad = Object.values(leaves).filter((l) => "image" in l || "width" in l || "height" in l || "box" in l).map((l) => l.id);
    add("K7", !bad.length, `text-book/1 leaf carries image data (B7t): ${bad.slice(0, 5).join(", ")}`);
    add("K7", !existsSync(ip), "text-book/1 must not have an images file");
  } else if (existsSync(ip)) {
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
  if (existsSync(lxp)) for (const e2 of readJsonl(lxp)) entVis[e2.id] = e2.visibility ?? "public";
  const sp = P(book.files?.search_chunks || "search/chunks.jsonl");
  if (existsSync(sp)) {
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
    if (existsSync(mp)) {
      const m = readJson(mp);
      e = val("embeddings-manifest", m);
      add("K8", !e.length, e.slice(0, 2).join("; "), "embeddings-manifest.json");
      add("K8", m.chunks_hash === sha3(readFileSync(sp)), "embeddings manifest chunks_hash does not match chunks.jsonl");
    }
  }
  info("K8", "search chunks checked");

  // seal
  const sd = P(book.files?.seal || "seal/");
  const mf = join(sd, "manifest.json");
  if (existsSync(mf)) {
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
      add("K9", sha3(Buffer.concat([Buffer.from("IBF_PIECE_v1"), jcs(piece)])) === p.h, "piece hash mismatch", p.id);
    }
    const rp = join(sd, "release.json");
    if (existsSync(rp)) for (const need of ["release.sig", "publisher-key.json"]) { const q = join(sd, need); add("K9", existsSync(q) && statSync(q).size > 0, "sealed release has no " + need + " (signatures are verified by the sealing tool)", need); }
    if (existsSync(rp)) {
      const rel = readJson(rp);
      e = val("seal-release", rel);
      add("K9", !e.length, e.slice(0, 2).join("; "), "seal/release.json");
      add("K9", rel.manifest_hash === sha3(Buffer.concat([Buffer.from("IBF_MANIFEST_v1"), jcs(man)])) && rel.count === man.count, "release payload does not match the manifest");
    }
    info("K9", "seal manifest checked (the release root needs Merkle v2: the sealing tool's code, not redone here)");
    const edir = join(sd, "editions");
    for (const f of existsSync(edir) ? readdirSync(edir).filter((x) => x.endsWith(".json")) : []) {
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
        add("K10", existsSync(sig) && statSync(sig).size > 0, "sealed edition has no " + f.slice(0, -5) + ".sig beside it (the signature itself is verified by the sealing tool)", f);
      }
    }
  }

  // K11
  if (book.visibility === "public") {
    let bad = 0;
    const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    for (const f of walk(pkg).filter((x) => x.endsWith(".jsonl"))) {
      for (const r of readJsonl(f)) if ((r.visibility ?? "public") !== "public") { add("K11", false, "non-public record in a public export", r.id || basename(f)); bad++; }
    }
    if (existsSync(ip)) for (const [k, v] of Object.entries(readJson(ip).leaves || {})) if ((v.visibility ?? "public") !== "public") { add("K11", false, "non-public image in a public export", k); bad++; }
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

// K12: the signature. The checker never does the crypto: it may call the sealer (`ibf-seal verify <pkg> --key-history <file>`) when the
// binary is on PATH and the reader passed a key-history file from OUTSIDE the package (the trust root is pinned by the reader, spec X8).
// Exit codes of the sealer: 0 = verified, 3 = not proven, anything else = error. No binary or no key = SKIPPED (never PASS).
export function findOnPath(name, env = process.env) {
  const exts = process.platform === "win32" ? (env.PATHEXT || ".EXE;.CMD;.BAT").split(";").concat("") : [""];
  for (const d of (env.PATH || env.Path || "").split(delimiter).filter(Boolean))
    for (const e of exts) { const f = join(d, name + e); if (existsSync(f) && statSync(f).isFile()) return f; }
  return null;
}
export function k12(pkg, { keyHistory, env = process.env } = {}) {
  if (!existsSync(join(pkg, "seal"))) return null; // no seal folder at all: nothing to prove
  // a seal folder that lost its release payload or signature is a STRIPPED seal, never an unsealed book
  const missing = ["release.json", "release.sig"].filter((f) => !existsSync(join(pkg, "seal", f)));
  if (missing.length) return { status: "NOT PROVEN", message: "K12 NOT PROVEN: seal incomplete: " + missing.join("/") + " missing" };
  if (!keyHistory) return { status: "SKIPPED", message: "K12 SKIPPED: signature not checked (no --key-history given)" };
  const rel = relative(resolve(pkg), resolve(keyHistory));
  if (!rel.startsWith("..") && !isAbsolute(rel)) return { status: "NOT PROVEN", message: "K12 NOT PROVEN: the key history is inside the package; the trust root must come from outside it" };
  if (!existsSync(keyHistory)) return { status: "ERROR", message: "K12 ERROR: key-history file not found: " + keyHistory };
  const bin = findOnPath("ibf-seal", env);
  if (!bin) return { status: "SKIPPED", message: "K12 SKIPPED: signature not checked (ibf-seal not found on PATH)" };
  const r = spawnSync(bin, ["verify", pkg, "--key-history", keyHistory], { encoding: "utf8", env, shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(bin) });
  if (r.error) return { status: "ERROR", message: "K12 ERROR: " + r.error.message };
  if (r.status === 0) return { status: "PASS", message: "K12 PASS (seal verified)" };
  if (r.status === 3) return { status: "NOT PROVEN", message: "K12 NOT PROVEN" };
  return { status: "ERROR", message: "K12 ERROR: ibf-seal exited " + r.status };
}

if (process.argv[1] && process.argv[1].endsWith("ibf-check.mjs")) {
  const a = process.argv.slice(2);
  const si = a.indexOf("--schemas");
  const schemas = si >= 0 ? a[si + 1] : undefined;
  const ki = a.indexOf("--key-history");
  const keyHistory = ki >= 0 ? a[ki + 1] : undefined;
  const dir = a.find((x, i) => !x.startsWith("--") && (si < 0 || i !== si + 1) && (ki < 0 || i !== ki + 1));
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) { console.error("usage: node tools/ibf-check/ibf-check.mjs <package-dir> [--schemas <dir>] [--key-history <file>] [--json]"); process.exit(2); }
  let results;
  try { results = check(dir, schemas); } catch (e) { console.error(e.message); process.exit(2); }
  const sig = k12(dir, { keyHistory });
  console.log(a.includes("--json") ? JSON.stringify([...summary(results), ...(sig ? [{ rule: "K12", status: sig.status, message: sig.message }] : [])], null, 1) : report(results) + (sig ? "\n" + sig.message : ""));
  if (sig && sig.status !== "PASS") console.log("NOTE the book is NOT proven sealed until K12 says PASS: run `ibf-seal verify <package> --key-history <your pinned key file>`.");
  process.exit(results.some((r) => !r.ok) || (sig && (sig.status === "NOT PROVEN" || sig.status === "ERROR")) ? 1 : 0);
}
