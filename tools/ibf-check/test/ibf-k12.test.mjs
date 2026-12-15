// K12: the checker never does crypto; it only calls the sealer, and never reports PASS without it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { k12 } from "../ibf-check.mjs";

const win = process.platform === "win32";
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "k12-"));
  const pkg = join(root, "pkg"); mkdirSync(join(pkg, "seal"), { recursive: true });
  writeFileSync(join(pkg, "seal", "release.json"), "{}");
  writeFileSync(join(pkg, "seal", "release.sig"), "x");
  writeFileSync(join(pkg, "seal", "publisher-key.json"), "{}");
  const keys = join(root, "keys.json"); writeFileSync(keys, "{}");
  const bin = join(root, "bin"); mkdirSync(bin);
  const fake = (code) => { // a pretend ibf-seal that exits with `code`
    if (win) writeFileSync(join(bin, "ibf-seal.cmd"), `@echo off\r\nexit /b ${code}\r\n`);
    else { writeFileSync(join(bin, "ibf-seal"), `#!/bin/sh\nexit ${code}\n`); chmodSync(join(bin, "ibf-seal"), 0o755); }
  };
  const env = { ...process.env, PATH: bin, Path: bin, PATHEXT: ".CMD;.EXE" };
  return { root, pkg, keys, fake, env, bin };
}

test("no seal in the package: nothing to prove", () => {
  const f = fixture();
  try { rmSync(join(f.pkg, "seal"), { recursive: true }); assert.equal(k12(f.pkg, { keyHistory: f.keys, env: f.env }), null); } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("no key history: SKIPPED, never PASS", () => {
  const f = fixture();
  try { f.fake(0); assert.equal(k12(f.pkg, { env: f.env }).status, "SKIPPED"); } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("no ibf-seal binary on PATH: SKIPPED, never PASS", () => {
  const f = fixture();
  try { assert.equal(k12(f.pkg, { keyHistory: f.keys, env: f.env }).status, "SKIPPED"); } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("a key history inside the package is NOT PROVEN (spec X8), and the sealer is not even called", () => {
  const f = fixture();
  try { f.fake(0); assert.equal(k12(f.pkg, { keyHistory: join(f.pkg, "seal", "publisher-key.json"), env: f.env }).status, "NOT PROVEN"); } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("sealer exit codes: 0 = PASS, 3 = NOT PROVEN, other = ERROR", () => {
  const f = fixture();
  try {
    for (const [code, want] of [[0, "PASS"], [3, "NOT PROVEN"], [1, "ERROR"], [7, "ERROR"]]) { f.fake(code); assert.equal(k12(f.pkg, { keyHistory: f.keys, env: f.env }).status, want, "exit " + code); }
  } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("a missing key-history file is an ERROR", () => {
  const f = fixture();
  try { f.fake(0); assert.equal(k12(f.pkg, { keyHistory: join(f.root, "nope.json"), env: f.env }).status, "ERROR"); } finally { rmSync(f.root, { recursive: true, force: true }); }
});
test("a seal folder with release.json or release.sig removed is NOT PROVEN, not silence", () => {
  for (const gone of ["release.json", "release.sig"]) {
    const f = fixture();
    try { f.fake(0); writeFileSync(join(f.pkg, "seal", "manifest.json"), "{}"); rmSync(join(f.pkg, "seal", gone));
      const r = k12(f.pkg, { keyHistory: f.keys, env: f.env }); assert.equal(r.status, "NOT PROVEN", gone); assert.match(r.message, /seal incomplete/); } finally { rmSync(f.root, { recursive: true, force: true }); }
  }
});
