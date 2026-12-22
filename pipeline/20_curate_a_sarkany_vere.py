"""
20_curate_a_sarkany_vere.py

Hand-curated game data for "A Sárkány vére" (Harcos Képzelet #53, Garry Hamilton, Cherubion 2005).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py a-sarkany-vere transcript.txt --apply
    python pipeline/20_curate_a_sarkany_vere.py
    python pipeline/16_audit_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/generate_section_map.py a-sarkany-vere

Safe to re-run. The book has 302 sections (301 / 302 are printed patch sections), the game starts at section 24
(`rules.start_section`) and ends at section 157 (`rules.final_section`).

Simplifications (also listed in the PR / CLAUDE.md):
 * the book has no spell system and prints no starting weapon: the hero carries a plain sword (1-6);
 * the winged amulet's three returns to the painting room and the wizard's medallion are not counted;
 * the Csodasajt, the healing potions of secs 226 / 275 and the Harcos nő's potion work as notes / the
   general Gyógyító ital rules, not as their own actions;
 * sec 104's flask check (−6 life without a flask) and sec 241's three luck tests are text only;
 * sec 106's "if you lack one of the three keys" branch stays visible next to the key branch;
 * secs 87 / 276 offer the "three different keys" branch (sec 47, a death) whenever the three real keys are carried;
 * the Kapuőrző Démon / Alvilág őre (secs 63 / 149) fights end after three rounds survived;
 * sec 8's rukh claws, sec 15's gold key and sec 199's black key are plain items.
"""
from curate_lib import Book, foe

b = Book("a-sarkany-vere")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Item names ───────────────────────────────────────────────────────────────
FEATHER = "Griff tolla"
FLASK = "Gránátalma-nagyságú kulacs"
OINT = "Piros kenőcs"
MEDAL = "Ember-farkas medál"
CLOVER = "Lóhere kitűző"
CARPET = "Fehér takaró"
FALCON = "Sólyommá változtató ital"
CLAWS = "Rukhmadár karmai"
CHEESE = "Csodasajt"
DRING = "Gyémántgyűrű"
K_ICE, K_SAND, K_SILVER = "Jégkulcs", "Homokkőkulcs", "Ezüstkulcs"
POTIONS = ["Gyógyital", "Gyógyital (teljes)"]
POTION_MAX = {"item": "Gyógyital (teljes)", "note": "Életerődet a maximális értékre állítja vissza"}

# ── Loss of life outside combat (the engine kills the hero when it reaches 0) ─
for n, amt, why in [(6, 15, "zuhanás"), (9, 2, "nyílvessző"), (41, 8, "villám"), (62, 8, "villám"),
                    (73, 4, "zöld villám"), (82, 6, "sérülés"), (94, 10, "zuhanás"), (148, 6, "küzdelem"),
                    (180, 5, "sérülés"), (184, 10, "sebek"), (187, 3, "földet érés"), (189, 8, "villám"),
                    (220, 8, "villám"), (243, 15, "zuhanás"), (249, 8, "csapás"), (251, 8, "villám"),
                    (263, 4, "esés")]:
    b.events(n, hp(-amt, reason=why))
b.events(83, hp(-2, reason="az ajtó szikrái"))

# ── Healing, rest ────────────────────────────────────────────────────────────
for n in (40, 258):
    b.events(n, hp(10, reason="a nő üvegcséje"),
             gain({"item": "Védelem gyűrűje", "note": "A harcokban minden találatnál 3 ponttal kevesebb sebet kapsz",
                   "slot": "ring", "damage_reduction": 3}),
             gain({"item": "Harcos nő kardja", "slot": "weapon", "damage": "3-8", "note": "A harcos nő fegyvere: 3–8 ÉP sebzés."}))
b.events(135, b.rest_to_base("eletero", "szerencse"), gain({"item": CHEESE, "quantity": 2,
         "note": "Az életerődet és a szerencséd az eredeti értékre állítja vissza (2 alkalom)"}))
b.events(194, b.rest_to_base("eletero", "szerencse"))
b.events(292, gain({"item": CHEESE, "quantity": 2, "note": "Az életerődet és a szerencséd az eredeti értékre állítja vissza (2 alkalom)"}))
b.events(300, gain({"item": CHEESE, "quantity": 2, "note": "Az életerődet és a szerencséd az eredeti értékre állítja vissza (2 alkalom)"}))
b.events(226, gain({**POTION_MAX, "quantity": 3}), gain({"item": FALCON, "note": "Rövid időre sólyommá változtat"}))

# ── Keys, items ──────────────────────────────────────────────────────────────
KEYDESC = "Három, különböző anyagból lévő kulcs egyike"
b.events(10, gain({"item": K_ICE, "note": KEYDESC + " (a kristálygömbben rejtőzött)"}))
for n in (170, 196):
    b.events(n, b.gold(30), gain({"item": K_SILVER, "note": KEYDESC}, {"item": DRING, "note": "A törpe gyémántgyűrűje: üveget és kristályt is elvág"}))
b.events(172, gain({"item": K_SAND, "note": KEYDESC}))
b.events(15, gain({"item": "Arany kulcs (zöld kővel)", "note": "Különös arany kulcs, zöld kővel díszítve"},
                  {"item": MEDAL, "note": "Félig ember-, félig farkasfejet formáló medál"}))
b.events(199, gain({"item": "Fekete kő kulcs", "note": "Fényes, fekete kőből faragott kulcs"}))
b.events(8, gain({"item": CLAWS, "note": "A rukh fióka csillogó karmai"}))
b.events(30, gain({"item": FEATHER, "note": "Ha leesed, a griff segítségedre siet"}))
b.events(58, gain({"item": OINT, "note": "Fél percre akkora erőt ad, hogy egy háznyi sziklát elmozdíts"}))
b.events(166, gain({"item": FLASK, "note": "Soha nem fogy ki belőle a víz"},
                   {"item": CARPET, "note": "Piros rombusz van a közepén; oda repít, ahová akarod"}))
b.events(275, gain({"item": CLOVER, "note": "Lóhere formájú kitűző"}))
for n in (171, 198, 297):
    b.events(n, lose(FEATHER))
b.events(22, lose(FALCON))
b.events(63, lose(FALCON))
b.events(114, lose(FLASK))
b.events(153, lose(CLOVER))
b.events(81, lose(MEDAL))
b.events(256, lose(CLAWS))
b.events(228, lose(CARPET))
b.events(10, b.flag("gomb_megvan"))

# ── "Ha van nálad …" branches (requires + the itemless twin as requires_absent) ─
for n, hit, miss in [(4, 261, 193), (52, 261, 193), (155, 261, 193), (183, 261, 193), (280, 261, 193), (77, 201, 224)]:
    b.requires(n, hit, req=[FLASK])
    b.requires(n, miss, absent=[FLASK])
b.requires(176, 114, req=[FLASK])
b.requires(176, 153, req=[CLOVER]); b.requires(176, 81, req=[MEDAL])
b.choice(203, 176)["requires_any"] = [CLOVER, MEDAL, FLASK]
b.requires(50, 33, req=[OINT]); b.requires(50, 190, absent=[OINT])
for n, t in [(8, 171), (23, 171), (104, 171), (230, 297), (233, 198), (234, 297), (247, 198), (268, 198)]:
    b.requires(n, t, req=[FEATHER])
for n, t in [(23, 104), (104, 55), (233, 44), (234, 105), (247, 65), (268, 44)]:
    b.choice(n, t).pop("requires_absent", None); b.choice(n, t)["keep_open"] = True
b.requires(65, 22, req=[FALCON]); b.requires(65, 253, absent=[FALCON])
b.requires(105, 63, req=[FALCON]); b.choice(105, 149).pop("requires_absent", None); b.choice(105, 149)["keep_open"] = True
for n, t in [(107, 53), (124, 53), (138, 256), (162, 256)]:
    b.requires(n, t, req=[CLAWS])
b.requires(39, 223, req=[MEDAL]); b.requires(39, 185, absent=[MEDAL])
b.requires(72, 281, req=[MEDAL]); b.requires(72, 137, absent=[MEDAL])
b.requires(248, 191, req=[MEDAL]); b.requires(248, 283, absent=[MEDAL])
b.requires(114, 153, req=[CLOVER])
b.requires(114, 81, req=[MEDAL])
b.requires(114, 296, absent=[CLOVER, MEDAL])
b.requires(22, 131, req=[CARPET]); b.requires(22, 97, absent=[CARPET])
b.requires(44, 35, req=[CARPET]); b.requires(44, 247, absent=[CARPET])
b.requires(165, 67, req=[CARPET]); b.requires(165, 86, absent=[CARPET])
b.requires(215, 245, req=["Sebesült sólyom"]); b.requires(215, 52, absent=["Sebesült sólyom"])
for n, t, alt in [(28, 141, 79), (258, 289, 43)]:
    b.choice(n, t)["requires_any"] = POTIONS
    b.choice(n, t)["consume_any"] = POTIONS
    b.choice(n, alt).pop("requires_absent", None); b.choice(n, alt)["keep_open"] = True
b.choice(176, 296).pop("requires_absent", None); b.choice(176, 296)["keep_open"] = True
b.events(28, gain({"item": "Sebesült sólyom", "note": "Sebesült sólyom, a vénember fia"}))
b.events(258, gain({"item": "Sebesült sólyom", "note": "Sebesült sólyom, a vénember fia"}))
for n in (43, 79, 160, 245, 289, 203):
    b.events(n, lose("Sebesült sólyom"))
b.requires(270, 239, req=[DRING])
# the three keys: the door of sec 106 and the "three different keys" death of secs 87 / 276
b.requires(106, 270, req=[K_ICE, K_SAND, K_SILVER])
c = b.choice(106, 206); c.pop("requires_absent", None); c["requires_not_all"] = [K_ICE, K_SAND, K_SILVER]; c["keep_open"] = True
for n in (87, 276):
    b.requires(n, 47, req=[K_ICE, K_SAND, K_SILVER])

# ── Riddle: the witch's name has this many letters (times five) ──────────────
s21 = b.sec(21)
s21.update({"has_puzzle": True, "puzzle_fail_target": 259, "puzzle_answer": "kilenc",
            "puzzle_unit_value": 1, "puzzle_multiplier": 5, "choices": []})

# ── Luck tests are the parsed ones; sec 241's three tests stay text only ─────

# ── Foes ─────────────────────────────────────────────────────────────────────
FOES = {
    7: foe("Kőszobor", 30, 8, 13, "2-12"), 197: foe("Kőszobor", 30, 8, 13, "2-12"),
    14: foe("Farkasember", 25, 14, 10, "4-9"),
    25: foe("Sámán", 29, 14, 16, "2-12"),
    63: foe("Kapuőrző Démon", 80, 18, 20, "5-10"), 149: foe("Az alvilág őre", 80, 18, 20, "5-10"),
    84: foe("Hószörny", 36, 12, 10, "3-8"), 227: foe("Hószörny", 36, 12, 10, "2-7"),
    93: foe("Törpe", 22, 14, 13, "2-7"), 128: foe("Törpe", 25, 14, 13, "2-7"), 146: foe("Törpe", 25, 14, 13, "2-7"),
    151: foe("Jégóriás", 35, 14, 10, "2-12"),
    186: foe("Varázsló", 11, 8, 6, "1-6"),
    207: foe("Harcos nő", 20, 13, 10, "3-8"), 237: foe("Harcos nő", 20, 13, 11, "3-8"),
    214: foe("Rabló", 12, 12, 10, "3-8"),
    260: foe("Sivatagi szellem", 30, 12, 18, "1-6"),
}
for n, f in FOES.items():
    b.set_enemies(n, f)
b.set_enemies(80, foe("Első kígyó", 28, 18, 16, "2-12"), foe("Második kígyó", 32, 18, 16, "2-12"))
b.sec(260)["enemies"][0]["damage"] = "4"

b.events(7, combat({"type": "player_first_round"}))
b.events(197, combat({"type": "player_first_round"}))
b.events(25, combat({"type": "yield_at_hp", "hp": 15, "target": "Sámán"}))
b.events(151, combat({"type": "yield_at_hp", "hp": 6, "target": "Jégóriás"}))
b.events(260, combat({"type": "yield_at_hp", "hp": 29, "target": "Sivatagi szellem"}))
b.events(63, combat({"type": "survive_rounds", "rounds": 3}))
b.events(149, combat({"type": "survive_rounds", "rounds": 3}))
b.events(186, combat({"type": "consecutive_hits_to_lose", "count": 1}))
b.events(237, combat({"type": "player_damage_penalty", "amount": 3}))
b.events(227, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2, "vedettsegi_szint": 2},
                      "reason": "Elszédülsz a hószörny csapásától"}),
         hp(-6, reason="a hószörny első csapása"))

# defeat link of each combat (the printed "if you lose / your life points run out" branch)
LOSE = {7: 95, 11: 219, 14: 299, 25: 291, 42: 219, 63: 195, 66: 192, 80: 287, 83: 20, 84: 285, 93: 217,
        128: 217, 129: 85, 146: 217, 149: 195, 151: 18, 177: 219, 186: 100, 197: 95, 207: 127, 208: 85,
        214: 85, 227: 285, 237: 127, 260: 2, 286: 12}
for n, t in LOSE.items():
    b.choice(n, t)["defeat"] = True

# ── Endings ──────────────────────────────────────────────────────────────────
b.sec(157)["is_ending"] = True

b.save()
