// K17: the release history (spec rev 2, ED7). Runtime-neutral.
//   historyHash(history)         -> 96 hex: H("IBF_HISTORY_v1" || JCS(history))
//   checkHistory(history, ctx)   -> { ok, errors }
//   isExtension(old, next)       -> { ok, errors }   the reader's extension rule
// ctx: { collection, release_number, release_root, prev_release_root, history_hash (from the signed payload), trusted? (an older history the reader holds) }
// The two prev_* hashes are only checked for shape (96 hex or ""): their formula and tag are OPEN in the spec (ED7), so they are not recomputed.
// Written to the ED7 text of rev 2 (every entry has every field; the last release_digest is ""). The schema ibf-history.schema.json still describes
// the older shape and is NOT used here (D7 is decided by the sealer owner).
import { sha3Hex } from "./lib/crypto.mjs";

const jcsStr = (o) => Array.isArray(o) ? "[" + o.map(jcsStr).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}" : JSON.stringify(o);
export const historyHash = (h) => sha3Hex("IBF_HISTORY_v1" + jcsStr(h));
const E_KEYS = ["release_number", "edition_id", "seal_version", "release_root", "release_digest", "prev_edition_records_hash", "prev_redaction_log_hash"].sort().join();
const H96 = /^[0-9a-f]{96}$/, H96E = /^([0-9a-f]{96})?$/;
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

export function checkHistory(h, ctx) {
  const errors = [], bad = (m) => errors.push(m);
  if (!isObj(h) || Object.keys(h).sort().join() !== "collection,entries,format") return { ok: false, errors: ["history must hold exactly format, collection and entries"] };
  if (h.format !== "ibf-history/1") bad("format must be ibf-history/1");
  if (h.collection !== ctx.collection) bad("collection does not match this release");
  const E = h.entries;
  if (!Array.isArray(E) || !E.length) return { ok: false, errors: [...errors, "entries must be a non-empty list"] };
  E.forEach((e, i) => {
    const at = `entries[${i}]`, n = i + 1;
    if (!isObj(e) || Object.keys(e).sort().join() !== E_KEYS) { bad(`${at}: must hold exactly release_number, edition_id, seal_version, release_root, release_digest, prev_edition_records_hash, prev_redaction_log_hash`); return; }
    if (e.release_number !== n) bad(`${at}: release_number must be ${n} (numbered 1..N without gaps)`);
    if (e.edition_id !== `${h.collection}.r${n}`) bad(`${at}: edition_id must be ${h.collection}.r${n}`);
    if (e.seal_version !== 1 && e.seal_version !== 2) bad(`${at}: seal_version must be 1 or 2`);
    if (!H96.test(e.release_root)) bad(`${at}: release_root must be 96 lowercase hex`);
    const last = i === E.length - 1;
    if (last ? e.release_digest !== "" : !H96.test(e.release_digest)) bad(`${at}: release_digest must be ${last ? "empty in the last entry (it includes history_hash)" : "96 lowercase hex"}`);
    for (const k of ["prev_edition_records_hash", "prev_redaction_log_hash"]) { if (!H96E.test(e[k])) bad(`${at}.${k}: must be 96 lowercase hex or empty`); else if (i === 0 && e[k] !== "") bad(`${at}.${k}: must be empty in entry 1`); }
  });
  if (errors.length) return { ok: false, errors };
  const L = E[E.length - 1];
  if (L.seal_version !== 2) bad("the last entry is this release and must have seal_version 2");
  if (L.release_number !== ctx.release_number) bad("the last entry is not this release (release_number)");
  if (L.release_root !== ctx.release_root) bad("the last entry's release_root is not this release's root");
  if (E.length > 1 ? E[E.length - 2].release_root !== ctx.prev_release_root : ctx.prev_release_root !== "") bad("the entry before the last must carry prev_release_root (empty in release 1)");
  if (typeof ctx.history_hash === "string" && historyHash(h) !== ctx.history_hash) bad("history_hash does not match the history (K17)");
  if (ctx.trusted) { const x = isExtension(ctx.trusted, h); if (!x.ok) errors.push(...x.errors); }
  return { ok: errors.length === 0, errors };
}

/** A reader that holds an older history MUST refuse a new one that is not an extension of it (ED7). */
export function isExtension(old, next) {
  const errors = [];
  const o = old?.entries, n = next?.entries;
  if (!Array.isArray(o) || !Array.isArray(n)) return { ok: false, errors: ["both histories need entries"] };
  if (old.collection !== next.collection) errors.push("the collection differs");
  if (n.length < o.length) errors.push("the new history is shorter than the one held (roll-back)");
  for (let i = 0; i < Math.min(o.length, n.length); i++) {
    for (const k of ["release_number", "edition_id", "release_root"]) if (o[i][k] !== n[i][k]) errors.push(`entry ${i + 1}: ${k} differs from the history held` + (k === "release_root" ? " (a fork)" : ""));
    if (o[i].release_digest !== "" && o[i].release_digest !== n[i].release_digest) errors.push(`entry ${i + 1}: release_digest differs from the history held`);
  }
  return { ok: errors.length === 0, errors };
}
