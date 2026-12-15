// The format's 19 negative cases (ported from tools/test_negative.py of the format's own reference validator): each breaks a copy of the sample one way and the named rule must FAIL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, summary } from "../ibf-check.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const SAMPLE = join(ROOT, "examples/sample-book");
const SCHEMAS = join(ROOT, "spec/schemas");
const skip = existsSync(SAMPLE) && existsSync(SCHEMAS) ? false : "format sample or schemas not on this machine";

const J = (path, f) => (d) => { const p = join(d, path); const o = JSON.parse(readFileSync(p, "utf8")); f(o); writeFileSync(p, JSON.stringify(o)); };
const L = (path, f) => (d) => { const p = join(d, path); const r = readFileSync(p, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)); f(r); writeFileSync(p, r.map((x) => JSON.stringify(x)).join("\n") + "\n"); };
const set = (o, k, v) => { o[k] = v; };
const CASES = [
  ["K4 bad line id", "K4", L("pieces/0016.jsonl", (r) => set(r[1], "id", "ani-1913-v2/0016/x01"))],
  ["K4 duplicate id", "K4", L("pieces/0016.jsonl", (r) => set(r[2], "id", r[1].id))],
  ["K4 wrong collection", "K4", L("pieces/0016.jsonl", (r) => set(r[1], "id", "other-book/0016/r01"))],
  ["K3 not NFC", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "e\u0301"))],
  ["K3 control character", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "a\u0007b"))],
  ["K5 count mismatch", "K5", J("book.json", (o) => set(o.counts, "lines", 99))],
  ["K6 anchor missing", "K6", L("layers/modern-names.jsonl", (r) => set(r[0], "anchors", ["ani-1913-v2/0099/r01"]))],
  ["K6 ai record without recipe", "K6", L("layers/modern-names.jsonl", (r) => set(r[0], "made_by", "ai"))],
  ["K6 non-public layer in a public export", "K6", J("book.json", (o) => set(o.layers[0], "visibility", "private"))],
  ["K7 image entry missing", "K7", J("images.json", (o) => { o.leaves = {}; })],
  ["K8 chunk more public than its layer", "K8", (d) => {
    J("book.json", (o) => { set(o.layers[0], "visibility", "private"); set(o, "visibility", "plan"); })(d);
    L("search/chunks.jsonl", (r) => { r[0].layer = "modern-names"; r[0].visibility = "public"; })(d);
  }],
  ["K9 piece hash tampered", "K9", J("seal/manifest.json", (o) => set(o.public[1], "h", "0".repeat(96)))],
  ["K9 text changed after sealing", "K9", L("pieces/0016.jsonl", (r) => { r[1].text = "changed"; r[1].words = []; })],
  ["K10 ISBN without a sealed release", "K10", J("seal/editions/ani-1913-v2.r1.json", (o) => { o.isbn = "9781064390603"; o.sealed_release = ""; })],
  ["K10 ISBN bad check digit", "K10", J("seal/editions/ani-1913-v2.r1.json", (o) => { o.isbn = "9781064390604"; o.sealed_release = "a".repeat(96); })],
  ["K10 edition file not named by edition_id", "K10", (d) => renameSync(join(d, "seal/editions/ani-1913-v2.r1.json"), join(d, "seal/editions/1.0.json"))],
  ["K10 sealed edition without a .sig", "K10", (d) => rmSync(join(d, "seal/editions/ani-1913-v2.r1.sig"))],
  ["K9 sealed release without release.sig", "K9", (d) => rmSync(join(d, "seal/release.sig"))],
  ["K9 sealed release without publisher-key.json", "K9", (d) => rmSync(join(d, "seal/publisher-key.json"))],
  ["K10 edition_id of another collection", "K10", J("seal/editions/ani-1913-v2.r1.json", (o) => set(o, "edition_id", "other-book@1.0"))],
  ["K9 sig_alg not ML-DSA-87", "K9", J("seal/release.json", (o) => set(o, "sig_alg", "ML-DSA-65"))],
  ["K9 asserted_at without Z", "K9", J("seal/release.json", (o) => set(o.rights_claim, "asserted_at", "2026-12-15T00:00:00+10:00"))],
  ["K2 text_basis missing", "K2", J("book.json", (o) => { delete o.text_basis; })],
  ["K6 correction before not in printed text", "K6", L("layers/modern-names.jsonl", (r) => { r[0].kind = "correction"; r[0].value = { before: "ZZZ-not-there", after: "x", basis: "test" }; })],
  ["K2 entity with bad status", "K2", L("lexicon/entities.jsonl", (r) => set(r[0], "status", "draft"))],
  ["K11 private entity in a public export", "K11", L("lexicon/entities.jsonl", (r) => set(r[0], "visibility", "private"))],
  ["K8 lexicon chunk more public than its entity", "K8", (d) => {
    L("lexicon/entities.jsonl", (r) => set(r[0], "visibility", "plan"))(d);
    J("book.json", (o) => set(o, "visibility", "plan"))(d);
  }],
  ["K8 lexicon chunk without entity", "K8", L("search/chunks.jsonl", (r) => { delete r[1].entity; })],
  ["K3 bidi override in text", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "a\u202eb"))],
  ["K3 zero-width space in text", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "a\u200bb"))],
  ["K3 tag character in text", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "a\u{e0041}b"))],
  ["K3 C1 control in text", "K3", L("pieces/0016.jsonl", (r) => set(r[1], "text", "a\u0085b"))],
  ["K4 id with trailing newline", "K4", L("pieces/0016.jsonl", (r) => set(r[1], "id", r[1].id + "\n"))],
  ["K2 path escapes the package", "K2", J("book.json", (o) => set(o.layers[0], "file", "../x.jsonl"))],
  ["K2 absolute path", "K2", J("book.json", (o) => set(o.layers[0], "file", "/etc/x.jsonl"))],
  ["K2 reserved layer name lexicon", "K2", J("book.json", (o) => set(o.layers[0], "name", "lexicon"))],
  ["K2 entity without visibility", "K2", L("lexicon/entities.jsonl", (r) => { delete r[0].visibility; })],
  ["K9 asserted_at not a real date", "K9", J("seal/release.json", (o) => set(o.rights_claim, "asserted_at", "xZ"))],
  ["K10 ISBN with a wrong prefix", "K10", J("seal/editions/ani-1913-v2.r1.json", (o) => { o.isbn = "1234567890123"; o.sealed_release = "a".repeat(96); })],
  ["K8 public chunk over a gated piece", "K8", (d) => {
    J("book.json", (o) => set(o, "visibility", "plan"))(d);
    L("pieces/0016.jsonl", (r) => set(r[1], "visibility", "private"))(d);
  }],
  ["K6 public record over a gated piece", "K6", (d) => {
    J("book.json", (o) => set(o, "visibility", "plan"))(d);
    L("pieces/0016.jsonl", (r) => set(r[1], "visibility", "private"))(d);
  }],
  ["K11 private image in public export", "K11", J("images.json", (o) => set(o.leaves["0016"], "visibility", "private"))],
];
test("negative cases: the sample passes first", { skip }, () => {
  assert.ok(summary(check(SAMPLE, SCHEMAS)).every((s) => s.status === "PASS"));
});
for (const [name, rule, fn] of CASES) {
  test(`negative: ${name}`, { skip }, () => {
    const d = mkdtempSync(join(tmpdir(), "neg-"));
    try {
      cpSync(SAMPLE, d, { recursive: true });
      fn(d);
      const s = summary(check(d, SCHEMAS)).find((x) => x.rule === rule);
      assert.equal(s.status, "FAIL", `${rule} should FAIL for: ${name}`);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
}
