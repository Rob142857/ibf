// K17: the release history (ED7): shape, numbering, last entry, hash, extension rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHistory, historyHash, isExtension } from "../history2.mjs";

const C = "bk-one", hh = (c) => c.repeat(96);
const mk = (n) => ({ format: "ibf-history/1", collection: C, entries: Array.from({ length: n }, (_, i) => ({ release_number: i + 1, edition_id: `${C}.r${i + 1}`, seal_version: i + 1 < n ? 1 : 2, release_root: hh(String(i + 1)), release_digest: i + 1 < n ? hh("d") : "", prev_edition_records_hash: i ? hh("e") : "", prev_redaction_log_hash: "" })) });
const ctx = (h, o = {}) => { const n = h.entries.length; return { collection: C, release_number: n, release_root: h.entries[n - 1].release_root, prev_release_root: n > 1 ? h.entries[n - 2].release_root : "", history_hash: historyHash(h), ...o }; };
const errs = (h, o) => checkHistory(h, ctx(h, o)).errors.join(" | ");
const ed = (n, f) => { const h = mk(n); f(h); return h; };

test("K17: good histories pass (release 1 and release 3)", () => {
  assert.deepEqual(checkHistory(mk(1), ctx(mk(1))), { ok: true, errors: [] });
  assert.deepEqual(checkHistory(mk(3), ctx(mk(3))), { ok: true, errors: [] });
});

test("K17: shape and numbering", () => {
  assert.match(errs(ed(3, (h) => { h.entries[1].release_number = 3; })), /release_number must be 2/);
  assert.match(errs(ed(3, (h) => { h.entries[1].edition_id = `${C}.r9`; })), /edition_id must be/);
  assert.match(errs(ed(3, (h) => { h.entries[0].seal_version = 3; })), /seal_version/);
  assert.match(errs(ed(3, (h) => { delete h.entries[0].seal_version; })), /must hold exactly/);
  assert.match(errs(ed(3, (h) => { h.entries[0].extra = 1; })), /must hold exactly/);
  assert.match(errs(ed(3, (h) => { h.entries[0].release_digest = ""; })), /release_digest must be 96/);
  assert.match(errs(ed(3, (h) => { h.entries[2].release_digest = hh("d"); })), /empty in the last entry/);
  assert.match(errs(ed(2, (h) => { h.entries[0].prev_edition_records_hash = hh("e"); })), /empty in entry 1/);
  assert.match(errs(ed(2, (h) => { h.entries[1].prev_redaction_log_hash = "xyz"; })), /96 lowercase hex or empty/);
  assert.match(checkHistory({ ...mk(1), extra: 1 }, ctx(mk(1))).errors[0], /exactly format, collection and entries/);
  assert.match(checkHistory({ ...mk(1), entries: [] }, ctx(mk(1))).errors.join(), /non-empty/);
});

test("K17: the last entry is this release; prev root; hash", () => {
  assert.match(errs(mk(3), { release_number: 4 }), /not this release/);
  assert.match(errs(mk(3), { release_root: hh("9") }), /not this release's root/);
  assert.match(errs(mk(3), { prev_release_root: hh("9") }), /prev_release_root/);
  assert.match(errs(mk(1), { prev_release_root: hh("9") }), /prev_release_root/);
  assert.match(errs(ed(3, (h) => { h.entries[2].seal_version = 1; })), /seal_version 2/);
  assert.match(errs(mk(3), { history_hash: hh("f") }), /history_hash does not match/);
});

test("K17: extension rule (a reader holding an older history)", () => {
  const old = mk(2), next = mk(3);
  // the old last entry had no digest; the new one carries it. Make `old` look like a real earlier history: its entry 2 is the last of that history.
  const nextOk = ed(3, (h) => { h.entries[0].release_digest = old.entries[0].release_digest; h.entries[1].release_digest = hh("b"); });
  assert.equal(isExtension(old, nextOk).ok, true);
  assert.equal(checkHistory(nextOk, ctx(nextOk, { trusted: old })).ok, true);
  assert.match(isExtension(next, old).errors.join(), /shorter/);
  assert.match(isExtension(old, ed(3, (h) => { h.entries[0].release_root = hh("9"); })).errors.join(), /fork/);
  assert.match(isExtension(old, ed(3, (h) => { h.entries[0].release_digest = hh("9"); })).errors.join(), /release_digest differs/);
  assert.match(isExtension(old, ed(3, (h) => { h.collection = "other-one"; })).errors.join(), /collection differs/);
});
