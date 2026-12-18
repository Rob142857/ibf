#!/usr/bin/env node
// IBF package checker, v0.2 rules K1..K11, plus K12 (signature) only through the sealer, never re-done here. Apache-2.0.
// Node command line: reads a package folder and the JSON Schemas of the format. The rules themselves live in rules.mjs (runtime-neutral).
//   node tools/ibf-check/ibf-check.mjs <package-dir> [--schemas <dir>] [--key-history <file>] [--json]
//   exit 0 = PASS or PASS (PARTIAL), 1 = FAILED, 2 = the package cannot be read or an internal ERROR, 3 = NOT PROVEN, 4 = UNKNOWN VERSION (spec 9.2)
// Schemas: --schemas <dir>, else env IBF_SCHEMAS, else spec/schemas in this repo.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, resolve, relative, delimiter, isAbsolute } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkFiles, validate, summary, report } from "./rules.mjs";
import { overall } from "./result.mjs";
import { unicodeNote } from "./forms2.mjs";
export { validate, summary, report };

const DEFAULT_SCHEMAS = fileURLToPath(new URL("../../spec/schemas", import.meta.url)); // the schemas that ship in this repo
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
export function loadSchemas(dir) {
  const out = {};
  for (const f of readdirSync(dir)) if (f.endsWith(".schema.json")) out[f.slice(0, -12)] = readJson(join(dir, f));
  return out;
}

/** A virtual file set over a real folder (reads on demand). */
export function folderFiles(pkg) {
  const P = (p) => join(pkg, p);
  return {
    bytes: (p) => new Uint8Array(readFileSync(P(p))), text: (p) => readFileSync(P(p), "utf8"), size: (p) => statSync(P(p)).size,
    exists: (p) => existsSync(P(p)), isDir: (p) => existsSync(P(p)) && statSync(P(p)).isDirectory(), list: (d) => readdirSync(P(d)).sort(),
  };
}

export function check(pkg, schemaDir = process.env.IBF_SCHEMAS || DEFAULT_SCHEMAS) {
  return checkFiles(folderFiles(pkg), loadSchemas(schemaDir));
}

// K12: the signature. The checker never does the crypto: it may call the sealer (`ibf-seal verify <pkg> --key-history <file>`) when the
// binary is on PATH and the reader passed a key-history file from OUTSIDE the package (the trust root is pinned by the reader, spec X8).
// Exit codes of the sealer: 0 = verified, 3 = not proven, anything else = error. No binary or no key = SKIPPED (never PASS).
export function findOnPath(name, env = process.env) {
  const exts = process.platform === "win32" ? (env.PATHEXT || ".EXE;.CMD;.BAT").split(";").concat("") : [""];
  for (const d of (env.PATH || env.Path || "").split(delimiter).filter(Boolean))
    for (const e of exts) { const f = join(d, name + e); if (existsSync(f) && statSync(f).isFile()) return f; }
  return null;
}
export function k12(pkg, { keyHistory, env = process.env } = {}) {
  if (!existsSync(join(pkg, "seal"))) return null; // no seal folder at all: nothing to prove
  // a seal folder that lost its release payload or signature is a STRIPPED seal, never an unsealed book
  const missing = ["release.json", "release.sig"].filter((f) => !existsSync(join(pkg, "seal", f)));
  if (missing.length) return { status: "NOT PROVEN", message: "K12 NOT PROVEN: seal incomplete: " + missing.join("/") + " missing" };
  if (!keyHistory) return { status: "SKIPPED", message: "K12 SKIPPED: signature not checked (no --key-history given)" };
  const rel = relative(resolve(pkg), resolve(keyHistory));
  if (!rel.startsWith("..") && !isAbsolute(rel)) return { status: "NOT PROVEN", message: "K12 NOT PROVEN: the key history is inside the package; the trust root must come from outside it" };
  if (!existsSync(keyHistory)) return { status: "ERROR", message: "K12 ERROR: key-history file not found: " + keyHistory };
  const bin = findOnPath("ibf-seal", env);
  if (!bin) return { status: "SKIPPED", message: "K12 SKIPPED: signature not checked (ibf-seal not found on PATH)" };
  const r = spawnSync(bin, ["verify", pkg, "--key-history", keyHistory], { encoding: "utf8", env, shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(bin) });
  if (r.error) return { status: "ERROR", message: "K12 ERROR: " + r.error.message };
  if (r.status === 0) return { status: "PASS", message: "K12 PASS (seal verified)" };
  if (r.status === 3) return { status: "NOT PROVEN", message: "K12 NOT PROVEN" };
  return { status: "ERROR", message: "K12 ERROR: ibf-seal exited " + r.status };
}

if (process.argv[1] && process.argv[1].endsWith("ibf-check.mjs")) {
  const a = process.argv.slice(2);
  const si = a.indexOf("--schemas");
  const schemas = si >= 0 ? a[si + 1] : undefined;
  const ki = a.indexOf("--key-history");
  const keyHistory = ki >= 0 ? a[ki + 1] : undefined;
  const dir = a.find((x, i) => !x.startsWith("--") && (si < 0 || i !== si + 1) && (ki < 0 || i !== ki + 1));
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) { console.error("usage: node tools/ibf-check/ibf-check.mjs <package-dir> [--schemas <dir>] [--key-history <file>] [--json]"); process.exit(2); }
  let results;
  try { results = check(dir, schemas); } catch (e) { console.error(e.message); process.exit(2); }
  const sig = k12(dir, { keyHistory });
  console.log(a.includes("--json") ? JSON.stringify([...summary(results), ...(sig ? [{ rule: "K12", status: sig.status, message: sig.message }] : [])], null, 1) : report(results) + (sig ? "\n" + sig.message : ""));
  if (sig && sig.status !== "PASS") console.log("NOTE the book is NOT proven sealed until K12 says PASS: run `ibf-seal verify <package> --key-history <your pinned key file>`.");
  const o = overall(results, sig);   // spec 9.2: one overall result and its exit code
  if (!a.includes("--json")) { let f = ""; try { f = readJson(join(dir, "book.json")).format; } catch {} const u = unicodeNote(); if (f === "ibf/0.3" && u.message) console.log(u.message); }
  if (!a.includes("--json")) console.log("RESULT: " + o.result + "\nrights: claimed by signer, not verified");
  process.exit(o.exit);
}
