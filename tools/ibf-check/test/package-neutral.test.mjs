// The runtime-neutral path (in-memory files, bundled schemas, safe zip) gives the SAME answers as the folder path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, strToU8 } from "fflate";
import { check } from "../ibf-check.mjs";
import { checkPackage, readZip, ZipError } from "../index.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SAMPLE = join(ROOT, "examples/sample-book");
const skip = existsSync(SAMPLE) ? false : "sample not on this machine";
const load = (d, pre = "") => { const m = new Map(); for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) for (const [k, v] of load(p, pre + n + "/")) m.set(k, v); else m.set(pre + n, new Uint8Array(readFileSync(p))); } return m; };
const key = (r) => r.map((x) => `${x.rule}|${x.ok}|${x.what}|${x.piece}`).join("\n");

test("in-memory check equals the folder check on the sample book", { skip }, () => {
  assert.equal(key(checkPackage(load(SAMPLE))), key(check(SAMPLE)));
  assert.ok(checkPackage(load(SAMPLE)).every((r) => r.ok));
});
test("a zip of the sample book reads and checks the same", { skip }, () => {
  const z = zipSync(Object.fromEntries([...load(SAMPLE)].map(([k, v]) => [k, v])));
  assert.ok(checkPackage(readZip(z)).every((r) => r.ok));
});
test("zip: refuses .. , absolute, duplicate-after-case-fold, too many files, over size", () => {
  assert.throws(() => readZip(zipSync({ "../x": strToU8("a") })), ZipError);
  assert.throws(() => readZip(zipSync({ "/x": strToU8("a") })), ZipError);
  assert.throws(() => readZip(zipSync({ "A.json": strToU8("a"), "a.json": strToU8("b") })), ZipError);
  assert.throws(() => readZip(zipSync(Object.fromEntries(Array.from({ length: 65 }, (_, i) => ["f" + i, strToU8("x")])))), ZipError);
  assert.throws(() => readZip(new Uint8Array(6 * 1048576)), ZipError);
  assert.throws(() => readZip(zipSync({ big: new Uint8Array(3 * 1048576) }), { maxTotal: 1048576 }), ZipError);
  assert.throws(() => readZip(strToU8("not a zip at all, just text")), ZipError);
});
test("zip: a bomb that declares small is caught by the declared-size check", () => {
  const z = zipSync({ a: new Uint8Array(2000000) }); // compresses to ~2 KB; declared 2,000,000
  assert.throws(() => readZip(z, { maxTotal: 1000000 }), ZipError);
});
