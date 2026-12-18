// K15: ranges (spec rev 2, section 5): RG1, RG2 and the parent chain (LM5). Runtime-neutral.
//   checkRanges(ranges, publicIds) -> { ok, errors }
//     ranges: the sealed `range` pieces of the release (each already through checkForm)
//     publicIds: a Set of the public page ids and line ids of the release
// Assumed readings (told to the spec owner): "8 deep" = at most 8 ranges in one parent chain, counting the range itself; "names the other as
// parent" = a direct `parent` link (not a grandparent); a leaf `last` takes in every line under it.
const LEAF = /^[^/]+\/[0-9]{4,6}$/;
const local = (id) => id.slice(id.indexOf("/~range/") + 8);
const MAX_CHAIN = 8;
export function checkRanges(ranges, publicIds) {
  const errors = [], byLocal = new Map();
  for (const r of ranges) {
    const l = local(r.id);
    if (byLocal.has(l)) errors.push(`${r.id}: two ranges share this id`); else byLocal.set(l, r);
  }
  const span = new Map();   // id -> [from, to] in byte order; a leaf `last` reaches every line under it
  for (const r of ranges) {
    let bad = false;
    for (const k of ["first", "last"]) if (!publicIds.has(r[k])) { errors.push(`${r.id}: ${k} "${String(r[k]).slice(0, 60)}" is not a public piece of this release (RG1)`); bad = true; }
    if (!bad && r.first > r.last) { errors.push(`${r.id}: first is after last in byte order (RG1)`); bad = true; }
    if (!bad) span.set(r.id, [r.first, LEAF.test(r.last) ? r.last + "/\uffff" : r.last]);
  }
  // RG2: same type, overlapping, and neither names the other as parent
  const arr = ranges.filter((r) => span.has(r.id));
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], b = arr[j];
    if (a.type !== b.type) continue;
    const [af, at] = span.get(a.id), [bf, bt] = span.get(b.id);
    if (af <= bt && bf <= at && a.parent !== local(b.id) && b.parent !== local(a.id)) errors.push(`${a.id} and ${b.id}: same type "${a.type}", overlapping, and neither is the other's parent (RG2)`);
  }
  // parent chain: parent exists, no loop, at most MAX_CHAIN ranges deep
  for (const r of ranges) {
    const seen = new Set([local(r.id)]);
    let cur = r, depth = 1;
    while (cur.parent) {
      const p = byLocal.get(cur.parent);
      if (!p) { errors.push(`${r.id}: parent "${String(cur.parent).slice(0, 60)}" is not a range of this release`); break; }
      const pl = local(p.id);
      if (seen.has(pl)) { errors.push(`${r.id}: the parent chain loops (LM5)`); break; }
      seen.add(pl); depth++; cur = p;
      if (depth > MAX_CHAIN) { errors.push(`${r.id}: the parent chain is deeper than ${MAX_CHAIN} (LM5)`); break; }
    }
  }
  return { ok: errors.length === 0, errors };
}
