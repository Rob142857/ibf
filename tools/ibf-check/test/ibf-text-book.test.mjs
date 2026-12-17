// Profile text-book/1: a copy of the sample with no page images must PASS; four ways of putting an image back must FAIL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "../ibf-check.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const SAMPLE = join(ROOT, "examples/sample-book");
const skip = existsSync(SAMPLE) ? false : "sample not on this machine";
const jcs = (o) => Array.isArray(o) ? "[" + o.map(jcs).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcs(o[k])).join(",") + "}" : JSON.stringify(o);
const hash = (piece) => createHash("sha3-384").update(Buffer.concat([Buffer.from("IBF_PIECE_v1"), Buffer.from(jcs(piece), "utf8")])).digest("hex");

function textCopy() {
  const d = mkdtempSync(join(tmpdir(), "ibf-text-"));
  cpSync(SAMPLE, d, { recursive: true });
  rmSync(join(d, "images.json")); rmSync(join(d, "media"), { recursive: true, force: true });
  const bp = join(d, "book.json"); const b = JSON.parse(readFileSync(bp, "utf8"));
  b.profile = "text-book/1"; if (b.files) delete b.files.images;
  writeFileSync(bp, JSON.stringify(b));
  const man = JSON.parse(readFileSync(join(d, "seal/manifest.json"), "utf8"));
  const h = Object.fromEntries(man.public.map((p) => [p.id, p]));
  for (const f of readdirSync(join(d, "pieces"))) {
    const rows = readFileSync(join(d, "pieces", f), "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x));
    for (const r of rows) if (r.kind === "leaf") {
      delete r.image; delete r.width; delete r.height;
      if (h[r.id]) h[r.id].h = hash({ id: r.id, kind: "leaf", printed_page: r.printed_page });
    }
    writeFileSync(join(d, "pieces", f), rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
  }
  writeFileSync(join(d, "seal/manifest.json"), JSON.stringify(man));
  // the release payload names the manifest by hash; the root and signature are the sealer's to redo (K9 here checks piece hashes and this link only)
  const rp = join(d, "seal/release.json"); const rel = JSON.parse(readFileSync(rp, "utf8"));
  rel.manifest_hash = createHash("sha3-384").update(Buffer.concat([Buffer.from("IBF_MANIFEST_v1"), Buffer.from(jcs(man), "utf8")])).digest("hex");
  writeFileSync(rp, JSON.stringify(rel));
  return d;
}
const fails = (d) => check(d).filter((r) => !r.ok).map((r) => r.rule);
const edit = (d, path, f) => { const p = join(d, path); const o = JSON.parse(readFileSync(p, "utf8")); f(o); writeFileSync(p, JSON.stringify(o)); };

test("text-book/1 sample passes", { skip }, () => { const d = textCopy(); try { assert.deepEqual(fails(d), []); } finally { rmSync(d, { recursive: true, force: true }); } });
test("text-book/1 with images.json fails K1 and K7", { skip }, () => {
  const d = textCopy(); try { cpSync(join(SAMPLE, "images.json"), join(d, "images.json")); const f = fails(d); assert.ok(f.includes("K1") && f.includes("K7")); } finally { rmSync(d, { recursive: true, force: true }); }
});
test("text-book/1 leaf with an image fails K2 and K7", { skip }, () => {
  const d = textCopy(); try {
    const p = join(d, "pieces/0016.jsonl"); const rows = readFileSync(p, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x));
    rows[0].image = { media_type: "image/webp", sha3_384: "0".repeat(96), bytes: 1 };
    writeFileSync(p, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
    const f = fails(d); assert.ok(f.includes("K2") && f.includes("K7"));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("text-book/1 leaf with a box fails", { skip }, () => {
  const d = textCopy(); try {
    const p = join(d, "pieces/0016.jsonl"); const rows = readFileSync(p, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x));
    rows[0].box = [0, 0, 1, 1];
    writeFileSync(p, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
    assert.ok(fails(d).includes("K7"));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("text-book/1 with files.images set fails K1", { skip }, () => {
  const d = textCopy(); try { edit(d, "book.json", (o) => { o.files = { ...(o.files || {}), images: "images.json" }; }); assert.ok(fails(d).includes("K1")); } finally { rmSync(d, { recursive: true, force: true }); }
});
test("text-book/1 leaf hashed in the page-image form fails K9", { skip }, () => {
  const d = textCopy(); try { edit(d, "seal/manifest.json", (o) => { o.public[0].h = "0".repeat(96); }); assert.ok(fails(d).includes("K9")); } finally { rmSync(d, { recursive: true, force: true }); }
});
