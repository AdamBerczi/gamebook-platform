"""
22_curate_solyomlovag.py

Hand-curated game data for "Sólyomlovag" (Harcos Képzelet #30, William MacGregor, Cherubion 1999).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py solyomlovag transcript.txt --apply
    python pipeline/22_curate_solyomlovag.py
    python pipeline/16_audit_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/generate_section_map.py solyomlovag

Safe to re-run. The rules pages are Megmérgezve's (rules.json is a copy with the Hóbarbár-free prologue of this book).
The book has no riddles. Sec 100 ("Legyőzöd az emlékfalót") has no incoming link in the printed book.

Simplifications (also listed in CLAUDE.md / the PR):
 * companions (Huarr, the fire-camp trio, the soldiers of sec 286) do not fight: only the hero is simulated, sec 286 uses
   the hero's share (2 soldiers); Huarr / the trio / "met the fingerless man" / "fought the soldiers" are marker items;
 * the "hand attack rolls" of secs 74 / 89 / 101 are dice checks with the new generic `add_stat` (2d6 + TK > defence);
 * the Emlékfaló (secs 97 / 287) is a plain fight against its 25 HP (the per-round luck tests are not simulated, the
   printed "miss once = lose" is the normal defeat route), its VS counts as 10 (15 until the first hit, then 6);
 * the priest of sec 28 casts his sparks as a 5-10 point loss in the first round (d6+4), the Majomember's bite luck tests
   are not simulated, the Árnyék has doubled HP instead of halved sword damage, and sec 195 simulates only the ogre;
 * lamp / bone-wand / other story branches that are not about an item stay as open choices (secs 49, 84, 244, 134);
 * the potions of luck / invisibility, the fire-damage ring and the ring of sec 183 are notes only.
"""
from curate_lib import Book, foe

b = Book("solyomlovag")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Marker items (story state the engine cannot test any other way) ──────────
HUARR = "Huarr (társ)"
TRIO = "Három kalandor (társak)"
MET = "Tábortűznél találkoztál velük"
FINGER = "Ujjatlan férfi (megismerted)"
SOLD = "Katonákkal már harcoltál"
SEAL = "Sárkány pecsét"
LAMP = "Égő mécses"
note = lambda n, t: {"name": n, "note": t, "no_auto_equip": True}
b.events(78, gain(note(HUARR, "Huarr a harcosok kasztjából: veled tart (a játék nem szimulálja a harcát)")))
b.requires(171, 103, req=[HUARR])
b.requires(171, 186, absent=[HUARR])
b.events(269, gain(note(TRIO, "A tábortűznél megismert három kalandor társul melléd")))
b.requires(3, 63, req=[TRIO])
b.requires(3, 213, absent=[TRIO])
b.events(72, gain(note(MET, "Láttad a tábortűz körül ülő három alakot")))
b.requires(213, 96, req=[MET])
b.requires(213, 112, absent=[MET])
b.choice(237, 72)["requires_absent"] = [MET]
b.choice(237, 4)["requires"] = [MET]
b.choice(251, 72)["requires_absent"] = [MET]
for n in (122, 184, 205, 217):
    b.events(n, gain(note(FINGER, "Találkoztál az ujjatlan emberrel")))
b.requires(158, 222, req=[FINGER])
b.requires(158, 9, absent=[FINGER])
b.events(26, gain(note(SOLD, "A lépcső tetején már legyőzted az őröket")))
b.requires(290, 86, req=[SOLD])
b.requires(290, 238, absent=[SOLD])
PEC = {"name": SEAL, "note": "Kis pecsét, sárkány sziluettel: ha eltöröd, a mágus sárkányai segítenek"}
for n in (117, 284):
    b.events(n, gain(PEC))
b.requires(73, 246, req=[SEAL])
b.requires(73, 166, absent=[SEAL])
b.events(246, lose(SEAL))
# the oil lamp
b.events(77, gain(note(LAMP, "A mécses ég")))
b.events(29, lose(LAMP), stat("tamadasi_kepesseg", -4, reason="két támadás, amíg a mécsest eloltod"))
b.events(68, lose(LAMP))
b.choice(84, 120)["requires"] = [LAMP]
b.choice(84, 77)["requires_absent"] = [LAMP]
b.choice(244, 120)["requires"] = [LAMP]
b.choice(244, 134)["requires"] = [LAMP]
b.choice(244, 134)["keep_open"] = True

# ── Items ────────────────────────────────────────────────────────────────────
b.events(93, gain({"name": "Ébenfa varázspálca", "note": "Hideg fényű varázspálca (a könyv nem ír más hatást)"}))
b.events(227, gain({"name": "Elefántcsont varázspálca", "note": "Elefántcsont varázspálca a pincéből"}))
b.events(95, gain({"name": "Csizma", "slot": "armor", "stat_bonus": {"tamadasi_kepesseg": 3, "vedettsegi_szint": 3},
                   "note": "Támadási képesség +3 és védettségi szint +3, amíg viseled"}))
b.events(176, gain({"name": "Tűzálló gyűrű", "slot": "ring", "no_auto_equip": True, "note": "Viselve a tűz sebzésének csak a felét szenveded el (a játék nem számolja)"}),
         gain({"name": "Szerencseital", "note": "2-12 szerencsepontot ad vissza, a maximumig (a játék nem kezeli)"}),
         gain({"name": "Láthatatlanság itala", "note": "Ha megiszod, láthatatlanná válsz"}))
b.events(183, gain({"name": "Gyógyital", "note": "2d6 életerőpontot gyógyít"}),
         gain({"name": "Szerencseital", "note": "5 szerencsepontot ad vissza, a maximumig (a játék nem kezeli)"}),
         gain({"name": "Gyűrű (VS +1)", "slot": "ring", "no_auto_equip": True, "stat_bonus": {"vedettsegi_szint": 1},
               "note": "Védettségi szint +1, amíg viseled"}))
b.events(201, b.rest_to_base("eletero", "tamadasi_kepesseg"))
b.events(241, gain({"name": "Törpe gyűrű", "slot": "ring", "no_auto_equip": True, "stat_bonus": {"tamadasi_kepesseg": 5},
                    "note": "Támadási képesség +5, amíg viseled"}))
b.events(215, gain({"name": "Tőr", "note": "Dobótőr a halott maradványai közül"}))
b.events(27, lose("Tőr"))
b.events(124, lose("Tőr"))

# ── Hit-point losses and stat changes ────────────────────────────────────────
b.events(280, hp(5, reason="a nyílvessző a vállba fúródik"))
b.events(263, hp(8, reason="a szellemkéz sebe"), stat("tamadasi_kepesseg", -5, reason="a sérült kar, amíg nem gyógyítod be"))
b.events(166, stat("szerencse", 2, reason="a Sólyom Lovagrend szellemei harcolnak melletted"))
b.events(246, stat("szerencse", 4, reason="a sárkányok és a lovagok segítenek"))

# ── Luck tests / dice checks ─────────────────────────────────────────────────
for n in (28, 97, 245, 287):
    b.sec(n)["has_luck_test"] = False                       # the luck tests inside these fights are not simulated
b.dice(74, "2d6", threshold=16, add_stat="tamadasi_kepesseg", desc="Harci dobás a szellemkéz ellen (2d6 + támadási képesség, a kéz védettsége 15)")
b.dice(89, "2d6", threshold=17, add_stat="tamadasi_kepesseg", desc="Harci dobás puszta kézzel (2d6 + támadási képesség, védettségi szint 16)")
b.dice(101, "2d6", threshold=16, add_stat="tamadasi_kepesseg", desc="Harci dobás a hullazabáló ellen (2d6 + támadási képesség, védettségi szint 15)")

# ── Foes ─────────────────────────────────────────────────────────────────────
b.sec(78).update({"has_combat": False, "enemies": []})
b.set_enemies(5, foe("Törpe szellem", 25, 17, 15, "4-9"))
for n in (6, 212):
    b.set_enemies(n, foe("Enyészet papja", 16, 14, 15, "1-6"))
b.set_enemies(28, foe("Pap", 21, 13, 14, "1-6"))
b.set_enemies(34, foe("Pap", 25, 14, 13, "1-6"))
for n in (39, 88, 126):
    b.set_enemies(n, foe("Sárkány", 30, 18, 18, "2-12"))
b.set_enemies(88, foe("Sárkány", 30, 18, 18, "2-12"), foe("Varázsló", 21, 9, 14, "2-4"))
for n in (71, 107):
    b.set_enemies(n, *[foe(f"Patkány {i}.", 8, 12, 13, "2-4") for i in range(1, 6)])
for n in (97, 287):
    b.set_enemies(n, foe("Emlékfaló", 25, 14, 10, "1-1"))
b.set_enemies(98, foe("Aszott arcú alak", 19, 14, 13, "4-9"))
b.set_enemies(120, foe("Árnyék", 50, 15, 18, "1-1"))
b.set_enemies(172, foe("Varázsló", 21, 9, 14, "2-4"))
for n in (180, 280):
    b.set_enemies(n, *[foe(f"Harcos {i}.", 16, 15, 15, "2-7") for i in range(1, 4)])
b.set_enemies(186, foe("Rosvan, a kígyódémon", 30, 17, 10, "1-6"))
b.set_enemies(195, foe("Ogár", 25, 16, 14, "2-12"))
for n in (197, 293):
    b.set_enemies(n, foe("A nő", 18, 10, 14, "1-6"), foe("A csatabárdos", 22, 15, 14, "4-9"), foe("A törött orrú", 19, 13, 14, "2-7"))
b.set_enemies(216, foe("Aspis", 25, 16, 17, "5-10"))
for n in (232, 285):
    b.set_enemies(n, foe("Lovag", 18, 18, 18, "4-9"))
b.set_enemies(234, foe("Démon", 30, 15, 15, "2-12"))
b.set_enemies(236, foe("Dorwan", 28, 17, 14, "3-8"))
b.set_enemies(238, *[foe(f"Katona {i}.", 16, 12, 13, "1-6") for i in range(1, 5)])
b.set_enemies(286, foe("Katona 1.", 16, 12, 13, "1-6"), foe("Katona 2.", 16, 12, 13, "1-6"))
b.set_enemies(245, foe("Majomember", 26, 16, 13, "1-6"))
# sec 293: the printed link is "talk" (105) or "attack" (197); 293 itself is only the surprise, not a fight
b.sec(293).update({"has_combat": False, "enemies": []})
b.sec(269).update({"has_combat": False, "enemies": []})   # only lists the companions' stats

# ── Special rules ────────────────────────────────────────────────────────────
b.events(5, combat({"type": "no_magic", "target": "Törpe szellem"}))
for n in (6, 212):
    b.events(n, combat({"type": "enemy_magic", "mp": 13, "target": "Enyészet papja"}))
b.events(28, combat({"type": "enemy_magic", "mp": 20, "target": "Pap"},
                    {"type": "player_pre_damage", "formula": "d6+4", "reason": "a gyűrű szikraesője (5 vagy 10 pont)"}))
b.events(34, combat({"type": "enemy_magic", "mp": 21, "target": "Pap"}))
for n in (39, 88, 126):
    b.events(n, combat({"type": "multi_attack", "count": 2, "target": "Sárkány"}))
b.events(88, combat({"type": "enemy_magic", "mp": 11, "target": "Varázsló"}))
b.events(120, combat({"type": "stat_drain", "stat": "tamadasi_kepesseg", "amount": 2, "target": "Árnyék"}))
b.events(172, combat({"type": "enemy_magic", "mp": 22, "target": "Varázsló"}))
b.events(186, combat({"type": "multi_attack", "count": 2, "target": "Rosvan, a kígyódémon"},
                     {"type": "attack_damages", "list": ["1-6", "1-2"], "target": "Rosvan, a kígyódémon"},
                     {"type": "enemy_magic", "mp": 20, "target": "Rosvan, a kígyódémon"}))
b.events(197, combat({"type": "enemy_magic", "mp": 16, "target": "A nő"}))
b.events(216, combat({"type": "enemy_magic", "mp": 28, "target": "Aspis"}))
b.events(234, combat({"type": "enemy_magic", "mp": 24, "rounds": "even", "target": "Démon"}))
b.events(245, combat({"type": "enemy_regenerate", "amount": 1, "target": "Majomember"}))
b.events(195, combat({"type": "multi_attack", "count": 1, "target": "Ogár"}))

# ── Defeat routes ────────────────────────────────────────────────────────────
LOSE = {5: 257, 6: 261, 28: 87, 34: 151, 39: 207, 71: 41, 88: 207, 97: 43, 98: 219, 107: 41, 120: 187, 126: 207, 172: 214,
        180: 229, 186: 299, 195: 47, 197: 265, 212: 261, 216: 127, 232: 139, 234: 19, 236: 274, 238: 268, 245: 165,
        280: 229, 285: 139, 286: 230, 287: 43}
SURVIVE = {34}
for n, t in LOSE.items():
    c = b.choice(n, t)
    if n in SURVIVE:
        c["survive_defeat"] = 1
    else:
        c["defeat"] = True
b.choice(120, 239)["before_combat"] = True
b.sec(299)["is_ending"] = True       # death page printed without the usual closing marker
b.save()
