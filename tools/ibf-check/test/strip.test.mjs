import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStrip } from "../strip.mjs";
import { citationCheck } from "../lib/citation.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const VEC = join(ROOT, "sealer/vectors/ibf-proof2-bundle-vectors-v1.json");
const skip = existsSync(VEC) ? false : "vectors not on this machine";

test("strip: bad text and missing inputs are 'unknown'", () => {
  assert.equal(checkStrip("hello", {}, {}).state, "unknown");
  assert.equal(checkStrip("ibf:a.r1/0016", null, {}).state, "unknown");
  assert.equal(checkStrip("ibf:a.r1/0016", {}, null).state, "unknown");
  const t = "ibf:a.r1/0016";
  assert.equal(checkStrip(t + "!0000000000", {}, {}).state, "unknown"); // wrong check chars
  assert.equal(checkStrip(t + "!" + citationCheck(t), {}, {}).state, "fail"); // good check, empty bundle: the real checker refuses
});

test("strip: real signed bundles, the site's key history is the bundle's own key history", { skip }, () => {
  const v = JSON.parse(readFileSync(VEC, "utf8"));
  const plain = v.sets.find((s) => s.label === "plain");
  const good = plain.bundles.find((c) => c.name === "citation: cited page and edition and digest match");
  const hist = good.bundle.publisher_key;
  const ok = "ibf:ani-1913-v2.r1~e8122617d44d9fd1f221858e6c457af3/0016";
  assert.equal(checkStrip(ok, good.bundle, hist).state, "pass");
  assert.equal(checkStrip(ok + "!" + citationCheck(ok), good.bundle, hist).state, "pass");
  assert.equal(checkStrip("ibf:ani-1913-v2.r1/0017", good.bundle, hist).state, "fail"); // other page
  assert.equal(checkStrip("ibf:ani-1913-v2.r2/0016", good.bundle, hist).state, "fail"); // other edition
  assert.equal(checkStrip("ibf:ani-1913-v2.r1~00000000000000000000000000000000/0016", good.bundle, hist).state, "fail"); // other digest
  const other = JSON.parse(JSON.stringify(hist)); other.publisher = "did:example:someone-else"; // swapped signer
  assert.equal(checkStrip(ok, good.bundle, other).state, "fail");
  for (const c of plain.bundles) if (c.name.startsWith("bad:")) assert.notEqual(checkStrip("ibf:ani-1913-v2.r1/0016", c.bundle, c.bundle.publisher_key).state, "pass", c.name);
  const gated = v.sets.find((s) => s.label === "gated").bundles.find((c) => c.expect === "PARTIAL");
  assert.equal(checkStrip("ibf:ani-1913-v2.r1/0016", gated.bundle, gated.bundle.publisher_key).state, "partial");
});
