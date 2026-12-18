// The paste-a-citation strip: ONE function the publish home calls after it has fetched a proof file (and, if it has one, a key history) from its own origin.
// checkStrip(citationText, bundle, trustedHistory) -> { state: "pass"|"partial"|"fail"|"unknown", message, facts: [[label, value], ...] }
// It makes no network request. It runs the real signature check (ML-DSA-87) through checkBundle, with the pasted citation as the expectation.
// What "pass" means here: the proof is signed by the key in `trustedHistory`. That history came from the same site that serves the page,
// so the message says so; a reader who wants more checks the same proof on the Check a book page with a key from somewhere else.
import { parseCitation } from "./lib/citation.mjs";
import { checkBundle } from "./proof2.mjs";

const out = (state, message, facts = []) => ({ state, message, facts });

export function checkStrip(citationText, bundle, trustedHistory = null) {
  const pc = parseCitation(citationText);
  if (!pc.ok) return out("unknown", "That is not a citation we can read: " + pc.why + ".");
  if (pc.unsupported) return out("unknown", pc.unsupported);
  if (!bundle || typeof bundle !== "object") return out("unknown", "There is no proof file to check this against.");
  if (!trustedHistory) return out("unknown", "This page has no signer key to check against. Use the Check a book page.");
  let r;
  try { r = checkBundle(bundle, null, trustedHistory, pc.expect); } catch (e) { return out("fail", "The proof could not be checked: " + e.message); }
  const i = r.info || {}, facts = [];
  if (i.edition_id) facts.push(["Edition", i.edition_id]);
  if (i.selector) facts.push(["Passage", JSON.stringify(i.selector)]);
  if (i.signer_fingerprint) facts.push(["Signer key", i.signer_fingerprint]);
  if (i.release_digest) facts.push(["Release digest", i.release_digest]);
  const where = " Signed by the key this site publishes. To be sure of the key, check the same proof on the Check a book page with a key you got elsewhere.";
  if (r.result === "PASS") return out("pass", "The signature is good and the proof fits this citation." + where, facts);
  if (r.result === "PARTIAL") return out("partial", "The signature is good and the proof fits this citation, but it cannot show that nothing follows the last piece." + where, facts);
  if (r.result === "NOT PROVEN") return out("unknown", "The proof could not be tied to a key you can trust.", facts);
  return out("fail", "This citation does not match the signed proof: " + (r.why || "the check failed") + ".", facts);
}
