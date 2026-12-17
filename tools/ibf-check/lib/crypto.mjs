// The only crypto the checker needs: SHA3-384 and ML-DSA-87 verify. Pure JavaScript (@noble, pinned in package.json), so the SAME code runs in
// Node, a Worker and a browser; it makes no network call and reads no file.
import { sha3_384 } from "@noble/hashes/sha3.js";
import { ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { utf8, toHex, fromHex } from "./bytes.mjs";
export const sha3 = (u8) => sha3_384(u8);
export const sha3Hex = (u8OrStr) => toHex(sha3_384(typeof u8OrStr === "string" ? utf8(u8OrStr) : u8OrStr));
/** ML-DSA-87 (FIPS 204, pure, with a context string). sig, msg: Uint8Array; pubHex: hex of the raw public key. Never throws: false on any error. */
export const mldsaVerify = (pubHex, ctxStr, msg, sig) => { try { return ml_dsa87.verify(sig, msg, fromHex(pubHex), { context: utf8(ctxStr) }); } catch { return false; } };
