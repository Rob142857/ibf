import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCitation, citationCheck } from "../lib/citation.mjs";
const P = parseCitation;
test("page", () => { const r = P("ibf:ani-1913-v2.r1/0016"); assert.equal(r.ok, true); assert.deepEqual(r.expect, { edition_id: "ani-1913-v2.r1", prefix: "ani-1913-v2/0016" }); });
test("pages", () => assert.deepEqual(P("ibf:ani-1913-v2.r1/0016:0020").expect.range, ["ani-1913-v2/0016", "ani-1913-v2/0020"]));
test("line", () => assert.equal(P("ibf:ani-1913-v2.r1/0016/t03").expect.piece, "ani-1913-v2/0016/t03"));
test("lines", () => assert.deepEqual(P("ibf:ani-1913-v2.r1/0016/t03:t07").expect.range, ["ani-1913-v2/0016/t03", "ani-1913-v2/0016/t07"]));
test("digest", () => assert.equal(P("ibf:ani-1913-v2.r1~3f9a0c5e7b1d4a2c8e6f0b9d3a7c5e1f/0016/t03").expect.digest, "3f9a0c5e7b1d4a2c8e6f0b9d3a7c5e1f"));
test("check ok and wrong", () => {
  const body = "ibf:ani-1913-v2.r1/0016/t03"; const c = citationCheck(body);
  assert.equal(P(`${body}!${c}`).ok, true);
  const bad = P(`${body}!${c.slice(0, 9)}${c[9] === "0" ? "1" : "0"}`); assert.equal(bad.ok, false); assert.match(bad.why, /check/);
  assert.equal(P("ibf:ani-1913-v2.r1/0016/t04!" + c).ok, false); // a changed citation breaks its check
});
test("named range is parsed but unsupported", () => { const r = P("ibf:ani-1913-v2.r1/@ch03"); assert.equal(r.ok, true); assert.ok(r.unsupported); });
for (const [n, s] of [["no scheme", "ani-1913-v2.r1/0016"], ["no edition", "ibf:ani-1913-v2/0016"], ["no locator", "ibf:ani-1913-v2.r1"], ["short leaf", "ibf:ani-1913-v2.r1/16"], ["mixed zones", "ibf:ani-1913-v2.r1/0016/t03:r07"], ["bad digest", "ibf:ani-1913-v2.r1~abc/0016"], ["too long", "ibf:" + "a".repeat(400)], ["hash style", "ibf:ani-1913-v2.r1#0016"]])
  test("refuse " + n, () => assert.equal(P(s).ok, false));
