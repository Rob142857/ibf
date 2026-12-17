import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runVectors } from "./run-vectors.mjs";
const DIST = new URL("../dist/ibf-check.mjs", import.meta.url), VEC = fileURLToPath(new URL("../../../sealer/vectors/ibf-proof2-bundle-vectors-v1.json", import.meta.url));
test("built package passes every vector in Node", { skip: !existsSync(fileURLToPath(DIST)) || !existsSync(VEC) }, async () => {
  const lib = await import(DIST.href); const r = runVectors(lib, JSON.parse(readFileSync(VEC, "utf8")));
  assert.ok(r.cases >= 90); assert.deepEqual(r.failures, []);
});
