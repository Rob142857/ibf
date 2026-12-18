# IBF v0.3 revision 3 (DRAFT spec text, 19 Dec 2026)

**Status.** Draft text only. Nothing here is built, certified, published or pinned. This file replaces `spec/IBF-v0.3-rev2-DRAFT.md` and `spec/IBF-v0.3-DRAFT.md`.

**Rev 3 changes (19 Dec).** (1) The owner's governance picks of 18 Dec are written in (GV1, GV2, GV5, GV8 patent scope, MP4). (2) Checker/spec agreements with the checker owner: UNKNOWN VERSION only for well-formed higher versions; ERROR exits 2; one result word list; CSV rows end in LF; the media tables and extension table. (3) Clarifications: a leaf id covers its lines for PR4; a range parent chain is at most 8 ranges including itself and only a direct parent counts; a leaf `last` takes in all its lines; a `revoked_at` in the future is a WARN and trust stays NOT PROVEN; ED7 roll-back is reader logic, not a checker rule. Section 11 still lists what is open.

- Revision 2 folds the old section 12 (the "RT rules") into sections 1 to 9. It closes the red-team findings and implementer ambiguities that were accepted on 18 Dec.
- Each rule is stated in one place. Other sections refer to it by its id.
- Where the inputs do not settle a point the text says **OPEN:** and names what is missing. Section 11 lists them all.
- This text is not a candidate standard until the exit criteria in CF3 are met.

---
## 0. Front matter

### 0.1 Words
MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as in RFC 2119 and RFC 8174. They are defined here once and nowhere else.

- A content check that passes is called **"structure checked"**. No surface may call content "verified true", "safe", "clean" or "anonymous".
- **Tree leaf** means a Merkle leaf. **Page leaf** means a piece of kind `leaf`.
- **Proof bundle** means the JSON file of PF9. **Package archive** means the zip of P8.
- **Pin** means an IPFS pin. A trusted key is a **key pin**. The digest in a citation is the **citation digest**.

### 0.2 What v0.3 is
v0.2 seals lines and page images only. v0.3 seals everything that carries a claim, in the same Merkle v2 tree. One root, one signature and one proof format cover:

- a line, a page image and the book's own facts;
- a correction or other layer record, and a name (entity);
- a provenance record and a chapter boundary (range);
- a derived file and an attachment (blob).

Merkle v2 is unchanged. Typed tree leaves (a "Merkle v3") are not used; the attack on untyped leaves is closed by PF3, PF4, PC1 and M2 together. Typed leaves stay a fallback if a later review finds a hole.

**Compatibility.**
- C1. A v0.2 seal (`ibf-manifest/1`, `ibf-release/1`) stays checkable under the v0.2 rules. It stays checkable for as long as the algorithms are considered secure and the records are held. KY4 says what a revocation does.
- C2. A v0.3 package carries `format: "ibf/0.3"` in `book.json`. If it is sealed, the seal MUST be `ibf-manifest/2` with `ibf-release/2`. A package is sealed as /1 or as /2, never both.
- C3. A checker that meets a well-formed `format` string with a higher version number than it knows (for example `ibf-proof/9`) MUST report UNKNOWN VERSION (section 9.2). A malformed `format` string (for example `ibf-release/01`) is FAILED. Neither may report PASS.
- C4. The first publish.maatara.io test link accepts v0.2 seals only. Until a stated version bump it answers UNKNOWN VERSION for a /2 seal.
- C5. For /2 seals this file replaces sections A, D, E and E2 of the v0.2.1 addendum and amends its sections B and C as stated in sections 7 and 9. The addendum is to be rewritten to match this file wherever they differ.

### 0.3 Governance (rules GV)
GV1, GV2, GV5 and the patent scope in GV8 were decided by the owner on 18 Dec 2026 (button answers; recorded in RME's decisions log). They are marked **decided**. Every other GV rule is **proposed, awaiting owner decision**. Nothing here is in force until the standard is published.

- **GV1 Controller (decided 18 Dec).** The change controller of this specification is RME at first. Control is written to move to a foundation or other neutral body. A succession rule names who takes over if the controller ceases. Normative text names roles and bodies, never persons.
- **GV2 Anchor (decided 18 Dec).** A time anchor (ED6) is required for every /2 release from the start. A release without one is not a valid /2 release. Decided 19 Dec (Rob): the first supported scheme is OpenTimestamps (`ots`), posted by RME. Other schemes stay listed but a checker does not verify them; it echoes their status with a WARN.
- **GV3 Signed time (proposed, awaiting owner decision).** The release payload and the edition record carry a signed `signed_at`. Key validity uses `signed_at` and never `rights_claim.asserted_at` (KY2).
- **GV4 Redaction log (proposed, awaiting owner decision).** Redactions are recorded in a signed, append-only log (RX rules).
- **GV5 Deposit receipt (decided 18 Dec).**
  - RME keeps a copy of the payload, signature and key history of each public edition. A publisher SHOULD also lodge a copy with a deposit body of its choice.
  - The edition record carries a `deposit_receipt` field (ED13).
  - OPEN: the form of a receipt, and whether a receipt can be added after the record is signed.
- **GV6 Registries (proposed, awaiting owner decision).**
  - Additions to the registries are decided by RME, with a public record of each decision and a way to appeal.
  - The registries are: zones, piece kinds, layer record kinds, media types, `made_by` values, anchor schemes and `sig_alg`.
  - Until a registry exists, the lists in this file are closed.
- **GV7 Algorithm agility (proposed, awaiting owner decision).**
  - v0.3 seals use SHA3-384 and ML-DSA-87 only.
  - A second `sig_alg` or hash is introduced only by a new seal version with new domain tags.
  - On a migration the publisher countersigns each old release root under the new algorithm. The old seals stay checkable under their own version.
- **GV8 Policy items (proposed, awaiting owner decision).** The following are owner choices.
  - Versioning and stability policy; errata process; spec licence; security contact.
  - Patent promise (decided 18 Dec): royalty-free for the container, the hashing and the seal rules only. Codecs carry their own licences and are excluded. WebM with VP9 and Opus is the main media route. Decided 19 Dec (Rob): get a quote only for a legal opinion; no spend yet. OPEN: the exact legal text until a lawyer has read it.
  - OPEN: the text of each item above. The owner's decision is missing.

### 0.4 Threat model
- TM1. Within one release, a full verify catches a publisher who seals two texts under one id.
- TM2. Across releases and across readers the publisher is inside the threat model. The defences are the citation digest (CT6), the signed history (ED7), the public-region rules (PC1, PF3, PF4) and an anchor (ED6).
- TM3. A publisher can show different later releases to different readers. A reader detects a fork only if it already holds an older history. An anchor log is the recommended fork witness. No gossip protocol is defined.
- TM4. A thief who holds the current key and revokes it early cannot be stopped by cryptography. The controls are a trusted key history, a key pin and an anchor.
- TM5. A seal says "these exact claims were signed together by this key". The following stay asserted by the publisher and are not proven:
  - that the text is right;
  - the rights and `rights_claim`;
  - who the publisher really is;
  - every `made_by`, `checked_by` and label.
- TM6. A single-piece `ibf-proof/1` of a /1 seal cannot be tied to the public region. That limit is stated, not fixed.

### 0.5 References
Normative, by version:
- RFC 2119 and RFC 8174.
- FIPS 204 (ML-DSA).
- FIPS 202 (SHA-3).
- RFC 8785 (JCS).
- RFC 6962 (tree shape only).
- RFC 3339.
- RFC 4180.
- BCP 47.
- RFC 5892 (CONTEXTJ).
- Unicode 16.0.
- The multicodec table.
- `IBF-v0.2.md`.
- `docs/SEALING.md` (format version 1).

Informative: W3C PROV; the v0.2.1 addendum.

The only normative range vectors are `sealer/vectors/ibf-range-vectors-v1.json`.

---
## 1. Sealed pieces, manifest and tree (rules PV, CH, M, LM)

### 1.1 Conventions
- **Hash.** `H` is SHA3-384, written as 96 lowercase hex characters.
- **JCS.** RFC 8785 over a narrow subset: objects, arrays, strings, integers and booleans.
  - An integer has absolute value at most 2^53 - 1 and its token has at most 16 digits.
  - No floats and no `null`.
  - An absent value is the empty string `""`. A field of a sealed form is never omitted. The one exception is `image` in the `leaf` table.
  - All sealed object keys are ASCII.
- **Parsing.** Input JSON is parsed strictly as in SEALING section 2.
- **Decimals.** A decimal is a string matching `^-?(0|[1-9][0-9]*)(\.[0-9]*[1-9])?$`, at most 20 characters. Time offsets are integer milliseconds.
- **Time.** `YYYY-MM-DDTHH:MM:SSZ`, as in SEALING section 2.
- **Unknown fields.** A sealed form, payload, manifest, history, change list, proof, proof bundle or redaction log with a field this file does not name FAILS. A well-formed `format` value with an unknown higher version gives UNKNOWN VERSION; a malformed one FAILS.

### 1.2 Characters and direction (rules CH)
- **CH1.** v0.3 has one normative character list. Every sealed string MUST be Unicode NFC under Unicode 16.0 and MUST NOT contain any of the following.
  - C0 and C1 controls (U+0000-001F, U+007F-009F).
  - Bidi overrides, isolates and marks: U+202A-202E, U+2066-2069, U+200E, U+200F.
  - U+200B, U+2060-2064, U+FEFF.
  - Tag characters U+E0000-E007F.
  - U+00AD, U+034F, U+061C, U+115F, U+1160, U+180E.
  - U+2028, U+2029, U+206A-206F.
  - U+3164, U+FFA0, U+FFF9-FFFC.
  - Noncharacters and private-use code points.
  - Variation selectors outside standardized sequences.
- **CH2.** U+200C and U+200D are allowed only between letters of a joining script (RFC 5892 CONTEXTJ). OPEN: this rule has not been tested on real Persian text. The test result is missing.
- **CH3.** A sealer and a checker MUST give the same verdict and MUST refuse, never normalise. The Unicode version is named in the payload (`unicode_version`, ED1).
- **CH4.** v0.2 seals keep the v0.2 rule B2 as the sealer applies it today, so U+2028 stays valid there. The U+2028 vector in SEALING section 13 applies to /1 only.
- **CH5.** `dir` is `ltr`, `rtl`, `ttb-ltr`, `ttb-rtl`, or `""` if unset. `lang` is a BCP 47 tag in canonical case, or `""`. A right-to-left line MUST declare `dir: "rtl"`.
- **CH6.** Look-alike letters are not detected. Search MAY fold Arabic and Persian look-alikes at query time only, never in stored text. The pairs are U+064A with U+06CC, U+0643 with U+06A9, and Arabic-Indic with Persian digits.

### 1.3 Ids
- **I-a.** Collection: `^[a-z0-9]+(-[a-z0-9]+)*$`, 3 to 64 characters. Collection ids may not end in `.r<digits>` nor contain `~ @ : !`. The grammar already forbids these.
- **I-b.** Edition id: `<collection>.r<N>`, N from 1 to 9999 with no leading zero. A parser splits at the LAST `.r`.
- **I-c.** Page leaf: `<coll>/<4 to 6 digits>`. Line: `<leaf id>/<zone letter><2 or 3 digits>`. Zone letters are `r t f c h p` (v0.2 I5); additions come only through GV6.
- **I-d.** Within one collection all leaf numbers have one width and all locals one width. A checker FAILS a package that mixes widths.
- **I-e (PV1).** Every other kind has id `<coll>/~<kind>/<local>`. `~` is 0x7E and page ids continue with a digit, so every `~` id sorts after every page id in byte order. A page, or a range of pages, is therefore one contiguous run.
- **I-f (PV2).** `<local>` rules:
  - It matches `^[a-z0-9]+([._-][a-z0-9]+)*(/[a-z0-9]+([._-][a-z0-9]+)*){0,3}$`.
  - It is at most 96 characters and unique per kind.
  - No segment is a Windows reserved name (`con`, `nul`, `aux`, `prn`, `com1`, and so on).
  - No sealed id contains `:`. A v0.2 layer-record or entity local that holds `:` (for example `cor:a-m0001`) MUST be renamed before the package is sealed as /2.
- **I-g.** Ids never change after sealing (v0.2 I7). Ids are compared by byte order of the whole string.

### 1.4 Tag table
Each tag is the exact ASCII bytes shown, with no terminator and no length prefix. The colon in `IBF_DECOY_v2:` is part of the tag.

| Tag (literal bytes) | Used for | Rule |
|---|---|---|
| `IBF_PIECE_v2` | public piece hash | PV-H1 |
| `IBF_GATED_PIECE_v2` | gated commitment | PV-H2 |
| `IBF_DECOY_v2:` | derived decoy | PV-H3 |
| `IBF_MANIFEST_v2` | `manifest_hash` | M4 |
| `IBF_LEAF_v2`, `IBF_NODE_v2`, `IBF_EMPTY_v2`, `IBF_ROOT_v2` | tree (unchanged from SEALING) | 1.8 |
| `IBF_RELEASE_v2` | `release_digest` | ED1 |
| `IBF_HISTORY_v1` | `history_hash` | ED7 |
| `IBF_CHANGES_v1` | `changes_hash` | ED8 |
| `IBF_CITE_v1` | citation check | CT5 |
| `IBF_KEYROTATE_v1`, `IBF_KEYREVOKE_v1` | key history (unchanged from SEALING section 9) | KY1 |
| `IBF_EDITION_v2` ((proposed by the sealer owner, not yet implemented)) | `edition_hash` of an `ibf-edition/2` record | ED13 |
| `IBF_REDACTION_v1` ((proposed by the sealer owner, not yet implemented)) | redaction log entry hash | RX2 |
| `IBF_EDSET_v1` (proposed by the sealer owner, not yet implemented) | `prev_edition_records_hash` in ED7 | ED7 |

Signature context strings (ASCII):
- `ibf-release-v2`.
- `ibf-edition-v2` ((proposed by the sealer owner, not yet implemented)).
- `ibf-redaction-v1`.
- `ibf-key-rotate-v1` and `ibf-key-revoke-v1`.

(proposed by the sealer owner, not yet implemented) An `ibf-edition/2` record has `edition_hash = H("IBF_EDITION_v2" || JCS(record))` and is signed with pure ML-DSA-87, ctx = ASCII `ibf-edition-v2`, M = the 48 digest bytes. An `ibf-edition/1` record keeps `IBF_EDITION_v1` and `ibf-edition-v1`. A /2 release MUST carry only `ibf-edition/2` records. The redaction entry hash uses `IBF_REDACTION_v1` (RX2) and the context `ibf-redaction-v1`.

### 1.5 Piece hashing and gating
- **PV-H1.** Public piece hash: `h = H("IBF_PIECE_v2" || JCS(piece))`, where `piece` is the sealed form of section 1.6.
- **PV-H2.** A non-public piece (visibility `plan` or `private`) is a commitment `g = H("IBF_GATED_PIECE_v2" || salt || JCS(piece))`.
  - `salt` is 32 fresh random bytes per piece per release, private to the publisher.
  - The manifest lists no id for it. A public export drops its content.
  - Salt is used only on gated commitments. Public piece hashes are never salted, so anyone can recompute them and an unchanged piece keeps its `h`.
- **PV-H3.** Decoys are derived: `decoy_i = H("IBF_DECOY_v2:" || decoy_seed || decimal(i))`.
  - `decoy_seed` is one secret 32-byte seed per release.
  - A release has at most `max(16, public_count)` decoys.
  - Decoys only bound hidden data. A decoy cannot be proven to be a decoy, and uniqueness of gated ids is not proven.
  - (proposed by the sealer owner, not yet implemented) `i` runs from 0 to `D-1`. `decoy_seed` enters as its 32 raw bytes; `decimal(i)` is ASCII with no leading zero; `decoy_i = H("IBF_DECOY_v2:" || decoy_seed || decimal(i))`. `D` is chosen by the publisher, `0 <= D <= max(16, public_count)`, default 0; a sealer refuses a larger `D`. If a decoy equals any other tree leaf the sealer aborts and the publisher reseals with a fresh seed (M3). The seed and count are kept only in the private salts file (`decoy_seed`, 64 hex; `decoy_count`, integer). A checker cannot test the bound; given the salts it recomputes each decoy and checks it is in `gated`. The sealer flag is `--decoys <usize>` on `ibf-seal seal`, default 0. `decoy_seed` and `decoy_count` are new fields of the /2 salts file (format `ibf-gated-salts/2`); the /1 salts file is unchanged.
- **PV3.** A layer record `value` MUST be inside the JCS subset. A package that breaks this cannot be sealed, and the checker names the record.
- **PV4.** Gaps in ids can show where gated records sit. A publisher who minds MUST keep gated records in a separate collection.
- **PV5.** Not sealed, by design:
  - vectors, word boxes, word ids and line `box`;
  - anything under `seal/`;
  - every `status` field (PV6);
  - the ISBN and the edition record (ED13).
- **PV6.** No sealed form of any kind carries `status`. A review state or a withdrawal is a layer record (ED9), so a status change never looks like a content change.
- **PV7.** A piece's `h` stays the same from one /2 edition to the next when the piece is unchanged; only the root moves. A book resealed from /1 to /2 has all-new hashes.
- **PV9.** A proof piece or package piece with a field outside its sealed form FAILS.

### 1.6 Sealed forms, one table per kind
- "Req" means the key MUST be present. Every field is required unless the table says otherwise.
- "Empty" says whether `""` or `[]` is allowed.
- Types: s = string, i = integer, b = boolean, [x] = array of x, {} = object.

**`leaf`**, id `<coll>/<digits>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id` | s | yes | no | I-c |
| `kind` | s | yes | no | `"leaf"` |
| `printed_page` | s | yes | yes | never a number |
| `image` | {} | profile | no | REQUIRED for `page-image-book/1`; the key MUST be ABSENT for `text-book/1` |
| `image.media_type` | s | yes | no | `image/webp`, `image/png` or `image/jpeg` |
| `image.sha3_384` | s | yes | no | plain SHA3-384 of the stored file bytes |
| `image.bytes` | i | yes | no | above 0 |
| `image.source_sha256` | s | yes | yes | 64 hex or `""` |

**`line`**, id `<leaf id>/<zone><digits>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id` | s | yes | no | |
| `kind` | s | yes | no | `"line"` |
| `zone` | s | yes | no | equals the id's zone letter |
| `text` | s | yes | yes | as stored, per `text_basis` |
| `dir` | s | yes | yes | CH5 |
| `lang` | s | yes | yes | CH5 |

**`book`**, id `<coll>/~book/facts`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"book"` |
| `title` | s | yes | no | |
| `authors` | [{}] | yes | no | each `{"role": s, "name": s}`, both non-empty; authors are objects everywhere, never `"role: name"` strings |
| `licence` | s | yes | no | |
| `profile` | s | yes | no | `page-image-book/1` or `text-book/1` |
| `text_basis` | s | yes | no | `as-printed` or `corrected` |
| `language` | [s] | yes | no | BCP 47 |
| `cite_template` | s | yes | yes | RD4 |
| `visibility` | s | yes | no | `public`, `plan` or `private` |
| `zones_used` | [s] | yes | yes | |
| `lang`, `dir` | s | yes | yes | of the title and author strings |
| `translation_of` | s | yes | yes | `<edition_id>~<32 hex digest>` of the source edition, or `""` (ED16) |

**`layer-record`**, id `<coll>/~layer/<layer>/<local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"layer-record"` |
| `layer` | s | yes | no | |
| `rkind` | s | yes | no | the record's kind; `other` is not allowed in a sealed edition |
| `anchors` | [s] | yes | no | piece ids |
| `value` | any JCS | yes | | at most 16,384 bytes of JCS; matches a per-kind schema |
| `how_sure` | s | yes | no | `consensus`, `plausible` or `speculative` |
| `made_by` | s | yes | no | v0.2 Y3 |
| `checked_by` | s | yes | no | v0.2 Y4; MD3 |
| `sources` | [s or {}] | yes | no | |
| `licence` | s | yes | no | |
| `visibility` | s | yes | no | |
| `release` | s | yes | no | |
| `recipe` | s | yes | yes | |
| `lang`, `dir` | s | yes | yes | of reader text in `value` |

- A v0.2 layer of kind `other` (for example a `sections` layer) MUST be given a real kind such as `section` before sealing.
- OPEN: the per-kind `value` schemas are missing.

**`entity`**, id `<coll>/~entity/<local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"entity"` |
| `label` | s | yes | no | |
| `types` | [s] | yes | no | v0.2 E1 list |
| `names` | [{}] | yes | no | each `{"form": s, "kind": s, "note": s, "sources": [...]}`; `note` and `sources` may be empty |
| `how_sure` | s | yes | no | |
| `sources` | [s or {}] | yes | no | |
| `licence`, `visibility` | s | yes | no | |
| `external_ids` | [s] | yes | yes | |
| `lang`, `dir` | s | yes | yes | of the label and names |

OPEN: `entity.schema.json` was not supplied. The key names `form` and `external_ids`, and whether `lang` and `dir` sit per record or per name form, need the schema.

**`provenance`**, id `<coll>/~prov/<local>`: field table in section 3.

**`range`**, id `<coll>/~range/<local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"range"` |
| `label` | s | yes | no | |
| `type` | s | yes | no | `chapter`, `section`, `hymn`, `plate`, `volume` or `other` |
| `first`, `last` | s | yes | no | RG1 |
| `parent` | s | yes | yes | a range local |
| `lang`, `dir` | s | yes | yes | of `label` |

**`file`**, id `<coll>/~file/<local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"file"` |
| `path` | s | yes | no | relative package path; never a server key |
| `sha3_384` | s | yes | no | over the stored bytes |
| `bytes` | i | yes | no | |

(proposed by the sealer owner, not yet implemented) `<local>` is `path`, byte for byte: the id MUST equal `<coll>/~file/` + `path`. `path` MUST match I-f and MUST be one of `book.json`, `recipes.log`, `images.json`, `attachments.json`, `ipfs/cids.json`, `search/embeddings-manifest.json`, `search/chunks.public.jsonl`. A gated split is a commitment with no id (DF2); its hidden sealed form follows the same rule.

**`blob`**, id `<coll>/~blob/<local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"blob"` |
| `media_type` | s | yes | no | AT2 |
| `bytes` | i | yes | no | |
| `sha3_384` | s | yes | no | plain SHA3-384 of the stored bytes |
| `role` | s | yes | no | AT1 |
| `description` | s | yes | no | AT1 |
| `licence` | s | yes | no | |
| `source` | s | yes | no | |
| `anchors` | [s] | yes | yes | |
| `lang`, `dir` | s | yes | yes | of `description` |
| `text_exact` | b | yes | | AT4 |

**`aidx`** (per-anchor index), id `<coll>/~aidx/<anchor local>`

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"aidx"` |
| `anchor` | s | yes | no | the anchored piece id |
| `records` | [s] | yes | no | ids of the layer records anchored on it, in byte order |

- (proposed by the sealer owner, not yet implemented) One `aidx` piece is built for each public piece that at least one public layer record names in `anchors`. It lists the layer records anchored on that piece, so a resolver can list the corrections and withdrawals on a cited piece without re-hashing the line. `records` is never empty, in strictly ascending byte order, public records only. No gated `aidx` is built (DF4). An `aidx` piece is never an anchor. The checker recomputes every `aidx`; a missing, extra or different one FAILS.
- (proposed by the sealer owner, not yet implemented) The local of an `aidx` id is the anchor id with `<coll>/` removed (for example `0016` or `0016/t03`). When the anchor is itself a `~` piece the local is `x` followed by the first 32 hex characters of `H(ASCII bytes of the anchor id)`, computed with no tag (an untagged use, noted for tag table 1.4). The two forms cannot collide (one starts with a digit).

### 1.7 Manifest `seal/manifest.json` (rules M)
```
{"format":"ibf-manifest/2","collection","release","count",
 "public":[{"id","h"}, ...],
 "gated":["<g or decoy>", ...]}
```
- **M1.** `public` lists every public piece of every kind the package holds, once, sorted by id in byte order.
- **M2.** Public ids are strictly ascending. A duplicate id FAILS.
- **M3.** `gated` lists commitments and decoys, sorted by hex string. All tree leaves are distinct. `count` is the number of public entries plus gated entries.
- **M4.** `manifest_hash = H("IBF_MANIFEST_v2" || JCS(manifest))`.
- **M5.** Tree leaf order is every `h` in `public` order, then every entry of `gated`. Tree leaf indexes `0 .. public_count-1` are public (ED5).
- OPEN: `seal-manifest/2` schema was not supplied. The layout above is the /1 layout with the format string changed.

### 1.8 The tree: Merkle v2 (unchanged)
All hashes are SHA3-384 over ASCII text. `x` and `y` are 96-character lowercase hex strings used as text, not decoded to bytes. `||` is concatenation.

```
leaf_hash(x)   = H("IBF_LEAF_v2" || x)
node_hash(x,y) = H("IBF_NODE_v2" || x || y)
empty          = H("IBF_EMPTY_v2")
subtree(list): if one hash, return it;
               k = the largest power of two with k < n (n = length of the list);
               return node_hash(subtree(first k), subtree(the rest))
plain_root     = empty if there are no leaves, else subtree([leaf_hash(l) for each leaf l])
release_root   = H("IBF_ROOT_v2" || decimal(count) || ":" || plain_root)
```
`decimal(count)` is ASCII decimal with no leading zeros. `plain_root` enters as its 96 hex characters.

**Shape for odd counts.** No node is duplicated and no leaf is promoted by copying. Writing `Li` for `leaf_hash` of leaf i and `N` for `node_hash`:
- n = 1: `L0`.
- n = 2: `N(L0, L1)`.
- n = 3: `N(N(L0,L1), L2)`.
- n = 5: `N(N(N(L0,L1),N(L2,L3)), L4)`.
- n = 9: `N(subtree(L0..L7), L8)`.

**Shape for ranges (support).**
- Let `lo..=hi` be the widened range: the run plus its `before` and `after` neighbours where they exist.
- Recurse over the same split.
- A node with no leaf in `lo..=hi` emits its hash and is not descended.
- A single leaf in range emits nothing.
- Hashes are emitted left to right. An outside single leaf emits its `leaf_hash`.
- Example: n = 9, run 3..4, widened 2..5. Support is `[N(L0,L1), N(L6,L7), L8]`.

### 1.9 Limits (rules LM)
Every cap is stated here once. Other sections refer to LM.

| Id | Cap |
|---|---|
| LM1 | A file other than a blob or the manifest: 20,971,520 bytes. `seal/manifest.json`: 67,108,864 bytes. Package total: 2,147,483,648 bytes. 100,000 files. |
| LM2 | Blob size by class: T 20,971,520 bytes; A 134,217,728 bytes; V 536,870,912 bytes. All blobs together: 1,610,612,736 bytes. At most 5,000 blobs. |
| LM3 | `description` and each untrusted string returned by a server: 2,000 code points (the unit is proposed, see section 11). Search query: 500 characters. `read`: 200 lines or one leaf. |
| LM4 | JSON depth 32. Integer token 16 digits. One JSON Lines record 1,048,576 bytes. Layer `value` 16,384 bytes of JCS. Decimal string 20 characters. `<local>` 96 characters. |
| LM5 | Key history 64 keys. Proof bundle 2 MB. `support` at most 2 x 53 hashes per run edge. Range `parent` chain at most 8 ranges, counting the range itself, and acyclic. Decoys `max(16, public_count)`. `count` at most 2^53 - 1. |
| LM6 | Image (blob or leaf): 16,384 pixels per side, 50 megapixels, 268,435,456 decoded bytes, read from headers. JPEG: 4 components, 16 scans. |
| LM7 | Inflate output: the exact expected size; where none is known, 64 MiB and ratio 100:1. Inflate is streamed. |
| LM8 | MP4: box depth 10; 100,000 boxes; 2 tracks; 1,000,000 samples per track. WebM: depth 8; 1,000,000 elements; ID length 4; size length 8. Ogg: one logical stream; comment header 16 KiB. FLAC: 16 metadata blocks, 64 KiB of metadata. Audio or video duration: declared equals counted, at most 4 hours. |

The image cap is 50 megapixels (50,000,000 pixels, width times height), as the checker walkers apply it (`media.mjs`). OPEN: the byte count of "2 MB" is not given (sealer owner).

---
## 2. Derived files (rules DF)
- **DF1.** Each file below is sealed as a `file` piece. A change to any of them changes the root.
  - `book.json`
  - `search/chunks.*.jsonl`
  - `search/embeddings-manifest.json`
  - `recipes.log`
  - `ipfs/cids.json`
  - `images.json`
  - `attachments.json`
- **DF2.** Each derived file is split by visibility (for example `search/chunks.public.jsonl` and `search/chunks.gated.jsonl`). Only the public split is a public `file` piece. A gated split is a commitment.
- **DF3.** There is one root per release. A public export ships only public content. It verifies the public region plus the commitments as listed in the manifest.
- **DF4.** A public derived file names, counts, hashes or describes no non-public item.
- **DF5.** A hash of gated content in `recipes.log` or in provenance is salted. (proposed by the sealer owner, not yet implemented) Public data never carries a hash of gated content: in a public record or split a hash field that would refer to gated content MUST be `""` (`input_hash`, `output_hash`, `before_h`, and the hashes in `recipes.log`; `after_h` is always a public `h`). A non-public record refers to a gated piece by its PV-H2 commitment. An unsalted hash of gated bytes MUST NOT appear in any sealed public piece.
- **DF6.** Vectors (the embeddings file) are not sealed. The embeddings manifest, which names the chunk hash and the model, is.
- **DF7.** A sealed /2 package holds no file that this specification does not name. `book.json.files` adds none.
- **DF8.** `book.json` is sealed whole as a `file` piece. OPEN: the earlier draft promised a list of unsealed `book.json` fields with reasons. That list is missing, as is the answer to how `book.json` differs per audience.

## 3. Provenance (rules PR)
File `provenance/provenance.jsonl`, one record per line. It answers who, when, from what source, with what tool, and what changed. Sealed form:

| Field | Type | Req | Empty | Notes |
|---|---|---|---|---|
| `id`, `kind` | s | yes | no | kind `"provenance"` |
| `anchors` | [s] | yes | no | a leaf id covers the leaf and all its lines |
| `source` | {} | yes | no | `{"ref": s (non-empty), "page": s, "scan_sha256": s (64 hex or "")}` |
| `steps` | [{}] | yes | no | see below |
| `changes` | [{}] | yes | yes | each `{"anchor": s, "before_h": s (96 hex or ""), "after_h": s (96 hex)}` |
| `how_sure` | s | yes | no | |
| `visibility` | s | yes | no | |

Step object:
- `time`: RFC 3339 UTC.
- `action`: `scan`, `ocr`, `typed`, `proofread`, `correct`, `translate`, `import`, `check` or `seal`.
- `actor`: `{"kind": "human|machine|ai", "name", "tool", "tool_version"}`.
- `recipe`, `input_hash`, `output_hash`, `note`: strings. The two hashes are 96 hex or `""`.

Rules:
- **PR1.** Steps are in time order. A step with `action` `ocr`, `translate` or `correct` by an actor of kind `ai` or `machine` MUST carry a `recipe` found in `recipes.log`.
- **PR2.** `before_h` and `after_h` are piece hashes. `before_h` in edition N+1 SHOULD equal the `h` the piece had in edition N.
- **PR3.** There is one record per leaf, not per line, unless a line has its own history.
- **PR4.** A book SHOULD cover every leaf with a provenance record. The checker reports uncovered leaves as a NOTE. A leaf covered by a record counts all lines under it as covered.
- **PR5.** Informative mapping to W3C PROV, not yet checked by a person: record = Activity set; `source` = Entity; `actor` = Agent; `changes` = wasDerivedFrom.
- **MD3.** `actor.name` and `checked_by` MAY be a pseudonym or a role. A real name needs the person's consent before sealing.
- **PR6.** A provenance record for a blob follows the same form.

## 4. Editions (rules ED, KY, RX)

### 4.1 Release payload
**ED1.** `seal/release.json`:
```
{"format":"ibf-release/2","publisher","collection","release",
 "edition_id","release_number","count","public_count",
 "release_root","manifest_hash","prev_release_root","history_hash","changes_hash",
 "key_id","recovery_key_hash","profile","sig_alg":"ML-DSA-87","text_basis",
 "embeddings_manifest_hash","media_ruleset","unicode_version":"16.0","signed_at",
 "rights_claim":{"claimant","basis","asserted_at"}}
```
- All fields are always present.
- `release_digest = H("IBF_RELEASE_v2" || JCS(payload))`.
- Signature: pure ML-DSA.Sign (FIPS 204), ctx = ASCII `ibf-release-v2`, M = the 48 digest bytes.
- `seal/release.sig` is 9254 lowercase hex characters and one newline.
- Inside a proof bundle `release_sig` is 9254 lowercase hex, no newline.
- A signer signs deterministically by default; hedged signing is optional. A verifier MUST accept any valid ML-DSA-87 signature.

Field rules:
- **ED2.** `edition_id` MUST equal `<collection>.r<release_number>`.
- **ED3.** `prev_release_root` MUST be `""` when `release_number` is 1. Otherwise it MUST be the previous release's root.
- **ED4.** `key_id` MUST equal the fingerprint of the signing key (SHA3-384 of the raw public key). `profile` and `text_basis` MUST equal `book.json` and the sealed `book` piece.
- **ED5.** `public_count` is the number of public tree leaves, of all kinds. `public_count <= count`.
- **ED5a.** `media_ruleset` names the version of the section 8b rule set that the sealer's K19 pass used.
  - A sealer MUST refuse to sign without a K19 pass.
  - A checker judges each blob against the sealed rule-set version. It separately reports "fails current rule set" when a newer set would refuse the blob.
  - Signature validity and media conformance are two results.
  - (proposed by the sealer owner, not yet implemented) The identifier is `ibf-media/1`. `media_ruleset` is never `""`, also when the package has no blobs, and MUST match `^ibf-media/[1-9][0-9]*$`; any other shape FAILS K18. A well-formed version the checker does not implement is a K19 FAIL (W7), not UNKNOWN VERSION.
- **ED5b.** `recovery_key_hash` is `""`, or the fingerprint of a pre-committed recovery key. It may be set only in release 1 and MUST then repeat unchanged (KY6).
- **ED5c.** `signed_at` is the signing time as claimed by the signer (GV3).
- **ED6 Anchor.** The time anchor is not in the payload; that would be circular.
  - It is an unsigned sidecar `seal/anchor/<edition_id>.<scheme>`. `<scheme>` is `ots`, `rfc3161` or `log`.
  - It holds a proof that `release_digest` existed at a time.
  - A checker reports `anchored: verified | present-not-checked | none`.
  - GV2: an anchor is required for every /2 release. A checker reports a missing anchor as a FAIL of the release rule in K18 for /2 seals (the checker owner to implement; today it echoes the status).
  - Decided 19 Dec (Rob): `ots` (OpenTimestamps) is supported first, and RME posts the stamps. `rfc3161` and `log` are listed but not checked. Sealer (19 Dec): it takes `seal/anchor/<edition_id>.ots` by an import flag; a /2 release with no `.ots` FAILs; an `.ots` not yet in a Bitcoin block is PENDING.

### 4.2 Keys and time (rules KY)
- **KY1.** `seal/publisher-key.json`, rotation, revocation records, fingerprints and trust (trusted history, key pin) are as SEALING section 9.
  - A revocation record is signed by the revoked key, by any later key in the history, or by the recovery key (KY6).
  - When a reader holds a trusted history, the package's history must be equal to it or an older prefix of it. The prefix test compares fingerprint, key, `valid_from` and endorsement only.
- **KY2.** A release or edition record is valid only if `valid_from(signer) <= signed_at < valid_from(successor)`. `rights_claim.asserted_at` is the time of the rights claim. It is never used for key validity.
- **KY3.** A release or edition record whose `signed_at` is at or after its key's `revoked_at` is refused.
- **KY4.** `signed_at` is the signer's own claim.
  - After a key's revocation, a release without a verified anchor earlier than `revoked_at` reports NOT PROVEN, with the reason.
  - So an unanchored seal is checkable until the signer's revocation, and an anchored one beyond it.
  - A `revoked_at` in the future is a malformed history: the checker WARNs and trust stays NOT PROVEN.
- **KY5.** A signer whose key is lost and who has no recovery key cannot issue editions, revocations or redactions. Such an orphaned collection stays verifiable but frozen.
- **KY6.** A recovery key is optional. It may sign only a revocation and the endorsement of one new key.

### 4.3 History and change list
**ED7.** `seal/history.json`:
```
{"format":"ibf-history/1","collection",
 "entries":[{"release_number","edition_id","seal_version","release_root","release_digest",
             "prev_edition_records_hash","prev_redaction_log_hash"}, ...]}
```
- `history_hash = H("IBF_HISTORY_v1" || JCS(history))`.
- Entries are numbered 1..N without gaps. Every entry carries every field. `seal_version` is 1 or 2.
- The last entry is this release, so it is always `seal_version` 2. Its `release_digest` is `""`, because the digest includes `history_hash`.
- Entries 1..N-1 carry their digest. Entry N-1's `release_root` equals `prev_release_root`.
- `prev_edition_records_hash` in entry k commits the set of edition records of release k-1 (ED13). `prev_redaction_log_hash` commits that release's redaction log (RX2). Both are `""` in entry 1 or when the set is empty.
- (proposed by the sealer owner, not yet implemented) `prev_edition_records_hash` = `H("IBF_EDSET_v1" || JCS([e_1..e_m]))`, where each `e_i` is the `edition_hash` of one edition record of release k-1 that exists when release k is signed, sorted ascending as hex strings, no duplicates; `""` when m = 0 and in entry 1. `prev_redaction_log_hash` is the `entry_hash` (RX2) of the last entry of the k-1 redaction log when release k is signed, `""` if none. A checker recomputes the first when it holds the records; the second MUST equal the `entry_hash` of some entry in the current log. For a /1 predecessor release, ALL of its `ibf-edition/1` records are included (they have no `signed_at`, so no date filter applies). The `signed_at`-earlier filter applies only to /2 records. The rule is never SKIP: an omitted record would let a later release hide that it existed.
- **Extension rule.** A reader that holds an older history MUST refuse a new one that is not an extension of it. Extension means: for every old entry i, `release_number`, `edition_id` and `release_root` are equal, and `release_digest` is equal if the old entry had one.
- **Roll-back.**
  - A source that offers as CURRENT a release with a lower N than one the reader has seen is refused.
  - The same N with a different root is a fork and is refused.
  - A release fetched by explicit edition id is accepted and labelled superseded.
- The fork-witness limit is TM3.

**ED8.** Change list `seal/changes/<edition_id>.json`. It is required when `release_number` is above 1; `changes_hash` is `""` for release 1.
```
{"format":"ibf-changes/1","edition_id","from_edition_id","from_release_root",
 "change_class":"reseal-only|minor-correction|significant","reseal_of":"<old release_root or ''>",
 "added":[id,...],"withdrawn":[id,...],"changed":[{"id","old_h","new_h"},...]}
```
- `changes_hash = H("IBF_CHANGES_v1" || JCS(record))`.
- Lists are in byte order and hold public piece ids only. Changes to gated pieces are not visible.
- Reasons live in provenance and correction records.
- There is no `removed` list. A public piece is never deleted and MUST NOT be moved to the gated region in a later edition.
- `added`: public ids in this manifest that are not in the previous one.
- `changed`: ids in both manifests with different `h`.
- `withdrawn`: the ids anchored by a public `withdrawal` layer record that is in `added`.
- `change_class` is the publisher's claim.
- `reseal-only` means a reseal under a new seal version with unchanged sealed fields; `reseal_of` then holds the old root. It is checkable by the reseal test: for every entry of the old manifest, the old-version sealed form rebuilt from this package hashes to the old `h`.
- Adding a translation layer to an existing collection is `significant`.

**ED9 Withdrawal.**
- A withdrawal is a layer record with `rkind: "withdrawal"`, anchored on the piece. It is never a field.
- Withdrawn is not removed: the withdrawn piece stays in the manifest with its sealed form unchanged.
- An offline proof of an older edition cannot show a later withdrawal. Only a resolver that holds later editions can (RS3).
- OPEN: the `value` shape of a withdrawal record is not decided in the inputs.

**ED10.** A correction never edits an old edition; it makes a new one. Old editions stay resolvable and citable, subject to RX5 and KY4. Their payload, signature and key history are kept for as long as anything cites them. The keeper is the publisher plus any deposit body (GV5).

### 4.4 Redaction (rules RX; GV4 applies)
- **RX1.** A piece or blob MAY be redacted after sealing. The publisher deletes its content and keeps `{id, h, redacted_at, reason_code}`. Root and edition id do not change.
- **RX2.** Redactions live in `seal/redactions/<edition_id>.json`.
  - The log is append-only. Each entry carries the hash of the previous entry.
  - It is signed with context `ibf-redaction-v1` by a key valid at `redacted_at` (KY2, KY3).
  - It is committed by the next history entry (ED7).
  - (proposed by the sealer owner, not yet implemented) Log file `seal/redactions/<edition_id>.json`: `{"format":"ibf-redactions/1","collection","edition_id","entries":[{"seq","edition_id","id","h","redacted_at","reason_code","key_id","prev_entry_hash","sig"}]}`. `body` is the entry without `sig`; `entry_hash = H("IBF_REDACTION_v1" || JCS(body))`; `sig` is pure ML-DSA-87, ctx `ibf-redaction-v1`, M = the 48 bytes of `entry_hash`, 9254 lowercase hex. A log FAILS unless: `seq` runs 1..n; `prev_entry_hash` is `""` at 1, else the previous `entry_hash`; each entry's `edition_id` equals the file's; `{id, h}` is an entry of `public` in that edition's manifest and no `id` repeats; `redacted_at` never decreases; `key_id` is in the key history, the signature verifies, and KY2 and KY3 hold with `redacted_at` in place of `signed_at`. `reason_code` matches `^[a-z]+(-[a-z]+)*$`, at most 32 characters. OPEN (owner Rob): the allowed `reason_code` values and any bound on entries. The checker owner assigns a K id to this rule.
- **RX3 Cascade.** A redaction MUST also redact, whole, every public `file` piece, leaf image and blob whose bytes contain the redacted content. A checker cannot test this; it is the publisher's duty.
- **RX4.** A checker treats a redacted piece as present-by-hash and reports PASS-REDACTED with `n of public_count`. A reader MUST show that status on the title screen. A resolver returns the redaction notice instead of the content.
- **RX5.** Limits, stated plainly:
  - a pin cannot be recalled;
  - the unsalted hash of a short, guessable line still lets anyone confirm a guess;
  - copies already made are not affected.
- **RX6.** For the ISBN, a legal redaction needs a new edition and a new ISBN (ED14 item 7, decided 19 Dec).

### 4.5 Edition record, ISBN, DOI, translation
**ED13.** `seal/editions/<edition_id>[.<form>.<audience>].json`, with its `.sig` beside it:
```
{"format":"ibf-edition/2","collection","publisher","edition","edition_id",
 "form":"bundle|epub|pdf","audience","sealed_release","release_digest",
 "product_sha3_384","product_bytes","isbn","doi","deposit_receipt","signed_at","key_id"}
```
- The format string is `ibf-edition/2` (section 1.4).
- `form: "bundle"` means the package archive (P8).
- Hash and signature are as SEALING section 8, with the v2 tag and context.
- An edition record names exactly one product.
- There is at most one record per (release, form, audience). A second is refused.
- `product_sha3_384` and `product_bytes` are REQUIRED for every form other than `bundle`, and for `bundle` when `isbn` is set. Otherwise they are `""` and 0.
- `deposit_receipt` is `""` until a receipt exists (GV5).
- (proposed by the sealer owner, not yet implemented) For /2 the name is always `seal/editions/<edition_id>.<form>.<audience>.json`, with `.sig` (9254 lowercase hex and one newline) beside it; the short name `<edition_id>.json` is /1 only. Name regex: `^([a-z0-9]+(?:-[a-z0-9]+)*\.r[1-9][0-9]{0,3})\.(bundle|epub|pdf)\.([a-z0-9]+(?:-[a-z0-9]+)*)\.(json|sig)$`; groups 1 to 3 MUST equal the record's `edition_id`, `form` and `audience`. `audience` matches `^[a-z0-9]+(-[a-z0-9]+)*$`, at most 32 characters. OPEN (owner Rob): the allowed `audience` values.

**ED14 ISBN.** The wording is from ISBN-RECONCILED.md only. No agency text is claimed as read.
1. The publisher brings their own ISBN from their national agency. It is recorded as publisher-asserted in the edition record. Only the format is validated: 13 digits, prefix 978 or 979, and the check digit. This specification never issues, sells, holds or transfers an ISBN.
2. The ISBN is not under the release root. It is signed in a separate edition record. No surface may say the ISBN is part of the seal.
3. A new ISBN is used by default for each edition id.
4. Reuse is allowed only when `change_class` is `reseal-only` and the reseal test passes (ED8). A checker emits WARN when an ISBN is reused with any added or changed piece. A checker refuses an ISBN already recorded for a different release of the same signer unless the class permits it.
5. One ISBN names one product: edition id + form + audience + product hash.
   - Several ISBNs may share an edition id.
   - No ISBN is shared between products.
   - An EPUB or PDF of the same text is a different product and needs its own ISBN.
   - Exports for different audiences need different ISBNs.
6. A translation offered as its own product takes a new ISBN.
7. Redaction and the ISBN (decided 19 Dec, Rob): a legal redaction makes a NEW edition with a NEW ISBN. The redacted text is never offered under the old ISBN again.
   - The old edition keeps its record and stays resolvable (ED10), but its edition record is re-signed to show that it was withdrawn and which edition replaces it. (field names confirmed by the sealer owner 19 Dec: `withdrawn: true`, `withdrawn_at`, `withdrawn_reason_code`, `superseded_by` = the new edition id.)
   - A reader that shows the old ISBN MUST also show the withdrawal and the replacing edition.
   - A checker emits WARN when it opens a withdrawn edition.
   - ISBN-RECONCILED section 3 still lists the agency texts not yet read.
8. An ISBN appears only with a `sealed_release`. It is never presented for a live site or unsealed content.
9. Public wording is "records your ISBN".

**ED15 DOI.** `doi` is publisher-asserted and `""` if none.
- One DOI names one edition id, never a work or a collection.
- Its landing page MUST stay up as a tombstone after withdrawal or redaction.
- OPEN: whether an ISBN is required for a DOI registration, and any mapping from a DOI to an `ibf:` citation.

**ED16 Translation.** A translation offered alone is a new collection whose `book` piece carries `translation_of`.

## 5. Ranges (rules RG)
A `range` piece (section 1.6) gives a named run a sealed identity.

- **RG1.** `first` and `last` MUST be public pieces of the release, with `first <= last` in byte order. The range is everything from `first` through `last`, plus all pieces under `last` if `last` is a leaf id.
- **RG2.** Ranges of one `type` MUST NOT overlap unless one names the other as `parent`. Only a direct parent counts, not a grandparent. A leaf `last` takes in every line under it, so a line-run range inside that leaf overlaps it. `first` and `last` are tested against public page and line ids only; a range cannot start or end on a `~` piece.
- **RG3.** A range is cited as `@local` (CT2) and proven as in PF8.
- **RG4.** The label is the publisher's name for the run. Sealing it does not prove it is right.
- **RG5.** Existing `sections` layers stay as layers. A publisher MAY also seal the same boundaries as ranges.
- **RG6.** A book with no pages at all is a later profile.

## 6. Proofs, public count, citations (rules PF, PC, CT)

### 6.1 Proof
**PF1.** There is one proof format per seal version.
- A proof over an `ibf-release/1` seal has format `ibf-proof/2`. A proof over `ibf-release/2` has format `ibf-proof/3`, identical except for the format string and the piece tag.
- `ibf-proof/1` is accepted only for /1 seals and is reported with "position not proven".
- The proof bundle for /2 is `ibf-bundle/2` (PF9).

```
{"format":"ibf-proof/3","collection","release",
 "selector":{"prefix":"<id>"} | {"range":["<first id>","<last id>"]},
 "leaf_count":n,"run_start":i,
 "before":null | {"piece":{...}},
 "pieces":[{sealed form},...],
 "after":null | {"piece":{...}} | {"hidden":"<96 hex>"},
 "support":["<96 hex>",...],"release_root":"<96 hex>"}
```
All of PF2 to PF8 must hold, or the proof FAILS.

- **PF2.** `collection` and `release` equal the signed payload's. `leaf_count` MUST equal the payload `count`. `release_root` MUST equal the payload's. The verifier takes the root only from the payload it verified, never from the proof.
- **PF3.** A single-piece proof is a run of length 1 with both neighbours.
- **PF4.** Every run index MUST be below `public_count`.
- **PF5.** `before` is null if and only if `run_start` is 0, and is otherwise a named piece. `after` is null if and only if the run ends at the last tree leaf.
- **PF6.** Every piece hashes to its leaf (PV-H1). The ids of `before`, the run and `after` ascend strictly in byte order. The tree is rebuilt as in section 1.8, using every `support` hash, with none left over. The bound root equals the signed root.
- **PF7 Completeness.**
  - For `{"prefix": p}`: every run piece is `p` or under `p/`, and neither neighbour is.
  - For `{"range":[a,b]}`: the run starts at `a`. With `b` a leaf id, the run ends with the last piece equal to or under `b`, and `after` is not under `b`. Otherwise the run ends at `b`.
- **PF8.** For a named range the bundle also carries a proof of the `range` piece. The run's selector MUST equal `{"range":[first,last]}` of that piece.

### 6.2 Public count (rules PC)
- **PC1.** A hidden `after` at tree index `i` is acceptable only if `i >= public_count`. It is then proven non-public and the run's end is proven complete: the checker reports COMPLETE.
- **PC2.** A hidden neighbour at `i < public_count` FAILS. A public piece cannot be hidden.
- **PC3.** `public_count` shows how many public leaves there are, which is public anyway. It does not show how many gated pieces there are, up to the decoy bound.
- **PC4.** For a /1 seal the old behaviour stays: PARTIAL ("end not proven") on a hidden tail.
- **PC5.** COMPLETE means complete if the manifest is sorted. A checker without the manifest adds `order NOT audited`. A full verify audits the order.

### 6.3 Citation (rules CT)
**CT1.** Grammar:
```
citation = "ibf:" edition_id [ "~" digest ] "/" locator [ "!" check ]
digest   = 32 lowercase hex            first 32 hex of release_digest
locator  = leaf | leaf ":" leaf | leaf "/" local | leaf "/" local ":" local
         | "@" range-local | "~" kind "/" piece-local
check    = 10 lowercase hex
```
- `leaf` and `local` are as I-c and I-d. `range-local` and `piece-local` are as I-f.
- A string with no edition id is not a citation. A resolver calls it "unpinned".
- An uppercase digest, a wrong width, or a first greater than last is rejected.
- A line range has both ends in one leaf and one zone.
- OPEN: whether `a:a` is accepted is not settled by the inputs.

**CT2 Locator to selector.**

| Locator | Selector |
|---|---|
| page | prefix `<coll>/<leaf>` |
| line | range [id, id] |
| line range | range [a, b] |
| page range | range [`<coll>/<leaf1>`, `<coll>/<leaf2>`] |
| `@local` | range [first, last] of the range piece (PF8) |
| `~kind/local` | range [id, id] |

- **CT3.** A checker MUST take the citation as input and derive the expected selector. It FAILS unless the proof's `selector` equals it and the signed payload's `edition_id` equals the citation's. The result prints edition id, selector and signer fingerprint. For a /1 seal the bundle carries the signed edition record, whose `sealed_release` equals the root.
- **CT4.** An edition id is not globally unique, because any signer can seal any collection id.
  - A result with no pinned signer prints "signer not pinned: this id is not unique".
  - A citation for scholarly use SHOULD carry the digest.
  - A resolver that holds one collection id under more than one signer MUST disambiguate by signer fingerprint.
- **CT5.** `check` is the first 10 hex characters of `H("IBF_CITE_v1" || input)`.
  - Input: the ASCII bytes from `i` of `ibf:` through the character before `!`.
  - Any party that parses a citation MUST reject a wrong check.
  - The check catches typing mistakes and binds no content. A citation without a check is valid.
- **CT6.** If a digest is present, a checker MUST compare it with the signed `release_digest`. A mismatch FAILS.

### 6.4 Proof bundle
**PF9.**
```
{"format":"ibf-bundle/2","proof":{ibf-proof/3},"release":{payload},"release_sig":"<9254 hex>",
 "publisher_key":{publisher-key.json},
 "edition":{record} (optional),"edition_sig":"<hex>" (optional, with edition),
 "range_proof":{ibf-proof/3 of the range piece} (required for an @local citation)}
```
- These are all the fields. The key name `range_proof` is proposed.
- A checker verifies the payload shape, the digest and the signature under the key history. It then checks the proof (PF2 to PF8) and then the citation (CT3).
- Without a key pin or a trusted key history the result is NOT PROVEN.
- A proof piece is matched against its sealed form (PV9).

## 7. Content ids and pinning (rules CID)
- **CID1.** `ipfs/cids.json` is a derived `file` piece (DF1). Each entry is `{id, of, cid, tree_cid, import_params}`. OPEN: how `tree_cid` and `import_params` are built is not in this file; the checker tests their shape only.
  - `cid` is CIDv1, base32, codec `raw`, multihash sha3-384.
  - It lists public items only.
  - There is no `folder_cid`. The folder CID goes in a detached, signed `ipfs/pin-record.json`.
  - A blob's entry is `of: "file"`.
- **CID2.** A matcher MUST re-hash fetched bytes and never trust a gateway. Blob CIDs MUST NOT be linked through third-party gateways. A gateway is not bound by SV3 and may serve a text blob as active content.
- **CID3.**
  - Commitments in `seal/manifest.json` MAY be pinned.
  - Salts, grant files, gated content, key files, vectors and `seal.new/` MUST NOT be pinned.
  - A pin is a publication and cannot be taken back.
- **CID4.** Before a pin the tool MUST do all of the following.
  - Pass K11 and K19.
  - Check that every blob `licence` is non-empty and not `unknown`.
  - Show the file list and total bytes.
  - Warn that gateways may serve text blobs as HTML.
  - Record a decision by the party named in `rights_claim.claimant`, and print "rights: claimed by signer, not verified".
- **CID5.** A grant discloses a piece provably and for good; the tool MUST say so.
- **CID6.** Nothing is pinned by this specification.

## 8. Attachments: blobs (rules AT)
A blob is a file that is not a page image or a line. The index `attachments.json` maps `<local>` to `{file, media_type, role, description, licence, source, visibility, anchors, lang, dir, text_exact}`. The sealed form is in section 1.6.

- **AT1.** `role` is one of `audio`, `video`, `table`, `figure`, `data`, `other`. `description` is the text shown in place of the blob. It MUST be non-empty and CH1-clean.
- **AT2.** The media type MUST be in the allow-table below, matched byte for byte with no parameters. The file is `attachments/<local>.<ext>`, with the extension fixed by the media type.
- **AT3.** Each type belongs to a conformance class. A checker declares the classes it implements.
  - A blob whose class or walker the checker does not implement is never PASS and never NOTE.
  - Its rule result is FAIL (W7).
  - A hosted checker reports the package as INCOMPLETE (AT9).

| Media type | Class | Walker status in rev 2 |
|---|---|---|
| `application/json`, `text/csv`, `text/tab-separated-values` | T | rules AT4 |
| `image/png`, `image/webp`, `image/jpeg` | T | OPEN (section 8b): FAILS until its table exists |
| `audio/wav`, `audio/flac`, `audio/ogg` (Opus only) | A | section 8b |
| `video/webm` | V | section 8b; SHOULD be preferred |
| `video/mp4` | V | section 8b |

- Not in v0.3:
  - `model/gltf-binary` (class M is dropped);
  - `application/pdf` (class D is a reserved name that no checker may claim);
  - `audio/mpeg`;
  - Vorbis.
- Refused always: `image/svg+xml`, `text/html`, `application/javascript`, archives, office formats, `application/octet-stream`.
- New types come only through GV6.
- File extension per media type (from the checker, `blobs2.mjs`; not yet reviewed by the spec owner): JSON `.json`, CSV `.csv`, TSV `.tsv`, PNG `.png`, WebP `.webp`, JPEG `.jpg`, WAV `.wav`, FLAC `.flac`, Ogg Opus `.ogg`, WebM `.webm`, MP4 `.mp4`. A blob file is `attachments/<local>.<ext>` and the extension MUST match its media type.

- **AT4 Text types.**
  - UTF-8 only, NFC, CH1-clean. LF is allowed and CR is refused. TAB is allowed only as the TSV separator.
  - CSV follows RFC 4180 with these changes: rows end in LF (not CRLF), and a quoted cell may not hold a newline.
  - After unquoting and trimming, no cell may begin with `=`, `+`, `-` or `@` unless the whole cell is a number.
  - No file or cell may begin with `<`.
  - JSON parses strictly: no duplicate keys, and depth as LM4.
  - A source table that is not NFC may be attached only with `role: data` and `text_exact: true`. A reader MUST NOT show its bytes inline; it shows `description`.
  - A number in a JSON blob MUST be a plain integer: no fraction, no exponent, no `-0`, no leading zero, at most 16 digits, within plus or minus 2^53 - 1. A JSON blob holding any other number FAILS (checker: `strictjson.mjs`). OPEN: string-length limits inside JSON blobs are not set (owner Rob).
- **AT5 Never run.** A reader MUST NOT execute a blob, auto-play it, or render video inline without the person asking. It shows `description` and a download or a sandboxed viewer. A reader SHOULD treat image blobs the same way.
- **AT6 Linking.** A blob is tied to text by `anchors` and by a layer record with `rkind: "attachment-link"` and `value: {"blob": "<local>"}`. Visibility follows v0.2 Y9.
- **AT7.** A non-public blob is a commitment (PV-H2). Its file is not in a public export and MUST NOT be pinned.
- **AT8.** The hash of a blob is the plain SHA3-384 of its stored bytes. It proves "these exact bytes" and nothing about the content.
- **AT9 INCOMPLETE.**
  - A hosted checker (a Worker or the browser) MUST NOT claim to check a blob of class A or V.
  - It verifies the manifest, proofs and signature. It reports INCOMPLETE (n blobs not checked) and says "verify this blob offline".
  - Chunked in-browser hashing MAY be offered only after it is tested.
- **AT10 Streaming.** A sealer or checker MUST hash a blob in blocks and never hold a whole blob in memory. It MUST hash and walk in the same single read.
- **AT11 Archive entries.** Inside a package archive a blob entry MUST be stored (uncompressed). The archive MUST have no duplicate names, no data descriptors and no zip64, and local headers MUST equal the central directory. The path rules of SEALING section 11 apply to folders as well as zips.

### 8b. Media walkers (rules W)
**Promise wording.** A "structure checked" result means three things.
1. Container structure accounted: every structural unit was named by the allow-list for the declared type.
2. Payload regions listed per format are not inspected.
3. The file contained only the allow-listed fields in the table for its format.

It does not mean the file is safe to decode, that no data is hidden in codec streams or pixels, that all players show the same thing, or that the content cannot identify its author. Polyglots are not excluded: a file can pass and still be valid as another format.

The result records checker name, version, `media_ruleset` and blob hash. The label is "structure checked".

- **W1 Allow-list.** Every structural unit (box, chunk, marker, element, frame, page) MUST be named in the format's table. An unknown one FAILS the blob.
- **W2 Container accounted.** The logical end is the end of the file. There are no trailing bytes and no bytes between units. All padding is zero. A light framing parse of payload regions SHOULD be done: FLAC frame sync and CRC, inflating IDAT to the exact size, a JPEG marker scan.
- **W3.** No scripts, no remote references, no external data and no compressed metadata.
- **W4 Metadata.** Closed allow-list: any metadata unit not in the format's table FAILS. There is no review flag. Encoder settings, quantisation tables, sensor noise, voices, faces and backgrounds can still identify people or devices.
- **W5.** Declared sizes equal counted sizes. Caps are LM6 to LM8.
- **W6 Work bounds.**
  - Work is bounded by the LM counts and by bytes read.
  - There is no decode beyond the structure walk.
  - A time-out is an implementation abort reported as ERROR, never FAIL.
  - (proposed by the sealer owner, not yet implemented) A walker reads at most `2 x bytes + 65,536` bytes of a blob in total (`bytes` = sealed size; re-reads and seeks count). Exceeding the budget is ERROR (exit 2), never FAIL. No wall-clock limit is normative. OPEN: AT10 says "single read"; the second allowance covers back-references (WebM SeekHead and Cues, MP4 sample tables).
- **W7.** Unimplemented or OPEN table = FAIL.

**Per-format tables.** Anything not listed FAILS under W1.

| Format | Allowed | Refused explicitly | Not inspected |
|---|---|---|---|
| WAV | `fmt ` (PCM and float codes only), `data` | RF64; data size 0 or 0xFFFFFFFF; data length not a multiple of block-align | sample data |
| FLAC | STREAMINFO; one VORBIS_COMMENT with empty vendor and no comments; zero PADDING | every other block type | frames |
| Ogg | one Opus stream; OpusHead; OpusTags with empty vendor and no comments; page CRC verified | Vorbis; junk between pages; padding after the comments | packets |
| WebM | VP8 or VP9 with Opus; minimal-length EBML sizes; zero-length-free `Void` not allowed; `MuxingApp` and `WritingApp` empty or absent; `Tags` only as `SimpleTag` `DURATION` | unknown-size elements; laced blocks; `Attachments`; `Chapters`; `ContentEncodings`; linked segments; `DateUTC`; `SegmentUID`; `Title`; track `Name`; `ENCODER` tags | block payloads |
| MP4 | see the MP4 profile below | see the MP4 profile below | sample data beyond the NAL-type scan |
| PNG | Signature; `IHDR` first (13 bytes, valid colour type and bit depth, compression 0, filter 0, interlace 0); `PLTE` at most once, before `IDAT`, length a multiple of 3 and at most 768; `tRNS` before `IDAT`; `gAMA`, `sRGB`, `cHRM`, `pHYs`, `sBIT`; consecutive `IDAT`; empty `IEND` last. Every chunk CRC verified. The joined `IDAT` data inflates to exactly height x (1 + ceil(width x channels x depth / 8)) bytes. | every other chunk (`tEXt`, `zTXt`, `iTXt`, `tIME`, `eXIf`, `iCCP`, APNG chunks, `CgBI`); interlace; a palette image with no `PLTE`; bytes after `IEND` | pixel values |
| JPEG | SOI; APP0 only as the first segment, a 16-byte JFIF with no thumbnail; DQT; DHT; DRI; exactly one frame, SOF0 or SOF2, 8-bit, 1 to 4 components; at most 16 SOS scans; RST0 to RST7 inside scan data; EOI last. | every other marker (APP1 to APP15 incl. APP14 Adobe, COM, DNL, other SOF types); fill bytes; bytes between segments; bytes after EOI | entropy-coded data |
| WebP | `RIFF` size equal to the file size; chunks `VP8 `, `VP8L`, `VP8X`, `ALPH` only; `VP8X` first, 10 bytes, no flag but alpha; alpha flag agrees with `ALPH`; canvas size equals bitstream size; odd chunks padded with a zero byte | every other chunk (`EXIF`, `XMP `, `ICCP`, `ANIM`, `ANMF`) | bitstream after the frame header |

**MP4 profile.**
- Allowed:
  - `ftyp` major brand `isom`, `iso2` to `iso6`, `mp41` or `mp42`.
  - Non-fragmented; one H.264 video track and one AAC audio track.
  - Exactly one `stsd` entry per track.
  - Samples tile `mdat` exactly once, in order.
  - `elst` with at most one entry at rate 1.0. `media_time` is 0 for video. For audio it is the encoder delay only, at most 2112 samples.
  - Compressor name empty.
  - Handler names `VideoHandler` and `SoundHandler`.
  - `udta` only as an empty `meta` shell.
  - `tkhd` alternate_group 0 or 1.
  - A zero-filled `free` box.
  - Creation and modification times zero.
  - H.264 NAL types {1, 5, 7, 8, 9} only.
- Refused:
  - size-0 boxes; two `moov`; `cmov`; encryption;
  - disabled or alternate tracks;
  - text, metadata or timecode tracks;
  - non-self-contained `dref`;
  - zero-duration samples;
  - AAC DSE and FIL elements;
  - extra bytes in `avcC`.

**Open items for these tables.**
- WAV: one `fact` chunk of exactly 4 bytes is allowed. WAVE_FORMAT_EXTENSIBLE is allowed when the `fmt ` chunk is 40 bytes, the extension size is 22, the sub-format is the standard PCM or IEEE-float GUID and valid bits do not exceed container bits. An 18-byte `fmt ` chunk is allowed only with extension size 0. WebM: `SeekHead` is allowed and every `Seek` entry MUST point at an element with the id it names. `Cues` is allowed with `CuePoint`, `CueTime`, `CueTrackPositions`, `CueTrack`, `CueClusterPosition`, `CueRelativePosition` and `CueDuration` only. `CodecPrivate` is allowed up to 16,384 bytes and is not inspected. (From `media-audio.mjs` and `media-webm.mjs`; not yet tested by the spec owner.)
- A JPEG with an APP14 (Adobe) segment FAILS. Progressive JPEG (SOF2) is allowed under the same 50-megapixel cap as baseline.
- OPEN: the MP4 rules need test files. The blank tool strings have not been tested against real encoder output.
- MP4 stays allowed in class V; WebM is the preferred route (decided 18 Dec). The MP4 profile still needs test files (above).

**Leaf images.**
- Leaf images in `media/` are walked by the same image tables once those exist.
- A checker SHOULD then allow the PNG `sRGB` chunk and a short hash-listed set of ICC profiles for leaf images.
- OPEN: the scan of existing page images for ICC chunks has not been run. Until the image tables exist, the K19 treatment of leaf images is not settled.

**Clean export.**
- The kit ships a recipe and tool that turns a device file into a conformant blob.
- The tool and its vectors SHOULD exist before a checker claims class A or V.
- OPEN: the recipe's commands are untested.

## 9. Checking, results, surfaces, conformance

### 9.1 Checker rules (K13 to K20)
K1 to K11 keep their v0.2 meaning. K12 stays reserved for the sealing tool. Each rule checks the cited rules and adds nothing to them.

| Rule | Checks |
|---|---|
| K13 | M1 to M5, PV-H1, section 1.6 forms, PV3, PV9, I-d, I-f, CH1 to CH5, DF1 to DF7, LM1, LM4 |
| K14 | Section 3 form; every anchor exists; PR1; NOTE for PR4 |
| K15 | RG1, RG2; `parent` chain (LM5) |
| K16 | ED8: shape and hash; `from_release_root` equals `prev_release_root`; every `new_h` is in this manifest. With the previous manifest, the whole list recomputes and the reseal test runs. ED14 WARN. |
| K17 | ED7 |
| K18 | ED1 to ED5c, KY2, KY3; `public_count` equals the number of public manifest entries; anchor status (ED6) |
| K19 | Blob index; each file's size and hash; AT2 to AT4, AT11; W1 to W7 under the sealed `media_ruleset`; LM2, LM6 to LM8; leaf images (section 8b) |
| K20 | CID1: every entry recomputes; public items only |
| K21 | RX2: redaction log shape, hash chain, signatures and manifest links (`ibf-redactions/1`) |
| K10 (extended) | ED13, ED14 |
| K11 (extended) | No non-public piece of any kind, blob, split or field in a public export (DF3, DF4). A public export holds no field, file or record the schemas do not name. |

Each rule needs negative vectors (section 12).

### 9.2 Results and exit codes
Every checker prints one overall result. The first matching row wins.

| Order | Result | Exit | When |
|---|---|---|---|
| 1 | (unreadable input) | 2 | input cannot be read or parsed |
| 2 | UNKNOWN VERSION | 4 | well-formed `format` with a higher version than the checker knows |
| 3 | FAILED | 1 | any rule FAIL or left unrun |
| 4 | ERROR | 2 | implementation abort (W6) |
| 5 | INCOMPLETE (n blobs not checked) | OPEN, non-zero | AT9 |
| 6 | NOT PROVEN | 3 | all rules pass, but the signer is not confirmed or KY4 applies |
| 7 | PASS-REDACTED (n of public_count) | 0 | RX4 |
| 8 | PASS (PARTIAL) | 0 | checks skipped by request, or PC4 |
| 9 | PASS | 0 | |

- The overall results above are the only result words a surface shows. PARTIAL and FAIL are rule-level words only (so are proof and seal sub-results).
- Rule-level statuses are PASS, FAIL, SKIP, WARN and NOTE. WARN and NOTE do not change the result.
- Run completeness is reported as COMPLETE, PARTIAL or `order NOT audited` (PC rules).
- Trust is PROVEN or NOT PROVEN.
- Every result prints: `rights: claimed by signer, not verified`.
- No surface may say "verified" on a hash match or a checker pass alone.
- OPEN: the inputs fix the exit codes of rows 1, 2, 3, 6, 8 and 9 only. The codes for ERROR and INCOMPLETE, the code for PASS-REDACTED, and the precedence order are proposed.

### 9.3 Reader, server and resolver rules
**Reader (RD).**
- RD1. A reader of a sealed edition SHOULD show on its title screen the edition id, the form and the ISBN, if one is set.
  - The ISBN is shown as "ISBN (stated by the publisher; not checked with any ISBN agency)".
  - It is never placed beside, or styled as, a verification result.
  - A reader shows only the ISBN whose record's form, audience and product hash match what it loaded; otherwise none.
- RD2. A reader shows the signer fingerprint and "signer unknown" at least as prominently as any pass mark.
- RD3. A reader displays every id, citation, hash and file name in its own left-to-right isolate. The isolate is added at display time and never stored. Every publisher string is shown in its own isolate with its sealed `dir`.
- RD4. `cite_template` output puts the id on its own line or after an isolate.
- RD5. A reader shows the as-printed reading by default (v0.2 B9). Machine-made text is labelled.

**Server (SV).**
- SV1. MCP tools are as addendum B, with these changes for /2:
  - `in_seal` is true for every sealed kind.
  - `verify` returns `ibf-proof/3`.
  - `list_collections` and `verify` return `isbn` and `isbn_status: "publisher-asserted"`.
  - Tools never return blob bytes, only the sealed piece and a link.
- SV2. All of the following are untrusted strings, returned in the marked untrusted field: `description`, `role`, `label`, `media_type`, every provenance string and every other publisher string. A server refuses a string that fails CH1 and returns the fixed error, never a cleaned string.
- SV3. A server of blob bytes MUST do all of the following.
  - Send the sealed `media_type` exactly, with `X-Content-Type-Options: nosniff`.
  - Serve from a separate cookieless origin with `Content-Security-Policy: sandbox`.
  - Send `Content-Disposition: attachment` on the download path.
  - Never decode server-side.

**Resolver (RS).**
- RS1. A resolver parses the citation, finds the edition, returns the pieces and an `ibf-bundle/2`, and reports NOT PROVEN unless the person gave a key they trust.
- RS2. It reports the cited edition's status and, separately, the latest edition's ("superseded by r2"), without calling the old one invalid.
- RS3. It lists the corrections, withdrawals (via `aidx`) and redactions on a cited piece.
- RS4. It warns on a collection id that differs from a known one only by confusable characters, and applies CT4.

**Package archive (P8).** A package archive is a zip with extension `.ibf`. Its first entry is `mimetype`, stored uncompressed, containing `application/vnd.ibf+zip`.

### 9.4 Conformance (rules CF)
- CF1. Conformance classes are Package, Sealer, Checker (with media classes T, A, V), Reader, Server and Resolver.
- CF2. Each MUST gets a named test or an attestation form, or it becomes a SHOULD. OPEN: the mapping is not written.
- CF3 Exit criteria before this text is called a candidate:
  - a JSON vector set per K rule and per piece kind, with negatives;
  - one canonical JSON example with its hash for each piece kind, payload, history and change list;
  - one outside implementer who builds a checker from the text alone and passes the vectors.
  A checker written inside the project does not count as independent.

---
## 10. Change list from the 17 Dec draft
1. The old section 12 is folded into sections 0 to 9 and removed.
2. Every sealed kind has a field table. Authors are objects. `aidx` and `book.json` as a `file` piece are added.
3. Field changes: `lang` and `dir` added to `book`, `range`, `blob`, `layer-record` and `entity`; the blob gains `licence`, `source`, `anchors` and `text_exact`; `translation_of` added to `book`.
4. `status` is removed from every sealed form. Withdrawal is a record only.
5. One tag table with literal bytes replaces the rule "new tags end with `:`".
6. Tree formulas are given in full, in the hex-as-text form of SEALING. "Below" is now "k < n". Odd-count and range shapes have examples.
7. One proof version per seal: `ibf-proof/3` and `ibf-bundle/2` for /2. The bundle field list is complete. The range end rule replaces the old R6.
8. Citations: `~kind/local` locators, a locator-to-selector table, fixed widths, the split at the last `.r`, the exact check input, and the non-uniqueness notice.
9. The payload gains `signed_at`, `media_ruleset`, `unicode_version` and `recovery_key_hash`. Key validity uses `signed_at`. "Forever" is reworded.
10. History: full entry schema, the extension rule, and hashes of the previous edition-record set and redaction log.
11. Change list: derivations are defined, the reseal test is added, and moving a public piece to gated is forbidden.
12. Redaction: signed append-only log, cascade, PASS-REDACTED on the title screen.
13. Edition record and ISBN:
    - one record per (release, form, audience);
    - product hash required for ISBN-bearing bundles;
    - new ISBN per edition id by default;
    - "publisher-asserted" wording;
    - `doi` and `deposit_receipt` fields;
    - the title-screen rule is a SHOULD.
14. Media:
    - class M (GLB) and MD2 are dropped, as is Vorbis;
    - closed metadata allow-list;
    - new promise wording;
    - per-format tables;
    - tighter MP4 rules, with tool strings blanked;
    - work bounds replace the 5-second limit;
    - INCOMPLETE state;
    - archive entry rules;
    - UTF-8 and RFC 4180 for text.
15. Caps are stated once (LM): one blob total, class D removed, a decoded-bytes cap, 50 megapixels.
16. "Audience root" is deleted. There is one root per release.
17. A result and exit-code table, a governance section (all proposed), a threat model, conformance exit criteria, and the 15 vectors.
18. Addendum contradictions 1 to 13 are closed in favour of this file (C5):
    - 1: PF1.
    - 2: PC2.
    - 3 and 11: SV1.
    - 4: SV2.
    - 5 and 6: CID1, CID3.
    - 7 and 8: C5, PF9.
    - 9: ED10, RX.
    - 10: the citation uses `/`, never `#` (CT1).
    - 12: I-c, GV6.
    - 13: RD1.

## 11. Not closed, and why
1. **Image allow-tables (finding 1).** The chunk and marker lists for PNG, JPEG and WebP are not in the inputs. Those types FAIL. The effect on leaf images and on page-image books is unsettled (finding 23: the ICC scan has not been run).
2. **Per-format details (findings 5, 12, 18, 19).** MP4 test files; real encoder strings; WAV and WebM optional units; JPEG APP14 and progressive limit; MP4 versus WebM as the main profile.
3. **Megapixel cap.** 50 versus 100: the accepted fix gives no number. Also the "2 MB" byte count and the unit of "2,000 characters".
4. **Formulas and tags missing from the inputs.**
   - The edition-record-set hash and the redaction log schema and hash.
   - The DF5 salting formula.
   - The decoy index base and count.
   - The edition record format, tag and context (proposed here).
   - The `media_ruleset` identifier.
5. **Schemas not supplied.**
   - `ibf-manifest/2`.
   - Entity (including where `lang` and `dir` sit).
   - Per-kind layer `value`.
   - `aidx` fields.
   - `file` local derivation.
   - `audience` values.
   - Edition record file naming.
6. **Withdrawal `value` shape.** Old OPEN 9; not decided.
7. **Exit codes** for ERROR, INCOMPLETE and PASS-REDACTED, and result precedence: proposed, not settled.
8. **Governance (findings 9, 11, 26).** Every GV rule awaits the owner. This includes the anchor scheme, the deposit body, the spec licence, the patent text and the security contact.
9. **ISBN.**
   - The agency texts in ISBN-RECONCILED section 3 are unread.
   - (Settled 19 Dec: a redacted edition does not keep its ISBN. Field names confirmed.)
   - Whether IBF is a distinct product form.
   - Whether an ISBN may be added after sealing.
   - The DOI and ISBN position.
10. **CH2** (joiners) is untested on Persian. The float scan of existing layer values (PV3) has not been run.
11. **`book.json` unsealed-field list** and per-audience `book.json` (DF8).
12. **Renaming locals with `:`** (I-f) changes existing layer-record and entity ids. Needs the spec owner's confirmation against I7.
13. **Editor's placements to confirm.**
    - `translation_of` in the `book` piece.
    - `release_digest: ""` in the last history entry.
    - Record-level `lang` and `dir`.
    - The key name `range_proof`.
14. **Citation edge** `a:a`; JSON blob floats; the W6 multiplier.
15. **Vector values.** No expected hashes can be given: the vector file is not generated (section 12).
16. **CF2 mapping** of each MUST to a test.
17. **Proposed fixes with no accepted wording.** Finding 15's anchored `edition_records_hash` sidecar alternative was not written. Finding 26's deposit duty is only a SHOULD under GV5.

## 12. Conformance vectors (15)
Expected hash values are OPEN until the sealer owner generates the file. The verdicts are normative.

1. **V-TAG-PIECE.** Input: the sample line `ani-1913-v2/0016/t03` in its /1 and /2 sealed forms. Expect: the JCS bytes, the full 96-hex v1 `h` and the v2 `h`.
2. **V-ROOT-ODD.** Input: trees of 1, 2, 3, 5, 8 and 9 given leaf hashes. Expect: every node hash and each root, with the shapes of section 1.8.
3. **V-SUPPORT.** Input: n = 9, run 3..4, both neighbours. Expect: support `[N(L0,L1), N(L6,L7), L8]`. One extra hash or one missing: FAIL.
4. **V-CITE-CHECK.** Input: `ibf:ani-1913-v2.r1/0016/t03`. Expect: the 10-hex check. With one digit changed: rejected.
5. **V-CITE-PARSE.** Input: each CT1 form, plus `.r01`, 3-digit and 7-digit leaves, `t3`, an uppercase digest, `0020:0016` and `/t03:f07`. Expect: the valid forms accepted and each malformed one rejected.
6. **V-SELECTOR.** Input: the six locator forms. Expect: the exact selector JSON of CT2.
7. **V-RANGE-END.** Input: a proof for `0016:0017` ending at the last line of 0017, with `after` = `.../0018`. Expect: pass. Truncated by one line: FAIL.
8. **V-WIDTH.** Input: a package with `t03` and `t030`, or with `0017` and `00170`. Expect: FAIL (I-d).
9. **V-HIDDEN-AFTER.** Input: a hidden `after` on a /2 seal. Expect: FAIL at index < `public_count`; COMPLETE at index >= `public_count`. On a /1 seal: PARTIAL. A forged `public_count`: FAIL.
10. **V-BUNDLE-ROOT.** Input: a bundle whose proof root differs from the payload root. Expect: FAIL. Untouched and with no key pin: NOT PROVEN, exit 3.
11. **V-WRONG-PASSAGE.** Input: a valid bundle for `t03` checked against citation `t04`, another edition, or a wrong `~digest`. Expect: FAIL for each.
12. **V-UNKNOWN-FORMAT.** Input: `format: "ibf-proof/9"`. Expect: UNKNOWN VERSION, exit 4. An unknown field in a piece: FAIL.
13. **V-SIG.** Input: payload JSON, key and signature. Expect: the JCS bytes, the digest, and verify true. One payload byte flipped: FAIL. `signed_at` at or after `revoked_at`: FAIL.
14. **V-HISTORY.** Input: an old history r1..r2 and a new one r1..r3. Expect: accepted. With a gap, a changed r1 root or a changed r1 digest: refused.
15. **V-CHARS.** Input: one line per banned class (U+2028, U+200B, ZWJ between Latin letters, non-NFC). Expect:
    - under /2 every line FAILS;
    - under /1 the U+2028 line is accepted and the U+200B and non-NFC lines are refused;
    - under /1 the ZWJ line is accepted, because the CH2 context rule applies to /2 only.
