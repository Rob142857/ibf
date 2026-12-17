#!/usr/bin/env python3
"""Make a skeleton IBF v0.2 package (page-image-book/1) from a folder of page images and page text files.

Input folder `source/`:
  0001.txt  0001.webp   (the same 4-digit number; .png and .jpg also work)
  0002.txt  0002.png    ...
Each .txt: one PRINTED line per text line. Optional first line `# printed_page: 12`. A line may start with a zone letter and a bar,
e.g. `r|THE PAPYRUS OF ANI` (r running head, t text, f footnote, c caption, h hieroglyphs, p plate); the default zone is t.
Text is taken exactly as given (it must already be Unicode NFC). Output is AS-PRINTED text (text_basis as-printed).

Usage: python make_package.py --source source/ --out my-book/ --collection my-book-1900 --title "My Book" --author "A. Author" --licence "Public domain" --cite "A. Author, My Book (1900), p. {printed_page} [{anchor}]"
Then:  python validate: python tools/ibf_validate.py my-book/
"""
import argparse, glob, hashlib, json, os, re, shutil, unicodedata
ap = argparse.ArgumentParser()
for a in ('source', 'out', 'collection', 'title', 'author', 'licence', 'cite'): ap.add_argument('--' + a, required=True)
ap.add_argument('--release', default='r1'); ap.add_argument('--visibility', default='public', choices=['public', 'plan', 'private'])
ap.add_argument('--lang', default='en'); ap.add_argument('--text-only', action='store_true', help='profile text-book/1: no images, no images.json (a text-only book)'); ap.add_argument('--copy-images', action='store_true', help='copy images into media/ (bundle form)')
A = ap.parse_args()
sha3 = lambda b: hashlib.sha3_384(b).hexdigest()
def w(path, obj, lines=False):
    p = os.path.join(A.out, path); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        if lines: f.write(''.join(json.dumps(x, ensure_ascii=False, sort_keys=True) + '\n' for x in obj))
        else: json.dump(obj, f, indent=1, ensure_ascii=False, sort_keys=True)
txts = sorted(glob.glob(os.path.join(A.source, '[0-9][0-9][0-9][0-9]*.txt')))
assert txts, 'no NNNN.txt files in ' + A.source
maxlines = 0; parsed = []
for t in txts:
    n = os.path.basename(t)[:4]; lines = open(t, encoding='utf-8').read().split('\n')
    while lines and lines[-1] == '': lines.pop()
    printed = ''
    if lines and lines[0].startswith('# printed_page:'): printed = lines.pop(0).split(':', 1)[1].strip()
    recs = []
    for ln in lines:
        m = re.match(r'^([rtfchp])\|(.*)$', ln); zone, text = (m.group(1), m.group(2)) if m else ('t', ln)
        assert unicodedata.normalize('NFC', text) == text and not any(ord(c) < 32 for c in text), 'text not NFC or has a control character on page ' + n
        recs.append((zone, text))
    maxlines = max(maxlines, len(recs)); parsed.append((n, printed, recs))
lw = 2 if maxlines <= 99 else 3
img_index, n_lines, chunks = {}, 0, []
for n, printed, recs in parsed:
    img = [] if A.text_only else [p for e in ('webp', 'png', 'jpg') for p in glob.glob(os.path.join(A.source, n + '.' + e))]
    assert img or A.text_only, 'no image for page ' + n
    if img: data = open(img[0], 'rb').read(); ext = os.path.splitext(img[0])[1][1:]
    leaf_id = '%s/%s' % (A.collection, n)
    leaf = {'id': leaf_id, 'kind': 'leaf', 'printed_page': printed} if A.text_only else {'id': leaf_id, 'kind': 'leaf', 'printed_page': printed, 'image': {'media_type': {'webp': 'image/webp', 'png': 'image/png', 'jpg': 'image/jpeg'}[ext], 'sha3_384': sha3(data), 'bytes': len(data)}}
    rows = [leaf]
    for i, (zone, text) in enumerate(recs, 1):
        lid = '%s/%s%0*d' % (leaf_id, zone, lw, i)
        rows.append({'id': lid, 'kind': 'line', 'zone': zone, 'text': text}); n_lines += 1
        chunks.append({'id': '%s/c/%s-%s%0*d' % (A.collection, n, zone, lw, i), 'unit': 'text', 'anchors': [lid], 'text': text, 'layer': 'base', 'visibility': A.visibility, 'licence': A.licence})
    w('pieces/%s.jsonl' % n, rows, lines=True)
    if img:
        rel = 'media/%s.%s' % (n, ext) if A.copy_images else os.path.basename(img[0])
        if A.copy_images: os.makedirs(os.path.join(A.out, 'media'), exist_ok=True); shutil.copy(img[0], os.path.join(A.out, rel))
        img_index[n] = {'file': rel}
if not A.text_only: w('images.json', {'collection': A.collection, 'visibility': A.visibility, 'leaves': img_index})
w('search/chunks.jsonl', chunks, lines=True)
open(os.path.join(A.out, 'recipes.log'), 'w').write('')
w('lexicon/entities.jsonl', [], lines=True)
w('book.json', {'format': 'ibf/0.2', 'collection': A.collection, 'title': A.title, 'authors': [{'name': A.author, 'role': 'author'}], 'profile': 'text-book/1' if A.text_only else 'page-image-book/1',
  'text_basis': 'as-printed', 'release': A.release, 'language': [A.lang], 'licence': A.licence, 'visibility': A.visibility,
  'cite': {'template': A.cite}, 'zones_used': sorted({z for _, _, r in parsed for z, _ in r}), 'digit_width': {'leaf': 4, 'line': lw},
  'counts': {'leaves': len(parsed), 'lines': n_lines}, 'layers': [],
  'files': dict({'pieces': 'pieces/', 'lexicon': 'lexicon/entities.jsonl', 'search_chunks': 'search/chunks.jsonl', 'recipes_log': 'recipes.log'}, **({} if A.text_only else {'images': 'images.json'}))})
print('made %s: %d leaves, %d lines. Next: python tools/ibf_validate.py %s' % (A.out, len(parsed), n_lines, A.out))
