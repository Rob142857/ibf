// K18: the release payload (ED1 to ED5c, KY2 to KY4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRelease, releaseDigest } from "../release2.mjs";

const hh = (c) => c.repeat(96), C = "bk-one";
const pay = (o = {}) => ({ format: "ibf-release/2", publisher: "Pub", collection: C, release: "r2", edition_id: `${C}.r2`, release_number: 2, count: 10, public_count: 8, release_root: hh("1"), manifest_hash: hh("2"), prev_release_root: hh("3"), history_hash: hh("4"), changes_hash: hh("5"), key_id: hh("6"), recovery_key_hash: hh("7"), profile: "text-book/1", sig_alg: "ML-DSA-87", text_basis: "as-printed", embeddings_manifest_hash: "", media_ruleset: "ibf-media/1", unicode_version: "16.0", signed_at: "2026-12-18T02:00:00Z", rights_claim: { claimant: "Pub", basis: "pd", asserted_at: "2026-12-18T01:00:00Z" }, ...o });
const ctx = (o = {}) => ({ collection: C, release_root: hh("1"), manifest_hash: hh("2"), history_hash: hh("4"), changes_hash: hh("5"), prev_release_root: hh("3"), signer_fingerprint: hh("6"), book: { profile: "text-book/1", text_basis: "as-printed" }, public_count: 8, prev_recovery_key_hash: hh("7"), key: { valid_from: "2026-12-01T00:00:00Z" }, anchor: { status: "present-not-checked" }, ...o });
const errs = (p, c) => checkRelease(p, ctx(c)).errors.join(" | ");

test("K18: a correct payload passes, and the digest is stable", () => {
  const r = checkRelease(pay(), ctx());
  assert.deepEqual(r, { ok: true, errors: [], trust: { proven: true, reason: "" }, anchored: "present-not-checked", warnings: ["WARN anchor: status \"present-not-checked\" is as given by the caller; anchor not verified by this checker (ED6)"] });
  assert.match(releaseDigest(pay()), /^[0-9a-f]{96}$/);
  assert.notEqual(releaseDigest(pay()), releaseDigest(pay({ count: 11 })));
});

test("K18: shape: all fields, none extra", () => {
  const p = pay(); delete p.signed_at; assert.match(errs(p), /signed_at: missing/);
  assert.match(errs({ ...pay(), extra: 1 }), /extra: field is not in the release payload/);
  assert.match(errs(pay({ rights_claim: { claimant: "x", basis: "y" } })), /rights_claim/);
  assert.match(errs(pay({ signed_at: "2026-12-18T02:00:00.5Z" })), /signed_at must be a real/);
  assert.match(errs(pay({ unicode_version: "15.0" })), /unicode_version/);
  assert.match(errs(pay({ sig_alg: "RSA" })), /sig_alg/);
});

test("K18: ED2 to ED5 links", () => {
  assert.match(errs(pay({ edition_id: `${C}.r3` })), /ED2/);
  assert.match(errs(pay({ prev_release_root: hh("9") })), /ED3/);
  assert.match(errs(pay({ release_number: 1, edition_id: `${C}.r1` })), /ED3|changes_hash is empty in release 1/);
  assert.equal(checkRelease(pay({ release_number: 1, edition_id: `${C}.r1`, prev_release_root: "", changes_hash: "" }), ctx({ prev_release_root: "", changes_hash: "" })).ok, true);
  assert.match(errs(pay({ key_id: hh("9") })), /ED4: key_id/);
  assert.match(errs(pay(), { book: { profile: "page-image-book/1", text_basis: "as-printed" } }), /ED4: profile/);
  assert.match(errs(pay(), { book: { profile: "text-book/1", text_basis: "corrected" } }), /ED4: text_basis/);
  assert.match(errs(pay({ public_count: 11 })), /ED5: public_count is above count/);
  assert.match(errs(pay(), { public_count: 7 }), /not the number of public manifest entries/);
  assert.match(errs(pay({ release_root: hh("9") })), /release_root does not match/);
  assert.match(errs(pay({ manifest_hash: hh("9") })), /manifest_hash does not match/);
  assert.match(errs(pay({ history_hash: hh("9") })), /history_hash does not match/);
  assert.match(errs(pay({ changes_hash: hh("9") })), /changes_hash does not match/);
});

test("K18: O14 media_ruleset form", () => {
  assert.match(errs(pay({ media_ruleset: "ibf-media/01" })), /O14/);
  assert.match(errs(pay({ media_ruleset: "ibf-media/0" })), /O14/);
  assert.equal(checkRelease(pay({ media_ruleset: "ibf-media/12" }), ctx()).ok, true);
});

test("K18: ED5b recovery key repeats unchanged", () => {
  assert.match(errs(pay({ recovery_key_hash: hh("8") })), /ED5b: recovery_key_hash changed/);
  assert.match(errs(pay({ recovery_key_hash: "abc" })), /ED5b/);
  assert.equal(checkRelease(pay({ recovery_key_hash: "" }), ctx({ prev_recovery_key_hash: "" })).ok, true);
});

test("K18: key time rules (KY2, KY3) use signed_at, never asserted_at", () => {
  assert.match(errs(pay({ signed_at: "2026-11-30T00:00:00Z" })), /KY2: signed_at is before/);
  assert.match(errs(pay(), { key: { valid_from: "2026-12-01T00:00:00Z", successor_valid_from: "2026-12-18T02:00:00Z" } }), /KY2: signed_at is at or after the next key/);
  assert.match(errs(pay(), { key: { valid_from: "2026-12-01T00:00:00Z", revoked_at: "2026-12-18T02:00:00Z" } }), /KY3/);
  // asserted_at before valid_from does NOT matter
  assert.equal(checkRelease(pay({ rights_claim: { claimant: "x", basis: "y", asserted_at: "2020-01-01T00:00:00Z" } }), ctx()).ok, true);
});

test("K18: GV2/ED6 no anchor is a FAIL", () => {
  const r = checkRelease(pay(), ctx({ anchor: undefined }));
  assert.equal(r.ok, false); assert.match(r.errors.join(), /GV2\/ED6/); assert.equal(r.anchored, "none");
});

test("K18: KY4 revoked key, anchor status (ED6)", () => {
  const key = { valid_from: "2026-12-01T00:00:00Z", revoked_at: "2026-12-20T00:00:00Z" };
  const none = checkRelease(pay(), ctx({ key }));
  assert.equal(none.errors.length, 0);
  assert.equal(none.ok, true); assert.equal(none.trust.proven, false); assert.match(none.trust.reason, /KY4/);
  const v = checkRelease(pay(), ctx({ key, anchor: { status: "verified", time: "2026-12-18T03:00:00Z" } }));
  assert.equal(v.trust.proven, true); assert.equal(v.anchored, "verified");
  const late = checkRelease(pay(), ctx({ key, anchor: { status: "verified", time: "2026-12-21T00:00:00Z" } }));
  assert.equal(late.trust.proven, false);
  assert.equal(checkRelease(pay(), ctx({ key, anchor: { status: "present-not-checked" } })).trust.proven, false);
  assert.match(v.warnings.join(), /anchor not verified by this checker/);
  const fut = checkRelease(pay(), ctx({ key, now: "2026-12-19T00:00:00Z" }));
  assert.match(fut.warnings.join(), /revoked_at is in the future/); assert.equal(fut.trust.proven, false);
  assert.doesNotMatch(checkRelease(pay(), ctx({ key, now: "2026-12-21T00:00:00Z" })).warnings.join(), /future/);
});
