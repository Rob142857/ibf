// K13 part 1: the v0.3 sealed forms (spec rev 2, 1.1 to 1.6). Good pieces pass; each broken one fails for the stated reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkForm, checkIdWidths, checkCH1, idError, unicodeNote } from "../forms2.mjs";

const h = "ab".repeat(48), C = "ani-1913";
const good = {
  leaf: { id: C + "/0016", kind: "leaf", printed_page: "16", image: { media_type: "image/webp", sha3_384: h, bytes: 1234, source_sha256: "" } },
  line: { id: C + "/0016/t01", kind: "line", zone: "t", text: "In the beginning", dir: "ltr", lang: "en" },
  book: { id: C + "/~book/facts", kind: "book", title: "Ani", authors: [{ role: "author", name: "E. A. Wallis Budge" }], licence: "CC0", profile: "page-image-book/1", text_basis: "as-printed", language: ["en"], cite_template: "", visibility: "public", zones_used: ["t"], lang: "en", dir: "ltr", translation_of: "" },
  layer: { id: C + "/~layer/corrections/c1", kind: "layer-record", layer: "corrections", rkind: "correction", anchors: [C + "/0016/t01"], value: { from: "teh", to: "the", n: 1, ok: true }, how_sure: "consensus", made_by: "a", checked_by: "b", sources: ["x"], licence: "CC0", visibility: "public", release: "r1", recipe: "", lang: "", dir: "" },
  range: { id: C + "/~range/ch01", kind: "range", label: "Chapter 1", type: "chapter", first: C + "/0016", last: C + "/0020", parent: "", lang: "en", dir: "ltr" },
  file: { id: C + "/~file/a-b", kind: "file", path: "extra/a.txt", sha3_384: h, bytes: 5 },
  blob: { id: C + "/~blob/map", kind: "blob", media_type: "image/png", bytes: 5, sha3_384: h, role: "figure", description: "A map", licence: "CC0", source: "x", anchors: [], lang: "en", dir: "ltr", text_exact: false },
  aidx: { id: C + "/~aidx/0016", kind: "aidx", anchor: C + "/0016", records: [C + "/~layer/corrections/c1", C + "/~layer/corrections/c2"] },
};
const opts = { collection: C, profile: "page-image-book/1" };
const fails = (p, o = opts) => checkForm(p, o).errors.join(" | ");
const mut = (k, f) => { const p = structuredClone(good[k]); f(p); return p; };

test("K13 forms: every good piece passes", () => { for (const [k, p] of Object.entries(good)) assert.deepEqual(checkForm(p, opts), { ok: true, errors: [] }, k); });

test("K13 forms: extra, missing and status fields fail (PV6, PV9)", () => {
  for (const k of Object.keys(good)) {
    assert.match(fails(mut(k, (p) => { p.extra = "x"; })), /extra: field is not in the sealed form/, k);
    assert.match(fails(mut(k, (p) => { p.status = "ok"; })), /status: no sealed form carries a status/, k);
    assert.match(fails(mut(k, (p) => { delete p.kind; })), /kind: missing|unknown kind/, k);
  }
  assert.match(fails(mut("line", (p) => { delete p.lang; })), /lang: missing/);
});

test("K13 forms: leaf image by profile; image fields", () => {
  assert.match(fails(mut("leaf", (p) => { delete p.image; })), /image: required/);
  assert.deepEqual(checkForm(mut("leaf", (p) => { delete p.image; }), { collection: C, profile: "text-book/1" }).ok, true);
  assert.match(fails(good.leaf, { collection: C, profile: "text-book/1" }), /image: must be absent/);
  assert.match(fails(mut("leaf", (p) => { p.image.media_type = "image/gif"; })), /media_type/);
  assert.match(fails(mut("leaf", (p) => { p.image.bytes = 0; })), /bytes/);
  assert.match(fails(mut("leaf", (p) => { p.image.source_sha256 = "zz"; })), /source_sha256/);
  assert.match(fails(mut("leaf", (p) => { p.image.sha3_384 = "AB"; })), /sha3_384/);
});

test("K13 forms: ids (I-c, I-e, I-f) and the collection", () => {
  assert.match(fails(mut("line", (p) => { p.id = "other-coll/0016/t01"; })), /not other-coll|not ani-1913|belongs to collection/);
  assert.match(fails(mut("line", (p) => { p.zone = "r"; })), /zone: must equal/);
  assert.match(fails(mut("layer", (p) => { p.id = C + "/~layer/corrections/cor:a"; })), /colon/);
  assert.match(fails(mut("layer", (p) => { p.id = C + "/~layer/other/c1"; })), /layer part of the id/);
  assert.match(fails(mut("blob", (p) => { p.id = C + "/~blob/con"; })), /reserved/);
  assert.match(fails(mut("book", (p) => { p.id = C + "/~book/other"; })), /book id is/);
  assert.match(fails(mut("blob", (p) => { p.id = C + "/~file/x"; })), /a blob id is/);
  assert.equal(idError(C + "/~zzz/x", C), "id has an unknown ~kind");
  assert.equal(idError(C + "/~blob/" + "a".repeat(97), C), "id local is longer than 96 characters");
  assert.equal(idError(C + "/~blob/a/b/c/d/e", C), "id local breaks I-f");
});

test("K13 forms: field rules (authors objects, enums, dir, lang, rkind other, value limits)", () => {
  assert.match(fails(mut("book", (p) => { p.authors = ["author: Budge"]; })), /authors/);
  assert.match(fails(mut("book", (p) => { p.authors = []; })), /authors/);
  assert.match(fails(mut("book", (p) => { p.text_basis = "guess"; })), /text_basis/);
  assert.match(fails(mut("book", (p) => { p.translation_of = "x"; })), /translation_of/);
  assert.match(fails(mut("line", (p) => { p.dir = "up"; })), /dir/);
  assert.match(fails(mut("line", (p) => { p.lang = "EN"; })), /lang/);
  assert.match(fails(mut("layer", (p) => { p.rkind = "other"; })), /other is not allowed/);
  assert.match(fails(mut("layer", (p) => { p.value = { a: null }; })), /null is not allowed/);
  assert.match(fails(mut("layer", (p) => { p.value = { a: 1.5 }; })), /not an integer/);
  assert.match(fails(mut("layer", (p) => { p.value = { a: "x".repeat(17000) }; })), /over 16,384/);
  assert.match(fails(mut("layer", (p) => { p.how_sure = "sure"; })), /how_sure/);
  assert.match(fails(mut("layer", (p) => { p.anchors = []; })), /anchors/);
  assert.match(fails(mut("range", (p) => { p.type = "page"; })), /type/);
  assert.match(fails(mut("file", (p) => { p.path = "../x"; })), /relative package path/);
  assert.match(fails(mut("aidx", (p) => { p.records.reverse(); })), /byte order/);
  assert.match(fails(mut("blob", (p) => { p.text_exact = "no"; })), /text_exact/);
});

test("K13 forms: characters (CH1, CH2, CH5)", () => {
  for (const [name, ch] of [["bidi override", "\u202e"], ["soft hyphen", "\u00ad"], ["line separator", "\u2028"], ["BOM", "\ufeff"], ["tag char", "\u{e0041}"], ["private use", "\ue000"], ["noncharacter", "\ufffe"], ["variation selector", "\ufe0f"], ["newline", "\n"], ["zero width space", "\u200b"], ["lone ZWJ", "\u200d"]])
    assert.ok(checkCH1("a" + ch + "b"), name);
  assert.ok(checkCH1("e\u0301"), "not NFC");
  assert.equal(checkCH1("caf\u00e9 \u4e2d\u6587 \u0645\u062b\u0646\u0648\u064a"), null);
  assert.equal(checkCH1("\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645"), null, "ZWNJ between Arabic letters is allowed");
  assert.match(fails(mut("line", (p) => { p.text = "a\u202eb"; })), /forbidden character U\+202E/);
  assert.match(fails(mut("book", (p) => { p.title = "T\u00ad"; })), /title.*U\+00AD/);
  assert.match(fails(mut("line", (p) => { p.text = "\u0645\u062b\u0646\u0648\u064a"; })), /right-to-left/);
  assert.equal(checkForm(mut("line", (p) => { p.text = "\u0645\u062b\u0646\u0648\u064a"; p.dir = "rtl"; p.lang = "fa"; }), opts).ok, true);
});

test("K13 forms: entity is not silently passed; unknown kinds fail", () => {
  assert.match(fails({ id: C + "/~entity/x", kind: "entity" }), /not implemented/);
  assert.match(fails({ id: C + "/0016", kind: "mystery" }), /unknown kind/);
  assert.match(fails("str"), /not an object/);
});

test("K13 widths (I-d)", () => {
  assert.equal(checkIdWidths([C + "/0016", C + "/0017", C + "/0016/t01", C + "/~blob/x"]).ok, true);
  assert.match(checkIdWidths([C + "/0016", C + "/00017"]).errors[0], /leaf numbers use mixed widths/);
  assert.match(checkIdWidths([C + "/0016/t01", C + "/0016/t002"]).errors[0], /line locals use mixed widths/);
});

const step = (o = {}) => ({ time: "2026-12-17T01:00:00Z", action: "scan", actor: { kind: "human", name: "operator", tool: "", tool_version: "" }, recipe: "", input_hash: "", output_hash: h, note: "", ...o });
const prov = (o = {}) => ({ id: C + "/~prov/p0016", kind: "provenance", anchors: [C + "/0016"], source: { ref: "Budge 1913", page: "16", scan_sha256: "" }, steps: [step(), step({ time: "2026-12-17T02:00:00Z", action: "ocr", actor: { kind: "machine", name: "ocr", tool: "x", tool_version: "1" }, recipe: "ocr-v1" })], changes: [{ anchor: C + "/0016/t01", before_h: "", after_h: h }], how_sure: "plausible", visibility: "public", ...o });

test("K13/K14 provenance form (section 3): good passes; shape, time order, recipes (PR1), anchors exist (K14), no status", () => {
  assert.deepEqual(checkForm(prov(), opts), { ok: true, errors: [] });
  assert.deepEqual(checkForm(prov({ changes: [] }), opts).ok, true, "empty changes allowed");
  assert.match(fails(prov({ status: "ok" })), /status: no sealed form carries/);
  assert.match(fails(prov({ steps: [] })), /steps/);
  assert.match(fails(prov({ steps: [step({ time: "2026-12-17T01:00:00.5Z" })] })), /real YYYY-MM-DDTHH:MM:SSZ/);
  assert.match(fails(prov({ steps: [step({ time: "2026-02-30T01:00:00Z" })] })), /real YYYY-MM-DDTHH:MM:SSZ/);
  assert.match(fails(prov({ steps: [step({ time: "2026-12-18T01:00:00Z" }), step()] })), /time order/);
  assert.match(fails(prov({ steps: [step({ action: "dream" })] })), /action/);
  assert.match(fails(prov({ steps: [step({ actor: { kind: "robot", name: "x", tool: "", tool_version: "" } })] })), /actor/);
  assert.match(fails(prov({ steps: [step({ note: undefined })] })), /keys must be exactly|recipe and note/);
  assert.match(fails(prov({ source: { ref: "", page: "", scan_sha256: "" } })), /source/);
  assert.match(fails(prov({ source: { ref: "x", page: "", scan_sha256: "abc" } })), /source/);
  assert.match(fails(prov({ changes: [{ anchor: C + "/0016", before_h: "x", after_h: h }] })), /changes/);
  // PR1: an ocr step by a machine needs a recipe, and with a recipe list it must be in it
  const noRecipe = prov({ steps: [step({ action: "ocr", actor: { kind: "ai", name: "m", tool: "", tool_version: "" }, recipe: "" })] });
  assert.match(fails(noRecipe), /must carry a recipe/);
  assert.match(checkForm(prov(), { ...opts, recipes: new Set(["other"]) }).errors.join(), /not in recipes.log/);
  assert.equal(checkForm(prov(), { ...opts, recipes: new Set(["ocr-v1"]) }).ok, true);
  // K14: anchors and change anchors must exist when the id set is given
  const ids = new Set([C + "/0016", C + "/0016/t01"]);
  assert.equal(checkForm(prov(), { ...opts, ids }).ok, true);
  assert.match(checkForm(prov({ anchors: [C + "/0099"] }), { ...opts, ids }).errors.join(), /anchors: .* is not a piece/);
  assert.match(checkForm(prov({ changes: [{ anchor: C + "/0099", before_h: "", after_h: h }] }), { ...opts, ids }).errors.join(), /changes: .* is not a piece/);
});

test("CH2: Persian ZWNJ between Arabic-script letters passes in a line; a stray one fails", () => {
  const fa = "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645";
  assert.equal(checkForm(mut("line", (p) => { p.text = fa; p.dir = "rtl"; p.lang = "fa"; }), opts).ok, true);
  assert.match(fails(mut("line", (p) => { p.text = "a\u200cb"; })), /U\+200C/);
});

test("CH3: the engine Unicode version is reported against the spec's 16.0", () => {
  assert.equal(unicodeNote("16.0").message, "");
  assert.match(unicodeNote("17.0").message, /engine has Unicode 17\.0.*spec names 16\.0/);
  assert.equal(unicodeNote("17.0").match, false);
});
