// K19: the attachment index with the media walkers (AT1 to AT4, AT9).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBlobs } from "../blobs2.mjs";
import { checkMedia } from "../media.mjs";
import { sha3Hex } from "../lib/crypto.mjs";

const C = "bk-one", te = new TextEncoder();
const files = { "attachments/t1.csv": te.encode("a,b\n1,+2\n"), "attachments/d1.json": te.encode('{"a":1}'), "attachments/ex.tsv": te.encode("x\ty\ne\u0301\t2\n") };
const ent = (file, media_type, o = {}) => ({ file, media_type, role: "table", description: "A table", licence: "CC0", source: "me", visibility: "public", anchors: [], lang: "", dir: "", text_exact: false, ...o });
const index = (blobs) => ({ collection: C, blobs });
const run = (blobs, o = {}) => checkBlobs(index(blobs), { collection: C, readBlob: (p) => files[p] ?? null, media_ruleset: "ibf-media/1", ...o });
const good = () => ({ t1: ent("attachments/t1.csv", "text/csv"), d1: ent("attachments/d1.json", "application/json", { role: "data" }) });
const err = (r) => r.errors.join(" | ");

test("K19: a good index passes, with hashes and the 'structure checked' label", () => {
  const r = run(good());
  assert.equal(r.ok, true, err(r));
  assert.equal(r.blobs.length, 2); assert.equal(r.blobs[0].walked, "structure checked");
  assert.equal(r.blobs[0].sha3_384, sha3Hex(files["attachments/t1.csv"]));
  assert.equal(r.ruleset.media_ruleset, "ibf-media/1");
});

test("K19: index shape, id, type, extension, role, description (AT1, AT2)", () => {
  assert.match(err(checkBlobs({ collection: C }, { collection: C })), /exactly collection and blobs/);
  assert.match(err(run({ "bad:id": ent("attachments/bad:id.csv", "text/csv") })), /colon/);
  assert.match(err(run({ t1: { ...good().t1, extra: 1 } })), /must hold exactly/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv; charset=utf-8") })), /not in the allow-table/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/html") })), /not allowed in v0.3/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "audio/mpeg") })), /not allowed in v0.3/);
  assert.match(err(run({ t1: ent("attachments/other.csv", "text/csv") })), /file must be attachments\/t1\.csv/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv", { role: "sound" }) })), /role must be one of/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv", { description: "" }) })), /description must be non-empty/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv", { description: "a\u202eb" }) })), /description:.*202E/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv", { text_exact: "yes" }) })), /text_exact must be true or false/);
});

test("K19: file bytes against the sealed blob pieces (size and hash)", () => {
  const h = sha3Hex(files["attachments/t1.csv"]);
  const sealed = (o = {}) => new Map([[`${C}/~blob/t1`, { bytes: files["attachments/t1.csv"].length, sha3_384: h, ...o }]]);
  const one = { t1: good().t1 };
  assert.equal(run(one, { sealed: sealed() }).ok, true);
  assert.match(err(run(one, { sealed: sealed({ sha3_384: "0".repeat(96) }) })), /SHA3-384 differs/);
  assert.match(err(run(one, { sealed: sealed({ bytes: 3 }) })), /size .* differs/);
  assert.match(err(run(one, { sealed: new Map() })), /no sealed blob piece/);
  assert.match(err(run({ t1: ent("attachments/t1.csv", "text/csv"), nope: ent("attachments/nope.csv", "text/csv") })), /missing/);
});

test("K19: AT4 text rules through the walker (+ numbers, < cells, text_exact)", () => {
  assert.equal(checkMedia("text/csv", te.encode("a,b\n1,+2\n")).ok, true, "+2 is a number");
  assert.equal(checkMedia("text/csv", te.encode("a,b\n1,=2\n")).ok, false);
  assert.match(checkMedia("text/csv", te.encode("a,b\n1,<b>\n")).why, /begins with </);
  const ex = (o) => run({ ex: ent("attachments/ex.tsv", "text/tab-separated-values", o) });
  assert.match(err(ex({ role: "data" })), /not NFC/, "non-NFC without text_exact fails");
  const r = ex({ role: "data", text_exact: true }); assert.equal(r.ok, true, err(r)); assert.match(r.blobs[0].walked, /NFC form; text_exact/);
  assert.match(err(ex({ role: "table", text_exact: true })), /text_exact is allowed only with role data/);
});

test("K19: classes and hosting (AT3, AT9, W7)", () => {
  const av = { v: ent("attachments/v.mp4", "video/mp4", { role: "video" }) };
  const hosted = run(av, { hosted: true });
  assert.equal(hosted.ok, true); assert.equal(hosted.incomplete, 1); assert.match(hosted.blobs[0].walked, /verify this blob offline/);
  assert.match(err(run(av, { classes: ["T"] })), /does not implement class V/);
  assert.match(err(run(av)), /missing/);
});
