# IBF: Integrated Book Format (draft v0.2)

An **integrated book** is a book published so that people and AI can both read it, search it, cite it exactly, and check that it has not been altered.

In plain words:
- **The book** is a folder of plain files: a JSON line for every page and every printed line, the page images, and a file that says what the book is.
- **Layers** sit on top and never change the book: corrections, modern spellings of names, notes, translations. Every layer record says who made it (a person, a machine reading of a print, or an AI) and whether anyone has checked it.
- **Search** finds meaning, not only exact words, across the whole book in one call, and returns exact citations.
- **A seal** (optional) proves the text and images are unchanged since the publisher signed them. It does not prove the text is right.
- **Readers** (a website, an app, or an AI assistant through MCP) load the folder and show it. Access rules travel with the data: what you may read is decided per layer and per image.

## What is in this repo
| Path | What |
|---|---|
| `spec/IBF-v0.2.md` | The numbered requirements (MUST/SHOULD), id grammar, checker rules K1 to K11 |
| `spec/schemas/` | JSON Schemas (2020-12) for every file in a package |
| `spec/GLOSSARY.md` | One word per thing |
| `examples/sample-book/` | A small public-domain sample (one printed page) that passes the checker |
| `tools/` | `make_package.py` (build a package from page images and text), `ibf_validate.py` (Python reference validator), `test_negative.py` (breakages that must fail), `ibf-check/` (independent Node checker with its own tests) |
| `LICENSE`, `LICENSE-SPEC` | Apache-2.0 for code; CC BY 4.0 for the specification and text |
| `AGENTS.md` | Step by step for an AI agent: source text to a published, verified IBF book |
| `.claude/skills/ibf-publish/` | The same steps as a Claude skill |
| `docs/SEALING.md` | Sealing and signing a release: the format, the commands, what a seal proves |
| `sealer/` | Reference sealer and verifier (Rust, `ibf-seal`), with tests and test vectors |
| `docs/PUBLISHING.md` | Publishing a package (static host or edge Worker) |
| `docs/READER.md` | A method for an IBF reading app where any book you have access to can be added |

## Try it (2 minutes)
```
pip install jsonschema referencing
python tools/ibf_validate.py examples/sample-book
python tools/test_negative.py
```
You should see `PASS K1` to `PASS K11`, then `ALL NEGATIVE TESTS CAUGHT`.

## Licences (free reuse)
| Folder or file | Licence |
|---|---|
| `spec/` (requirements, schemas, glossary), `docs/`, `README.md`, `AGENTS.md`, `.claude/skills/` | CC BY 4.0, file `LICENSE-SPEC` |
| `tools/` (make_package.py, ibf_validate.py, test_negative.py, make_schemas.py, ibf-check/) and `sealer/` | Apache-2.0, file `LICENSE` |
| `examples/sample-book/` | The text is a public-domain page; the sample layer, entity and seal records are CC0 (they say so). The seal in the sample was made with a throwaway key (no private key is kept) |
Copyright 2026 Rob Evans (RME Solutions Technology). Reuse freely with attribution as the licences require.

## Status
Draft. The spec is tested against one real public-domain page and a reference validator. It is not yet compared with the MCP authorization specification, DTS, IIIF or the W3C Web Annotation model. This repo is private until its owner publishes it.
