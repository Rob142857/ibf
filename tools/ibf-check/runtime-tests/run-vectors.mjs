// The SAME vector runner for all three runtimes. lib = the built package (dist/ibf-check.mjs); vectors = parsed ibf-proof2-bundle-vectors JSON.
export function runVectors(lib, v) {
  let n = 0, bad = [];
  const eq = (name, got, want) => { n++; if (got !== want) bad.push(`${name}: got ${got}, want ${want}`); };
  for (const s of v.sets) {
    for (const c of s.proofs ?? []) eq(`proof [${s.label}] ${c.name}`, lib.checkProof2(c.proof, { releaseRoot: s.release_root, collection: s.collection, release: s.release }).result, c.expect);
    for (const c of s.bundles ?? []) {
      const cite = c.cite ? { prefix: c.cite.expect_prefix, range: c.cite.expect_range, piece: c.cite.expect_piece, edition_id: c.cite.expect_edition, digest: c.cite.expect_digest } : null;
      eq(`bundle [${s.label}] ${c.name}`, lib.checkBundle(c.bundle, c.pin, c.key_history ?? null, cite).result, c.expect);
    }
  }
  return { cases: n, failures: bad };
}
