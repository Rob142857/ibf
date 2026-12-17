# IBF v0.2.1 addendum (draft, 17 Dec 2026)

Additions to `IBF-v0.2.md`. **No version bump:** nothing here changes Merkle v2, the signed release payload, the piece hash, or any existing rule. Everything is a new document, a new proof file type, or an unsealed sidecar file. Words MUST, SHOULD, MAY as in RFC 2119. Status: draft; not yet compared with outside standards; nothing certified.

Sections: A citation, B tool shapes, C content ids and pinning, D `ibf-proof/2`, E `ibf-bundle/1`. (The profile `text-book/1` is a separate draft.)

---
## A. Citation string (rules CT)
A citation names one fixed sealed edition and one run of pieces in it.

```
citation = "ibf:" edition_id [ "~" digest ] "/" locator [ "!" check ]
edition_id = <collection> ".r" N                  (rule I, edition id)
digest   = 32 lowercase hex characters            first 32 hex of the release_digest (optional pin to one signed release; F-09)
locator  = leaf                                   a page: the leaf and every line under it
         | leaf ":" leaf                          pages: first leaf through the last leaf and all its lines
         | leaf "/" local                         one line
         | leaf "/" local ":" local               lines of one leaf and ONE zone letter, inclusive
         | "@" range-local                        a named range (chapter, section, hymn, plate; v0.3)
leaf     = 4 to 6 digits                          (the collection is NOT repeated; it is the edition_id's)
local    = zone letter (r t f c h p) + 2 or 3 digits
check    = 10 lowercase hex characters
```
**One grammar (programme map, contradiction 10; settled 17 Dec).** `/` follows the edition id (no `#`, so no URL parser strips the locator); `:` is the range operator (it cannot appear in any id or local, PV2 of the v0.3 draft; `..` is gone, it clashed with locals); `~` marks the optional digest (it cannot appear in an edition id or a leaf or line local); `@` only starts a named range. Examples: `ibf:ani-1913-v2.r1/0016/t03` (one line), `ibf:ani-1913-v2.r1/0016/t03:t07` (lines), `ibf:ani-1913-v2.r1/0016` (a page), `ibf:ani-1913-v2.r1/0016:0020` (five pages), `ibf:ani-1913-v2.r1~3f9a0c5e7b1d4a2c8e6f0b9d3a7c5e1f/0016/t03!a1b2c3d4e5` (pinned to one release and with a check), `ibf:ani-1913-v2.r1/@ch03` (a named range). The scheme is not registered; a web resolver MAY accept the same text after a fixed path, for example `https://publish.maatara.io/c/ani-1913-v2.r1/0016/t03`.
**Status of `text-book/1` (stated once; programme map contradiction 4):** the spec text is final (`_work/jacinta/text-book-1-profile.md`); the Python and Node validators and `make_package --text-only` are done; the sealer change is done locally per Vesta (not checked by me); the test vectors are missing (task T10).

CT1 A citation MUST name an edition id. A cite string without one is "unpinned" and a resolver MUST say so.
CT2 The ids a locator names are `<collection>/<leaf>[/<local>]`, selected in byte order (rule X3). A line range MUST have both ends in one leaf and one zone letter; a range across zones is cited as separate citations. A page range names the first leaf through the last leaf and all lines under the last leaf (the range end rule, red-team F-06). If a digest is present a checker MUST compare it with the signed `release_digest` (F-09); a mismatch FAILS.
CT3 `check` is the first 10 hex characters of `SHA3-384("IBF_CITE_v1" || <the citation without "!" and the check>)`. It catches typing mistakes. It does NOT bind the content; the content is bound by the proof (D), not by the check.
CT4 A reader MUST accept a citation with no check and no digest. A resolver MUST refuse a wrong check.
CT5 `cite.template` (v0.2) keeps working for human text; a surface SHOULD add the `ibf:` string beside it.
CT6 **Resolver (what a verification site such as publish.maatara.io does with a citation).** It (1) parses it, (2) finds the edition, its signed release and the publisher key history, (3) returns the named pieces, (4) returns a proof: `ibf-proof/1` for one piece, `ibf-proof/2` for a run, or the `ibf-bundle/1` that holds it, (5) reports the result as NOT PROVEN unless the person gave a key they trust (SEALING section 9; rule X8), (6) says if a later edition exists ("superseded by r2") without calling the old one invalid, (7) says plainly when a piece is `withdrawn`. It MUST NOT report "verified" on a hash match alone.
CT8 (red-team F-01, built in the sealer, commit 7d4e3b6) A checker MUST take the citation as input and FAIL a valid proof for another passage, edition or digest: reference options `--expect-prefix`, `--expect-range`, `--expect-piece`, `--expect-edition`, `--expect-digest`; the bundle carries the signed edition record (`edition`, `edition_sig`) so the edition id can be compared (full text: v0.3 draft section 12, RT-CT8).
CT7 Old editions MUST stay resolvable. Their release payload, signature and key history are kept for as long as anything cites them.

## B. MCP tool shapes (S5, written down)
Common rules: every tool is read-only (S2). Every string that came from a publisher is returned inside `untrusted: {...}` with a length cap (2,000 characters unless stated) and with the characters B2 bans removed (S11). Errors are fixed strings with a `code` and never echo input (S11). Every result carries `release_root` and `edition_id` when the book is sealed (S12, X6) and a `notice`.

| Tool | Input | Output |
|---|---|---|
| `list_collections` | `{}` | `{collections:[{collection, title, profile, edition_id|null, release_root|null, visibility, counts:{leaves, lines}}]}` |
| `search` | `{query (max 500 chars), collection?, layers?:[name], limit?:1..50}` | `{hits:[{score, anchors:[id], layer, unit, excerpt(untrusted), citation}]}`; gated units are never counted or ranked for a caller who may not see them |
| `read` | `{id, to?}` an id, or an inclusive range from `id` to `to` (same rules as CT2); at most 200 lines or one leaf per call | `{pieces:[{id, kind, zone?, text?, printed_page?, status}], citation, piece_hashes?:[h]}` (hashes only if sealed) |
| `define` | `{entity_id | name}` | `{entity:{id, label, types, names:[{form, kind}], how_sure}, untrusted:{sources, licence, notes}}`; external ids only if `how_sure` is `consensus` (E3) |
| `provenance` | `{id}` a piece, layer record or entity | see below |
| `verify` (new, 6th tool) | `{citation}` or `{id, to?}` | `{pieces, proof:{format:"ibf-proof/1"|"ibf-proof/2", ...}, release:{release_root, edition_id, signed:bool}, trust:"NOT PROVEN"|"PROVEN", later_editions:[edition_id]}` |

`provenance` result: `{id, in_seal: true|false, piece_hash?, edition_id?, layers:[{layer, record_id, kind, made_by, checked_by, how_sure, recipe?}], recipes:[{time, recipe, model?, input_hash, output_hash}], untrusted:{sources, licence}}`. `in_seal` is **true only for leaf and line pieces** (X1); for every layer record, entity or annotation it is `false` and the surface MUST say these are asserted by the publisher and not covered by the seal.
`verify` is added by this addendum; v0.2 said "five tools" and "no `cite` tool". A server that ships five tools still conforms to v0.2.

## C. Content ids (CID) and pinning
**C1 What a CID is here.** A CID is a content id: it names bytes, not a place. Wire form: CIDv1, multibase base32 lowercase (prefix `b`), codec `raw` (0x55), multihash `sha3-384` (code 0x15, length 0x30). Layout: `<0x01><0x55><0x15><0x30><48-byte digest>`.
**C2 What is hashed.**
- A **file** (image, later an attachment): the stored file bytes. The digest is the same `sha3_384` the leaf record already carries (B7), so the CID adds no new hashing: it wraps that digest.
- A **piece**: the UTF-8 bytes of its canonical JSON form (JCS, X2) **without** the `IBF_PIECE_v1` domain tag. The piece hash `h` (with the tag) is a different value and stays the seal's identifier; do not confuse the two.
**C3 Sidecar `ipfs/cids.json` (unsealed in v0.2.1):**
```
{"format":"ibf-cids/1","collection":"…","release":"…","hash":"sha3-384","codec":"raw",
 "entries":[{"id":"<piece id>","of":"jcs-piece"|"file","cid":"b…"}],
 }                       // NO folder_cid here: it is circular; the folder CID goes in a detached signed ipfs/pin-record.json (v0.3 RT-F08)
```
Only PUBLIC pieces and files are listed (K11). The sidecar is not in the seal until v0.3 (so it is "asserted by the publisher" like layers); anyone can recompute every entry from the package.
**C4 Two kinds of CID, and what is tested.** A raw CID over a whole file is a valid content id for matching, whatever the size. A file added to an IPFS node with default settings is cut into blocks and gets a different, tree-shaped CID (`ipfs add`). The first is what the sidecar lists; the second is what a pin service stores. **Which settings give a `sha3-384` tree CID in a real node is NOT tested yet.**
**C5 Test result on 17 Dec 2026 (no node, nothing published).** I wrote a 12-line encoder (Python standard library) and checked it against the known vector: empty bytes, sha2-256, raw, CIDv1 gives `bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku` (match). With the same encoder and the sha3-384 multihash code from the multicodec table, the public-domain sample page of `examples/sample-book`:
- image `media/0016.webp` (51 bytes; the kit's sample stub, not a real scan): `bafkrkmdpe5xk2vc4fjhmrroggjzyv6i5reaewuydwpe2hzoaist5huofnof3gpnn25j5gghpelpzhlqpi4cq`. Its digest equals the leaf record's `image.sha3_384` (6f276ead…c56b8bb33d…), as C2 says.
- line `ani-1913-v2/0016/t03` (JCS bytes `{"id":"ani-1913-v2/0016/t03","kind":"line","text":"[to the dead]. Hail, Tatun, 3 [who art] One, 4 7. thou","zone":"t"}`): `bafkrkmgocno6wqelivphbyz2i7ic6rsn7jlsou6um37qgh3lbxlyu7do5jk6sovohqi24iwziekm35zrmpjq`. Its piece hash `h` (with the domain tag) is `d08c1cbb…0b61` and matches `seal/manifest.json`; the CID digest is `ce135deb…63d3`: a different value, as C2 says.
**C5b Real node test (17 Dec 2026, Kubo 0.43.2 Windows, official zip, sha256 and sha512 checked; throwaway repo, offline, no bootstrap peers, no daemon, nothing pinned or published; repo and files deleted afterwards).** `ipfs add --offline --only-hash --cid-version=1 --raw-leaves --hash=sha3-384`:
- the sample image gives exactly `bafkrkmdpe5xk2vc4fjhmrroggjzyv6i5reaewuydwpe2hzoaist5huofnof3gpnn25j5gghpelpzhlqpi4cq` and the sample line (JCS bytes) exactly `bafkrkmgocno6wqelivphbyz2i7ic6rsn7jlsou6um37qgh3lbxlyu7do5jk6sovohqi24iwziekm35zrmpjq`: **both equal my encoder's CIDs, so sha3-384 wraps into a valid CIDv1 that a real node produces and accepts.**
- a 3 MiB test file with default settings gets a tree-shaped dag-pb CID (`bafybkme...`), NOT the raw CID of the whole file (`bafkrkmf...`). The node refuses a single chunk above 2,096,896 bytes (about 2 MiB) (`chunker parameters may not exceed the maximum chunk size`). So a raw CID of a file larger than about 2 MiB identifies the bytes (for matching) but a node cannot hold it as one block: this confirms C4 and F-08, and is why sidecar entries carry `tree_cid` and `import_params` (RT-F08).
- Not tested: serving, gateways, fetching from another node, pinning (all need a network and were out of scope).
**What this proves:** the CID bytes are well formed by construction and the encoder matches a published vector. **What it does not prove:** that an IPFS node or gateway accepts a sha3-384 CID, adds a file with that hash, or serves it. That needs a real node, run locally with no public network (no downloads yet: it needs Rob's own yes for the filename, source and size).
**C6 Pinning rules.**
1. Pin only what a public export holds (K11 clean) and only text or files we may publish for good. Never pin: private or plan images, gated pieces or commitments, non-public layers, vectors, word boxes with private anchors, key files, salts, `seal.new/`.
2. IPFS pins are public and cannot be taken back. Pinning is therefore a publication and needs a recorded decision by the rights holder named in `rights_claim.claimant` each time.
3. Pin the `seal/` folder and the public export as one folder; record its root CID in `folder_cid`. Pin on the publisher's own node plus one other place so one outage is not a loss.
4. A pin never replaces the seal. The CID says "same bytes"; the signature says "the publisher stands behind these bytes".

## D. `ibf-proof/2`: one proof for a run of consecutive pieces
Tree, leaves and root are unchanged (Merkle v2). A page is a run, because a leaf id is a prefix of its lines' ids and ids sort in byte order (X3). A range proof gives the run plus the subtree hashes that cover everything outside it.
```
{"format":"ibf-proof/2","collection","release",
 "selector":{"prefix":"<id>"}  |  {"range":["<first id>","<last id>"]},
 "leaf_count":n, "run_start":i,
 "before": null | {"piece":{…}},                         // the leaf just before the run; MUST be a named piece (null only at index 0)
 "pieces":[ {sealed-form piece}, … ],                      // the run, in byte order
 "after":  null | {"piece":{…}} | {"hidden":"<96 hex>"},   // the leaf just after the run
 "support":[ "<96 hex>", … ],                              // outside subtrees, left to right
 "release_root":"<96 hex>"}
```
**Making support.** Let the known run be leaf indexes `lo..=hi`, widened by one each side to take in the neighbours (`before` and `after`). Walk the RFC 6962 shape (split at the largest power of two below the length); every subtree wholly outside `lo..=hi` contributes its subtree hash in left-to-right order; a subtree wholly inside contributes nothing.
**Checking (all must hold; otherwise FAIL).**
R1 `before` is null if and only if `run_start` is 0; `after` is null if and only if the run ends at the last leaf.
R2 Every piece hashes to its leaf (X2). The leaf list is: `before` hash, run hashes, `after` hash, consecutive from `run_start - 1` (or `run_start` if `before` is null).
R3 The rebuild uses the same recursion, consuming `support` in order; every supplied hash is used and none is left over.
R4 `H("IBF_ROOT_v2" + n + ":" + rebuilt)` equals the release root, which MUST come from a release payload the verifier confirmed (SEALING section 9), never from the proof file.
R5 The ids `before`, run, `after` ascend strictly in byte order.
R6 **Completeness.** For `{"prefix": p}`: every run piece is `p` or `p/...`, and neither neighbour is. For `{"range":[a,b]}`: the run starts at `a` and ends at `b`.
R7 A hidden neighbour (a gated entry, or a public piece whose id is withheld) is allowed after the run: the run is still proven to be consecutive leaves of the release, but its END is not proven to be the end of the selector. A checker MUST say so ("end not proven"). A `before` neighbour MUST be named.
**What it proves:** these pieces are consecutive leaves of this sealed release, and (R6) that no public piece of that page or range is missing. It does not prove the text is right (X7).
**Vectors.** Test code and data live in the sealer (`sealer/tests/range.rs`; every run of every size 1 to 20). Anyone re-implementing MUST pass them.

## E. `ibf-bundle/1`: one file a stranger can check
```
{"format":"ibf-bundle/1","proof":{ibf-proof/1 or ibf-proof/2},
 "release":{the release payload}, "release_sig":"<9254 hex chars + newline>",
 "publisher_key":{the publisher-key.json}}
```
B1 The bundle holds no package, so a checker needs no network and no folder. The proof's `release_root` MUST equal the payload's, and a checker MUST check it (the reference sealer does, with a mutation test vector).
B2 A checker verifies the release signature under the key history, then the proof against the signed root (rules S3, D). The bundle proves nothing about WHO the publisher is: the answer is **NOT PROVEN** (exit 3) unless the checker is given `--pin <fingerprint>` or a `--key-history` from a source it trusts (SEALING section 9).
B3 A bundle is small: the proof plus the payload plus the key file plus the signature (about 15 to 20 KB for a one-piece run (the signature is 9.3 KB and the public key 5.2 KB in hex); a page run also carries its pieces, so usually under 120 KB) so it can travel as one small file or an email attachment (it is too big for one QR code, which holds about 3 KB).

## E2. Reader rule: the ISBN on the title screen (RD)
RD1 A reader of a sealed edition that has an ISBN MUST show that ISBN (with the edition id and form) on its title screen (red-team A3) (the first display page). The ISBN comes from the signed edition record (X5); the seal only records it and checks its digit, it does not make a reader show it. A reader MUST NOT show an ISBN for a live site or an unsealed draft (X5). Source for the title-screen practice: ISBN Users' Manual section 13, as cited by Vesta and Maia; **not checked by me against the manual**.
Plain sentence for docs and reports: "A reader of this edition should show your ISBN on its title screen; the seal records the ISBN in the signed edition record but cannot make a reader display it."

## F. Not in this addendum
Sealing layers, entities, provenance and `book.json` (v0.3 items 6, 7, 9 of the audit), the signed change list between editions (8), attachments or blobs (10), and any pin on a public network.
