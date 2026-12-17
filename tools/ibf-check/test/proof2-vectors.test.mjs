// Runs the proof/2 checker against the sealer's vectors (sealer/vectors/ibf-proof2-bundle-vectors-v1.json): every case must give the stated answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkProof2 } from "../proof2.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const VEC = join(ROOT, "sealer/vectors/ibf-proof2-bundle-vectors-v1.json");
const skip = existsSync(VEC) ? false : "vectors not on this machine";
if (!skip) {
  const v = JSON.parse(readFileSync(VEC, "utf8"));
  for (const s of v.sets) for (const c of s.proofs ?? []) {
    test(`proof/2 [${s.label}] ${c.name}`, () => {
      const r = checkProof2(c.proof, { releaseRoot: s.release_root, collection: s.collection, release: s.release });
      assert.equal(r.result, c.expect, r.why);
    });
  }
} else test("proof/2 vectors", { skip }, () => {});

import { checkBundle } from "../proof2.mjs";
if (!skip) {
  const v = JSON.parse(readFileSync(VEC, "utf8"));
  for (const s of v.sets) for (const c of s.bundles) {
    test(`bundle [${s.label}] ${c.name}`, () => {
      const cite = c.cite ? { prefix: c.cite.expect_prefix, range: c.cite.expect_range, piece: c.cite.expect_piece, edition_id: c.cite.expect_edition, digest: c.cite.expect_digest } : null;
      const r = checkBundle(c.bundle, c.pin, c.key_history ?? null, cite);
      assert.equal(r.result, c.expect, r.why);
    });
  }
}

// Pure tree arithmetic (sealer/vectors/ibf-range-vectors-v1.json): known leaves are SHA3-384("ibf-test-leaf-" + i) for lo..hi.
import { createHash } from "node:crypto";
import { rebuildRoot, boundRoot } from "../proof2.mjs";
const RV = join(ROOT, "sealer/vectors/ibf-range-vectors-v1.json");
if (existsSync(RV)) {
  const rv = JSON.parse(readFileSync(RV, "utf8"));
  test("range vectors: every run rebuilds the stated root", () => {
    let n = 0;
    for (const c of rv.cases) for (const r of c.runs) {
      const known = []; for (let i = r.lo; i <= r.hi; i++) known.push(createHash("sha3-384").update("ibf-test-leaf-" + i).digest("hex"));
      assert.equal(boundRoot(c.n, rebuildRoot(c.n, r.lo, known, r.support)), c.release_root, `n=${c.n} run ${r.lo}..${r.hi}`);
      n++;
    }
    assert.ok(n > 0);
  });
}
