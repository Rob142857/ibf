// K15: ranges (RG1, RG2, parent chain).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRanges } from "../ranges2.mjs";

const C = "bk-one";
const ids = new Set(["0001", "0002", "0003", "0004", "0005"].flatMap((n) => [`${C}/${n}`, `${C}/${n}/t01`, `${C}/${n}/t02`]));
const R = (l, first, last, type = "chapter", parent = "") => ({ id: `${C}/~range/${l}`, kind: "range", label: l, type, first: `${C}/${first}`, last: `${C}/${last}`, parent, lang: "", dir: "" });
const errs = (rs) => checkRanges(rs, ids).errors.join(" | ");

test("K15: good ranges pass (disjoint, touching a leaf boundary, nested with a parent)", () => {
  assert.equal(checkRanges([R("a", "0001", "0002"), R("b", "0003", "0004")], ids).ok, true);
  assert.equal(checkRanges([R("book", "0001", "0005", "volume"), R("c", "0001", "0003", "chapter", "book")], ids).ok, true, "different types may overlap");
  assert.equal(checkRanges([R("ch", "0001", "0005"), R("sec", "0002", "0003", "chapter", "ch")], ids).ok, true, "same type overlap is fine when one is the parent");
  assert.equal(checkRanges([], ids).ok, true);
});

test("K15 RG1: first and last must be public pieces, first <= last", () => {
  assert.match(errs([R("a", "0001", "0099")]), /last .* not a public piece/);
  assert.match(errs([R("a", "0099", "0002")]), /first .* not a public piece/);
  assert.match(errs([R("a", "0003", "0002")]), /first is after last/);
  assert.equal(checkRanges([R("a", "0002", "0002")], ids).ok, true, "first equal to last is one piece");
  const lines = { ...R("l", "0001", "0001"), first: `${C}/0002/t01`, last: `${C}/0002/t02` };
  assert.equal(checkRanges([lines], ids).ok, true, "a line run");
});

test("K15 RG2: same-type overlap without a parent link fails; a leaf last takes in its lines", () => {
  assert.match(errs([R("a", "0001", "0003"), R("b", "0003", "0004")]), /overlapping, and neither is the other's parent/);
  assert.match(errs([R("a", "0001", "0002"), R("b", "0002", "0004")]), /overlapping/);
  const lineRange = { ...R("x", "0001", "0001"), first: `${C}/0003/t01`, last: `${C}/0003/t02` };
  assert.match(errs([R("a", "0001", "0003"), lineRange]), /overlapping/, "lines under the leaf `last` are inside range a");
  assert.equal(checkRanges([R("a", "0001", "0002"), { ...R("x", "0001", "0001"), first: `${C}/0003/t01`, last: `${C}/0003/t02` }], ids).ok, true);
});

test("K15: parent chain exists, has no loop, and is at most 8 deep", () => {
  assert.match(errs([R("a", "0001", "0002", "chapter", "nope")]), /parent "nope" is not a range/);
  assert.match(errs([R("a", "0001", "0002", "volume", "b"), R("b", "0001", "0002", "plate", "a")]), /loops/);
  const many = new Set(Array.from({ length: 12 }, (_, i) => `${C}/${String(i + 1).padStart(4, "0")}`));
  const chain = (n) => Array.from({ length: n }, (_, i) => R("r" + i, String(i + 1).padStart(4, "0"), String(i + 1).padStart(4, "0"), "chapter", i + 1 < n ? "r" + (i + 1) : ""));
  assert.equal(checkRanges(chain(8), many).ok, true, "8 deep is allowed");
  assert.match(checkRanges(chain(9), many).errors.join(), /deeper than 8/);
  assert.match(errs([R("a", "0001", "0002"), R("a", "0003", "0004")]), /share this id/);
});
