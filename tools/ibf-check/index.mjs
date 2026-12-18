// @ibf/check: the runtime-neutral API (Node, Workers, browsers). No file access, no network, no Buffer.
export { checkProof1, checkProof2, checkBundle, historyError, pieceShapeError, pieceHash, boundRoot } from "./proof2.mjs";
export { checkMedia, supportedTypes, classesImplemented, CLASS_OF } from "./media.mjs";
export { strictParse, StrictJsonError } from "./strictjson.mjs";
export { checkFiles, memoryFiles, summary, report, validate } from "./rules.mjs";
export { readZip, ZipError } from "./lib/zip.mjs";
import SCHEMAS from "./schemas.generated.mjs";
import { checkFiles as _cf, memoryFiles as _mf } from "./rules.mjs";
/** Check a package given as a Map/object of path -> bytes, with the schemas bundled in this package. */
export const checkPackage = (files, schemas = SCHEMAS) => _cf(_mf(files), schemas);
export const BUNDLED_SCHEMAS = SCHEMAS;
export { parseCitation, citationCheck } from "./lib/citation.mjs";
export { verifySeal, sha3Hex } from "./seal.mjs";
export { checkStrip } from "./strip.mjs";
export { overall } from "./result.mjs";
export { checkForm, checkIdWidths, checkCH1, idError, unicodeNote } from "./forms2.mjs";
export { checkRanges } from "./ranges2.mjs";
export { checkChanges, changesHash } from "./changes2.mjs";
export { checkHistory, historyHash, isExtension } from "./history2.mjs";
export { checkRelease, releaseDigest } from "./release2.mjs";
export { checkBlobs, EXT } from "./blobs2.mjs";
export { checkCids, cidFromDigestHex } from "./cids2.mjs";export const VERSION = "0.2.1-dev";
