"""
24_curate_kristalykoponya.py

Hand-curated game data for "Kristálykoponya" (Harcos Képzelet #39, Alex R. Wermin, Cherubion 2001, "A Káosz világa").
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py kristalykoponya transcript.txt --apply
    python pipeline/24_curate_kristalykoponya.py
    python pipeline/16_audit_rules.py
    python pipeline/23_audit_foe_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/generate_section_map.py kristalykoponya

Safe to re-run. rules.json is Megmérgezve's printed rules with this book's prologue: a mace (2-7) instead of the sword
and the notched wand (rovátkolt pálca) that returns the hero to the client.

The book has 300 sections and a riddle chain: the Rémkirály (secs 130 / 206) asks three riddles (Hold -> 72, felhő -> 109,
árnyék -> 147; the answers are cipher sums that land on those sections), each gives a crystal ball, three balls open
sec 20 -> 213. Sec 75 (Shimosusi, 9 letters, +1 = 150) and sec 160 (AARAUNNUARA = 204) are the other two riddles.

Simplifications (also listed in CLAUDE.md / the PR):
 * the crocodile woman's "varázserő 20" is not used (the text says she only bites);
 * the spells that "activate" the gates (secs 7 / 169 / 299) cost the cheapest spell (4 Varázserő) when the hero still has it;
 * sec 11 "ha sikerült idetolnod olyan tárgyat" (benches pushed earlier) and 44 stay open choices;
 * the cursed sword (secs 141 / 160) is an optional pickup that makes the hero drop every other weapon;
 * the Rémkirály (3 life, TK 66, VS 100, immune to everything) is no fight: attacking him leads to the riddles;
 * the invisible wizard fights with spells until his 50 points are gone, then with the staff (3-6);
 * the Elűzetés scroll is used up when read (sec 193).
"""
from curate_lib import Book, foe

b = Book("kristalykoponya")
hp, stat, gain, lose, use, combat = b.hp, b.stat, b.gain, b.lose, b.use, b.combat
VE = "varazserő"


def note(name, text, **extra):
    d = {"name": name, "note": text, "no_auto_equip": True}
    d.update(extra)
    return d


# ── Names ─────────────────────────────────────────────────────────────────────
BALL2, BALL1, BALL3 = "Kristálygömb (2)", "Kristálygömb (1)", "Kristálygömb (3)"
BALLS = [BALL2, BALL1, BALL3]
MET = "Jártál a Rémkirálynál"
CROC = "Deformált kőkoponya"
YAM = "Egyszarvú kőkoponya"
STATUE = "Szarvas koponya szobor"
PARTS = [CROC, YAM, STATUE]
SPEECH = "Beszéd a Holtakkal (varázslat)"
FLOAT = "Lebegés varázsital"
SCROLL = "Elűzetés (tekercs)"
GOLEMS = "Gólemek Könyve"
CURSE = "Rémkirály átka"
BOOK = "Varázskönyv"

# ── Riddles (cipher sums with rules.puzzle_key) ───────────────────────────────
# the Rémkirály's three riddles: one page asks all of them, every answer is its own section
for n in (130, 206):
    s = b.sec(n)
    s.update({"has_puzzle": True, "puzzle_fail_target": 6, "puzzle_answer": ["Hold", "felhő", "árnyék"], "has_combat": False,
              "enemies": [], "is_ending": False})
    s["choices"] = []
b.add_choice(206, "Ha inkább megtámadod a Rémkirályt", 130)
b.riddle(75, "Shimosusi", 299)
b.sec(75)["puzzle_offset"] = 1            # "adj hozzá egyet": nine letters, the sum + 1 is sec 150
b.sec(160)["has_puzzle"] = True           # AARAUNNUARA: the sum is sec 204
b.sec(160)["puzzle_answer"] = "AARAUNNUARA"

for n, ball in ((72, BALL2), (109, BALL1), (147, BALL3)):
    b.events(n, gain(note(ball, "A Rémkirály kristálygömbje: a szám a helyes sorrendet mutatja")))
    b.sec(n)["choices"] = [
        {"text": "Ha ez a harmadik kérdés, amire megadtad a választ", "target": 20, "requires": list(BALLS)},
        {"text": "Ha nem ez az, lapozz vissza oda, ahonnan idejöttél", "target": 130, "go_back": True, "requires_not_all": list(BALLS)},
    ]
b.sec(20)["choices"] = [{"text": "A gömbök sorrendje 2, 1, 3: lapozz a 213-ra", "target": 213}]
b.events(213, lose(*BALLS))
b.events(45, gain(note(MET, "Találkoztál a Rémkirállyal")))
b.requires(8, 48, req=[MET])
b.requires(8, 95, absent=[MET])
for n in (108, 275):
    b.requires(n, 81, absent=[MET])
b.events(79, stat(VE, set_to=0, permanent=True, reason="a Rémkirály kiégette a varázserődet"))
b.events(189, gain(note(CURSE, "Minden szerencsepróbád automatikusan elromlik", luck_fails=True)))
b.sec(189)["has_luck_test"] = False        # the text only explains the curse

# ── Altar of the shrine (sec 21): three missing pieces ───────────────────────
b.events(49, gain(note(CROC, "A krokodilasszony ajándéka: az oltár hiányzó része")))
b.events(69, gain({"name": YAM, "note": "Az oltár hiányzó része. Nehéz: támadóerőd és védettségi szinted 2-vel csökken, amíg nálad van",
                   "stat_bonus": {"tamadasi_kepesseg": -2, "vedettsegi_szint": -2}, "no_auto_equip": True}))
b.events(201, gain({"name": STATUE, "note": "Szarvas szörnykoponyát formáló szobor: nehéz (támadóerő és védettségi szint −3), de a kezdeményezés dobásához +1 jár",
                    "stat_bonus": {"tamadasi_kepesseg": -3, "vedettsegi_szint": -3}, "initiative_bonus": 1, "no_auto_equip": True}))
b.events(43, lose(*PARTS))
b.sec(21)["choices"] = []
b.add_choice(21, "Ha nálad van mindhárom hiányzó rész", 99)
b.choice(21, 99)["requires"] = list(PARTS)
for i, (x, y, z) in enumerate(((CROC, YAM, STATUE), (CROC, STATUE, YAM), (YAM, STATUE, CROC))):
    b.sec(21)["choices"].append({"text": "Ha csupán kettő van nálad", "target": 190, "requires": [x, y], "requires_absent": [z]})
for x, y, z in ((CROC, YAM, STATUE), (YAM, CROC, STATUE), (STATUE, CROC, YAM)):
    b.sec(21)["choices"].append({"text": "Ha csak egy van nálad", "target": 238, "requires": [x], "requires_absent": [y, z]})
b.sec(21)["choices"].append({"text": "Ha nincs nálad egyetlen darab sem", "target": 291, "requires_absent": list(PARTS)})
b.events(99, stat("eletero", formula="1d6+3", permanent=True, reason="az oltár áldása"),
         stat(VE, 6, permanent=True), stat("tamadasi_kepesseg", 3, permanent=True), stat("vedettsegi_szint", 3, permanent=True),
         b.rest_to_base("szerencse"))
b.events(190, stat("eletero", formula="1d6+3", permanent=True, reason="az oltár áldása"), stat(VE, 6, permanent=True))
b.events(238, stat("eletero", formula="1d6+3", permanent=True, reason="az oltár áldása"))
b.events(27, stat(VE, set_to=0, permanent=True, reason="feláldoztad a varázserődet az oltárnak"))
# the dark being behind the door of the gallery (secs 31 / 107 / 236): the statue is the offering
for n in (31, 236):
    b.requires(n, 107, req=[STATUE])
    b.requires(n, 181, absent=[STATUE])
b.events(107, lose(STATUE))

# ── Items ─────────────────────────────────────────────────────────────────────
b.events(226, gain({"name": "Gyógyital (15 ÉP)", "quantity": 2, "note": "15 életerőpontot gyógyít"}))
b.events(234, gain(note(SPEECH, "A Nekromancia könyv egyetlen ép varázslata: megszólaltatja a holtat")))
b.requires(47, 7, req=[SPEECH])
b.requires(47, 173, absent=[SPEECH])
b.events(7, stat(VE, -4, floor=0, reason="Krill pajzsa aktiválja a térkaput"))
b.events(169, stat(VE, -4, floor=0, reason="egy varázslat aktiválja a térkaput"))
b.events(299, stat(VE, -4, floor=0, reason="egy varázslat aktiválja a térkaput"))
b.events(220, gain({"name": FLOAT, "note": "Lebegés varázsital: kiemel a föld alól (a 247. szakaszban használod)"}))
b.events(247, lose(FLOAT))
b.requires(11, 247, req=[FLOAT])
b.requires(11, 155, absent=[FLOAT])
b.choice(11, 44)["keep_open"] = True
b.requires(274, 247, req=[FLOAT])
b.requires(274, 155, absent=[FLOAT])
b.events(145, gain({"name": SCROLL, "note": "Elűzetés: a pokolbéli szörnyeteget elűzi (a 193. szakaszban olvasod fel)"}))
for n in (63, 198):
    b.requires(n, 193, req=[SCROLL])
b.events(193, lose(SCROLL))
b.events(280, use("Fáklya"),
         gain({"name": "Homokszín köpeny", "note": "Védettségi szint +10", "stat_bonus": {"vedettsegi_szint": 10}},
              {"name": "Homlokpánt", "slot": "helmet", "note": "Varázserő +10, amíg viseled", "stat_bonus": {VE: 10}},
              {"name": "Elefántcsont pálca", "quantity": 10, "wand": {"name": "Tűzgolyó", "damage": 15},
               "note": "10 tűzgolyót rejt: egyenként 15 életerőt sebez. Harcban lősz vele; ha elfogy, elporlad"}))
b.events(84, stat("eletero", -6, permanent=True, reason="a kulcs átka"),
         stat("tamadasi_kepesseg", -5, permanent=True), stat("vedettsegi_szint", -4, permanent=True))
b.events(158, gain({"name": "Törpe láncing", "slot": "armor", "note": "Védettségi szint +10, minden téged érő sebzést 2 ponttal csökkent",
                    "stat_bonus": {"vedettsegi_szint": 10}, "damage_reduction": 2, "magic": True}))
b.events(90, gain({"name": "Varázskard", "slot": "weapon", "damage": "5-10", "magic": True, "initiative_wins": True,
                   "note": "Sebzése 5-10, harcban mindig te kezdesz"}))
b.events(50, gain(note(GOLEMS, "Ritka varázslat az aranygólem irányításához")))
b.requires(287, 244, req=[GOLEMS])
b.requires(287, 263, absent=[GOLEMS])
b.events(243, gain({"name": "Rubin hatszög amulett", "optional": True, "no_auto_equip": True, "slot": "amulet",
                    "note": "Hatszög alakú amulett, közepén rubinnal (a könyv nem ír hatást)"}))
b.events(141, gain({"name": "Átkozott kard", "optional": True, "slot": "weapon", "damage": "3-18", "drops_other_weapons": True,
                    "note": "Sebzése 3-18, de nem lehet nálad más fegyver (különben végez veled)"}))
b.events(160, gain({"name": "Átkozott kard", "optional": True, "slot": "weapon", "damage": "3-18", "drops_other_weapons": True,
                    "note": "Sebzése 3-18, de nem lehet nálad más fegyver (különben végez veled)"}))
b.events(191, b.lose(), )
b.sec(191)["events"][0]["all_except"] = [BOOK, {"name": "Fáklya", "quantity": 1}]
b.events(183, gain({"name": "Fáklya", "note": "Vadonatúj fáklya a raktárból"}))

# ── Life, luck and stat changes ───────────────────────────────────────────────
b.events(17, hp(formula="-3d6", reason="a zuhanás"))
b.events(217, hp(formula="-3d6", reason="a zuhanás"))
b.events(210, hp(formula="-2d6+2", reason="a zuhanás"))
b.events(272, hp(formula="-2d6+2", reason="a zuhanás"))
b.events(274, hp(formula="-2d6", reason="a padok összeomlanak"))
b.events(239, hp(formula="-2d6", reason="az ajtó rúnái"))
b.events(33, hp(-2, reason="lehorzsolt oldal"))
b.events(110, hp(-2, reason="lehorzsolt oldal"))
b.events(292, hp(-9, reason="három fémnyíl"))
b.events(273, hp(-20, reason="a drágakő"))
b.events(241, hp(2, reason="pihenés"))
b.events(82, stat("szerencse", -2, permanent=True, reason="Maryk áldozata"))
b.events(286, b.rest_to_base("szerencse"), stat("tamadasi_kepesseg", 5, permanent=True), stat("vedettsegi_szint", 5, permanent=True))
b.events(165, stat(VE, -12, floor=0, reason="Semlegesítés"))
b.events(261, stat(VE, -12, floor=0, reason="Semlegesítés"))
b.events(22, stat(VE, -12, floor=0, reason="Semlegesítés"))
# Semlegesítés branches need the spellbook and 12 Varázserő
for n, t in ((123, 165), (182, 261), (185, 165), (297, 261), (91, 22)):
    c = b.choice(n, t)
    c["requires"] = [BOOK]
    c["requires_mp"] = 12

# ── Luck tests and dice checks ────────────────────────────────────────────────
for n in (44, 71, 82, 118, 137, 156, 171, 193, 202, 284):
    assert b.sec(n)["has_luck_test"], n
b.dice(114, "3d6", threshold=13, desc="Dobj háromszor a kockával: ha az összeg nagyobb, mint 12, lerázod a bénultságot")
for n in (185, 297):
    b.dice(n, "2d6", threshold=0, match=True, cost_each=5, go=0, fail=0,
           desc="Dobj kétszer két kockával: ha az összegek egyeznek, eltaláltad a láthatatlan ellenfelet (minden próba előtt −5 életerő)")

# ── Foes ──────────────────────────────────────────────────────────────────────
for n in (15, 136):
    b.set_enemies(n, foe("Yamahrin", 55, 33, 44, "3-18"))
    b.events(n, combat({"type": "periodic_attack", "target": "Yamahrin", "every": 2, "needs_hit": True, "damage": "2-12", "name": "Szarv"}))
for n in (37, 53):
    b.set_enemies(n, foe("Krokodilasszony", 39, 18, 10, "1-6"))
b.set_enemies(61, foe("Boszorkány", 21, 19, 12, "1-3"))
b.set_enemies(163, foe("Boszorkány", 21, 19, 12, "1-3"))
for n in (61, 163):
    b.events(n, combat({"type": "enemy_magic", "mp": 40, "target": "Boszorkány"}))
b.events(163, combat({"type": "player_pre_damage", "amount": -6, "reason": "a banya csapása"},
                     {"type": "player_combat_penalty", "halve": ["vedettsegi_szint"], "reason": "a banya varázslata felezi a védettségedet"}))
for n in (132, 165, 261):
    b.set_enemies(n, foe("Varázsló", 25, 22, 19, "3-6"))
    b.events(n, combat({"type": "enemy_magic", "mp": 50, "target": "Varázsló"}))
b.set_enemies(157, foe("A szentély őre", 29, 22, 11, "3-3"))
b.set_enemies(192, foe("Behemót", 80, 22, 3, "10-10"))
b.set_enemies(209, foe("Szörnylovas", 33, 33, 15, "6-11"))
b.set_enemies(225, foe("Iszaplakó", 28, 16, 20, "1-6"))
b.events(225, combat({"type": "spell_immunity", "except": [], "target": "Iszaplakó"}))
b.set_enemies(268, foe("Első nomád", 22, 13, 20, "1-6"), foe("Második nomád", 21, 14, 21, "2-7"))
b.set_enemies(273, *[foe(f"Csontváz {i}.", 15, 18, 20, "1-6") for i in range(1, 7)])
b.set_enemies(289, foe("Nomád harcos", 21, 14, 21, "2-7"))

# ── Defeat routes ─────────────────────────────────────────────────────────────
LOSE = {15: 4, 136: 4, 37: 254, 53: 228, 61: 52, 163: 103, 132: 218, 165: 126, 261: 187, 157: 233, 192: 230,
        209: 281, 225: 248, 268: 28, 273: 227, 289: 100}
for n, t in LOSE.items():
    b.choice(n, t)["defeat"] = True

# ── Endings and start ─────────────────────────────────────────────────────────
for n, s in b.S.items():
    if not s["choices"] and not s.get("has_puzzle") and not s.get("is_ending"):
        raise SystemExit(f"sec {n} has no way on and is not an ending")
b.sec(300)["is_ending"] = True
b.save()
