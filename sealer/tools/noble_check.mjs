// Second-library check of the ML-DSA-87 vectors, with @noble/post-quantum (independent of the Rust crate).
// Usage: node tools/noble_check.mjs <folder holding node_modules/@noble/post-quantum> [vectors.json]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const nm = path.resolve(process.argv[2]);
const vf = process.argv[3] || new URL('../vectors/ibf-seal-vectors-v2.json', import.meta.url);
const { ml_dsa87 } = await import(pathToFileURL(path.join(nm, 'node_modules/@noble/post-quantum/ml-dsa.js')).href);
const pkg = JSON.parse(readFileSync(path.join(nm, 'node_modules/@noble/post-quantum/package.json'), 'utf8'));
const v = JSON.parse(readFileSync(vf, 'utf8'));
const hex = (s) => Uint8Array.from(Buffer.from(s, 'hex'));
const enc = (s) => new TextEncoder().encode(s);
let fails = 0;
const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fails++; };

const sig = v.signature;
const pkA = hex(sig.public_key_hex);
const seedA = hex(sig.seed_hex);
const seedB = hex(v.key_history.seed_b_hex);
const kA = ml_dsa87.keygen(seedA);
const kB = ml_dsa87.keygen(seedB);
check('seed A gives the vector public key (FIPS 204 KeyGen_internal)', Buffer.from(kA.publicKey).equals(Buffer.from(pkA)));
check('seed B gives the vector key B public key', Buffer.from(kB.publicKey).equals(Buffer.from(hex(v.key_history.key_b_public_key_hex))));

const ctxRel = enc(sig.context), ctxEd = enc(sig.edition_context);
const digest = hex(v.release_digest);
check('release signature verifies (ctx ibf-release-v1)', ml_dsa87.verify(hex(sig.signature_hex), digest, pkA, { context: ctxRel }));
check('release signature refused with an empty context', !ml_dsa87.verify(hex(sig.signature_hex), digest, pkA, { context: new Uint8Array(0) }));
check('wrong-context vector refused under ibf-release-v1', !ml_dsa87.verify(hex(sig.signature_wrong_context_hex), digest, pkA, { context: ctxRel }));
check('wrong-context vector verifies under the empty context (so it is a real signature)', ml_dsa87.verify(hex(sig.signature_wrong_context_hex), digest, pkA, { context: new Uint8Array(0) }));
const flipped = hex(sig.signature_hex); flipped[0] ^= 1;
check('flipped signature refused', !ml_dsa87.verify(flipped, digest, pkA, { context: ctxRel }));
check('edition signature verifies (ctx ibf-edition-v1)', ml_dsa87.verify(hex(sig.edition_signature_hex), hex(v.edition_hash), pkA, { context: ctxEd }));
check('ISBN edition signature verifies', ml_dsa87.verify(hex(sig.edition_isbn_signature_hex), hex(v.edition_isbn_hash), pkA, { context: ctxEd }));
check('edition signature refused over the release digest', !ml_dsa87.verify(hex(sig.edition_signature_hex), digest, pkA, { context: ctxEd }));
const kh = v.key_history;
const keys = kh.document.keys;
check('endorsement (A signs B) verifies', ml_dsa87.verify(hex(keys[1].endorsement.signature), hex(kh.rotate_message_hex), pkA, { context: enc(kh.rotate_context) }));
check('revocation (A revokes A) verifies', ml_dsa87.verify(hex(keys[0].revocation.signature), hex(kh.revoke_message_hex), pkA, { context: enc(kh.revoke_context) }));
// noble signs deterministically too: its signature must equal the Rust one byte for byte
const nobleSig = ml_dsa87.sign(digest, kA.secretKey, { context: ctxRel, extraEntropy: false });
check('noble deterministic signature equals the Rust signature byte for byte', Buffer.from(nobleSig).equals(Buffer.from(hex(sig.signature_hex))));
const nobleEd = ml_dsa87.sign(hex(v.edition_hash), kA.secretKey, { context: ctxEd, extraEntropy: false });
check('noble deterministic edition signature equals the Rust one', Buffer.from(nobleEd).equals(Buffer.from(hex(sig.edition_signature_hex))));
console.log(`@noble/post-quantum ${pkg.version}: ${fails ? fails + ' FAILED' : 'all checks pass'}`);
process.exit(fails ? 1 : 0);
