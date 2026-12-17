// The verify page. Everything runs in this browser tab: no upload, no network, no cookies. Untrusted text is only ever set with textContent.
import * as ibf from "./ibf-check.mjs";

const $ = (id) => document.getElementById(id);
const h = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; for (const k of kids) n.append(k); return n; };
const ltr = (s) => { const b = document.createElement("bdi"); b.dir = "ltr"; b.textContent = String(s); return b; }; // ids stay left-to-right inside any text
$("ver").textContent = `Checker ${ibf.VERSION}. Same code as the command-line checker. Rule set: IBF v0.2 (classes: ${ibf.classesImplemented().join(", ")}).`;

const MAX_BUNDLE = 2 * 1048576, MAX_FILES = 5000, MAX_TOTAL = 100 * 1048576;
const readBytes = async (file, max) => { if (file.size > max) throw new Error(`${file.name}: file is larger than ${max / 1048576} MB`); return new Uint8Array(await file.arrayBuffer()); };
const show = (box, node) => { box.replaceChildren(node); };
const fail = (box, msg) => show(box, verdict("bad", "COULD NOT CHECK", msg));

function verdict(kind, big, text, facts = []) {
  const v = h("div", `verdict ${kind}`);
  const b = h("span", "big", big); v.append(b);
  if (text) v.append(h("p", "", text));
  if (facts.length) { const dl = h("dl", "facts"); for (const [k, val] of facts) { dl.append(h("dt", "", k)); const dd = h("dd", ""); dd.append(val instanceof Node ? val : document.createTextNode(String(val))); dl.append(dd); } v.append(dl); }
  return v;
}

// ---- drop zones: a dropped file goes into the input next to it
for (const [zone, input] of [["drop-bundle", "f-bundle"], ["drop-zip", "f-zip"]]) {
  const z = $(zone), i = $(input);
  z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("over"); });
  z.addEventListener("dragleave", () => z.classList.remove("over"));
  z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("over"); if (e.dataTransfer.files[0]) { const dt = new DataTransfer(); dt.items.add(e.dataTransfer.files[0]); i.files = dt.files; i.dispatchEvent(new Event("change")); } });
}

// ---- 1. proof file
const goBundle = $("go-bundle"), outBundle = $("out-bundle");
$("f-bundle").addEventListener("change", () => { goBundle.disabled = !$("f-bundle").files[0]; outBundle.replaceChildren(); });
goBundle.addEventListener("click", async () => {
  try {
    const file = $("f-bundle").files[0];
    const raw = await readBytes(file, MAX_BUNDLE);
    const bundle = ibf.strictParse(raw, { maxBytes: MAX_BUNDLE });
    const pin = $("pin").value.trim().toLowerCase();
    if (pin && !/^[0-9a-f]{96}$/.test(pin)) return fail(outBundle, "The key fingerprint must be 96 characters, 0-9 and a-f.");
    let hist = null; const hf = $("f-history").files[0];
    if (hf) hist = ibf.strictParse(await readBytes(hf, MAX_BUNDLE), { maxBytes: MAX_BUNDLE });
    const cite = {}; const pasted = $("c-cite").value.trim();
    if (pasted) { const pc = ibf.parseCitation(pasted); if (!pc.ok) return fail(outBundle, "The citation is not valid: " + pc.why); if (pc.unsupported) return fail(outBundle, pc.unsupported); Object.assign(cite, pc.expect); }
    const ce = $("c-edition").value.trim(), cp = $("c-prefix").value.trim(), cpc = $("c-piece").value.trim(), cd = $("c-digest").value.trim().toLowerCase();
    if (ce && !cite.edition_id) cite.edition_id = ce; if (cp && !cite.prefix && !cite.range) cite.prefix = cp; if (cpc && !cite.piece) cite.piece = cpc; if (cd && !cite.digest) cite.digest = cd;
    const told = Object.keys(cite).length > 0;
    const r = ibf.checkBundle(bundle, pin || null, hist, told ? cite : null);
    const i = r.info || {};
    const facts = [];
    if (i.edition_id) facts.push(["Edition", ltr(i.edition_id)]);
    if (i.selector) facts.push(["Passage", ltr(JSON.stringify(i.selector))]);
    if (i.collection) facts.push(["Book", ltr(i.collection)]);
    if (i.signer_fingerprint) facts.push(["Signer key", ltr(i.signer_fingerprint)]);
    facts.push(["Key trust", i.pinned || i.trusted_history ? "You told us which key to trust, and the signature is from it." : "NOT confirmed: nobody told us whose key to trust."]);
    if (i.release_digest) facts.push(["Release digest", ltr(i.release_digest)]);
    if (i.publisher) facts.push(["Publisher says (not verified)", ltr(i.publisher)]);
    if (!told) facts.push(["Matched to a citation", "No: you did not say what this proof should be about."]);
    let node;
    if (r.result === "PASS") node = verdict("ok", "CHECKED", "The proof fits the signed release.", facts);
    else if (r.result === "PARTIAL") node = verdict("ok", "CHECKED, END NOT PROVEN", "The proof fits, but it cannot show that nothing follows the last piece.", facts);
    else if (r.result === "NOT PROVEN") node = verdict("warn", "SIGNER UNKNOWN", "The file is consistent, but we cannot tell who signed it. This is NOT a pass. Enter a key fingerprint you trust, or the publisher's key history, to go further.", facts);
    else node = verdict("bad", "DOES NOT CHECK", r.why, facts);
    if (r.note) node.append(h("p", "hint", r.note));
    const a = h("a", "", "Download this proof file again"); a.href = URL.createObjectURL(new Blob([raw], { type: "application/json" })); a.download = file.name.replace(/[^\w.\-]/g, "_");
    node.append(h("p", "", a));
    show(outBundle, node);
  } catch (e) { fail(outBundle, e.message); }
});

// ---- 2. package (zip or folder)
const outPkg = $("out-pkg");
function showRules(results, note) {
  const sum = ibf.summary(results); const bad = sum.filter((s) => s.status === "FAIL");
  const v = verdict(bad.length ? "bad" : "ok", bad.length ? "DOES NOT CHECK" : "PACKAGE RULES PASS", note);
  const t = h("table", "rules");
  for (const s of sum) { const tr = h("tr"); tr.append(h("td", `s-${s.status}`, s.status), h("td", "", s.rule)); const td = h("td", ""); if (s.fails.length) for (const f of s.fails.slice(0, 5)) { const p = h("div", ""); p.append(f.message + " "); if (f.piece) p.append(ltr(f.piece)); td.append(p); } else td.append(s.what || ""); tr.append(td); t.append(tr); }
  v.append(t); return v;
}
async function runPkg(files) {
  try { show(outPkg, showRules(ibf.checkPackage(files), "This checks the package files. It does NOT check the signature: use a proof file (section 1) for that.")); }
  catch (e) { fail(outPkg, e.message); }
}
$("f-zip").addEventListener("change", async () => { const f = $("f-zip").files[0]; if (!f) return; try { await runPkg(ibf.readZip(await readBytes(f, 5 * 1048576))); } catch (e) { fail(outPkg, e.message); } });
$("f-dir").addEventListener("change", async () => {
  const list = [...$("f-dir").files]; if (!list.length) return;
  try {
    if (list.length > MAX_FILES) throw new Error(`more than ${MAX_FILES} files`);
    if (list.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) throw new Error("folder is larger than 100 MB");
    const m = new Map(); for (const f of list) { const rel = f.webkitRelativePath.split("/").slice(1).join("/"); if (!rel) continue; m.set(rel, new Uint8Array(await f.arrayBuffer())); }
    await runPkg(m);
  } catch (e) { fail(outPkg, e.message); }
});

// ---- 3. attached file
const sel = $("blob-type"); for (const t of ibf.supportedTypes()) sel.append(new Option(t, t));
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json" };
$("f-blob").addEventListener("change", async () => {
  const f = $("f-blob").files[0]; if (!f) return;
  const guess = MIME[f.name.split(".").pop().toLowerCase()]; if (guess) sel.value = guess;
  run();
});
sel.addEventListener("change", run);
async function run() {
  const f = $("f-blob").files[0]; const box = $("out-blob"); if (!f) return;
  try {
    const r = ibf.checkMedia(sel.value, await readBytes(f, 20 * 1048576));
    show(box, r.ok ? verdict("ok", "STRUCTURE CHECKED", "Every part of the file is a known part of its type, and none of the listed metadata was found. This does NOT mean the file is safe to open, or that it cannot identify its author.")
                    : verdict("bad", "DOES NOT CHECK", r.why));
  } catch (e) { fail(box, e.message); }
}
