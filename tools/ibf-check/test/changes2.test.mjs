// K16: the change list (ED8): shape, hash, links to the signed payload, recompute against the previous manifest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkChanges, changesHash } from "../changes2.mjs";

const C = "bk-one", hh = (c) => c.repeat(96), ROOT0 = hh("0");
const prev = new Map([[`${C}/0001`, hh("1")], [`${C}/0002`, hh("2")], [`${C}/0003`, hh("3")]]);
const cur = new Map([[`${C}/0001`, hh("1")], [`${C}/0002`, hh("a")], [`${C}/0003`, hh("3")], [`${C}/0004`, hh("4")], [`${C}/~layer/w/x`, hh("5")]]);
const rec = (o = {}) => ({ format: "ibf-changes/1", edition_id: `${C}.r2`, from_edition_id: `${C}.r1`, from_release_root: ROOT0, change_class: "significant", reseal_of: "", added: [`${C}/0004`, `${C}/~layer/w/x`], withdrawn: [`${C}/0003`], changed: [{ id: `${C}/0002`, old_h: hh("2"), new_h: hh("a") }], ...o });
const ctx = (r, o = {}) => ({ collection: C, edition_id: `${C}.r2`, release_number: 2, prev_release_root: ROOT0, changes_hash: changesHash(r), manifest: cur, prevManifest: prev, withdrawalAnchors: new Set([`${C}/0003`]), ...o });
const errs = (r, o) => checkChanges(r, ctx(r, o)).errors.join(" | ");

test("K16: a correct change list passes, with and without the previous manifest", () => {
  const r = rec();
  assert.deepEqual(checkChanges(r, ctx(r)), { ok: true, errors: [] });
  assert.equal(checkChanges(r, ctx(r, { prevManifest: undefined, withdrawalAnchors: undefined })).ok, true);
});

test("K16: release 1 has no list and an empty changes_hash", () => {
  assert.equal(checkChanges(null, { release_number: 1, changes_hash: "" }).ok, true);
  assert.match(checkChanges(rec(), { release_number: 1, changes_hash: "" }).errors[0], /no change list/);
  assert.match(checkChanges(null, { release_number: 1, changes_hash: hh("a") }).errors[0], /empty in release 1/);
  assert.match(checkChanges(undefined, ctx(rec())).errors[0], /missing/);
});

test("K16: shape (no removed, required fields, order, ids, classes)", () => {
  assert.match(errs({ ...rec(), removed: [] }), /no removed list/);
  const noClass = rec(); delete noClass.change_class; assert.match(errs(noClass), /change_class: missing/);
  assert.match(errs(rec({ change_class: "big" })), /change_class must be/);
  assert.match(errs(rec({ added: [`${C}/~layer/w/x`, `${C}/0004`] })), /byte order/);
  assert.match(errs(rec({ added: [`${C}/0004`, `${C}/0004`] })), /byte order/);
  assert.match(errs(rec({ added: ["nope"] })), /list of piece ids/);
  assert.match(errs(rec({ changed: [{ id: `${C}/0002`, old_h: hh("2"), new_h: hh("2") }] })), /same old and new hash/);
  assert.match(errs(rec({ changed: [{ id: `${C}/0002`, old_h: "x", new_h: hh("a") }] })), /96-hex/);
  assert.match(errs(rec({ format: "ibf-changes/2" })), /format must be/);
});

test("K16: links to the payload (edition ids, from_release_root, reseal_of, hash)", () => {
  assert.match(errs(rec({ edition_id: `${C}.r3` })), /edition_id does not match/);
  assert.match(errs(rec({ from_edition_id: `${C}.r5` })), /previous edition/);
  assert.match(errs(rec({ from_release_root: hh("9") })), /from_release_root must equal prev_release_root/);
  assert.match(errs(rec({ reseal_of: ROOT0 })), /reseal_of must be empty/);
  assert.equal(checkChanges(rec({ change_class: "reseal-only", reseal_of: ROOT0 }), ctx(rec({ change_class: "reseal-only", reseal_of: ROOT0 }))).ok, true);
  assert.match(errs(rec({ change_class: "reseal-only", reseal_of: hh("9") })), /reseal_of must be the old release_root/);
  assert.match(checkChanges(rec(), ctx(rec(), { changes_hash: hh("f") })).errors.join(), /does not match the change list/);
  assert.match(checkChanges(rec(), ctx(rec(), { changes_hash: "" })).errors.join(), /empty but release_number is above 1/);
});

test("K16: against the manifests (new_h, added, changed, never removed, withdrawn)", () => {
  assert.match(errs(rec({ changed: [{ id: `${C}/0002`, old_h: hh("2"), new_h: hh("b") }] })), /new_h of .* is not its hash/);
  assert.match(errs(rec({ added: [`${C}/0004`] })), /added: must be exactly the ids new/);
  assert.match(errs(rec({ added: [`${C}/0004`, `${C}/0009`, `${C}/~layer/w/x`] })), /not a public piece of this manifest/);
  assert.match(errs(rec({ changed: [] })), /changed: must be exactly/);
  assert.match(errs(rec({ changed: [{ id: `${C}/0002`, old_h: hh("9"), new_h: hh("a") }] })), /old_h of .* is not its hash in the previous/);
  assert.match(errs(rec(), { prevManifest: new Map([...prev, [`${C}/0007`, hh("7")]]) }), /never removed/);
  assert.match(errs(rec({ withdrawn: [] })), /withdrawn: must be exactly/);
});
