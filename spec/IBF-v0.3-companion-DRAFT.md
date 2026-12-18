# IBF v0.3 revision 2: companion specs (DRAFT)

**Status.** Draft text only; nothing here is built, certified, registered or published. Sources are the v0.3 draft, v0.2, the v0.2.1 addendum, SEALING.md, the red-team review ("RT n"), Jacinta's answers ("ANS n"), the implementer read ("IMPL n") and the reconciled ISBN paper. Where these do not settle a point the text says **OPEN:**. Words MUST, SHOULD, MAY as in RFC 2119.

**Precedence.** Where the addendum and v0.3 differ, v0.3 wins (ANS, contradictions 1 to 13). Changes ANS accepts for revision 2 are marked "(rev 2)"; they are accepted but not yet written into the main spec.

---

# PART A. Conformance classes

RT-C1 splits conformance into six classes. Each MUST needs a named test or an attestation form, or it becomes a SHOULD.

## A.1 State of the tests

- **Vector files that exist:** `vectors/ibf-seal-vectors-v2.json` (/1 seals, with negatives) and `vectors/ibf-range-vectors-v1.json` (the only normative range vectors, RT-B6).
- **Vectors wanted, not yet generated:** the 15 ids of IMPL section 4 (task T10), written `V-…` below.
- **Checker rules:** K1 to K11 have a reference validator with negative tests. K13 to K20 are specified, not built.
- **Vector set per K rule and per piece kind (RT-D1):** does not exist.
- **Class A black-box suite and Class B attestation (v0.2 section 12):** the suite does not exist.
- **Outside implementer from the text alone (RT-D1, ANS 29):** not met; the implementer read found checker and sealer NOT READY.
- **OPEN:** the attestation form for MUSTs no vector can test (most Reader, Server and Resolver rows). Until it exists, each "attestation" below is a MUST with no test, which RT-C1 does not allow.
- **OPEN:** "Class A" and "Class B" (v0.2 suite levels) clash with media class "A" (audio). A rename is not decided.

## A.2 Table

| Class | MUST | SHOULD | MAY | Tested by | Exact claim wording allowed |
|---|---|---|---|---|---|
| **Package** | Layout, ids, text and layers per v0.2 P1–P6, I1–I4, B1–B3, B7, Y1–Y6, Y9.<br>Public export holds nothing non-public (K11).<br>v0.3: `format: "ibf/0.3"` with /2 seals only (RT-B8); `~` id grammar (PV2); no floats in layer `value` (PV3); no unnamed fields or files (HD2, HD3); layer `value` at most 16,384 bytes of JCS, no layer kind `other` (HD4).<br>Blobs: allow-listed type, non-empty `description`, `source` present (AT2, AT8). | Cover every leaf with a provenance record (PR4; OPEN 3: SHOULD or MUST). | Omit `seal/` (v0.2 treats sealing as optional).<br>Seal `range` pieces beside `sections` layers (RG5).<br>Carry blobs. | K1–K11 (built); K13–K20 (not built).<br>Wanted: V-WIDTH, V-CHARS.<br>Per-kind vectors: none. | "PASS K1..K11 by <checker name, version>" (plus K13..K20 once built).<br>Not "sealed" or "verified" on a checker pass alone (X8). |
| **Sealer** | Sealed forms, JCS subset, tags, Merkle v2, manifest, payload and deterministic ML-DSA-87 signature as SEALING 2–8 and v0.3 sections 1 and 4.<br>Signed `public_count`; write `seal/history.json` and `seal/changes/<edition_id>.json`.<br>Refuse a payload that disagrees with `book.json`.<br>Refuse a `text-book/1` package with an `image` key, and a `page-image-book/1` leaf without one.<br>Gated salts written outside the package; signing seed never leaves the machine.<br>Hash blobs in blocks (AT12; not built).<br>(rev 2) Refuse to seal without a K19 pass; put `media_ruleset` in the payload (ANS 8; needs the sealer owner). | None stated in the inputs. | Hedged signing (RT-F13).<br>Derived decoys, at most `max(16, public_count)` (RT-HD1). | `ibf-seal-vectors-v2.json` (/1 only).<br>/2 vectors of v0.3 section 10(g): not written.<br>Wanted: V-TAG-PIECE, V-ROOT-ODD, V-SIG, V-HISTORY. | "Unchanged since signing" and "signed by this key" (SEALING 1).<br>"These exact claims were signed together" (PV8).<br>Never: the text is right, the rights are owned, who the publisher is, or when it was signed. |
| **Checker** | Refuse, never normalise (B2).<br>Unknown format is never PASS.<br>Take the root only from a verified signed payload (R4).<br>Take the citation as input; FAIL a proof for another passage, edition or digest (RT-CT8).<br>NOT PROVEN (exit 3) without a pin or trusted key history.<br>FAIL a hidden neighbour at index < `public_count` (PC2).<br>Say "order NOT audited" when it has no manifest (RT-F05).<br>Declare media classes T, A, V; never claim D; a blob of an unimplemented class FAILS (AT2, W7).<br>Never decode blob content beyond the structure walk (DOS5).<br>A hosted checker MUST NOT claim to verify class A or V blobs (RT-WEB); (rev 2) it reports "INCOMPLETE: n blobs not checked" (ANS 7).<br>Record checker name, version, rule-set version and blob hash. | (rev 2) Light framing parse: FLAC frames, inflate IDAT to exact size (ANS 4). | Check a `seal/anchor/` file only if the scheme's tool is present; otherwise report "anchor present, not checked" (ED6). | Rules S0–S6 and the negative cases in `ibf-seal-vectors-v2.json`; `ibf-range-vectors-v1.json`.<br>Wanted: V-SUPPORT, V-SELECTOR, V-RANGE-END, V-HIDDEN-AFTER, V-BUNDLE-ROOT, V-WRONG-PASSAGE, V-UNKNOWN-FORMAT, V-SIG, V-CHARS.<br>Media walker vectors: none. | Results: "PASS", "PASS (PARTIAL)", "NOT PROVEN", "FAILED" (SEALING 11); "UNKNOWN VERSION" (RT-B5).<br>Blobs: "structure checked" only; never "safe", "clean", "anonymous" or "verified true".<br>Rights: "rights: claimed by signer, not verified" (ANS 37). |
| **Reader** | Show the as-printed reading by default (B9).<br>Show `rights_claim`, authors, `made_by` and `checked_by` as "asserted by the publisher, unverified" (X7).<br>State which key it trusted (X8).<br>Refuse a history that does not extend the one it holds (ED7).<br>Refuse a lower N, or the same N with another root, when offered as CURRENT (X8, RT-B1).<br>Accept a citation with no check and no digest (CT4).<br>Never execute or auto-play a blob; show `description` (AT5).<br>Display ids, hashes and publisher strings in isolates (RT-BD).<br>Never show an ISBN for unsealed content (X5). | Show the ISBN, edition id and form on the title screen. RT-A3 says MUST; ANS 36 downgrades to SHOULD until the ISBN manual s.13 is read.<br>(rev 2) Show only the ISBN whose form, audience and product hash match what was loaded (ANS 31). | Cite a named range (RG3). | Attestation only (form OPEN).<br>Wanted: V-CITE-PARSE, V-CITE-CHECK, V-HISTORY. | "ISBN (stated by the publisher; not checked with any ISBN agency)", never styled as a verification result (ANS 14).<br>Not "sealed" or "verified" unless a verifier confirmed the signature under a key the reader names. |
| **Server** | S1–S13 of v0.2: read-only tools, citation on every base text, fixed error strings, report server version, format version and release root.<br>Gate gated units at query time, before ranking (Q4, Q5).<br>Refuse a string that fails B2; never return a cleaned one (RT-B18; closes contradiction 4).<br>MCP tools never return blob bytes (RT-B15).<br>Blob bytes: sealed `media_type` exactly, `nosniff`, `Content-Disposition: attachment`, separate cookieless origin with CSP `sandbox`, no server-side decode, no auto-play (v0.3 section 8b). | Add the `ibf:` string beside the template citation (CT5). | Ship five tools without `verify` (addendum B, v0.2 conformance).<br>**OPEN:** whether `verify` is required for v0.3. | Class A suite (does not exist): scored meaning-search questions, including variant spelling (Q3), and one leak test.<br>Otherwise Class B attestation. | "Serves release root <root>, edition <edition_id>".<br>Machine-made text labelled as such (S13).<br>Not "sealed" or "verified" on a checker pass alone (X8). |
| **Resolver** | CT6 steps 1 to 7.<br>Say "unpinned" for a citation with no edition id (CT1).<br>Refuse a wrong check (CT4).<br>Keep old editions resolvable (CT7; keeper not named, RT 26).<br>Report the cited edition's status and the latest edition's separately (RT-B4).<br>Show the signer fingerprint and "signer unknown" at least as prominently as any pass mark (RT-B16).<br>List corrections and withdrawals anchored on a cited piece (RT-F12).<br>Return the redaction notice instead of redacted content (RT-TD). | None stated in the inputs. | Accept the citation text after a fixed URL path (addendum A). | Attestation only (form OPEN).<br>Wanted: V-CITE-CHECK, V-CITE-PARSE, V-WRONG-PASSAGE. | "NOT PROVEN" unless the person gave a key they trust.<br>"superseded by r<N>" without calling the old edition invalid.<br>"withdrawn", said plainly.<br>(rev 2) "signer not pinned: this id is not unique" (ANS 16).<br>Never "verified" on a hash match alone (CT6). |

## A.3 Rules for every claim

1. A media pass has one label: **"structure checked"**. The full promise text is v0.3 section 8b. Its rev 2 rewording is accepted but not drafted: "contained only the allow-listed fields in table X" (ANS 3) and "container structure accounted; payload regions listed per format are not inspected" (ANS 4).
2. No class may say a text, a label, a rights claim, an ISBN or a publisher identity is "true", "verified true" or "checked", whether by seal or by checker (X7, PV8).
3. Signature validity and media conformance are two separate results (ANS 8).
4. **OPEN:** one result and exit-code table with precedence (IMPL 2.12).
   - Stated in the inputs: exit 0 for PASS and PASS (PARTIAL), 1 for FAILED, 2 for unreadable input, 3 for NOT PROVEN, 4 for UNKNOWN VERSION.
   - Not placed: INCOMPLETE and PASS-REDACTED, and the precedence between results.
5. **OPEN:** PNG, JPEG, WebP and several audio allow-tables are unwritten; until they exist those types FAIL (ANS 1, 18). Class M (GLB) is dropped from v0.3 (ANS 2). So no checker can yet claim a full class T.

---

# PART B. The `.ibf` container

## B.0 What is settled and what is proposed

**From the inputs:**
- RT-D4: the container is a zip whose first entry is `mimetype`, stored uncompressed, containing `application/vnd.ibf+zip`; the extension is `.ibf`.
- The zip refusal rules and the limits of SEALING sections 2 and 11.
- A package is a folder, or a zip of that folder, whose root name is the collection id (v0.2 section 1).
- ANS 21 (rev 2, accepted): blob entries stored uncompressed; no duplicate names; local header equals central directory; no data descriptors; no zip64; hash and walk in one read.

**Proposed here, awaiting owner decision:** every item marked **[P]** below. The spec owner decides text, the sealer owner decides reader limits, and governance items go to the project owner (ANS 9, 11).

**Naming [P].** "Bundle" means three things in the drafts (IMPL 3). This part calls the zip a **package archive**, as IMPL 2.13 suggests. `ibf-bundle/1` and `/2` stay the JSON proof files.

## B.1 Media type (PROPOSAL; registration is not done)

- Proposed media type: `application/vnd.ibf+zip`. Proposed extension: `.ibf`.
- **Nothing is registered with IANA.** No application has been made. The standards ladder puts a vendor-tree registration at rung 4, after a public spec and a conformance suite. Until then the string is a private label and may change.
- The `ibf:` citation scheme is not registered either (addendum A).
- **OPEN:** who files the registration and under which change controller (RT-D2, ANS 11).
- **OPEN:** whether the `+zip` suffix and the `vnd.ibf` name are acceptable to IANA; no input checks this.

## B.2 File layout

```
<name>.ibf                         a zip
  mimetype                         FIRST entry, stored (no compression)
  <collection>/                    exactly one package folder (v0.2 section 1)
    book.json
    pieces/<leaf>.jsonl
    layers/ lexicon/ images.json media/ search/ recipes.log
    provenance/provenance.jsonl    (v0.3 section 3)
    attachments.json attachments/  (v0.3 section 8)
    ipfs/cids.json                 (v0.3 section 7)
    seal/…                         (B.5)
```

1. `mimetype` MUST be the first entry, stored, containing the ASCII bytes of the media type (RT-D4).
2. **[P]** The content is exactly those bytes: no BOM, no trailing newline, no extra field in its local header. **OPEN:** RT-D4 does not say whether a newline is allowed.
3. **[P]** `mimetype` sits at the zip root, outside `<collection>/`. It belongs to the container, not the package: it is not a piece, is not sealed and is not listed in `book.json.files`. **OPEN:** P6 and HD3 forbid unnamed files inside a package; whether they apply to a file outside the package folder is not stated.
4. **[P]** Exactly one top-level folder. Its name MUST match the collection grammar and equal `book.json` `collection`. **OPEN:** more than one collection per archive.
5. **[P]** A reader identifies the type from the `mimetype` entry, never from the extension. A zip without it MAY be read as a plain "zip of the folder" (v0.2) but is not a `.ibf` package archive. **OPEN:** whether a v0.2 zip without `mimetype` stays acceptable for `ibf/0.3` packages.
6. A package archive holding only `seal/` is checked with `--seal-only`; the result is PARTIAL (SEALING 11, S1).

## B.3 Path rules (SEALING section 11; RT-B03 applies them to folders as well)

A reader MUST refuse an archive that has any of these:
- A path that is empty or absolute, starts with a drive letter, contains a backslash or NUL, or has a `.`, `..` or empty part.
- A symbolic link.
- A repeated name (zip64 included), or names equal after case folding or Unicode normalisation.
- Overlapping entries.
- An archive comment containing an end-of-central-directory signature.
- A JSON file whose `format` is `ibf-gated-salts/1` (SEALING 10).

Rev 2 additions (ANS 21):
- Local header fields equal the central directory.
- No data descriptors.
- No zip64. This conflicts with SEALING 11, which mentions zip64 archives. **OPEN:** the sealer owner has not confirmed.
- Blob entries are stored uncompressed, and hashed and walked in one read.

**[P]** Refuse encrypted entries and any compression method other than stored or deflate. **OPEN:** the inputs name no method list.

**[P]** PV2's Windows reserved names (`con`, `nul`, `aux`, `prn`, `com1`..) are refused in any path part. **OPEN:** the inputs state this for `<local>` only.

## B.4 Limits

| Limit | Value | Source |
|---|---|---|
| Entries | at most 100,000 | SEALING 2 and 11 |
| Per file | 20,971,520 bytes, declared or actual | SEALING 2 and 11 |
| `seal/manifest.json` | exempt, up to 67,108,864 bytes | RT-DOS4 |
| Audio blob | up to 134,217,728 bytes | AT3; needs the sealer change (OPEN 4, AT12) |
| Video blob | up to 536,870,912 bytes | AT3 (settled by the project owner); needs the same sealer change |
| Blob total | 1,610,612,736 bytes, one total | DOS4, ANS 19 |
| Blob count | at most 5,000 | AT3 |
| Archive total | 2,147,483,648 bytes | SEALING 2 |
| Compression ratio per entry | **[P]** at most 100:1, inflate streamed and stopped at the declared size | by analogy with the walker inflate cap (v0.3 section 8b) |
| JSON Lines record | at most 1,048,576 bytes | DOS1 |

**OPEN:**
- The sealer's reader is at 20 MiB per file today; the per-class caps are not built.
- AT3 says the package total "stays above" the blob total plus the text. That sentence is unclear (RT 19), and the present total cap may not fit a full blob total plus scans.
- No input sets a compression ratio for zip entries; RT 21 names only a 1000:1 deflate bomb as the risk.
- Whether the total is counted on compressed or uncompressed bytes. **[P]** uncompressed, both declared and actual.

## B.5 How the seal files are found

A reader MUST NOT search the archive for seal files; the paths are fixed, relative to `<collection>/`:

| File | Path | Source |
|---|---|---|
| Manifest | `seal/manifest.json` | v0.2 section 1 |
| Release payload and signature | `seal/release.json`, `seal/release.sig` | v0.2 section 1 |
| Key history | `seal/publisher-key.json` | SEALING 9 |
| Edition record and signature | `seal/editions/<edition_id>.json`, `.sig` | X5 |
| History (/2) | `seal/history.json` | ED7 |
| Change list (/2, N above 1) | `seal/changes/<edition_id>.json` | ED8 |
| Time anchor (optional, unsigned) | `seal/anchor/<edition_id>.<scheme>` | ED6 |
| Redactions | `seal/redactions/<edition_id>.json` | RT-TD; rev 2 changes this to a signed log (ANS 10), text not written |

1. The seal version comes from the `format` field of `manifest.json` and `release.json`. It never comes from the media type or the extension. An unrecognised `format` gives UNKNOWN VERSION, exit 4.
2. No `seal/` folder: the package is unsealed, with no root to report (X6). A partial `seal/` FAILS S0.
3. The key in `seal/publisher-key.json` is trusted only through a pin or a trusted key history from outside the archive; otherwise the result is NOT PROVEN (SEALING 9).
4. Nothing under `seal/` is itself a sealed piece (PV5).
5. **OPEN:** the SHA3-384 of the zip (SHOULD in RT-A6; MUST for ISBN-bearing bundles in ANS 15). Where the hash is published and how it avoids hashing itself are not specified.

## B.6 How a reader handles a bad zip

1. **Refuse, never repair.** No recovery mode, no scan for a second central directory, no "last entry wins". This follows the SEALING 11 refusal list and the "refuses, never normalises" principle of B2.
2. **[P]** Check in this order, before any content is parsed or shown:
   1. The first entry is `mimetype`, stored, with the exact bytes.
   2. The central directory against B.3 and B.4, using declared sizes.
   3. Streamed extraction with actual sizes and the ratio enforced, stopping at the first breach.
   4. Only then K and S rules.
3. **[P]** Nothing is written to disk outside a fresh directory, and no entry is opened by a viewer before step 2.2 passes.
4. Exit code: unreadable input is exit 2 (SEALING 11; v0.2 section 11, where it is itself marked "proposed"). **OPEN:** whether a readable zip that breaks a B.3 or B.4 rule is exit 2 or FAILED (exit 1). **[P]** exit 2 with a fixed reason string, because no K or S rule has run.
5. Error text is a fixed string that names the rule. It never echoes entry names from the archive (by analogy with S11; **[P]** for offline tools).
6. A reader that refused an archive MUST NOT show any of its content, title or ISBN, and MUST NOT report any seal result for it **[P]**.
7. A hosted checker is bound by RT-WEB. It may not claim to check class A or V blobs inside an uploaded archive, and reports INCOMPLETE (rev 2). **OPEN:** the upload size a hosted checker accepts.

## B.7 Awaiting owner decision

1. The media type string, its registration and the change controller (B.1).
2. The `mimetype` newline rule and whether the entry is exempt from P6 and HD3 (B.2).
3. One collection per archive; the fate of a v0.2 zip without `mimetype` (B.2).
4. The zip64 ban against SEALING 11; the allowed compression methods (B.3).
5. The compression ratio; the total cap against the blob caps; the sealer's per-class reader limits (B.4).
6. The zip hash rule for ISBN-bearing archives (B.5).
7. The exit code for a rule-breaking zip; the result table (B.6, A.3).
8. The name "package archive" in place of "bundle" (B.0).