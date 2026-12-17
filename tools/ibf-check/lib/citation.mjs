// Citation strings (IBF v0.2.1 addendum A):  citation = "ibf:" edition_id [ "~" digest ] "/" locator [ "!" check ]
// parseCitation(text) -> { ok, why, citation: {...}, expect }   `expect` plugs straight into checkBundle's 4th argument.
import { sha3Hex } from "./crypto.mjs";
import { utf8 } from "./bytes.mjs";
const EDITION = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.r([1-9][0-9]*)$/;
const LEAF = /^[0-9]{4,6}$/, LOCAL = /^[rtfchp][0-9]{2,3}$/;
const bad = (why) => ({ ok: false, why });
export const citationCheck = (textWithoutCheck) => sha3Hex(utf8("IBF_CITE_v1" + textWithoutCheck)).slice(0, 10);

export function parseCitation(text) {
  if (typeof text !== "string" || text.length > 300) return bad("not a citation");
  const t = text.trim();
  if (!t.startsWith("ibf:")) return bad('a citation starts with "ibf:"');
  let rest = t, check = "";
  const bang = rest.indexOf("!");
  if (bang >= 0) { check = rest.slice(bang + 1); rest = rest.slice(0, bang); if (!/^[0-9a-f]{10}$/.test(check)) return bad("the check is 10 lowercase hex characters"); if (citationCheck(rest) !== check) return bad("the check does not match: the citation was mistyped or changed"); }
  const body = rest.slice(4); const slash = body.indexOf("/");
  if (slash < 0) return bad("a citation has a locator after the edition id");
  let head = body.slice(0, slash), loc = body.slice(slash + 1), digest = "";
  const tilde = head.indexOf("~");
  if (tilde >= 0) { digest = head.slice(tilde + 1); head = head.slice(0, tilde); if (!/^[0-9a-f]{32}$/.test(digest)) return bad("the digest is 32 lowercase hex characters"); }
  const m = EDITION.exec(head); if (!m) return bad('the edition id looks like "collection.r1"');
  const coll = m[1], id = (x) => `${coll}/${x}`;
  const c = { edition_id: head, collection: coll, digest, check, locator: loc };
  const expect = { edition_id: head }; if (digest) expect.digest = digest;
  let kind;
  if (loc.startsWith("@")) { if (!/^@[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(loc)) return bad("named range looks like @ch03"); return { ok: true, unsupported: "A named range (@...) needs the range piece to be proved first; this checker cannot do that yet.", citation: { ...c, kind: "named" }, expect }; }
  const parts = loc.split("/");
  if (parts.length === 1) {
    const [a, b] = parts[0].split(":");
    if (!LEAF.test(a) || (b !== undefined && !LEAF.test(b))) return bad("pages are 4 to 6 digits, like 0016 or 0016:0020");
    if (b === undefined) { kind = "page"; expect.prefix = id(a); } else { if (a >= b && a.length === b.length) return bad("a page range goes up"); kind = "pages"; expect.range = [id(a), id(b)]; }
  } else if (parts.length === 2) {
    const [a, lines] = parts; const [x, y] = lines.split(":");
    if (!LEAF.test(a) || !LOCAL.test(x) || (y !== undefined && !LOCAL.test(y))) return bad("a line looks like 0016/t03, lines like 0016/t03:t07");
    if (y === undefined) { kind = "line"; expect.piece = id(`${a}/${x}`); }
    else { if (x[0] !== y[0] && !LOCAL.test(y)) return bad("both ends of a line range must use one zone letter"); if (x[0] !== y[0]) return bad("both ends of a line range must use one zone letter"); kind = "lines"; expect.range = [id(`${a}/${x}`), id(`${a}/${y}`)]; }
  } else return bad("too many parts in the locator");
  return { ok: true, citation: { ...c, kind }, expect };
}
