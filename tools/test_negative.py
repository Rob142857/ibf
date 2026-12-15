"""Negative tests: break a copy of the sample in one way, expect the named rule to FAIL. Run: python tools/test_negative.py"""
import os, shutil, json, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ibf_validate as V
EX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'examples', 'sample-book')
def mutate(fn):
    d = tempfile.mkdtemp(); p = os.path.join(d, 'pkg'); shutil.copytree(EX, p); fn(p); r = V.check(p); shutil.rmtree(d); return r
def edit_json(path, f):
    def g(p):
        fp = os.path.join(p, path); o = json.load(open(fp, encoding='utf-8')); f(o); json.dump(o, open(fp, 'w', encoding='utf-8'), ensure_ascii=False)
    return g
def edit_lines(path, f):
    def g(p):
        fp = os.path.join(p, path); rs = [json.loads(l) for l in open(fp, encoding='utf-8') if l.strip()]; f(rs); open(fp, 'w', encoding='utf-8').write('\n'.join(json.dumps(r, ensure_ascii=False) for r in rs) + '\n')
    return g
CASES = [
 ('K4 bad line id', 'K4', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('id', 'ani-1913-v2/0016/x01'))),
 ('K4 duplicate id', 'K4', edit_lines('pieces/0016.jsonl', lambda rs: rs[2].__setitem__('id', rs[1]['id']))),
 ('K4 wrong collection', 'K4', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('id', 'other-book/0016/r01'))),
 ('K3 not NFC', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'e\u0301'))),
 ('K3 control character', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'a\u0007b'))),
 ('K5 count mismatch', 'K5', edit_json('book.json', lambda o: o['counts'].__setitem__('lines', 99))),
 ('K6 anchor missing', 'K6', edit_lines('layers/modern-names.jsonl', lambda rs: rs[0].__setitem__('anchors', ['ani-1913-v2/0099/r01']))),
 ('K6 ai record without recipe', 'K6', edit_lines('layers/modern-names.jsonl', lambda rs: rs[0].__setitem__('made_by', 'ai'))),
 ('K6 non-public layer in a public export', 'K6', edit_json('book.json', lambda o: o['layers'][0].__setitem__('visibility', 'private'))),
 ('K7 image entry missing', 'K7', edit_json('images.json', lambda o: o['leaves'].clear())),
 ('K8 chunk more public than its layer', 'K8', edit_lines('search/chunks.jsonl', lambda rs: rs[0].update({'layer': 'modern-names', 'visibility': 'public'}) or None)),
 ('K9 piece hash tampered', 'K9', edit_json('seal/manifest.json', lambda o: o['public'][1].__setitem__('h', '0' * 96))),
 ('K9 text changed after sealing', 'K9', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].update({'text': 'changed', 'words': []}))),
 ('K10 ISBN without a sealed release', 'K10', edit_json('seal/editions/ani-1913-v2.r1.json', lambda o: o.update({'isbn': '9781064390603', 'sealed_release': ''}))),
 ('K10 ISBN bad check digit', 'K10', edit_json('seal/editions/ani-1913-v2.r1.json', lambda o: o.update({'isbn': '9781064390604', 'sealed_release': 'a' * 96}))),
 ('K10 edition_id of another collection', 'K10', edit_json('seal/editions/ani-1913-v2.r1.json', lambda o: o.__setitem__('edition_id', 'other-book.r1'))),
 ('K9 sig_alg not ML-DSA-87', 'K9', edit_json('seal/release.json', lambda o: o.__setitem__('sig_alg', 'ML-DSA-65'))),
 ('K9 asserted_at without Z', 'K9', edit_json('seal/release.json', lambda o: o['rights_claim'].__setitem__('asserted_at', '2026-12-15T00:00:00+10:00'))),
 ('K2 text_basis missing', 'K2', edit_json('book.json', lambda o: o.pop('text_basis'))),
 ('K6 correction before not in printed text', 'K6', edit_lines('layers/modern-names.jsonl', lambda rs: rs[0].update({'kind': 'correction', 'value': {'before': 'ZZZ-not-there', 'after': 'x', 'basis': 'test'}}))),
 ('K9 release text_basis differs from book.json', 'K9', edit_json('seal/release.json', lambda o: o.__setitem__('text_basis', 'corrected'))),
 ('K2 entity with bad status', 'K2', edit_lines('lexicon/entities.jsonl', lambda rs: rs[0].__setitem__('status', 'draft'))),
 ('K11 private entity in a public export', 'K11', edit_lines('lexicon/entities.jsonl', lambda rs: rs[0].__setitem__('visibility', 'private'))),
 ('K8 lexicon chunk more public than its entity', 'K8', lambda p: (edit_lines('lexicon/entities.jsonl', lambda rs: rs[0].__setitem__('visibility', 'plan'))(p), edit_json('book.json', lambda o: o.__setitem__('visibility', 'plan'))(p))),
 ('K8 lexicon chunk without entity', 'K8', edit_lines('search/chunks.jsonl', lambda rs: rs[1].pop('entity'))),
 ('K10 edition file not named by edition_id', 'K10', lambda p: os.rename(os.path.join(p, 'seal/editions/ani-1913-v2.r1.json'), os.path.join(p, 'seal/editions/1.0.json'))),
 ('K10 sealed edition without a .sig', 'K10', lambda p: os.remove(os.path.join(p, 'seal/editions/ani-1913-v2.r1.sig'))),
 ('K9 sealed release without release.sig', 'K9', lambda p: os.remove(os.path.join(p, 'seal/release.sig'))),
 ('K9 sealed release without publisher-key.json', 'K9', lambda p: os.remove(os.path.join(p, 'seal/publisher-key.json'))),
 ('K3 bidi override in text', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'a\u202eb'))),
 ('K3 zero-width space in text', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'a\u200bb'))),
 ('K3 tag character in text', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'a\U000e0041b'))),
 ('K3 C1 control in text', 'K3', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('text', 'a\u0085b'))),
 ('K4 id with trailing newline', 'K4', edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('id', rs[1]['id'] + '\n'))),
 ('K2 path escapes the package', 'K2', edit_json('book.json', lambda o: o['layers'][0].__setitem__('file', '../x.jsonl'))),
 ('K2 absolute path', 'K2', edit_json('book.json', lambda o: o['layers'][0].__setitem__('file', '/etc/x.jsonl'))),
 ('K2 reserved layer name lexicon', 'K2', edit_json('book.json', lambda o: o['layers'][0].__setitem__('name', 'lexicon'))),
 ('K2 entity without visibility', 'K2', edit_lines('lexicon/entities.jsonl', lambda rs: rs[0].pop('visibility'))),
 ('K9 asserted_at not a real date', 'K9', edit_json('seal/release.json', lambda o: o['rights_claim'].__setitem__('asserted_at', 'xZ'))),
 ('K10 ISBN with a wrong prefix', 'K10', edit_json('seal/editions/ani-1913-v2.r1.json', lambda o: o.update({'isbn': '1234567890123', 'sealed_release': 'a' * 96}))),
 ('K8 public chunk over a gated piece', 'K8', lambda p: (edit_json('book.json', lambda o: o.__setitem__('visibility', 'plan'))(p), edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('visibility', 'private'))(p), edit_lines('search/chunks.jsonl', lambda rs: [rs[0].update({'layer': 'base', 'visibility': 'public', 'anchors': [rs[1]['id'] if False else 'ani-1913-v2/0016/r01']}), rs[0].pop('entity', None)] and None)(p))),
 ('K6 public record over a gated piece', 'K6', lambda p: (edit_json('book.json', lambda o: o.__setitem__('visibility', 'plan'))(p), edit_lines('pieces/0016.jsonl', lambda rs: rs[1].__setitem__('visibility', 'private'))(p))),
 ('K11 private image in public export', 'K11', edit_json('images.json', lambda o: o['leaves']['0016'].__setitem__('visibility', 'private'))),
]
# the layers case for K8 needs a private layer so the chunk gate bites
def fix(case):
    n, rule, f = case
    if n.startswith('K8'):
        def g(p):
            edit_json('book.json', lambda o: (o['layers'][0].__setitem__('visibility', 'private'), o.__setitem__('visibility', 'plan')))(p)
            f(p)
        return n, rule, g
    return case
ok = True
base = V.check(EX); assert all(r[1] for r in base), 'sample must pass first'
for c in CASES:
    n, rule, f = fix(c); r = mutate(f); hit = [x for x in r if x[0] == rule and not x[1]]
    print(('PASS ' if hit else 'MISS ') + n + (' -> ' + hit[0][2][:70] if hit else '')); ok &= bool(hit)
print('ALL NEGATIVE TESTS CAUGHT' if ok else 'SOME NOT CAUGHT'); sys.exit(0 if ok else 1)
