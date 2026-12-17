"""Writes the IBF v0.2 JSON Schemas (draft 2020-12) into ../schemas. Run: python tools/make_schemas.py"""
import json, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'spec', 'schemas')
BASE = 'https://ibf.invalid/v0.2/'   # placeholder: nothing is published (private hold)
COLL = r'[a-z0-9]+(?:-[a-z0-9]+)*'
LEAFN = r'[0-9]{4,6}'
D = {  # shared definitions, copied into each schema's $defs
 'collection_id': {'type': 'string', 'pattern': '^' + COLL + '$', 'minLength': 3, 'maxLength': 64},
 'leaf_id': {'type': 'string', 'pattern': '^' + COLL + '/' + LEAFN + '$'},
 'line_id': {'type': 'string', 'pattern': '^' + COLL + '/' + LEAFN + '/[rtfchp][0-9]{2,3}$'},
 'word_id': {'type': 'string', 'pattern': '^' + COLL + '/' + LEAFN + '/[rtfchp][0-9]{2,3}/w[0-9]{2,4}$'},
 'piece_id': {'type': 'string', 'pattern': '^' + COLL + '/' + LEAFN + '(/[rtfchp][0-9]{2,3})?$'},
 'anchor_id': {'type': 'string', 'pattern': '^' + COLL + '/' + LEAFN + '(/[rtfchp][0-9]{2,3}(/w[0-9]{2,4})?)?$'},
 'edition_id': {'type': 'string', 'pattern': '^' + COLL + r'\.r[1-9][0-9]{0,3}$'},
 'release_tag': {'type': 'string', 'pattern': '^[a-z0-9][a-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)*$', 'maxLength': 128},
 'zone': {'type': 'string', 'enum': ['r', 't', 'f', 'c', 'h', 'p']},
 'hex96': {'type': 'string', 'pattern': '^[0-9a-f]{96}$'},
 'visibility': {'type': 'string', 'enum': ['public', 'plan', 'private']},
 'how_sure': {'type': 'string', 'enum': ['consensus', 'plausible', 'speculative']},
 'made_by': {'type': 'string', 'enum': ['author-print', 'human', 'machine-reading', 'ai', 'ours-maker-not-recorded']},
 'nfc_text': {'type': 'string', 'description': 'Unicode NFC, no control characters below U+0020 (checker rule K3 enforces; a schema cannot).'},
 'source': {'anyOf': [{'type': 'string'}, {'type': 'object', 'additionalProperties': False, 'required': ['ref'], 'properties': {'ref': {'type': 'string'}, 'id': {'type': 'string'}, 'page': {'type': 'string'}, 'note': {'type': 'string'}}}], 'description': 'A source: a plain string, or an object {ref, id?, page?, note?} that keeps where in the source it comes from.'},
 'iso_time': {'type': 'string', 'pattern': r'^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:([0-5][0-9]|60)(\.[0-9]+)?Z$', 'description': 'RFC 3339 UTC, ends with Z (real date and time ranges)'},
 'safe_path': {'type': 'string', 'minLength': 1, 'pattern': r'^(?!/)(?![A-Za-z]:)(?!.*(^|/)\.\.(/|$))[^\\\x00-\x1f]+$', 'description': 'Relative path inside the package: no leading slash, no drive letter, no `..`, no backslash.'},
 'checked_by': {'type': 'string', 'description': '"unchecked" or "<name>, <YYYY-MM-DD>"', 'pattern': '^(unchecked|.+, [0-9]{4}-[0-9]{2}-[0-9]{2})$'},
}
def schema(name, title, body, defs):
    s = {'$schema': 'https://json-schema.org/draft/2020-12/schema', '$id': BASE + name + '.schema.json', 'title': title,
         '$defs': {k: D[k] for k in defs}}
    s.update(body)
    json.dump(s, open(os.path.join(OUT, name + '.schema.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
R = lambda k: {'$ref': '#/$defs/' + k}
S = {'type': 'string'}
# 1 book.json
schema('book', 'IBF book manifest (book.json)', {
 'type': 'object', 'additionalProperties': False,
 'required': ['format', 'collection', 'title', 'profile', 'release', 'licence', 'cite', 'visibility', 'text_basis'],
 'properties': {
  'format': {'const': 'ibf/0.2'}, 'collection': R('collection_id'), 'title': S,
  'authors': {'type': 'array', 'items': {'type': 'object', 'required': ['name', 'role'], 'additionalProperties': False,
     'properties': {'name': S, 'role': {'enum': ['author', 'editor', 'translator', 'introduction', 'commentary', 'other']}}}},
  'profile': {'enum': ['page-image-book/1', 'text-book/1']}, 'release': R('release_tag'),
  'text_basis': {'enum': ['as-printed', 'corrected'], 'description': 'What every line `text` in pieces/ is: the text as printed (never changed; corrections are a layer) or the text after corrections. The seal covers `text`, so this MUST be stated.'},
  'language': {'type': 'array', 'items': S, 'description': 'BCP 47 tags of the text, e.g. ["en","egy"]'},
  'licence': S, 'visibility': R('visibility'),
  'cite': {'type': 'object', 'required': ['template'], 'additionalProperties': False, 'properties': {
      'template': {'type': 'string', 'description': 'Citation template; fields {title} {author} {printed_page} {anchor}.'},
      'bibliographic': {'type': 'string', 'description': 'Plain full reference, e.g. Budge, 1913, vol. II.'}}},
  'zones_used': {'type': 'array', 'items': R('zone'), 'uniqueItems': True},
  'digit_width': {'type': 'object', 'additionalProperties': False, 'required': ['leaf', 'line'],
     'properties': {'leaf': {'type': 'integer', 'minimum': 4, 'maximum': 6}, 'line': {'type': 'integer', 'minimum': 2, 'maximum': 3}}},
  'counts': {'type': 'object', 'additionalProperties': False, 'properties': {
     'leaves': {'type': 'integer', 'minimum': 0}, 'lines': {'type': 'integer', 'minimum': 0}, 'words': {'type': 'integer', 'minimum': 0}}},
  'layers': {'type': 'array', 'items': {'type': 'object', 'required': ['name', 'file', 'visibility'], 'additionalProperties': False,
     'properties': {'name': {'type': 'string', 'pattern': '^[a-z][a-z0-9-]*$', 'not': {'enum': ['base', 'lexicon']}, 'description': '`base` and `lexicon` are reserved built-in gates and cannot be declared.'}, 'file': R('safe_path'), 'visibility': R('visibility'), 'description': S}}},
  'files': {'type': 'object', 'additionalProperties': False, 'properties': {
     'pieces': R('safe_path'), 'lexicon': R('safe_path'), 'images': R('safe_path'), 'search_chunks': R('safe_path'), 'embeddings_manifest': R('safe_path'), 'recipes_log': R('safe_path'), 'seal': R('safe_path')}},
  'editions': {'type': 'array', 'items': {'$ref': 'ibf-edition.schema.json'}},
  'speech': {'type': 'object', 'description': 'OPTIONAL; planned, not in v0.2 conformance.'}}},
 ['collection_id', 'release_tag', 'zone', 'visibility', 'safe_path'])
# 2 leaf record (first line of pieces/<leaf>.jsonl)
schema('leaf', 'IBF leaf record', {
 'type': 'object', 'additionalProperties': False,
 'required': ['id', 'kind', 'printed_page', 'image'],
 'properties': {'id': R('leaf_id'), 'kind': {'const': 'leaf'}, 'printed_page': {'type': 'string', 'description': 'As printed ("342", "xiv", ""); not the scan sequence.'},
   'visibility': R('visibility'), 'status': {'enum': ['live', 'withdrawn']},
   'width': {'type': 'integer', 'minimum': 1}, 'height': {'type': 'integer', 'minimum': 1},
   'review': {'enum': ['reviewed', 'partial', 'unreviewed']},
   'image': {'type': 'object', 'additionalProperties': False, 'required': ['media_type', 'sha3_384', 'bytes'], 'properties': {
      'media_type': {'enum': ['image/webp', 'image/png', 'image/jpeg']}, 'sha3_384': R('hex96'), 'bytes': {'type': 'integer', 'minimum': 1},
      'source_sha256': {'type': 'string', 'pattern': '^[0-9a-f]{64}$'}}}}}, ['leaf_id', 'hex96', 'visibility'])
# 2b leaf record for the text-only profile text-book/1: no image, no scan data at all
schema('leaf-text', 'IBF leaf record (profile text-book/1: no image)', {
 'type': 'object', 'additionalProperties': False,
 'required': ['id', 'kind', 'printed_page'],
 'properties': {'id': R('leaf_id'), 'kind': {'const': 'leaf'}, 'printed_page': {'type': 'string', 'description': 'As printed ("342", "xiv", ""); not the scan sequence.'},
   'visibility': R('visibility'), 'status': {'enum': ['live', 'withdrawn']},
   'review': {'enum': ['reviewed', 'partial', 'unreviewed']}}}, ['leaf_id', 'visibility'])
# 3 line record
schema('line', 'IBF line record (with optional words)', {
 'type': 'object', 'additionalProperties': False, 'required': ['id', 'kind', 'zone', 'text'],
 'properties': {'id': R('line_id'), 'kind': {'const': 'line'}, 'zone': R('zone'), 'text': R('nfc_text'),
   'lang': {'type': 'string'}, 'dir': {'enum': ['ltr', 'rtl']},
   'box': {'type': 'array', 'items': {'type': 'integer', 'minimum': 0}, 'minItems': 4, 'maxItems': 4, 'description': '[x, y, w, h] in scan pixels (not sealed)'},
   'words': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['id', 'text'], 'properties': {
        'id': R('word_id'), 'text': R('nfc_text'), 'italic': {'type': ['boolean', 'null']}, 'box': {'type': 'array', 'items': {'type': 'integer'}, 'minItems': 4, 'maxItems': 4}}}},
   'visibility': R('visibility'), 'status': {'enum': ['live', 'withdrawn']}}}, ['line_id', 'word_id', 'zone', 'nfc_text', 'visibility'])
# 4 layer record
schema('layer-record', 'IBF layer record', {
 'type': 'object', 'additionalProperties': False,
 'required': ['id', 'layer', 'kind', 'anchors', 'value', 'how_sure', 'made_by', 'checked_by', 'sources', 'licence', 'visibility', 'release', 'status'],
 'properties': {'id': {'type': 'string', 'pattern': '^[a-z][a-z0-9-]*/[A-Za-z0-9._:-]+$', 'description': '<layer>/<local id>; the local id may contain a colon (for example cor:a-m0001)'},
   'layer': {'type': 'string', 'pattern': '^[a-z][a-z0-9-]*$'},
   'kind': {'enum': ['modern-name', 'correction', 'entity-mention', 'note', 'translation', 'transliteration', 'gloss', 'verse-unit', 'commentary-link', 'section', 'other']},
   'anchors': {'type': 'array', 'minItems': 1, 'items': R('anchor_id')},
   'value': {'type': 'object', 'description': 'Kind-specific payload, e.g. {"printed":"Sesheta","modern":"Seshat"}.'},
   'how_sure': R('how_sure'), 'made_by': R('made_by'), 'checked_by': R('checked_by'),
   'recipe': {'type': 'string', 'description': 'Required when made_by is "ai": recipe id from recipes.log.'},
   'sources': {'type': 'array', 'minItems': 1, 'items': R('source')}, 'licence': S, 'visibility': R('visibility'),
   'release': R('release_tag'), 'status': {'enum': ['live', 'withdrawn', 'held-for-review']}},
 'if': {'properties': {'made_by': {'const': 'ai'}}}, 'then': {'required': ['recipe']}},
 ['anchor_id', 'how_sure', 'made_by', 'checked_by', 'visibility', 'release_tag', 'source'])
# 5 entity
schema('entity', 'IBF lexicon entity', {
 'type': 'object', 'additionalProperties': False, 'required': ['id', 'label', 'types', 'names', 'how_sure', 'sources', 'licence', 'visibility', 'status'],
 'properties': {'id': {'type': 'string', 'pattern': '^[a-z0-9]+([:-][a-z0-9]+)*$', 'description': 'e.g. seshat or ent:seshat (the live Budge site uses ent:<slug>)'}, 'label': S,
   'types': {'type': 'array', 'minItems': 1, 'items': {'enum': ['god', 'person', 'place', 'object', 'spell', 'text', 'collective', 'epithet', 'other']}},
   'names': {'type': 'array', 'minItems': 1, 'items': {'type': 'object', 'additionalProperties': False, 'required': ['form', 'kind'],
       'properties': {'form': S, 'kind': {'enum': ['as-printed', 'modern', 'transliteration', 'variant', 'translation']}, 'lang': S, 'note': S, 'sources': {'type': 'array', 'items': R('source')}}}},
   'how_sure': R('how_sure'), 'external': {'type': 'object', 'additionalProperties': False, 'properties': {'wikidata': S, 'tla_lemma': S}},
   'sources': {'type': 'array', 'minItems': 1, 'items': R('source')}, 'licence': S, 'made_by': R('made_by'), 'checked_by': R('checked_by'),
   'visibility': R('visibility'), 'status': {'enum': ['live', 'withdrawn', 'held-for-review']}}}, ['how_sure', 'made_by', 'checked_by', 'visibility', 'source'])
# 6 search chunk
schema('search-chunk', 'IBF search chunk (the unit that is embedded)', {
 'type': 'object', 'additionalProperties': False, 'required': ['id', 'unit', 'anchors', 'text', 'visibility', 'layer'],
 'properties': {'id': {'type': 'string', 'pattern': '^' + COLL + '/(c|n|e|l|p)/[A-Za-z0-9._-]+$', 'description': '<collection>/<c text|n note|e entity|l layer|p provenance>/<local>'},
   'unit': {'enum': ['text', 'footnote', 'note', 'entity', 'layer-record', 'caption', 'alt-text', 'provenance']},
   'anchors': {'type': 'array', 'minItems': 1, 'items': R('anchor_id')}, 'text': R('nfc_text'),
   'layer': {'type': 'string', 'pattern': '^[a-z][a-z0-9-]*$', 'description': '"base", a declared layer name, or the reserved "lexicon" (gate = the entity record\'s own visibility); the access gate for the hit.'},
   'entity': {'type': 'string', 'description': 'Entity id in lexicon/entities.jsonl; REQUIRED when layer is "lexicon".'},
   'visibility': R('visibility'), 'licence': S},
 'if': {'properties': {'layer': {'const': 'lexicon'}}, 'required': ['layer']}, 'then': {'required': ['entity']}}, ['anchor_id', 'visibility', 'nfc_text'])
# 7 images.json
schema('images', 'IBF images index (images.json)', {
 'type': 'object', 'additionalProperties': False, 'required': ['collection', 'visibility', 'leaves'],
 'properties': {'collection': R('collection_id'), 'visibility': R('visibility'),
   'url_template': {'type': 'string', 'description': 'e.g. /img/{leaf}/w{width}.webp; signed and short-lived unless visibility is public (rule L1).'},
   'leaves': {'type': 'object', 'propertyNames': {'pattern': '^' + LEAFN + '$'}, 'additionalProperties': {'type': 'object', 'additionalProperties': False,
        'required': ['file'], 'properties': {'file': R('safe_path'),
           'visibility': R('visibility'), 'width': {'type': 'integer'}, 'height': {'type': 'integer'}}}}}}, ['collection_id', 'visibility', 'safe_path'])
# 8 embeddings manifest
schema('embeddings-manifest', 'IBF embeddings manifest (derived data, outside the seal)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'collection', 'release', 'model', 'dimension', 'chunk_rule', 'chunks_hash'],
 'properties': {'format': {'const': 'ibf-embeddings/1'}, 'collection': R('collection_id'), 'release': R('release_tag'),
   'model': {'type': 'object', 'required': ['id', 'version'], 'additionalProperties': False, 'properties': {'id': S, 'version': S}},
   'dimension': {'type': 'integer', 'minimum': 1}, 'chunk_rule': {'type': 'string', 'description': 'Plain, exact rule (or a recipe id) to rebuild the chunks.'},
   'chunks_hash': R('hex96'), 'vectors': {'type': 'string', 'description': 'Relative path of the vectors file, or empty when only the rebuild rule ships.'},
   'public_piece_hashes_only': {'const': True, 'description': 'True: the vectors and chunks cover public pieces only (Q5).'}}}, ['collection_id', 'release_tag', 'hex96'])
# 9 recipes.log line
schema('recipe-log', 'IBF recipes.log entry (one JSON line)', {
 'type': 'object', 'additionalProperties': False, 'required': ['time', 'recipe', 'input_hash', 'output_hash', 'checked_by'],
 'properties': {'time': R('iso_time'), 'recipe': S, 'model': S, 'input_hash': R('hex96'), 'output_hash': R('hex96'), 'checked_by': R('checked_by'), 'note': S}},
 ['iso_time', 'hex96', 'checked_by'])
# 10-12 seal files (sealing formats v1; shapes only)
schema('seal-manifest', 'IBF seal manifest (ibf-manifest/1; sealing formats v1)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'collection', 'release', 'count', 'public', 'gated'],
 'properties': {'format': {'const': 'ibf-manifest/1'}, 'collection': R('collection_id'), 'release': R('release_tag'), 'count': {'type': 'integer', 'minimum': 0},
   'public': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['id', 'h'], 'properties': {'id': R('piece_id'), 'h': R('hex96')}}},
   'gated': {'type': 'array', 'items': R('hex96')}}}, ['collection_id', 'release_tag', 'piece_id', 'hex96'])
schema('seal-release', 'IBF release payload (ibf-release/1; sealing formats v1)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'publisher', 'collection', 'release', 'count', 'release_root', 'manifest_hash', 'prev_release_root', 'sig_alg', 'text_basis', 'rights_claim'],
 'properties': {'format': {'const': 'ibf-release/1'}, 'publisher': S, 'collection': R('collection_id'), 'release': R('release_tag'), 'count': {'type': 'integer', 'minimum': 0, 'maximum': 9007199254740991},
   'release_root': R('hex96'), 'manifest_hash': R('hex96'), 'prev_release_root': {'type': 'string', 'pattern': '^([0-9a-f]{96})?$'},
   'sig_alg': {'const': 'ML-DSA-87', 'description': 'v1 seals use ML-DSA-87 only'},
   'text_basis': {'enum': ['as-printed', 'corrected'], 'description': 'Signed; MUST equal book.json text_basis. Not repeated in the edition record.'}, 'embeddings_manifest_hash': {'type': 'string', 'pattern': '^([0-9a-f]{96})?$'},
   'rights_claim': {'type': 'object', 'additionalProperties': False, 'required': ['claimant', 'basis', 'asserted_at'], 'properties': {'claimant': S, 'basis': S, 'asserted_at': R('iso_time')}}}},
 ['collection_id', 'release_tag', 'hex96', 'iso_time'])
schema('ibf-edition', 'IBF edition record (ibf-edition/1; sealing formats v1)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'collection', 'edition', 'edition_id', 'form', 'sealed_release', 'release_digest', 'isbn'],
 'properties': {'format': {'const': 'ibf-edition/1'}, 'collection': R('collection_id'), 'edition': S, 'edition_id': R('edition_id'),
   'form': {'enum': ['bundle', 'epub', 'pdf']}, 'sealed_release': {'type': 'string', 'pattern': '^([0-9a-f]{96})?$'}, 'release_digest': {'type': 'string', 'pattern': '^([0-9a-f]{96})?$'},
   'isbn': {'type': 'string', 'pattern': '^(97[89][0-9]{10})?$'}, 'publisher': S},
  'if': {'properties': {'isbn': {'minLength': 1}}, 'required': ['isbn']}, 'then': {'properties': {'sealed_release': {'minLength': 96}}}},
 ['collection_id', 'edition_id'])

# ---- v0.3 DRAFT schemas (spec/IBF-v0.3-DRAFT.md); not used by the v0.2 checkers ----
D['aux_id'] = {'type': 'string', 'pattern': '^' + COLL + r'/~(book|entity|layer|prov|range|file|blob)/[a-z0-9][a-z0-9:._/-]{0,95}$', 'description': 'Non-page piece id; the ~ sorts after every page id (PV1).'}
D['piece_id_v2'] = {'anyOf': [{'$ref': '#/$defs/piece_id'}, {'$ref': '#/$defs/aux_id'}]}
D['hex96_or_empty'] = {'type': 'string', 'pattern': '^([0-9a-f]{96})?$'}
schema('seal-manifest-2', 'IBF seal manifest (ibf-manifest/2; DRAFT v0.3)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'collection', 'release', 'count', 'public', 'gated'],
 'properties': {'format': {'const': 'ibf-manifest/2'}, 'collection': R('collection_id'), 'release': R('release_tag'), 'count': {'type': 'integer', 'minimum': 0},
   'public': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['id', 'h'], 'properties': {'id': R('piece_id_v2'), 'h': R('hex96')}}},
   'gated': {'type': 'array', 'items': R('hex96')}}}, ['collection_id', 'release_tag', 'piece_id', 'aux_id', 'piece_id_v2', 'hex96'])
schema('seal-release-2', 'IBF release payload (ibf-release/2; DRAFT v0.3)', {
 'type': 'object', 'additionalProperties': False,
 'required': ['format', 'publisher', 'collection', 'release', 'edition_id', 'release_number', 'count', 'public_count', 'release_root', 'manifest_hash', 'prev_release_root', 'history_hash', 'changes_hash', 'key_id', 'profile', 'sig_alg', 'text_basis', 'embeddings_manifest_hash', 'rights_claim'],
 'properties': {'format': {'const': 'ibf-release/2'}, 'publisher': S, 'collection': R('collection_id'), 'release': R('release_tag'), 'edition_id': R('edition_id'),
   'release_number': {'type': 'integer', 'minimum': 1, 'maximum': 9999}, 'count': {'type': 'integer', 'minimum': 0, 'maximum': 9007199254740991}, 'public_count': {'type': 'integer', 'minimum': 0, 'maximum': 9007199254740991, 'description': 'Number of public Merkle leaves of ALL kinds, sorted first (ED5); must be <= count.'},
   'release_root': R('hex96'), 'manifest_hash': R('hex96'), 'prev_release_root': R('hex96_or_empty'), 'history_hash': R('hex96'), 'changes_hash': R('hex96_or_empty'),
   'key_id': R('hex96'), 'profile': {'enum': ['page-image-book/1', 'text-book/1']}, 'sig_alg': {'const': 'ML-DSA-87'}, 'text_basis': {'enum': ['as-printed', 'corrected']},
   'embeddings_manifest_hash': R('hex96_or_empty'),
   'rights_claim': {'type': 'object', 'additionalProperties': False, 'required': ['claimant', 'basis', 'asserted_at'], 'properties': {'claimant': S, 'basis': S, 'asserted_at': R('iso_time')}}},
 'allOf': [{'if': {'properties': {'release_number': {'const': 1}}, 'required': ['release_number']}, 'then': {'properties': {'prev_release_root': {'const': ''}, 'changes_hash': {'const': ''}}}, 'else': {'properties': {'prev_release_root': {'minLength': 96}, 'changes_hash': {'minLength': 96}}}}]},
 ['collection_id', 'release_tag', 'edition_id', 'hex96', 'hex96_or_empty', 'iso_time'])
schema('ibf-history', 'IBF release history (ibf-history/1; DRAFT v0.3)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'collection', 'entries'],
 'properties': {'format': {'const': 'ibf-history/1'}, 'collection': R('collection_id'),
   'entries': {'type': 'array', 'minItems': 1, 'items': {'type': 'object', 'additionalProperties': False, 'required': ['release_number', 'edition_id', 'release_root'],
      'properties': {'release_number': {'type': 'integer', 'minimum': 1, 'maximum': 9999}, 'edition_id': R('edition_id'), 'release_root': R('hex96'),
                     'release_digest': {'type': 'string', 'pattern': '^[0-9a-f]{96}$', 'description': 'Present in entries 1..N-1, absent in the last entry (circular otherwise, ED7).'}, 'seal_version': {'enum': [1, 2], 'description': 'Seal format of that release (a /1 release appears in a /2 history).'}}}}}},
 ['collection_id', 'edition_id', 'hex96'])
schema('ibf-changes', 'IBF change list between editions (ibf-changes/1; DRAFT v0.3)', {
 'type': 'object', 'additionalProperties': False, 'required': ['format', 'edition_id', 'from_edition_id', 'from_release_root', 'added', 'removed', 'withdrawn', 'changed'],
 'properties': {'format': {'const': 'ibf-changes/1'}, 'edition_id': R('edition_id'), 'from_edition_id': R('edition_id'), 'from_release_root': R('hex96'),
   'added': {'type': 'array', 'items': R('piece_id_v2')}, 'removed': {'type': 'array', 'items': R('piece_id_v2')}, 'withdrawn': {'type': 'array', 'items': R('piece_id_v2')},
   'changed': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['id', 'old_h', 'new_h'], 'properties': {'id': R('piece_id_v2'), 'old_h': R('hex96'), 'new_h': R('hex96')}}}}},
 ['collection_id', 'edition_id', 'piece_id', 'aux_id', 'piece_id_v2', 'hex96'])
schema('provenance', 'IBF provenance record (DRAFT v0.3, section 3)', {
 'type': 'object', 'additionalProperties': False, 'required': ['id', 'anchors', 'source', 'steps', 'changes', 'how_sure', 'visibility', 'status'],
 'properties': {'id': {'type': 'string', 'pattern': '^' + COLL + r'/~prov/[a-z0-9][a-z0-9:._/-]{0,95}$'}, 'anchors': {'type': 'array', 'minItems': 1, 'items': R('anchor_id')},
   'source': {'type': 'object', 'additionalProperties': False, 'required': ['ref'], 'properties': {'ref': S, 'page': S, 'scan_sha256': {'type': 'string', 'pattern': '^([0-9a-f]{64})?$'}}},
   'steps': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['time', 'action', 'actor'],
      'properties': {'time': R('iso_time'), 'action': {'enum': ['scan', 'ocr', 'typed', 'proofread', 'correct', 'translate', 'import', 'check', 'seal']},
        'actor': {'type': 'object', 'additionalProperties': False, 'required': ['kind', 'name'], 'properties': {'kind': {'enum': ['human', 'machine', 'ai']}, 'name': S, 'tool': S, 'tool_version': S}},
        'recipe': S, 'input_hash': R('hex96_or_empty'), 'output_hash': R('hex96_or_empty'), 'note': S}}},
   'changes': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['anchor', 'after_h'], 'properties': {'anchor': R('piece_id_v2'), 'before_h': R('hex96_or_empty'), 'after_h': R('hex96')}}},
   'how_sure': R('how_sure'), 'visibility': R('visibility'), 'status': {'enum': ['live', 'withdrawn']}}},
 ['collection_id', 'anchor_id', 'piece_id', 'aux_id', 'piece_id_v2', 'hex96', 'hex96_or_empty', 'iso_time', 'how_sure', 'visibility'])
schema('range', 'IBF range piece: chapter, section, hymn, plate (DRAFT v0.3, section 5)', {
 'type': 'object', 'additionalProperties': False, 'required': ['id', 'kind', 'label', 'type', 'first', 'last', 'parent'],
 'properties': {'id': {'type': 'string', 'pattern': '^' + COLL + r'/~range/[a-z0-9][a-z0-9:._/-]{0,95}$'}, 'kind': {'const': 'range'}, 'label': {'type': 'string', 'minLength': 1},
   'type': {'enum': ['chapter', 'section', 'hymn', 'plate', 'volume', 'other']}, 'first': R('piece_id'), 'last': R('piece_id'), 'parent': {'type': 'string'}}},
 ['collection_id', 'piece_id'])
schema('attachments', 'IBF attachments index (attachments.json; DRAFT v0.3, section 8)', {
 'type': 'object', 'additionalProperties': False, 'required': ['collection', 'blobs'],
 'properties': {'collection': R('collection_id'), 'blobs': {'type': 'object', 'maxProperties': 5000, 'propertyNames': {'pattern': '^[a-z0-9][a-z0-9:._/-]{0,95}$'},
   'additionalProperties': {'type': 'object', 'additionalProperties': False, 'required': ['file', 'media_type', 'role', 'description', 'licence', 'source', 'visibility'],
     'properties': {'file': R('safe_path'), 'media_type': {'enum': ['audio/flac', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'video/mp4', 'video/webm', 'text/csv', 'text/tab-separated-values', 'application/json', 'model/gltf-binary', 'application/pdf', 'image/webp', 'image/png', 'image/jpeg']},
       'role': {'enum': ['audio', 'video', 'table', 'model', 'document', 'figure', 'data', 'other']}, 'description': {'type': 'string', 'minLength': 1, 'maxLength': 2000},
       'licence': S, 'source': {'type': 'string', 'minLength': 1}, 'visibility': R('visibility'), 'anchors': {'type': 'array', 'items': R('piece_id')}}}}}},
 ['collection_id', 'piece_id', 'safe_path', 'visibility'])
print('schemas written:', sorted(os.listdir(OUT)))
