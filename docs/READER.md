# An IBF reading app: a method where any IBF book you have access to can be added

Status: draft method by the portal builder, for `docs/READER.md`. Open code only. It names no private code and no private server.

## 1. The idea in one paragraph
The app is a **library on the person's device**. A book is added by pointing the app at one thing: the book's `book.json`. The app reads what the book says it is, asks the book's own server to sign the person in only if the book is not public, shows what that person may read, and keeps the reading list, place and notes on the device. Nothing about the list leaves the device. The app never holds one big account. Each book keeps its own door.

## 2. Three ways to add a book
All three end at the same place: a `book.json` and the files it names.

1. **Link.** A web address that ends at a `book.json`, or at a folder that holds one. Paste it, tap it, or scan it as a QR code (the QR holds just that link). Example: `https://books.example.org/ani-1913-v2/book.json`.
2. **File.** The person opens a downloaded bundle (a `.zip` of the package folder, or a folder). Works with no network. Good for public-domain books and for a sealed edition kept on a drive.
3. **Signed-in source.** The link works but answers "sign in first" (HTTP 401). See section 3.

The app stores for each book: the `book.json` address (or "from file"), the `collection`, the `edition` it was added at, and when it last checked for a newer one.

## 3. Sign-in, per book server
- The book's server owns sign-in. The app does not know passwords and stores none.
- On 401 the app reads the server's sign-in details from a standard place on that server (`/.well-known/oauth-authorization-server`, OAuth 2.1 with PKCE) and opens the server's own sign-in page in the system browser. A server may also give a plain access token (a paid subscriber pastes or scans it). Either way the app keeps only the **token**, per server, in the device's secure store, and it can be removed in one tap.
- One token works for one server only. Never send it anywhere else. A book that names images or search on another host gets no token for that host.
- Signed out, or no access: the book stays in the list, shown as **locked**, with the server's own words about how to get access. It is never hidden, and never faked.

## 4. What the reader must show
Read `book.json` first. It is the contract.

- **As-printed is the default.** `text_basis: "as-printed"` means the base text is exactly what the printed book says. A reader shows that unless the person turns on a layer. A book with `text_basis: "corrected"` says so on screen.
- **Layers are switches, and they are labelled.** Each entry in `layers` is a switch with its `name` and `description`. Show who made a layer and whether it was checked (`made_by`, `checked_by`). **Anything made by a machine is labelled as machine-made.** Records that are `held-for-review` or `withdrawn` are not shown as settled.
- **Locked vs open.** A layer or piece the person may not see is shown as locked with a reason. The reader never fetches it and never guesses its text.
- **Citation.** Use the book's `cite.template` to give a copy-ready citation for a page or line (printed page and anchor id).
- **Page and text together.** Show the page image (`images.json`) with the text lines by id. Search results open at the line.
- **Seal state, said plainly.** If `seal/` is present, the reader checks it offline (see section 6). It then shows exactly one of: **Sealed edition (verified)**, **Seal present but did not verify**, or nothing (no seal). A seal proves the pieces are unchanged since sealing and who sealed them. It does not prove the text is right. The reader says no more than that.

## 5. Reading list and storage on the device
- Library = a small local database (IndexedDB in a web app, SQLite on a phone). Rows: book, edition, position (piece id), bookmarks, notes, chosen layers, last checked.
- Book content is cached by piece, so a book reads offline after it has been opened once. A "keep offline" switch fetches the whole book.
- Notes and the list stay on the device. Export and import is one file. No analytics. No book text goes to any third-party service.
- When a newer edition appears (`edition_id` is `<collection>.r<N>`), the app offers it. It keeps the old one until the person drops it, because citations point at editions.

## 6. Offline checks
Without a network, a reader can still:
- run the same checks as `tools/ibf-check` on a bundle (layout, schemas, ids, counts);
- recompute piece hashes and compare with `seal/manifest.json` (rule K9);
- verify the seal signature with the publisher's public key carried in the package (the verifier is the sealing tool's, see `docs/SEALING.md`).
A bundle that fails is shown with the failing rule, not opened silently.

## 7. Read and search
- Read by piece id; move by page, line or search hit.
- Search: if the book has `search/chunks.jsonl`, the reader searches those on the device (plain text match at least; vectors are optional). A chunk is only searchable if its layer is on and the person may see it.
- Read-aloud: on the device only. No book text is sent to a speech service.

## 8. The same library for an assistant (MCP)
A reader may expose the person's library as an MCP server on their own machine, using the same read tools a book server offers (the format names five). An assistant then sees exactly what the person sees: locked stays locked, machine-made stays labelled. It never gets a token for a server the person did not sign in to.

## 9. Delivery
An installable web app (PWA) first: one codebase, works offline, no store review. Store apps later if wanted. The reference reader in this repo is a PWA under `reader/`.

## 10. What a book server must give (for a book to be addable)
- `book.json` at a stable address; the files it names at relative paths.
- `Access-Control-Allow-Origin` (CORS) for the reader's origin on public books.
- A 401 with sign-in details for books that need it.
- Nothing else. A plain static folder is a valid public book.

## Open questions
- Store apps and when. Whether keep-offline should default on for small books.
- Whether tokens can be shared by a family or team plan (a server decision, not the reader's).
