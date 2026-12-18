// ibf-proof/2 range-proof checker: a SECOND implementation (Node), written from docs/SEALING.md section 6 and the proof/2 paragraph,
// not from the Rust code. Offline, no dependencies. Apache-2.0.
//   import { checkProof2 } from "./proof2.mjs";  checkProof2(proof, { releaseRoot, collection, release }) -> { result, why }
// result: "PASS" | "PARTIAL" (sound, but the run's end is not proven to be the end of the public pieces: `after` is hidden) | "FAIL".
import { sha3Hex, sha3, mldsaVerify } from "./lib/crypto.mjs";
import { utf8, fromHex, cat, cmpBytes } from "./lib/bytes.mjs";

const H = (s) => sha3Hex(utf8(s));
const jcsStr = (o) => {
  if (Array.isArray(o)) return "[" + o.map(jcsStr).join(",") + "]";
  if (o && typeof o === "object") return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}";
  return JSON.stringify(o);
};
const B2 = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
const keysIs = (o, ks) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join(",") === [...ks].sort().join(",");
/** H3: a piece inside a proof has EXACTLY the sealed fields; text is NFC and free of B2 characters. Returns "" or the reason. */
export function pieceShapeError(x) {
  if (!x || typeof x !== "object") return "piece is not an object";
  if (x.kind === "line") {
    if (!keysIs(x, ["id", "kind", "zone", "text"])) return "line piece has fields other than id, kind, zone, text";
    if (typeof x.text !== "string" || typeof x.zone !== "string" || typeof x.id !== "string") return "line piece field types";
    if (x.text !== x.text.normalize("NFC") || B2.test(x.text)) return "line text is not NFC or holds a banned character (B2)";
    return "";
  }
  if (x.kind === "leaf") {
    if (keysIs(x, ["id", "kind", "printed_page"])) return typeof x.printed_page === "string" ? "" : "printed_page type";
    if (!keysIs(x, ["id", "kind", "printed_page", "image"]) || !keysIs(x.image, ["bytes", "media_type", "sha3_384", "source_sha256"])) return "leaf piece has fields other than the sealed ones";
    return "";
  }
  return "piece kind is not line or leaf";
}
const HEX96 = /^[0-9a-f]{96}$/;
export const rebuildRoot = (n, lo, known, support) => rebuild(n, lo, known, support);
export const pieceHash = (piece) => H("IBF_PIECE_v1" + jcsStr(piece));
const leafHash = (x) => H("IBF_LEAF_v2" + x);
const nodeHash = (x, y) => H("IBF_NODE_v2" + x + y);
export const boundRoot = (count, plain) => H("IBF_ROOT_v2" + String(count) + ":" + plain);
const k2 = (n) => { let k = 1; while (k * 2 < n) k *= 2; return k; }; // largest power of two strictly below n (n >= 2)
const cmp = (a, b) => cmpBytes(utf8(a), utf8(b));

/** Rebuild the plain root of an n-leaf tree from known leaf hashes (start index lo) and the outside-subtree hashes in `support`. */
function rebuild(n, lo, known, support) {
  const hi = lo + known.length - 1;
  let used = 0;
  const walk = (s, e) => {
    if (e <= lo || s > hi) { if (used >= support.length) throw new Error("support ran out"); return support[used++]; }
    if (e - s === 1) return leafHash(known[s - lo]);
    const k = k2(e - s);
    const l = walk(s, s + k);
    const r = walk(s + k, e);
    return nodeHash(l, r);
  };
  const root = walk(0, n);
  if (used !== support.length) throw new Error("support has hashes left over");
  return root;
}

export function checkProof2(p, ctx) {
  const fail = (why) => ({ result: "FAIL", why });
  try {
    if (!p || p.format !== "ibf-proof/2") return fail("format is not ibf-proof/2");
    if (p.collection !== ctx.collection || p.release !== ctx.release) return fail("collection or release is not the verified one");
    if (!HEX96.test(ctx.releaseRoot)) return fail("verified root is not 96 hex");
    const n = p.leaf_count, rs = p.run_start, pcs = p.pieces;
    if (!Number.isSafeInteger(n) || n < 1) return fail("leaf_count");
    if (!Number.isSafeInteger(rs) || rs < 0 || !Array.isArray(pcs) || !pcs.length) return fail("run_start or pieces");
    const end = rs + pcs.length; // index after the run
    if (end > n) return fail("run runs past leaf_count");
    if (p.before == null ? rs !== 0 : rs === 0) return fail("before must be null exactly when the run starts at leaf 0");
    if (p.after == null ? end !== n : end === n) return fail("after must be null exactly when the run ends at the last leaf");
    if (p.before && !p.before.piece) return fail("before must be a written piece");
    if (!Array.isArray(p.support) || !p.support.every((x) => HEX96.test(x))) return fail("support must be 96-hex hashes");
    for (const x of [p.before?.piece, ...pcs, p.after?.piece]) if (x !== undefined) { const e = pieceShapeError(x); if (e) return fail(e); }
    if (p.before && !keysIs(p.before, ["piece"])) return fail("before has fields other than piece");
    if (p.after && !p.after.hidden && !keysIs(p.after, ["piece"])) return fail("after has fields other than piece");
    const known = [], ids = [];
    if (p.before) { known.push(pieceHash(p.before.piece)); ids.push(p.before.piece.id); }
    for (const x of pcs) { known.push(pieceHash(x)); ids.push(x.id); }
    let partial = false;
    if (p.after) {
      if (p.after.piece) { known.push(pieceHash(p.after.piece)); ids.push(p.after.piece.id); }
      else if (HEX96.test(p.after.hidden ?? "")) { known.push(p.after.hidden); partial = true; }
      else return fail("after must be a piece or {hidden}");
    }
    if (!ids.every((i) => typeof i === "string")) return fail("piece without id");
    for (let i = 1; i < ids.length; i++) if (cmp(ids[i - 1], ids[i]) >= 0) return fail("ids not strictly ascending");
    const lo = p.before ? rs - 1 : rs;
    const plain = rebuild(n, lo, known, p.support);
    if (boundRoot(n, plain) !== ctx.releaseRoot) return fail("root does not match the signed release root");
    if (p.release_root !== undefined && p.release_root !== ctx.releaseRoot) return fail("proof's own release_root differs from the verified one");
    const sel = p.selector;
    if (sel?.prefix !== undefined && sel?.range !== undefined) return fail("selector has both a prefix and a range");
    const LEAF = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9]{4,6}$/;
    const under = (pre, id) => id === pre || id.startsWith(pre + "/");
    if (sel?.prefix !== undefined) {
      if (!pcs.every((x) => under(sel.prefix, x.id))) return fail("a piece is outside the prefix");
      if (p.before && under(sel.prefix, p.before.piece.id)) return fail("before neighbour is inside the prefix");
      if (p.after?.piece && under(sel.prefix, p.after.piece.id)) return fail("after neighbour is inside the prefix");
    } else if (Array.isArray(sel?.range) && sel.range.length === 2) {
      const [a, bb] = sel.range;
      if (pcs[0].id !== a) return fail("run does not start at the selector's first id");
      if (LEAF.test(bb)) { // F-06: a range ending at a leaf runs through the last line under it
        if (!under(bb, pcs[pcs.length - 1].id)) return fail("range ends at a leaf: the run must end with that leaf or a line under it");
        if (p.after?.piece && under(bb, p.after.piece.id)) return fail("range ends at a leaf but a piece under it follows (its lines were dropped)");
      } else if (pcs[pcs.length - 1].id !== bb) return fail("run does not end at the selector's last id");
    } else return fail("selector missing");
    // F-01: the citation is an input. Any field given must match.
    const ex = ctx.expect || {};
    if (ex.prefix !== undefined && sel.prefix !== ex.prefix) return fail("the proof's selector is not the cited prefix: a proof for another passage");
    if (ex.range !== undefined && !(Array.isArray(sel.range) && sel.range[0] === ex.range[0] && sel.range[1] === ex.range[1])) return fail("the proof's selector is not the cited range: a proof for another passage");
    if (ex.piece !== undefined && !pcs.some((x) => x.id === ex.piece)) return fail("the cited piece is not in the proved run");
    return { result: partial ? "PARTIAL" : "PASS", why: "", note: "complete only if the release manifest is sorted by id (order NOT audited by a proof alone)" };
  } catch (e) {
    return fail(e.message);
  }
}

// ---- ibf-bundle/1: release shape, release_digest, ML-DSA-87 signature (context "ibf-release-v1"), pin, then the proof against the SIGNED root ----
const hexBuf = (h) => fromHex(h);

const mlVerify = (k, ctxStr, msg, sigHex) => { try { return mldsaVerify(k.public_key, ctxStr, msg, fromHex(sigHex)); } catch { return false; } };

/** SEALING.md section 9: parse a key history; every endorsement and revocation must verify. Returns an error string or "". */
export function historyError(pk) {
  if (!pk || pk.format !== "ibf-publisher-key/1" || pk.sig_alg !== "ML-DSA-87" || !Array.isArray(pk.keys) || !pk.keys.length) return "publisher key history shape";
  const keys = pk.keys, fps = new Set();
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!/^[0-9a-f]+$/.test(k.public_key ?? "")) return "public_key is not hex";
    if (sha3Hex(hexBuf(k.public_key)) !== k.fingerprint) return "fingerprint is not SHA3-384 of the public key";
    if (fps.has(k.fingerprint)) return "key repeated in history";
    fps.add(k.fingerprint);
    if (i > 0 && keys[i - 1].valid_from > k.valid_from) return "valid_from goes backwards";
    if (i === 0) { if (k.endorsement) return "first key must not carry an endorsement"; continue; }
    const by = keys[i - 1];
    if (!k.endorsement || k.endorsement.by !== by.fingerprint) return "key is not endorsed by the key before it";
    const msg = cat(utf8("IBF_KEYROTATE_v1"), utf8(`${pk.publisher}|${by.fingerprint}|${k.valid_from}|`), hexBuf(k.public_key));
    if (!mlVerify(by, "ibf-key-rotate-v1", msg, k.endorsement.signature)) return "endorsement signature does not verify";
    if (by.revocation && k.valid_from >= by.revocation.revoked_at) return "a revoked key endorsed a later key";
  }
  for (let i = 0; i < keys.length; i++) {
    const r = keys[i].revocation; if (!r) continue;
    const msg = cat(utf8("IBF_KEYREVOKE_v1"), utf8(`${keys[i].fingerprint}|${r.revoked_at}`));
    if (!keys.slice(i).some((k) => mlVerify(k, "ibf-key-revoke-v1", msg, r.signature))) return "revocation signature does not verify";
  }
  return "";
}

/** checkBundle(bundle, pin, trustedHistory): trustedHistory is a publisher-key.json you got from a channel you trust (or null). */
export function checkBundle(b, pin, trusted = null, expect = null) {
  const fail = (why) => ({ result: "FAIL", why });
  try {
    if (!b || b.format !== "ibf-bundle/1") return fail("bundle format wrong");
    const rel = b.release, pk = b.publisher_key;
    if (!rel || rel.format !== "ibf-release/1" || rel.sig_alg !== "ML-DSA-87") return fail("release shape");
    if (!HEX96.test(rel.release_root ?? "")) return fail("release_root is not 96 hex");
    let he = historyError(pk); if (he) return fail(he);
    if (rel.publisher !== pk.publisher) return fail("release publisher is not the key history's publisher");
    let eff = pk; // the history whose revocations count
    if (trusted) {
      he = historyError(trusted); if (he) return fail("trusted history: " + he);
      if (trusted.publisher !== pk.publisher) return fail("trusted history is for another publisher");
      if (pk.keys.length > trusted.keys.length || !pk.keys.every((k, i) => JSON.stringify(k.fingerprint) === JSON.stringify(trusted.keys[i].fingerprint))) return fail("bundle history is not a prefix of the trusted one (fork)");
      eff = trusted;
    }
    if (typeof b.release_sig !== "string" || !/^[0-9a-f]{9254}\n?$/.test(b.release_sig)) return fail("release_sig is not 9254 lowercase hex");
    const digest = sha3(cat(utf8("IBF_RELEASE_v1"), utf8(jcsStr(rel))));
    const asserted = rel.rights_claim?.asserted_at;
    if (typeof asserted !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(asserted)) return fail("release has no valid rights_claim.asserted_at (YYYY-MM-DDTHH:MM:SSZ)");
    const digestHex = toHexStr(digest);
    const signer = eff.keys.find((k) => mlVerify(k, "ibf-release-v1", digest, b.release_sig.trim()));
    if (!signer) return fail("signature does not verify under any key in the history");
    if (signer.revocation && asserted >= signer.revocation.revoked_at) return fail("signing key was revoked at or before asserted_at");
    // F-04: a key signs only inside its window [valid_from, next key's valid_from)
    const idx = eff.keys.indexOf(signer);
    if (asserted < signer.valid_from) return fail("release asserted before the signing key's valid_from");
    if (eff.keys[idx + 1] && asserted >= eff.keys[idx + 1].valid_from) return fail("signing key was rotated out before asserted_at");
    const ex = expect || {};
    if (ex.digest !== undefined) { if (!/^[0-9a-f]{16,96}$/.test(ex.digest) || !digestHex.startsWith(ex.digest)) return fail("cited release digest does not match the signed release"); }
    if (ex.edition_id !== undefined && !b.edition) return fail("cited edition: the bundle holds no signed edition record");
    if (b.edition !== undefined) {
      const ed = b.edition;
      if (!ed || ed.format !== "ibf-edition/1") return fail("edition record shape");
      if (ex.edition_id !== undefined && ed.edition_id !== ex.edition_id) return fail("cited edition is not the bundle's edition");
      if (ed.sealed_release !== rel.release_root || ed.release_digest !== digestHex) return fail("edition record does not name this release");
      const eh = sha3(cat(utf8("IBF_EDITION_v1"), utf8(jcsStr(ed))));
      if (typeof b.edition_sig !== "string" || !/^[0-9a-f]{9254}\n?$/.test(b.edition_sig)) return fail("edition_sig missing or not 9254 hex");
      const es = eff.keys.find((k) => mlVerify(k, "ibf-edition-v1", eh, b.edition_sig.trim()));
      if (!es) return fail("edition record signature does not verify");
      if (es.revocation && asserted >= es.revocation.revoked_at) return fail("edition signing key was revoked at or before asserted_at");
    }
    const hasPin = pin !== null && pin !== undefined;
    if (hasPin) {
      if (trusted ? !trusted.keys.some((k) => k.fingerprint === pin) : pin !== signer.fingerprint) return fail(trusted ? "pin is not a key in the trusted history" : "pin is not the key that signed the release");
    }
    const ctx = { releaseRoot: rel.release_root, collection: rel.collection, release: rel.release, expect: { prefix: ex.prefix, range: ex.range, piece: ex.piece } };
    const pr = b.proof?.format === "ibf-proof/2" ? checkProof2(b.proof, ctx) : b.proof?.format === "ibf-proof/1" ? checkProof1(b.proof, ctx) : fail("proof format");
    // what the page must show the person (F-01, F-10): which edition, which passage, which signer key
    const info = { collection: rel.collection, release: rel.release, edition_id: b.edition?.edition_id ?? "", publisher: rel.publisher,
      selector: b.proof?.selector ?? (b.proof?.piece_id ? { piece: b.proof.piece_id } : null), signer_fingerprint: signer.fingerprint,
      release_digest: digestHex, pinned: hasPin, trusted_history: Boolean(trusted), note: pr.note ?? "" };
    if (pr.result === "FAIL") return { ...pr, info };
    if (!hasPin && !trusted) return { result: "NOT PROVEN", why: "signature is valid but the signer is only the key the file names (no pin, no trusted history)", info };
    return { ...pr, info };
  } catch (e) { return fail(e.message); }
}
const toHexStr = (u8) => [...u8].map((x) => x.toString(16).padStart(2, "0")).join("");

/** ibf-proof/1: one piece with its sibling path (SEALING.md section 6). */
export function checkProof1(p, ctx) {
  const fail = (why) => ({ result: "FAIL", why });
  try {
    if (p.format !== "ibf-proof/1") return fail("format");
    if (p.collection !== ctx.collection || p.release !== ctx.release) return fail("collection or release is not the verified one");
    const n = p.leaf_count, i = p.leaf_index;
    const leaf = p.piece ? pieceHash(p.piece) : undefined;
    if (p.release_root !== undefined && p.release_root !== ctx.releaseRoot) return fail("proof's own release_root differs from the verified one");
    if (ctx.expect?.prefix !== undefined || ctx.expect?.range !== undefined) return fail("the citation names a page or a range; a proof of one piece does not cover it");
    if (ctx.expect?.piece !== undefined && p.piece_id !== ctx.expect.piece) return fail("the proof is for another piece than the cited one");
    if (p.h !== leaf || p.piece_id !== p.piece?.id) return fail("h or piece_id does not match the piece");
    { const e = pieceShapeError(p.piece); if (e) return fail(e); }
    const path = p.siblings;
    if (!Number.isSafeInteger(n) || n < 1 || !Number.isSafeInteger(i) || i < 0 || i >= n || !HEX96.test(leaf ?? "") || !Array.isArray(path)) return fail("proof/1 shape");
    let r = leafHash(leaf), f = i, s = n - 1;
    for (const q of path) {
      if (!HEX96.test(q) || s === 0) return fail("path too long or malformed");
      if (f % 2 === 1 || f === s) { r = nodeHash(q, r); if (f % 2 === 0) while (f % 2 === 0 && f !== 0) { f = Math.floor(f / 2); s = Math.floor(s / 2); } }
      else r = nodeHash(r, q);
      f = Math.floor(f / 2); s = Math.floor(s / 2);
    }
    if (s !== 0) return fail("path too short");
    return boundRoot(n, r) === ctx.releaseRoot ? { result: "PASS", why: "" } : fail("root mismatch");
  } catch (e) { return fail(e.message); }
}
