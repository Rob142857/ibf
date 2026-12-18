// K20: content ids (CID1): every cid recomputes from the sealed digest; public items only; no folder_cid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cidFromDigestHex, checkCids } from "../cids2.mjs";
import { sha3Hex } from "../lib/crypto.mjs";

const C = "bk-one", te = new TextEncoder();
// independent base32 decode, to prove the bytes of the cid are 01 55 15 30 + the digest
const unb32 = (s) => { const A = "abcdefghijklmnopqrstuvwxyz234567"; let bits = 0, v = 0; const out = []; for (const c of s) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; v &= (1 << bits) - 1; } } return out; };

test("K20: the cid is CIDv1 / raw / sha3-384 in lower-case base32", () => {
  const d = sha3Hex(te.encode("hello"));
  const cid = cidFromDigestHex(d);
  assert.match(cid, /^b[a-z2-7]+$/);
  const bytes = unb32(cid.slice(1));
  assert.deepEqual(bytes.slice(0, 4), [0x01, 0x55, 0x15, 0x30]);
  assert.equal(bytes.slice(4).map((b) => b.toString(16).padStart(2, "0")).join(""), d);
  assert.equal(cid.length, 1 + Math.ceil(52 * 8 / 5));
});

const d1 = sha3Hex(te.encode("one")), d2 = sha3Hex(te.encode("two"));
const ctx = () => ({ digests: new Map([[`${C}/~file/a`, d1], [`${C}/~blob/b`, d2]]), publicIds: new Set([`${C}/~file/a`, `${C}/~blob/b`]) });
const ent = (id, d, o = {}) => ({ id, of: "file", cid: cidFromDigestHex(d), tree_cid: "", import_params: "", ...o });
const errs = (f, c = ctx()) => checkCids(f, c).errors.join(" | ");

test("K20: good entries pass; every wrong cid, extra key, non-public id or bad `of` fails", () => {
  assert.deepEqual(checkCids([ent(`${C}/~file/a`, d1), ent(`${C}/~blob/b`, d2)], ctx()), { ok: true, errors: [] });
  assert.match(errs([ent(`${C}/~file/a`, d2)]), /cid does not recompute/);
  assert.match(errs([ent(`${C}/~file/a`, d1, { folder_cid: "x" })]), /no folder_cid/);
  const c = ctx(); c.publicIds.delete(`${C}/~file/a`);
  assert.match(errs([ent(`${C}/~file/a`, d1)], c), /public items only/);
  assert.match(errs([ent(`${C}/~file/a`, d1, { of: "blob" })]), /of must be "file"/);
  assert.match(errs([ent(`${C}/~file/a`, d1), ent(`${C}/~file/a`, d1)]), /listed twice/);
  assert.match(errs([ent(`${C}/~file/zzz`, d1)]), /not a public piece|no sealed file digest/);
  assert.match(errs({}), /must be a list/);
  assert.match(errs([ent(`${C}/~file/a`, d1, { tree_cid: 5 })]), /tree_cid must be a string/);
});
