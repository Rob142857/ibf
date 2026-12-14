---
name: ibf-publish
description: Turn a source text (page images plus text) into an IBF v0.2 integrated book package, validate it, optionally seal it, publish it and verify it. Use when asked to make, check or publish an integrated book.
---

You are an AI agent. Follow these steps in order. Every step has an exact command. Do not change the source wording: layers and notes go in separate files, never into the base text. Never put secrets, signing keys or private text into this repo or into a public package.

## 0. Set up (once)
```
pip install jsonschema referencing
python tools/ibf_validate.py examples/sample-book      # expect PASS K1..K11
```

## 1. Decide four things
1. A collection id: lowercase letters, digits and hyphens, 3 to 64 characters (`my-book-1900`).
2. Is the text **as printed** (the default and the rule for scans) or **corrected**? Write `text_basis` accordingly.
3. Visibility of the text and images: `public`, `plan` (paying readers) or `private`.
4. Licence of the source (for example "Public domain") and a citation template, for example `A. Author, My Book (1900), p. {printed_page} [{anchor}]`.

## 2. Make a source folder
One pair per page, four-digit numbers: `source/0001.txt` and `source/0001.webp` (or .png, .jpg). Each text file holds one printed line per line; first line may be `# printed_page: 12`; a line may start `r|`, `t|`, `f|`, `c|`, `h|` or `p|` to set the zone (default `t`). Text must be Unicode NFC with no control characters. If you only have images, read the text first: label machine-read text honestly (it is `machine-reading` until a person has checked it, see step 5).

## 3. Make the package
```
python tools/make_package.py --source source/ --out my-book/ --collection my-book-1900 --title "My Book" --author "A. Author" --licence "Public domain" --cite "A. Author, My Book (1900), p. {printed_page} [{anchor}]" --copy-images
```

## 4. Check it. Fix every FAIL.
```
python tools/ibf_validate.py my-book/
```
A second, independent checker in Node (20 or newer, no dependencies) gives the same results: `node tools/ibf-check/ibf-check.mjs my-book/`; its tests: `node --test tools/ibf-check/test/`. Use both when you can; any difference between them is a bug to report.
Each line is `PASS Kn` or `FAIL Kn: what [id]`. Exit code 0 means all PASS, 1 any FAIL, 2 the package cannot be read. Add `--json` for one JSON object per rule.

## 5. Add layers (optional, never changes the base)
Write `layers/<name>.jsonl` (schema `spec/schemas/layer-record.schema.json`) and list it in `book.json` under `layers`. Every record needs `anchors`, `sources`, `licence`, `how_sure`, `made_by`, `checked_by`, `visibility`, `release`, `status`. An AI-made record needs a `recipe` and is `unchecked` until a person ticks it. Names (gods, people, places) go in `lexicon/entities.jsonl` with every spelling, so a search for either spelling finds the entity. Run step 4 again.

## 6. Search chunks and embeddings
`make_package.py` writes `search/chunks.jsonl` (one chunk per line). Add chunks for notes, entities (`layer: "lexicon"` with an `entity` field) and layer records. If you build vectors, write `search/embeddings-manifest.json` (model, dimension, exact chunk rule, `chunks_hash`). Never ship vectors or text of non-public units in a public package.

## 7. Seal and sign (optional)
The reference sealer is in `sealer/` (Rust; chapter: `docs/SEALING.md`). The seal covers the leaf and line records only. A package without `seal/` is valid.
```
cd sealer && cargo build --release && cd ..
sealer/target/release/ibf-seal keygen --out publisher.seed            # keep the seed offline; never type it, never commit it
sealer/target/release/ibf-seal seal my-book/ --seed publisher.seed --collection my-book-1900 --release r1 --edition 1 --publisher did:example:me --rights-basis "my reading of who holds the rights"
python tools/ibf_validate.py my-book/                                   # K9 and K10 now check the seal files
sealer/target/release/ibf-seal verify my-book/ --key-history my-book/seal/publisher-key.json   # exit 0 PASS; exit 3 NOT PROVEN without a trusted key history
```
Other commands: `ibf-seal proof`, `verify-proof`, `rotate`, `revoke`, `fingerprint` (see `ibf-seal --help`). The sealer writes only under `seal/`: `manifest.json`, `release.json`, `release.sig`, `publisher-key.json`, `editions/<collection>.r<N>.json` and `.sig`.

## 8. Publish
See `docs/PUBLISHING.md`: a package is plain files, so any static host works; a Worker or server can add the MCP tools.

## 9. Verify
Run step 4 on the published copy (download it first), and, if sealed, the verifier from `docs/SEALING.md`. Report PASS or FAIL per rule. Do not call a book "verified" or "sealed" unless those checks passed.

## Rules that never bend
Base text is never edited by a later step. Every layer record says who made it. Anything machine-made is labelled. Nothing non-public leaves in a public package. A seal proves unchanged-since-sealing and who sealed it, nothing else.
