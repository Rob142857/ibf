# ibf-check: the IBF package checker

Checks a book package folder against IBF v0.2 rules K1 to K11. Offline. No dependencies. One file.

**You need:** Node.js 20 or newer. Nothing else. No account, no network, no keys.

## Run it
From the root of this repo:

```
node tools/ibf-check/ibf-check.mjs examples/sample-book
```

One line per rule: `PASS K1`, or `FAIL K6: <what is wrong>`. Exit code 0 = all pass, 1 = something failed, 2 = the folder cannot be read.

Options:

```
node tools/ibf-check/ibf-check.mjs <package-folder> --json            # one JSON object per rule
node tools/ibf-check/ibf-check.mjs <package-folder> --schemas <dir>   # use other schemas (default: spec/schemas here)
node tools/ibf-check/ibf-check.mjs <package-folder> --key-history <file>   # K12: verify the seal through `ibf-seal` with a key file YOU pinned, kept OUTSIDE the package. PASS only if ibf-seal exits 0; no binary or no key = SKIPPED; key inside the package = NOT PROVEN (spec X8)
```

## Run its tests
```
node --test tools/ibf-check/test/ibf-check.test.mjs tools/ibf-check/test/ibf-check-negative.test.mjs
```
Expect 41 pass, 0 fail. The sample book must pass first. Then 26 broken copies must each be caught. Each copy breaks one thing.

## Profiles
The checker reads `profile` in `book.json`. `page-image-book/1` is the default (every leaf has a page image). `text-book/1` has no page images: `images.json` and `media/` must be absent, a leaf must not carry `image`, `width`, `height` or `box` (K1, K2, K7 inverted), and the K9 leaf form has no `image`. Its seal proves the lines are unchanged since sealing, not that they match any picture. The leaf form used by K9 for this profile is the one the sealer writes.

## What the rules check
K1 layout. K2 every file fits its schema. K3 text is NFC and each line is its words joined by one space. K4 ids: grammar, unique, parents exist, digit width. K5 counts match. K6 layers: valid, anchors exist, a correction's `before` text really is in the line (as-printed books). K7 images. K8 search chunks (a chunk may not be more visible than its source). K9 seal manifest piece hashes (SHA3-384 over JCS). K10 edition record and ISBN check digit. K11 a public export holds nothing non-public.

K9 does not check the Merkle root or signatures. `verifySeal` does (below), as does the sealing tool (K12). See `docs/SEALING.md`.

## Check the whole seal in JavaScript
`verifySeal(files, publisherKeyJson, { now, pin, noMedia, caps })` does what `ibf-seal verify` does for a v0.2 package, in plain JavaScript (Node, Workers, browsers; no files, no network). It rebuilds every piece, the Merkle v2 root and the release digest, then checks the ML-DSA-87 signature (context `ibf-release-v1`) against the key history, the key's validity window, revocation, and any edition record.

It returns `{ result, rules: [{ rule, ok, status, what, piece }], trusted, partial, notes, info }`. `result` is `PASS`, `FAIL`, `PARTIAL` or `UNKNOWN_VERSION`. `PASS` needs a trusted key history (or a pin). With none, the best you get is `PARTIAL`: the seal is sound but the signer is only the key the package names. `UNKNOWN_VERSION` means a seal file is not format `/1`. Caps: 20,000 files, 20 MiB a file, 128 MiB in all, 500,000 pieces, 32 keys. `sha3Hex` is exported too.

`PASS` says these bytes are what the publisher sealed. It does not say the text is right.

Known limits: the NFC test uses the Unicode tables of the JavaScript runtime, and the Rust sealer pins its own version, so a very new character could differ between them. Piece files, `images.json` and `book.json` may not hold floating-point numbers (stricter than the Rust sealer). JSON is read strictly (no duplicate keys, no BOM).

## Licence
Apache-2.0 (see `LICENSE`). Written to the rules in `spec/IBF-v0.2.md`. It has no code from any live site.
