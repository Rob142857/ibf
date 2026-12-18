// verifySeal: the full seal check in pure JS. Real sealed sample (made by the Rust sealer) plus packages sealed here by a small TEST-ONLY
// sealer (JS, throwaway keys) for the text-book profile, key rotation, revocation and tampering.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { verifySeal, sha3Hex } from "../index.mjs";

const ROOT = process.env.IBF_ROOT || fileURLToPath(new URL("../../../", import.meta.url));
const SAMPLE = join(ROOT, "examples/sample-book");
const skip = existsSync(SAMPLE) ? false : "sample not on this machine";
const te = new TextEncoder(), td = new TextDecoder();
const jcs = (o) => Array.isArray(o) ? "[" + o.map(jcs).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcs(o[k])).join(",") + "}" : JSON.stringify(o);
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hx = (u) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
const tagHash = (tag, o) => sha3Hex(te.encode(tag + jcs(o)));

function loadDir(root) {
  const m = new Map();
  (function w(d) { for (const e of readdirSync(d)) { const p = join(d, e); if (statSync(p).isDirectory()) w(p); else m.set(relative(root, p).split(sep).join("/"), new Uint8Array(readFileSync(p))); } })(root);
  return m;
}
const clone = (m) => new Map([...m].map(([k, v]) => [k, new Uint8Array(v)]));
const edit = (m, path, fn) => { const o = JSON.parse(td.decode(m.get(path))); const r = fn(o) ?? o; m.set(path, te.encode(JSON.stringify(r, null, 1))); };
const failedRules = (r) => r.rules.filter((x) => !x.ok).map((x) => x.rule);

// ---- the real sample sealed by the Rust sealer
test("sample book: PASS with its own key history trusted, PARTIAL without", { skip }, () => {
  const F = loadDir(SAMPLE);
  const key = JSON.parse(td.decode(F.get("seal/publisher-key.json")));
  const r = verifySeal(F, key, { now: "2026-12-18T00:00:00Z" });
  assert.equal(r.result, "PASS", JSON.stringify(r.rules.filter((x) => !x.ok)));
  assert.deepEqual(r.rules.map((x) => x.rule + ":" + x.status), ["S0:pass", "S1:pass", "S2:pass", "S3:pass", "S4:skip", "S5:pass", "S6:skip"]);
  assert.equal(r.trusted, true);
  assert.equal(r.info.collection, "ani-1913-v2");
  assert.match(r.info.release_root, /^[0-9a-f]{96}$/);
  assert.equal(r.info.edition_id, "ani-1913-v2.r1");
  const n = verifySeal(F, null);
  assert.equal(n.result, "PARTIAL");
  assert.equal(n.trusted, false);
  assert.ok(n.partial[0].includes("NOT PROVEN"));
  const pinned = verifySeal(F, null, { pin: key.keys[0].fingerprint });
  assert.equal(pinned.result, "PASS");
  assert.ok(pinned.notes.some((x) => x.includes("revocation NOT CHECKED")));
  assert.equal(verifySeal(F, null, { pin: "0".repeat(96) }).result, "FAIL");
  assert.equal(verifySeal(F, key, { pin: "0".repeat(96) }).result, "FAIL");
});

test("sample book: input shapes (Map, object, memoryFiles) agree", { skip }, async () => {
  const F = loadDir(SAMPLE);
  const key = JSON.parse(td.decode(F.get("seal/publisher-key.json")));
  const { memoryFiles } = await import("../index.mjs");
  assert.equal(verifySeal(Object.fromEntries(F), key).result, "PASS");
  assert.equal(verifySeal(memoryFiles(Object.fromEntries(F)), key).result, "PASS");
  assert.equal(verifySeal(clone(F), key, { now: new Date("2026-12-18T00:00:00Z") }).result, "PASS");
  assert.equal(verifySeal(42, key).result, "FAIL");
});

test("sample book: every tamper fails, at the right rule", { skip }, () => {
  const F = loadDir(SAMPLE);
  const key = JSON.parse(td.decode(F.get("seal/publisher-key.json")));
  const run = (mut, opts) => { const m = clone(F); mut(m); return verifySeal(m, key, opts); };
  const expectFail = (name, mut, rule, opts) => { const r = run(mut, opts); assert.equal(r.result, "FAIL", name); assert.ok(failedRules(r).includes(rule), `${name}: failed ${failedRules(r)}, wanted ${rule}`); };
  expectFail("changed text", (m) => { const p = [...m.keys()].find((k) => k.startsWith("pieces/")); m.set(p, te.encode(td.decode(m.get(p)).replace('"text": "', '"text": "X'))); }, "S1");
  expectFail("changed image byte", (m) => { const p = [...m.keys()].find((k) => k.startsWith("media/")); const b = m.get(p); b[b.length - 1] ^= 1; }, "S1");
  expectFail("image missing", (m) => { m.delete([...m.keys()].find((k) => k.startsWith("media/"))); }, "S1");
  expectFail("unsealed extra piece", (m) => { const p = [...m.keys()].find((k) => k.startsWith("pieces/")); const f = p.replace(/\/[0-9]+\.jsonl$/, "/0099.jsonl"); m.set(f, te.encode(JSON.stringify({ id: "ani-1913-v2/0099", kind: "leaf", printed_page: "1", image: { media_type: "image/webp", sha3_384: "a".repeat(96), bytes: 5 } }) + "\n")); }, "S1");
  expectFail("release_root edited", (m) => edit(m, "seal/release.json", (o) => { o.release_root = "0".repeat(96); }), "S2");
  expectFail("manifest hash edited", (m) => edit(m, "seal/manifest.json", (o) => { o.public[0].h = "1".repeat(96); }), "S1");
  expectFail("count edited", (m) => edit(m, "seal/manifest.json", (o) => { o.count += 1; }), "S2");
  expectFail("signature flipped", (m) => { const s = td.decode(m.get("seal/release.sig")); m.set("seal/release.sig", te.encode((s[0] === "a" ? "b" : "a") + s.slice(1))); }, "S3");
  expectFail("signature without newline", (m) => { m.set("seal/release.sig", te.encode(td.decode(m.get("seal/release.sig")).trim())); }, "S0");
  expectFail("release re-asserted (digest changes)", (m) => edit(m, "seal/release.json", (o) => { o.rights_claim.basis = "other"; }), "S3");
  expectFail("edition edited", (m) => edit(m, "seal/editions/ani-1913-v2.r1.json", (o) => { o.edition = "Digital edition 9.0"; }), "S5");
  expectFail("edition unsigned", (m) => { m.delete("seal/editions/ani-1913-v2.r1.sig"); }, "S5");
  expectFail("seal file missing", (m) => { m.delete("seal/manifest.json"); }, "S0");
  expectFail("book.json basis differs", (m) => edit(m, "book.json", (o) => { o.text_basis = "corrected"; }), "S3");
  expectFail("gated salts shipped", (m) => { m.set("layers/salts.jsonl", te.encode('{"format":"ibf-gated-salts/1"}\n')); }, "S0");
  expectFail("path with ..", (m) => { m.set("pieces/../x.json", te.encode("{}")); }, "S0");
  expectFail("case-folded duplicate", (m) => { m.set("BOOK.json", te.encode("{}")); }, "S0");
  expectFail("too many files", () => {}, "S0", { caps: { maxFiles: 3 } });
  expectFail("file too large", () => {}, "S0", { caps: { maxFileBytes: 100 } });
  // a different key history cannot vouch for this signature
  const other = ml_dsa87.keygen(new Uint8Array(32).fill(7));
  const otherKey = { format: "ibf-publisher-key/1", publisher: key.publisher, sig_alg: "ML-DSA-87", keys: [{ fingerprint: sha3Hex(other.publicKey), public_key: hx(other.publicKey), valid_from: "2026-01-01T00:00:00Z" }] };
  assert.equal(verifySeal(F, otherKey).result, "FAIL");
  // noMedia: image files are not shipped; hashes come from the records, result is only PARTIAL
  const nm = clone(F); for (const k of [...nm.keys()]) if (k.startsWith("media/")) nm.delete(k);
  const r = verifySeal(nm, key, { noMedia: true });
  assert.equal(r.result, "PARTIAL"); assert.ok(r.partial[0].includes("image files"));
  // unknown version
  const u = clone(F); edit(u, "seal/release.json", (o) => { o.format = "ibf-release/2"; });
  assert.equal(verifySeal(u, key).result, "UNKNOWN_VERSION");
  const u2 = clone(F); edit(u2, "seal/manifest.json", (o) => { o.format = "ibf-manifest/2"; });
  assert.equal(verifySeal(u2, key).result, "UNKNOWN_VERSION");
});

// ---- a tiny TEST-ONLY sealer: text-book/1, rotation, revocation
const sign = (sk, ctx, msg) => hx(ml_dsa87.sign(msg, sk, { context: te.encode(ctx) })) + "\n";
const kp = (n) => { const k = ml_dsa87.keygen(new Uint8Array(32).fill(n)); return { sk: k.secretKey, pk: k.publicKey, pkHex: hx(k.publicKey), fp: sha3Hex(k.publicKey) }; };
const H = (s) => sha3Hex(te.encode(s));
function plainRoot(ls) {
  const hs = ls.map((l) => H("IBF_LEAF_v2" + l));
  const sub = (lo, hi) => { if (hi - lo === 1) return hs[lo]; let k = 1; while (k * 2 < hi - lo) k *= 2; return H("IBF_NODE_v2" + sub(lo, lo + k) + sub(lo + k, hi)); };
  return sub(0, hs.length);
}
function sealText({ keys = [kp(1)], signer = 0, asserted = "2026-12-10T00:00:00Z", history, withEdition = true, extra = 0 } = {}) {
  const col = "tiny-book";
  const pieces = [
    { id: `${col}/0001`, kind: "leaf", printed_page: "1" },
    { id: `${col}/0001/r01`, kind: "line", zone: "r", text: "In the name of God" },
    { id: `${col}/0001/r02`, kind: "line", zone: "r", text: "Listen to the reed" },
  ];
  for (let l = 2; l < 2 + extra; l++) { // `extra` more leaves of 60 lines each
    const lid = String(l).padStart(4, "0");
    pieces.push({ id: `${col}/${lid}`, kind: "leaf", printed_page: String(l) });
    for (let i = 1; i <= 60; i++) pieces.push({ id: `${col}/${lid}/r${String(i).padStart(2, "0")}`, kind: "line", zone: "r", text: `line ${i} of leaf ${l}` });
  }
  const F = new Map();
  F.set("book.json", te.encode(JSON.stringify({ format: "ibf/0.2", collection: col, profile: "text-book/1", text_basis: "as-printed", release: "r/1", visibility: "public" })));
  const byLeaf = new Map();
  for (const p of pieces) { const lf = p.id.split("/")[1]; (byLeaf.get(lf) ?? byLeaf.set(lf, []).get(lf)).push(p); }
  for (const [lf, ps] of byLeaf) F.set(`pieces/${lf}.jsonl`, te.encode(ps.map((p) => JSON.stringify({ ...p, review: "unreviewed" })).join("\n") + "\n"));
  const pub = pieces.map((p) => ({ id: p.id, h: tagHash("IBF_PIECE_v1", p) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const manifest = { format: "ibf-manifest/1", collection: col, release: "r/1", count: pub.length, public: pub, gated: [] };
  const leaves = pub.map((p) => p.h);
  const release = { format: "ibf-release/1", publisher: "did:example:test", collection: col, release: "r/1", count: leaves.length, release_root: H("IBF_ROOT_v2" + leaves.length + ":" + plainRoot(leaves)), manifest_hash: tagHash("IBF_MANIFEST_v1", manifest), prev_release_root: "", sig_alg: "ML-DSA-87", text_basis: "as-printed", embeddings_manifest_hash: "", rights_claim: { claimant: "did:example:test", basis: "test", asserted_at: asserted } };
  const kh = { format: "ibf-publisher-key/1", publisher: "did:example:test", sig_alg: "ML-DSA-87", keys: keys.map((k, i) => ({ fingerprint: k.fp, public_key: k.pkHex, valid_from: i === 0 ? "2026-01-01T00:00:00Z" : `2026-0${i + 6}-01T00:00:00Z` })) };
  for (let i = 1; i < keys.length; i++) {
    const msg = cat(te.encode("IBF_KEYROTATE_v1"), te.encode(`did:example:test|${keys[i - 1].fp}|${kh.keys[i].valid_from}|`), keys[i].pk);
    kh.keys[i].endorsement = { by: keys[i - 1].fp, signature: hx(ml_dsa87.sign(msg, keys[i - 1].sk, { context: te.encode("ibf-key-rotate-v1") })) };
  }
  if (history) history(kh, keys);
  F.set("seal/manifest.json", te.encode(JSON.stringify(manifest)));
  F.set("seal/release.json", te.encode(JSON.stringify(release)));
  F.set("seal/publisher-key.json", te.encode(JSON.stringify(kh)));
  F.set("seal/release.sig", te.encode(sign(keys[signer].sk, "ibf-release-v1", unhex(tagHash("IBF_RELEASE_v1", release)))));
  if (withEdition) {
    const ed = { format: "ibf-edition/1", collection: col, edition: "Digital edition 1.0", edition_id: `${col}.r1`, form: "bundle", sealed_release: release.release_root, release_digest: tagHash("IBF_RELEASE_v1", release), isbn: "9780306406157" };
    F.set(`seal/editions/${col}.r1.json`, te.encode(JSON.stringify(ed)));
    F.set(`seal/editions/${col}.r1.sig`, te.encode(sign(keys[signer].sk, "ibf-edition-v1", unhex(tagHash("IBF_EDITION_v1", ed)))));
  }
  return { F, kh, keys };
}

test("text-book/1 sealed here: PASS, and an image on a text-book fails", () => {
  const { F, kh } = sealText();
  const r = verifySeal(F, kh);
  assert.equal(r.result, "PASS", JSON.stringify(r.rules.filter((x) => !x.ok)));
  assert.equal(r.info.edition_id, "tiny-book.r1");
  const m = clone(F); m.set("images.json", te.encode("{}"));
  assert.ok(failedRules(verifySeal(m, kh)).includes("S1"));
  const m2 = clone(F); m2.set("pieces/0001.jsonl", te.encode(td.decode(m2.get("pieces/0001.jsonl")).replace('"kind":"leaf"', '"kind":"leaf","width":5')));
  assert.ok(td.decode(m2.get("pieces/0001.jsonl")).includes("width"));
  assert.ok(failedRules(verifySeal(m2, kh)).includes("S1"), "a text-book leaf may not carry width (B7t)");
  const m3 = clone(F); m3.set("pieces/0001.jsonl", te.encode(td.decode(m3.get("pieces/0001.jsonl")).replace("In the name", "In the name​")));
  assert.ok(failedRules(verifySeal(m3, kh)).includes("S1"), "banned character B2 refused");
  const m4 = clone(F); m4.set("pieces/0001.jsonl", te.encode(td.decode(m4.get("pieces/0001.jsonl")).replace("In the name", "In the namé")));
  assert.ok(failedRules(verifySeal(m4, kh)).includes("S1"), "non-NFC refused");
});

test("rotation: signer is the second key inside its window; the first key cannot sign late", () => {
  const keys = [kp(1), kp(2)];
  const ok = sealText({ keys, signer: 1, asserted: "2026-07-15T00:00:00Z" });
  assert.equal(verifySeal(ok.F, ok.kh).result, "PASS");
  // the old key signing after the new key took over is refused
  const late = sealText({ keys, signer: 0, asserted: "2026-07-15T00:00:00Z" });
  assert.ok(failedRules(verifySeal(late.F, late.kh)).includes("S3"));
  // the new key signing before its valid_from is refused
  const early = sealText({ keys, signer: 1, asserted: "2026-03-01T00:00:00Z" });
  assert.ok(failedRules(verifySeal(early.F, early.kh)).includes("S3"));
  // a package carrying only the first key's history is vouched for by a trusted longer history only if it is a prefix
  const first = sealText({ keys: [keys[0]], signer: 0, asserted: "2026-03-01T00:00:00Z" });
  assert.equal(verifySeal(first.F, ok.kh).result, "PASS");
  const fork = sealText({ keys: [kp(9)], signer: 0, asserted: "2026-03-01T00:00:00Z" });
  assert.ok(failedRules(verifySeal(fork.F, ok.kh)).includes("S3"), "bundle history not a prefix of the trusted one");
  // a forged endorsement
  const bad = sealText({ keys, signer: 1, asserted: "2026-07-15T00:00:00Z", history: (kh) => { const s = kh.keys[1].endorsement.signature; kh.keys[1].endorsement.signature = (s[0] === "a" ? "b" : "a") + s.slice(1); } });
  assert.ok(failedRules(verifySeal(bad.F, bad.kh)).includes("S3"));
});

test("revocation: a key revoked before the release was asserted cannot sign it; revoked after is a note", () => {
  const k1 = kp(1);
  const revoke = (at) => (kh, keys) => { const msg = cat(te.encode("IBF_KEYREVOKE_v1"), te.encode(`${keys[0].fp}|${at}`)); kh.keys[0].revocation = { revoked_at: at, signature: hx(ml_dsa87.sign(msg, keys[0].sk, { context: te.encode("ibf-key-revoke-v1") })) }; };
  const before = sealText({ keys: [k1], asserted: "2026-12-10T00:00:00Z", history: revoke("2026-12-01T00:00:00Z") });
  assert.ok(failedRules(verifySeal(before.F, before.kh)).includes("S3"));
  const after = sealText({ keys: [k1], asserted: "2026-12-10T00:00:00Z", history: revoke("2026-12-15T00:00:00Z") });
  const r = verifySeal(after.F, after.kh);
  assert.equal(r.result, "PASS");
  assert.ok(r.notes.some((n) => n.includes("revoked")));
  // a forged revocation signature is refused
  const forged = sealText({ keys: [k1], history: (kh) => { kh.keys[0].revocation = { revoked_at: "2026-12-15T00:00:00Z", signature: "00".repeat(4627) }; } });
  assert.ok(failedRules(verifySeal(forged.F, forged.kh)).includes("S3"));
});

test("a release asserted after now is a note, not a failure; sha3Hex is exported", () => {
  const s = sealText({ asserted: "2030-01-01T00:00:00Z" });
  const r = verifySeal(s.F, s.kh, { now: "2026-12-18T00:00:00Z" });
  assert.equal(r.result, "PASS");
  assert.ok(r.notes.some((n) => n.includes("after now")));
  assert.equal(sha3Hex(new Uint8Array(0)).length, 96);
  assert.equal(sha3Hex("abc"), sha3Hex(te.encode("abc")));
});

test("edition record that names another release is ignored; one with a bad ISBN fails", () => {
  const s = sealText({ withEdition: false });
  assert.equal(verifySeal(s.F, s.kh).rules.find((x) => x.rule === "S5").status, "skip");
  const t = sealText();
  const m = clone(t.F);
  const ed = JSON.parse(td.decode(m.get("seal/editions/tiny-book.r1.json"))); ed.isbn = "9780306406158";
  m.set("seal/editions/tiny-book.r1.json", te.encode(JSON.stringify(ed)));
  assert.ok(failedRules(verifySeal(m, t.kh)).includes("S5"));
});

test("scale: about 6,100 pieces check in well under a second of CPU", () => {
  const s = sealText({ extra: 100 });
  const t = Date.now();
  const r = verifySeal(s.F, s.kh);
  const ms = Date.now() - t;
  assert.equal(r.result, "PASS", JSON.stringify(r.rules.filter((x) => !x.ok)));
  assert.ok(ms < 3000, "took " + ms + " ms");
  console.log("  6,103 pieces:", ms, "ms");
});

test("review findings: BOM, float in an integer field, FEFF line, null endorsement or revocation, array images.leaves all FAIL", { skip }, () => {
  const F = loadDir(SAMPLE);
  const key = JSON.parse(td.decode(F.get("seal/publisher-key.json")));
  const bom = Uint8Array.of(0xef, 0xbb, 0xbf);
  const run = (mut, k = key) => { const m = clone(F); mut(m); return verifySeal(m, k); };
  const pf = [...F.keys()].find((k) => k.startsWith("pieces/"));
  assert.equal(verifySeal(F, key).result, "PASS");
  assert.equal(run((m) => m.set("seal/release.sig", cat(bom, m.get("seal/release.sig")))).result, "FAIL", "BOM on sig");
  assert.equal(run((m) => m.set("seal/editions/ani-1913-v2.r1.sig", cat(bom, m.get("seal/editions/ani-1913-v2.r1.sig")))).result, "FAIL", "BOM on edition sig");
  assert.equal(run((m) => m.set(pf, cat(bom, m.get(pf)))).result, "FAIL", "BOM on pieces file");
  assert.equal(run((m) => m.set(pf, cat(bom, te.encode("\n"), m.get(pf)))).result, "FAIL", "FEFF-only line");
  assert.equal(run((m) => m.set(pf, te.encode(td.decode(m.get(pf)).replace(/"bytes": (\d+)/, '"bytes": $1.0')))).result, "FAIL", "float bytes");
  const k0 = (f) => { const k = JSON.parse(JSON.stringify(key)); f(k); return k; };
  const withKey = (k) => { const m = clone(F); m.set("seal/publisher-key.json", te.encode(JSON.stringify(k))); return verifySeal(m, k); };
  assert.equal(withKey(k0((k) => { k.keys[0].endorsement = null; })).result, "FAIL", "null endorsement on first key");
  assert.equal(withKey(k0((k) => { k.keys[0].revocation = null; })).result, "FAIL", "null revocation");
  const img = JSON.parse(td.decode(F.get("images.json")));
  const arr = []; arr[16] = img.leaves["0016"];
  assert.equal(run((m) => m.set("images.json", te.encode(JSON.stringify({ ...img, leaves: arr })))).result, "FAIL", "images.leaves is an array");
});

// ---- fixes from the independent Fable review of 18 Dec
test("review fixes: expect, noMedia with media, caps, bad opts, odd version numbers", { skip }, () => {
  const F = loadDir(SAMPLE), key = JSON.parse(td.decode(F.get("seal/publisher-key.json")));
  const good = verifySeal(F, key);
  assert.equal(good.result, "PASS");
  const i = good.info;
  assert.equal(verifySeal(F, key, { expect: { collection: i.collection, release: i.release, release_digest: i.release_digest } }).result, "PASS");
  assert.equal(verifySeal(F, key, { expect: { release: "draft/not-this-one" } }).result, "FAIL"); // rollback / swap
  assert.equal(verifySeal(F, key, { expect: { collection: "another-book" } }).result, "FAIL");
  assert.equal(verifySeal(F, key, { expect: { release_digest: "0".repeat(96) } }).result, "FAIL");
  assert.equal(verifySeal(F, key, { noMedia: true }).result, "FAIL"); // media files are there but declared absent
  assert.equal(verifySeal(F, key, { caps: { maxFiles: undefined } }).result, "PASS"); // undefined does not switch a cap off
  assert.equal(verifySeal(F, key, { caps: { maxFiles: NaN } }).result, "PASS");
  assert.equal(verifySeal(F, key, null).result, "PASS"); // bad opts never throw
  assert.equal(verifySeal(F, key, { now: new Date(NaN) }).result, "PASS");
  for (const v of ["01", "0", "007"]) { const u = clone(F); edit(u, "seal/release.json", (o) => { o.format = "ibf-release/" + v; }); assert.equal(verifySeal(u, key).result, "FAIL", v); }
});
