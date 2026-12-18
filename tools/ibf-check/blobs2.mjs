// K19: attachments (spec rev 2, section 8: AT1 to AT4, AT9; W-rules through media.mjs). Runtime-neutral: the caller supplies the bytes.
//   checkBlobs(index, ctx) -> { ok, errors, incomplete, blobs: [{ local, id, bytes, sha3_384, walked }], ruleset }
// ctx: { collection, readBlob(path) -> Uint8Array | null, media_ruleset, sealed?: Map id -> { bytes, sha3_384 } (the sealed blob pieces),
//        hosted?: true (a Worker or the browser: class A and V blobs are not walked, AT9), classes?: [..] (default: what media.mjs implements) }
// Readings made where the spec is silent (told to the spec owner): the file extension per media type is fixed below (the table "in the schema" is
// missing); a source table that is not NFC (role data + text_exact true) is walked on its NFC form, and its bytes are hashed as stored.
import { sha3Hex } from "./lib/crypto.mjs";
import { checkMedia, classesImplemented, CLASS_OF } from "./media.mjs";
import { checkCH1, idError } from "./forms2.mjs";

export const EXT = { "application/json": "json", "text/csv": "csv", "text/tab-separated-values": "tsv", "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg", "audio/wav": "wav", "audio/flac": "flac", "audio/ogg": "ogg", "video/webm": "webm", "video/mp4": "mp4" };
const ROLES = ["audio", "video", "table", "figure", "data", "other"];
const REFUSED = ["image/svg+xml", "text/html", "application/javascript", "application/octet-stream", "application/zip", "application/pdf", "audio/mpeg", "model/gltf-binary"];
const KEYS = ["file", "media_type", "role", "description", "licence", "source", "visibility", "anchors", "lang", "dir", "text_exact"].sort().join();
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const TEXT = ["application/json", "text/csv", "text/tab-separated-values"];

export function checkBlobs(index, ctx) {
  const errors = [], bad = (m) => errors.push(m), blobs = [];
  let incomplete = 0;
  const ruleset = { media_ruleset: ctx.media_ruleset ?? "", label: "structure checked" };
  if (!isObj(index) || Object.keys(index).sort().join() !== "blobs,collection") return { ok: false, errors: ["attachments.json must hold exactly collection and blobs"], incomplete, blobs, ruleset };
  if (index.collection !== ctx.collection) bad("attachments.json: collection does not match the package");
  if (!isObj(index.blobs)) return { ok: false, errors: [...errors, "attachments.json: blobs must be an object"], incomplete, blobs, ruleset };
  const entries = Object.entries(index.blobs);
  if (entries.length > 5000) bad("LM2: more than 5,000 blobs");
  const classes = ctx.classes || classesImplemented();
  let total = 0;
  for (const [local, b] of entries) {
    const at = `blob ${local.slice(0, 40)}`;
    const id = `${ctx.collection}/~blob/${local}`;
    if (idError(id, ctx.collection)) { bad(`${at}: ${idError(id, ctx.collection)}`); continue; }
    if (!isObj(b) || Object.keys(b).sort().join() !== KEYS) { bad(`${at}: must hold exactly file, media_type, role, description, licence, source, visibility, anchors, lang, dir, text_exact`); continue; }
    if (REFUSED.includes(b.media_type)) { bad(`${at}: ${b.media_type} is not allowed in v0.3 (AT2)`); continue; }
    const ext = EXT[b.media_type];
    if (!ext) { bad(`${at}: media type ${JSON.stringify(String(b.media_type).slice(0, 40))} is not in the allow-table (AT2)`); continue; }
    if (b.file !== `attachments/${local}.${ext}`) bad(`${at}: file must be attachments/${local}.${ext} (AT2)`);
    if (!ROLES.includes(b.role)) bad(`${at}: role must be one of ${ROLES.join(", ")} (AT1)`);
    if (typeof b.description !== "string" || !b.description) bad(`${at}: description must be non-empty (AT1)`);
    else { const r = checkCH1(b.description); if (r) bad(`${at}: description: ${r} (AT1)`); }
    if (typeof b.text_exact !== "boolean") bad(`${at}: text_exact must be true or false`);
    const cls = CLASS_OF[b.media_type];
    if (ctx.hosted && (cls === "A" || cls === "V")) { incomplete++; blobs.push({ local, id, walked: "not checked: verify this blob offline (AT9)" }); continue; }
    if (!classes.includes(cls)) { bad(`${at}: this checker does not implement class ${cls} (${b.media_type}); that is a FAIL, never a pass (AT3, W7)`); continue; }
    const bytes = ctx.readBlob(b.file);
    if (!bytes) { bad(`${at}: file ${b.file} is missing`); continue; }
    total += bytes.length;
    const hash = sha3Hex(bytes);
    const sealed = ctx.sealed?.get(id);
    if (ctx.sealed) {
      if (!sealed) bad(`${at}: no sealed blob piece for it`);
      else { if (sealed.bytes !== bytes.length) bad(`${at}: size ${bytes.length} differs from the sealed ${sealed.bytes}`); if (sealed.sha3_384 !== hash) bad(`${at}: SHA3-384 differs from the sealed blob piece`); }
    }
    let walkBytes = bytes, note = "";
    if (TEXT.includes(b.media_type) && b.text_exact === true && b.role === "data") {   // AT4: a non-NFC source table may be attached as role data + text_exact
      try { const t = new TextDecoder("utf-8", { fatal: true }).decode(bytes); if (t !== t.normalize("NFC")) { walkBytes = new TextEncoder().encode(t.normalize("NFC")); note = "walked on its NFC form; text_exact"; } } catch { /* the walker reports bad UTF-8 */ }
    }
    if (TEXT.includes(b.media_type) && b.text_exact === true && b.role !== "data") bad(`${at}: text_exact is allowed only with role data (AT4)`);
    const w = checkMedia(b.media_type, walkBytes);
    if (!w.ok) bad(`${at}: ${w.why} (W-rules, ruleset ${ruleset.media_ruleset || "unset"})`);
    blobs.push({ local, id, bytes: bytes.length, sha3_384: hash, walked: w.ok ? "structure checked" + (note ? " (" + note + ")" : "") : "failed" });
  }
  if (total > 1610612736) bad("LM2: all blobs together are over 1,610,612,736 bytes");
  return { ok: errors.length === 0, errors, incomplete, blobs, ruleset };
}
