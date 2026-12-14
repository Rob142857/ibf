#!/bin/sh
# Rebuild vectors/ibf-seal-vectors-v2.json: Python makes the hashes, Rust makes the signature fields.
set -e
cd "$(dirname "$0")/.."
export PYTHONUTF8=1
T=$(mktemp)
python -I tools/make_vectors.py > vectors/ibf-seal-vectors-v2.json
get() { python -I -c "import json;print(json.load(open('vectors/ibf-seal-vectors-v2.json',encoding='utf-8'))['$1'])"; }
cargo run -q --example sign_vectors -- "$(get release_digest)" "$(get edition_hash)" "$(get edition_isbn_hash)" > "$T"
python -I tools/make_vectors.py --sig "$T" > vectors/ibf-seal-vectors-v2.json
rm -f "$T"
python -I tools/make_vectors.py --check vectors/ibf-seal-vectors-v2.json
