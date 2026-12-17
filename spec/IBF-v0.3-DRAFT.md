# IBF v0.3 (DRAFT spec text, 17 Dec 2026)

Status: draft text only. Nothing here is built, certified, published or pinned. It is the audit's changes 6 to 10 (`_work/jacinta/ibf-gap-audit-2026-12-17.md`) written as rules. Author of the text: Jacinta. The sealer is Maia's, the checker is Seshat's; each section ends with who builds it. Where I could not decide, the text says **OPEN** and section 11 lists them all. Words MUST, SHOULD, MAY as in RFC 2119.

**What v0.3 is.** v0.2 seals the lines and page images only (X1). v0.3 seals everything that carries a claim, in the SAME Merkle v2 tree, so one root, one proof format (`ibf-proof/2`) and one signature cover a line, a correction, a name, a provenance record, a chapter boundary, an attachment, and the book's own facts. Merkle v2 itself is unchanged. The release payload and manifest move to new versions so an old checker cannot sign off what it cannot read.

**Compatibility.** A v0.2 seal (`ibf-manifest/1`, `ibf-release/1`) stays valid and checkable forever. A v0.3 seal uses `ibf-manifest/2` and `ibf-release/2`. A checker that does not know /2 MUST report "unknown seal version", never PASS. The first publish.maatara.io test link accepts v0.2 seals only; v0.3 arrives later as a stated version bump, and until then it answers "unknown seal version" for a /2 seal. A package is sealed as one or the other, not both.

---
## 1. Sealed pieces, version 2 (rules PV)
The manifest lists **pieces**. v0.3 has these kinds. Every kind is hashed the same way:
`h = SHA3-384("IBF_PIECE_v2" || JCS(piece))` (JCS as in SEALING section 2; strings, integers within +/-2^53, booleans, arrays and objects of those; no floats, no null; absent is `""`). A non-public piece is a salted commitment with tag `IBF_GATED_PIECE_v2`, as in v0.2.

| kind | id form | sealed fields (all always present) |
|---|---|---|
| `leaf` | `<coll>/<digits>` | id, kind, printed_page, and `image` object (page-image-book/1 only; absent for text-book/1) |
| `line` | `<coll>/<digits>/<zone><digits>` | id, kind, zone, text, dir, lang (`""` if unset) |
| `book` | `<coll>/~book/facts` | id, kind, title, authors (array of `"role: name"`), licence, profile, text_basis, language (array), cite_template, visibility, zones_used (array) |
| `layer-record` | `<coll>/~layer/<layer>/<local>` | id, kind, layer, rkind, anchors, value, how_sure, made_by, checked_by, sources, licence, visibility, release, status, recipe (`""` if none) |
| `entity` | `<coll>/~entity/<local>` | the full entity record's fields (E1), same rule |
| `provenance` | `<coll>/~prov/<local>` | section 3 |
| `range` | `<coll>/~range/<local>` | section 5 |
| `file` | `<coll>/~file/<local>` | id, kind, path, sha3_384, bytes (a derived file, section 2) |
| `blob` | `<coll>/~blob/<local>` | section 8 |

PV1 The `~` before the kind makes every non-page id sort AFTER every page id in byte order (`~` is 0x7E; ids of pages continue with a digit). So a page or a range of pages is still one contiguous run (ibf-proof/2 unchanged).
PV2 `<local>` follows the layer-record local id rule (letters, digits, `:` `.` `_` `-` `/`), at most 96 characters, unique per kind.
PV3 A layer record's `value` MUST be inside the JCS subset (no floats, no null) when the package is sealed as /2. A package whose layer `value` has a float cannot be sealed; the checker says which record.
PV4 Non-public pieces (visibility `plan` or `private`) are commitments with salt (32 random bytes) as in v0.2; the manifest lists no id for them; a public export drops them (Y10, K11).
PV5 Not sealed, by design: search chunks, vectors, word boxes and word ids, line `box`, `recipes.log` text itself (its hash is, section 2), anything under `seal/`.
PV6 **`status` is not in the line or leaf hash** (Maia's review): a review status that changes would change the hash and look like a text change. Review state is a layer record. A WITHDRAWAL is sealed as a layer record of kind `withdrawal` anchored on the piece (new layer kind), so it is proven and the change list can show it (ED8).
PV7 **A page piece's own hash `h` stays the same from one edition to the next when the piece is unchanged; only the root moves.** So "this line is unchanged since r1" stays visible by comparing `h` across editions.
PV8 Still asserted, not proven (X7): the text is right, rights, who the publisher really is. A seal says "these exact claims were signed together".

**Builds:** Maia (sealer, `ibf-manifest/2`). **Checks:** Seshat (K13).

## 2. Derived files
A file that is not a piece but that readers rely on (`search/chunks.jsonl`, `search/embeddings-manifest.json`, `recipes.log`, `ipfs/cids.json`, `images.json`, `attachments.json`) is sealed as a `file` piece: its path (relative, safe), its `sha3_384` over the stored bytes, and its size. A change to any of them changes the root. Vectors themselves (the embeddings file) are NOT sealed; the embeddings manifest, which names the chunk hash and the model, is.

## 3. Provenance file (rules PR)
`provenance/provenance.jsonl`, one record per line, schema `provenance.schema.json` (to be written). It answers: who, when, from what source, with what tool, what changed.
```
{"id": "<coll>/~prov/<local>",
 "anchors": ["<piece id or prefix>", ...],          at least one; a leaf id as an anchor covers the leaf and all its lines
 "source": {"ref": "<where the content came from>", "page": "<optional>", "scan_sha256": "<64 hex or ''>"},
 "steps": [ {"time": "<RFC 3339 UTC, Z>", "action": "scan|ocr|typed|proofread|correct|translate|import|check|seal",
             "actor": {"kind": "human|machine|ai", "name": "<name or tool>", "tool": "<tool>", "tool_version": "<version>"},
             "recipe": "<recipes.log recipe or ''>", "input_hash": "<96 hex or ''>", "output_hash": "<96 hex or ''>", "note": "<text or ''>"} ... ],
 "changes": [ {"anchor": "<piece id>", "before_h": "<piece hash h or ''>", "after_h": "<piece hash h>"} ... ],
 "how_sure": "consensus|plausible|speculative", "visibility": "public|plan|private", "status": "live|withdrawn"}
```
PR1 Steps are in time order. `action: ocr`, `translate`, `correct` by `actor.kind: ai` or `machine` MUST carry a `recipe` found in `recipes.log` (as Y3).
PR2 `before_h` and `after_h` are piece hashes (X2/PV). `before_h` of a record in edition N+1 SHOULD equal the `h` the same piece had in edition N; that is how a correction is traced across editions (section 4).
PR3 A provenance record for a base leaf is ONE record per leaf, not per line, unless a line has its own history.
PR4 A book SHOULD cover every leaf with at least one provenance record. The checker reports uncovered leaves as a NOTE, not a FAIL. (**OPEN**: whether coverage should be REQUIRED for a sealed edition; my pick is SHOULD in v0.3, MUST in a later version once tools write it.)
PR5 Provenance is sealed (kind `provenance`, section 1). Mapping to W3C PROV (informative, to be checked by a person before we claim it): record = Activity set; `source` = Entity; `actor` = Agent; `changes` = wasDerivedFrom.
PR6 The `provenance` MCP tool (addendum B) returns these records with `in_seal: true`.

**Builds:** I write the schema and `make_package` support; Maia seals; Seshat checks (K14).

## 4. Editions: change list and release history (rules ED)
**ED1 Release payload `ibf-release/2`** (new fields in bold; everything else as v0.2):
```
{"format":"ibf-release/2","publisher","collection","release",
 **"edition_id"**:"<coll>.r<N>", **"release_number"**:N, "count", **"public_count"**,
 "release_root","manifest_hash","prev_release_root", **"history_hash"**, **"changes_hash"**,
 **"key_id"**:"<signer fingerprint>", **"profile"**:"page-image-book/1|text-book/1",
 "sig_alg":"ML-DSA-87","text_basis","embeddings_manifest_hash",
 "rights_claim":{"claimant","basis","asserted_at"}}
```
Digest `release_digest = SHA3-384("IBF_RELEASE_v2" || JCS(payload))`. Signature: ML-DSA-87, deterministic, context `ibf-release-v2`, message the 48 raw digest bytes. Manifest `ibf-manifest/2`, `manifest_hash` tag `IBF_MANIFEST_v2`.
ED2 `edition_id` MUST equal `<collection>.r<release_number>`, and `release_number` MUST equal the N of the edition record(s) for this release (K10).
ED3 `prev_release_root` MUST be `""` when `release_number` is 1 and MUST be the previous release's root (96 hex) when it is above 1.
ED4 `key_id` MUST equal the fingerprint of the key that signed (SEALING section 9). `profile` MUST equal `book.json` `profile` (and the sealed `book` piece).
ED5 `public_count` is the number of public MERKLE leaves: public pieces of ALL kinds (pages, lines and the `~` pieces), sorted by id. Merkle leaf indexes `0 .. public_count-1` are public; the rest are gated entries or decoys (section 6). (A "leaf" in the tree is not a page leaf; do not confuse them.)
ED6 **Time anchor is NOT in the signed payload** (circular: the timestamp is of the release digest, and the digest would include the anchor). It is an unsigned sidecar `seal/anchor/<edition_id>.<scheme>`, where `<scheme>` is `ots`, `rfc3161` or `log`, holding a proof that the `release_digest` existed at a time. A checker verifies it only if it has the scheme's tool, otherwise reports "anchor present, not checked". Never required; v0.2 already treats anchors as outside the seal (SEALING section 12).
**ED7 Release history** `seal/history.json`:
```
{"format":"ibf-history/1","collection","entries":[{"release_number":1,"edition_id":"...r1","release_root":"...","release_digest":"... (not in the last entry)"}, ...]}
```
`history_hash = SHA3-384("IBF_HISTORY_v1" || JCS(history))`. Entries are numbered 1..N without gaps; the last entry is THIS release and carries **`release_root` only (no `release_digest`)**, because the digest includes `history_hash` (circular otherwise); entries 1..N-1 carry both. The entry for N-1 has `release_root` equal to `prev_release_root`. A reader that holds an older history MUST refuse a new one that is not an extension of it (a fork or rollback is visible).
**ED8 Change list** `seal/changes/<edition_id>.json`, required when `release_number` is above 1 (`changes_hash` is `""` for release 1):
```
{"format":"ibf-changes/1","edition_id":"...r2","from_edition_id":"...r1","from_release_root":"<prev root>",
 "added":["<id>",...], "removed":["<id>",...], "withdrawn":["<id>",...],
 "changed":[{"id":"<id>","old_h":"<96 hex>","new_h":"<96 hex>"}, ...]}
```
`changes_hash = SHA3-384("IBF_CHANGES_v1" || JCS(record))`. Lists are sorted by byte order and contain PUBLIC piece ids only (gated pieces are not listed; their changes are not visible). Reasons for each change are NOT here; they are in provenance (section 3) and correction layer records.
ED9 A checker given the previous manifest recomputes the change list and refuses a mismatch; without the previous manifest it checks shape, hash and that every `new_h` matches this release's manifest.
ED10 Old editions MUST stay checkable and citable (addendum CT7). A correction never edits an old edition; it makes a new one. `I7` (ids never change) stands.

**Builds:** Maia (payload, manifest, history and changes writer); Seshat (K17, K18, K16).

## 5. Chapters, sections, hymns, plates (rules RG)
A `range` piece gives a named run of pieces a sealed identity:
```
{"id":"<coll>/~range/<local>", "kind":"range", "label":"<text>", "type":"chapter|section|hymn|plate|volume|other",
 "first":"<piece id>", "last":"<piece id>", "parent":"<range local or ''>"}
```
RG1 `first` and `last` MUST be public pieces of the release with `first <= last` in byte order. The range is everything from `first` through `last` and all lines under `last` if `last` is a leaf.
RG2 Ranges of one `type` MUST NOT overlap unless one names the other as `parent`.
RG3 A reader may cite a range: `ibf:<edition_id>#@<local>` (addendum A, locator extended with `"@" local`). A range proof (`ibf-proof/2`, `selector: {"range":[first,last]}`) proves a chapter.
RG4 The label is the publisher's name for it. It is sealed, so a later change of label changes the root, but it is not proof that the label is right.
RG5 Existing `sections` layers (verse-books) stay as layers; a publisher MAY also seal the same boundaries as `range` pieces. The checker does not require both.

**Builds:** Maia (piece kind), me (`make_package` option to emit ranges from the `sections` layer), Seshat (K15).

## 6. Public count and complete runs (rules PC)
v0.2 could not prove the END of a run complete when the next leaf was hidden (it might be a public piece with a withheld id). v0.3 closes that:
PC1 `public_count` is signed (ED1) and counts public Merkle leaves of all kinds (ED5). A hidden neighbour `after` at Merkle leaf index `i` of a run is acceptable only if `i >= public_count`; then it is proven non-public and the run's END IS proven complete (the checker reports COMPLETE, not PARTIAL).
PC2 A hidden neighbour at `i < public_count` FAILS: a public piece cannot be hidden (and `before` MUST always be a named piece).
PC3 `public_count` leaks how many public leaves there are. That is public anyway. It does not leak how many gated pieces there are (decoys hide that, SEALING section 4).
PC4 For a v0.2 seal (no `public_count`) the old behaviour stays: PARTIAL on a hidden tail.

**Builds:** Maia (`check_range_proof` reads `public_count` from the verified payload); Seshat.

## 7. CID sidecar sealed
`ipfs/cids.json` (addendum C) becomes a derived `file` piece (section 2), so the list of CIDs is signed. Pinning rules (addendum C6) are unchanged; **nothing is pinned** by this spec.

## 8. Unstructured data: attachments (blobs) (rules AT)
A blob is any file that is not a page image or a line of text: audio, video, a data table, a 3D model, a PDF, a free-form file. Profile-independent.
**Index** `attachments.json` (new file, itself sealed as a `file` piece):
```
{"collection":"...","blobs":{"<local>":{"file":"attachments/<local>.<ext>","media_type":"...","role":"...","description":"...","licence":"...","source":"...","visibility":"public|plan|private","anchors":["<piece id>", ...]}}}
```
**Sealed piece** `<coll>/~blob/<local>`: `{id, kind:"blob", media_type, bytes, sha3_384, role, description, status}`. `description` is the text a reader shows in place of the blob (alt text for images, a transcript for audio, a caption for a table, a summary for a model); it MUST be non-empty, NFC, B2-clean.
AT1 `role` is one of `audio`, `video`, `table`, `model`, `document`, `figure`, `data`, `other`.
AT2 **Allowed media types (OPEN: list to be reviewed):** `audio/flac`, `audio/ogg`, `audio/wav`, `audio/mpeg`, `video/mp4`, `video/webm`, `text/csv`, `text/tab-separated-values`, `application/json`, `model/gltf-binary`, `application/pdf`, `image/webp`, `image/png`, `image/jpeg`. Refused: anything executable or scriptable (`image/svg+xml`, `text/html`, `application/javascript`, archives, office macros, `application/octet-stream`). A type not on the list can be added only by a spec change.
AT3 **Size limits.** At most 20,971,520 bytes per blob and 2,147,483,648 bytes of blobs per package (the sealer's existing reader limits, SEALING section 2); at most 5,000 blobs; description at most 2,000 characters.
AT4 **Type check.** The checker sniffs the file's first bytes and refuses a blob whose bytes do not match its stated `media_type` (for example a PDF starting `%PDF-`, PNG signature, FLAC `fLaC`, Ogg `OggS`, glTF `glTF`). A text type MUST be valid UTF-8, NFC-clean, with no B2-banned character.
AT5 **Never run.** A reader MUST NOT execute, auto-play with sound, or render a PDF, video or model inline without the person asking; it shows `description` and a download or sandboxed viewer. A document opener follows G4 (sandbox, no macros, no external fetches, no remote content).
AT6 Linking: a blob is tied to text by `anchors` in the index and by a layer record of kind `attachment-link` (new layer kind) anchored on the text piece with `value: {"blob": "<local>"}`.
AT7 Visibility works as for pieces: a non-public blob is a salted commitment (PV4), its file is not in a public export, and it MUST NOT be pinned.
AT8 Provenance (section 3) applies to blobs; a blob record with no `source` is refused.
AT9 Each blob's CID (addendum C) is `of: "file"`.
AT10 A blob's hash is plain SHA3-384 of the stored bytes, as for images (B7), so a blob proves "these exact bytes" and nothing about their content being safe or true (X7).

**Builds:** Maia (piece kind, size and hash), me (schemas and `make_package --attach`), Seshat (K19: type sniff, limits).

## 9. New checker rules for Seshat (K13 to K20)
K12 stays reserved for the sealing tool's anchor and signature checks.
- **K13** Seal v2: the manifest lists every public piece of every kind in section 1 that the package holds, once, sorted by id; each hash recomputes with tag `IBF_PIECE_v2` (K9 uses the v2 forms when the manifest is /2). Derived files in section 2 are listed with the right hash.
- **K14** Provenance: file valid against its schema; every anchor exists; steps ordered; AI/machine steps have a recipe in `recipes.log`; `before_h`/`after_h` are 96 hex; NOTE (not FAIL) for leaves with no provenance.
- **K15** Ranges: `first`/`last` public, ordered; same-type overlap only with `parent`; labels NFC and clean.
- **K16** Change list: shape; hash equals payload `changes_hash`; `from_release_root` equals `prev_release_root`; every `new_h` equals this manifest; if the previous manifest is supplied, the whole list recomputes; required when `release_number` > 1.
- **K17** History: entries 1..N, no gaps; last is this release (root only, no digest); entry N-1 root equals `prev_release_root`; `history_hash` equals payload.
- **K18** Payload v2: all fields present and well formed; `edition_id` and `release_number` agree with each other and the edition record; `prev_release_root` empty iff N = 1; `public_count` <= `count` and equals the number of public manifest entries; `profile` equals `book.json`; `key_id` equals the signing key's fingerprint. (A `seal/anchor/` file, if present, is checked only if the scheme's tool is available.)
- **K19** Blobs: index valid; every file exists; size and hash match the piece; media type on the allow-list and the bytes agree; limits; description non-empty and clean; `source` present.
- **K20** CID sidecar: every entry recomputes (raw codec, sha3-384); only public items listed.
- **K9, K10, K11** keep their meaning; K10 also checks edition record agrees with payload v2; K11 also refuses a non-public blob, layer record, entity or provenance record in a public export.
Negative tests to add for each rule (a mutated payload, a missing history entry, a blob with a wrong magic number, a forged `public_count`).

## 10. What each owner changes (exact asks)
**Maia (sealer):** (a) `ibf-manifest/2` and `ibf-release/2` with the fields and tags in sections 1 and 4 (no `time_anchor` in the payload); signature context `ibf-release-v2`; (b) piece forms for `leaf`, `line`, `book`, `layer-record`, `entity`, `provenance`, `range`, `file`, `blob` and the `~` id grammar; (c) `public_count`; `check_range_proof` reads it (COMPLETE vs PARTIAL); (d) write `seal/history.json` and `seal/changes/<edition_id>.json`; (e) `key_id`, `profile`, `edition_id`, `release_number`, `history_hash`, `changes_hash`, `public_count` in the payload and refuse mismatch with `book.json`; (f) refuse a `text-book/1` package with an `image` key and a `page-image-book/1` leaf without one; (g) new test vectors for each kind, a forged `public_count`, a history gap, a stripped `changes_hash`.
**Seshat (checker):** K13 to K20 as above, plus an independent implementation of the v2 piece forms.
**Jacinta (spec, schemas, packaging):** schemas for `provenance`, `range`, `attachments`, `ibf-history/1`, `ibf-changes/1`, `ibf-release/2`, `ibf-manifest/2`; `make_package` options to write provenance, ranges and attachments; update `docs/SEALING.md` section text once Maia's code settles; examples.

## 11. OPEN: what I could not decide
1. **One tree or two** (SETTLED with Maia, 17 Dec: one tree, `~kind` ids). I put every claim in the one existing tree (needs `ibf-manifest/2`, which blobs need anyway). The alternative, a second tree for claims with its own root, was dropped.
2. **Line and leaf forms** (SETTLED with Maia, 17 Dec): `dir` and `lang` are added to the line hash; `status` is NOT (a review change must not look like a text change). A book resealed as /2 still has all-new hashes (new tag `IBF_PIECE_v2`); accepted.
3. **Provenance coverage** SHOULD vs MUST (PR4).
4. **Media-type list** (AT2), above all `application/pdf` and `video/mp4` (active content, parser attack surface). My pick: allow them as download-only with AT5. Needs a security review (Vesta's red-team, plan S5).
5. **Time anchor scheme** (ED6, now an unsigned sidecar): which of OpenTimestamps, RFC 3161 or a transparency log we support first, and who runs it. No spend is implied.
6. **`value` floats** (PV3): refusing floats in layer values may reject existing layers; I do not know of one yet. A scan of the Budge, Rumi and Linnaeus layers should be run before this is final.
7. **Gated aux pieces** (PV4): commitments for layers and provenance reveal by id gaps where gated records sit; the same known weakness as Y10. A publisher who minds must keep gated records in a separate collection.
8. **Where chapters live for page-less books**: profile `text-book/1` has leaves from the source pages; a book with no pages at all is a later profile.
9. **Withdrawal** is sealed as a layer record of kind `withdrawal` (PV6); the exact `value` shape and whether a withdrawn line keeps its text in the sealed piece are not decided.
10. **Rights label**: `rights_claim` is still the publisher's word; v0.3 does not change that (X7).
