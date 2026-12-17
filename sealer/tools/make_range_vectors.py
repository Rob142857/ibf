#!/usr/bin/env python3
"""Second implementation of the ibf-proof/2 range-proof arithmetic (Python standard library only).

It does NOT reuse the Rust recursion: it first builds the explicit RFC 6962 tree (nodes with a start
and a size), then collects the maximal nodes that do not touch the run, left to right. The checker
rebuilds the same tree and fills its leaves and outside nodes from the supplied hashes.

  python -I tools/make_range_vectors.py > vectors/ibf-range-vectors-v1.json
  python -I tools/make_range_vectors.py --check vectors/ibf-range-vectors-v1.json
"""
import hashlib
import json
import sys

sys.stdout.reconfigure(encoding="utf-8", newline="\n")


def S(s):
    return hashlib.sha3_384(s.encode()).hexdigest()


def leaf_value(i):
    return hashlib.sha3_384(("ibf-test-leaf-%d" % i).encode()).hexdigest()


def pow2_below(n):
    k = 1
    while k * 2 < n:
        k *= 2
    return k


class Node:
    def __init__(self, start, size):
        self.start, self.size = start, size
        self.left = self.right = None
        if size > 1:
            k = pow2_below(size)
            self.left, self.right = Node(start, k), Node(start + k, size - k)

    def hash(self, leafh):
        if self.size == 1:
            return leafh[self.start]
        return S("IBF_NODE_v2" + self.left.hash(leafh) + self.right.hash(leafh))


def maximal_outside(node, lo, hi, out):
    if node.start + node.size - 1 < lo or node.start > hi:
        out.append(node)
        return
    if node.size == 1:
        return
    maximal_outside(node.left, lo, hi, out)
    maximal_outside(node.right, lo, hi, out)


def support(leaves, lo, hi):
    leafh = [S("IBF_LEAF_v2" + x) for x in leaves]
    out = []
    maximal_outside(Node(0, len(leaves)), lo, hi, out)
    return [n.hash(leafh) for n in out]


def root_from(known, lo, n, sup):
    """Fill the tree: known leaves at lo.., outside nodes from `sup` in order; return bound root or None."""
    sup = list(sup)
    hi = lo + len(known) - 1
    outs = []
    maximal_outside(Node(0, n), lo, hi, outs)
    if len(outs) != len(sup):
        return None
    given = {(o.start, o.size): h for o, h in zip(outs, sup)}

    def h(node):
        if (node.start, node.size) in given:
            return given[(node.start, node.size)]
        if node.size == 1:
            return S("IBF_LEAF_v2" + known[node.start - lo])
        return S("IBF_NODE_v2" + h(node.left) + h(node.right))

    r = h(Node(0, n))
    return S("IBF_ROOT_v2" + str(n) + ":" + r)


def release_root(leaves):
    hs = [S("IBF_LEAF_v2" + x) for x in leaves]
    return S("IBF_ROOT_v2" + str(len(leaves)) + ":" + Node(0, len(leaves)).hash(hs))


SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 16, 17, 21]


def build():
    cases = []
    for n in SIZES:
        leaves = [leaf_value(i) for i in range(n)]
        runs = []
        if n <= 9:
            spans = [(a, b) for a in range(n) for b in range(a, n)]
        else:
            spans = [(0, 0), (0, n - 1), (n - 1, n - 1), (1, n - 2), (n // 2, n // 2), (2, n // 2 + 1), (n // 3, n - 2)]
        for lo, hi in spans:
            runs.append({"lo": lo, "hi": hi, "support": support(leaves, lo, hi)})
        cases.append({"n": n, "release_root": release_root(leaves), "runs": runs})
    return {
        "format": "ibf-range-vectors/1",
        "leaf_i": 'SHA3-384(utf8("ibf-test-leaf-" + decimal i))',
        "note": "support = the hashes of the maximal subtrees outside the run [lo,hi], left to right; known leaves are leaf_i for lo..=hi",
        "cases": cases,
    }


def check(path):
    v = json.load(open(path, encoding="utf-8"))
    assert v == build(), "file differs from what this script makes"
    bad = 0
    for c in v["cases"]:
        n = c["n"]
        leaves = [leaf_value(i) for i in range(n)]
        for r in c["runs"]:
            lo, hi = r["lo"], r["hi"]
            assert root_from(leaves[lo:hi + 1], lo, n, r["support"]) == c["release_root"], (n, lo, hi)
            if r["support"]:
                assert root_from(leaves[lo:hi + 1], lo, n, r["support"][1:]) is None
                other = list(r["support"])
                other[0] = S("x")
                assert root_from(leaves[lo:hi + 1], lo, n, other) != c["release_root"]
            bad += 0
    print("OK: %d sizes, %d runs" % (len(v["cases"]), sum(len(c["runs"]) for c in v["cases"])), file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--check":
        check(sys.argv[2])
    else:
        print(json.dumps(build(), indent=1))
