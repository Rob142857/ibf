# An IBF reading app: a method where any IBF book you have access to can be added
**SLOT: the reader method is added here by its author; this page records the shape the format already supports.**

**Idea.** A reader app holds a list of books on the person's device. A book is added by pointing the app at a `book.json` (a link, a QR code or a file). The app checks the manifest, asks the book's server to sign the person in if the book is not public, and then shows what that person may read. Nothing about the list leaves the device.

**What the format gives a reader.**
- `book.json`: title, authors, licence, citation template, which layers exist and their visibility, `text_basis`.
- Pieces with stable ids, printed page numbers and zones; page images through `images.json`.
- Layers and entities that say who made them and whether they were checked; show machine-made text as such; show as-printed text by default.
- Optional `seal/`: show "sealed edition" only when the seal verifies, and say no more than a seal proves.
- The same five read tools over MCP so an assistant and a person see the same book.

**Open questions (to be answered by the reader's author).** Installable web app or store apps; how a book link carries sign-in; offline reading; read-aloud on the device only (no book text sent to a speech service).
