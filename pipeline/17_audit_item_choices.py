"""Item-check audit for every book (Dec 2026).

The printed books branch on what the player carries ("Ha van nálad egy kulcs, lapozz a 69-re! / Ha nincs,
lapozz a 191-re!"). Both choices used to be offered whatever the player owned. This script makes the
branches exclusive, with generic data fields (no book names in the engine):

  requires          the choice is locked (and hidden when a paired itemless choice exists) until the player owns it
  requires_any      like requires, but one of the listed items is enough
  requires_absent   the itemless choice: hidden while the player owns any listed item ({item, qty}: owns at least qty)
  requires_mp       choice needs this much Varázserő, requires_mp_lack: itemless twin, shown only below it

1. Pairing (automatic): a choice such as "Ha nincs," / "Ha egyik sincs nálad," / "Ha nem tudsz," next to a choice
   that has `requires` gets `requires_absent` = the items of its siblings. Already set values are kept.
2. Explicit table (below): choices that had no `requires` at all.
3. Missing items: where the book hands out an item but the data never gave it to the player.

Idempotent. Run it after the curation scripts 10-16 (they rebuild the books):
    python pipeline/17_audit_item_choices.py [--report]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'books'

# "Ha nincs," "Ha már nincs," "Ha egyik sincs nálad," "Ha nincs nálad," "Ha nem tudsz," ...
ITEMLESS = re.compile(r'^\s*Ha\s+(már\s+)?(egyik\s+sincs|nincs(en)?(?!\s+meg\s+mind)|nem\s+tudsz)\b', re.I)

# book -> [(section, target of the choice, field, value)]
EXPLICIT = {
    'magusok-tornya': [(292, 176, 'requires', ['Karpánt'])],
    'megmergezve': [(201, 161, 'requires', ['Varangyember (fogoly)'])],
    'a-halalontuli-kiraly': [(s, t, 'requires', ['Fekete üvegcse'])
                              for s, t in ((181, 137), (191, 137), (265, 137), (207, 235))],
    'viharuzok': [
        (43, 101, 'requires_any', ['Vaskulcs', 'Aranykulcs']),          # "another key": the bone key is too small
        (202, 9, 'requires_any', ['Csontkulcs', 'Aranykulcs']),         # the iron key just failed
        (111, 40, 'requires_any', ['Csontkulcs', 'Vaskulcs', 'Aranykulcs']),
        (237, 96, 'requires_any', ['Csontkulcs', 'Vaskulcs', 'Aranykulcs']),
    ],
    'a-demon-szeme': [(184, 171, 'requires_mp', 15), (251, 79, 'requires_mp', 15)],  # Semlegesítés costs 15
}
# itemless twins that need an explicit field (no "requires" sibling to copy from)
EXPLICIT_TWIN = {
    'viharuzok': [(43, 20, ['Vaskulcs', 'Aranykulcs']), (202, 74, ['Csontkulcs', 'Aranykulcs'])],
    'a-halalontuli-kiraly': [(s, t, ['Fekete üvegcse']) for s, t in ((181, 211), (191, 211), (265, 211), (207, 273))],
    'megmergezve': [(201, 66, ['Varangyember (fogoly)'])],
    'magusok-tornya': [(292, 248, ['Karpánt'])],
}
MP_TWIN = {'a-demon-szeme': [(184, 260, 15), (251, 173, 15)]}
# items the book hands out that the data never gave: (book, section, item)
MISSING_ITEMS = {
    'a-halalontuli-kiraly': [(251, {'name': 'Fekete üvegcse', 'note': 'A halál kapujához kell'}),
                             (293, {'name': 'Fekete üvegcse', 'note': 'A halál kapujához kell'})],
}


def names(req):
    return [r if isinstance(r, str) else r['item'] for r in req]


def run(book, report):
    path = ROOT / book / 'sections.json'
    d = json.loads(path.read_text(encoding='utf-8'))
    secs = d['sections']
    by_id = {int(k): v for k, v in secs.items()} if isinstance(secs, dict) else {s['id']: s for s in secs}
    log = []

    def choice(sid, target):
        return next(c for c in by_id[sid]['choices'] if c['target'] == target)

    for sid, target, field, value in EXPLICIT.get(book, []):
        c = choice(sid, target)
        if c.get(field) != value:
            c[field] = value
            log.append(f'{book} {sid}->{target}: {field}={value}')
    for sid, target, absent in EXPLICIT_TWIN.get(book, []):
        c = choice(sid, target)
        if c.get('requires_absent') != absent:
            c['requires_absent'] = absent
            log.append(f'{book} {sid}->{target}: requires_absent={absent}')
    for sid, target, mp in MP_TWIN.get(book, []):
        c = choice(sid, target)
        if c.get('requires_mp_lack') != mp:
            c['requires_mp_lack'] = mp
            log.append(f'{book} {sid}->{target}: requires_mp_lack={mp}')
    for sid, item in MISSING_ITEMS.get(book, []):
        ev = by_id[sid].setdefault('events', [])
        if not any(e.get('kind') == 'ITEM_GAIN' and any(i.get('name') == item['name'] for i in e.get('items', [])) for e in ev):
            ev.append({'kind': 'ITEM_GAIN', 'timing': 'on_enter', 'items': [dict(item)]})
            log.append(f'{book} {sid}: ITEM_GAIN {item["name"]}')

    # automatic pairing of "Ha nincs" with the item choices next to it
    for sid, s in by_id.items():
        ch = s['choices']
        have = [c for c in ch if c.get('requires') or c.get('requires_any')]
        if not have:
            continue
        for c in ch:
            if c in have or c.get('requires_absent') or c.get('requires_not_all') or c.get('requires_unequipped') or c.get('keep_open') or not ITEMLESS.match(c.get('text') or ''):
                continue
            absent = []
            for h in have:
                for r in (h.get('requires') or []) + (h.get('requires_any') or []):
                    if r not in absent:
                        absent.append(r)
            if absent:
                c['requires_absent'] = absent
                log.append(f'{book} {sid}->{c["target"]}: requires_absent={names(absent)}')

    if log and not report:
        path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')
    return log


def main():
    report = '--report' in sys.argv
    total = 0
    for p in sorted(ROOT.glob('*/sections.json')):
        log = run(p.parent.name, report)
        total += len(log)
        for line in log:
            print(line)
    print(f'{total} change(s)' + (' (report only, nothing written)' if report else ''))


if __name__ == '__main__':
    main()
