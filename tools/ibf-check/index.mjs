// @ibf/check: the runtime-neutral API (Node, Workers, browsers). No file access, no network, no Buffer.
export { checkProof1, checkProof2, checkBundle, historyError, pieceShapeError, pieceHash, boundRoot } from "./proof2.mjs";
export { checkMedia, supportedTypes, classesImplemented, CLASS_OF } from "./media.mjs";
export { strictParse, StrictJsonError } from "./strictjson.mjs";
export const VERSION = "0.2.1-dev";
