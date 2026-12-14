# Publishing a package
A package is plain files, so it can be published three ways. Check the package first (`python tools/ibf_validate.py my-book/` must exit 0).

1. **Static host (simplest).** Upload the folder as it is; readers fetch `book.json` first, then the files it names. Public books only: a static host cannot enforce access rules for `plan` or `private` content.
2. **Preview locally.** `python -m http.server 8080 --directory my-book` then open `http://localhost:8080/book.json`.
3. **A server or an edge Worker.** Load the package into the host's store, serve images through a route that enforces `visibility`, and expose the five MCP read tools described in spec section 9 (`list_collections`, `search`, `read`, `define`, `provenance`). Access rules (sign-in, plans, rate limits, audit) are the server's job and are outside the package.

Checklist before going public: the package is a public export (K11 PASS: nothing non-public inside); the licence is stated in `book.json`; images are yours to publish; machine-made text is labelled; no keys or secrets in any file. A live, updating website is not an edition: only a sealed release can be named as an edition or carry an ISBN.
