# Seal and sign (IBF sealed level, format version 1)

Status: DRAFT, 16 Dec 2026 (fix round after review). Reference implementation: the `ibf-seal` crate in this repository. Test vectors: `vectors/ibf-seal-vectors-v2.json` and, for range proofs, `vectors/ibf-range-vectors-v1.json` (made by `tools/make_range_vectors.py`, a second implementation that builds the explicit tree instead of the Rust recursion). Everything below can be built from this text and checked against those vectors.

A hosted option is planned. Today you seal and sign on your own device with the tool in this repository; no one else ever holds your signing key.

## 1. What a seal says, and what it does not

A seal lets anyone, offline, check that the pieces of a book release (every page image and every line of text) are exactly the ones a publisher signed, and that none was added, removed or changed since. It says "unchanged since signing" and "signed by this key". It does not say the text is right, that the publisher owns the rights, who the publisher really is (you confirm that by pinning a key, section 9), or when the signing happened (section 12).

## 2. Conventions

- **Hash.** SHA3-384. Written as 96 lowercase hex characters.
- **Domain tag.** Every preimage starts with an ASCII tag: `IBF_PIECE_v1`, `IBF_GATED_PIECE_v1`, `IBF_MANIFEST_v1`, `IBF_RELEASE_v1`, `IBF_EDITION_v1`, `IBF_KEYROTATE_v1`, `IBF_KEYREVOKE_v1`, and for the tree `IBF_LEAF_v2`, `IBF_NODE_v2`, `IBF_EMPTY_v2`, `IBF_ROOT_v2`. A future format version uses new tags.
- **Canonical bytes.** JSON Canonicalization Scheme (RFC 8785) over a narrow subset: objects, arrays, strings, integers with absolute value at most 2^53 - 1, booleans. No floats, no `null`; an absent value is written as the empty string `""`, and a field the format says is "always present" is never omitted (leaving it out gives a different digest). Object keys are ASCII, sorted by byte order. Output is UTF-8 with no spaces. Inside strings only `"` (as `\"`) and `\` (as `\\`) are escaped; `/`, non-ASCII characters and U+2028 are written as themselves in UTF-8 (control characters are refused, below). A writer that escapes any other character gives wrong bytes.
- **Input JSON.** Every JSON file the tool reads (book.json, pieces, the seal files) is parsed strictly: an integer must be an integer token (`5`, not `5.0`, `1e0` or `-0`), a repeated object key is refused (not "last wins"), and an invalid or lone UTF-16 surrogate escape is refused. Stored files may be any valid JSON text (pretty-printed or not): digests are always over the canonical bytes of the parsed value, not over the stored file bytes.
- **Text is sealed as given.** Every string must already be Unicode NFC and contain no character below U+0020. A checker refuses anything else; it never normalises. NFC depends on the Unicode data version: the reference checker states which version its tables are (Unicode 18.0 at this writing, printed in every report). A string holding characters assigned after the version a checker knows can get a different verdict from a checker with older tables; publishers should keep to characters assigned in Unicode 15.1.
- **Time.** RFC 3339 UTC with a `Z` suffix and whole seconds: `YYYY-MM-DDTHH:MM:SSZ`. It must be a real Gregorian date (leap years honoured) and seconds 00 to 59. Such strings compare correctly as text.
- **Limits (reading a folder or a zip).** 20,971,520 bytes per file, 2,147,483,648 bytes in total, 100,000 files.

- **Characters.** Text is NFC and holds none of the characters spec rule B2 bans: C0 and C1 controls (U+0000-001F, U+007F-009F), bidi overrides and isolates (U+202A-202E, U+2066-2069, U+200E, U+200F), U+200B, U+2060-2064, U+FEFF, and tag characters (U+E0000-E007F). U+200C and U+200D are allowed. "Unassigned code point" is NOT checked by the sealer (it would need a pinned Unicode table); that part of B2 stays a review matter.

## 3. Ids

- Collection id: lowercase letters and digits in groups joined by single hyphens, 3 to 64 characters, e.g. `ani-1913-v2`.
- Release tag: one or more segments joined by `/`; each segment starts with a lowercase letter or digit and continues with lowercase letters, digits, `.`, `_` or `-`; at most 128 characters. The tag is opaque.
- Leaf (page) id: `<collection>/<4 to 6 digits>`, e.g. `ani-1913-v2/0016`.
- Line id: `<leaf id>/<zone letter><2 or 3 digits>` where the zone letter is one of `r t f c h p`, e.g. `ani-1913-v2/0016/t03`.
- Edition id: `<collection>.r<N>` with N from 1 to 9999 and no leading zero, e.g. `ani-1913-v2.r1`. The part before the dot must equal the collection.
- Within one manifest the digit width of leaf ids is fixed and the digit width of line numbers (the digits after the zone letter) is fixed.
- Public ids are compared by byte order of the whole id string.

## 4. Pieces

A piece is one citable thing. Version 1 has two kinds. Only the fields listed here are sealed; anything else in the package (word boxes, layout, review marks, layers) is not.

**Line**, sealed form: `{"id", "kind":"line", "zone", "text"}`. `zone` must equal the zone letter of the id. `text` is the line exactly as stored in the package (as printed, or as corrected, per `text_basis`, section 7), nothing trimmed, nothing added.

**Leaf (page image)**, sealed form:
`{"id", "kind":"leaf", "printed_page", "image":{"media_type", "sha3_384", "bytes", "source_sha256"}}`.
`printed_page` is a JSON string (`"342"`, `"xiv"`, or `""`), never a number. `media_type` is `image/webp`, `image/png` or `image/jpeg`. `sha3_384` is the plain SHA3-384 (no tag) of the exact stored image file bytes and `bytes` is its length (a JSON integer above 0); the sealer computes both from the file named in `images.json`, and refuses a package whose piece record disagrees. `source_sha256` is the SHA-256 of the original scan as 64 lowercase hex characters, or the empty string if the publisher records none. It is always present in the sealed form; a record where it is present but not a string is refused.

**Public piece hash:** `h = SHA3-384("IBF_PIECE_v1" || JCS(piece))`.

**Gated piece commitment:** `g = SHA3-384("IBF_GATED_PIECE_v1" || salt || JCS(piece))`, with `salt` 32 fresh random bytes per piece per release. The salt is private to the publisher. The reference tool writes all salts to one file the publisher names (outside the package), and `grant` writes a file with one piece's salt to hand to one reader; handing over the whole file grants everything.

**What gating hides, and what it does not.** The commitment hides a gated piece's content. Decoys (entries of 48 random bytes written as 96 hex characters, indistinguishable from a commitment) hide HOW MANY pieces are gated. They do not hide WHERE: line and leaf ids are dense numbers, so a gap in the public numbering (a missing `t03`, a missing leaf `0017`) shows the id, and so the position and zone, of a gated piece. A publisher who needs positions hidden must not use sequential citable ids for those pieces, for example by giving gated material ids from a separate range or collection; this version does not do it for you.

## 5. Manifest (`seal/manifest.json`)

```
{"format":"ibf-manifest/1","collection","release","count",
 "public":[{"id","h"}, ...],      sorted by id in byte order, ids unique
 "gated":["<g or decoy>", ...]}    sorted by hex string, byte order
```

- **Leaf order:** every `h` in `public` order, then every entry of `gated`.
- `count` is the number of leaves (public entries plus gated entries). All leaves must be distinct.
- `manifest_hash = SHA3-384("IBF_MANIFEST_v1" || JCS(manifest))`.

## 6. The tree: Merkle v2

The release root commits to the ordered leaf list. The tree has RFC 6962 shape with no duplicated nodes, and the number of leaves is bound into the root. All hashes are SHA3-384 over the ASCII text shown, where `x` and `y` are 96-character hex strings used as text, not decoded:

```
leaf_hash(x)   = H("IBF_LEAF_v2" + x)
node_hash(x,y) = H("IBF_NODE_v2" + x + y)
empty          = H("IBF_EMPTY_v2")
subtree(list of hashes):
   if one hash: return it
   k = the largest power of two strictly below the length n of the list
   return node_hash(subtree(first k), subtree(the rest))
plain_root(leaves) = empty                              if there are no leaves
                   = subtree([leaf_hash(l) for each l]) otherwise
release_root       = H("IBF_ROOT_v2" + decimal(count) + ":" + plain_root(leaves))
```

`count` is written in decimal with no padding. Each leaf must be exactly 96 lowercase hex characters.

**Inclusion proof** for the leaf at index `i` of `n`: the sibling hashes from the leaf level upward, built as in RFC 6962 section 2.1.1 (for a list of hashes d and index m: if there is one hash the path is empty; else with k as above, if m < k the path is path(m, first k) followed by subtree(rest), otherwise path(m - k, rest) followed by subtree(first k)).

To check a proof: **fail at once if `i >= n` or `n < 1`.** Then with `r = leaf_hash(leaf)`, `f = i`, `s = n - 1`, for each sibling `p` in order: if `s` is 0 fail; if `f` is odd or `f == s`, set `r = node_hash(p, r)` and, if `f` is even, shift both `f` and `s` right until `f` is odd or zero; otherwise set `r = node_hash(r, p)`; then shift `f` and `s` right once. Accept only if `s` ends at 0 and `H("IBF_ROOT_v2" + n + ":" + r)` equals the release root. The root must come from a release payload whose signer you have confirmed (section 9), never from the proof file itself; the proof's collection and release must equal the verified ones.

**Range proof (`ibf-proof/2`)** for a run of consecutive leaves (a page and all its lines, a page range, or any run of public pieces). The tree, the root and the signed payload are unchanged. The file holds `collection`, `release`, `selector` (`{"prefix": "<id>"}`: that id and everything under it, or `{"range": ["<first id>", "<last id>"]}`), `leaf_count`, `run_start`, `before`, `pieces`, `after`, `support`, `release_root`. `pieces` are the sealed pieces of the run in order. `before` is the piece at `run_start - 1` and `after` the piece at the end of the run plus one, each written in full (`{"piece": {...}}`), so a reader can see which pieces sit just outside the run. `before` is `null` only when the run starts at leaf 0, `after` is `null` only when the run ends at the last leaf. After the last public piece the next leaf may be a gated commitment or a decoy: `after` is then `{"hidden": "<96 hex>"}`.

`support` lists the hashes of the maximal subtrees that lie outside the known leaves (the run plus its two neighbours), left to right, where the tree is split as above. To check: set `known` to the leaf hashes of `before`, `pieces` and `after` in order (each a recomputed `piece_hash`) and `lo` to `run_start - 1` (or `run_start` with no `before`). Walk the tree for `leaf_count` leaves: a subtree with no known leaf takes the next hash from `support`; a leaf takes its `leaf_hash`; any other subtree is `node_hash(left, right)`. Fail if `support` runs out or has any hash left over, or if the bound root differs from the signed `release_root`. Also fail unless the ids are strictly ascending in byte order (`before`, every piece, `after`) and `before` is named. With a `prefix` selector, every piece must be that id or sit under it and neither neighbour may, which proves nothing under that prefix was left out. With a `range` selector the first piece must be the first id. The run ends at the last id, EXCEPT that when the last id is a leaf id the run MUST end with that leaf or the last piece under it, and no piece under that leaf may follow (a page range includes the page's lines). "Nothing left out" holds IF the release's manifest is sorted by id. A proof checker without the manifest cannot audit that order, so it says so ("order NOT audited"); a full `verify` (S1) audits it. Every piece in a proof must have exactly the sealed fields and no others.

Limit, stated plainly: a `hidden` neighbour cannot be told from a public piece whose id was withheld, because the release does not say how many leaves are public. A run that ends at the last public piece is therefore proven to be consecutive leaves of the release, but its END is reported as not proven complete (`PARTIAL`). A run that ends before the last public piece names its neighbour and is fully proven.

**Proof bundle (`ibf-bundle/1`).** One file with `proof` (an `ibf-proof/1` or `/2`), `release` (the `release.json` object), `release_sig` (the `release.sig` text) and `publisher_key` (the `publisher-key.json` object). A checker needs nothing else: it checks the release shape, `release_digest` and the ML-DSA-87 signature under the key history (section 9), takes the root only from that signed release, then checks the proof against it. The proof's own `release_root` field must EQUAL the signed release's (else FAIL), for both proof formats, although the checker never takes the root from the proof. A pin is used like this: with a trusted key history, the pin must be a key in that history; with no trusted history, the pin must be exactly the key that signed the release (the bundle's own history is not trusted, so a pin on an older key of the same publisher does not pass on its own). Without `--pin` or a trusted key history the answer is NOT PROVEN (exit 3): the signature is valid, but the signer is only the key the file names. The bundle holds no package text beyond the proved pieces and no images. It also carries, when the package has one, the signed edition record that names this release (`edition` and `edition_sig`): a checker verifies it under the same key history and compares `sealed_release` and `release_digest` with the signed release. **The citation is an input.** A checker given a citation MUST FAIL unless the proof, the signed release and the signed edition record are what it says: `--expect-prefix` or `--expect-range` against the proof's `selector`, `--expect-piece` against an `ibf-proof/1`, `--expect-edition` against the signed edition record's `edition_id` (a bundle without an edition record cannot answer an edition citation), `--expect-digest` (16 hex characters or more) against the signed `release_digest`. A valid proof for another passage, edition or release must never print PASS for the one that was cited.

Because leaves are distinct and the count is bound into the root, `[a,b,c]` and `[a,b,c,c]` cannot share a root, and a manifest that repeats a leaf is refused outright.

## 7. Release payload (`seal/release.json`) and signature

```
{"format":"ibf-release/1","publisher","collection","release","count",
 "release_root","manifest_hash","prev_release_root",
 "sig_alg":"ML-DSA-87","text_basis":"as-printed"|"corrected",
 "embeddings_manifest_hash",
 "rights_claim":{"claimant","basis","asserted_at"}}
```

- `publisher` and `claimant` are non-empty strings naming the publisher (for example a DID). `prev_release_root` is `""` for a first release, otherwise the previous release's root.
- `embeddings_manifest_hash` is always present: `""` when there is none, otherwise 96 hex characters. Omitting it and writing `""` give different digests; the reference sealer writes `""`.
- `text_basis` says what every line `text` is: as printed, never changed, or after corrections. It is required, signed, and must equal the package's `book.json` `text_basis`.
- `rights_claim` records who asserted what and when. It is a statement by the publisher, not proof of copyright.
- `release_digest = SHA3-384("IBF_RELEASE_v1" || JCS(payload))`.
- **Signature.** Pure ML-DSA-87 as in FIPS 204 (`ML-DSA.Sign`, Algorithm 2, with a context string), not HashML-DSA, in the deterministic variant (the 32-byte `rnd` is all zero). The context is the ASCII bytes of `ibf-release-v1`. The message is the 48 raw bytes of `release_digest`, so the signed value is the FIPS 204 `M' = 0x00 || len(ctx) || ctx || message`. `seal/release.sig` holds the signature (4627 bytes) as exactly 9254 lowercase hex characters followed by one newline; anything else (uppercase, spaces, no newline, extra lines) is refused. Version 1 seals use ML-DSA-87 only.
- **Keys.** The signing key is the 32-byte seed `xi` of FIPS 204 `ML-DSA.KeyGen_internal` (reference tool seed files hold these 32 bytes raw, or as 64 hex characters). The public key is the 2592-byte `pkEncode` output. It was cross-checked with a second library, section 13.

## 8. Edition record (`seal/editions/<edition_id>.json` and `<edition_id>.sig`)

```
{"format":"ibf-edition/1","collection","edition":"<free text>",
 "edition_id":"<collection>.r<N>","form":"bundle"|"epub"|"pdf",
 "sealed_release":"<release_root>","release_digest":"<release_digest>","isbn":"" or 13 digits}
```

A `publisher` string field is also allowed. `edition` is free text (a string); the reference sealer writes `Digital edition N.0`. The file is named after the edition id, e.g. `seal/editions/ani-1913-v2.r1.json`, with its signature beside it as `ani-1913-v2.r1.sig`.

- `edition_hash = SHA3-384("IBF_EDITION_v1" || JCS(record))`.
- **Signed.** The `.sig` is ML-DSA-87, deterministic, context `ibf-edition-v1`, over the 48 raw bytes of `edition_hash`, in the same hex form as `release.sig`, by a key valid in the publisher's key history (section 9). An edition record with no signature, or one that was edited after signing (ISBN, label, form, publisher), is refused; a record dropped in by anyone else is refused.
- Every record in a sealed package carries a non-empty `sealed_release` and `release_digest` (an unsealed draft record does not belong in a sealed package). An ISBN needs a correct ISBN-13 check digit. A record whose `sealed_release` equals this release's root must also carry this release's `release_digest`. Records for other releases are checked for shape and signature only.

## 9. Publisher key, history, rotation, revocation, pinning (`seal/publisher-key.json`)

```
{"format":"ibf-publisher-key/1","publisher","sig_alg":"ML-DSA-87",
 "keys":[ {"fingerprint","public_key","valid_from",
           "endorsement":{"by","signature"}   (every key after the first),
           "revocation":{"revoked_at","signature"}   (only if revoked)} , ... ]}
```

- `public_key` is the raw ML-DSA-87 public key as lowercase hex. **Fingerprint = SHA3-384 of the raw public key bytes**, lowercase hex.
- **The seed never leaves the publisher's machine**: it is never written into a package, a log or a message. Pass it to the tool as a file path, or pipe it to standard input; never type it into a terminal (a terminal echoes it).
- **History.** `keys` lists the keys the publisher has used, oldest first; the last is current. No key may appear twice, and `valid_from` never goes backwards.
- **Rotation.** The current key signs the new one: ML-DSA-87 deterministic, context `ibf-key-rotate-v1`, message `"IBF_KEYROTATE_v1"` followed by the ASCII text `<publisher>|<old fingerprint>|<new valid_from>|` followed by the raw new public key bytes. The new entry carries `endorsement.by` (the old fingerprint) and the signature.
- **Revocation.** A record on the revoked key's entry: `revoked_at` and a signature by the revoked key or any later key in the history, context `ibf-key-revoke-v1`, message `"IBF_KEYREVOKE_v1"` followed by the ASCII text `<fingerprint>|<revoked_at>`. A release (or edition) signed by a key is refused if its `rights_claim.asserted_at` is at or after that key's `revoked_at`. A key entry whose `valid_from` is at or after its endorser's `revoked_at` is refused (a revoked key cannot endorse later keys).
- **What a bundle's own history proves, and what it does not.** The history inside a bundle proves only that the chain is internally consistent. Anyone who holds a stolen old key can make a bundle with a short, unrevoked history, or a fork that appends their own key; the bundle will look consistent. Revocation and rotation protect only a reader who has the publisher's current history from a channel they trust: the publisher's own site, a registry, or a history file they pinned earlier. So:
  1. **Trusted history.** `verify --key-history <publisher-key.json>` takes such a file. The bundle's history must be equal to it or an older prefix of it (a fork or rewrite is refused), the signer is looked up in the trusted copy, and revocations are taken from the trusted copy.
  2. **Pin.** `--pin <fingerprint>` states a key you trust. With no trusted history, the pin must be the key that signed the release (it does not follow a rotation, because a pin on an old key would trust any fork from it forever). With a trusted history, the pin must be one of its keys. A pin on a key is only as good as that key's secrecy.
  3. **No pin and no trusted history** means the checker knows only which key the bundle itself names. Every rule may pass, but the result is reported **NOT PROVEN**, rotation and revocation are reported "not checked", and the exit code is not 0.
- **Backdating.** `asserted_at` is the publisher's own claim. A thief with a revoked key can write an `asserted_at` before the revocation time. Until releases are anchored (section 12) a revocation cannot stop that. On a compromise, revoke from the earliest time the key could have leaked, and treat every release of that key without a public timestamp proof as doubtful.

**Your key file.** `ibf-seal keygen --out <file>` writes a 32-byte seed as a plain, unencrypted file (never overwrites; owner-only: mode 600, or an owner-only ACL on Windows that the tool reads back and warns about if it failed). The file IS your signing key: anyone who copies it can sign as you. Keep it on an encrypted disk or a hardware-backed store; never in OneDrive, Dropbox, iCloud, Google Drive or a git work tree (keygen warns if it is). It is your ONLY copy and there is no recovery: if it is lost, you start a new key and a new history, and readers see the break. Back it up offline, encrypted. Signing is deterministic (FIPS 204 allows it; verifiers accept any valid signature); a fault-injection attack on your own machine is a risk the docs name, so sign only on a machine you trust. Keygen prints the public key fingerprint on standard output and its warnings on standard error: compare the fingerprint with the one a registry shows you, and keep a copy offline. The library is the RustCrypto `ml-dsa` crate, pinned at 0.1.1; no independent audit of it is known (a second library, `@noble/post-quantum`, reproduces the signatures byte for byte).

## 10. Package inputs the sealer reads, and how it writes

`book.json` (collection, release, `text_basis`), `pieces/<leaf digits>.jsonl` (one JSON record per line: the leaf record and its line records; extra fields in a record are ignored and not sealed), `images.json` and the image files. `images.json` is `{"collection", "visibility", "leaves": {"<leaf digits>": {"file": "<relative path>", ...}}}`; only `leaves.<digits>.file` is used, and it must be a safe relative path (section 11, Bundles). Folders are read under the same limits and rules as zips: no symbolic links, no names equal after case or Unicode folding.

The sealer builds the whole new `seal/` in memory, checks it, then (1) writes the gated salts file first (create-new, owner-only; its path must resolve to somewhere outside the package, a bare file name included; if that fails nothing else is written), (2) writes `seal.new/` and renames it into place. A failed seal leaves the previous `seal/` untouched. A package must never carry a gated-salts file (a JSON file whose `format` is `ibf-gated-salts/1`); the checker refuses one.

## 11. What a checker does (offline)

A checker needs the package (or a bundle holding at least `seal/`) and, to prove anything, a pinned fingerprint or a trusted key history (section 9). It runs these rules; rule ids match IBF formats section 7 items 1 to 6, with S0 added for shape. Each failure names the rule and the piece id (`-` when none). The result is one of FAILED (a rule failed or was left unrun; exit 1), NOT PROVEN (every rule passed, signer not confirmed; exit 3), PASS (PARTIAL) (confirmed, but some checks were skipped by request, listed in the output; exit 0), or PASS (exit 0). Unreadable input exits 2.

- **S0 Shape.** `seal/manifest.json`, `release.json`, `release.sig` and `publisher-key.json` exist and parse strictly; fields are exactly those allowed, with the right types; every id, the collection and the release tag follow section 3; `sig_alg` is `ML-DSA-87`; `asserted_at` is a valid time; release and manifest name the same collection and release; the signature file is strict; no file holds gated salts.
- **S1 Pieces.** Manifest ids are unique, in byte order, with fixed digit widths. Each piece in the package is rebuilt in sealed form, its `h` recomputed and compared; for a leaf the stored image file is hashed and its hash and length compared with the piece record. Every sealed piece must be in the package, and the package must hold no piece that is not in the manifest. A bundle that holds only `seal/` is checked with `--seal-only`: S1 is then reported as SKIP (not checked), the result is marked PARTIAL, and the `book.json` comparisons in S3 are skipped too. `--no-media` (pieces present, image files absent) is also marked PARTIAL.
- **S2 Leaves, count, root.** All leaves are distinct; `gated` is sorted; manifest and release `count` equal the number of leaves; the recomputed `release_root` and `manifest_hash` equal the payload's.
- **S3 Release and signature.** `release_digest` is recomputed; `text_basis` and the release tag equal `book.json`'s; the key history parses (fingerprints, no repeats, every endorsement, every revocation); with `--key-history`, the bundle's history is a prefix of it; the signature verifies under a key in the history; that key was not revoked at or before `asserted_at`; pin and trust as in section 9. **Key window:** the release's `asserted_at` must not be before its signing key's `valid_from` and must be before the `valid_from` of the next key in the history (a rotated-out key cannot sign new releases).
- **S4 Anchor.** Version 1 has no anchor format. Reported SKIP.
- **S5 Edition.** Every edition record has the shape, name and ISBN rules of section 8 and a valid signature; one whose `sealed_release` is this release's root must carry this release's digest. SKIP if there is no edition record for this release.
- **S6 Granted reader.** Given the salts and the decrypted pieces for gated entries, each recomputed commitment must appear in the manifest's `gated` list. Skipped when no salts are given.
- **Reporting.** Nothing is "mostly valid": the report lists every rule with PASS, FAIL, SKIP or not run.

**Bundles.** A bundle is a zip. A reader of untrusted zips must refuse: a path that is empty, absolute, starts with a drive letter, contains a backslash or a NUL, or has a `.`, `..` or empty part; a symbolic link; a repeated name (in any archive, including zip64); names that are equal after case folding or Unicode normalisation; overlapping entries; an archive comment containing an end-of-central-directory signature; a file over 20,971,520 bytes (declared or actual); more than 2,147,483,648 bytes in total; or more than 100,000 files. The reference reader uses the zip library's own duplicate and overlap checks for these.

## 12. Timestamps and anchoring (not built in version 1)

`asserted_at` is the publisher's own claim. To fix a release in time, take the `release_digest` and have it timestamped by a public timestamping service of your choice (OpenTimestamps, or any other public timestamp or transparency service) and keep the proof with the release. A later format version can define where the proof lives; version 1 does not, and a checker reports rule S4 as skipped.

## 13. Test vectors and the reference tool

`vectors/ibf-seal-vectors-v2.json` holds, from fixed test seeds (A = bytes 0 to 31, B = bytes 32 to 63): piece hashes including a line with non-ASCII characters, `"`, `\`, U+2028 and an astral character (with the UTF-8 bytes of its canonical form in hex), a leaf with an empty `source_sha256`, a gated commitment, the manifest hash, Merkle v2 roots for 0, 1, 2, 3, 4, 5, 7 and 8 leaves, inclusion proofs (and a refused `i >= n` proof), the release digest, the deterministic ML-DSA-87 signature, signed editions (one with a valid ISBN), a key history with a rotation endorsement and a revocation (message bytes and signatures), and negative cases, each with the rule that must refuse it. `tools/make_vectors.py` is a second implementation in the Python standard library that reproduces every value except the signatures; `tools/noble_check.mjs` verifies every signature in the file with a second ML-DSA library, `@noble/post-quantum` (checked with version 0.8.0): all signatures verify, wrong-context and flipped signatures are refused, and that library's own deterministic signatures equal the Rust ones byte for byte.

Reference tool commands: `keygen`, `fingerprint`, `seal`, `verify`, `proof`, `proof-range`, `verify-proof`, `verify-bundle`, `grant`, `rotate`, `revoke`. Run `ibf-seal --help`.
