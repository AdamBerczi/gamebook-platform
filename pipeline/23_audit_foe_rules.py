"""Foe rules that were only printed in the section text, now simulated by the engine (Dec 22 2026 audit).

Run after the curation scripts and 16_audit_rules.py (all are idempotent). Rules live in the section's COMBAT
event; enemies are matched by `target` (= enemy name), a rule without target applies to every foe of the fight.
New generic engine rules used here: ally_damage, attacks_you_on, enemy_first_attack, charged_attack, luck_on_hit,
attacks_last, enemy_regenerate {per_round}, enemy_magic {also_weapon}; enemy field `note` (text for the combat window).
Run:  python pipeline/23_audit_foe_rules.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'books'


def load(book):
    path = ROOT / book / 'sections.json'
    return path, json.loads(path.read_text(encoding='utf-8'))


def section(data, sid):
    secs = data['sections']
    return secs[str(sid)] if isinstance(secs, dict) else next(s for s in secs if s['id'] == sid)


def add_rule(sec, rule, replace_types=()):
    ev = next((e for e in sec.setdefault('events', []) if e.get('kind') == 'COMBAT'), None)
    if ev is None:
        ev = {'kind': 'COMBAT', 'special_rules': []}
        sec['events'].append(ev)
    rules = ev.setdefault('special_rules', [])
    rules[:] = [r for r in rules if not (r.get('type') in replace_types and r.get('target') == rule.get('target'))]
    rules[:] = [r for r in rules if r != rule]
    rules.append(rule)


def enemy(sec, name):
    return next(e for e in sec['enemies'] if e['name'] == name)


def save(path, d):
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')


def per_round_regen():
    """Printed 'minden körben regenerálódik' (every round) instead of the per-hit default of the engine."""
    for book, sid in (('a-jegmezo-harcosa', 96), ('a-magus-kuldetese', 166), ('a-magus-kuldetese', 230), ('remkiraly', 236)):
        path, d = load(book)
        for r in next(e for e in section(d, sid)['events'] if e.get('kind') == 'COMBAT')['special_rules']:
            if r['type'] == 'enemy_regenerate':
                r['per_round'] = True
        save(path, d)


def main():
    per_round_regen()
    printed_rules_round_two()
    # Mágusok Tornya 179: the companions wound the demon (2d6 every round); it attacks you only on a 5 or 6
    path, d = load('magusok-tornya')
    sec = section(d, 179)
    add_rule(sec, {'type': 'ally_damage', 'target': 'Démon', 'every': 1, 'roll': '2d6', 'name': 'A társaid'}, replace_types=('ally_damage',))
    add_rule(sec, {'type': 'attacks_you_on', 'target': 'Démon', 'die': 6, 'min': 5}, replace_types=('attacks_you_on',))
    save(path, d)

    # Viharűzők 65: the dragon takes 4 life points off the lion every second round; 93: the spider web
    path, d = load('viharuzok')
    add_rule(section(d, 65), {'type': 'ally_damage', 'target': 'Oroszlán', 'every': 2, 'amount': 4, 'name': 'A sárkány'}, replace_types=('ally_damage',))
    add_rule(section(d, 93), {'type': 'player_combat_penalty', 'stats': {'vedettsegi_szint': 3, 'tamadasi_kepesseg': 5}, 'reason': 'a pókháló akadályoz'})
    save(path, d)

    # A mágus küldetése
    path, d = load('a-magus-kuldetese')
    add_rule(section(d, 25), {'type': 'enemy_first_attack', 'target': 'Rejtőzködő alak', 'tk': 12, 'damage_mult': 2}, replace_types=('enemy_first_attack',))
    sec = section(d, 158)
    for i in range(1, 5):
        name = f'Pap {i}'
        enemy(sec, name)['damage'] = '1-3'   # the dagger; the two Ártó kéz spells (2-7) come first
        add_rule(sec, {'type': 'charged_attack', 'target': name, 'name': 'Ártó kéz', 'damage': '2-7', 'charges': 2}, replace_types=('charged_attack',))
    add_rule(section(d, 284), {'type': 'enemy_magic', 'target': 'Halállovag', 'mp': 30, 'also_weapon': True}, replace_types=('enemy_magic',))
    enemy(section(d, 48), 'Útonálló (hátulról)')['note'] = 'hátulról támad: +2 Tám, +4 sebzés'
    enemy(section(d, 288), 'Útonálló (hátulról)')['note'] = 'hátulról támad: +2 Tám, +2 sebzés'
    save(path, d)

    # A Sárkány vére 207: the woman's magic takes 3 points off every wound you deal (237 already has the rule)
    path, d = load('a-sarkany-vere')
    add_rule(section(d, 207), {'type': 'player_damage_penalty', 'amount': 3})
    save(path, d)

    # A Halálontúli Király 136: the skulls always strike at the end of the round
    path, d = load('a-halalontuli-kiraly')
    add_rule(section(d, 136), {'type': 'attacks_last'})
    save(path, d)

    # Sólyomlovag: the ape man heals every round (not per hit) and its bite forces a luck test; the axeman strikes last
    path, d = load('solyomlovag')
    sec = section(d, 245)
    add_rule(sec, {'type': 'enemy_regenerate', 'target': 'Majomember', 'amount': 1, 'per_round': True}, replace_types=('enemy_regenerate',))
    add_rule(sec, {'type': 'luck_on_hit', 'target': 'Majomember', 'stat': 'tamadasi_kepesseg', 'amount': 1}, replace_types=('luck_on_hit',))
    add_rule(section(d, 197), {'type': 'attacks_last', 'target': 'A csatabárdos'}, replace_types=('attacks_last',))
    save(path, d)


def printed_rules_round_two():
    """More exact printed rules: every-second-round attackers, potion at half life, magic-item destroyer, venom roll,
    the Emlékfaló luck test, rear attacks, one attacker per round, the boss's round-2 spell."""
    path, d = load('a-magus-kuldetese')
    add_rule(section(d, 157), {'type': 'attacks_every', 'target': 'Lovag', 'every': 2}, replace_types=('attacks_every',))
    add_rule(section(d, 155), {'type': 'rear_attack', 'tk': 2}, replace_types=('rear_attack',))
    add_rule(section(d, 211), {'type': 'enemy_first_attack', 'target': 'Fekete köpenyes alak', 'damage_mult': 2}, replace_types=('enemy_first_attack',))
    for sid in (82, 286):
        add_rule(section(d, sid), {'type': 'destroys_magic_item', 'target': 'Légy'}, replace_types=('destroys_magic_item',))
    save(path, d)

    path, d = load('solyomlovag')
    add_rule(section(d, 197), {'type': 'attacks_every', 'target': 'A törött orrú', 'every': 2, 'tk_bonus': 3, 'only_with_allies': True}, replace_types=('attacks_every',))
    for sid in (97, 287):
        sec = section(d, sid)
        enemy(sec, 'Emlékfaló')['vedettsegi_szint'] = 15
        add_rule(sec, {'type': 'vs_after_hit', 'target': 'Emlékfaló', 'vs': 6}, replace_types=('vs_after_hit',))
        add_rule(sec, {'type': 'luck_gauntlet', 'fail_goto': 43}, replace_types=('luck_gauntlet',))
        for c in sec['choices']:
            if c['target'] == 43:
                c['combat_fail_only'] = True
    save(path, d)

    path, d = load('a-jegmezo-harcosa')
    add_rule(section(d, 58), {'type': 'max_attackers', 'count': 1, 'rotate': True}, replace_types=('max_attackers',))
    add_rule(section(d, 163), {'type': 'heal_at_half', 'target': 'Kargor Del Monr'}, replace_types=('heal_at_half',))
    for sid, name in ((70, 'Smaragd piton'), (279, None)):
        sec = section(d, sid)
        nm = name or sec['enemies'][0]['name']
        enemy(sec, nm)['damage'] = '1-2'   # the bite; the venom (2-7 on an odd d6) is the bonus_damage_on_hit rule
        add_rule(sec, {'type': 'bonus_damage_on_hit', 'target': nm, 'parity': 'odd', 'damage': '2-7', 'name': 'Méreg'}, replace_types=('bonus_damage_on_hit',))
    add_rule(section(d, 140), {'type': 'scripted_spell', 'round': 2, 'mp': 10, 'caster': 'A főnök'}, replace_types=('scripted_spell',))
    sec = section(d, 150)
    add_rule(sec, {'type': 'multi_attack', 'target': 'Madárember', 'count': 2}, replace_types=('multi_attack',))
    add_rule(sec, {'type': 'enemy_magic', 'target': 'Madárember', 'mp': 23, 'rounds': 'even'}, replace_types=('enemy_magic',))
    save(path, d)


if __name__ == '__main__':
    main()
