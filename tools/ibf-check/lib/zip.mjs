// Safe zip reading for the verify page and the service: caps are checked BEFORE anything is inflated.
// Defaults (programme map, contradiction #25): 5 MB zip in, 20 MB inflated in total, 64 files. Refuses "..", absolute paths, backslashes,
// duplicate names (also after case folding), encrypted entries, entries whose declared size lies, directory entries are skipped.
import { unzipSync } from "fflate";
export class ZipError extends Error {}
export function readZip(u8, { maxZip = 5 * 1048576, maxTotal = 20 * 1048576, maxFiles = 64, maxFile = 20 * 1048576 } = {}) {
  if (u8.length > maxZip) throw new ZipError("zip is larger than the limit");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  // central directory: find the end record (last 64 KiB), read declared sizes and names before inflating anything
  let e = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new ZipError("not a zip (no end record)");
  const n = dv.getUint16(e + 10, true), cdOff = dv.getUint32(e + 16, true);
  if (dv.getUint16(e + 8, true) !== n) throw new ZipError("entry counts in the end record disagree");
  if (n > maxFiles) throw new ZipError(`more than ${maxFiles} entries`);
  let p = cdOff, total = 0; const names = new Set(), lower = new Set(), want = [];
  for (let k = 0; k < n; k++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new ZipError("bad central directory");
    const flags = dv.getUint16(p + 8, true), usize = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const name = new TextDecoder("utf-8", { fatal: true }).decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (flags & 1) throw new ZipError("encrypted entry");
    if (name.endsWith("/")) continue;
    if (name.startsWith("/") || name.includes("\\") || name.split("/").some((s) => s === ".." || s === "." || s === "")) throw new ZipError(`unsafe name: ${name}`);
    if (names.has(name) || lower.has(name.normalize("NFC").toLowerCase())) throw new ZipError(`duplicate name: ${name}`);
    names.add(name); lower.add(name.normalize("NFC").toLowerCase());
    if (usize === 0xffffffff || usize > maxFile) throw new ZipError(`entry too large: ${name}`);
    total += usize; if (total > maxTotal) throw new ZipError("inflated size is over the limit");
    want.push([name, usize]);
  }
  const out = new Map(); let got = 0;
  const all = unzipSync(u8, { filter: (f) => names.has(f.name) && f.originalSize <= maxFile });
  for (const [name, usize] of want) {
    const d = all[name]; if (!d) throw new ZipError(`entry missing: ${name}`);
    if (d.length !== usize) throw new ZipError(`entry size does not match its header: ${name}`);
    got += d.length; if (got > maxTotal) throw new ZipError("inflated size is over the limit");
    out.set(name, d);
  }
  return out;
}
