// K18: the release payload (spec rev 2: ED1 to ED5c, ED6, KY2 to KY4). Runtime-neutral. It does not verify the signature (verifySeal / the proof layer do).
//   releaseDigest(payload) -> 96 hex: H("IBF_RELEASE_v2" || JCS(payload))
//   checkRelease(payload, ctx) -> { ok, errors, trust: { proven, reason }, anchored, warnings }
// ctx (everything the caller has already worked out from the package):
//   collection, release_root, manifest_hash, history_hash, changes_hash-expected ("" in release 1),
//   prev_release_root (from the history), signer_fingerprint, book: { profile, text_basis }, public_count (public manifest entries),
//   prev_recovery_key_hash? (release N-1's), key: { valid_from, successor_valid_from?, revoked_at? }, anchor?: { status, time? }
// KY4: a key that has been revoked proves only a release anchored (status "verified") BEFORE revoked_at; otherwise trust.proven is false with a reason.
// Anchor schemes are not verified here (OPEN in the spec): the caller says what it checked. No anchor at all is a FAIL (GV2/ED6).
import { sha3Hex } from "./lib/crypto.mjs";

const jcsStr = (o) => Array.isArray(o) ? "[" + o.map(jcsStr).join(",") + "]" : o && typeof o === "object" ? "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}" : JSON.stringify(o);
export const releaseDigest = (p) => sha3Hex("IBF_RELEASE_v2" + jcsStr(p));
const KEYS = ["format", "publisher", "collection", "release", "edition_id", "release_number", "count", "public_count", "release_root", "manifest_hash", "prev_release_root", "history_hash", "changes_hash", "key_id", "recovery_key_hash", "profile", "sig_alg", "text_basis", "embeddings_manifest_hash", "media_ruleset", "unicode_version", "signed_at", "rights_claim"];
const H96 = /^[0-9a-f]{96}$/, H96E = /^([0-9a-f]{96})?$/;
const TIME = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]Z$/;
const realTime = (t) => typeof t === "string" && TIME.test(t) && new Date(t).toISOString().slice(0, 19) + "Z" === t;
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

export function checkRelease(p, ctx) {
  const errors = [], bad = (m) => errors.push(m);
  const trust = { proven: true, reason: "" }, warnings = [];
  const anchored = ctx.anchor?.status || "none";
  if (ctx.anchor) warnings.push(`WARN anchor: status "${anchored}" is as given by the caller; anchor not verified by this checker (ED6)`);
  if (!isObj(p)) return { ok: false, errors: ["the release payload is not an object"], trust: { proven: false, reason: "no payload" }, anchored };
  for (const k of Object.keys(p)) if (!KEYS.includes(k)) bad(`${k}: field is not in the release payload (ED1)`);
  for (const k of KEYS) if (!(k in p)) bad(`${k}: missing (every field is always present, ED1)`);
  if (errors.length) return { ok: false, errors, trust: { proven: false, reason: "payload shape" }, anchored };
  if (p.format !== "ibf-release/2") bad("format must be ibf-release/2");
  if (typeof p.media_ruleset === "string" && !/^ibf-media\/[1-9][0-9]*$/.test(p.media_ruleset)) bad("O14: media_ruleset must match ^ibf-media/[1-9][0-9]*$");
  // GV2 (decided 18 Dec) and ED6: every /2 release needs a time anchor; without one it is not a valid /2 release
  if (!ctx.anchor) bad("GV2/ED6: a /2 release has no anchor; an anchor is required for every /2 release");
  for (const k of ["publisher", "release", "media_ruleset"]) if (typeof p[k] !== "string" || !p[k]) bad(`${k}: must be a non-empty string`);
  if (p.collection !== ctx.collection) bad("collection does not match the package");
  if (!isInt(p.release_number, 1, 9999)) bad("release_number must be an integer from 1 to 9999");
  if (p.edition_id !== `${p.collection}.r${p.release_number}`) bad("ED2: edition_id must equal <collection>.r<release_number>");
  if (!isInt(p.count, 0, Number.MAX_SAFE_INTEGER) || !isInt(p.public_count, 0, Number.MAX_SAFE_INTEGER)) bad("count and public_count must be integers");
  else {
    if (p.public_count > p.count) bad("ED5: public_count is above count");
    if (typeof ctx.public_count === "number" && p.public_count !== ctx.public_count) bad(`K18: public_count ${p.public_count} is not the number of public manifest entries (${ctx.public_count})`);
  }
  for (const [k, want] of [["release_root", ctx.release_root], ["manifest_hash", ctx.manifest_hash], ["history_hash", ctx.history_hash]]) {
    if (!H96.test(p[k])) bad(`${k}: must be 96 lowercase hex`); else if (want !== undefined && p[k] !== want) bad(`${k} does not match the package`);
  }
  if (!H96E.test(p.changes_hash) || (p.release_number === 1) !== (p.changes_hash === "")) bad("changes_hash is empty in release 1 and 96 hex after it (ED8)");
  else if (ctx.changes_hash !== undefined && p.changes_hash !== ctx.changes_hash) bad("changes_hash does not match the change list");
  if (!H96E.test(p.prev_release_root) || (p.release_number === 1) !== (p.prev_release_root === "")) bad("ED3: prev_release_root is empty in release 1 and the previous root after it");
  else if (ctx.prev_release_root !== undefined && p.prev_release_root !== ctx.prev_release_root) bad("ED3: prev_release_root is not the previous release's root in the history");
  if (!H96.test(p.key_id)) bad("key_id: must be 96 lowercase hex"); else if (ctx.signer_fingerprint !== undefined && p.key_id !== ctx.signer_fingerprint) bad("ED4: key_id is not the fingerprint of the signing key");
  if (ctx.book) { if (p.profile !== ctx.book.profile) bad("ED4: profile differs from book.json and the sealed book piece"); if (p.text_basis !== ctx.book.text_basis) bad("ED4: text_basis differs from book.json and the sealed book piece"); }
  if (!["page-image-book/1", "text-book/1"].includes(p.profile)) bad("profile is not a known profile");
  if (!["as-printed", "corrected"].includes(p.text_basis)) bad("text_basis must be as-printed or corrected");
  if (p.sig_alg !== "ML-DSA-87") bad("sig_alg must be ML-DSA-87");
  if (p.unicode_version !== "16.0") bad("unicode_version must be 16.0");
  if (!H96E.test(p.embeddings_manifest_hash)) bad("embeddings_manifest_hash: must be 96 hex or empty");
  // ED5b: the recovery key may be set only in release 1 and must repeat unchanged (KY6)
  if (!H96E.test(p.recovery_key_hash)) bad("ED5b: recovery_key_hash must be 96 hex or empty");
  else if (p.release_number > 1 && ctx.prev_recovery_key_hash !== undefined && p.recovery_key_hash !== ctx.prev_recovery_key_hash) bad("ED5b: recovery_key_hash changed after release 1 (it may be set only in release 1 and must repeat unchanged)");
  if (!realTime(p.signed_at)) bad("ED5c: signed_at must be a real YYYY-MM-DDTHH:MM:SSZ");
  const rc = p.rights_claim;
  if (!isObj(rc) || Object.keys(rc).sort().join() !== "asserted_at,basis,claimant" || typeof rc.claimant !== "string" || typeof rc.basis !== "string" || !realTime(rc.asserted_at)) bad("rights_claim must be {claimant, basis, asserted_at} with a real time");
  // KY2 and KY3: key validity is judged by signed_at only, never rights_claim.asserted_at
  const k = ctx.key;
  if (k && realTime(p.signed_at)) {
    if (p.signed_at < k.valid_from) bad("KY2: signed_at is before the signing key's valid_from");
    if (k.successor_valid_from && p.signed_at >= k.successor_valid_from) bad("KY2: signed_at is at or after the next key's valid_from");
    if (k.revoked_at && p.signed_at >= k.revoked_at) bad("KY3: signed_at is at or after the key's revoked_at; the release is refused");
    // KY4: a revoked key proves a release only when an anchor verified earlier than revoked_at exists
    if (k.revoked_at) {
      const now = ctx.now || new Date().toISOString().slice(0, 19) + "Z";
      if (k.revoked_at > now) warnings.push("WARN KY4: revoked_at is in the future; a revocation is recorded when it happens, so this history is bad");
      const a = ctx.anchor;
      if (!(a && a.status === "verified" && a.time && a.time < k.revoked_at)) { trust.proven = false; trust.reason = "KY4: the signing key was revoked and there is no verified anchor earlier than the revocation"; }
    }
  }
  return { ok: errors.length === 0, errors, trust, anchored, warnings };
}
