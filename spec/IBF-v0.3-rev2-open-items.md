# IBF v0.3 rev 2: status of the OPEN items, and where the checker and schemas disagree with the spec

Working note, 18 Dec 2026. Written by an AI reading job from the rev 2 draft, the schemas and the checker source. Nothing was run. Read it as a reviewer's list, not as spec text. The owners decide: spec editor (Jacinta), sealer (Maia), checker (Seshat), open policy questions (Rob).

# IBF v0.3 rev 2: OPEN items against the checker and schemas

Scope notes:

- Nothing was run; every finding is from reading the supplied files. Expected hash values cannot be given.
- `seal.mjs`, `proof2.mjs`, `rules.mjs`, `citation.mjs` and `ibf-check.mjs` implement v0.2 (/1) only. They close almost nothing about /2 seals.
- The media walkers (`media*.mjs`, `strictjson.mjs`) and five schemas (`seal-manifest-2`, `seal-release-2`, `ibf-history`, `ibf-changes`, `provenance`, `range`, `attachments`) are v0.3 drafts. They are the only sources that settle anything.
- I count 34 literal "OPEN:" items. The Status line's "**OPEN:**" is a mention, and the `OPEN` cells in the AT3 and 9.2 tables and in section 12 have no colon, so they are not numbered.

## 1. Every OPEN

1. **O1** (GV5) "the deposit body, the form of a receipt," — STILL-OPEN. Owner Rob. `ibf-edition.schema.json` has no `deposit_receipt` field.

2. **O2** (GV8) "the text of each item above. The owner's" — STILL-OPEN. Owner Rob.

3. **O3** (CH2) "this rule has not been tested on real" — STILL-OPEN. Test not yet run. No CONTEXTJ check exists in any file; `rules.mjs` `CTRL` and `seal.mjs` `B2` simply leave U+200C/200D out of the ban list.

4. **O4** (1.4) "the inputs say the edition record "gains" fields" — STILL-OPEN. Sealer owner Maia. The code knows only `IBF_EDITION_v1` and `ibf-edition-v1` (`seal.mjs` `ruleS5`, `proof2.mjs` `checkBundle`). There is no redaction tag anywhere.

5. **O5** (PV-H3) "whether `i` starts at 0 or 1, and" — STILL-OPEN. Sealer owner Maia. No decoy code.

6. **O6** (layer-record) "the per-kind `value` schemas are missing." — STILL-OPEN. Owner Rob. `layer-record.schema.json` says only `"value": {"type": "object"}`, which also conflicts with "any JCS" (D11).

7. **O7** (entity) "`entity.schema.json` was not supplied. The key names `form`" — partly CLOSED-BY-SCHEMA; the rest goes to part 2 (D12).
   - Proof: `entity.schema.json`, `properties.names.items.required: ["form","kind"]`.
   - Replacement text:
     > `entity.schema.json` (v0.2) confirms the key `form` in each name. It disagrees with this table on three points, which the spec owner must settle: it has `external` (an object with `wikidata`, `tla_lemma`) and no `external_ids`; it carries `lang` inside each name and not on the record; it has no `dir` at all.

8. **O8** (file) "the inputs do not say how `<local>` is" — STILL-OPEN. Sealer owner Maia. The `aux_id` pattern in the schemas constrains the shape only.

9. **O9** (aidx) "the inputs name the kind and id but" — STILL-OPEN. Sealer owner Maia. The `aux_id` pattern in `seal-manifest-2.schema.json` does not admit `~aidx` (D9).

10. **O10** (1.7) "`seal-manifest/2` schema was not supplied. The layout above" — CLOSED-BY-SCHEMA for the layout. The id grammar conflicts go to D9.
    - Proof: `seal-manifest-2.schema.json`: `required: ["format","collection","release","count","public","gated"]`, `additionalProperties: false`, `format: {const: "ibf-manifest/2"}`.
    - Replacement text:
      > The layout is fixed by `seal-manifest-2.schema.json`. The six fields shown are all required and no other field is allowed. `count` is an integer of 0 or more. Each `public` entry is exactly `{"id","h"}` with `h` 96 lowercase hex. Each `gated` entry is 96 lowercase hex. `release` is a release tag of at most 128 characters.

11. **O11** (1.9) "the earlier draft had both 50 and 100" — split.
    - Megapixels: CLOSED-BY-CODE. `media.mjs`: `const MAX_SIDE = 16384, MAX_PIXELS = 50e6;`, used in `png()`, `jpeg()` and `webp()`.
      Replacement for the megapixel sentence:
      > The image cap is 50 megapixels (50,000,000 pixels, width times height), as the checker's walkers apply it.
    - "2 MB" byte count: STILL-OPEN. Sealer owner Maia. `checkBundle` has no size cap.

12. **O12** (DF5) "the salting formula is missing." — STILL-OPEN. Sealer owner Maia.

13. **O13** (DF8) "the earlier draft promised a list of unsealed" — STILL-OPEN. Owner Rob.

14. **O14** (ED5a) "the identifier string is not fixed by the" — STILL-OPEN. Sealer owner Maia. `seal-release-2.schema.json` has no `media_ruleset` field at all (D6).

15. **O15** (ED6) "which scheme is supported first and who runs" — STILL-OPEN. Owner Rob. `seal.mjs` records S4 as `skip`: "anchoring is not part of v1".

16. **O16** (ED7) "the formula and tag for these two hashes" — STILL-OPEN. Sealer owner Maia. `ibf-history.schema.json` does not have the two fields (D7).

17. **O17** (ED9) "the `value` shape of a withdrawal record is" — STILL-OPEN. Owner Rob. The schema `kind` enum has no `withdrawal` (D11).

18. **O18** (RX2) "the full log schema, the entry-hash formula, the" — STILL-OPEN. Maia for schema and formula; Rob for `reason_code` values and the bound.

19. **O19** (ED13) "the file naming for several records of one" — STILL-OPEN. Maia for naming; Rob for `audience` values. Today's code refuses any name but `<edition_id>.json` (D19).

20. **O20** (ED14.7) "whether a redacted edition may keep being offered" — STILL-OPEN. Owner Rob (agency texts unread).

21. **O21** (ED15) "whether an ISBN is required for a DOI" — STILL-OPEN. Owner Rob.

22. **O22** (CT1) "whether `a:a` is accepted is not settled by" — STILL-OPEN. Owner Rob. The code is not consistent, so it does not settle it:
    - `citation.mjs` `parseCitation` rejects page `0016:0016` (`if (a >= b && a.length === b.length) return bad("a page range goes up")`).
    - It accepts line `t03:t03`, and also the descending `t07:t03` (D23).

23. **O23** (AT3) "the extension table "in the schema" was not" — STILL-OPEN. Sealer owner Maia. `attachments.schema.json` is now supplied and holds no extension table; `file` is only a `safe_path`.

24. **O24** (AT4) "floats and string-length limits inside JSON blobs are" — split.
    - Floats: CLOSED-BY-CODE. `media.mjs` `jsonWalker` calls `strictParse(b, { maxBytes: 20971520 })` without `allowFloat`; `strictjson.mjs` `num()` then throws `number "…" is not a plain integer`.
      Replacement text:
      > A number in a JSON blob MUST be a plain integer: no fraction, no exponent, no `-0`, no leading zero, at most 16 digits, within plus or minus 2^53 - 1. A JSON blob holding any other number FAILS.
    - String-length limits: STILL-OPEN. Owner Rob. The code has none.
    - Not settled by this OPEN: the walker accepts `null` in a JSON blob.

25. **O25** (W6) "the bytes-read multiplier is not given." — STILL-OPEN. Sealer owner Maia. No walker counts bytes read or has a time-out.

26. **O26** (8b table) "no allow-table (chunks, markers, order, count) is in" — CLOSED-BY-CODE.
    - Proof: `media.mjs` `PNG_OK` and `png()`; `jpeg()`; `WEBP_OK` and `webp()`.
    - Consequence for the editor: the AT3 row "OPEN (section 8b): FAILS until its table exists" and section 11 item 1 must change with it. The checker does not fail these types.
    - Replacement rows (same columns: Format | Allowed | Refused explicitly | Not inspected):

      | Format | Allowed | Refused explicitly | Not inspected |
      |---|---|---|---|
      | PNG | Signature; `IHDR` first (13 bytes, valid colour type and bit depth, compression 0, filter 0, interlace 0); `PLTE` at most once, before `IDAT`, length a multiple of 3 and at most 768; `tRNS` before `IDAT`; `gAMA`, `sRGB`, `cHRM`, `pHYs`, `sBIT`; consecutive `IDAT`; empty `IEND` as the last bytes. Every chunk CRC is verified. The joined `IDAT` data inflates to exactly height x (1 + ceil(width x channels x depth / 8)) bytes. | every other chunk (`tEXt`, `zTXt`, `iTXt`, `tIME`, `eXIf`, `iCCP`, APNG chunks, `CgBI`); interlace; a palette image with no `PLTE`; bytes after `IEND` | pixel values |
      | JPEG | SOI; APP0 only as the first segment, a 16-byte JFIF with no thumbnail; DQT; DHT; DRI; exactly one frame, SOF0 or SOF2, 8-bit, 1 to 4 components; at most 16 SOS scans; RST0 to RST7 inside scan data; EOI as the last bytes | every other marker (APP1 to APP15, COM, DNL, other SOF types); fill bytes; bytes between segments; bytes after EOI | entropy-coded data |
      | WebP | `RIFF` size equal to the file size; chunks `VP8 `, `VP8L`, `VP8X`, `ALPH` only; `VP8X` first, 10 bytes, no flag but alpha; the alpha flag agrees with the presence of `ALPH`; the canvas size equals the bitstream size; odd-length chunks padded with a zero byte | every other chunk (`EXIF`, `XMP `, `ICCP`, `ANIM`, `ANMF`) | bitstream after the frame header |

    - The code sets no count limit on the ancillary PNG chunks or on WebP image chunks. If a count is wanted it is a new rule.

27. **O27** (8b) "whether WAV `fact` and WAVE_FORMAT_EXTENSIBLE, and WebM `Cues`," — CLOSED-BY-CODE.
    - Proof: `media-audio.mjs` `wav()` (the `id === "fact"` branch; the `tag === 0xfffe` branch). `media-webm.mjs` `SCHEMA` entries `0x114d9b74` (SeekHead), `0x1c53bb6b` (Cues), `0x63a2` (CodecPrivate), and the SeekHead loop in `webm()`.
    - Replacement text:
      > WAV: one `fact` chunk of exactly 4 bytes is allowed. WAVE_FORMAT_EXTENSIBLE is allowed when the `fmt ` chunk is 40 bytes, the extension size is 22, the sub-format is the standard PCM or IEEE-float GUID and the valid bits do not exceed the container bits. An 18-byte `fmt ` chunk is allowed only with extension size 0.
      > WebM: `SeekHead` is allowed, and every `Seek` entry MUST point at an element with the id it names. `Cues` is allowed with `CuePoint`, `CueTime`, `CueTrackPositions`, `CueTrack`, `CueClusterPosition`, `CueRelativePosition` and `CueDuration` only. `CodecPrivate` is allowed up to 16,384 bytes and is not inspected.

28. **O28** (8b) "JPEG APP14 handling, and the megapixel limit for" — CLOSED-BY-CODE.
    - Proof: `media.mjs` `jpeg()`: the final `else return fail("JPEG marker 0xff… not on the allow-list …")` catches `0xee`; SOF2 shares the `ww * hh > MAX_PIXELS` branch with SOF0.
    - Replacement text:
      > A JPEG with an APP14 (Adobe) segment FAILS. Progressive JPEG (SOF2) is allowed under the same 50-megapixel cap as baseline.

29. **O29** (8b) "the MP4 rules need test files. The blank" — STILL-OPEN. Test not yet run. The code already allows non-blank strings (`ALLOWED_COMPRESSORS = ["", "Lavc libx264"]`), see D20.

30. **O30** (8b) "whether MP4 stays in class V or becomes" — STILL-OPEN. Owner Rob. `media.mjs` `CLASS_OF` has `"video/mp4": "V"`, which records today's state and not the decision.

31. **O31** (leaf images) "the scan of existing page images for ICC" — STILL-OPEN. Test not yet run. As coded, `iCCP`, JPEG APP2 and WebP `ICCP` all fail; PNG `sRGB` passes. No code walks leaf images at all (part 3).

32. **O32** (clean export) "the recipe's commands are untested." — STILL-OPEN. Test not yet run.

33. **O33** (9.2) "the inputs fix the exit codes of rows" — STILL-OPEN. Owner Rob, with Maia for the sealer's codes. The checker conflicts with the rows the spec calls fixed (D2 to D4).

34. **O34** (CF2) "the mapping is not written." — STILL-OPEN. Owner Rob.

## 2. Disagreements

"Likely right" is my reading; the named fixer decides.

| # | Spec says (id) | Checker or schema does (file, function) | Likely right | Fixer |
|---|---|---|---|---|
| D1 | "C3", "9.2" row 2: any unrecognised `format` gives UNKNOWN VERSION, exit 4 | `seal.mjs` `verifySeal` returns `UNKNOWN_VERSION` only for `ibf-manifest/`, `ibf-release/`, `ibf-publisher-key/` with a number of 2 or more; anything else is `FAIL` at S0. `proof2.mjs` `checkBundle` and `checkProof2` return `FAIL` ("bundle format wrong", "proof format", "format is not ibf-proof/2"). Nothing exits 4. | spec | checker owner |
| D2 | "9.2" row 6: NOT PROVEN exits 3 | `ibf-check.mjs` main exits 1 when K12 is `NOT PROVEN` or `ERROR`, and 0 when K12 is `SKIPPED` | spec | checker owner |
| D3 | "9.2": results FAILED, PASS (PARTIAL), UNKNOWN VERSION, ERROR, INCOMPLETE, PASS-REDACTED | `seal.mjs`: `PASS`, `FAIL`, `PARTIAL`, `UNKNOWN_VERSION`. `proof2.mjs`: `PASS`, `PARTIAL`, `FAIL`, `NOT PROVEN`. K12: `PASS`, `SKIPPED`, `NOT PROVEN`, `ERROR`. | neither; fix one list | spec editor and checker owner |
| D4 | "9.2", "PF9": no pin and no trusted history gives NOT PROVEN | `seal.mjs` `verifySeal` returns `PARTIAL` with `trusted:false`. `checkBundle` returns `NOT PROVEN`. | spec | checker owner |
| D5 | "9.2" row 1: unreadable input is its own outcome, exit 2 | `verifySeal` gives `FAIL` at S0 ("package cannot be read") | spec | checker owner |
| D6 | "ED1": payload carries `recovery_key_hash`, `media_ruleset`, `unicode_version`, `signed_at`; all fields always present | `seal-release-2.schema.json` has none of the four and sets `additionalProperties: false` | spec | checker owner (schema) |
| D7 | "ED7": every entry carries `seal_version`, `release_digest` (`""` in the last), `prev_edition_records_hash`, `prev_redaction_log_hash` | `ibf-history.schema.json`: `release_digest` is 96 hex only and "absent in the last entry"; `seal_version` optional; the two `prev_` fields unknown and so refused | undecided: section 11 item 13 lists `release_digest: ""` as unconfirmed | Maia decides; then schema |
| D8 | "ED8": no `removed` list; `change_class` and `reseal_of` present | `ibf-changes.schema.json` requires `removed`, and refuses `change_class` and `reseal_of` | spec | checker owner (schema) |
| D9 | "I-f": no `:` in any sealed id; segment grammar. "1.6": kind `aidx` | `aux_id` pattern in `seal-manifest-2`, `ibf-changes`, `provenance`: `~(book\|entity\|layer\|prov\|range\|file\|blob)/[a-z0-9][a-z0-9:._/-]{0,95}`. It allows `:`, `..` and a trailing `/`, and has no `aidx` | spec for the grammar; `aidx` awaits O9 | checker owner (schema) |
| D10 | "AT1", "AT3", "8": roles are six; no `model/gltf-binary`; index has `lang`, `dir`, `text_exact` | `attachments.schema.json`: role enum adds `model`, `document`; media enum has `model/gltf-binary`; `lang`, `dir`, `text_exact` refused; `anchors` page ids only; blob-name pattern allows `:` | spec | checker owner (schema) |
| D11 | "1.6" layer-record: `value` any JCS; `rkind` includes `withdrawal` ("ED9"), `attachment-link` ("AT6"); `other` not allowed sealed | `layer-record.schema.json`: `value` is `object`; `kind` enum has neither new kind | open (O6, O17) | Rob, then schema |
| D12 | "1.6" entity: `external_ids` [s]; record-level `lang`, `dir`; no `made_by`, `checked_by` | `entity.schema.json`: `external` object; `lang` per name; no `dir`; has `made_by`, `checked_by` | open | Rob |
| D13 | "PV6", section 3: no `status`; `kind` required. "PR6": blob provenance | `provenance.schema.json` requires `status`, has no `kind`; `anchors` items are page or word ids only, so a blob cannot be anchored | spec | checker owner (schema) |
| D14 | "1.6" range: `lang`, `dir` required | `range.schema.json` refuses both | spec, if section 11 item 13 is confirmed | Rob, then schema |
| D15 | "CH5": `dir` has four values | `line.schema.json` `dir` enum is `ltr`, `rtl` | spec | checker owner (schema) |
| D16 | "C2": `format: "ibf/0.3"` | `book.schema.json` `format: {const: "ibf/0.2"}`; `rules.mjs` K2 fails a v0.3 `book.json` | spec | checker owner |
| D17 | "1.1" Time: `YYYY-MM-DDTHH:MM:SSZ` | schema `iso_time` allows fractions and second `60`; `seal.mjs` `isUtcTime` allows neither | spec and `seal.mjs` | checker owner (schema) |
| D18 | "CH1" list; "AT4": text blobs are CH1-clean | `media.mjs` `table()` bans only the v0.2 B2 set. It lets through U+00AD, U+2028, U+2029, U+061C, private use, noncharacters and the rest of CH1. Also `rules.mjs` `CTRL` bans `\p{Cn}` while `seal.mjs` `B2` does not, so two /1 verdicts can differ ("CH3") | spec | checker owner |
| D19 | "ED13": file `seal/editions/<edition_id>[.<form>.<audience>].json` | `seal.mjs` `checkEditionShape` and `rules.mjs` K10 require exactly `<edition_id>.json` | open (O19) | Maia |
| D20 | "8b" MP4 profile | `media-mp4.mjs` `mp4()` differs on these points: brand `avc1` accepted; compressor `"Lavc libx264"` accepted; handler names `"VideoHandle"` and `""` accepted; NAL types 1 and 5 only (spec allows 1, 5, 7, 8, 9); one or two tracks in any mix (spec: one video and one audio); `elst` start up to 1 second for either track (spec: 0 for video, at most 2112 samples for audio); zero-duration samples, AAC DSE/FIL and extra `avcC` bytes not checked | undecided until O29 is run | Rob after tests; then both |
| D21 | "8b" WebM: `MuxingApp`/`WritingApp` empty or absent; `ENCODER` tags refused; `Void` not allowed (wording unclear) | `media-webm.mjs`: `ALLOWED_APPS = ["", "Lavf"]`; `ENCODER` accepted with three fixed values; zero-filled `Void` accepted | undecided (O29, O32) | Rob; spec editor must reword the `Void` cell |
| D22 | "AT3", "8b" Ogg: Opus only, Vorbis refused; empty vendor, no comments | `media-audio.mjs` `ogg()` accepts Vorbis; `vorbisComments()` accepts vendor `"ffmpeg"` and up to 4 comments equal to `"encoder=Lavc libopus"` | spec on Vorbis; tool strings undecided | checker owner; Rob |
| D23 | "8b" FLAC: one VORBIS_COMMENT, empty vendor | `flac()` sets no limit on the number of comment blocks; same vendor allow-list | spec | checker owner |
| D24 | "LM6": 16,384 per side and 268,435,456 decoded bytes for every image | `jpeg()` checks pixels only, not the side; no walker checks decoded bytes | spec | checker owner |
| D25 | "AT4": RFC 4180; no cell or file begins with `<`; a number may start with `+`; non-NFC allowed with `text_exact` | `table()`: quoted multi-line cells refused; no `<` check; `+5` fails; NFC always required. The spec also contradicts itself: RFC 4180 uses CRLF and "CR is refused" | spec must pick first | spec editor, then checker owner |
| D26 | "8b" promise: does not mean content cannot identify its author | `media.mjs` header comment promises "no location/author metadata" | spec | checker owner |
| D27 | "AT3": no `audio/mpeg`; class M dropped; class D claimable by no checker | `CLASS_OF` lists `audio/mpeg`, `application/pdf` (D) and `model/gltf-binary` (M). No walker exists, so `checkMedia` still fails them | spec | checker owner |
| D28 | "CT1": locator `~kind/local`; range-local per I-f; first greater than last rejected; one width | `parseCitation`: `~kind/local` rejected; `@` pattern has no `/`; descending line ranges accepted; a page range of two widths skips the order test; `.r` number unbounded (I-b says 1 to 9999) | spec | checker owner |
| D29 | "CT2", "CT3": a line citation gives selector `range [id,id]`; the proof's selector must equal it | `parseCitation` sets `expect.piece`; `checkProof2` only tests that the piece is somewhere in the run, so a whole-page proof satisfies a line citation | spec | checker owner |
| D30 | "CT3": the citation MUST be an input | `checkBundle(b, pin, trusted, expect = null)`: optional | spec | checker owner |
| D31 | "CT6": digest is 32 hex | `checkBundle` accepts any prefix of 16 to 96 hex | spec | checker owner |
| D32 | "1.1" unknown fields FAIL; "PF1" `release_root` in every proof | `checkProof2` and `checkBundle` ignore unknown top-level fields and treat `release_root` as optional; `checkBundle` does not check the payload's field list; `{hidden}` may carry extra keys | spec | checker owner |
| D33 | "ED1": `release_sig` in a bundle has no newline | `checkBundle` accepts `/^[0-9a-f]{9254}\n?$/` | spec | checker owner |
| D34 | "KY1": prefix test compares fingerprint, key, `valid_from`, endorsement | `seal.mjs` `isPrefixOf`: publisher, key, `valid_from`. `checkBundle`: fingerprint only | spec | checker owner |
| D35 | "LM5": 64 keys. "LM1": 100,000 files, 2 GiB total, 64 MiB manifest | `seal.mjs` `CAPS`: 32 keys, 20,000 files, 128 MiB total, 20 MiB per file including the manifest. `checkBundle`: no key cap | spec for /2; say whether /1 keeps the old caps | spec editor and checker owner |
| D36 | "ED14" item 1: prefix 978 or 979 | `seal.mjs` `isbn13Ok` checks 13 digits and the check digit only. The schema used by `rules.mjs` K10 does check the prefix | spec | checker owner |
| D37 | "I-d": mixed widths FAIL | `rules.mjs` K4 tests widths only when `book.digit_width` is present. `seal.mjs` `ruleS1` always tests | spec | checker owner |
| D38 | "AT11", "P8": stored entries, no data descriptors, no zip64, local equals central, `mimetype` first | `zip.mjs` `readZip` inflates entries and checks none of these beyond the size and name rules. Its caps (5 MB, 64 files) are far below LM1 | spec | checker owner |
| D39 | "KY2": validity uses `signed_at`, never `asserted_at` | `ruleS3` and `checkBundle` use `rights_claim.asserted_at`. Correct for /1, which has no `signed_at` | both; the spec should say /1 keeps `asserted_at` | spec editor |

The tree of "1.8" (split `k < n`, hex-as-text, `decimal(count) ":"`, support order) agrees with `seal.mjs` `plainRoot` and `proof2.mjs` `rebuild`. "CT5" agrees with `citationCheck`.

## 3. Coverage gaps

### 3a. Spec rules the checker does not check at all

1. All of /2: PV-H1 to PV-H3 with v2 tags; the sealed forms for `book`, `layer-record`, `entity`, `provenance`, `range`, `file`, `blob`, `aidx`; M1 to M5 for `ibf-manifest/2`.
2. K13 to K20 as a whole. No code carries those rule names.
3. ED1 to ED5c for `ibf-release/2`, ED7 history (extension rule, roll-back), ED8 change list (recompute, reseal test), ED9, RX1 to RX4, ED13 for `/2`, ED14 item 4 (ISBN reuse WARN), ED6 anchor status.
4. PC1, PC2, PF4 (`public_count`), PF8 and `range_proof`, `ibf-proof/3`, `ibf-bundle/2`.
5. CH1 beyond B2, CH2, and CH5 (`rtl` declared, `lang` canonical case).
6. RG1, RG2, the `parent` chain; PR1, PR4; DF1 to DF7; CID1; KY4, KY6.
7. K19 wiring: `checkMedia` is never called by `rules.mjs` or `seal.mjs`. No code reads `attachments.json`, hashes a blob, or walks a leaf image.
8. AT10 (streaming) and W6 (work bounds): every walker takes the whole file in memory.
9. LM2, LM3, the LM6 decoded-bytes cap, LM7 ratio.
10. Strict parsing in `rules.mjs`: it uses `JSON.parse`, not `strictParse` ("1.1").

### 3b. Checks in the checker the spec never states

1. `seal.mjs` `verifySeal`:
   - Two paths equal after case and NFC folding FAIL.
   - Any `.json` or `.jsonl` file containing the bytes `ibf-gated-salts/1` FAILS.
   - A piece in the package that is not in the manifest FAILS.
   - A piece must sit in `pieces/<leaf>.jsonl`.
   - The `EXPECT` rule (collection, release, digest asked for).
   - `noMedia` mode gives `PARTIAL`.
   - Cap of 500,000 pieces.
2. `parseHist`: a key endorsed at or after its endorser's revocation is refused; `valid_from` may not go backwards; the first key carries no endorsement.
3. `rules.mjs`:
   - K3: line text equals its words joined by one space.
   - K5: `counts` match.
   - K6: a correction's `value.before` or `value.after` occurs in the line text per `text_basis`; a record is not more public than its layer or its anchors.
   - K8: `chunks_hash` equals the SHA3-384 of the chunks file.
4. `ibf-check.mjs` `k12`: a key history inside the package gives `NOT PROVEN`; a seal folder missing `release.json` or `release.sig` gives `NOT PROVEN`.
5. `media.mjs`:
   - `foreign()` fails a blob with a zip, HTML, script, EXE or ELF signature at the head, or `<script`, `<html` or a zip end record in the last 4096 bytes.
   - PNG interlace is refused.
   - CSV and TSV need equal column counts, at most 1,024 columns and 1,000,000 rows, no BOM, a non-empty table, and no quote in TSV.
6. `strictjson.mjs`: keys `__proto__` and `constructor` refused; keys equal after NFC count as duplicates; lone surrogates and NUL refused; default cap 1 MiB.
7. Audio: WAV 1 to 8 channels, 8,000 to 192,000 Hz, fixed bit depths. Opus mapping family 0 with 1 or 2 channels.
8. MP4: version-0 headers only; no 64-bit box sizes; language `und`; default rate and volume; `colr` only `nclx`; fixed-size `stsz` refused; `stss`, `ctts`, `sgpd`, `sbgp`, `btrt`, `pasp` allowed.
9. WebM: DocType `webm`; language `und`; at most two tracks, one per kind; a block must name a known track.
10. `citation.mjs`: input is trimmed and capped at 300 characters.

## 4. Fifteen conformance vectors

Only `ibf-check.mjs` has exit codes (0, 1, 2); the library functions return result strings. "Spec" is the result and exit code of "9.2"; "Today" is what the supplied code returns.

1. **T-SUPPORT-9** (`checkProof2`).
   - Input: `ibf-proof/2`, `leaf_count` 9, `run_start` 3, two line pieces, `before` and `after` as pieces, `support` = `[N(L0,L1), N(L6,L7), L8]`, with the matching root in `ctx.releaseRoot`.
   - Expect: `PASS`, exit 0. Today: `PASS`.
   - One extra hash: `FAIL`, why "support has hashes left over". One missing: `FAIL`, why "support ran out". Spec: FAILED, exit 1.

2. **T-HIDDEN-AFTER-V1** (`checkProof2`).
   - Input: T-SUPPORT-9 with `after: {"hidden": "<96 hex of leaf 5>"}`.
   - Expect: `PARTIAL`. Spec: PASS (PARTIAL), exit 0 ("PC4").
   - With `after: {"hidden": "xyz"}`: `FAIL`, why "after must be a piece or {hidden}".

3. **T-BUNDLE-NOPIN** (`checkBundle(b, null, null)`).
   - Input: a valid `ibf-bundle/1`.
   - Expect: `NOT PROVEN`. Spec: exit 3.
   - Same bundle with `proof.release_root` changed in one hex digit: `FAIL`, why "proof's own release_root differs from the verified one". Spec: exit 1.

4. **T-WRONG-PASSAGE** (`parseCitation` then `checkBundle` with a pin).
   - Input: a bundle proving `ani-1913-v2/0016/t03`.
   - Citation `ibf:ani-1913-v2.r1/0016/t04`: `FAIL`, "the cited piece is not in the proved run".
   - Citation with a wrong `~<32 hex>`: `FAIL`, "cited release digest does not match the signed release".
   - Citation `ibf:ani-1913-v2.r2/0016/t03`: `FAIL`, "cited edition is not the bundle's edition".
   - Spec: FAILED, exit 1 for each.

5. **T-LINE-CITE-OVERBROAD** (D29).
   - Input: a valid bundle whose proof has `selector {"prefix":"ani-1913-v2/0016"}` (whole page); citation `ibf:ani-1913-v2.r1/0016/t03`.
   - Spec: FAILED, exit 1 ("CT3"). Today: `PASS`.

6. **T-UNKNOWN-FORMAT**.
   - (a) `verifySeal` on a package with `"format":"ibf-manifest/2"`: `UNKNOWN_VERSION`. Spec: exit 4.
   - (b) `"format":"ibf-manifest/next"`: Spec UNKNOWN VERSION, exit 4. Today: `FAIL` at S0, "manifest format must be ibf-manifest/1" (D1).
   - (c) `checkBundle` with `proof.format: "ibf-proof/9"`: Spec UNKNOWN VERSION, exit 4. Today: `FAIL`, "proof format".

7. **T-CITE-PARSE** (`parseCitation`).
   - `ibf:ani-1913-v2.r1/0016/t03`: `ok:true`, `expect.piece` = `ani-1913-v2/0016/t03`.
   - `…r01/0016`, `…/016`, `…/0000016`, `…/0016/t3`, `ibf:ani-1913-v2.r1~ABCDEF0123456789ABCDEF0123456789/0016`, `…/0020:0016`: `ok:false` for each.
   - `…/0016/t03!0000000000`: `ok:false`, "the check does not match: the citation was mistyped or changed".
   - `…/0016/t07:t03`: Spec rejected. Today: `ok:true` (D28).
   - `…/~entity/seshat`: Spec accepted. Today: `ok:false` (D28).

8. **T-WIDTH**.
   - Input: a sealed package whose manifest holds `abc/0017` and `abc/00170`.
   - `verifySeal`: `FAIL`, rule S1, "digit width of leaf or line ids is not fixed across the collection". Spec: exit 1.
   - `ibf-check.mjs` on the same pieces with no `digit_width` in `book.json`: Spec FAIL K4. Today: no K4 failure (D37).

9. **T-CHARS-V1** (`verifySeal`, /1).
   - Line `text` `"a\u200bb"`: `FAIL`, S1, "text holds a character the format bans (B2): U+200B".
   - `"e\u0301"`: `FAIL`, S1, "text is not Unicode NFC (refused, never normalised)".
   - `"a\u2028b"` and `"a\u200db"`: no S1 failure.
   - This matches "V-CHARS" for /1. The /2 half has no implementation.

10. **T-SIG** (`verifySeal`).
    - Valid /1 package with a trusted key history: `PASS`, `trusted:true`. Spec: exit 0.
    - `publisher` string changed by one byte in `release.json`: `FAIL`, S3, "the signature does not verify …". Spec: exit 1.
    - `rights_claim.asserted_at` equal to the signer's `revoked_at` (and signed so): `FAIL`, S3, "… after its signing key was revoked at …".
    - No key history and no pin: Spec NOT PROVEN, exit 3. Today: `PARTIAL` (D4).

11. **T-ISBN-PREFIX** (D36).
    - Input: a signed edition record with `"isbn":"1234567890128"` (the check digit is valid; the prefix is not 978 or 979).
    - Spec: FAILED, exit 1 ("ED14" item 1).
    - Today: `verifySeal` S5 passes. `ibf-check.mjs` reports FAIL K10 (schema pattern), exit 1.

12. **T-PNG-ALLOWLIST** (`checkMedia("image/png", …)`).
    - A valid 1x1 non-interlaced PNG: `{ok:true}`.
    - The same with a `tEXt` chunk (correct CRC) before `IDAT`: `{ok:false}`, "PNG chunk tEXt not on the allow-list".
    - One byte `00` after `IEND`: "bytes after PNG IEND".
    - `checkMedia("application/pdf", any)`: `{ok:false}`, "no structural check for application/pdf: FAIL, not a note".
    - Spec: rule FAIL, result FAILED, exit 1.

13. **T-JPEG-APP14** (`checkMedia("image/jpeg", …)`).
    - Bytes (36): `FF D8 FF E0 00 10 4A 46 49 46 00 01 01 00 00 01 00 01 00 00 FF EE 00 0E 41 64 6F 62 65 00 64 00 00 00 00 00`.
    - Expect: `{ok:false}`, why begins "JPEG marker 0xffee not on the allow-list". Spec: exit 1.

14. **T-CSV** (`checkMedia("text/csv", …)`, UTF-8).
    - `a,b\n-5,2\n`: `{ok:true}`.
    - `a,b\n=1+1,2\n`: `{ok:false}`, "row 2: cell starts with a formula character (= + - @)".
    - `a,b\r\n1,2\r\n`: `{ok:false}`, "control or banned character (B2); CR is refused".
    - `a,b\n<b>,2\n`: Spec FAIL ("AT4"). Today: `{ok:true}` (D25).
    - `a,b\n+5,2\n`: Spec pass. Today: `{ok:false}` (D25).

15. **T-JSON-BLOB** (`checkMedia("application/json", …)`).
    - `{"a":1}`: `{ok:true}`.
    - `{"a":1.5}`: `{ok:false}`, `JSON: number "1.5" is not a plain integer (at byte 5)`.
    - `{"a":1,"a":2}`: `{ok:false}`, why begins `JSON: duplicate key "a"`.
    - 33 nested arrays: `{ok:false}`, why begins "JSON: nesting too deep".
    - `{"a":null}`: Today `{ok:true}`; the spec does not say (see O24).
