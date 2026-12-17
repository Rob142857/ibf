# IBF v0.3 (DRAFT spec text, 17 Dec 2026)

Status: draft text only. Nothing here is built, certified, published or pinned. It is the audit's changes 6 to 10 (`_work/jacinta/ibf-gap-audit-2026-12-17.md`) written as rules. Author of the text: Jacinta. The sealer is Maia's, the checker is Seshat's; each section ends with who builds it. Where I could not decide, the text says **OPEN** and section 11 lists them all. Words MUST, SHOULD, MAY as in RFC 2119.

**What v0.3 is.** v0.2 seals the lines and page images only (X1). v0.3 seals everything that carries a claim, in the SAME Merkle v2 tree, so one root, one proof format (`ibf-proof/2`) and one signature cover a line, a correction, a name, a provenance record, a chapter boundary, an attachment, and the book's own facts. **The tree changes to Merkle v3 for `ibf-manifest/2`** (settled with Maia, 17 Dec, red-team F-02): leaves are typed, a public leaf is `H("IBF_LEAF_PUB_v3:" + decimal(index) + ":" + h)` and a gated leaf is `H("IBF_LEAF_GATED_v3:" + g)`, so a gated or decoy entry can never stand in for a public piece and a single-piece proof is tied to the public region (index < `public_count`); node, empty and root tags also move to v3 with a `:` terminator. The exact preimages are Maia's to fix in the sealer spec; the reviewer's text is the starting point. Merkle v2 stays for `ibf-manifest/1`. The release payload and manifest move to new versions so an old checker cannot sign off what it cannot read.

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
PV2 `<local>` matches `^[a-z0-9]+([._-][a-z0-9]+)*(/[a-z0-9]+([._-][a-z0-9]+)*){0,3}$` (lowercase ASCII only), at most 96 characters, unique per kind. No `:`, no `..`, no empty segment, no Windows reserved name (`con`, `nul`, `aux`, `prn`, `com1`..). A layer-record local that needs `:` (for example `cor:a-m0001`) keeps it but is never used as a file name. (Red-team B-03.)
PV3 A layer record's `value` MUST be inside the JCS subset (no floats, no null) when the package is sealed as /2. A package whose layer `value` has a float cannot be sealed; the checker says which record.
PV4 Non-public pieces (visibility `plan` or `private`) are commitments with salt (32 random bytes) as in v0.2; the manifest lists no id for them; a public export drops them (Y10, K11).
PV5 Not sealed, by design: search chunks, vectors, word boxes and word ids, line `box`, `recipes.log` text itself (its hash is, section 2), anything under `seal/`.
PV6 **`status` is not in the line or leaf hash** (Maia's review): a review status that changes would change the hash and look like a text change. Review state is a layer record. A WITHDRAWAL is sealed as a layer record of kind `withdrawal` anchored on the piece (new layer kind), so it is proven and the change list can show it (ED8).
PV7 **A page piece's own hash `h` stays the same from one edition to the next when the piece is unchanged; only the root moves.** So "this line is unchanged since r1" stays visible by comparing `h` across editions.
PV8 Still asserted, not proven (X7): the text is right, rights, who the publisher really is. A seal says "these exact claims were signed together".

**Builds:** Maia (sealer, `ibf-manifest/2`). **Checks:** Seshat (K13).

## 2. Derived files
A file that is not a piece but that readers rely on (`search/chunks.jsonl`, `search/embeddings-manifest.json`, `recipes.log`, `ipfs/cids.json`, `images.json`, `attachments.json`) is sealed as a `file` piece: its path (relative, safe), its `sha3_384` over the stored bytes, and its size. A change to any of them changes the root. **Per audience (RT-DF1):** each derived file is split by visibility (`search/chunks.public.jsonl`, `search/chunks.gated.jsonl`, and so on); only the public split is a public `file` piece, the gated split is a gated commitment, and a public export ships only public splits, so it verifies against its own audience root. Vectors themselves (the embeddings file) are NOT sealed; the embeddings manifest, which names the chunk hash and the model, is.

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
**ED7 Release history** `seal/history.json` (entries for /1 releases carry `seal_version: 1`, /2 entries `seal_version: 2`; /1 entries carry `release_root` and `release_digest` only):
```
{"format":"ibf-history/1","collection","entries":[{"release_number":1,"edition_id":"...r1","release_root":"...","release_digest":"... (not in the last entry)"}, ...]}
```
`history_hash = SHA3-384("IBF_HISTORY_v1" || JCS(history))`. Entries are numbered 1..N without gaps; the last entry is THIS release and carries **`release_root` only (no `release_digest`)**, because the digest includes `history_hash` (circular otherwise); entries 1..N-1 carry both. The entry for N-1 has `release_root` equal to `prev_release_root`. A reader that holds an older history MUST refuse a new one that is not an extension of it (a fork or rollback is visible).
**ED8 Change list** (no `removed` list: a piece is never deleted, only withdrawn, I2) `seal/changes/<edition_id>.json`, required when `release_number` is above 1 (`changes_hash` is `""` for release 1):
```
{"format":"ibf-changes/1","edition_id":"...r2","from_edition_id":"...r1","from_release_root":"<prev root>",
 "change_class":"reseal-only|minor-correction|significant", "reseal_of":"<old release_root or empty>",
 "added":["<id>",...], "withdrawn":["<id>",...],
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
`ipfs/cids.json` (addendum C) becomes a derived `file` piece (section 2), so the list of CIDs is signed. It has NO `folder_cid` (circular); the folder CID goes in a detached signed `ipfs/pin-record.json`. Entries carry `tree_cid` and `import_params`. Pinning rules: addendum C6 as amended by RT-C6. **Nothing is pinned** by this spec.

## 8. Unstructured data: attachments (blobs) (rules AT)
A blob is any file that is not a page image or a line of text: audio, video, a data table, a 3D model, a PDF, a free-form file. Profile-independent.
**Index** `attachments.json` (new file, itself sealed as a `file` piece):
```
{"collection":"...","blobs":{"<local>":{"file":"attachments/<local>.<ext>","media_type":"...","role":"...","description":"...","licence":"...","source":"...","visibility":"public|plan|private","anchors":["<piece id>", ...]}}}
```
**Sealed piece** `<coll>/~blob/<local>`: `{id, kind:"blob", media_type, bytes, sha3_384, role, description, status}`. `description` is the text a reader shows in place of the blob (alt text for images, a transcript for audio, a caption for a table, a summary for a model); it MUST be non-empty, NFC, B2-clean.
AT1 `role` is one of `audio`, `video`, `table`, `model`, `document`, `figure`, `data`, `other`.
AT2 **Allowed media types (v0.3; Rob via Seshat and Vesta, 17 Dec: video and so on are IN; wording subject to the Fable media review, `_work/budge-portal-build/media-review-2026-12-17/review-FABLE.md`).** Each type belongs to a **conformance class** (section 8b) and is allowed only where a checker implements that class's container walker; a checker that does not implement a type's walker MUST FAIL a blob of that type (never PASS, never NOTE).
- Class **T** (text and images): `image/webp`, `image/png`, `image/jpeg`, `text/csv`, `text/tab-separated-values`, `application/json`.
- Class **A** (adds audio): `audio/flac`, `audio/ogg`, `audio/wav`, `audio/mpeg`.
- Class **V** (adds video): `video/mp4`, `video/webm`.
- Class **D** (adds documents, phase 2): `application/pdf`, as an archival subset only (AT2a below).
- Class **M** (optional, 3D): `model/gltf-binary` (no external `uri` in buffers or images).
Refused always: anything executable or scriptable (`image/svg+xml`, `text/html`, `application/javascript`, archives, office macros, `application/octet-stream`). New types come through the registry (RT-D3). `media_type` is matched byte for byte, no parameters. The file extension is fixed by the media type (table in the schema), never chosen by the publisher.
**The standard says "well-formed container", never "safe codec".** A walker proves the file's container is well formed, ends exactly where it says, carries none of the banned content below, and declares its decoded size; it does NOT vouch for codecs or for what a player will do with the stream (AT5, AT10).
AT2a (class D, phase 2, after audio and video): `application/pdf` MUST be an archival PDF/A-1b or PDF/A-2b subset (PDF/A-3b is NOT allowed: it permits embedded files). A checker refuses `/JavaScript`, `/JS`, `/Launch`, `/OpenAction`, `/AA`, `/URI` and remote `GoTo`, `/EmbeddedFile`, `/RichMedia`, `/XFA`, encryption and external references; all fonts are embedded; one revision only. The promise is "well-formed and action-free", never "safe to open".
AT3 **Size limits.** Per blob: 20,971,520 bytes for class T and D; audio up to 134,217,728 bytes; video up to 536,870,912 bytes (**video cap 512 MiB SETTLED by Rob, 17 Dec: "Up to 512 MiB"**; the sealer's reader limit is 20 MiB per file today, SEALING section 2, so the per-class caps need a sealer change by Maia). Blob total 1,610,612,736 bytes so the package's own text still fits (RT-DOS4); at most 5,000 blobs; description at most 2,000 characters. Decoded-size caps are checked from headers, not by decoding (AT11).
AT4 **Type check.** The checker parses the whole container for its type, not just the first bytes, and refuses: bytes after the logical end; a second format's signature at head or tail (`PK\x03\x04`, `PK\x05\x06`, `<html`, `<script`, `MZ`, `\x7fELF`); a media type whose structure does not match. A type whose structural check is not implemented is a FAIL, never a NOTE. **Text types (AT4d):** LF is allowed, TAB only as the TSV separator, CR refused, all other B2 bans apply; in csv/tsv no cell may begin with `=`, `+`, `-`, `@`, TAB or CR unless the whole cell is a number; `application/json` parses strictly (no duplicate keys, depth at most 32); a source table that is not NFC may be attached only with `role: data` and `text_exact: true`, and a reader MUST NOT show it inline. The same sniff rule applies to leaf images in `media/`. A server of blob bytes MUST send the sealed `media_type`, `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` and `Content-Security-Policy: sandbox`, from an origin holding no session.
AT5 **Never run.** A reader MUST NOT execute, auto-play with sound, or render a PDF, video or model inline without the person asking; it shows `description` and a download or sandboxed viewer. A document opener follows G4 (sandbox, no macros, no external fetches, no remote content).
AT6 Linking: a blob is tied to text by `anchors` in the index and by a layer record of kind `attachment-link` (new layer kind) anchored on the text piece with `value: {"blob": "<local>"}`.
AT7 Visibility works as for pieces: a non-public blob is a salted commitment (PV4), its file is not in a public export, and it MUST NOT be pinned.
AT8 Provenance (section 3) applies to blobs; a blob record with no `source` is refused.
AT9 Each blob's CID (addendum C) is `of: "file"`.
AT10 A blob's hash is plain SHA3-384 of the stored bytes, as for images (B7), so a blob proves "these exact bytes" and nothing about their content being safe or true (X7).

## 8b. Media conformance classes and walker rules
A checker declares which classes it implements: **T** (text and images), **A** (+ audio), **V** (+ video), **D** (+ PDF, phase 2), optionally **M** (3D). A package that holds a blob of class X is conformant only when checked by a checker that implements X. The rules below (red-team B-04, B-05, B-06, B-07) are what EVERY walker must satisfy; each type adds only its own container facts.
- **W1 Whole container.** Walk the entire container by its own grammar (chunks, boxes, EBML elements, frames, objects), not just the first bytes.
- **W2 Exact end.** The logical end of the container is the end of the file: no trailing bytes, no appended second format, no signature of another format at head or tail (`PK\x03\x04`, `PK\x05\x06`, `<html`, `<script`, `MZ`, `\x7fELF`, `%PDF-` not at offset 0).
- **W3 No active or remote content.** No scripts, actions, launch, remote references or external data (MP4 `dref` to a URL, glTF `uri`, PDF URI/Launch/OpenAction/JavaScript, embedded files).
- **W4 Metadata gate** (MD1 to MD3): refuse GPS fields, device serials, maker notes, thumbnails, embedded pictures (ID3 `APIC`, FLAC/Vorbis picture blocks, EXIF/XMP, PNG `tEXt`/`iTXt` chunks carrying such data, PDF Info and earlier revisions, MP4 `udta` location); other metadata is listed in the K19 report and needs `metadata_reviewed: true`.
- **W5 Declared size.** `attachments.json` declares decoded size facts (image megapixels, audio or video duration, video resolution, PDF page count); the walker reads them from headers and refuses a mismatch or a value above the caps (image 100 megapixels; other caps OPEN).
- **W6 Limits.** Box, chunk or object lengths that run past the container, nested depth beyond 32, or a count above the per-type cap are refused.
- **W7 No decode.** A checker MUST NOT decode media samples beyond the structure walk (DOS5).
- **W8 Unimplemented = FAIL.**
Per-type facts: **mp4** only major brands `isom`, `iso2`..`iso6`, `mp41`, `mp42`; **webm** EBML header and Segment walk, no external references; **mp3** ID3v2 header then frame walk to the exact end, ID3v1 trailer refused (a trailer is trailing bytes); **flac/ogg/wav** block, page and chunk walks (RIFF container for wav, no `LIST` chunk with personal fields); **png/jpeg/webp** chunk and marker walks (bytes after end marker refused; EXIF GPS refused); **pdf** AT2a.
Promise wording (Seshat, Rob's "make sensible decisions"): "well-formed container, nothing hidden after the end, no location or author metadata"; for PDF "well-formed and action-free"; never "safe to open" or "safe to play". Standard reading of a pass: "the file is a well-formed container of this type with none of the banned content". It is never a statement that the file is safe to open or that its codec is safe.

**Builds:** Maia (piece kind, size and hash), me (schemas and `make_package --attach`), Seshat (K19: type sniff, limits).

## 9. New checker rules for Seshat (K13 to K20)
K12 stays reserved for the sealing tool's anchor and signature checks.
- **K13** Seal v2: the manifest lists every public piece of every kind in section 1 that the package holds, once, sorted by id; each hash recomputes with tag `IBF_PIECE_v2` (K9 uses the v2 forms when the manifest is /2). Derived files in section 2 are listed with the right hash.
- **K14** Provenance: file valid against its schema; every anchor exists; steps ordered; AI/machine steps have a recipe in `recipes.log`; `before_h`/`after_h` are 96 hex; NOTE (not FAIL) for leaves with no provenance.
- **K15** Ranges: `first`/`last` public, ordered; same-type overlap only with `parent`; labels NFC and clean.
- **K16** Change list: shape; hash equals payload `changes_hash`; `from_release_root` equals `prev_release_root`; every `new_h` equals this manifest; if the previous manifest is supplied, the whole list recomputes; required when `release_number` > 1.
- **K17** History: entries 1..N, no gaps; last is this release (root only, no digest); entry N-1 root equals `prev_release_root`; `history_hash` equals payload.
- **K18** Payload v2: all fields present and well formed; `edition_id` and `release_number` agree with each other and the edition record; `prev_release_root` empty iff N = 1; `public_count` <= `count` and equals the number of public manifest entries; `profile` equals `book.json`; `key_id` equals the signing key's fingerprint. (A `seal/anchor/` file, if present, is checked only if the scheme's tool is available.)
- **K19** Blobs: index valid; every file exists; size and hash match the piece; media type on the allow-list and its walker (section 8b, rules W1 to W8) passes for the checker's declared classes, FAIL if the class is not implemented; limits; metadata gate; description non-empty and clean; `source` present.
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
4. **Media-type list** (REVERSED 17 Dec by Rob via Seshat and Vesta): mp4, webm, mp3 are IN; PDF is IN as an archival subset in phase 2; each behind its own conformance class and walker (AT2, section 8b). Still subject to the Fable media review. Video cap 512 MiB settled by Rob; OPEN: the sealer's 20 MiB reader limit must change, and the decoded caps for video and audio.
5. **Time anchor scheme** (ED6, now an unsigned sidecar): which of OpenTimestamps, RFC 3161 or a transparency log we support first, and who runs it. No spend is implied.
6. **`value` floats** (PV3): refusing floats in layer values may reject existing layers; I do not know of one yet. A scan of the Budge, Rumi and Linnaeus layers should be run before this is final.
7. **Gated aux pieces** (PV4): commitments for layers and provenance reveal by id gaps where gated records sit; the same known weakness as Y10. A publisher who minds must keep gated records in a separate collection.
8. **Where chapters live for page-less books**: profile `text-book/1` has leaves from the source pages; a book with no pages at all is a later profile.
9. **Withdrawal** is sealed as a layer record of kind `withdrawal` (PV6); the exact `value` shape and whether a withdrawn line keeps its text in the sealed piece are not decided.
10. **Rights label**: `rights_claim` is still the publisher's word; v0.3 does not change that (X7).

## 12. Red-team resolutions (RT rules; Fable red-team of 17 Dec, answers in `_work/jacinta/ibf-redteam-answers-2026-12-17.md`)
Each rule names the finding. "ASK" items are not settled; they are in the answers file.
**Threat model.** RT1 Threat model (agreed with Maia): within ONE release a full verify catches a publisher who seals two texts under one id; ACROSS releases and across readers the publisher is inside the threat model, and the defences are the digest in the citation (RT-F09), the signed history (ED7) and typed leaves (RT-F02). A single-piece `ibf-proof/1` of a /1 seal cannot be tied to the public region; that limit is stated, not fixed.
**Citation and proof binding.** RT-CT8 A checker MUST take the citation as input, derive the expected selector from the locator, and FAIL unless the proof's `selector` equals it and the signed payload's `edition_id` equals the citation's; for `ibf-release/1` the bundle also carries the signed edition record whose `sealed_release` equals the root; for `@local` the bundle carries a proof of the `range` piece and the run equals its `first`/`last`; the result prints edition id, selector and signer fingerprint (F-01). RT-F09 A citation MAY carry `@<first 32 hex of release_digest>` after the edition id; a checker MUST compare it if present.
**Leaves and completeness.** RT-F02 Typed leaves (Merkle v3, intro): a single-piece proof MUST be an `ibf-proof/2` (or /3) run of length 1 with both neighbours and FAILS if its index is `>= public_count`. Decoy form: the reviewer's random decoy is REJECTED (Maia: a random value proves nothing about being a decoy; typed leaves are the fix); my derived, bounded decoy (RT-HD1) is kept only to bound hidden data. Uniqueness of gated ids is not proven. RT-F05 COMPLETE means complete if the manifest is sorted; a checker without the manifest says `order NOT audited`. Binding each leaf to its predecessor is rejected (an insert would re-hash its neighbour and drown the change list). RT-F06 For `{"range":[a,b]}` with `b` a leaf id the run ends with the last piece equal to or under `b`, and `after` is not under `b`. RT-F13 The `PARTIAL` label stays (vector stability); PC1 makes the tail COMPLETE in v0.3, so the second meaning fades. New tags end with `:`. Verifiers accept any valid ML-DSA-87 signature; hedged signing is optional in v0.3. The `leaf_count` work cap is not needed (the work is bounded by the supplied lists).
**Keys and time.** RT-F04 A release is valid only if `valid_from(signer) <= asserted_at < valid_from(successor)`; after a key's revocation a release without a verified anchor earlier than `revoked_at` reports NOT PROVEN (exit 3) with the reason, not a new exit class (Maia's view; my pick adopted); the edition record gains `signed_at` and `key_id` and is refused at or after the key's `revoked_at`; the history prefix test compares fingerprint, key, `valid_from` and endorsement only (ASK M: thief who holds the current key). RT-F03 `time_anchor` is not in the payload (ED6); a checker reports `anchored: verified | present-not-checked | none`.
**Editions and ISBN.** RT-A1 An edition record names exactly one product; for `form` other than `bundle` it carries `product_sha3_384` and `product_bytes`; two records of one release never share an ISBN. RT-A3 A reader of a sealed edition MUST show ISBN (when set), edition id and form on its title screen and MUST NOT show an ISBN for unsealed content; `list_collections` and `verify` return `isbn`. RT-A4 `change_class` is in the change list (section 4); an ISBN may be reused only if the class is not `significant`; a reseal under a new seal version with unchanged sealed fields is `reseal-only` and records `reseal_of`. RT-A5 The edition record carries `audience`; exports for different audiences need different ISBNs. RT-A6 "Fixed" means the sealed fields; a bundle offered under an ISBN SHOULD also publish the SHA3-384 of its zip. RT-B1 X8's roll-back refusal applies only when a source offers a release as CURRENT; a release fetched by explicit edition id is accepted and labelled superseded. RT-B4 The resolver reports the cited edition's status and, separately, the latest edition's. RT-B5 `ibf-proof/3` and `ibf-bundle/2` are the proof and bundle forms for /2 seals; SEALING S0: an unrecognised `format` gives result UNKNOWN VERSION, exit 4. RT-B7 `book.json` is sealed as a `file` piece; unsealed fields are listed with reasons. RT-B8 v0.3 packages have `format: "ibf/0.3"` and require /2 seals. RT-C4 `authors` in the sealed `book` piece are objects `{role, name}`.
**Derived files, redaction.** RT-DF1 Derived files are split per audience (section 2). RT-DF2 A public derived file names, counts, hashes or describes no non-public item. RT-DF3 Hashes of gated content in `recipes.log` or provenance are salted. RT-DF4 Only relative bundle paths are sealed, never server keys. RT-F12 A sealed per-anchor index piece (kind `aidx`, id `<coll>/~aidx/<anchor local>`, per audience) lists the layer records anchored on that anchor (Maia: not a refs list on the line, which would re-hash the line whenever a correction is added); a resolver lists the corrections and withdrawals anchored on a cited piece. RT-TD2..TD5 A piece or blob MAY be redacted after sealing: the publisher deletes its content and keeps `{id, h, redacted_at, reason_code}` in `seal/redactions/<edition_id>.json`, signed with context `ibf-redaction-v1`, outside the tree; a checker treats a redacted piece as present-by-hash and reports `PASS (REDACTED: n)`, never failing S1 for it; a resolver returns the redaction notice instead of the content; root, edition id and ISBN do not change; CT7 and ED10 do not require serving redacted content. (Salting every piece hash, TD1: ASK M; my pick is to salt only `blob`, `provenance`, `layer-record`.)
**Pinning.** RT-C6 Commitments in `seal/manifest.json` MAY be pinned; salts, grant files and gated content MUST NOT. Pinning needs a recorded decision by the rights holder named in `rights_claim.claimant`. Before a pin the tool MUST pass K11, K19, the metadata check (RT-MD) and a licence check (every blob `licence` non-empty and not `unknown`), and MUST show the file list and total bytes. A grant discloses a piece provably and for good; the tool MUST say so. RT-F08 A matcher MUST re-hash fetched bytes and never trust a gateway.
**Blobs and safety.** RT-B03 see PV2 and AT2 (extension fixed by media type); the checker applies the SEALING section 11 bundle path rules to folders as well as zips. RT-MD MD1 Before sealing the checker refuses an image, audio file (and later a PDF) holding GPS fields, device serial numbers, a maker note, a thumbnail, an embedded picture; MD2 other metadata is listed in the K19 report and needs `metadata_reviewed: true` per blob; MD3 `actor.name` and `checked_by` MAY be a pseudonym or role, and a real name needs the person's consent before sealing. RT-DOS DOS1 JSON nesting depth at most 32; integer tokens at most 16 digits; one JSON Lines record at most 1,048,576 bytes; a decoded image at most 100 megapixels (read from the header); audio duration declared in `attachments.json` and checked from headers. DOS2 key history at most 64 keys; a bundle at most 2 MB; `leaf_count` at most the signed `count`; `support` at most 2 x 53 hashes per run edge. DOS3 `parent` chains acyclic and at most 8 deep. DOS4 blob total at most 1,610,612,736 bytes; `seal/manifest.json` exempt from the per-file cap up to 268,435,456 bytes. DOS5 a checker MUST NOT decode blob content beyond the structure check. RT-HD HD1 decoys are derived, `decoy_i = SHA3-384("IBF_DECOY_v2:" || decoy_seed || decimal(i))` with one secret 32-byte seed, at most `max(16, public_count)`; HD2 a public export holds no field, file or record the schemas do not name and the checker fails on unknown fields; HD3 no extra files under `book.json.files` in a sealed /2 package; HD4 a layer `value` is at most 16,384 bytes of JCS and matches a per-kind schema, and layer kind `other` is not allowed in a sealed edition (my Rumi `sections` layer must become kind `section`); HD5 hidden data inside media samples cannot be detected, and the spec says so. RT-B13 A decimal is a string `^-?(0|[1-9][0-9]*)(\.[0-9]*[1-9])?$`, at most 20 characters; time offsets are integer milliseconds. RT-B14 The sealed blob form adds `licence`, `source`, `anchors`, `lang`, `dir`; `status` is `live` or `withdrawn`; Y9 applies to blobs and `attachment-link` records. RT-B15 `description`, `role`, `label`, `media_type` and all provenance strings are untrusted strings (S11); MCP tools never return blob bytes, only the sealed piece and a link. RT-B16 A resolver shows the signer fingerprint and "signer unknown" at least as prominently as any pass mark, and warns on collection ids differing from a known one only by confusable characters. RT-B18 A server refuses a string that fails B2 and returns the fixed error, never a cleaned string.
**Characters and direction.** RT-U One normative character list: B2, widened with U+00AD, U+034F, U+061C, U+115F, U+1160, U+180E, U+2028, U+2029, U+206A to U+206F, U+3164, U+FFA0, U+FFF9 to U+FFFC, noncharacters, private use, and variation selectors outside standardized sequences; SEALING section 2 is replaced by a reference to B2; sealer and checker give the same verdict (a vector per banned class; SEALING's own U+2028 vector must change); U+200C and U+200D only between letters of a joining script (RFC 5892 CONTEXTJ; to be tested on real Persian); all sealed object keys are ASCII; a proof piece with a field outside the sealed form FAILS; the Unicode version is pinned in the format (ASK M and R: my pick 16.0). RT-BD A reader displays every id, citation, hash and file name in its own left-to-right isolate (added at display time, never stored) and every publisher string in its own isolate with its sealed `dir`; `book`, `range`, `blob`, entity names and layer text values carry sealed `lang` and `dir`; `dir` is `ltr`, `rtl`, `ttb-ltr` or `ttb-rtl`; `lang` is BCP 47 canonical case; `cite_template` puts the id on its own line or after an isolate. RT-B19 Search folds Arabic/Persian look-alikes (U+064A and U+06CC, U+0643 and U+06A9, Arabic-Indic and Persian digits) at query time only.
**Standard readiness.** RT-C1 Conformance is split into Package, Sealer, Checker, Reader, Server and Resolver classes; each MUST gets a named test or attestation form or becomes SHOULD. RT-D1 A JSON vector set per K rule and per piece kind, with negatives; one outside implementer working from the text alone before the spec is called a candidate. RT-D2 A front section: change controller, versioning and stability policy, errata process, spec licence, royalty-free patent commitment, security contact; no personal names in normative text (R decides the choices). RT-D3 Registries with an addition procedure for zones, piece kinds, media types, `made_by`, anchor schemes and `sig_alg`, and a rule for introducing a second `sig_alg`. RT-D4 A bundle is a zip whose first entry is `mimetype`, stored uncompressed, containing `application/vnd.ibf+zip`; extension `.ibf`. RT-D5 Normative references by version: RFC 8174, FIPS 204, RFC 8785, RFC 6962, BCP 47, Unicode, the multicodec table; informative references separate. Range vectors: only `sealer/vectors/ibf-range-vectors-v1.json` is normative (RT-B6).

**Not accepted:** the `ibf:` `#` separator change (a custom scheme may carry a fragment); the ISBN inside the sealed `book` piece (the ISBN is usually assigned after content is final; it stays in the signed edition record).
