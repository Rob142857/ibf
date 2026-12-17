var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// ../../dist/ibf-check.mjs
var ibf_check_exports = {};
__export(ibf_check_exports, {
  CLASS_OF: () => CLASS_OF,
  StrictJsonError: () => StrictJsonError,
  VERSION: () => VERSION,
  boundRoot: () => boundRoot,
  checkBundle: () => checkBundle,
  checkMedia: () => checkMedia,
  checkProof1: () => checkProof1,
  checkProof2: () => checkProof2,
  classesImplemented: () => classesImplemented,
  historyError: () => historyError,
  pieceHash: () => pieceHash,
  pieceShapeError: () => pieceShapeError,
  strictParse: () => strictParse,
  supportedTypes: () => supportedTypes
});
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
__name(isBytes, "isBytes");
var atitle = /* @__PURE__ */ __name((title) => title ? `"${title}" ` : "", "atitle");
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
__name(anumber, "anumber");
function abool(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle(title) + "expected boolean, got type=" + typeof value);
  return value;
}
__name(abool, "abool");
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
__name(abytes, "abytes");
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Object.prototype.hasOwnProperty.call(h, "tupleMode") && h.tupleMode)
    throw new TypeError("expected a byte-stream hash");
  anumber(h.outputLen);
  anumber(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
__name(ahash, "ahash");
function aexists(instance, checkFinished = true) {
  if (checkFinished !== true && checkFinished !== false)
    throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
__name(aexists, "aexists");
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
__name(aoutput, "aoutput");
function _i32(arr) {
  return new Int32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
__name(_i32, "_i32");
var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
function byteSwap(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
__name(byteSwap, "byteSwap");
function byteSwap32(arr) {
  for (let i2 = 0; i2 < arr.length; i2++) {
    arr[i2] = byteSwap(arr[i2]);
  }
  return arr;
}
__name(byteSwap32, "byteSwap32");
var swap32IfBE = isLE ? (u) => u : byteSwap32;
var hasHexBuiltin = /* @__PURE__ */ (() => (
  // @ts-ignore
  typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
))();
var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i2) => i2.toString(16).padStart(2, "0"));
function bytesToHex(bytes) {
  abytes(bytes);
  if (hasHexBuiltin)
    return bytes.toHex();
  const batch = [];
  let hex = "";
  for (const byte of bytes) {
    batch.push(hexes[byte]);
    if (batch.length === 4096) {
      hex += batch.join("");
      batch.length = 0;
    }
  }
  return hex + batch.join("");
}
__name(bytesToHex, "bytesToHex");
function concatBytes(...arrays) {
  let sum = 0;
  for (let i2 = 0; i2 < arrays.length; i2++) {
    const a = arrays[i2];
    abytes(a);
    sum += a.length;
  }
  const res = new Uint8Array(sum);
  for (let i2 = 0, pad = 0; i2 < arrays.length; i2++) {
    const a = arrays[i2];
    res.set(a, pad);
    pad += a.length;
  }
  return res;
}
__name(concatBytes, "concatBytes");
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
  const U8_PROTOTYPE = Uint8Array.prototype;
  const GET_PROTOTYPE = Object.getPrototypeOf;
  const IS_VIEW = ArrayBuffer.isView;
  const HAS_OWN = Object.prototype.hasOwnProperty;
  const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
  const oneShot = /* @__PURE__ */ __name((msg, opts) => (
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
  ), "oneShot");
  return Object.freeze(Object.assign(oneShot, stateful));
}
__name(_wrapShortHash, "_wrapShortHash");
function _initHasher(hashC, hashCons, info) {
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  if (info)
    Object.assign(hashC, info);
  return Object.freeze(hashC);
}
__name(_initHasher, "_initHasher");
function _createHasher(hashCons, info) {
  const hashC = /* @__PURE__ */ __name((msg, opts) => {
    const h = hashCons(opts);
    try {
      return h.update(msg).digest();
    } catch (error) {
      h.destroy();
      throw error;
    }
  }, "hashC");
  return _initHasher(hashC, hashCons, info);
}
__name(_createHasher, "_createHasher");
function randomBytes(bytesLength = 32) {
  anumber(bytesLength, "bytesLength");
  const cr = typeof globalThis === "object" ? globalThis.crypto : null;
  if (typeof cr?.getRandomValues !== "function")
    throw new Error("crypto.getRandomValues must be defined");
  if (bytesLength > 65536)
    throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
  return cr.getRandomValues(new Uint8Array(bytesLength));
}
__name(randomBytes, "randomBytes");
var oidNist = /* @__PURE__ */ __name((suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
}), "oidNist");
var SHA3_IOTA = /* @__PURE__ */ (() => {
  const t = new Int32Array(48);
  for (let round = 0, R = 1; round < 24; round++) {
    for (let j = 0; j < 7; j++) {
      R = (R << 1 ^ (R >> 7) * 113) & 255;
      if (R & 2) {
        if (j === 0)
          t[round] ^= 1;
        else
          t[round + 24] ^= 1 << (1 << j - 1) - 1;
      }
    }
  }
  return t;
})();
var SHA3_SCRATCH = /* @__PURE__ */ new Int32Array(50);
var rotl = /* @__PURE__ */ __name((x2, s) => x2 << s | x2 >>> 32 - s, "rotl");
function keccakP1600BI(s, rounds) {
  const t = SHA3_SCRATCH;
  let v;
  let c0, c1, c2, c3, c4;
  let c5, c6, c7, c8, c9;
  let d0, d1, d2, d3, d4;
  let d5, d6, d7, d8, d9;
  let e0, e1, e2, e3, e4;
  c0 = s[0] ^ s[10] ^ s[20] ^ s[30] ^ s[40];
  c1 = s[1] ^ s[11] ^ s[21] ^ s[31] ^ s[41];
  c2 = s[2] ^ s[12] ^ s[22] ^ s[32] ^ s[42];
  c3 = s[3] ^ s[13] ^ s[23] ^ s[33] ^ s[43];
  c4 = s[4] ^ s[14] ^ s[24] ^ s[34] ^ s[44];
  c5 = s[5] ^ s[15] ^ s[25] ^ s[35] ^ s[45];
  c6 = s[6] ^ s[16] ^ s[26] ^ s[36] ^ s[46];
  c7 = s[7] ^ s[17] ^ s[27] ^ s[37] ^ s[47];
  c8 = s[8] ^ s[18] ^ s[28] ^ s[38] ^ s[48];
  c9 = s[9] ^ s[19] ^ s[29] ^ s[39] ^ s[49];
  const start = 24 - rounds;
  for (let round = start & ~1; round < 24; round++) {
    if (round < start)
      t.set(s);
    else {
      const a = s, b = t;
      d0 = rotl(c3, 1) ^ c8;
      d1 = c2 ^ c9;
      d2 = rotl(c5, 1) ^ c0;
      d3 = c4 ^ c1;
      d4 = rotl(c7, 1) ^ c2;
      d5 = c6 ^ c3;
      d6 = rotl(c9, 1) ^ c4;
      d7 = c8 ^ c5;
      d8 = rotl(c1, 1) ^ c6;
      d9 = c0 ^ c7;
      e0 = a[0] ^ d0;
      e1 = rotl(a[12] ^ d2, 22);
      e2 = rotl(a[25] ^ d5, 22);
      e3 = rotl(a[37] ^ d7, 11);
      e4 = rotl(a[48] ^ d8, 7);
      v = e0 ^ e1 & e2 ^ SHA3_IOTA[round];
      b[0] = v;
      c0 = v;
      v = e1 ^ ~e2 & e3;
      b[2] = v;
      c2 = v;
      v = ~e2 ^ (e3 | e4);
      b[4] = v;
      c4 = v;
      v = e3 ^ e4 & e0;
      b[6] = v;
      c6 = v;
      v = e4 ^ (e0 | e1);
      b[8] = v;
      c8 = v;
      e0 = rotl(a[6] ^ d6, 14);
      e1 = rotl(a[18] ^ d8, 10);
      e2 = rotl(a[21] ^ d1, 2);
      e3 = rotl(a[33] ^ d3, 23);
      e4 = rotl(a[45] ^ d5, 31);
      v = e0 ^ e1 & e2;
      b[10] = v;
      c0 ^= v;
      v = e1 ^ (e2 | e3);
      b[12] = v;
      c2 ^= v;
      v = e2 ^ (~e3 | e4);
      b[14] = v;
      c4 ^= v;
      v = e3 ^ e4 & e0;
      b[16] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[18] = v;
      c8 ^= v;
      e0 = rotl(a[3] ^ d3, 1);
      e1 = rotl(a[14] ^ d4, 3);
      e2 = rotl(a[27] ^ d7, 13);
      e3 = rotl(a[38] ^ d8, 4);
      e4 = rotl(a[40] ^ d0, 9);
      v = e0 ^ e1 & e2;
      b[20] = v;
      c0 ^= v;
      v = e1 ^ (e2 | e3);
      b[22] = v;
      c2 ^= v;
      v = e2 ^ e3 & e4;
      b[24] = v;
      c4 ^= v;
      v = e3 ^ (e4 | ~e0);
      b[26] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[28] = v;
      c8 ^= v;
      e0 = rotl(a[9] ^ d9, 14);
      e1 = rotl(a[10] ^ d0, 18);
      e2 = rotl(a[22] ^ d2, 5);
      e3 = rotl(a[35] ^ d5, 8);
      e4 = rotl(a[46] ^ d6, 28);
      v = e0 ^ (e1 | e2);
      b[30] = v;
      c0 ^= v;
      v = e1 ^ e2 & ~e3;
      b[32] = v;
      c2 ^= v;
      v = e2 ^ e3 & e4;
      b[34] = v;
      c4 ^= v;
      v = e3 ^ (e4 | e0);
      b[36] = v;
      c6 ^= v;
      v = e4 ^ e0 & e1;
      b[38] = v;
      c8 ^= v;
      e0 = rotl(a[4] ^ d4, 31);
      e1 = rotl(a[17] ^ d7, 28);
      e2 = rotl(a[29] ^ d9, 20);
      e3 = rotl(a[31] ^ d1, 21);
      e4 = rotl(a[42] ^ d2, 1);
      v = e0 ^ e1 & e2;
      b[40] = v;
      c0 ^= v;
      v = e1 ^ (e2 | ~e3);
      b[42] = v;
      c2 ^= v;
      v = e2 ^ (e3 | e4);
      b[44] = v;
      c4 ^= v;
      v = e3 ^ e4 & e0;
      b[46] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[48] = v;
      c8 ^= v;
      e0 = a[1] ^ d1;
      e1 = rotl(a[13] ^ d3, 22);
      e2 = rotl(a[24] ^ d4, 21);
      e3 = rotl(a[36] ^ d6, 10);
      e4 = rotl(a[49] ^ d9, 7);
      v = e0 ^ e1 & e2 ^ SHA3_IOTA[round + 24];
      b[1] = v;
      c1 = v;
      v = e1 ^ ~e2 & e3;
      b[3] = v;
      c3 = v;
      v = ~e2 ^ (e3 | e4);
      b[5] = v;
      c5 = v;
      v = e3 ^ e4 & e0;
      b[7] = v;
      c7 = v;
      v = e4 ^ (e0 | e1);
      b[9] = v;
      c9 = v;
      e0 = rotl(a[7] ^ d7, 14);
      e1 = rotl(a[19] ^ d9, 10);
      e2 = rotl(a[20] ^ d0, 1);
      e3 = rotl(a[32] ^ d2, 22);
      e4 = rotl(a[44] ^ d4, 30);
      v = e0 ^ e1 & e2;
      b[11] = v;
      c1 ^= v;
      v = e1 ^ (e2 | e3);
      b[13] = v;
      c3 ^= v;
      v = e2 ^ (~e3 | e4);
      b[15] = v;
      c5 ^= v;
      v = e3 ^ e4 & e0;
      b[17] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[19] = v;
      c9 ^= v;
      e0 = a[2] ^ d2;
      e1 = rotl(a[15] ^ d5, 3);
      e2 = rotl(a[26] ^ d6, 12);
      e3 = rotl(a[39] ^ d9, 4);
      e4 = rotl(a[41] ^ d1, 9);
      v = e0 ^ e1 & e2;
      b[21] = v;
      c1 ^= v;
      v = e1 ^ (e2 | e3);
      b[23] = v;
      c3 ^= v;
      v = e2 ^ e3 & e4;
      b[25] = v;
      c5 ^= v;
      v = e3 ^ (e4 | ~e0);
      b[27] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[29] = v;
      c9 ^= v;
      e0 = rotl(a[8] ^ d8, 13);
      e1 = rotl(a[11] ^ d1, 18);
      e2 = rotl(a[23] ^ d3, 5);
      e3 = rotl(a[34] ^ d4, 7);
      e4 = rotl(a[47] ^ d7, 28);
      v = e0 ^ (e1 | e2);
      b[31] = v;
      c1 ^= v;
      v = e1 ^ e2 & ~e3;
      b[33] = v;
      c3 ^= v;
      v = e2 ^ e3 & e4;
      b[35] = v;
      c5 ^= v;
      v = e3 ^ (e4 | e0);
      b[37] = v;
      c7 ^= v;
      v = e4 ^ e0 & e1;
      b[39] = v;
      c9 ^= v;
      e0 = rotl(a[5] ^ d5, 31);
      e1 = rotl(a[16] ^ d6, 27);
      e2 = rotl(a[28] ^ d8, 19);
      e3 = rotl(a[30] ^ d0, 20);
      e4 = rotl(a[43] ^ d3, 1);
      v = e0 ^ e1 & e2;
      b[41] = v;
      c1 ^= v;
      v = e1 ^ (e2 | ~e3);
      b[43] = v;
      c3 ^= v;
      v = e2 ^ (e3 | e4);
      b[45] = v;
      c5 ^= v;
      v = e3 ^ e4 & e0;
      b[47] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[49] = v;
      c9 ^= v;
    }
    round++;
    {
      const a = t, b = s;
      d0 = rotl(c3, 1) ^ c8;
      d1 = c2 ^ c9;
      d2 = rotl(c5, 1) ^ c0;
      d3 = c4 ^ c1;
      d4 = rotl(c7, 1) ^ c2;
      d5 = c6 ^ c3;
      d6 = rotl(c9, 1) ^ c4;
      d7 = c8 ^ c5;
      d8 = rotl(c1, 1) ^ c6;
      d9 = c0 ^ c7;
      e0 = a[0] ^ d0;
      e1 = rotl(a[12] ^ d2, 22);
      e2 = rotl(a[25] ^ d5, 22);
      e3 = rotl(a[37] ^ d7, 11);
      e4 = rotl(a[48] ^ d8, 7);
      v = e0 ^ e1 & e2 ^ SHA3_IOTA[round];
      b[0] = v;
      c0 = v;
      v = e1 ^ ~e2 & e3;
      b[2] = v;
      c2 = v;
      v = ~e2 ^ (e3 | e4);
      b[4] = v;
      c4 = v;
      v = e3 ^ e4 & e0;
      b[6] = v;
      c6 = v;
      v = e4 ^ (e0 | e1);
      b[8] = v;
      c8 = v;
      e0 = rotl(a[6] ^ d6, 14);
      e1 = rotl(a[18] ^ d8, 10);
      e2 = rotl(a[21] ^ d1, 2);
      e3 = rotl(a[33] ^ d3, 23);
      e4 = rotl(a[45] ^ d5, 31);
      v = e0 ^ e1 & e2;
      b[10] = v;
      c0 ^= v;
      v = e1 ^ (e2 | e3);
      b[12] = v;
      c2 ^= v;
      v = e2 ^ (~e3 | e4);
      b[14] = v;
      c4 ^= v;
      v = e3 ^ e4 & e0;
      b[16] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[18] = v;
      c8 ^= v;
      e0 = rotl(a[3] ^ d3, 1);
      e1 = rotl(a[14] ^ d4, 3);
      e2 = rotl(a[27] ^ d7, 13);
      e3 = rotl(a[38] ^ d8, 4);
      e4 = rotl(a[40] ^ d0, 9);
      v = e0 ^ e1 & e2;
      b[20] = v;
      c0 ^= v;
      v = e1 ^ (e2 | e3);
      b[22] = v;
      c2 ^= v;
      v = e2 ^ e3 & e4;
      b[24] = v;
      c4 ^= v;
      v = e3 ^ (e4 | ~e0);
      b[26] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[28] = v;
      c8 ^= v;
      e0 = rotl(a[9] ^ d9, 14);
      e1 = rotl(a[10] ^ d0, 18);
      e2 = rotl(a[22] ^ d2, 5);
      e3 = rotl(a[35] ^ d5, 8);
      e4 = rotl(a[46] ^ d6, 28);
      v = e0 ^ (e1 | e2);
      b[30] = v;
      c0 ^= v;
      v = e1 ^ e2 & ~e3;
      b[32] = v;
      c2 ^= v;
      v = e2 ^ e3 & e4;
      b[34] = v;
      c4 ^= v;
      v = e3 ^ (e4 | e0);
      b[36] = v;
      c6 ^= v;
      v = e4 ^ e0 & e1;
      b[38] = v;
      c8 ^= v;
      e0 = rotl(a[4] ^ d4, 31);
      e1 = rotl(a[17] ^ d7, 28);
      e2 = rotl(a[29] ^ d9, 20);
      e3 = rotl(a[31] ^ d1, 21);
      e4 = rotl(a[42] ^ d2, 1);
      v = e0 ^ e1 & e2;
      b[40] = v;
      c0 ^= v;
      v = e1 ^ (e2 | ~e3);
      b[42] = v;
      c2 ^= v;
      v = e2 ^ (e3 | e4);
      b[44] = v;
      c4 ^= v;
      v = e3 ^ e4 & e0;
      b[46] = v;
      c6 ^= v;
      v = e4 ^ (e0 | e1);
      b[48] = v;
      c8 ^= v;
      e0 = a[1] ^ d1;
      e1 = rotl(a[13] ^ d3, 22);
      e2 = rotl(a[24] ^ d4, 21);
      e3 = rotl(a[36] ^ d6, 10);
      e4 = rotl(a[49] ^ d9, 7);
      v = e0 ^ e1 & e2 ^ SHA3_IOTA[round + 24];
      b[1] = v;
      c1 = v;
      v = e1 ^ ~e2 & e3;
      b[3] = v;
      c3 = v;
      v = ~e2 ^ (e3 | e4);
      b[5] = v;
      c5 = v;
      v = e3 ^ e4 & e0;
      b[7] = v;
      c7 = v;
      v = e4 ^ (e0 | e1);
      b[9] = v;
      c9 = v;
      e0 = rotl(a[7] ^ d7, 14);
      e1 = rotl(a[19] ^ d9, 10);
      e2 = rotl(a[20] ^ d0, 1);
      e3 = rotl(a[32] ^ d2, 22);
      e4 = rotl(a[44] ^ d4, 30);
      v = e0 ^ e1 & e2;
      b[11] = v;
      c1 ^= v;
      v = e1 ^ (e2 | e3);
      b[13] = v;
      c3 ^= v;
      v = e2 ^ (~e3 | e4);
      b[15] = v;
      c5 ^= v;
      v = e3 ^ e4 & e0;
      b[17] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[19] = v;
      c9 ^= v;
      e0 = a[2] ^ d2;
      e1 = rotl(a[15] ^ d5, 3);
      e2 = rotl(a[26] ^ d6, 12);
      e3 = rotl(a[39] ^ d9, 4);
      e4 = rotl(a[41] ^ d1, 9);
      v = e0 ^ e1 & e2;
      b[21] = v;
      c1 ^= v;
      v = e1 ^ (e2 | e3);
      b[23] = v;
      c3 ^= v;
      v = e2 ^ e3 & e4;
      b[25] = v;
      c5 ^= v;
      v = e3 ^ (e4 | ~e0);
      b[27] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[29] = v;
      c9 ^= v;
      e0 = rotl(a[8] ^ d8, 13);
      e1 = rotl(a[11] ^ d1, 18);
      e2 = rotl(a[23] ^ d3, 5);
      e3 = rotl(a[34] ^ d4, 7);
      e4 = rotl(a[47] ^ d7, 28);
      v = e0 ^ (e1 | e2);
      b[31] = v;
      c1 ^= v;
      v = e1 ^ e2 & ~e3;
      b[33] = v;
      c3 ^= v;
      v = e2 ^ e3 & e4;
      b[35] = v;
      c5 ^= v;
      v = e3 ^ (e4 | e0);
      b[37] = v;
      c7 ^= v;
      v = e4 ^ e0 & e1;
      b[39] = v;
      c9 ^= v;
      e0 = rotl(a[5] ^ d5, 31);
      e1 = rotl(a[16] ^ d6, 27);
      e2 = rotl(a[28] ^ d8, 19);
      e3 = rotl(a[30] ^ d0, 20);
      e4 = rotl(a[43] ^ d3, 1);
      v = e0 ^ e1 & e2;
      b[41] = v;
      c1 ^= v;
      v = e1 ^ (e2 | ~e3);
      b[43] = v;
      c3 ^= v;
      v = e2 ^ (e3 | e4);
      b[45] = v;
      c5 ^= v;
      v = e3 ^ e4 & e0;
      b[47] = v;
      c7 ^= v;
      v = e4 ^ (e0 | e1);
      b[49] = v;
      c9 ^= v;
    }
  }
}
__name(keccakP1600BI, "keccakP1600BI");
function unshuffle32(x2) {
  let t = (x2 ^ x2 >>> 1) & 572662306;
  x2 ^= t ^ t << 1;
  t = (x2 ^ x2 >>> 2) & 202116108;
  x2 ^= t ^ t << 2;
  t = (x2 ^ x2 >>> 4) & 15728880;
  x2 ^= t ^ t << 4;
  t = (x2 ^ x2 >>> 8) & 65280;
  return x2 ^ t ^ t << 8;
}
__name(unshuffle32, "unshuffle32");
function shuffle32(x2) {
  let t = (x2 ^ x2 >>> 8) & 65280;
  x2 ^= t ^ t << 8;
  t = (x2 ^ x2 >>> 4) & 15728880;
  x2 ^= t ^ t << 4;
  t = (x2 ^ x2 >>> 2) & 202116108;
  x2 ^= t ^ t << 2;
  t = (x2 ^ x2 >>> 1) & 572662306;
  return x2 ^ t ^ t << 1;
}
__name(shuffle32, "shuffle32");
function toBI(s, words) {
  for (let i2 = 0; i2 < words; i2 += 2) {
    const lo = unshuffle32(s[i2]);
    const hi = unshuffle32(s[i2 + 1]);
    s[i2] = lo & 65535 | hi << 16;
    s[i2 + 1] = lo >>> 16 | hi & 4294901760;
  }
}
__name(toBI, "toBI");
function fromBI(s, words) {
  for (let i2 = 0; i2 < words; i2 += 2) {
    const ev = s[i2];
    const od = s[i2 + 1];
    s[i2] = shuffle32(ev & 65535 | od << 16);
    s[i2 + 1] = shuffle32(ev >>> 16 | od & 4294901760);
  }
}
__name(fromBI, "fromBI");
function flipLC(s) {
  s[2] = ~s[2];
  s[3] = ~s[3];
  s[14] = ~s[14];
  s[15] = ~s[15];
  s[16] = ~s[16];
  s[17] = ~s[17];
  s[28] = ~s[28];
  s[29] = ~s[29];
  s[34] = ~s[34];
  s[35] = ~s[35];
  s[44] = ~s[44];
  s[45] = ~s[45];
}
__name(flipLC, "flipLC");
function wipeScratch() {
  for (let i2 = 0; i2 < 50; i2++)
    SHA3_SCRATCH[i2] = 0;
}
__name(wipeScratch, "wipeScratch");
function keccakP1600(s, rounds) {
  toBI(s, 50);
  flipLC(s);
  keccakP1600BI(s, rounds);
  flipLC(s);
  fromBI(s, 50);
  wipeScratch();
}
__name(keccakP1600, "keccakP1600");
function absorbBlocksBI(s, data, offset, blocks, rateWords, rounds) {
  toBI(s, 50);
  flipLC(s);
  for (let b = 0; b < blocks; b++, offset += rateWords) {
    for (let i2 = 0; i2 < rateWords; i2 += 2) {
      const lo = unshuffle32(data[offset + i2]);
      const hi = unshuffle32(data[offset + i2 + 1]);
      s[i2] ^= lo & 65535 | hi << 16;
      s[i2 + 1] ^= lo >>> 16 | hi & 4294901760;
    }
    keccakP1600BI(s, rounds);
  }
  flipLC(s);
  fromBI(s, 50);
  wipeScratch();
}
__name(absorbBlocksBI, "absorbBlocksBI");
var setBytes = Uint8Array.prototype.set;
var checkRounds = /* @__PURE__ */ __name((rounds) => {
  anumber(rounds, "rounds");
  if (rounds < 1 || rounds > 24)
    throw new Error('"rounds" expected integer 1..24');
}, "checkRounds");
function keccakP(s, rounds = 24) {
  if (!(s instanceof Uint32Array))
    throw new TypeError('"s" expected Uint32Array(50), got type=' + typeof s);
  if (s.length !== 50)
    throw new RangeError('"s" expected Uint32Array(50), got length=' + s.length);
  checkRounds(rounds);
  keccakP1600(_i32(s), rounds);
}
__name(keccakP, "keccakP");
function keccakOneShotCore(input, len, suffix, blockLen, outputLen, state, state32, stateI32) {
  for (let i2 = 0; i2 < len; i2++)
    state[i2] = input[i2];
  state[len] ^= suffix;
  const inWords = (len >>> 3) + 1 << 1;
  const lastInTail = len >= blockLen - 8;
  if (lastInTail)
    state[blockLen - 1] ^= 128;
  swap32IfBE(state32);
  toBI(stateI32, inWords);
  if (!lastInTail)
    stateI32[(blockLen >>> 2) - 1] = -2147483648;
  flipLC(stateI32);
  keccakP1600BI(stateI32, 24);
  flipLC(stateI32);
  fromBI(stateI32, outputLen + 7 >>> 3 << 1);
  swap32IfBE(state32);
  wipeScratch();
  const out = new Uint8Array(outputLen);
  for (let i2 = 0; i2 < outputLen; i2++)
    out[i2] = state[i2];
  return out;
}
__name(keccakOneShotCore, "keccakOneShotCore");
var KeccakFixed = class _KeccakFixed {
  static {
    __name(this, "_KeccakFixed");
  }
  state;
  pos = 0;
  posOut = 0;
  finished = false;
  state32;
  stateI32;
  destroyed = false;
  blockLen;
  suffix;
  outputLen;
  canXOF = false;
  constructor(blockLen, suffix, outputLen) {
    this.blockLen = blockLen;
    this.suffix = suffix;
    this.outputLen = outputLen;
    const buffer = new ArrayBuffer(200);
    this.state = new Uint8Array(buffer);
    this.state32 = new Uint32Array(buffer);
    this.stateI32 = new Int32Array(buffer);
  }
  clone() {
    return this._cloneInto();
  }
  keccak() {
    const { state32 } = this;
    swap32IfBE(state32);
    keccakP1600(this.stateI32, 24);
    swap32IfBE(state32);
    this.posOut = 0;
    this.pos = 0;
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { blockLen, state, stateI32 } = this;
    const len = data.length;
    const blockLen32 = blockLen >>> 2;
    const dataI32 = data.byteOffset % 4 === 0 && len >= blockLen ? _i32(data) : void 0;
    for (let pos = 0; pos < len; ) {
      if (dataI32 !== void 0 && this.pos === 0 && pos % 4 === 0 && len - pos >= blockLen) {
        const blocks = Math.floor((len - pos) / blockLen);
        if (isLE && blocks >= 2) {
          absorbBlocksBI(stateI32, dataI32, pos / 4, blocks, blockLen32, 24);
          pos += blocks * blockLen;
          this.posOut = 0;
          continue;
        }
        for (let i2 = 0, o = pos / 4; i2 < blockLen32; i2++)
          stateI32[i2] ^= dataI32[o + i2];
        pos += blockLen;
        this.keccak();
        continue;
      }
      const take = Math.min(blockLen - this.pos, len - pos);
      for (let i2 = 0; i2 < take; i2++)
        state[this.pos++] ^= data[pos++];
      if (this.pos === blockLen)
        this.keccak();
    }
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { state, suffix, pos, blockLen, outputLen } = this;
    state[pos] ^= suffix;
    state[blockLen - 1] ^= 128;
    this.keccak();
    for (let i2 = 0; i2 < outputLen; i2++)
      out[i2] = state[i2];
    this.destroy();
  }
  digest() {
    aexists(this);
    const out = new Uint8Array(this.outputLen);
    this.digestInto(out);
    return out;
  }
  destroy() {
    this.destroyed = true;
    this.state.fill(0);
  }
  _cloneInto(to) {
    const { blockLen, suffix, outputLen } = this;
    to ||= new _KeccakFixed(blockLen, suffix, outputLen);
    to.blockLen = blockLen;
    to.state32.set(this.state32);
    to.pos = this.pos;
    to.posOut = this.posOut;
    to.finished = this.finished;
    to.suffix = suffix;
    to.outputLen = outputLen;
    to.destroyed = this.destroyed;
    return to;
  }
};
var genKeccak = /* @__PURE__ */ __name((suffix, blockLen, outputLen, info) => {
  const stateful = _createHasher(() => new KeccakFixed(blockLen, suffix, outputLen), info);
  const buf = new ArrayBuffer(200);
  const sharedState = new Uint8Array(buf);
  const sharedState32 = new Uint32Array(buf);
  const sharedStateI32 = new Int32Array(buf);
  let busy = false;
  const hashOneShot = /* @__PURE__ */ __name((input, len) => {
    const shared = !busy;
    const b = shared ? buf : new ArrayBuffer(200);
    const state = shared ? sharedState : new Uint8Array(b);
    const state32 = shared ? sharedState32 : new Uint32Array(b);
    const stateI32 = shared ? sharedStateI32 : new Int32Array(b);
    if (shared)
      busy = true;
    try {
      return keccakOneShotCore(input, len, suffix, blockLen, outputLen, state, state32, stateI32);
    } finally {
      for (let i2 = 0; i2 < 50; i2++)
        stateI32[i2] = 0;
      if (shared)
        busy = false;
    }
  }, "hashOneShot");
  return _wrapShortHash(stateful, blockLen - 1, hashOneShot);
}, "genKeccak");
var sha3_384 = /* @__PURE__ */ genKeccak(
  6,
  104,
  48,
  /* @__PURE__ */ oidNist(9)
);
var abytesDoc = abytes;
var randomBytes2 = randomBytes;
function aobject(value, title = "object") {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.prototype.toString.call(value) !== "[object Object]")
    throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
  return value;
}
__name(aobject, "aobject");
function equalBytes(a, b) {
  a = abytes(a);
  b = abytes(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i2 = 0; i2 < a.length; i2++)
    diff |= a[i2] ^ b[i2];
  return diff === 0;
}
__name(equalBytes, "equalBytes");
function copyBytes(bytes) {
  return new Uint8Array(abytes(bytes));
}
__name(copyBytes, "copyBytes");
function validateOpts(opts) {
  if (isBytes(opts))
    throw new TypeError('"opts" expected object, got Uint8Array');
  if (ArrayBuffer.isView(opts))
    throw new TypeError('"opts" expected object, got ArrayBuffer view');
  aobject(opts, "opts");
}
__name(validateOpts, "validateOpts");
var hasOwn = /* @__PURE__ */ __name((o, k) => Object.prototype.hasOwnProperty.call(o, k), "hasOwn");
function getOwnOption(opts, key) {
  if (hasOwn(opts, key))
    return opts[key];
  if (!(key in opts))
    return void 0;
  for (let p = Object.getPrototypeOf(opts); p !== null; p = Object.getPrototypeOf(p)) {
    if (!hasOwn(p, key))
      continue;
    if (p === Object.prototype)
      return void 0;
    throw new TypeError(`"${key}" option must be an own property`);
  }
  return void 0;
}
__name(getOwnOption, "getOwnOption");
var VER_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "context"
]);
var SIG_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "context",
  "extraEntropy"
]);
function checkOptKeys(opts, allowed) {
  validateOpts(opts);
  for (const k of Object.keys(opts)) {
    if (allowed.includes(k))
      continue;
    if (opts[k] === void 0)
      continue;
    throw new TypeError('unexpected option "' + String(k) + '"; expected one of: ' + allowed.join(", "));
  }
  const normalized = /* @__PURE__ */ Object.create(null);
  for (const k of allowed) {
    const v = getOwnOption(opts, k);
    if (v !== void 0)
      normalized[k] = v;
  }
  return Object.freeze(normalized);
}
__name(checkOptKeys, "checkOptKeys");
function validateVerOpts(opts, allowed = VER_OPT_KEYS) {
  const normalized = checkOptKeys(opts, allowed);
  if (normalized.context !== void 0)
    abytes(normalized.context, void 0, "opts.context");
  return normalized;
}
__name(validateVerOpts, "validateVerOpts");
function validateSigOpts(opts, allowed = SIG_OPT_KEYS) {
  const normalized = checkOptKeys(opts, allowed);
  if (normalized.context !== void 0)
    abytes(normalized.context, void 0, "opts.context");
  if (normalized.extraEntropy !== false && normalized.extraEntropy !== void 0)
    abytes(normalized.extraEntropy, void 0, "opts.extraEntropy");
  return normalized;
}
__name(validateSigOpts, "validateSigOpts");
function cleanBytes(...list) {
  for (const t of list) {
    if (Array.isArray(t))
      for (const b of t)
        b.fill(0);
    else
      t.fill(0);
  }
}
__name(cleanBytes, "cleanBytes");
var EMPTY = /* @__PURE__ */ Uint8Array.of();
function getMessage(msg, ctx = EMPTY) {
  abytes(msg, void 0, "msg");
  abytes(ctx, void 0, "ctx");
  if (ctx.length > 255)
    throw new RangeError("context should be 255 bytes or less");
  return concatBytes(new Uint8Array([0, ctx.length]), ctx, msg);
}
__name(getMessage, "getMessage");
var oidNistP = /* @__PURE__ */ Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2]);
var XOF_OID_OUTPUT_LEN = /* @__PURE__ */ (() => ({
  "060960864801650304020b": 32,
  // id-shake128, SHAKE128(M, 256)
  "060960864801650304020c": 64
  // id-shake256, SHAKE256(M, 512)
}))();
function checkHash(hash, requiredStrength = 0) {
  if (typeof hash !== "function" || typeof hash.create !== "function")
    throw new TypeError('"hash" expected hash function, got type=' + typeof hash);
  ahash(hash);
  anumber(requiredStrength, "requiredStrength");
  const oid = hash.oid;
  abytes(oid, void 0, "hash.oid");
  if (!equalBytes(oid.subarray(0, 10), oidNistP))
    throw new Error('"hash.oid" is invalid: expected NIST hash');
  const xofLen = XOF_OID_OUTPUT_LEN[bytesToHex(oid)];
  if (xofLen !== void 0 && hash.outputLen !== xofLen) {
    throw new Error("Pre-hash XOF output length must be " + xofLen + " bytes for this OID, got: " + hash.outputLen);
  }
  const collisionResistance = hash.outputLen * 8 / 2;
  if (requiredStrength > collisionResistance) {
    throw new Error("Pre-hash security strength too low: " + collisionResistance + ", required: " + requiredStrength);
  }
}
__name(checkHash, "checkHash");
function getMessagePrehash(hash, msg, ctx = EMPTY) {
  checkHash(hash);
  abytes(msg, void 0, "msg");
  abytes(ctx, void 0, "ctx");
  if (ctx.length > 255)
    throw new RangeError("context should be 255 bytes or less");
  const { outputLen, oid } = hash;
  const hashed = abytes(hash(msg), outputLen, "hash(msg)");
  return concatBytes(new Uint8Array([1, ctx.length]), ctx, oid, hashed);
}
__name(getMessagePrehash, "getMessagePrehash");
var INTERNAL_SIG_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "extraEntropy",
  "externalMu"
]);
var INTERNAL_VER_OPT_KEYS = /* @__PURE__ */ Object.freeze(["externalMu"]);
function validateInternalOpts(opts, allowed) {
  const normalized = checkOptKeys(opts, allowed);
  if (normalized.externalMu !== void 0)
    abool(normalized.externalMu, "opts.externalMu");
  return normalized;
}
__name(validateInternalOpts, "validateInternalOpts");
var N = 256;
var Q = 8380417;
var Q_HALF = 4190208;
var ROOT_OF_UNITY = 1753;
var F = 8347681;
var F_S = -32736;
var D = 13;
var T0_BIAS = 4096;
var GAMMA1_17 = 131072;
var GAMMA1_19 = 524288;
var GAMMA2_1 = Math.floor((Q - 1) / 88) | 0;
var GAMMA2_2 = Math.floor((Q - 1) / 32) | 0;
var PARAMS = /* @__PURE__ */ (() => Object.freeze({
  2: Object.freeze({
    K: 4,
    L: 4,
    D,
    GAMMA1: 2 ** 17,
    GAMMA2: GAMMA2_1,
    TAU: 39,
    ETA: 2,
    OMEGA: 80
  }),
  3: Object.freeze({
    K: 6,
    L: 5,
    D,
    GAMMA1: 2 ** 19,
    GAMMA2: GAMMA2_2,
    TAU: 49,
    ETA: 4,
    OMEGA: 55
  }),
  5: Object.freeze({
    K: 8,
    L: 7,
    D,
    GAMMA1: 2 ** 19,
    GAMMA2: GAMMA2_2,
    TAU: 60,
    ETA: 2,
    OMEGA: 75
  })
}))();
var NTT_TABLES = /* @__PURE__ */ (() => {
  const pows = new Int32Array(N);
  pows[0] = 1;
  for (let i2 = 1; i2 < N; i2++)
    pows[i2] = pows[i2 - 1] * ROOT_OF_UNITY % Q;
  const zetasS = new Int32Array(N);
  const zetasF = new Float64Array(N);
  for (let i2 = 0; i2 < N; i2++) {
    let brv = 0;
    for (let b = 0, x2 = i2; b < 8; b++, x2 >>= 1)
      brv = brv << 1 | x2 & 1;
    const z = pows[brv];
    const zs = z > Q_HALF ? z - Q : z;
    zetasS[i2] = zs;
    zetasF[i2] = zs / Q;
  }
  const z1Raw = pows[128];
  const z1fRaw = z1Raw * F % Q;
  const z1fS = z1fRaw > Q_HALF ? z1fRaw - Q : z1fRaw;
  return { zetasS, zetasF, z1fS, z1fF: z1fS / Q, invQ: 1 / Q, fF: F_S / Q };
})();
function nttForward(a, off) {
  const { zetasS, zetasF } = NTT_TABLES;
  let k = 0;
  for (let len = 128; len >= 2; len >>= 2) {
    const half = len >> 1, step = len << 1;
    for (let start = 0; start < N; start += step) {
      const z0 = zetasS[++k], z0F = zetasF[k], k1 = k << 1;
      const z1 = zetasS[k1], z1F = zetasF[k1], z2 = zetasS[k1 + 1], z2F = zetasF[k1 + 1];
      for (let j = off + start, end = off + start + half; j < end; j++) {
        const j1 = j + half, j2 = j + len, j3 = j2 + half;
        const x0 = a[j], x1 = a[j1], x2 = a[j2], x3 = a[j3];
        const t2 = Math.imul(x2, z0) - Math.imul(x2 * z0F | 0, Q) | 0;
        const t3 = Math.imul(x3, z0) - Math.imul(x3 * z0F | 0, Q) | 0;
        const y0 = x0 + t2 | 0, y2 = x0 - t2 | 0, y1 = x1 + t3 | 0, y3 = x1 - t3 | 0;
        const u1 = Math.imul(y1, z1) - Math.imul(y1 * z1F | 0, Q) | 0;
        const u3 = Math.imul(y3, z2) - Math.imul(y3 * z2F | 0, Q) | 0;
        a[j] = y0 + u1 | 0;
        a[j1] = y0 - u1 | 0;
        a[j2] = y2 + u3 | 0;
        a[j3] = y2 - u3 | 0;
      }
    }
    k += N / len;
  }
}
__name(nttForward, "nttForward");
function nttInverse(a, off) {
  const { zetasS, zetasF, z1fS, z1fF, fF } = NTT_TABLES;
  for (let len = 1; len < 64; len <<= 2) {
    const dbl = len << 1, step = len << 2;
    for (let start = 0, kp = 128 / len - 1; start < N; start += step, kp--) {
      const kR = kp << 1, kL = kR + 1;
      const zL2 = zetasS[kL], zLF2 = zetasF[kL], zR2 = zetasS[kR], zRF2 = zetasF[kR];
      const zP = zetasS[kp], zPF = zetasF[kp];
      for (let j = off + start, end = off + start + len; j < end; j++) {
        const j1 = j + len, j2 = j + dbl, j3 = j2 + len;
        const x0 = a[j], x1 = a[j1], x2 = a[j2], x3 = a[j3];
        const y0 = x0 + x1 | 0, d0 = x1 - x0 | 0;
        const y1 = Math.imul(d0, zL2) - Math.imul(d0 * zLF2 | 0, Q) | 0;
        const y2 = x2 + x3 | 0, d1 = x3 - x2 | 0;
        const y3 = Math.imul(d1, zR2) - Math.imul(d1 * zRF2 | 0, Q) | 0;
        a[j] = y0 + y2 | 0;
        const d2 = y2 - y0 | 0;
        a[j2] = Math.imul(d2, zP) - Math.imul(d2 * zPF | 0, Q) | 0;
        a[j1] = y1 + y3 | 0;
        const d3 = y3 - y1 | 0;
        a[j3] = Math.imul(d3, zP) - Math.imul(d3 * zPF | 0, Q) | 0;
      }
    }
  }
  const zL = zetasS[3], zLF = zetasF[3], zR = zetasS[2], zRF = zetasF[2];
  for (let j = off, end = off + 64; j < end; j++) {
    const j1 = j + 64, j2 = j + 128, j3 = j + 192;
    const x0 = a[j], x1 = a[j1], x2 = a[j2], x3 = a[j3];
    const y0 = x0 + x1 | 0, d0 = x1 - x0 | 0;
    const y1 = Math.imul(d0, zL) - Math.imul(d0 * zLF | 0, Q) | 0;
    const y2 = x2 + x3 | 0, d1 = x3 - x2 | 0;
    const y3 = Math.imul(d1, zR) - Math.imul(d1 * zRF | 0, Q) | 0;
    const s0 = y0 + y2 | 0, d2 = y2 - y0 | 0;
    a[j] = Math.imul(s0, F_S) - Math.imul(s0 * fF | 0, Q) | 0;
    a[j2] = Math.imul(d2, z1fS) - Math.imul(d2 * z1fF | 0, Q) | 0;
    const s1 = y1 + y3 | 0, d3 = y3 - y1 | 0;
    a[j1] = Math.imul(s1, F_S) - Math.imul(s1 * fF | 0, Q) | 0;
    a[j3] = Math.imul(d3, z1fS) - Math.imul(d3 * z1fF | 0, Q) | 0;
  }
}
__name(nttInverse, "nttInverse");
function mulNTTInto(dst, a, aOff, b) {
  const { invQ } = NTT_TABLES;
  for (let i2 = 0; i2 < N; i2++) {
    const ai = a[aOff + i2];
    const bi = b[i2];
    const q = ai * bi * invQ | 0;
    dst[i2] = Math.imul(ai, bi) - Math.imul(q, Q) | 0;
  }
}
__name(mulNTTInto, "mulNTTInto");
function polyChknormCentered(p, off, B) {
  let bad2 = 0;
  for (let i2 = off; i2 < off + N; i2++) {
    const v = p[i2];
    const m = v >> 31;
    const abs = (v ^ m) - m;
    bad2 |= B - 1 - abs >> 31;
  }
  return bad2 !== 0;
}
__name(polyChknormCentered, "polyChknormCentered");
function polyCenter(p) {
  for (let c = 0; c < N; c++) {
    let t = p[c];
    t = t + (t >> 31 & Q) | 0;
    p[c] = t - (Q_HALF - t >> 31 & Q) | 0;
  }
}
__name(polyCenter, "polyCenter");
function power2RoundInto(t1, t0, t, s2, s2Off) {
  for (let c = 0; c < N; c++) {
    let v = t[c] + s2[s2Off + c] | 0;
    v = v + (v >> 31 & Q) | 0;
    v = v + (v >> 31 & Q) | 0;
    v = v - (Q - 1 - v >> 31 & Q) | 0;
    const r1 = v + 4095 >> D;
    t1[c] = r1;
    t0[c] = v - (r1 << D);
  }
}
__name(power2RoundInto, "power2RoundInto");
function packT1(out, outOff, p) {
  for (let i2 = 0; i2 < 64; i2++) {
    const j = i2 << 2, o = outOff + i2 * 5;
    const t0 = p[j], t1 = p[j + 1], t2 = p[j + 2], t3 = p[j + 3];
    out[o] = t0;
    out[o + 1] = t0 >> 8 | t1 << 2;
    out[o + 2] = t1 >> 6 | t2 << 4;
    out[o + 3] = t2 >> 4 | t3 << 6;
    out[o + 4] = t3 >> 2;
  }
}
__name(packT1, "packT1");
function unpackT1(out, src, srcOff) {
  for (let i2 = 0; i2 < 64; i2++) {
    const j = i2 << 2, o = srcOff + i2 * 5;
    const b0 = src[o], b1 = src[o + 1], b2 = src[o + 2], b3 = src[o + 3], b4 = src[o + 4];
    out[j] = b0 | (b1 & 3) << 8;
    out[j + 1] = b1 >> 2 | (b2 & 15) << 6;
    out[j + 2] = b2 >> 4 | (b3 & 63) << 4;
    out[j + 3] = b3 >> 6 | b4 << 2;
  }
}
__name(unpackT1, "unpackT1");
function packT0(out, outOff, p) {
  for (let i2 = 0; i2 < 32; i2++) {
    const j = i2 << 3, o = outOff + i2 * 13;
    const t0 = T0_BIAS - p[j], t1 = T0_BIAS - p[j + 1], t2 = T0_BIAS - p[j + 2], t3 = T0_BIAS - p[j + 3], t4 = T0_BIAS - p[j + 4], t5 = T0_BIAS - p[j + 5], t6 = T0_BIAS - p[j + 6], t7 = T0_BIAS - p[j + 7];
    out[o] = t0;
    out[o + 1] = t0 >> 8 | t1 << 5;
    out[o + 2] = t1 >> 3;
    out[o + 3] = t1 >> 11 | t2 << 2;
    out[o + 4] = t2 >> 6 | t3 << 7;
    out[o + 5] = t3 >> 1;
    out[o + 6] = t3 >> 9 | t4 << 4;
    out[o + 7] = t4 >> 4;
    out[o + 8] = t4 >> 12 | t5 << 1;
    out[o + 9] = t5 >> 7 | t6 << 6;
    out[o + 10] = t6 >> 2;
    out[o + 11] = t6 >> 10 | t7 << 3;
    out[o + 12] = t7 >> 5;
  }
}
__name(packT0, "packT0");
function unpackT0(out, outOff, src, srcOff) {
  for (let i2 = 0; i2 < 32; i2++) {
    const j = outOff + (i2 << 3), o = srcOff + i2 * 13;
    const b0 = src[o], b1 = src[o + 1], b2 = src[o + 2], b3 = src[o + 3], b4 = src[o + 4], b5 = src[o + 5], b6 = src[o + 6], b7 = src[o + 7], b8 = src[o + 8], b9 = src[o + 9], b10 = src[o + 10], b11 = src[o + 11], b12 = src[o + 12];
    out[j] = T0_BIAS - (b0 | (b1 & 31) << 8);
    out[j + 1] = T0_BIAS - (b1 >> 5 | b2 << 3 | (b3 & 3) << 11);
    out[j + 2] = T0_BIAS - (b3 >> 2 | (b4 & 127) << 6);
    out[j + 3] = T0_BIAS - (b4 >> 7 | b5 << 1 | (b6 & 15) << 9);
    out[j + 4] = T0_BIAS - (b6 >> 4 | b7 << 4 | (b8 & 1) << 12);
    out[j + 5] = T0_BIAS - (b8 >> 1 | (b9 & 63) << 7);
    out[j + 6] = T0_BIAS - (b9 >> 6 | b10 << 2 | (b11 & 7) << 10);
    out[j + 7] = T0_BIAS - (b11 >> 3 | b12 << 5);
  }
}
__name(unpackT0, "unpackT0");
function packEta2(out, outOff, p, pOff) {
  for (let i2 = 0; i2 < 32; i2++) {
    const j = pOff + (i2 << 3), o = outOff + i2 * 3;
    const t0 = 2 - p[j], t1 = 2 - p[j + 1], t2 = 2 - p[j + 2], t3 = 2 - p[j + 3], t4 = 2 - p[j + 4], t5 = 2 - p[j + 5], t6 = 2 - p[j + 6], t7 = 2 - p[j + 7];
    out[o] = t0 | t1 << 3 | t2 << 6;
    out[o + 1] = t2 >> 2 | t3 << 1 | t4 << 4 | t5 << 7;
    out[o + 2] = t5 >> 1 | t6 << 2 | t7 << 5;
  }
}
__name(packEta2, "packEta2");
function unpackEta2(out, outOff, src, srcOff) {
  for (let i2 = 0; i2 < 32; i2++) {
    const j = outOff + (i2 << 3), o = srcOff + i2 * 3;
    const b0 = src[o], b1 = src[o + 1], b2 = src[o + 2];
    const t0 = b0 & 7, t1 = b0 >> 3 & 7, t2 = b0 >> 6 | (b1 & 1) << 2, t3 = b1 >> 1 & 7, t4 = b1 >> 4 & 7, t5 = b1 >> 7 | (b2 & 3) << 1, t6 = b2 >> 2 & 7, t7 = b2 >> 5;
    if ((t0 | t1 | t2 | t3 | t4 | t5 | t6 | t7) > 4 && (t0 > 4 || t1 > 4 || t2 > 4 || t3 > 4 || t4 > 4 || t5 > 4 || t6 > 4 || t7 > 4))
      throw new Error("malformed key s1/s2 outside of ETA range [-2, 2]");
    out[j] = 2 - t0;
    out[j + 1] = 2 - t1;
    out[j + 2] = 2 - t2;
    out[j + 3] = 2 - t3;
    out[j + 4] = 2 - t4;
    out[j + 5] = 2 - t5;
    out[j + 6] = 2 - t6;
    out[j + 7] = 2 - t7;
  }
}
__name(unpackEta2, "unpackEta2");
function packEta4(out, outOff, p, pOff) {
  for (let i2 = 0; i2 < 128; i2++) {
    const j = pOff + (i2 << 1), o = outOff + i2;
    const t0 = 4 - p[j], t1 = 4 - p[j + 1];
    out[o] = t0 | t1 << 4;
  }
}
__name(packEta4, "packEta4");
function unpackEta4(out, outOff, src, srcOff) {
  for (let i2 = 0; i2 < 128; i2++) {
    const j = outOff + (i2 << 1), o = srcOff + i2;
    const b0 = src[o];
    const t0 = b0 & 15, t1 = b0 >> 4;
    if (t0 > 8 || t1 > 8)
      throw new Error("malformed key s1/s2 outside of ETA range [-4, 4]");
    out[j] = 4 - t0;
    out[j + 1] = 4 - t1;
  }
}
__name(unpackEta4, "unpackEta4");
function packZ18(out, outOff, p, pOff) {
  for (let i2 = 0; i2 < 64; i2++) {
    const j = pOff + (i2 << 2), o = outOff + i2 * 9;
    const t0 = GAMMA1_17 - p[j], t1 = GAMMA1_17 - p[j + 1], t2 = GAMMA1_17 - p[j + 2], t3 = GAMMA1_17 - p[j + 3];
    out[o] = t0;
    out[o + 1] = t0 >> 8;
    out[o + 2] = t0 >> 16 | t1 << 2;
    out[o + 3] = t1 >> 6;
    out[o + 4] = t1 >> 14 | t2 << 4;
    out[o + 5] = t2 >> 4;
    out[o + 6] = t2 >> 12 | t3 << 6;
    out[o + 7] = t3 >> 2;
    out[o + 8] = t3 >> 10;
  }
}
__name(packZ18, "packZ18");
function unpackZ18(out, outOff, src, srcOff) {
  for (let i2 = 0; i2 < 64; i2++) {
    const j = outOff + (i2 << 2), o = srcOff + i2 * 9;
    const b0 = src[o], b1 = src[o + 1], b2 = src[o + 2], b3 = src[o + 3], b4 = src[o + 4], b5 = src[o + 5], b6 = src[o + 6], b7 = src[o + 7], b8 = src[o + 8];
    out[j] = GAMMA1_17 - (b0 | b1 << 8 | (b2 & 3) << 16);
    out[j + 1] = GAMMA1_17 - (b2 >> 2 | b3 << 6 | (b4 & 15) << 14);
    out[j + 2] = GAMMA1_17 - (b4 >> 4 | b5 << 4 | (b6 & 63) << 12);
    out[j + 3] = GAMMA1_17 - (b6 >> 6 | b7 << 2 | b8 << 10);
  }
}
__name(unpackZ18, "unpackZ18");
function packZ20(out, outOff, p, pOff) {
  for (let i2 = 0; i2 < 128; i2++) {
    const j = pOff + (i2 << 1), o = outOff + i2 * 5;
    const t0 = GAMMA1_19 - p[j], t1 = GAMMA1_19 - p[j + 1];
    out[o] = t0;
    out[o + 1] = t0 >> 8;
    out[o + 2] = t0 >> 16 | t1 << 4;
    out[o + 3] = t1 >> 4;
    out[o + 4] = t1 >> 12;
  }
}
__name(packZ20, "packZ20");
function unpackZ20(out, outOff, src, srcOff) {
  for (let i2 = 0; i2 < 128; i2++) {
    const j = outOff + (i2 << 1), o = srcOff + i2 * 5;
    const b0 = src[o], b1 = src[o + 1], b2 = src[o + 2], b3 = src[o + 3], b4 = src[o + 4];
    out[j] = GAMMA1_19 - (b0 | b1 << 8 | (b2 & 15) << 16);
    out[j + 1] = GAMMA1_19 - (b2 >> 4 | b3 << 4 | b4 << 12);
  }
}
__name(unpackZ20, "unpackZ20");
function newSponge() {
  const buf = new ArrayBuffer(200);
  return { st: new Uint8Array(buf), st32: new Uint32Array(buf) };
}
__name(newSponge, "newSponge");
function permute(st32) {
  swap32IfBE(st32);
  keccakP(st32);
  swap32IfBE(st32);
}
__name(permute, "permute");
function shake256Absorb(sp, in1, in2, in3) {
  const { st, st32 } = sp;
  st32.fill(0);
  let pos = 0;
  const absorb = /* @__PURE__ */ __name((buf) => {
    const len = buf.length;
    let i2 = 0;
    if (pos === 0 && (buf.byteOffset & 3) === 0 && len >= 136) {
      const b32 = new Uint32Array(buf.buffer, buf.byteOffset, len >> 2);
      let w = 0;
      while (len - i2 >= 136) {
        for (let k = 0; k < 34; k++)
          st32[k] ^= b32[w + k];
        permute(st32);
        w += 34;
        i2 += 136;
      }
    }
    while (i2 < len) {
      st[pos++] ^= buf[i2++];
      if (pos === 136) {
        permute(st32);
        pos = 0;
      }
    }
  }, "absorb");
  absorb(in1);
  if (in2)
    absorb(in2);
  if (in3)
    absorb(in3);
  st[pos] ^= 31;
  st[135] ^= 128;
  permute(st32);
}
__name(shake256Absorb, "shake256Absorb");
function shake256Fixed(sp, in1, in2, in3, out) {
  shake256Absorb(sp, in1, in2, in3);
  const { st, st32 } = sp;
  let pos = 0;
  const len = out.length;
  while (pos < len) {
    if (pos > 0)
      permute(st32);
    const take = Math.min(136, len - pos);
    out.set(st.subarray(0, take), pos);
    pos += take;
  }
}
__name(shake256Fixed, "shake256Fixed");
function expandPolyA(sp, rho, j, i2, out, outOff) {
  const { st, st32 } = sp;
  st32.fill(0);
  st.set(rho, 0);
  st[32] = j;
  st[33] = i2;
  st[34] = 31;
  st[167] = 128;
  let cnt = 0;
  while (cnt < N) {
    permute(st32);
    for (let p = 0; p < 168 && cnt < N; p += 3) {
      const t = (st[p] | st[p + 1] << 8 | st[p + 2] << 16) & 8388607;
      if (t < Q)
        out[outOff + cnt++] = t;
    }
  }
}
__name(expandPolyA, "expandPolyA");
function expandPolyAMAC(sp, rho, j, i2, acc, sHat, sOff) {
  const { st, st32 } = sp;
  st32.fill(0);
  st.set(rho, 0);
  st[32] = j;
  st[33] = i2;
  st[34] = 31;
  st[167] = 128;
  let cnt = 0;
  while (cnt < N) {
    permute(st32);
    for (let p = 0; p < 168 && cnt < N; p += 3) {
      const t = (st[p] | st[p + 1] << 8 | st[p + 2] << 16) & 8388607;
      if (t < Q) {
        acc[cnt] += t * sHat[sOff + cnt];
        cnt++;
      }
    }
  }
}
__name(expandPolyAMAC, "expandPolyAMAC");
function expandEta(sp, rhoPrime, nonce, eta, out, outOff) {
  const { st, st32 } = sp;
  st32.fill(0);
  st.set(rhoPrime, 0);
  st[64] = nonce & 255;
  st[65] = nonce >> 8 & 255;
  st[66] = 31;
  st[135] = 128;
  let cnt = 0;
  if (eta === 2) {
    while (cnt < N) {
      permute(st32);
      for (let p = 0; p < 136 && cnt < N; p++) {
        const b = st[p];
        const t0 = b & 15;
        const t1 = b >> 4;
        if (t0 < 15)
          out[outOff + cnt++] = 2 - (t0 - (205 * t0 >> 10) * 5);
        if (t1 < 15 && cnt < N)
          out[outOff + cnt++] = 2 - (t1 - (205 * t1 >> 10) * 5);
      }
    }
  } else {
    while (cnt < N) {
      permute(st32);
      for (let p = 0; p < 136 && cnt < N; p++) {
        const b = st[p];
        const t0 = b & 15;
        const t1 = b >> 4;
        if (t0 < 9)
          out[outOff + cnt++] = 4 - t0;
        if (t1 < 9 && cnt < N)
          out[outOff + cnt++] = 4 - t1;
      }
    }
  }
}
__name(expandEta, "expandEta");
function sampleInBall(sp, seed, tau, out) {
  out.fill(0);
  shake256Absorb(sp, seed, null, null);
  const { st, st32 } = sp;
  let signsLo = (st[0] | st[1] << 8 | st[2] << 16 | st[3] << 24) >>> 0;
  let signsHi = (st[4] | st[5] << 8 | st[6] << 16 | st[7] << 24) >>> 0;
  let pos = 8;
  const start = N - tau;
  for (let i2 = start; i2 < N; i2++) {
    let b;
    do {
      if (pos >= 136) {
        permute(st32);
        pos = 0;
      }
      b = st[pos++];
    } while (b > i2);
    out[i2] = out[b];
    const bit = i2 - start < 32 ? signsLo & 1 : signsHi & 1;
    if (i2 - start < 32)
      signsLo >>>= 1;
    else
      signsHi >>>= 1;
    out[b] = 1 - (bit << 1);
  }
}
__name(sampleInBall, "sampleInBall");
function getRounding(GAMMA2) {
  const isGamma2_2 = GAMMA2 === GAMMA2_2;
  const ALPHA = 2 * GAMMA2;
  const highBitsAndPackW1 = /* @__PURE__ */ __name((w, wOff, w1, w1Out, w1PackOff) => {
    if (isGamma2_2) {
      for (let c = 0; c < N; c += 2) {
        let v0 = w[wOff + c];
        v0 = v0 + (v0 >> 31 & Q) | 0;
        v0 = v0 - (Q - 1 - v0 >> 31 & Q) | 0;
        w[wOff + c] = v0;
        const h0 = Math.imul(v0 + 127 >> 7, 1025) + (1 << 21) >> 22 & 15;
        w1[wOff + c] = h0;
        let v1 = w[wOff + c + 1];
        v1 = v1 + (v1 >> 31 & Q) | 0;
        v1 = v1 - (Q - 1 - v1 >> 31 & Q) | 0;
        w[wOff + c + 1] = v1;
        const h1 = Math.imul(v1 + 127 >> 7, 1025) + (1 << 21) >> 22 & 15;
        w1[wOff + c + 1] = h1;
        w1Out[w1PackOff++] = h0 | h1 << 4;
      }
    } else {
      for (let c = 0; c < N; c += 4) {
        let v0 = w[wOff + c];
        v0 = v0 + (v0 >> 31 & Q) | 0;
        v0 = v0 - (Q - 1 - v0 >> 31 & Q) | 0;
        w[wOff + c] = v0;
        let h0 = Math.imul(v0 + 127 >> 7, 11275) + (1 << 23) >> 24;
        h0 ^= 43 - h0 >> 31 & h0;
        w1[wOff + c] = h0;
        let v1 = w[wOff + c + 1];
        v1 = v1 + (v1 >> 31 & Q) | 0;
        v1 = v1 - (Q - 1 - v1 >> 31 & Q) | 0;
        w[wOff + c + 1] = v1;
        let h1 = Math.imul(v1 + 127 >> 7, 11275) + (1 << 23) >> 24;
        h1 ^= 43 - h1 >> 31 & h1;
        w1[wOff + c + 1] = h1;
        let v2 = w[wOff + c + 2];
        v2 = v2 + (v2 >> 31 & Q) | 0;
        v2 = v2 - (Q - 1 - v2 >> 31 & Q) | 0;
        w[wOff + c + 2] = v2;
        let h2 = Math.imul(v2 + 127 >> 7, 11275) + (1 << 23) >> 24;
        h2 ^= 43 - h2 >> 31 & h2;
        w1[wOff + c + 2] = h2;
        let v3 = w[wOff + c + 3];
        v3 = v3 + (v3 >> 31 & Q) | 0;
        v3 = v3 - (Q - 1 - v3 >> 31 & Q) | 0;
        w[wOff + c + 3] = v3;
        let h3 = Math.imul(v3 + 127 >> 7, 11275) + (1 << 23) >> 24;
        h3 ^= 43 - h3 >> 31 & h3;
        w1[wOff + c + 3] = h3;
        w1Out[w1PackOff++] = h0 | h1 << 6;
        w1Out[w1PackOff++] = h1 >> 2 | h2 << 4;
        w1Out[w1PackOff++] = h2 >> 4 | h3 << 2;
      }
    }
  }, "highBitsAndPackW1");
  const lowBitsSub = /* @__PURE__ */ __name((r0All, rOff, w, cs2) => {
    if (isGamma2_2) {
      for (let c = 0; c < N; c++) {
        let t = cs2[c];
        t = t + (t >> 31 & Q) | 0;
        t = t - (Q_HALF - t >> 31 & Q) | 0;
        let v = w[rOff + c] - t | 0;
        v = v + (v >> 31 & Q) | 0;
        v = v - (Q - 1 - v >> 31 & Q) | 0;
        const a1 = Math.imul(v + 127 >> 7, 1025) + (1 << 21) >> 22 & 15;
        let a0 = v - Math.imul(a1, ALPHA) | 0;
        a0 = a0 - (Q_HALF - a0 >> 31 & Q) | 0;
        r0All[rOff + c] = a0;
      }
    } else {
      for (let c = 0; c < N; c++) {
        let t = cs2[c];
        t = t + (t >> 31 & Q) | 0;
        t = t - (Q_HALF - t >> 31 & Q) | 0;
        let v = w[rOff + c] - t | 0;
        v = v + (v >> 31 & Q) | 0;
        v = v - (Q - 1 - v >> 31 & Q) | 0;
        let a1 = Math.imul(v + 127 >> 7, 11275) + (1 << 23) >> 24;
        a1 ^= 43 - a1 >> 31 & a1;
        let a0 = v - Math.imul(a1, ALPHA) | 0;
        a0 = a0 - (Q_HALF - a0 >> 31 & Q) | 0;
        r0All[rOff + c] = a0;
      }
    }
  }, "lowBitsSub");
  const useHintAndPackW1 = /* @__PURE__ */ __name((wApprox, hRow, w1Out, w1PackOff) => {
    if (isGamma2_2) {
      for (let c = 0; c < N; c += 2) {
        let v0 = wApprox[c];
        v0 = v0 + (v0 >> 31 & Q) | 0;
        v0 = v0 - (Q - 1 - v0 >> 31 & Q) | 0;
        let a10 = Math.imul(v0 + 127 >> 7, 1025) + (1 << 21) >> 22 & 15;
        if (hRow[c]) {
          let a00 = v0 - Math.imul(a10, ALPHA) | 0;
          a00 = a00 - (Q_HALF - a00 >> 31 & Q) | 0;
          a10 = a00 > 0 ? a10 + 1 & 15 : a10 - 1 & 15;
        }
        let v1 = wApprox[c + 1];
        v1 = v1 + (v1 >> 31 & Q) | 0;
        v1 = v1 - (Q - 1 - v1 >> 31 & Q) | 0;
        let a11 = Math.imul(v1 + 127 >> 7, 1025) + (1 << 21) >> 22 & 15;
        if (hRow[c + 1]) {
          let a01 = v1 - Math.imul(a11, ALPHA) | 0;
          a01 = a01 - (Q_HALF - a01 >> 31 & Q) | 0;
          a11 = a01 > 0 ? a11 + 1 & 15 : a11 - 1 & 15;
        }
        w1Out[w1PackOff++] = a10 | a11 << 4;
      }
    } else {
      const useOne = /* @__PURE__ */ __name((idx) => {
        let v = wApprox[idx];
        v = v + (v >> 31 & Q) | 0;
        v = v - (Q - 1 - v >> 31 & Q) | 0;
        let a1 = Math.imul(v + 127 >> 7, 11275) + (1 << 23) >> 24;
        a1 ^= 43 - a1 >> 31 & a1;
        if (hRow[idx]) {
          let a0 = v - Math.imul(a1, ALPHA) | 0;
          a0 = a0 - (Q_HALF - a0 >> 31 & Q) | 0;
          a1 = a0 > 0 ? a1 === 43 ? 0 : a1 + 1 : a1 === 0 ? 43 : a1 - 1;
        }
        return a1;
      }, "useOne");
      for (let c = 0; c < N; c += 4) {
        const a0 = useOne(c);
        const a1 = useOne(c + 1);
        const a2 = useOne(c + 2);
        const a3 = useOne(c + 3);
        w1Out[w1PackOff++] = a0 | a1 << 6;
        w1Out[w1PackOff++] = a1 >> 2 | a2 << 4;
        w1Out[w1PackOff++] = a2 >> 4 | a3 << 2;
      }
    }
  }, "useHintAndPackW1");
  return { highBitsAndPackW1, lowBitsSub, useHintAndPackW1 };
}
__name(getRounding, "getRounding");
function getDilithium(opts_) {
  const opts = opts_;
  const { K, L, GAMMA1, GAMMA2, TAU, ETA, OMEGA } = opts;
  const { CRH_BYTES, TR_BYTES, C_TILDE_BYTES, securityLevel } = opts;
  if (![2, 4].includes(ETA))
    throw new Error("Wrong ETA");
  if (![GAMMA1_17, GAMMA1_19].includes(GAMMA1))
    throw new Error("Wrong GAMMA1");
  if (![GAMMA2_1, GAMMA2_2].includes(GAMMA2))
    throw new Error("Wrong GAMMA2");
  const BETA = TAU * ETA;
  const isGamma2_2 = GAMMA2 === GAMMA2_2;
  const INV_Q = 1 / Q;
  const { highBitsAndPackW1, lowBitsSub, useHintAndPackW1 } = getRounding(GAMMA2);
  const ETA_POLY_BYTES = ETA === 2 ? 96 : 128;
  const Z_POLY_BYTES = GAMMA1 === GAMMA1_17 ? 576 : 640;
  const W1_POLY_BYTES = isGamma2_2 ? 128 : 192;
  const PK_LEN = 32 + K * 320;
  const SK_LEN = 32 + 32 + TR_BYTES + (L + K) * ETA_POLY_BYTES + K * 416;
  const SIG_LEN = C_TILDE_BYTES + L * Z_POLY_BYTES + OMEGA + K;
  const packEta = ETA === 2 ? packEta2 : packEta4;
  const unpackEta = ETA === 2 ? unpackEta2 : unpackEta4;
  const packZ = GAMMA1 === GAMMA1_17 ? packZ18 : packZ20;
  const unpackZ = GAMMA1 === GAMMA1_17 ? unpackZ18 : unpackZ20;
  const matRowMul = /* @__PURE__ */ __name((w, wOff, A, aRow, z) => {
    const a0 = aRow;
    const a1 = aRow + 256;
    const a2 = aRow + 512;
    const a3 = aRow + 768;
    if (L === 7) {
      const a4 = aRow + 1024;
      const a5 = aRow + 1280;
      const a6 = aRow + 1536;
      for (let c = 0; c < N; c++) {
        const sum = A[a0 + c] * z[c] + A[a1 + c] * z[256 + c] + A[a2 + c] * z[512 + c] + A[a3 + c] * z[768 + c] + A[a4 + c] * z[1024 + c] + A[a5 + c] * z[1280 + c] + A[a6 + c] * z[1536 + c];
        w[wOff + c] = sum - (sum * INV_Q | 0) * Q | 0;
      }
    } else if (L === 5) {
      const a4 = aRow + 1024;
      for (let c = 0; c < N; c++) {
        const sum = A[a0 + c] * z[c] + A[a1 + c] * z[256 + c] + A[a2 + c] * z[512 + c] + A[a3 + c] * z[768 + c] + A[a4 + c] * z[1024 + c];
        w[wOff + c] = sum - (sum * INV_Q | 0) * Q | 0;
      }
    } else {
      for (let c = 0; c < N; c++) {
        const sum = A[a0 + c] * z[c] + A[a1 + c] * z[256 + c] + A[a2 + c] * z[512 + c] + A[a3 + c] * z[768 + c];
        w[wOff + c] = sum - (sum * INV_Q | 0) * Q | 0;
      }
    }
  }, "matRowMul");
  const expandMask = /* @__PURE__ */ __name((sp, rhoPrime, kappa, maskBuf, out, outOff) => {
    const { st, st32 } = sp;
    st32.fill(0);
    st.set(rhoPrime, 0);
    st[64] = kappa & 255;
    st[65] = kappa >> 8 & 255;
    st[66] = 31;
    st[135] = 128;
    let off = 0;
    for (let b = 0; b < 4; b++) {
      permute(st32);
      maskBuf.set(st.subarray(0, 136), off);
      off += 136;
    }
    permute(st32);
    maskBuf.set(st.subarray(0, Z_POLY_BYTES - 544), off);
    unpackZ(out, outOff, maskBuf, 0);
  }, "expandMask");
  const signRandBytes = 32;
  const internal = Object.freeze({
    info: Object.freeze({ type: "internal-ml-dsa" }),
    lengths: Object.freeze({
      secretKey: SK_LEN,
      publicKey: PK_LEN,
      seed: 32,
      signature: SIG_LEN,
      signRand: signRandBytes
    }),
    keygen: /* @__PURE__ */ __name((seed) => {
      const seedDst = new Uint8Array(32 + 2);
      const randSeed = seed === void 0;
      if (randSeed)
        seed = randomBytes2(32);
      abytesDoc(seed, 32, "seed");
      seedDst.set(seed);
      if (randSeed)
        cleanBytes(seed);
      seedDst[32] = K;
      seedDst[33] = L;
      const sp = newSponge();
      const seedExpanded = new Uint8Array(128);
      const s1 = new Int32Array(L * N);
      const s2 = new Int32Array(K * N);
      const s1Hat = new Int32Array(L * N);
      const acc = new Float64Array(N);
      const t = new Int32Array(N);
      const t0 = new Int32Array(N);
      const t1 = new Int32Array(N);
      try {
        shake256Fixed(sp, seedDst, null, null, seedExpanded);
        const rho = seedExpanded.subarray(0, 32);
        const rhoPrime = seedExpanded.subarray(32, 96);
        const K_ = seedExpanded.subarray(96, 128);
        for (let i2 = 0; i2 < L; i2++)
          expandEta(sp, rhoPrime, i2, ETA, s1, i2 * N);
        for (let i2 = 0; i2 < K; i2++)
          expandEta(sp, rhoPrime, L + i2, ETA, s2, i2 * N);
        s1Hat.set(s1);
        for (let i2 = 0; i2 < L; i2++)
          nttForward(s1Hat, i2 * N);
        const publicKey = new Uint8Array(PK_LEN);
        publicKey.set(rho, 0);
        const secretKey = new Uint8Array(SK_LEN);
        secretKey.set(rho, 0);
        secretKey.set(K_, 32);
        let skOff = 64 + TR_BYTES;
        for (let i2 = 0; i2 < L; i2++, skOff += ETA_POLY_BYTES)
          packEta(secretKey, skOff, s1, i2 * N);
        for (let i2 = 0; i2 < K; i2++, skOff += ETA_POLY_BYTES)
          packEta(secretKey, skOff, s2, i2 * N);
        for (let i2 = 0, pkOff = 32; i2 < K; i2++, pkOff += 320, skOff += 416) {
          acc.fill(0);
          for (let j = 0; j < L; j++)
            expandPolyAMAC(sp, rho, j, i2, acc, s1Hat, j * N);
          for (let c = 0; c < N; c++) {
            const s = acc[c];
            t[c] = s - (s * INV_Q | 0) * Q | 0;
          }
          nttInverse(t, 0);
          power2RoundInto(t1, t0, t, s2, i2 * N);
          packT1(publicKey, pkOff, t1);
          packT0(secretKey, skOff, t0);
        }
        shake256Fixed(sp, publicKey, null, null, secretKey.subarray(64, 64 + TR_BYTES));
        return { publicKey, secretKey };
      } finally {
        cleanBytes(sp.st, seedDst, seedExpanded, s1, s2, s1Hat, t, t0, t1);
        acc.fill(0);
      }
    }, "keygen"),
    getPublicKey: /* @__PURE__ */ __name((secretKey) => {
      abytesDoc(secretKey, SK_LEN, "secretKey");
      const rho = secretKey.subarray(0, 32);
      const sp = newSponge();
      const s1Hat = new Int32Array(L * N);
      const s2 = new Int32Array(K * N);
      const acc = new Float64Array(N);
      const tmp = new Int32Array(N);
      const t1 = new Int32Array(N);
      try {
        let off = 64 + TR_BYTES;
        for (let i2 = 0; i2 < L; i2++, off += ETA_POLY_BYTES) {
          unpackEta(s1Hat, i2 * N, secretKey, off);
          nttForward(s1Hat, i2 * N);
        }
        for (let i2 = 0; i2 < K; i2++, off += ETA_POLY_BYTES) {
          unpackEta(s2, i2 * N, secretKey, off);
        }
        const publicKey = new Uint8Array(PK_LEN);
        publicKey.set(rho, 0);
        for (let i2 = 0, pkOff = 32; i2 < K; i2++, pkOff += 320) {
          acc.fill(0);
          for (let j = 0; j < L; j++)
            expandPolyAMAC(sp, rho, j, i2, acc, s1Hat, j * N);
          for (let c = 0; c < N; c++) {
            const s = acc[c];
            tmp[c] = s - (s * INV_Q | 0) * Q | 0;
          }
          nttInverse(tmp, 0);
          power2RoundInto(t1, tmp, tmp, s2, i2 * N);
          packT1(publicKey, pkOff, t1);
        }
        return publicKey;
      } finally {
        cleanBytes(sp.st, s1Hat, s2, tmp, t1);
        acc.fill(0);
      }
    }, "getPublicKey"),
    // NOTE: random is optional.
    sign: /* @__PURE__ */ __name((msg, secretKey, opts2 = {}) => {
      opts2 = validateSigOpts(opts2, INTERNAL_SIG_OPT_KEYS);
      opts2 = validateInternalOpts(opts2, INTERNAL_SIG_OPT_KEYS);
      const { extraEntropy: random, externalMu = false } = opts2;
      if (externalMu)
        abytesDoc(msg, CRH_BYTES, "mu");
      else
        abytesDoc(msg, void 0, "msg");
      const ownRnd = random === false || random === void 0;
      const rnd = random === false ? new Uint8Array(32) : random === void 0 ? randomBytes2(signRandBytes) : random;
      abytesDoc(rnd, 32, "extraEntropy");
      const s1Hat = new Int32Array(L * N);
      const s2Hat = new Int32Array(K * N);
      const t0Hat = new Int32Array(K * N);
      try {
        abytesDoc(secretKey, SK_LEN, "secretKey");
        let off = 64 + TR_BYTES;
        for (let i2 = 0; i2 < L; i2++, off += ETA_POLY_BYTES) {
          unpackEta(s1Hat, i2 * N, secretKey, off);
          nttForward(s1Hat, i2 * N);
        }
        for (let i2 = 0; i2 < K; i2++, off += ETA_POLY_BYTES) {
          unpackEta(s2Hat, i2 * N, secretKey, off);
          nttForward(s2Hat, i2 * N);
        }
        for (let i2 = 0; i2 < K; i2++, off += 416) {
          unpackT0(t0Hat, i2 * N, secretKey, off);
          nttForward(t0Hat, i2 * N);
        }
      } catch (error) {
        cleanBytes(s1Hat, s2Hat, t0Hat);
        if (ownRnd)
          cleanBytes(rnd);
        throw error;
      }
      const rho = secretKey.subarray(0, 32);
      const _K = secretKey.subarray(32, 64);
      const tr = secretKey.subarray(64, 64 + TR_BYTES);
      const sp = newSponge();
      const A = new Int32Array(K * L * N);
      const mu = externalMu ? msg : new Uint8Array(CRH_BYTES);
      const rhoprime = new Uint8Array(CRH_BYTES);
      const maskBuf = new Uint8Array(Z_POLY_BYTES);
      const y = new Int32Array(L * N);
      const zNtt = new Int32Array(L * N);
      const w = new Int32Array(K * N);
      const w1 = new Uint8Array(K * N);
      const cTildeIn = new Uint8Array(CRH_BYTES + K * W1_POLY_BYTES);
      const cTilde = new Uint8Array(C_TILDE_BYTES);
      const cHat = new Int32Array(N);
      const zOut = new Int32Array(L * N);
      const tmp = new Int32Array(N);
      const r0All = new Int32Array(K * N);
      const hintBuf = new Uint8Array(OMEGA + K);
      try {
        for (let i2 = 0; i2 < K; i2++) {
          for (let j = 0; j < L; j++)
            expandPolyA(sp, rho, j, i2, A, (i2 * L + j) * N);
        }
        if (!externalMu)
          shake256Fixed(sp, tr, msg, null, mu);
        shake256Fixed(sp, _K, rnd, mu, rhoprime);
        if (ownRnd)
          cleanBytes(rnd);
        cTildeIn.set(mu, 0);
        main_loop: for (let kappa = 0; ; ) {
          for (let i2 = 0; i2 < L; i2++, kappa++) {
            expandMask(sp, rhoprime, kappa, maskBuf, y, i2 * N);
          }
          zNtt.set(y);
          for (let i2 = 0; i2 < L; i2++)
            nttForward(zNtt, i2 * N);
          for (let i2 = 0, w1PackOff = CRH_BYTES; i2 < K; i2++, w1PackOff += W1_POLY_BYTES) {
            const wOff = i2 * N;
            matRowMul(w, wOff, A, i2 * L * N, zNtt);
            nttInverse(w, wOff);
            highBitsAndPackW1(w, wOff, w1, cTildeIn, w1PackOff);
          }
          shake256Fixed(sp, cTildeIn, null, null, cTilde);
          sampleInBall(sp, cTilde, TAU, cHat);
          nttForward(cHat, 0);
          for (let i2 = 0; i2 < L; i2++) {
            const zOff = i2 * N;
            mulNTTInto(tmp, s1Hat, zOff, cHat);
            nttInverse(tmp, 0);
            polyCenter(tmp);
            for (let c = 0; c < N; c++)
              zOut[zOff + c] = tmp[c] + y[zOff + c] | 0;
            if (polyChknormCentered(zOut, zOff, GAMMA1 - BETA))
              continue main_loop;
          }
          for (let i2 = 0; i2 < K; i2++) {
            const rOff = i2 * N;
            mulNTTInto(tmp, s2Hat, rOff, cHat);
            nttInverse(tmp, 0);
            lowBitsSub(r0All, rOff, w, tmp);
            if (polyChknormCentered(r0All, rOff, GAMMA2 - BETA))
              continue main_loop;
          }
          let cnt = 0;
          hintBuf.fill(0);
          for (let i2 = 0; i2 < K; i2++) {
            const hOff = i2 * N;
            mulNTTInto(tmp, t0Hat, hOff, cHat);
            nttInverse(tmp, 0);
            polyCenter(tmp);
            if (polyChknormCentered(tmp, 0, GAMMA2))
              continue main_loop;
            for (let c = 0; c < N; c++) {
              const zSigned = r0All[hOff + c] + tmp[c] | 0;
              if (zSigned > GAMMA2 || zSigned < -GAMMA2 || zSigned === -GAMMA2 && w1[hOff + c] !== 0) {
                if (cnt >= OMEGA)
                  continue main_loop;
                hintBuf[cnt++] = c;
              }
            }
            hintBuf[OMEGA + i2] = cnt;
          }
          const res = new Uint8Array(SIG_LEN);
          res.set(cTilde, 0);
          let sigOff = C_TILDE_BYTES;
          for (let i2 = 0; i2 < L; i2++, sigOff += Z_POLY_BYTES)
            packZ(res, sigOff, zOut, i2 * N);
          res.set(hintBuf, sigOff);
          return res;
        }
      } finally {
        cleanBytes(sp.st, A, s1Hat, s2Hat, t0Hat, rhoprime, maskBuf, y, zNtt, w, w1, cTildeIn, cTilde, cHat, zOut, tmp, r0All, hintBuf);
        if (ownRnd)
          cleanBytes(rnd);
        if (!externalMu)
          cleanBytes(mu);
      }
    }, "sign"),
    verify: /* @__PURE__ */ __name((sig, msg, publicKey, opts2 = {}) => {
      opts2 = validateInternalOpts(opts2, INTERNAL_VER_OPT_KEYS);
      const { externalMu = false } = opts2;
      if (externalMu)
        abytesDoc(msg, CRH_BYTES, "mu");
      else
        abytesDoc(msg, void 0, "msg");
      abytesDoc(publicKey, PK_LEN, "publicKey");
      abytesDoc(sig, SIG_LEN, "signature");
      const sigCopy = copyBytes(sig);
      const cTilde = sigCopy.subarray(0, C_TILDE_BYTES);
      const hintOff = C_TILDE_BYTES + L * Z_POLY_BYTES;
      let prevK = 0;
      for (let i2 = 0; i2 < K; i2++) {
        const ki = sigCopy[hintOff + OMEGA + i2];
        if (ki < prevK || ki > OMEGA)
          return false;
        for (let j = prevK + 1; j < ki; j++) {
          if (sigCopy[hintOff + j] <= sigCopy[hintOff + j - 1])
            return false;
        }
        prevK = ki;
      }
      for (let j = prevK; j < OMEGA; j++)
        if (sigCopy[hintOff + j] !== 0)
          return false;
      const z = new Int32Array(L * N);
      for (let i2 = 0; i2 < L; i2++) {
        unpackZ(z, i2 * N, sigCopy, C_TILDE_BYTES + i2 * Z_POLY_BYTES);
        if (polyChknormCentered(z, i2 * N, GAMMA1 - BETA))
          return false;
        nttForward(z, i2 * N);
      }
      const sp = newSponge();
      const rho = publicKey.subarray(0, 32);
      const tr = new Uint8Array(TR_BYTES);
      shake256Fixed(sp, publicKey, null, null, tr);
      const mu = externalMu ? msg : new Uint8Array(CRH_BYTES);
      if (!externalMu)
        shake256Fixed(sp, tr, msg, null, mu);
      const cHat = new Int32Array(N);
      sampleInBall(sp, cTilde, TAU, cHat);
      nttForward(cHat, 0);
      const c2In = new Uint8Array(CRH_BYTES + K * W1_POLY_BYTES);
      c2In.set(mu, 0);
      const acc = new Float64Array(N);
      const wApprox = new Int32Array(N);
      const t1Poly = new Int32Array(N);
      const hRow = new Uint8Array(N);
      for (let i2 = 0, hStart = 0, w1PackOff = CRH_BYTES; i2 < K; i2++, w1PackOff += W1_POLY_BYTES) {
        unpackT1(t1Poly, publicKey, 32 + i2 * 320);
        for (let c = 0; c < N; c++)
          t1Poly[c] <<= D;
        nttForward(t1Poly, 0);
        acc.fill(0);
        for (let j = 0; j < L; j++)
          expandPolyAMAC(sp, rho, j, i2, acc, z, j * N);
        for (let c = 0; c < N; c++) {
          const ti = t1Poly[c];
          const ci = cHat[c];
          const ct = Math.imul(ti, ci) - Math.imul(ti * ci * INV_Q | 0, Q) | 0;
          const sum = acc[c] - ct;
          wApprox[c] = sum - (sum * INV_Q | 0) * Q | 0;
        }
        nttInverse(wApprox, 0);
        const hEnd = sigCopy[hintOff + OMEGA + i2];
        for (let j = hStart; j < hEnd; j++)
          hRow[sigCopy[hintOff + j]] = 1;
        useHintAndPackW1(wApprox, hRow, c2In, w1PackOff);
        for (let j = hStart; j < hEnd; j++)
          hRow[sigCopy[hintOff + j]] = 0;
        hStart = hEnd;
      }
      const c2 = new Uint8Array(C_TILDE_BYTES);
      shake256Fixed(sp, c2In, null, null, c2);
      return equalBytes(cTilde, c2);
    }, "verify")
  });
  return Object.freeze({
    info: Object.freeze({ type: "ml-dsa" }),
    internal,
    securityLevel,
    keygen: internal.keygen,
    lengths: internal.lengths,
    getPublicKey: internal.getPublicKey,
    sign: /* @__PURE__ */ __name((msg, secretKey, opts2 = {}) => {
      opts2 = validateSigOpts(opts2);
      const M = getMessage(msg, opts2.context);
      const res = internal.sign(M, secretKey, {
        extraEntropy: opts2.extraEntropy,
        externalMu: false
      });
      cleanBytes(M);
      return res;
    }, "sign"),
    verify: /* @__PURE__ */ __name((sig, msg, publicKey, opts2 = {}) => {
      opts2 = validateVerOpts(opts2);
      abytesDoc(sig, void 0, "signature");
      return internal.verify(sig, getMessage(msg, opts2.context), publicKey, { externalMu: false });
    }, "verify"),
    prehash: /* @__PURE__ */ __name((hash) => {
      checkHash(hash, securityLevel);
      const rawHash = hash;
      return Object.freeze({
        info: Object.freeze({ type: "hashml-dsa" }),
        securityLevel,
        lengths: internal.lengths,
        keygen: internal.keygen,
        getPublicKey: internal.getPublicKey,
        sign: /* @__PURE__ */ __name((msg, secretKey, opts2 = {}) => {
          opts2 = validateSigOpts(opts2);
          const M = getMessagePrehash(rawHash, msg, opts2.context);
          const res = internal.sign(M, secretKey, {
            extraEntropy: opts2.extraEntropy,
            externalMu: false
          });
          cleanBytes(M);
          return res;
        }, "sign"),
        verify: /* @__PURE__ */ __name((sig, msg, publicKey, opts2 = {}) => {
          opts2 = validateVerOpts(opts2);
          abytesDoc(sig, void 0, "signature");
          return internal.verify(sig, getMessagePrehash(rawHash, msg, opts2.context), publicKey, {
            externalMu: false
          });
        }, "verify")
      });
    }, "prehash")
  });
}
__name(getDilithium, "getDilithium");
var ml_dsa87 = /* @__PURE__ */ (() => getDilithium({
  ...PARAMS[5],
  CRH_BYTES: 64,
  TR_BYTES: 64,
  C_TILDE_BYTES: 64,
  securityLevel: 256
}))();
var te = new TextEncoder();
var utf8 = /* @__PURE__ */ __name((s) => te.encode(s), "utf8");
var toHex = /* @__PURE__ */ __name((u82) => {
  let s = "";
  for (const b of u82) s += b.toString(16).padStart(2, "0");
  return s;
}, "toHex");
var fromHex = /* @__PURE__ */ __name((h) => {
  if (typeof h !== "string" || h.length % 2 || !/^[0-9a-fA-F]*$/.test(h)) throw new Error("not hex");
  const o = new Uint8Array(h.length / 2);
  for (let i2 = 0; i2 < o.length; i2++) o[i2] = parseInt(h.substr(i2 * 2, 2), 16);
  return o;
}, "fromHex");
var cat = /* @__PURE__ */ __name((...a) => {
  const o = new Uint8Array(a.reduce((n, x2) => n + x2.length, 0));
  let i2 = 0;
  for (const x2 of a) {
    o.set(x2, i2);
    i2 += x2.length;
  }
  return o;
}, "cat");
var bytesEq = /* @__PURE__ */ __name((a, b) => a.length === b.length && a.every((x2, i2) => x2 === b[i2]), "bytesEq");
var cmpBytes = /* @__PURE__ */ __name((a, b) => {
  const n = Math.min(a.length, b.length);
  for (let i2 = 0; i2 < n; i2++) if (a[i2] !== b[i2]) return a[i2] - b[i2];
  return a.length - b.length;
}, "cmpBytes");
var sha3 = /* @__PURE__ */ __name((u82) => sha3_384(u82), "sha3");
var sha3Hex = /* @__PURE__ */ __name((u8OrStr) => toHex(sha3_384(typeof u8OrStr === "string" ? utf8(u8OrStr) : u8OrStr)), "sha3Hex");
var mldsaVerify = /* @__PURE__ */ __name((pubHex, ctxStr, msg, sig) => {
  try {
    return ml_dsa87.verify(sig, msg, fromHex(pubHex), { context: utf8(ctxStr) });
  } catch {
    return false;
  }
}, "mldsaVerify");
var H = /* @__PURE__ */ __name((s) => sha3Hex(utf8(s)), "H");
var jcsStr = /* @__PURE__ */ __name((o) => {
  if (Array.isArray(o)) return "[" + o.map(jcsStr).join(",") + "]";
  if (o && typeof o === "object") return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + jcsStr(o[k])).join(",") + "}";
  return JSON.stringify(o);
}, "jcsStr");
var B2 = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
var keysIs = /* @__PURE__ */ __name((o, ks) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join(",") === [...ks].sort().join(","), "keysIs");
function pieceShapeError(x2) {
  if (!x2 || typeof x2 !== "object") return "piece is not an object";
  if (x2.kind === "line") {
    if (!keysIs(x2, ["id", "kind", "zone", "text"])) return "line piece has fields other than id, kind, zone, text";
    if (typeof x2.text !== "string" || typeof x2.zone !== "string" || typeof x2.id !== "string") return "line piece field types";
    if (x2.text !== x2.text.normalize("NFC") || B2.test(x2.text)) return "line text is not NFC or holds a banned character (B2)";
    return "";
  }
  if (x2.kind === "leaf") {
    if (keysIs(x2, ["id", "kind", "printed_page"])) return typeof x2.printed_page === "string" ? "" : "printed_page type";
    if (!keysIs(x2, ["id", "kind", "printed_page", "image"]) || !keysIs(x2.image, ["bytes", "media_type", "sha3_384", "source_sha256"])) return "leaf piece has fields other than the sealed ones";
    return "";
  }
  return "piece kind is not line or leaf";
}
__name(pieceShapeError, "pieceShapeError");
var HEX96 = /^[0-9a-f]{96}$/;
var pieceHash = /* @__PURE__ */ __name((piece) => H("IBF_PIECE_v1" + jcsStr(piece)), "pieceHash");
var leafHash = /* @__PURE__ */ __name((x2) => H("IBF_LEAF_v2" + x2), "leafHash");
var nodeHash = /* @__PURE__ */ __name((x2, y) => H("IBF_NODE_v2" + x2 + y), "nodeHash");
var boundRoot = /* @__PURE__ */ __name((count, plain) => H("IBF_ROOT_v2" + String(count) + ":" + plain), "boundRoot");
var k2 = /* @__PURE__ */ __name((n) => {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}, "k2");
var cmp = /* @__PURE__ */ __name((a, b) => cmpBytes(utf8(a), utf8(b)), "cmp");
function rebuild(n, lo, known, support) {
  const hi = lo + known.length - 1;
  let used = 0;
  const walk = /* @__PURE__ */ __name((s, e) => {
    if (e <= lo || s > hi) {
      if (used >= support.length) throw new Error("support ran out");
      return support[used++];
    }
    if (e - s === 1) return leafHash(known[s - lo]);
    const k = k2(e - s);
    const l = walk(s, s + k);
    const r = walk(s + k, e);
    return nodeHash(l, r);
  }, "walk");
  const root = walk(0, n);
  if (used !== support.length) throw new Error("support has hashes left over");
  return root;
}
__name(rebuild, "rebuild");
function checkProof2(p, ctx) {
  const fail2 = /* @__PURE__ */ __name((why) => ({ result: "FAIL", why }), "fail2");
  try {
    if (!p || p.format !== "ibf-proof/2") return fail2("format is not ibf-proof/2");
    if (p.collection !== ctx.collection || p.release !== ctx.release) return fail2("collection or release is not the verified one");
    if (!HEX96.test(ctx.releaseRoot)) return fail2("verified root is not 96 hex");
    const n = p.leaf_count, rs = p.run_start, pcs = p.pieces;
    if (!Number.isSafeInteger(n) || n < 1) return fail2("leaf_count");
    if (!Number.isSafeInteger(rs) || rs < 0 || !Array.isArray(pcs) || !pcs.length) return fail2("run_start or pieces");
    const end = rs + pcs.length;
    if (end > n) return fail2("run runs past leaf_count");
    if (p.before == null ? rs !== 0 : rs === 0) return fail2("before must be null exactly when the run starts at leaf 0");
    if (p.after == null ? end !== n : end === n) return fail2("after must be null exactly when the run ends at the last leaf");
    if (p.before && !p.before.piece) return fail2("before must be a written piece");
    if (!Array.isArray(p.support) || !p.support.every((x2) => HEX96.test(x2))) return fail2("support must be 96-hex hashes");
    for (const x2 of [p.before?.piece, ...pcs, p.after?.piece]) if (x2 !== void 0) {
      const e = pieceShapeError(x2);
      if (e) return fail2(e);
    }
    if (p.before && !keysIs(p.before, ["piece"])) return fail2("before has fields other than piece");
    if (p.after && !p.after.hidden && !keysIs(p.after, ["piece"])) return fail2("after has fields other than piece");
    const known = [], ids = [];
    if (p.before) {
      known.push(pieceHash(p.before.piece));
      ids.push(p.before.piece.id);
    }
    for (const x2 of pcs) {
      known.push(pieceHash(x2));
      ids.push(x2.id);
    }
    let partial = false;
    if (p.after) {
      if (p.after.piece) {
        known.push(pieceHash(p.after.piece));
        ids.push(p.after.piece.id);
      } else if (HEX96.test(p.after.hidden ?? "")) {
        known.push(p.after.hidden);
        partial = true;
      } else return fail2("after must be a piece or {hidden}");
    }
    if (!ids.every((i2) => typeof i2 === "string")) return fail2("piece without id");
    for (let i2 = 1; i2 < ids.length; i2++) if (cmp(ids[i2 - 1], ids[i2]) >= 0) return fail2("ids not strictly ascending");
    const lo = p.before ? rs - 1 : rs;
    const plain = rebuild(n, lo, known, p.support);
    if (boundRoot(n, plain) !== ctx.releaseRoot) return fail2("root does not match the signed release root");
    if (p.release_root !== void 0 && p.release_root !== ctx.releaseRoot) return fail2("proof's own release_root differs from the verified one");
    const sel = p.selector;
    const LEAF = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9]{4,6}$/;
    const under = /* @__PURE__ */ __name((pre, id) => id === pre || id.startsWith(pre + "/"), "under");
    if (sel?.prefix !== void 0) {
      if (!pcs.every((x2) => under(sel.prefix, x2.id))) return fail2("a piece is outside the prefix");
      if (p.before && under(sel.prefix, p.before.piece.id)) return fail2("before neighbour is inside the prefix");
      if (p.after?.piece && under(sel.prefix, p.after.piece.id)) return fail2("after neighbour is inside the prefix");
    } else if (Array.isArray(sel?.range) && sel.range.length === 2) {
      const [a, bb] = sel.range;
      if (pcs[0].id !== a) return fail2("run does not start at the selector's first id");
      if (LEAF.test(bb)) {
        if (!under(bb, pcs[pcs.length - 1].id)) return fail2("range ends at a leaf: the run must end with that leaf or a line under it");
        if (p.after?.piece && under(bb, p.after.piece.id)) return fail2("range ends at a leaf but a piece under it follows (its lines were dropped)");
      } else if (pcs[pcs.length - 1].id !== bb) return fail2("run does not end at the selector's last id");
    } else return fail2("selector missing");
    const ex = ctx.expect || {};
    if (ex.prefix !== void 0 && sel.prefix !== ex.prefix) return fail2("the proof's selector is not the cited prefix: a proof for another passage");
    if (ex.range !== void 0 && !(Array.isArray(sel.range) && sel.range[0] === ex.range[0] && sel.range[1] === ex.range[1])) return fail2("the proof's selector is not the cited range: a proof for another passage");
    if (ex.piece !== void 0 && !pcs.some((x2) => x2.id === ex.piece)) return fail2("the cited piece is not in the proved run");
    return { result: partial ? "PARTIAL" : "PASS", why: "", note: "complete only if the release manifest is sorted by id (order NOT audited by a proof alone)" };
  } catch (e) {
    return fail2(e.message);
  }
}
__name(checkProof2, "checkProof2");
var hexBuf = /* @__PURE__ */ __name((h) => fromHex(h), "hexBuf");
var mlVerify = /* @__PURE__ */ __name((k, ctxStr, msg, sigHex) => {
  try {
    return mldsaVerify(k.public_key, ctxStr, msg, fromHex(sigHex));
  } catch {
    return false;
  }
}, "mlVerify");
function historyError(pk) {
  if (!pk || pk.format !== "ibf-publisher-key/1" || pk.sig_alg !== "ML-DSA-87" || !Array.isArray(pk.keys) || !pk.keys.length) return "publisher key history shape";
  const keys = pk.keys, fps = /* @__PURE__ */ new Set();
  for (let i2 = 0; i2 < keys.length; i2++) {
    const k = keys[i2];
    if (!/^[0-9a-f]+$/.test(k.public_key ?? "")) return "public_key is not hex";
    if (sha3Hex(hexBuf(k.public_key)) !== k.fingerprint) return "fingerprint is not SHA3-384 of the public key";
    if (fps.has(k.fingerprint)) return "key repeated in history";
    fps.add(k.fingerprint);
    if (i2 > 0 && keys[i2 - 1].valid_from > k.valid_from) return "valid_from goes backwards";
    if (i2 === 0) {
      if (k.endorsement) return "first key must not carry an endorsement";
      continue;
    }
    const by = keys[i2 - 1];
    if (!k.endorsement || k.endorsement.by !== by.fingerprint) return "key is not endorsed by the key before it";
    const msg = cat(utf8("IBF_KEYROTATE_v1"), utf8(`${pk.publisher}|${by.fingerprint}|${k.valid_from}|`), hexBuf(k.public_key));
    if (!mlVerify(by, "ibf-key-rotate-v1", msg, k.endorsement.signature)) return "endorsement signature does not verify";
    if (by.revocation && k.valid_from >= by.revocation.revoked_at) return "a revoked key endorsed a later key";
  }
  for (let i2 = 0; i2 < keys.length; i2++) {
    const r = keys[i2].revocation;
    if (!r) continue;
    const msg = cat(utf8("IBF_KEYREVOKE_v1"), utf8(`${keys[i2].fingerprint}|${r.revoked_at}`));
    if (!keys.slice(i2).some((k) => mlVerify(k, "ibf-key-revoke-v1", msg, r.signature))) return "revocation signature does not verify";
  }
  return "";
}
__name(historyError, "historyError");
function checkBundle(b, pin, trusted = null, expect = null) {
  const fail2 = /* @__PURE__ */ __name((why) => ({ result: "FAIL", why }), "fail2");
  try {
    if (!b || b.format !== "ibf-bundle/1") return fail2("bundle format wrong");
    const rel = b.release, pk = b.publisher_key;
    if (!rel || rel.format !== "ibf-release/1" || rel.sig_alg !== "ML-DSA-87") return fail2("release shape");
    if (!HEX96.test(rel.release_root ?? "")) return fail2("release_root is not 96 hex");
    let he = historyError(pk);
    if (he) return fail2(he);
    if (rel.publisher !== pk.publisher) return fail2("release publisher is not the key history's publisher");
    let eff = pk;
    if (trusted) {
      he = historyError(trusted);
      if (he) return fail2("trusted history: " + he);
      if (trusted.publisher !== pk.publisher) return fail2("trusted history is for another publisher");
      if (pk.keys.length > trusted.keys.length || !pk.keys.every((k, i2) => JSON.stringify(k.fingerprint) === JSON.stringify(trusted.keys[i2].fingerprint))) return fail2("bundle history is not a prefix of the trusted one (fork)");
      eff = trusted;
    }
    if (typeof b.release_sig !== "string" || !/^[0-9a-f]{9254}\n?$/.test(b.release_sig)) return fail2("release_sig is not 9254 lowercase hex");
    const digest = sha3(cat(utf8("IBF_RELEASE_v1"), utf8(jcsStr(rel))));
    const asserted = rel.rights_claim?.asserted_at;
    const digestHex = toHexStr(digest);
    const signer = eff.keys.find((k) => mlVerify(k, "ibf-release-v1", digest, b.release_sig.trim()));
    if (!signer) return fail2("signature does not verify under any key in the history");
    if (signer.revocation && asserted >= signer.revocation.revoked_at) return fail2("signing key was revoked at or before asserted_at");
    const idx = eff.keys.indexOf(signer);
    if (asserted < signer.valid_from) return fail2("release asserted before the signing key's valid_from");
    if (eff.keys[idx + 1] && asserted >= eff.keys[idx + 1].valid_from) return fail2("signing key was rotated out before asserted_at");
    const ex = expect || {};
    if (ex.digest !== void 0) {
      if (!/^[0-9a-f]{16,96}$/.test(ex.digest) || !digestHex.startsWith(ex.digest)) return fail2("cited release digest does not match the signed release");
    }
    if (ex.edition_id !== void 0 && !b.edition) return fail2("cited edition: the bundle holds no signed edition record");
    if (b.edition !== void 0) {
      const ed = b.edition;
      if (!ed || ed.format !== "ibf-edition/1") return fail2("edition record shape");
      if (ex.edition_id !== void 0 && ed.edition_id !== ex.edition_id) return fail2("cited edition is not the bundle's edition");
      if (ed.sealed_release !== rel.release_root || ed.release_digest !== digestHex) return fail2("edition record does not name this release");
      const eh = sha3(cat(utf8("IBF_EDITION_v1"), utf8(jcsStr(ed))));
      if (typeof b.edition_sig !== "string" || !/^[0-9a-f]{9254}\n?$/.test(b.edition_sig)) return fail2("edition_sig missing or not 9254 hex");
      const es = eff.keys.find((k) => mlVerify(k, "ibf-edition-v1", eh, b.edition_sig.trim()));
      if (!es) return fail2("edition record signature does not verify");
      if (es.revocation && asserted >= es.revocation.revoked_at) return fail2("edition signing key was revoked at or before asserted_at");
    }
    const hasPin = pin !== null && pin !== void 0;
    if (hasPin) {
      if (trusted ? !trusted.keys.some((k) => k.fingerprint === pin) : pin !== signer.fingerprint) return fail2(trusted ? "pin is not a key in the trusted history" : "pin is not the key that signed the release");
    }
    const ctx = { releaseRoot: rel.release_root, collection: rel.collection, release: rel.release, expect: { prefix: ex.prefix, range: ex.range, piece: ex.piece } };
    const pr = b.proof?.format === "ibf-proof/2" ? checkProof2(b.proof, ctx) : b.proof?.format === "ibf-proof/1" ? checkProof1(b.proof, ctx) : fail2("proof format");
    if (pr.result === "FAIL") return pr;
    if (!hasPin && !trusted) return { result: "NOT PROVEN", why: "signature is valid but the signer is only the key the file names (no pin, no trusted history)" };
    return pr;
  } catch (e) {
    return fail2(e.message);
  }
}
__name(checkBundle, "checkBundle");
var toHexStr = /* @__PURE__ */ __name((u82) => [...u82].map((x2) => x2.toString(16).padStart(2, "0")).join(""), "toHexStr");
function checkProof1(p, ctx) {
  const fail2 = /* @__PURE__ */ __name((why) => ({ result: "FAIL", why }), "fail2");
  try {
    if (p.format !== "ibf-proof/1") return fail2("format");
    if (p.collection !== ctx.collection || p.release !== ctx.release) return fail2("collection or release is not the verified one");
    const n = p.leaf_count, i2 = p.leaf_index;
    const leaf = p.piece ? pieceHash(p.piece) : void 0;
    if (p.release_root !== void 0 && p.release_root !== ctx.releaseRoot) return fail2("proof's own release_root differs from the verified one");
    if (ctx.expect?.piece !== void 0 && p.piece_id !== ctx.expect.piece) return fail2("the proof is for another piece than the cited one");
    if (p.h !== leaf || p.piece_id !== p.piece?.id) return fail2("h or piece_id does not match the piece");
    {
      const e = pieceShapeError(p.piece);
      if (e) return fail2(e);
    }
    const path = p.siblings;
    if (!Number.isSafeInteger(n) || n < 1 || !Number.isSafeInteger(i2) || i2 < 0 || i2 >= n || !HEX96.test(leaf ?? "") || !Array.isArray(path)) return fail2("proof/1 shape");
    let r = leafHash(leaf), f = i2, s = n - 1;
    for (const q of path) {
      if (!HEX96.test(q) || s === 0) return fail2("path too long or malformed");
      if (f % 2 === 1 || f === s) {
        r = nodeHash(q, r);
        if (f % 2 === 0) while (f % 2 === 0 && f !== 0) {
          f = Math.floor(f / 2);
          s = Math.floor(s / 2);
        }
      } else r = nodeHash(r, q);
      f = Math.floor(f / 2);
      s = Math.floor(s / 2);
    }
    if (s !== 0) return fail2("path too short");
    return boundRoot(n, r) === ctx.releaseRoot ? { result: "PASS", why: "" } : fail2("root mismatch");
  } catch (e) {
    return fail2(e.message);
  }
}
__name(checkProof1, "checkProof1");
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = /* @__PURE__ */ __name(function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
}, "freb");
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = /* @__PURE__ */ __name(function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
}, "hMap");
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = /* @__PURE__ */ __name(function(a) {
  var m = a[0];
  for (var i2 = 1; i2 < a.length; ++i2) {
    if (a[i2] > m)
      m = a[i2];
  }
  return m;
}, "max");
var bits = /* @__PURE__ */ __name(function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
}, "bits");
var bits16 = /* @__PURE__ */ __name(function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
}, "bits16");
var shft = /* @__PURE__ */ __name(function(p) {
  return (p + 7) / 8 | 0;
}, "shft");
var slc = /* @__PURE__ */ __name(function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
}, "slc");
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "invalid extra field",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data",
  // determined by unknown compression method
  "comment too long"
];
var err = /* @__PURE__ */ __name(function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
}, "err");
var inflt = /* @__PURE__ */ __name(function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;
  var noBuf = !buf, fst = st.i;
  var resize = noBuf || fst != 2;
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  if (!sl || final && !lm)
    return noBuf ? new u8(0) : buf.subarray(0, st.b || 0);
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = /* @__PURE__ */ __name(function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  }, "cbuf");
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, Math.min(t, s + buf.length - bt)), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i2 = 0; i2 < hcLen; ++i2) {
          clt[clim[i2]] = bits(dat, pos + i2 * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i2 = 0; i2 < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i2++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i2 - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i2++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i2 = sym - 257, b = fleb[i2];
          add = bits(dat, pos, (1 << b) - 1) + fl[i2];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final && (resize || bt < buf.length));
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
}, "inflt");
var et = /* @__PURE__ */ new u8(0);
var zls = /* @__PURE__ */ __name(function(d, dict) {
  if ((d[0] & 15) != 8 || d[0] >> 4 > 7 || (d[0] << 8 | d[1]) % 31)
    err(6, "invalid zlib data");
  if ((d[1] >> 5 & 1) == +!dict)
    err(6, "invalid zlib data: " + (d[1] & 32 ? "need" : "unexpected") + " dictionary");
  return (d[1] >> 3 & 4) + 2;
}, "zls");
function unzlibSync(data, opts) {
  return inflt(data.subarray(zls(data, opts && opts.dictionary), -4), { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
__name(unzlibSync, "unzlibSync");
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var StrictJsonError = class extends Error {
  static {
    __name(this, "StrictJsonError");
  }
};
var bad = /* @__PURE__ */ __name((m, at) => {
  throw new StrictJsonError(at === void 0 ? m : `${m} (at byte ${at})`);
}, "bad");
function strictParse(input, opt = {}) {
  const maxDepth = opt.maxDepth ?? 32, maxBytes = opt.maxBytes ?? 1048576, maxInt = opt.maxIntDigits ?? 16, allowFloat = opt.allowFloat ?? false;
  let text;
  if (typeof input === "string") text = input;
  else {
    if (input.length > maxBytes) bad("input larger than limit");
    if (input[0] === 239 && input[1] === 187 && input[2] === 191) bad("byte order mark");
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input);
    } catch {
      bad("not valid UTF-8");
    }
  }
  if (typeof input === "string" && new TextEncoder().encode(input).length > maxBytes) bad("input larger than limit");
  let i2 = 0;
  const ws = /* @__PURE__ */ __name(() => {
    while (i2 < text.length && " 	\n\r".includes(text[i2])) i2++;
  }, "ws");
  const loneSurr = /* @__PURE__ */ __name((s) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s), "loneSurr");
  function str() {
    i2++;
    let out = "";
    for (; ; ) {
      if (i2 >= text.length) bad("unterminated string", i2);
      const c = text[i2];
      if (c === '"') {
        i2++;
        break;
      }
      if (c < " ") bad("raw control character in string", i2);
      if (c === "\\") {
        const e = text[i2 + 1];
        if (e === "u") {
          const h = text.slice(i2 + 2, i2 + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(h)) bad("bad \\u escape", i2);
          out += String.fromCharCode(parseInt(h, 16));
          i2 += 6;
          continue;
        }
        const m = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "	" }[e];
        if (m === void 0) bad("bad escape", i2);
        out += m;
        i2 += 2;
        continue;
      }
      out += c;
      i2++;
    }
    if (loneSurr(out)) bad("lone surrogate in string");
    if (out.includes("\0")) bad("NUL in string");
    return out;
  }
  __name(str, "str");
  function num() {
    const m = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i2, i2 + 64));
    if (!m) bad("bad number", i2);
    const t = m[0];
    if ((m[2] || m[3]) && !allowFloat) bad(`number "${t}" is not a plain integer`, i2);
    if (t === "-0") bad("negative zero", i2);
    if (t.replace("-", "").length > maxInt && !m[2] && !m[3]) bad("integer has too many digits", i2);
    const v2 = Number(t);
    if (!m[2] && !m[3] && !Number.isSafeInteger(v2)) bad("integer outside +/-2^53", i2);
    i2 += t.length;
    return v2;
  }
  __name(num, "num");
  function val(d) {
    if (d > maxDepth) bad("nesting too deep", i2);
    ws();
    const c = text[i2];
    if (c === "{") {
      i2++;
      const o = /* @__PURE__ */ Object.create(null);
      ws();
      if (text[i2] === "}") {
        i2++;
        return o;
      }
      for (; ; ) {
        ws();
        if (text[i2] !== '"') bad("expected a key", i2);
        const k = str();
        if (k === "__proto__" || k === "constructor") bad(`key "${k}" is not allowed`, i2);
        const kn = k.normalize("NFC");
        if (kn in o || k in o) bad(`duplicate key "${k}"`, i2);
        ws();
        if (text[i2] !== ":") bad("expected :", i2);
        i2++;
        o[kn] = val(d + 1);
        ws();
        if (text[i2] === ",") {
          i2++;
          continue;
        }
        if (text[i2] === "}") {
          i2++;
          return o;
        }
        bad("expected , or }", i2);
      }
    }
    if (c === "[") {
      i2++;
      const a = [];
      ws();
      if (text[i2] === "]") {
        i2++;
        return a;
      }
      for (; ; ) {
        a.push(val(d + 1));
        ws();
        if (text[i2] === ",") {
          i2++;
          continue;
        }
        if (text[i2] === "]") {
          i2++;
          return a;
        }
        bad("expected , or ]", i2);
      }
    }
    if (c === '"') return str();
    if (text.startsWith("true", i2)) {
      i2 += 4;
      return true;
    }
    if (text.startsWith("false", i2)) {
      i2 += 5;
      return false;
    }
    if (text.startsWith("null", i2)) {
      i2 += 4;
      return null;
    }
    return num();
  }
  __name(val, "val");
  const v = val(1);
  ws();
  if (i2 !== text.length) bad("bytes after the value", i2);
  return v;
}
__name(strictParse, "strictParse");
var dv = /* @__PURE__ */ __name((b) => new DataView(b.buffer, b.byteOffset, b.byteLength), "dv");
var u32be = /* @__PURE__ */ __name((b, i2) => dv(b).getUint32(i2, false), "u32be");
var u32le = /* @__PURE__ */ __name((b, i2) => dv(b).getUint32(i2, true), "u32le");
var u16be = /* @__PURE__ */ __name((b, i2) => dv(b).getUint16(i2, false), "u16be");
var u16le = /* @__PURE__ */ __name((b, i2) => dv(b).getUint16(i2, true), "u16le");
var latin1 = /* @__PURE__ */ __name((b, s = 0, e = b.length) => {
  let o = "";
  for (let i2 = s; i2 < Math.min(e, b.length); i2++) o += String.fromCharCode(b[i2]);
  return o;
}, "latin1");
var crc32 = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    t[n] = c >>> 0;
  }
  return (b) => {
    let c = 4294967295;
    for (const x2 of b) c = t[(c ^ x2) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  };
})();
var fail = /* @__PURE__ */ __name((why) => ({ ok: false, why }), "fail");
var good = { ok: true, why: "" };
var FOREIGN = [["PK", "zip"], ["PK", "zip"], ["<html", "html"], ["<script", "script"], ["MZ", "exe"], ["\x7FELF", "elf"]];
function foreign(b, own) {
  const head = latin1(b, 0, 8), tail = latin1(b, Math.max(0, b.length - 4096)).toLowerCase();
  for (const [sig, n] of FOREIGN) {
    if (n !== own && head.startsWith(sig)) return n;
    if (tail.includes("<script") || tail.includes("<html") || tail.includes("pk")) return "embedded " + n;
  }
  return "";
}
__name(foreign, "foreign");
var MAX_SIDE = 16384;
var MAX_PIXELS = 5e7;
var PNG_OK = /* @__PURE__ */ new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "gAMA", "sRGB", "cHRM", "pHYs", "sBIT"]);
var PNG_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
var PNG_CH = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
function png(b) {
  if (!bytesEq(b.subarray(0, 8), Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]))) return fail("not a PNG signature");
  let i2 = 8, first = true, sawPlte = false, idatState = 0, w = 0, h = 0, depth = 0, ct = 0, nIdat = 0;
  const idat = [];
  while (i2 < b.length) {
    if (i2 + 12 > b.length) return fail("truncated PNG chunk");
    const len = u32be(b, i2), type = latin1(b, i2 + 4, i2 + 8);
    if (len > 2147483647 || i2 + 12 + len > b.length) return fail("PNG chunk overruns the file");
    if (first && type !== "IHDR") return fail("PNG does not start with IHDR");
    if (crc32(b.subarray(i2 + 4, i2 + 8 + len)) !== u32be(b, i2 + 8 + len)) return fail(`PNG ${type} CRC wrong`);
    if (!PNG_OK.has(type)) return fail(`PNG chunk ${type} not on the allow-list`);
    const d = b.subarray(i2 + 8, i2 + 8 + len);
    if (type === "IHDR") {
      if (!first || len !== 13) return fail("PNG IHDR wrong");
      w = u32be(d, 0);
      h = u32be(d, 4);
      depth = d[8];
      ct = d[9];
      if (!w || !h || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) return fail("PNG size is zero or over the cap (16384 per side, 50 megapixels)");
      if (!PNG_DEPTHS[ct]?.includes(depth)) return fail("PNG colour type / bit depth not valid");
      if (d[10] !== 0 || d[11] !== 0) return fail("PNG compression/filter method not 0");
      if (d[12] !== 0) return fail("PNG interlace not allowed (Adam7 differs between viewers)");
    } else if (first) return fail("PNG does not start with IHDR");
    first = false;
    if (type === "PLTE") {
      if (idatState || sawPlte) return fail("PNG PLTE out of order");
      sawPlte = true;
      if (len % 3 || !len || len > 768) return fail("PNG PLTE length");
    }
    if (type === "tRNS" && idatState) return fail("PNG tRNS after IDAT");
    if (type === "IDAT") {
      if (idatState === 2) return fail("PNG IDAT chunks not consecutive");
      idatState = 1;
      idat.push(d);
      nIdat++;
    } else if (idatState === 1 && type !== "IEND") idatState = 2;
    if (type === "IEND") {
      if (len !== 0) return fail("PNG IEND not empty");
      if (i2 + 12 !== b.length) return fail("bytes after PNG IEND");
      if (!nIdat) return fail("PNG has no image data");
      if (ct === 3 && !sawPlte) return fail("PNG palette image without PLTE");
      const expected = h * (1 + Math.ceil(w * PNG_CH[ct] * depth / 8));
      let raw;
      try {
        const outb = new Uint8Array(expected + 1);
        const got = unzlibSync(cat(...idat), { out: outb });
        raw = got;
      } catch {
        return fail("PNG image data does not inflate to the declared size");
      }
      return raw.length === expected ? good : fail("PNG image data is not exactly width x height (bytes hidden in the stream)");
    }
    i2 += 12 + len;
  }
  return fail("PNG has no IEND");
}
__name(png, "png");
function jpeg(b) {
  if (b[0] !== 255 || b[1] !== 216) return fail("not a JPEG");
  let i2 = 2, scans = 0, sof = false;
  while (i2 < b.length) {
    if (b[i2] !== 255) return fail("JPEG marker expected (bytes between segments)");
    const m = b[i2 + 1];
    i2 += 2;
    if (m === 255 || m === 0) return fail("JPEG fill bytes");
    if (m === 217) return scans ? i2 === b.length ? good : fail("bytes after JPEG EOI") : fail("JPEG ends before image data");
    if (i2 + 2 > b.length) return fail("truncated JPEG");
    const len = u16be(b, i2);
    if (len < 2 || i2 + len > b.length) return fail("JPEG segment overruns the file");
    if (m === 224) {
      if (i2 === 4 && latin1(b, i2 + 2, i2 + 7) === "JFIF\0" && len === 16 && b[i2 + 14] === 0 && b[i2 + 15] === 0) {
        i2 += len;
        continue;
      }
      return fail("JPEG APP0 is not a plain JFIF without thumbnail");
    } else if (m === 219 || m === 196 || m === 221) {
    } else if (m === 192 || m === 194) {
      if (sof) return fail("JPEG has two frames");
      sof = true;
      const hh = u16be(b, i2 + 3), ww = u16be(b, i2 + 5), nc = b[i2 + 7];
      if (!hh || !ww || ww * hh > MAX_PIXELS || b[i2 + 2] !== 8 || nc < 1 || nc > 4) return fail("JPEG frame header not allowed (size cap 50 megapixels, 8-bit, 1 to 4 components)");
    } else if (m === 218) {
      if (!sof) return fail("JPEG scan before frame");
      if (++scans > 16) return fail("JPEG has more than 16 scans");
      i2 += len;
      for (; ; ) {
        if (i2 >= b.length) return fail("JPEG data not terminated");
        if (b[i2] === 255) {
          const n = b[i2 + 1];
          if (n === 0 || n >= 208 && n <= 215) {
            i2 += 2;
            continue;
          }
          break;
        }
        i2++;
      }
      continue;
    } else return fail(`JPEG marker 0xff${m.toString(16)} not on the allow-list (Exif, XMP, ICC, comment, thumbnail, other)`);
    i2 += len;
  }
  return fail("JPEG has no EOI");
}
__name(jpeg, "jpeg");
var WEBP_OK = /* @__PURE__ */ new Set(["VP8 ", "VP8L", "VP8X", "ALPH"]);
function webp(b) {
  if (b.length < 20 || latin1(b, 0, 4) !== "RIFF" || latin1(b, 8, 12) !== "WEBP") return fail("not a WebP");
  if (u32le(b, 4) + 8 !== b.length) return fail("WebP RIFF size does not equal the file size (bytes after the end or truncated)");
  let i2 = 12, n = 0, vp8x = null, alph = false, dim = null;
  while (i2 < b.length) {
    if (i2 + 8 > b.length) return fail("truncated WebP chunk");
    const t = latin1(b, i2, i2 + 4), len = u32le(b, i2 + 4), end = i2 + 8 + len + (len & 1);
    if (end > b.length) return fail("WebP chunk overruns the file");
    if (!WEBP_OK.has(t)) return fail(`WebP chunk "${t}" not on the allow-list`);
    if (len & 1 && b[end - 1] !== 0) return fail("WebP pad byte not zero");
    const d = b.subarray(i2 + 8, i2 + 8 + len);
    if (t === "VP8X") {
      if (n !== 0 || len !== 10) return fail("WebP VP8X misplaced");
      vp8x = { flags: d[0], w: 1 + (d[4] | d[5] << 8 | d[6] << 16), h: 1 + (d[7] | d[8] << 8 | d[9] << 16) };
      if (d[0] & ~16 || d[1] || d[2] || d[3]) return fail("WebP VP8X flags announce more than alpha");
    }
    if (t === "ALPH") alph = true;
    if (t === "VP8L") {
      if (len < 5 || d[0] !== 47) return fail("WebP VP8L signature");
      const v = u32le(d, 1);
      dim = { w: 1 + (v & 16383), h: 1 + (v >> 14 & 16383) };
    }
    if (t === "VP8 ") {
      if (len < 10 || d[3] !== 157 || d[4] !== 1 || d[5] !== 42) return fail("WebP VP8 start code");
      dim = { w: u16le(d, 6) & 16383, h: u16le(d, 8) & 16383 };
    }
    i2 = end;
    n++;
  }
  if (!dim) return fail("WebP has no image chunk");
  if (dim.w * dim.h > MAX_PIXELS || dim.w > MAX_SIDE || dim.h > MAX_SIDE) return fail("WebP over the pixel cap");
  if (vp8x && (vp8x.w !== dim.w || vp8x.h !== dim.h)) return fail("WebP canvas size differs from the bitstream size");
  if (vp8x ? Boolean(vp8x.flags & 16) !== alph : alph) return fail("WebP alpha flag disagrees with the chunks present");
  return good;
}
__name(webp, "webp");
var MAX_COLS = 1024;
var MAX_ROWS = 1e6;
function table(sep) {
  return (b) => {
    let t;
    try {
      t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b);
    } catch {
      return fail("not valid UTF-8");
    }
    if (t.charCodeAt(0) === 65279) return fail("byte order mark");
    if (t !== t.normalize("NFC")) return fail("text is not NFC");
    if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u.test(t)) return fail("control or banned character (B2); CR is refused");
    if (sep === "," && t.includes("	")) return fail("TAB is only the TSV separator");
    const rows = t.endsWith("\n") ? t.slice(0, -1).split("\n") : t.split("\n");
    if (rows.length > MAX_ROWS) return fail("too many rows");
    let cols = -1;
    for (let r = 0; r < rows.length; r++) {
      const cells = [];
      if (sep === "	") {
        if (rows[r].includes('"')) return fail("quote in TSV");
        cells.push(...rows[r].split("	"));
      } else {
        const line = rows[r];
        let i2 = 0;
        for (; ; ) {
          if (line[i2] === '"') {
            let v = "";
            i2++;
            for (; ; ) {
              if (i2 >= line.length) return fail(`row ${r + 1}: unterminated quote (multi-line cells are not allowed)`);
              if (line[i2] === '"') {
                if (line[i2 + 1] === '"') {
                  v += '"';
                  i2 += 2;
                  continue;
                }
                i2++;
                break;
              }
              v += line[i2++];
            }
            cells.push(v);
          } else {
            let j = line.indexOf(",", i2);
            if (j < 0) j = line.length;
            const v = line.slice(i2, j);
            if (v.includes('"')) return fail(`row ${r + 1}: stray quote`);
            cells.push(v);
            i2 = j;
          }
          if (i2 >= line.length) break;
          if (line[i2] !== ",") return fail(`row ${r + 1}: bad cell end`);
          i2++;
          if (i2 === line.length) {
            cells.push("");
            break;
          }
        }
      }
      if (cols < 0) cols = cells.length;
      else if (cells.length !== cols) return fail(`row ${r + 1}: ${cells.length} columns, expected ${cols}`);
      if (cols > MAX_COLS) return fail("too many columns");
      for (const c of cells) if (/^\s*[=+\-@]/.test(c) && !/^\s*-?[0-9]+(\.[0-9]+)?\s*$/.test(c)) return fail(`row ${r + 1}: cell starts with a formula character (= + - @)`);
    }
    return rows.length ? good : fail("empty table");
  };
}
__name(table, "table");
var jsonWalker = /* @__PURE__ */ __name((b) => {
  try {
    strictParse(b, { maxBytes: 20971520 });
    return good;
  } catch (e) {
    return fail("JSON: " + e.message);
  }
}, "jsonWalker");
var TYPES = { "text/csv": table(","), "text/tab-separated-values": table("	"), "application/json": jsonWalker, "image/png": png, "image/jpeg": jpeg, "image/webp": webp };
var OWN = { "text/csv": "csv", "text/tab-separated-values": "tsv", "application/json": "json", "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" };
function checkMedia(mediaType, bytes) {
  const walker = TYPES[mediaType];
  if (!walker) return fail(`no structural check for ${mediaType}: FAIL, not a note`);
  const f = foreign(bytes, OWN[mediaType]);
  if (f) return fail(`second format found: ${f}`);
  try {
    return walker(bytes);
  } catch (e) {
    return fail("parser error: " + e.message);
  }
}
__name(checkMedia, "checkMedia");
var supportedTypes = /* @__PURE__ */ __name(() => Object.keys(TYPES), "supportedTypes");
var CLASS_OF = {
  "image/png": "T",
  "image/jpeg": "T",
  "image/webp": "T",
  "text/csv": "T",
  "text/tab-separated-values": "T",
  "application/json": "T",
  "audio/flac": "A",
  "audio/ogg": "A",
  "audio/wav": "A",
  "audio/mpeg": "A",
  "video/mp4": "V",
  "video/webm": "V",
  "application/pdf": "D",
  "model/gltf-binary": "M"
};
var classesImplemented = /* @__PURE__ */ __name(() => [...new Set(supportedTypes().map((t) => CLASS_OF[t]))].sort(), "classesImplemented");
var VERSION = "0.2.1-dev";

// ../run-vectors.mjs
function runVectors(lib, v) {
  let n = 0, bad2 = [];
  const eq = /* @__PURE__ */ __name((name, got, want) => {
    n++;
    if (got !== want) bad2.push(`${name}: got ${got}, want ${want}`);
  }, "eq");
  for (const s of v.sets) {
    for (const c of s.proofs ?? []) eq(`proof [${s.label}] ${c.name}`, lib.checkProof2(c.proof, { releaseRoot: s.release_root, collection: s.collection, release: s.release }).result, c.expect);
    for (const c of s.bundles ?? []) {
      const cite = c.cite ? { prefix: c.cite.expect_prefix, range: c.cite.expect_range, piece: c.cite.expect_piece, edition_id: c.cite.expect_edition, digest: c.cite.expect_digest } : null;
      eq(`bundle [${s.label}] ${c.name}`, lib.checkBundle(c.bundle, c.pin, c.key_history ?? null, cite).result, c.expect);
    }
  }
  return { cases: n, failures: bad2 };
}
__name(runVectors, "runVectors");

// worker.mjs
var worker_default = { async fetch(req) {
  const v = await req.json();
  const t0 = Date.now();
  const r = runVectors(ibf_check_exports, v);
  return Response.json({ ...r, ms: Date.now() - t0, runtime: typeof navigator !== "undefined" ? "Cloudflare-Workers" : "?" });
} };

// ../../../../../../AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../../../AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-9ZWgGI/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../../../../AppData/Roaming/npm/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-9ZWgGI/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
/*! noble-post-quantum - MIT License (c) 2024 Paul Miller (paulmillr.com) */
//# sourceMappingURL=worker.js.map
