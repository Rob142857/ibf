"""IBF seal v1 test vectors, version 2 (Merkle v2): second, independent implementation.

Pure Python standard library, no randomness. Reproduces every hash, root and proof in
vectors/ibf-seal-vectors-v2.json byte for byte. It cannot make the ML-DSA-87 signature (no
stdlib implementation), so the Rust example `sign_vectors` makes those fields and this script
embeds them from a file.

  python -I tools/make_vectors.py                 > vectors/ibf-seal-vectors-v2.json   (no signature fields)
  python -I tools/make_vectors.py --sig sig.json  > vectors/ibf-seal-vectors-v2.json   (full file)
  python -I tools/make_vectors.py --check vectors/ibf-seal-vectors-v2.json             (reproduce and compare)
"""
import hashlib
import json
import sys
import unicodedata

sys.stdout.reconfigure(encoding="utf-8", newline="\n")


def H(b: bytes) -> str:
    return hashlib.sha3_384(b).hexdigest()


def jcs(obj) -> bytes:
    """RFC 8785 over the IBF subset: objects, arrays, strings, ints (+/-(2^53-1)), bools. No floats, no null."""
    def chk(o):
        if isinstance(o, bool):
            return
        if isinstance(o, str):
            assert unicodedata.is_normalized("NFC", o), "text must already be NFC"
            assert not any(ord(c) < 0x20 for c in o), "no control characters"
            return
        if isinstance(o, int):
            assert abs(o) <= 2**53 - 1
            return
        if isinstance(o, list):
            for x in o:
                chk(x)
            return
        if isinstance(o, dict):
            for k, v in o.items():
                assert k.isascii()
                chk(v)
            return
        raise TypeError(type(o))
    chk(obj)
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


# ---------------- Merkle v2 (IBF tags). Hashes are over the ASCII text tag + hex + hex. ----------------
def S(s: str) -> str:
    return H(s.encode())


def pow2_below(n):
    k = 1
    while k * 2 < n:
        k *= 2
    return k


def mth(hs):
    if len(hs) == 1:
        return hs[0]
    k = pow2_below(len(hs))
    return S("IBF_NODE_v2" + mth(hs[:k]) + mth(hs[k:]))


def plain_root(leaves):
    if not leaves:
        return S("IBF_EMPTY_v2")
    return mth([S("IBF_LEAF_v2" + x) for x in leaves])


def release_root(leaves):
    return S("IBF_ROOT_v2" + str(len(leaves)) + ":" + plain_root(leaves))


def path(m, d):
    if len(d) == 1:
        return []
    k = pow2_below(len(d))
    if m < k:
        return path(m, d[:k]) + [mth(d[k:])]
    return path(m - k, d[k:]) + [mth(d[:k])]


def inclusion(leaves, i):
    return path(i, [S("IBF_LEAF_v2" + x) for x in leaves])


def check_inclusion(leaf, i, n, sibs, root):
    f, s, r = i, n - 1, S("IBF_LEAF_v2" + leaf)
    for p in sibs:
        if s == 0:
            return False
        if f & 1 or f == s:
            r = S("IBF_NODE_v2" + p + r)
            if not f & 1:
                while not f & 1 and f != 0:
                    f >>= 1
                    s >>= 1
        else:
            r = S("IBF_NODE_v2" + r + p)
        f >>= 1
        s >>= 1
    return s == 0 and S("IBF_ROOT_v2" + str(n) + ":" + r) == root


# ---------------- pieces ----------------
def piece_hash(p):
    return H(b"IBF_PIECE_v1" + jcs(p))


def gated_commitment(p, salt: bytes):
    assert len(salt) == 32
    return H(b"IBF_GATED_PIECE_v1" + salt + jcs(p))


COL = "ani-1913-v2"
REL = "test/ani-1913-v2/2026-12-15a"
PUBLISHER = "did:example:IBF-TEST-PUBLISHER"
ASSERTED = "2026-12-15T00:00:00Z"
SEED_HEX = bytes(range(32)).hex()
SEED_B_HEX = bytes(range(32, 64)).hex()
ROTATE_AT = "2026-12-16T00:00:00Z"
REVOKE_AT = "2026-12-20T00:00:00Z"
ISBN = "9780306406157"  # check digit correct
# a line with non-ASCII, a quote, a backslash, U+2028 (not escaped by JCS), an astral character
SPECIAL = ("\ua723\u1e25\u1e96 " + chr(0xE9) + ' say "q" back' + chr(92) + "slash " + chr(0x2028) + " " + chr(0x13080) + " /end")
CTX = "ibf-release-v1"
IMAGE_BYTES = b"IBF test image bytes, not a real scan"
SOURCE_SHA256 = hashlib.sha256(b"IBF test source scan").hexdigest()


def build(sig=None):
    public = [
        {"id": f"{COL}/0016", "kind": "leaf", "printed_page": "342",
         "image": {"media_type": "image/webp", "sha3_384": H(IMAGE_BYTES), "bytes": len(IMAGE_BYTES),
                   "source_sha256": SOURCE_SHA256}},
        {"id": f"{COL}/0016/r01", "kind": "line", "zone": "r", "text": "342 The Papyrus of Ani"},
        {"id": f"{COL}/0016/t01", "kind": "line", "zone": "t", "text": "O all ye gods of the House of the Soul, 1 who weigh"},
        {"id": f"{COL}/0016/t02", "kind": "line", "zone": "t", "text": SPECIAL},
    ]
    extra_leaf = {"id": f"{COL}/0017", "kind": "leaf", "printed_page": "343",
                  "image": {"media_type": "image/webp", "sha3_384": H(b"second test image"), "bytes": 17, "source_sha256": ""}}
    gated_piece = {"id": f"{COL}/0016/f01", "kind": "line", "zone": "f", "text": "Chapter 1"}
    gated_salt = bytes(range(32))
    decoy = H(b"IBF test decoy")
    pub_entries = sorted(({"id": p["id"], "h": piece_hash(p)} for p in public), key=lambda e: e["id"].encode())
    gated_entries = sorted([gated_commitment(gated_piece, gated_salt), decoy])
    leaves = [e["h"] for e in pub_entries] + gated_entries
    assert len(set(leaves)) == len(leaves)
    root = release_root(leaves)
    manifest = {"format": "ibf-manifest/1", "collection": COL, "release": REL, "count": len(leaves),
                "public": pub_entries, "gated": gated_entries}
    mhash = H(b"IBF_MANIFEST_v1" + jcs(manifest))
    release = {"format": "ibf-release/1", "publisher": PUBLISHER, "collection": COL, "release": REL,
               "count": len(leaves), "release_root": root, "manifest_hash": mhash, "prev_release_root": "",
               "sig_alg": "ML-DSA-87", "text_basis": "as-printed", "embeddings_manifest_hash": "",
               "rights_claim": {"claimant": PUBLISHER, "basis": "public-domain: published 1913, author died 1934",
                                "asserted_at": ASSERTED}}
    digest = H(b"IBF_RELEASE_v1" + jcs(release))
    edition = {"format": "ibf-edition/1", "collection": COL, "edition": "Digital edition 1.0",
               "edition_id": f"{COL}.r1", "form": "bundle", "sealed_release": root, "release_digest": digest, "isbn": ""}
    ehash = H(b"IBF_EDITION_v1" + jcs(edition))
    edition_isbn = dict(edition); edition_isbn["edition"] = "Digital edition 2.0"; edition_isbn["edition_id"] = f"{COL}.r2"; edition_isbn["isbn"] = ISBN
    ehash2 = H(b"IBF_EDITION_v1" + jcs(edition_isbn))
    no_emb = {k: v for k, v in release.items() if k != "embeddings_manifest_hash"}

    # Merkle cases: leaf_i = SHA3-384(utf8("ibf-test-leaf-" + i))
    gen = lambda n: [H(f"ibf-test-leaf-{i}".encode()) for i in range(n)]
    cases = []
    for n in (0, 1, 2, 3, 4, 5, 7, 8):
        ls = gen(n)
        cases.append({"n": n, "plain_root": plain_root(ls), "release_root": release_root(ls)})
    proofs = []
    for n in (5, 7):
        ls = gen(n)
        r = release_root(ls)
        for i in range(n):
            sib = inclusion(ls, i)
            assert check_inclusion(ls[i], i, n, sib, r)
            proofs.append({"n": n, "index": i, "siblings": sib, "release_root": r})
    manifest_proofs = []
    for i, lf in enumerate(leaves):
        sib = inclusion(leaves, i)
        assert check_inclusion(lf, i, len(leaves), sib, root)
        manifest_proofs.append({"leaf_index": i, "leaf": lf, "siblings": sib})

    # same text under v1-style duplication must not collide in v2
    dup = leaves + [leaves[-1]]
    v = {
        "$comment": "IBF seal v1 vectors, Merkle v2. Made by tools/make_vectors.py (stdlib Python); signature fields by the Rust example sign_vectors.",
        "version": "ibf-seal-vectors/2",
        "tags": {"piece": "IBF_PIECE_v1", "gated": "IBF_GATED_PIECE_v1", "manifest": "IBF_MANIFEST_v1",
                 "release": "IBF_RELEASE_v1", "edition": "IBF_EDITION_v1",
                 "merkle": ["IBF_LEAF_v2", "IBF_NODE_v2", "IBF_EMPTY_v2", "IBF_ROOT_v2"]},
        "merkle": {"leaf_i": 'SHA3-384(utf8("ibf-test-leaf-" + decimal i))', "cases": cases, "proofs": proofs,
                   "negative_proofs": [{"note": "index 3 of a 1-leaf tree with an empty path must be refused (i >= n)", "leaf": gen(1)[0], "index": 3, "n": 1, "siblings": [], "release_root": release_root(gen(1))}],
                   "unique_leaves_note": "[a,b,c] and [a,b,c,c] have different v2 roots; a manifest with a repeated leaf is still refused"},
        "pieces_public": [{"piece": p, "jcs": jcs(p).decode(), "jcs_utf8_hex": jcs(p).hex(), "h": piece_hash(p)} for p in public],
        "piece_leaf_empty_source": {"piece": extra_leaf, "jcs": jcs(extra_leaf).decode(), "h": piece_hash(extra_leaf)},
        "piece_gated": {"piece": gated_piece, "jcs": jcs(gated_piece).decode(), "salt_hex": gated_salt.hex(),
                        "commitment": gated_commitment(gated_piece, gated_salt), "unsalted_would_be": piece_hash(gated_piece)},
        "decoy": decoy,
        "image": {"bytes_utf8": IMAGE_BYTES.decode(), "source_sha256": SOURCE_SHA256},
        "leaves_in_order": leaves,
        "release_root": root,
        "manifest": manifest, "manifest_jcs": jcs(manifest).decode(), "manifest_hash": mhash,
        "release_payload": release, "release_jcs": jcs(release).decode(), "release_digest": digest,
        "edition": edition, "edition_jcs": jcs(edition).decode(), "edition_hash": ehash,
        "edition_isbn": edition_isbn, "edition_isbn_jcs": jcs(edition_isbn).decode(), "edition_isbn_hash": ehash2,
        "release_digest_if_embeddings_field_omitted": H(b"IBF_RELEASE_v1" + jcs(no_emb)),
        "inclusion_proofs": manifest_proofs,
        "signature": {"alg": "ML-DSA-87 (FIPS 204 ML-DSA.Sign, pure, deterministic variant, not HashML-DSA)", "context": CTX,
                      "message": "the 48 raw bytes of release_digest", "seed_hex": SEED_HEX,
                      "edition_context": "ibf-edition-v1", "edition_message": "the 48 raw bytes of edition_hash"},
    }
    if sig:
        assert sig["release_digest"] == digest, "sig file is for another release digest"
        assert sig["edition_hash"] == ehash and sig["edition_isbn_hash"] == ehash2
        for k in ("public_key_hex", "fingerprint", "signature_hex", "signature_wrong_context_hex",
                  "edition_signature_hex", "edition_isbn_signature_hex"):
            v["signature"][k] = sig[k]
        pk_a = bytes.fromhex(sig["public_key_hex"])
        pk_b = bytes.fromhex(sig["key_b"]["public_key_hex"])
        fp_a, fp_b = H(pk_a), H(pk_b)
        assert fp_a == sig["fingerprint"] and fp_b == sig["key_b"]["fingerprint"]
        rot_msg = b"IBF_KEYROTATE_v1" + f"{PUBLISHER}|{fp_a}|{ROTATE_AT}|".encode() + pk_b
        rev_msg = b"IBF_KEYREVOKE_v1" + f"{fp_a}|{REVOKE_AT}".encode()
        v["key_history"] = {
            "$comment": "publisher-key.json: key A signs the release; key B is endorsed by A; A is revoked at revoked_at (signed by A)",
            "seed_b_hex": SEED_B_HEX,
            "rotate_context": "ibf-key-rotate-v1", "rotate_message_hex": rot_msg.hex(),
            "revoke_context": "ibf-key-revoke-v1", "revoke_message_hex": rev_msg.hex(),
            "document": {"format": "ibf-publisher-key/1", "publisher": PUBLISHER, "sig_alg": "ML-DSA-87", "keys": [
                {"fingerprint": fp_a, "public_key": pk_a.hex(), "valid_from": ASSERTED,
                 "revocation": {"revoked_at": REVOKE_AT, "signature": sig["revocation_signature_hex"]}},
                {"fingerprint": fp_b, "public_key": pk_b.hex(), "valid_from": ROTATE_AT,
                 "endorsement": {"by": fp_a, "signature": sig["endorsement_signature_hex"]}}]},
            "key_b_public_key_hex": pk_b.hex(), "key_b_fingerprint": fp_b,
        }
    # negatives: every one must be refused; "expect" is the rule id that refuses it
    flip = lambda h: ("1" if h[0] == "0" else "0") + h[1:]
    wrong_basis = dict(release); wrong_basis["text_basis"] = "corrected"
    bad_ed = dict(edition); bad_ed["edition_id"] = "other-book.r1"
    cnt = dict(manifest); cnt["count"] = manifest["count"] + 1
    dupman = dict(manifest); dupman["public"] = pub_entries + [pub_entries[-1]]
    v["negatives"] = [
        {"name": "non_nfc_text", "expect": "S1", "piece": {"id": f"{COL}/0016/t09", "kind": "line", "zone": "t", "text": "é"},
         "why": "e + combining acute is not NFC; refused, never normalised"},
        {"name": "control_character", "expect": "S1", "piece": {"id": f"{COL}/0016/t09", "kind": "line", "zone": "t", "text": "a\u0007b"},
         "why": "control character below U+0020"},
        {"name": "duplicate_leaf", "expect": "S2", "leaves": dup, "release_root_of_leaves": release_root(dup),
         "release_root_without_the_repeat": root, "why": "leaves must be unique"},
        {"name": "count_mismatch", "expect": "S2", "manifest_count": cnt["count"], "real_count": manifest["count"]},
        {"name": "wrong_signature", "expect": "S3", "note": "first hex digit of signature_hex flipped", "flip_of": "signature_hex"},
        {"name": "wrong_context", "expect": "S3", "note": "signed with an empty context instead of ibf-release-v1", "uses": "signature_wrong_context_hex"},
        {"name": "edition_id_prefix_wrong", "expect": "S5", "edition_id": bad_ed["edition_id"], "collection": COL},
        {"name": "text_basis_mismatch", "expect": "S3", "release_text_basis": "corrected", "book_text_basis": "as-printed"},
        {"name": "bad_id_grammar", "expect": "S0", "ids": ["Ani-1913/0016", "ani-1913-v2/16", "ani-1913-v2/0016/x01",
                                                           "ani-1913-v2/0016/t1", "ani-1913-v2/0016/t01/w01", "/0016", "ani-1913-v2"]},
        {"name": "edition_unsigned_or_edited", "expect": "S5", "note": "change isbn or edition text after signing, or delete the .sig file"},
        {"name": "forked_key_history", "expect": "S3", "note": "bundle history [A, C] against trusted [A, B]: not a prefix"},
        {"name": "proof_index_beyond_count", "expect": "P1", "see": "merkle.negative_proofs"},
        {"name": "zip_unsafe_or_duplicate", "expect": "S0", "cases": ["../x", "/abs", "C:/x", "a\\b", "repeated name (also in zip64)", "end-of-central-directory bytes in the comment",
                                                                  "names equal after case or Unicode folding", "symbolic link", "over 20971520 bytes in one file"]},
        {"name": "wrong_salt", "expect": "S6", "piece_id": gated_piece["id"], "salt_hex": bytes(32).hex(),
         "commitment_with_wrong_salt": gated_commitment(gated_piece, bytes(32))},
    ]
    return v


def main():
    a = sys.argv[1:]
    if a[:1] == ["--check"]:
        have = json.load(open(a[1], encoding="utf-8"))
        want = build(None)
        if "signature_hex" in have["signature"]:
            kh = have["key_history"]["document"]["keys"]
            sig = {"release_digest": have["release_digest"], "edition_hash": have["edition_hash"], "edition_isbn_hash": have["edition_isbn_hash"],
                   **{k: have["signature"][k] for k in ("public_key_hex", "fingerprint", "signature_hex", "signature_wrong_context_hex",
                                                       "edition_signature_hex", "edition_isbn_signature_hex")},
                   "key_b": {"public_key_hex": have["key_history"]["key_b_public_key_hex"], "fingerprint": have["key_history"]["key_b_fingerprint"]},
                   "revocation_signature_hex": kh[0]["revocation"]["signature"], "endorsement_signature_hex": kh[1]["endorsement"]["signature"]}
            want = build(sig)
        bad = [k for k in want if want[k] != have.get(k)] + [k for k in have if k not in want]
        if bad:
            print("MISMATCH in:", ", ".join(bad), file=sys.stderr)
            sys.exit(1)
        print("python reproduces every hash, root and proof in", a[1], file=sys.stderr)
        return
    sig = None
    if a[:1] == ["--sig"]:
        sig = json.load(open(a[1], encoding="utf-8"))
    print(json.dumps(build(sig), indent=1, ensure_ascii=True))


if __name__ == "__main__":
    main()
