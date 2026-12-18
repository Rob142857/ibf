// K16: the change list between editions (spec rev 2, ED8). Runtime-neutral.
//   changesHash(record)          -> 96 hex: H("IBF_CHANGES_v1" || JCS(record))
//   checkChanges(record, ctx)    -> { ok, errors }
// ctx: { collection, edition_id, release_number, prev_release_root, changes_hash (from the signed payload),
//        manifest: Map id -> h of the PUBLIC entries of this release,
//        prevManifest?: Map id -> h of the previous release (turns on the full recompute: added, changed, never-removed),
//        withdrawalAnchors?: Set of ids anchored by a public withdrawal layer record that is in `added` (turns on the withdrawn check) }
// Not here yet: the reseal test (rebuilds old-version sealed forms: needs the /1 sealer forms) and the ED14 ISBN WARN.
import { sha3Hex } from "./lib/crypto.mjs";
import { idError } from "./forms2.mjs";

const jcsStr = (o) => Array.isArray(o) ? "[" + o.map(jcsStr).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}" : JSON.stringify(o);
export const changesHash = (record) => sha3Hex("IBF_CHANGES_v1" + jcsStr(record));
const KEYS = ["format", "edition_id", "from_edition_id", "from_release_root", "change_class", "reseal_of", "added", "withdrawn", "changed"];
const HEX96 = /^[0-9a-f]{96}$/;
const CLASSES = ["reseal-only", "minor-correction", "significant"];
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const inOrder = (a) => a.every((x, i) => i === 0 || a[i - 1] < x);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export function checkChanges(record, ctx) {
  const errors = [], bad = (m) => errors.push(m);
  const first = ctx.release_number === 1;
  if (first) {   // release 1 has no change list and its changes_hash is ""
    if (record !== undefined && record !== null) bad("release 1 must have no change list (ED8)");
    if (ctx.changes_hash !== "") bad("changes_hash must be empty in release 1 (ED8)");
    return { ok: !errors.length, errors };
  }
  if (!isObj(record)) return { ok: false, errors: ["the change list is missing but release_number is above 1 (ED8)"] };
  const ks = Object.keys(record).sort().join(), want = [...KEYS].sort().join();
  if (ks !== want) {
    for (const k of Object.keys(record)) if (!KEYS.includes(k)) bad(`${k}: field is not in the change list` + (k === "removed" ? " (ED8: there is no removed list)" : ""));
    for (const k of KEYS) if (!(k in record)) bad(`${k}: missing`);
    return { ok: false, errors };
  }
  if (record.format !== "ibf-changes/1") bad("format must be ibf-changes/1");
  if (record.edition_id !== ctx.edition_id) bad("edition_id does not match this release");
  const m = /^(.*)\.r([1-9][0-9]{0,3})$/.exec(ctx.edition_id || "");
  if (m && record.from_edition_id !== `${m[1]}.r${Number(m[2]) - 1}`) bad("from_edition_id must be the previous edition of the same collection");
  if (record.from_release_root !== ctx.prev_release_root) bad("from_release_root must equal prev_release_root (K16)");
  if (!CLASSES.includes(record.change_class)) bad("change_class must be reseal-only, minor-correction or significant");
  if (record.change_class === "reseal-only") { if (record.reseal_of !== ctx.prev_release_root) bad("reseal_of must be the old release_root when change_class is reseal-only (ED8)"); }
  else if (record.reseal_of !== "") bad("reseal_of must be empty unless change_class is reseal-only (ED8)");
  const listOk = (name) => {
    const a = record[name];
    if (!Array.isArray(a) || !a.every((x) => typeof x === "string" && !idError(x, ctx.collection))) { bad(`${name}: must be a list of piece ids`); return false; }
    if (!inOrder(a)) { bad(`${name}: must be in byte order with no repeats`); return false; }
    return true;
  };
  const addedOk = listOk("added"), wdOk = listOk("withdrawn");
  const ch = record.changed;
  let chOk = Array.isArray(ch) && ch.every((c) => isObj(c) && Object.keys(c).sort().join() === "id,new_h,old_h" && typeof c.id === "string" && !idError(c.id, ctx.collection) && HEX96.test(c.old_h) && HEX96.test(c.new_h));
  if (!chOk) bad("changed: must be a list of {id, old_h, new_h} with 96-hex hashes");
  else if (!inOrder(ch.map((c) => c.id))) { bad("changed: ids must be in byte order with no repeats"); chOk = false; }
  else for (const c of ch) if (c.old_h === c.new_h) bad(`changed: ${c.id} has the same old and new hash`);
  const M = ctx.manifest;
  if (addedOk) for (const id of record.added) if (!M.has(id)) bad(`added: ${id} is not a public piece of this manifest`);
  if (wdOk) for (const id of record.withdrawn) if (!M.has(id)) bad(`withdrawn: ${id} is not a public piece of this manifest`);
  if (chOk) for (const c of ch) if (M.get(c.id) !== c.new_h) bad(`changed: new_h of ${c.id} is not its hash in this manifest`);
  if (wdOk && ctx.withdrawalAnchors && !sameSet(record.withdrawn, [...ctx.withdrawalAnchors].sort())) bad("withdrawn: must be exactly the ids anchored by a public withdrawal record that is in added (ED8)");
  if (ctx.prevManifest) {
    const P = ctx.prevManifest;
    for (const id of P.keys()) if (!M.has(id)) bad(`${id}: a public piece of the previous edition is missing from this one; public pieces are never removed (ED8)`);
    if (addedOk) { const exp = [...M.keys()].filter((id) => !P.has(id)).sort(); if (!sameSet(record.added, exp)) bad(`added: must be exactly the ids new in this manifest (expected ${exp.length}, listed ${record.added.length})`); }
    if (chOk) {
      const exp = [...M.keys()].filter((id) => P.has(id) && P.get(id) !== M.get(id)).sort();
      if (!sameSet(ch.map((c) => c.id), exp)) bad(`changed: must be exactly the ids in both manifests with a different hash (expected ${exp.length}, listed ${ch.length})`);
      for (const c of ch) if (P.has(c.id) && P.get(c.id) !== c.old_h) bad(`changed: old_h of ${c.id} is not its hash in the previous manifest`);
    }
  }
  if (typeof ctx.changes_hash === "string") {
    if (ctx.changes_hash === "") bad("changes_hash is empty but release_number is above 1 (ED8)");
    else if (!errors.length && changesHash(record) !== ctx.changes_hash) bad("changes_hash does not match the change list (K16)");
  }
  return { ok: errors.length === 0, errors };
}
