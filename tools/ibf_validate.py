"""IBF v0.2 reference validator (a reference implementation of the rules). Usage: python ibf_validate.py <package-dir> [--json]
Rule ids K1..K11 match IBF-v0.2-REQUIREMENTS.md section 11. Exit codes: 0 all PASS, 1 any FAIL, 2 cannot read the package."""
import json, os, re, sys, unicodedata, hashlib, glob
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
H = os.path.dirname(os.path.abspath(__file__)); SCH = os.path.join(H, '..', 'spec', 'schemas')
def load(p): return json.load(open(p, encoding='utf-8'))
def jsonl(p): return [json.loads(l) for l in open(p, encoding='utf-8') if l.strip()]
def jcs(o): return json.dumps(o, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
def sha3(b): return hashlib.sha3_384(b).hexdigest()
reg = Registry()
schemas = {}
for f in glob.glob(os.path.join(SCH, '*.schema.json')):
    s = load(f); schemas[os.path.basename(f)[:-12]] = s
    reg = reg.with_resource(s['$id'], Resource.from_contents(s)); reg = reg.with_resource(os.path.basename(f), Resource.from_contents(s))
# characters a sealed text MUST NOT contain (rule B2): C0 and C1 controls, bidi overrides and isolates, zero-width space and joiner marks other than
# ZWNJ/ZWJ (kept: Persian needs them), word joiner, BOM, tag characters, unassigned code points (Unicode 15.1 pinned: unassigned means Cn in unicodedata of this build)
BANNED = re.compile('[\x00-\x1f\x7f-\x9f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\U000e0000-\U000e007f]')
def bad_text(t): return unicodedata.normalize('NFC', t) != t or bool(BANNED.search(t)) or any(unicodedata.category(c) == 'Cn' for c in t)
RANK = {'public': 0, 'plan': 1, 'private': 2}
ID_RE = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*/[0-9]{4,6}(?:/[rtfchp][0-9]{2,3}(?:/w[0-9]{2,4})?)?')
def val(name, obj):
    return [e.message for e in Draft202012Validator(schemas[name], registry=reg).iter_errors(obj)]
def check(pkg):
    R = []  # (rule, ok, message, piece)
    def add(rule, ok, msg='', piece=''): R.append((rule, bool(ok), msg, piece))
    P = lambda *a: os.path.join(pkg, *a)
    if not os.path.isfile(P('book.json')): return [('K1', False, 'book.json missing', '')]
    book = load(P('book.json')); coll = book.get('collection', ''); TEXT = book.get('profile') == 'text-book/1'   # text-book/1: no images (see text-book-1 profile)
    e = val('book', book); add('K2', not e, 'book.json: ' + '; '.join(e[:3]), 'book.json')
    # pieces
    leaves, lines, words, ids = {}, {}, {}, set()
    pdir = P(book.get('files', {}).get('pieces', 'pieces/'))
    files = sorted(glob.glob(os.path.join(pdir, '*.jsonl')))
    add('K1', files, 'no pieces/*.jsonl files')
    text_ok = True
    for f in files:
        recs = jsonl(f); n = os.path.basename(f)[:-6]
        for r in recs:
            sch = ('leaf-text' if TEXT else 'leaf') if r.get('kind') == 'leaf' else 'line'
            er = val(sch, r); add('K2', not er, '; '.join(er[:2]), r.get('id', f))
            rid = r.get('id', '')
            if not ID_RE.fullmatch(rid): add('K4', False, 'id does not match the grammar exactly (no trailing characters)', rid)
            if rid in ids: add('K4', False, 'duplicate id', rid)
            ids.add(rid)
            if not rid.startswith(coll + '/'): add('K4', False, 'id not in collection ' + coll, rid)
            if r.get('kind') == 'leaf': leaves[rid] = r; add('K4', rid.split('/')[1] == n, 'leaf id does not match file name', rid)
            elif r.get('kind') == 'line':
                lines[rid] = r
                for t in [r.get('text', '')] + [w.get('text', '') for w in r.get('words', [])]:
                    if bad_text(t): add('K3', False, 'text not NFC, or has a control, bidi-override, zero-width, tag or unassigned character (B2)', rid); text_ok = False
                for w in r.get('words', []):
                    words[w['id']] = w
                    if not w['id'].startswith(rid + '/'): add('K4', False, 'word id not under its line', w['id'])
                if r.get('words') and ' '.join(w['text'] for w in r['words']) != r['text']: add('K3', False, 'line text is not its words joined by one space', rid)
    if text_ok: add('K3', True, 'all text NFC, no control characters')
    for lid in lines:
        if '/'.join(lid.split('/')[:2]) not in leaves: add('K4', False, 'line whose leaf is absent', lid)
    dw = book.get('digit_width')
    if dw:
        okw = all(len(i.split('/')[1]) == dw['leaf'] for i in leaves) and all(len(i.split('/')[2]) - 1 == dw['line'] for i in lines)
        add('K4', okw, 'digit width not fixed or not as declared in book.json')
    add('K4', True, 'id grammar checked for %d leaves, %d lines, %d words' % (len(leaves), len(lines), len(words)))
    c = book.get('counts', {})
    add('K5', not c or (c.get('leaves', len(leaves)) == len(leaves) and c.get('lines', len(lines)) == len(lines) and c.get('words', len(words)) == len(words)), 'counts in book.json do not match the pieces')
    # layers (L2: a public export may not hold a non-public layer)
    anchors = set(leaves) | set(lines) | set(words); layer_vis = {}
    bvis = book.get('visibility', 'private')
    pvis = {}   # effective visibility of every piece: its own, else the book's (Y9)
    for i, r in list(leaves.items()) + list(lines.items()): pvis[i] = r.get('visibility', bvis)
    for i, w in words.items(): pvis[i] = pvis.get('/'.join(i.split('/')[:3]), bvis)
    def anchor_floor(anc):
        # the least public piece among anchors (higher rank = less public); an anchor on a word counts as its line
        rs = [RANK[pvis.get(a, pvis.get('/'.join(a.split('/')[:3]), bvis))] for a in anc]
        return max(rs) if rs else 0
    for L in book.get('layers', []):
        layer_vis[L['name']] = L['visibility']
        lp = P(L['file'])
        if not os.path.isfile(lp): add('K6', False, 'layer file missing', L['file']); continue
        if book.get('visibility') == 'public' and L['visibility'] != 'public': add('K6', False, 'non-public layer in a public export (rule L2)', L['name'])
        for r in jsonl(lp):
            er = val('layer-record', r); add('K6', not er, '; '.join(er[:2]), r.get('id', ''))
            for a in r.get('anchors', []):
                if a not in anchors: add('K6', False, 'anchor does not exist: ' + a, r.get('id', ''))
            if r.get('layer') != L['name']: add('K6', False, 'record layer name differs from file layer', r.get('id', ''))
            if RANK.get(r.get('visibility', 'private'), 2) < RANK[L['visibility']]: add('K6', False, 'record is more public than its layer (Y5)', r.get('id', ''))
            if RANK.get(r.get('visibility', 'private'), 2) < anchor_floor(r.get('anchors', [])): add('K6', False, 'record is more public than the least public piece it is anchored on (Y9)', r.get('id', ''))
    # text_basis: a correction's `before` must be in the line text when as-printed, its `after` when corrected
    basis = book.get('text_basis')
    for L in book.get('layers', []):
        lp = P(L['file'])
        if not os.path.isfile(lp): continue
        for r in jsonl(lp):
            if r.get('kind') == 'correction' and isinstance(r.get('value'), dict) and r.get('status') == 'live':
                key = 'before' if basis == 'as-printed' else 'after'
                for a in r.get('anchors', []):
                    if a in lines and isinstance(r['value'].get(key), str) and r['value'][key] not in lines[a]['text']:
                        add('K6', False, 'correction %s not found in the line text (text_basis=%s)' % (key, basis), r.get('id', ''))
    add('K6', True, 'layers checked')
    # lexicon entities
    lx = P(book.get('files', {}).get('lexicon', 'lexicon/entities.jsonl'))
    if os.path.isfile(lx):
        seen = set()
        for r in jsonl(lx):
            er = val('entity', r); add('K2', not er, '; '.join(er[:2]), r.get('id', 'entity'))
            if r.get('id') in seen: add('K4', False, 'duplicate entity id', r.get('id'))
            seen.add(r.get('id'))
            if book.get('visibility') == 'public' and r.get('visibility', 'public') != 'public': add('K11', False, 'non-public entity in a public export', r.get('id', ''))
    # images
    ip = P(book.get('files', {}).get('images', 'images.json'))
    if TEXT:   # B7t / K7 inverted: a text-only book has no images.json, no media folder and no image or box on any record
        add('K7', not os.path.exists(ip) and not os.path.isdir(P('media')) and 'images' not in book.get('files', {}), 'text-book/1 must have no images.json, no media/ and no files.images')
        add('K7', not any('image' in l for l in leaves.values()) and not any('box' in l for l in lines.values()), 'text-book/1: a leaf has image, or a line has box')
    elif os.path.isfile(ip):
        im = load(ip); er = val('images', im); add('K7', not er, '; '.join(er[:2]), 'images.json')
        have = {k for k in im.get('leaves', {})}; need = {l.split('/')[1] for l in leaves}
        add('K7', need <= have, 'leaves without an image entry: %s' % sorted(need - have)[:5])
    else: add('K7', False, 'images.json missing')
    # search chunks
    ent_vis = {}
    _lx = P(book.get('files', {}).get('lexicon', 'lexicon/entities.jsonl'))
    if os.path.isfile(_lx): ent_vis = {e['id']: e.get('visibility', 'public') for e in jsonl(_lx)}
    sp = P(book.get('files', {}).get('search_chunks', 'search/chunks.jsonl'))
    if os.path.isfile(sp):
        for r in jsonl(sp):
            er = val('search-chunk', r); add('K8', not er, '; '.join(er[:2]), r.get('id', ''))
            for a in r.get('anchors', []):
                if a not in anchors: add('K8', False, 'chunk anchor does not exist: ' + a, r.get('id', ''))
            if r.get('layer') == 'lexicon':
                lv = ent_vis.get(r.get('entity'))
                if lv is None: add('K8', False, 'lexicon chunk names an entity that is not in lexicon/entities.jsonl', r.get('id', '')); continue
            else: lv = layer_vis.get(r.get('layer'), 'public' if r.get('layer') == 'base' else 'private')
            if RANK[r.get('visibility', 'private')] < RANK[lv]: add('K8', False, 'chunk is more public than its layer (rule S17/S19)', r.get('id', ''))
            if r.get('layer') != 'lexicon' and RANK[r.get('visibility', 'private')] < anchor_floor(r.get('anchors', [])): add('K8', False, 'chunk is more public than the least public piece it is anchored on (Y9, Q4)', r.get('id', ''))
        mp = P(book.get('files', {}).get('embeddings_manifest', 'search/embeddings-manifest.json'))
        if os.path.isfile(mp):
            m = load(mp); er = val('embeddings-manifest', m); add('K8', not er, '; '.join(er[:2]), 'embeddings-manifest.json')
            add('K8', m.get('chunks_hash') == sha3(open(sp, 'rb').read()), 'embeddings manifest chunks_hash does not match chunks.jsonl')
    add('K8', True, 'search chunks checked')
    # seal
    sd = P(book.get('files', {}).get('seal', 'seal/'))
    mf = os.path.join(sd, 'manifest.json')
    if os.path.isfile(mf):
        man = load(mf); er = val('seal-manifest', man); add('K9', not er, '; '.join(er[:2]), 'seal/manifest.json')
        pub = man.get('public', [])
        add('K9', [p['id'] for p in pub] == sorted(p['id'] for p in pub) and len({p['id'] for p in pub}) == len(pub), 'manifest ids not sorted/unique')
        add('K9', man.get('count') == len(pub) + len(man.get('gated', [])), 'manifest count does not match entries')
        for p in pub:
            rid = p['id']
            if rid in leaves:
                l = leaves[rid]; piece = {'id': rid, 'kind': 'leaf', 'printed_page': l['printed_page']} if 'image' not in l else {'id': rid, 'kind': 'leaf', 'printed_page': l['printed_page'], 'image': {'media_type': l['image']['media_type'], 'sha3_384': l['image']['sha3_384'], 'bytes': l['image']['bytes'], 'source_sha256': l['image'].get('source_sha256', '')}}
            elif rid in lines:
                l = lines[rid]; piece = {'id': rid, 'kind': 'line', 'zone': l['zone'], 'text': l['text']}
            else: add('K9', False, 'sealed id not in pieces', rid); continue
            add('K9', sha3(b'IBF_PIECE_v1' + jcs(piece)) == p['h'], 'piece hash mismatch', rid)
        rp = os.path.join(sd, 'release.json')
        if os.path.isfile(rp):
            rel = load(rp); er = val('seal-release', rel); add('K9', not er, '; '.join(er[:2]), 'seal/release.json')
            add('K9', rel.get('text_basis') == book.get('text_basis'), 'release payload text_basis differs from book.json text_basis', 'seal/release.json')
            add('K9', rel.get('manifest_hash') == sha3(b'IBF_MANIFEST_v1' + jcs(man)) and rel.get('count') == man.get('count'), 'release payload does not match the manifest')
        if os.path.isfile(rp):
            for need in ('release.sig', 'publisher-key.json'):
                add('K9', os.path.isfile(os.path.join(sd, need)) and os.path.getsize(os.path.join(sd, need)) > 0, 'sealed release has no %s (signatures are verified by the sealing tool)' % need, need)
        add('K9', True, 'seal manifest checked (release_root needs Merkle v2: done by the sealing tool, not here)')
        for ep in glob.glob(os.path.join(sd, 'editions', '*.json')):
            ed = load(ep); er = val('ibf-edition', ed); add('K10', not er, '; '.join(er[:2]), os.path.basename(ep))
            if ed.get('isbn'):
                d = ed['isbn']; ck = (10 - sum(int(x) * (1 if i % 2 == 0 else 3) for i, x in enumerate(d[:12])) % 10) % 10
                add('K10', ck == int(d[12]), 'ISBN check digit wrong', os.path.basename(ep))
                add('K10', bool(ed.get('sealed_release')), 'ISBN on an edition with no sealed_release', os.path.basename(ep))
            stem = os.path.basename(ep)[:-5]
            add('K10', stem == ed.get('edition_id'), 'edition file name must be <edition_id>.json (got %s)' % os.path.basename(ep), os.path.basename(ep))
            if ed.get('sealed_release'): add('K10', os.path.isfile(ep[:-5] + '.sig') and os.path.getsize(ep[:-5] + '.sig') > 0, 'sealed edition has no %s.sig beside it (the signature itself is verified by the sealing tool)' % stem, os.path.basename(ep))
            add('K10', bool(re.fullmatch(re.escape(coll) + r'\.r[1-9][0-9]{0,3}', ed.get('edition_id', ''))), 'edition_id missing, or not <collection>.r<N>', os.path.basename(ep))
    # K11: in a public export nothing may carry a non-public visibility (layers, chunks, images, lexicon)
    if book.get('visibility') == 'public':
        bad = 0
        for f in glob.glob(os.path.join(pkg, '**', '*.jsonl'), recursive=True):
            for r in jsonl(f):
                if r.get('visibility', 'public') != 'public': add('K11', False, 'non-public record in a public export', r.get('id', os.path.basename(f))); bad += 1
        ip2 = P(book.get('files', {}).get('images', 'images.json'))
        if os.path.isfile(ip2):
            for k, v in load(ip2).get('leaves', {}).items():
                if v.get('visibility', 'public') != 'public': add('K11', False, 'non-public image in a public export', k); bad += 1
        if not bad: add('K11', True, 'nothing non-public in this public export')
    return R
def main(argv):
    pkg = argv[1]; as_json = '--json' in argv
    if not os.path.isdir(pkg): print('cannot read', pkg); return 2
    res = check(pkg)
    fails = [r for r in res if not r[1]]
    # one PASS/FAIL line per rule
    for rule in sorted({r[0] for r in res}, key=lambda s: int(s[1:])):
        rs = [r for r in res if r[0] == rule]; bad = [r for r in rs if not r[1]]
        if as_json: print(json.dumps({'rule': rule, 'status': 'FAIL' if bad else 'PASS', 'fails': [{'message': b[2], 'piece': b[3]} for b in bad]}, ensure_ascii=False))
        elif bad:
            for b in bad[:20]: print('FAIL %s: %s%s' % (rule, b[2], ' [' + b[3] + ']' if b[3] else ''))
        else: print('PASS %s' % rule)
    # a pass on K9/K10 means the seal FILES agree; it does not mean the signature or Merkle root was verified here (review finding 3)
    if os.path.isfile(os.path.join(pkg, 'seal', 'manifest.json')):
        msg = 'seal present: files consistent; signature and Merkle root NOT verified by this checker. Run `ibf-seal verify` before calling this book sealed.'
        print(json.dumps({'rule': 'NOTE', 'status': 'INFO', 'message': msg}) if as_json else 'NOTE ' + msg)
    return 1 if fails else 0
if __name__ == '__main__': sys.exit(main(sys.argv))
