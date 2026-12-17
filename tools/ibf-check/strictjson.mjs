// Strict JSON reader for IBF v0.3 (rules AT4d, RT-DOS): JSON.parse is NOT strict (last duplicate key wins, 5.0 and 1e2 lose their
// written form, big integers round, lone surrogates pass, no depth limit). This reads the raw bytes itself. No dependencies. Apache-2.0.
//   strictParse(bytesOrString, { maxDepth = 32, maxBytes = 1048576, maxIntDigits = 16 }) -> value, or throws StrictJsonError
// Refused: invalid UTF-8, BOM, bytes after the value, duplicate keys, numbers that are not plain integers (no fraction, no exponent,
// no "-0", no leading zeros), integers over maxIntDigits digits or beyond +/-2^53, lone surrogates (raw or \u escaped),
// NUL, keys __proto__ and constructor, keys equal after NFC, raw control characters in strings, nesting deeper than maxDepth, input larger than maxBytes.
export class StrictJsonError extends Error {}
const bad = (m, at) => { throw new StrictJsonError(at === undefined ? m : `${m} (at byte ${at})`); };

export function strictParse(input, opt = {}) {
  const maxDepth = opt.maxDepth ?? 32, maxBytes = opt.maxBytes ?? 1048576, maxInt = opt.maxIntDigits ?? 16, allowFloat = opt.allowFloat ?? false;
  let text;
  if (typeof input === "string") text = input;
  else {
    if (input.length > maxBytes) bad("input larger than limit");
    if (input[0] === 0xef && input[1] === 0xbb && input[2] === 0xbf) bad("byte order mark");
    try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input); } catch { bad("not valid UTF-8"); }
  }
  if (typeof input === "string" && new TextEncoder().encode(input).length > maxBytes) bad("input larger than limit");
  let i = 0;
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const loneSurr = (s) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s);
  function str() {
    i++; let out = "";
    for (;;) {
      if (i >= text.length) bad("unterminated string", i);
      const c = text[i];
      if (c === '"') { i++; break; }
      if (c < " ") bad("raw control character in string", i);
      if (c === "\\") {
        const e = text[i + 1];
        if (e === "u") { const h = text.slice(i + 2, i + 6); if (!/^[0-9a-fA-F]{4}$/.test(h)) bad("bad \\u escape", i); out += String.fromCharCode(parseInt(h, 16)); i += 6; continue; }
        const m = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" }[e];
        if (m === undefined) bad("bad escape", i); out += m; i += 2; continue;
      }
      out += c; i++;
    }
    if (loneSurr(out)) bad("lone surrogate in string");
    if (out.includes("\u0000")) bad("NUL in string");
    return out;
  }
  function num() {
    const m = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i, i + 64));
    if (!m) bad("bad number", i);
    const t = m[0];
    if ((m[2] || m[3]) && !allowFloat) bad(`number "${t}" is not a plain integer`, i);
    if (t === "-0") bad("negative zero", i);
    if (t.replace("-", "").length > maxInt && !m[2] && !m[3]) bad("integer has too many digits", i);
    const v = Number(t);
    if (!m[2] && !m[3] && !Number.isSafeInteger(v)) bad("integer outside +/-2^53", i);
    i += t.length; return v;
  }
  function val(d) {
    if (d > maxDepth) bad("nesting too deep", i);
    ws(); const c = text[i];
    if (c === "{") {
      i++; const o = Object.create(null); ws();
      if (text[i] === "}") { i++; return o; }
      for (;;) {
        ws(); if (text[i] !== '"') bad("expected a key", i);
        const k = str(); if (k === "__proto__" || k === "constructor") bad(`key "${k}" is not allowed`, i); const kn = k.normalize("NFC"); if (kn in o || k in o) bad(`duplicate key "${k}"`, i);
        ws(); if (text[i] !== ":") bad("expected :", i); i++;
        o[kn] = val(d + 1); ws();
        if (text[i] === ",") { i++; continue; } if (text[i] === "}") { i++; return o; } bad("expected , or }", i);
      }
    }
    if (c === "[") {
      i++; const a = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) { a.push(val(d + 1)); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "]") { i++; return a; } bad("expected , or ]", i); }
    }
    if (c === '"') return str();
    if (text.startsWith("true", i)) { i += 4; return true; }
    if (text.startsWith("false", i)) { i += 5; return false; }
    if (text.startsWith("null", i)) { i += 4; return null; }
    return num();
  }
  const v = val(1); ws();
  if (i !== text.length) bad("bytes after the value", i);
  return v;
}
