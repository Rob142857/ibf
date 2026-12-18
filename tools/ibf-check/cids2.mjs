// K20: content ids (spec rev 2, CID1). Runtime-neutral.
//   cidFromDigestHex(hex96) -> "b..." : CIDv1, codec raw (0x55), multihash sha3-384 (0x15, 48 bytes), base32 lower-case, multibase prefix "b"
//   checkCids(file, ctx)    -> { ok, errors }
// file: the parsed ipfs/cids.json. ctx: { digests: Map id -> sha3_384 hex of the stored bytes (from the sealed file, blob and leaf-image pieces),
//   publicIds: Set of the public piece ids }. Every `cid` recomputes from the sealed digest. `tree_cid` and `import_params` are only shape-checked:
//   how they are built is not in the spec (OPEN), so they are not recomputed. Nothing is fetched and nothing is pinned (CID6).
import { fromHex } from "./lib/bytes.mjs";

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32(u8) { let bits = 0, v = 0, out = ""; for (const b of u8) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; } if (bits) out += B32[(v << (5 - bits)) & 31]; return out; }
export function cidFromDigestHex(hex) {
  const d = fromHex(hex);
  const raw = new Uint8Array(4 + d.length); raw.set([0x01, 0x55, 0x15, d.length]); raw.set(d, 4);
  return "b" + base32(raw);
}
const KEYS = "cid,id,import_params,of,tree_cid";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
export function checkCids(file, ctx) {
  const errors = [], bad = (m) => errors.push(m);
  if (!Array.isArray(file)) return { ok: false, errors: ["cids.json must be a list of entries"] };
  const seen = new Set();
  file.forEach((e, i) => {
    const at = `entries[${i}]`;
    if (!isObj(e)) { bad(`${at}: not an object`); return; }
    if (Object.keys(e).sort().join() !== KEYS) { bad(`${at}: must hold exactly id, of, cid, tree_cid, import_params` + ("folder_cid" in e ? " (there is no folder_cid: the folder CID goes in the signed pin record, CID1)" : "")); return; }
    if (typeof e.id !== "string") { bad(`${at}: id must be a string`); return; }
    if (seen.has(e.id)) bad(`${at}: ${e.id} is listed twice`); seen.add(e.id);
    if (!ctx.publicIds.has(e.id)) bad(`${at}: ${e.id} is not a public piece of this release (CID1 lists public items only)`);
    if (e.of !== "file") bad(`${at}: of must be "file" (a blob's entry is of "file")`);
    for (const k of ["tree_cid", "import_params"]) if (typeof e[k] !== "string") bad(`${at}: ${k} must be a string`);
    const d = ctx.digests.get(e.id);
    if (!d) bad(`${at}: no sealed file digest for ${e.id}`);
    else if (e.cid !== cidFromDigestHex(d)) bad(`${at}: cid does not recompute from the sealed SHA3-384 of ${e.id} (CID1)`);
  });
  return { ok: errors.length === 0, errors };
}
