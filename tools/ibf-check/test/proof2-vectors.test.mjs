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
  for (const s of v.sets) for (const c of s.proofs) {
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
      const r = checkBundle(c.bundle, c.pin);
      assert.equal(r.result, c.expect, r.why);
    });
  }
}
