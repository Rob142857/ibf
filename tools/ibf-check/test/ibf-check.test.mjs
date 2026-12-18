// Tests for the package checker (K1..K11). The good package is a copy of the format's own sample (one real Budge leaf, public domain);
// the broken ones change one thing each. Skipped when the sample or the schemas are not on this machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { check, summary, validate } from "../ibf-check.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const SAMPLE = join(ROOT, "examples/sample-book");
const SCHEMAS = join(ROOT, "spec/schemas");
const have = existsSync(SAMPLE) && existsSync(SCHEMAS);
const opts = { skip: have ? false : "format sample or schemas not on this machine" };

function pkg(mutate) {
  const dir = mkdtempSync(join(tmpdir(), "pkg-"));
  cpSync(SAMPLE, dir, { recursive: true });
  const rj = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const wj = (f, o) => writeFileSync(join(dir, f), JSON.stringify(o));
  const rl = (f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const wl = (f, rows) => writeFileSync(join(dir, f), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (mutate) mutate({ dir, rj, wj, rl, wl });
  return dir;
}
const run = (mutate) => {
  const d = pkg(mutate);
  try { return summary(check(d, SCHEMAS)); } finally { rmSync(d, { recursive: true, force: true }); }
};
const failed = (s) => s.filter((x) => x.status === "FAIL").map((x) => x.rule);
const piecesFile = (dir) => "pieces/" + readdirSync(join(dir, "pieces"))[0];

test("checker: the format's own sample passes K1..K11", opts, () => {
  const s = run();
  assert.deepEqual(failed(s), []);
  assert.equal(s.length, 11);
});

test("checker: unreadable folder exits 2, good package exits 0, bad exits 1", opts, () => {
  const cli = (a) => spawnSync(process.execPath, ["tools/ibf-check/ibf-check.mjs", ...a], { encoding: "utf8" });
  assert.equal(cli(["no-such-folder"]).status, 2);
  assert.equal(cli([SAMPLE, "--schemas", SCHEMAS]).status, 0);
  const d = pkg(({ dir }) => rmSync(join(dir, "images.json")));
  try { assert.equal(cli([d, "--schemas", SCHEMAS]).status, 1); } finally { rmSync(d, { recursive: true, force: true }); }
});

test("K1: no book.json, no images", opts, () => {
  const d = mkdtempSync(join(tmpdir(), "pkg-"));
  try { assert.deepEqual(failed(summary(check(d, SCHEMAS))), ["K1"]); } finally { rmSync(d, { recursive: true, force: true }); }
});

test("K2: a record that breaks its schema (unknown field, bad zone) is named", opts, () => {
  const s = run(({ dir, rl, wl }) => { const f = piecesFile(dir); const r = rl(f); r[1].zone = "z"; r[2].surprise = 1; wl(f, r); });
  assert.ok(failed(s).includes("K2"));
});

test("K3: text that is not NFC, and a line that is not its words joined by one space", opts, () => {
  assert.ok(failed(run(({ dir, rl, wl }) => { const f = piecesFile(dir); const r = rl(f); r[1].text = "A\u0307"; delete r[1].words; wl(f, r); })).includes("K3"));
  assert.ok(failed(run(({ dir, rl, wl }) => { const f = piecesFile(dir); const r = rl(f); const i = r.findIndex((x) => x.words?.length > 1); r[i].text = r[i].text + " extra"; wl(f, r); })).includes("K3"));
});

test("K4: duplicate id, foreign collection and line with no leaf", opts, () => {
  assert.ok(failed(run(({ dir, rl, wl }) => { const f = piecesFile(dir); const r = rl(f); r.push({ ...r[1] }); wl(f, r); })).includes("K4"));
  assert.ok(failed(run(({ dir, rl, wl }) => { const f = piecesFile(dir); const r = rl(f); r[1].id = r[1].id.replace(/^[^/]+/, "other-book"); delete r[1].words; wl(f, r); })).includes("K4"));
});

test("K5: counts in book.json that do not match", opts, () => {
  const s = run(({ rj, wj }) => { const b = rj("book.json"); b.counts = { leaves: 99, lines: 1, words: 1 }; wj("book.json", b); });
  assert.ok(failed(s).includes("K5") || failed(s).includes("K2"));
});

test("K6: an anchor that is not a piece", opts, () => {
  const s = run(({ dir, rl, wl }) => { const f = "layers/modern-names.jsonl"; const r = rl(f); r[0].anchors = ["ani-1913-v2/0999/t01"]; wl(f, r); });
  assert.ok(failed(s).includes("K6"));
});

test("K6/K11: a non-public layer inside a public export", opts, () => {
  const s = run(({ rj, wj }) => { const b = rj("book.json"); b.visibility = "public"; b.layers[0].visibility = "private"; wj("book.json", b); });
  assert.ok(failed(s).includes("K6"));
});

test("K7: a leaf with no image entry", opts, () => {
  const s = run(({ rj, wj }) => { const im = rj("images.json"); im.leaves = {}; wj("images.json", im); });
  assert.ok(failed(s).includes("K7") || failed(s).includes("K2"));
});

test("K8: chunks_hash that does not match the shipped chunks", opts, () => {
  const s = run(({ dir }) => writeFileSync(join(dir, "search/chunks.jsonl"), readFileSync(join(dir, "search/chunks.jsonl"), "utf8") + "\n"));
  assert.ok(failed(s).includes("K8"));
});

test("K9: a sealed piece whose text changed no longer matches its hash", opts, () => {
  const s = run(({ dir, rl, wl }) => {
    const f = piecesFile(dir); const r = rl(f);
    const i = r.findIndex((x) => x.kind === "line" && !x.words);
    const j = i >= 0 ? i : r.findIndex((x) => x.kind === "line");
    r[j].text = r[j].text + "x"; if (r[j].words) r[j].words[r[j].words.length - 1].text += "x";
    wl(f, r);
  });
  assert.ok(failed(s).includes("K9"));
});

test("K10: a wrong ISBN check digit and an ISBN with no sealed release", opts, () => {
  const s = run(({ dir, rj, wj }) => { const f = "seal/editions/ani-1913-v2.r1.json"; const e = rj(f); e.isbn = "9781064390681"; wj(f, e); });
  assert.ok(failed(s).includes("K10"));
});

test("K11: a non-public record in a public export", opts, () => {
  const s = run(({ rj, wj, rl, wl }) => {
    const b = rj("book.json"); b.visibility = "public"; wj("book.json", b);
    const r = rl("layers/modern-names.jsonl"); r[0].visibility = "private"; wl("layers/modern-names.jsonl", r);
  });
  assert.ok(failed(s).includes("K11") || failed(s).includes("K6"));
});

test("schema checker: the keywords the format uses behave", () => {
  const sc = { type: "object", additionalProperties: false, required: ["a"], properties: { a: { type: "string", pattern: "^x+$", maxLength: 3 }, b: { enum: [1, 2] }, c: { type: "array", minItems: 1, items: { type: "integer", minimum: 0 } } } };
  assert.deepEqual(validate(sc, { a: "xx", b: 1, c: [0] }), []);
  assert.ok(validate(sc, {}).some((m) => m.includes('lacks "a"')));
  assert.ok(validate(sc, { a: "y" }).length);
  assert.ok(validate(sc, { a: "xxxx" }).length);
  assert.ok(validate(sc, { a: "x", z: 1 }).some((m) => m.includes("unknown field")));
  assert.ok(validate(sc, { a: "x", c: [] }).length && validate(sc, { a: "x", c: [-1] }).length);
});

test("D1/D16/D2: ibf/0.3 is accepted, an unknown ibf/9 is UNKNOWN VERSION exit 4, NOT PROVEN exits 3", opts, async () => {
  const { overall } = await import("../result.mjs");
  assert.deepEqual(overall([{ rule: "K2", ok: true }], null), { result: "PASS", exit: 0 });
  assert.deepEqual(overall([{ rule: "K2", ok: true }], { status: "SKIPPED" }), { result: "PASS (PARTIAL)", exit: 0 });
  assert.deepEqual(overall([{ rule: "K2", ok: true }], { status: "NOT PROVEN" }), { result: "NOT PROVEN", exit: 3 });
  assert.deepEqual(overall([{ rule: "K2", ok: false }], { status: "NOT PROVEN" }), { result: "FAILED", exit: 1 });
  assert.deepEqual(overall([{ rule: "K2", ok: false, unknownVersion: true }], null), { result: "UNKNOWN VERSION", exit: 4 });
  const cli = (a) => spawnSync(process.execPath, ["tools/ibf-check/ibf-check.mjs", ...a], { encoding: "utf8" });
  for (const [fmt, code] of [["ibf/0.3", null], ["ibf/9.0", 4]]) {
    const d = mkdtempSync(join(tmpdir(), "ibf-fmt-")); cpSync(SAMPLE, d, { recursive: true });
    const b = JSON.parse(readFileSync(join(d, "book.json"), "utf8")); b.format = fmt; writeFileSync(join(d, "book.json"), JSON.stringify(b, null, 1));
    try { const r = cli([d, "--schemas", SCHEMAS]); if (code) { assert.equal(r.status, code); assert.match(r.stdout, /RESULT: UNKNOWN VERSION/); } else assert.doesNotMatch(r.stdout, /FAIL K2/); } finally { rmSync(d, { recursive: true, force: true }); }
  }
});

test("D6/D8/D9/D17 schemas: release/2 has the ED1 fields, changes has no removed, /2 ids follow I-f, times are strict", opts, async () => {
  const { loadSchemas } = await import("../ibf-check.mjs");
  const S = loadSchemas(SCHEMAS), h = "a".repeat(96);
  const rel = { format: "ibf-release/2", publisher: "p", collection: "ani-1913", release: "r1", edition_id: "ani-1913.r1", release_number: 1, count: 1, public_count: 1, release_root: h, manifest_hash: h, prev_release_root: "", history_hash: h, changes_hash: "", key_id: h, recovery_key_hash: "", profile: "text-book/1", sig_alg: "ML-DSA-87", text_basis: "as-printed", embeddings_manifest_hash: "", media_ruleset: "ibf-media/1", unicode_version: "16.0", signed_at: "2026-12-18T01:02:03Z", rights_claim: { claimant: "x", basis: "y", asserted_at: "2026-12-18T01:02:03Z" } };
  assert.deepEqual(validate(S["seal-release-2"], rel), []);
  for (const k of ["recovery_key_hash", "media_ruleset", "unicode_version", "signed_at"]) { const r = { ...rel }; delete r[k]; assert.ok(validate(S["seal-release-2"], r).length, k + " must be required"); }
  assert.ok(validate(S["seal-release-2"], { ...rel, signed_at: "2026-12-18T01:02:03.5Z" }).length, "fraction refused");
  assert.ok(validate(S["seal-release-2"], { ...rel, signed_at: "2026-12-18T01:02:60Z" }).length, "leap second refused");
  assert.ok(validate(S["seal-release-2"], { ...rel, unicode_version: "15.0" }).length);
  const ch = { format: "ibf-changes/1", edition_id: "ani-1913.r2", from_edition_id: "ani-1913.r1", from_release_root: h, change_class: "significant", reseal_of: "", added: [], withdrawn: [], changed: [] };
  assert.deepEqual(validate(S["ibf-changes"], ch), []);
  assert.ok(validate(S["ibf-changes"], { ...ch, removed: [] }).length, "removed refused");
  assert.ok(validate(S["ibf-changes"], { ...ch, change_class: "big" }).length);
  const ok = ["ani-1913/~layer/cor-a-m0001", "ani-1913/~aidx/p0016", "ani-1913/~blob/a/b/c/d", "ani-1913/0016"];
  const bad = ["ani-1913/~layer/cor:a", "ani-1913/~layer/a/", "ani-1913/~layer/a/../b", "ani-1913/~layer/a/b/c/d/e", "ani-1913/~layer/con", "ani-1913/~layer/a/nul", "ani-1913/~layer/" + "a".repeat(97), "ani-1913/~layer/-a", "ani-1913/~layer/a--b"];
  const idch = (id) => validate(S["ibf-changes"], { ...ch, added: [id] });
  for (const id of ok) assert.deepEqual(idch(id), [], id);
  for (const id of bad) assert.ok(idch(id).length, "should refuse " + id);
});
