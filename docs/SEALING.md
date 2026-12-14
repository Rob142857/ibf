# Sealing and signing a release
**SLOT: the sealing and signing chapter and the reference sealer are added here by their author. This page says only what the spec already fixes.**

## What is fixed already (spec section 8, requirements X1 to X7)
- The seal covers **pieces only**: a leaf reduced to `{id, kind, printed_page, image.{media_type, sha3_384, bytes, source_sha256}}` and a line reduced to `{id, kind, zone, text}`. Layers, vectors, boxes, word ids and the release tag are not sealed.
- Piece hash: `SHA3-384("IBF_PIECE_v1" || JCS(piece))`, lowercase hex (96 characters). JCS is RFC 8785 over a narrow subset (objects, arrays, strings, integers within +/-2^53, booleans; no floats, no null; ASCII keys). Text must already be Unicode NFC with no control characters; the checker refuses, it never normalises.
- Files written by the sealer inside the package: `seal/manifest.json`, `seal/release.json`, `seal/editions/<tag>.json` (schemas in `spec/schemas/`). The release payload carries `release_root`, `manifest_hash`, `count`, `sig_alg` (ML-DSA-87), `text_basis` and a `rights_claim`.
- Edition id: `<collection>.r<N>`. An ISBN may be recorded only on an edition that has a sealed release.
- A seal proves the content is unchanged since sealing and who sealed it; it does not prove the text is right or who owns the copyright.

## What this repo's validator checks today
Rule K9 recomputes every public piece hash and the manifest hash and compares the release payload. It does **not** compute the Merkle root or verify signatures; the sealing tool does.

## Slot: exact commands
```
# TODO (sealing chapter): generate or load the publisher key; seal a package; verify a bundle offline.
```
Keys never go in this repo. The publisher signs on its own hardware; the package carries only public keys and digests.
