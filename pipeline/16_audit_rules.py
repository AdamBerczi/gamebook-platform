"""Applies the monster rules and item effects found missing by the items-and-monsters audit (Dec 2026).

Idempotent: every rule is stored once per section, items are patched by name.
Run:  python pipeline/16_audit_rules.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'books'


def load(book):
    path = ROOT / book / 'sections.json'
    return path, json.loads(path.read_text(encoding='utf-8'))


def section(data, sid):
    secs = data['sections']
    if isinstance(secs, dict):
        return secs[str(sid)]
    return next(s for s in secs if s['id'] == sid)


def add_rule(sec, rule, replace_types=()):
    """Append a special rule to the section's COMBAT event (created if missing)."""
    ev = next((e for e in sec.setdefault('events', []) if e.get('kind') == 'COMBAT'), None)
    if ev is None:
        ev = {'kind': 'COMBAT', 'special_rules': []}
        sec['events'].append(ev)
    rules = ev.setdefault('special_rules', [])
    rules[:] = [r for r in rules if not (r.get('type') in replace_types and r.get('target') == rule.get('target'))]
    rules[:] = [r for r in rules if r != rule]
    rules.append(rule)


def patch_item(sec, name, **fields):
    """Set fields on every item called `name` in the section (events, gives_items, shop)."""
    hit = False
    pools = []
    for ev in sec.get('events', []) or []:
        pools += ev.get('items', []) or []
    pools += sec.get('gives_items', []) or []
    pools += (sec.get('shop') or {}).get('items', []) or []
    for it in pools:
        if isinstance(it, dict) and (it.get('name') or it.get('item')) == name:
            it.update(fields)
            hit = True
    assert hit, f'item {name!r} not found in section {sec["id"]}'


def main():
    # ── Mágusok Tornya ───────────────────────────────────────────────────────
    path, d = load('magusok-tornya')
    add_rule(section(d, 32), {'type': 'periodic_attack', 'target': 'Kordangyík', 'every': 2, 'damage': 4,
                              'stats': {'tamadasi_kepesseg': 2}, 'name': 'Kordangyík tüskéje'})
    sec = section(d, 143)
    sec['enemies'][0]['damage'] = '6-6'
    add_rule(sec, {'type': 'auto_hit', 'target': 'Öreg varázsló', 'amount': 6})
    section(d, 173)['enemies'][0]['damage'] = '4-4'
    for sid in (152, 268):
        add_rule(section(d, sid), {'type': 'consecutive_hits_to_lose', 'target': 'Tarajos aggeron', 'count': 3})
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── Viharűzők ────────────────────────────────────────────────────────────
    path, d = load('viharuzok')
    for sid in (54, 242):
        add_rule(section(d, sid), {'type': 'enemy_magic', 'target': 'Idegen harcos', 'mp': 18, 'rounds': 'even'})
    for sid in (208, 250):
        add_rule(section(d, sid), {'type': 'enemy_magic', 'target': 'Maszkos férfi', 'mp': 22})
    for sid in (70, 251):
        add_rule(section(d, sid), {'type': 'death_roll', 'target': 'Csuklyás kígyó', 'total': 2})
    for sid in (93, 228):
        add_rule(section(d, sid), {'type': 'max_hit_drain', 'target': 'Óriáspók', 'stat': 'tamadasi_kepesseg', 'amount': 1})
    for sid in (120, 247):
        add_rule(section(d, sid), {'type': 'player_combat_penalty', 'stats': {'tamadasi_kepesseg': 5, 'vedettsegi_szint': 5},
                                   'reason': 'vízben harcolsz'})
        add_rule(section(d, sid), {'type': 'player_damage_penalty', 'amount': 2})
    patch_item(section(d, 112), 'Bőrszíj öv', damage_bonus=2)
    patch_item(section(d, 241), 'Átkozott karpánt', damage_bonus=-2)
    patch_item(section(d, 275), 'Fegyverkenőcs', damage_bonus=1)
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── A Démon Szeme ────────────────────────────────────────────────────────
    path, d = load('a-demon-szeme')
    for ev in section(d, 101).get("events", []):
        if ev.get("kind") == "ITEM_GAIN":
            for i in ev.get("items", []):
                if i.get("name") == "Arany maszk": i["use_section"] = 151
    evs = section(d, 151).setdefault("events", [])
    if not any(e.get("kind") == "ITEM_LOSE" and "Arany maszk" in e.get("items", []) for e in evs):
        evs.append({"kind": "ITEM_LOSE", "timing": "on_enter", "items": ["Arany maszk"]})
    for sid in (12, 86, 209, 257, 272):
        add_rule(section(d, sid), {'type': 'enemy_magic', 'target': 'Élőhalott öregember', 'mp': 30})
    add_rule(section(d, 125), {'type': 'enemy_magic', 'target': 'Halálhozó', 'mp': 20})
    for sid in (264, 285):
        add_rule(section(d, sid), {'type': 'first_after_hit', 'target': 'Óriáspók'})
    add_rule(section(d, 259), {'type': 'player_first_round'})
    patch_item(section(d, 242), 'Lovag pallosa', hit_drain_enemy_tk=1)
    patch_item(section(d, 62), 'Ékköves homlokpánt', spell_halve=True)
    patch_item(section(d, 268), 'Fekete ékköves nyaklánc', spell_negate_once=True)
    patch_item(section(d, 26), 'Vérégetés (varázslat)', action='bloodburn')
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── A Fekete Lovag ───────────────────────────────────────────────────────
    path, d = load('a-fekete-lovag')
    for sid in (2, 25, 52, 111):
        add_rule(section(d, sid), {'type': 'enemy_magic', 'target': 'Kétfejű ogár (második)', 'mp': 25})
    for sid in (165, 198):
        add_rule(section(d, sid), {'type': 'player_first_round'})
    add_rule(section(d, 195), {'type': 'attack_damages', 'target': 'Gadlicon', 'list': ['1-6', '1-6', '2-12']})
    add_rule(section(d, 15), {'type': 'extra_attack_on_max', 'target': 'Zybal-bogár'})
    add_rule(section(d, 75), {'type': 'periodic_attack', 'target': 'Rondellan', 'every': 2, 'needs_hit': True,
                              'stats': {'tamadasi_kepesseg': 2, 'vedettsegi_szint': 2}, 'name': 'Skorpiófarok'},
             replace_types=('stat_drain',))
    patch_item(section(d, 106), 'Fegyverolaj', damage_bonus=2)
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── Megmérgezve ──────────────────────────────────────────────────────────
    path, d = load('megmergezve')
    add_rule(section(d, 200), {'type': 'skip_first_round', 'target': 'Koldus'})
    add_rule(section(d, 200), {'type': 'first_round_bonus', 'target': 'Koldus', 'roll': 10, 'damage_mult': 2})
    add_rule(section(d, 30), {'type': 'player_first_round'})
    add_rule(section(d, 218), {'type': 'player_stunned', 'rounds': 'd6', 'vs_penalty': 5, 'reason': 'a deszkák alatt szabadulsz'})
    for sid in (141, 252):
        patch_item(section(d, sid), 'Tőr', slot='weapon')
    patch_item(section(d, 260), 'Oltalmazó gyűrű (nem viseled)', slot='ring', no_auto_equip=True,
               stat_bonus={'vedettsegi_szint': 6}, note='+6 védettségi szint, ha felhúzod')
    patch_item(section(d, 100), 'Oltalmazó gyűrű', slot='ring')
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── Halálvadász ──────────────────────────────────────────────────────────
    path, d = load('halalvadasz')
    for sid in (118, 121, 187, 200, 236):
        add_rule(section(d, sid), {'type': 'reflect_spells', 'target': 'Borostyángyík'})
    patch_item(section(d, 223), 'Gyíkember tőre', slot='weapon')
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── Rémkirály ────────────────────────────────────────────────────────────
    path, d = load('remkiraly')
    add_rule(section(d, 15), {'type': 'enemy_magic', 'target': 'Lícs', 'mp': 30, 'rounds': 'even'}, replace_types=('enemy_magic',))
    add_rule(section(d, 23), {'type': 'poison_on_hit', 'target': 'Óriáspók', 'id': 'pok-meregt', 'amount': 5,
                              'message': 'Mérgező harapás: minden új bekezdésnél −5 ÉL, amíg nem találsz ellenmérget'})
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')

    # ── A Halálontúli Király ─────────────────────────────────────────────────
    path, d = load('a-halalontuli-kiraly')
    add_rule(section(d, 261), {'type': 'enemy_first_round'})
    add_rule(section(d, 32), {'type': 'permanent_part', 'amount': 2})
    add_rule(section(d, 135), {'type': 'enemy_magic', 'target': 'Szarvas-oroszlán', 'mp': 40, 'rounds': 'odd'}, replace_types=('enemy_magic',))
    add_rule(section(d, 195), {'type': 'enemy_magic', 'target': 'Sybrath démon', 'mp': 33, 'rounds': 'odd'}, replace_types=('enemy_magic',))
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
