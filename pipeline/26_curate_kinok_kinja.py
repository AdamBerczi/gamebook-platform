"""
26_curate_kinok_kinja.py

Hand-curated game data for "Kínok Kínja" (Harcos Képzelet #46, William McGregor, Cherubion 2002).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py kinok-kinja transcript.txt --apply
    python pipeline/26_curate_kinok_kinja.py
    python pipeline/16_audit_rules.py
    python pipeline/23_audit_foe_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/export_texts.py kinok-kinja
    python pipeline/generate_section_map.py kinok-kinja

Safe to re-run. 305 numbered sections (the book prints 301-305 after the "300"); the game starts at section 1, the
victory ending is 305. The book prints the rules cipher table but uses no riddle in any section. Sec 159 is a copy of
sec 157 and nothing in the printed book links to it.

Rules pages = Megmérgezve's rules (stat rolls 4d6+10 with "reroll a 1 once" / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6, races
Barbár, Oggun, Ork, Tündér (+ Ember), the spell and damage tables), kit: 5 torches, 7 days of food, 12 HP potion,
spellbook, sword 1-6, 20 gold + 5 silver.

Simplifications (also listed in CLAUDE.md / the PR):
 * "stripped" sections (204, 64, 116, 118, 146, 156, 263, 265, 268): everything is lost except the little chest, which
   the book gives back at once (secs 288 / 304); the dagger the hero is left with does 2-4;
 * sec 103 "fegyvereid elkobzása" is not simulated (the hero keeps the weapon, the printed fight of sec 212 is bare-handed);
 * the Langle ring (two more uses, 4-24 damage), the insect statue ally (sec 162), the dwarf's magic dagger (+3 only
   underground, it melts at once) and the cone for the cabinet of sec 217 are notes / text only;
 * the transformation potion is a state marker ("Sötét tünde alak"), the drink-now / drink-later difference of sec 194 is
   a second marker; the potion item itself is not tracked;
 * sec 21 / 168: the dwarf's magic is absorbed by the chest in the first two rounds (no spells simulated for him);
 * sec 252: life at 0 does not lead to the potion rescue of sec 20 (the run ends at 0 life);
 * sec 246: the mental attack (even d6 = 2 life) is temporary, the life comes back when the fight is won (the book says
   the injuries "return", read as: they are restored);
 * the Lélekör (sec 250) casts spells only, with its mirror images as a 1-in-5 chance that a hit lands on the real
   one; when its 35 magic points run out it flees;
 * the number of half-orc riders in sec 278 (four to five) is taken as four;
 * the ghost (secs 98 / 158 / 258): every hit costs 2 life and 1 of the maximum for good.
"""
from curate_lib import Book, foe

b = Book("kinok-kinja")
hp, stat, gain, lose, use, combat = b.hp, b.stat, b.gain, b.lose, b.use, b.combat

# ── Items and markers ────────────────────────────────────────────────────────
RING = "Sárkánygyűrű"
CHEST = "Ládika"
ADVICE = "A ládika gazdájának tanácsa"
BELT = "Óriáserő öve"
CLOAK = "Őr köpenye"
KILLED = "Megölted az őrt"
FORM = "Sötét tünde alak"
FORM_NOW = "Átalakító ital (azonnal megittad)"
DAGGER = "Tőr"
note = lambda n, t, **kw: {"name": n, "note": t, "no_auto_equip": True, **kw}

DRAGON_RING = note(RING, "Ősi törpe gyűrű, a sárkány testén lüktető vörös csíkok (a törpe fogoly vissza akarja kapni)")
CHEST_ITEM = note(CHEST, "Fekete, örvénylő dobozka: a benne lévő gömb magához vonz és elnyel minden mágiát, amíg a fedele nyitva van")
KNIFE = {"name": DAGGER, "slot": "weapon", "damage": "2-4", "note": "2-4 veszteséget okoz"}

# everything the hero carries except the chest (secs 288 / 304 hand it back at once)
STRIP = ["Kard", "Hosszúkard", "Fáklya", "Étel és ital", "Gyógyital", "Varázskönyv", "Aranypénz", "Ezüstpénz", BELT, RING,
         "Langle-gyűrű", "Kőkúp", "Rovar-szobor", CLOAK, "Kis gyógyital", "Méreg", "Idézőpalack", DAGGER]

b.events(8, gain(DRAGON_RING))
b.events(30, gain(DRAGON_RING))
for n in (43, 45, 65, 177):
    b.events(n, lose(RING))
b.requires(37, 190, req=[RING])
b.requires(37, 213, absent=[RING])
b.requires(275, 197, req=[CHEST])
b.requires(275, 237, absent=[CHEST])

# the little chest from the mill cellar
b.events(175, gain(CHEST_ITEM))
b.events(225, gain(CHEST_ITEM))
for n, t_have, t_no in ((147, 256, 62), (154, 256, 62), (276, 256, 62), (293, 256, 62)):
    b.requires(n, t_have, req=[CHEST])
    b.requires(n, t_no, absent=[CHEST])
for n in (131, 279):
    b.events(n, lose(CHEST), gain(note(ADVICE, "A ládika gazdája elmondta, hogy a jáde szobor kezében lévő kardot kell elvenned")))
b.requires(114, 299, req=[ADVICE])
b.requires(114, 56, absent=[ADVICE])
b.requires(234, 299, req=[ADVICE])
b.requires(234, 56, absent=[ADVICE])

# the Langle ring of the ghost
b.events(39, gain(note("Langle-gyűrű", "Ősi ezüstgyűrű. A „Langle” szóra jégcsóvát lő: a 77. szakaszban egyszer már elsült (−4 ÉP). "
                      "Még kétszer használható, ellenfélre 4-24 sebzést okoz (a játék ezt nem kezeli)")))

# transformation potion (sec 217 cabinet → 277 drink / 249 keep, 160 drink later)
b.events(277, gain(note(FORM, "Sötét tünde alakot öltöttél"), note(FORM_NOW, "Az átalakító italt azonnal, a megtalálásakor megittad")))
b.events(160, gain(note(FORM, "Sötét tünde alakot öltöttél")))
b.requires(127, 50, req=[FORM])
b.requires(269, 194, req=[FORM])
for t in (148, 10):
    b.choice(269, t)["keep_open"] = True
b.requires(194, 54, req=[FORM_NOW])
b.requires(194, 245, absent=[FORM_NOW])

# the strength belt
b.events(201, gain({"name": BELT, "note": "Minden találatodhoz +5 sebzés, amíg nálad van", "damage_bonus": 5, "no_auto_equip": True}))
b.requires(226, 17, req=[BELT])
b.requires(226, 123, absent=[BELT])

# town guards: the cloak and the dead guard
b.events(3, gain(note(CLOAK, "A városi őrség köpenye, láncing nélkül")))
for n in (22, 211):
    b.events(n, gain(note(CLOAK, "A halott őr köpenye")))
b.events(166, gain(note(KILLED, "Leszúrtad az őrt a cellában")))
b.requires(48, 22, req=[KILLED])
b.requires(274, 262, req=[CLOAK])
b.requires(274, 15, absent=[CLOAK])

# knife, cone, statue, vials, weapons
b.events(93, gain(KNIFE))
b.events(12, gain(KNIFE))
b.events(289, gain(KNIFE))
b.events(152, {**gain({"name": "Hosszúkard", "slot": "weapon", "damage": "1-6", "note": "1-6 veszteséget okoz"}), "unless_item": ["Kard"]})
b.events(283, {**gain({"name": "Hosszúkard", "slot": "weapon", "damage": "1-6", "note": "1-6 veszteséget okoz"}), "unless_item": ["Kard"]})
b.events(181, gain(note("Kőkúp", "Kis kőkúp bemélyedésekkel: a 217. szakasz szekrényét lehet vele kinyitni")))
b.events(162, gain(note("Rovar-szobor", "Féldrágakőből faragott rovar: harcra hívva óriásrovarrá válik (25/16/14, 1-6) — a játék nem szimulálja a harcát")))
b.events(261, gain(note("Méreg", "Fegyverre kenhető méreg"),
                   {"name": "Kis gyógyital", "note": "2d6 életerőpontot gyógyít"},
                   note("Idézőpalack", "Ember alakot ábrázoló üvegcse: egy szörnyeteget idéz (a könyv nem ír hatást)")))

# the stripped states
for n in (64, 116, 118, 146, 156, 263, 265, 268):
    b.events(n, lose(*STRIP), gain(KNIFE))
b.events(204, lose(*STRIP, CHEST), gain(KNIFE))

# ── Life, stats, dice ────────────────────────────────────────────────────────
b.events(20, {**stat("eletero", set_to=0, reason="elvérzel, ha nincs nálad gyógyital"), "unless_item": ["Gyógyital"]})
b.requires(20, 103, req=["Gyógyital"])
b.events(103, use("Gyógyital"), hp(12, reason="a gyógyital összeforrasztja a sebeket"))
b.events(47, hp(-6, reason="a számszeríj vesszője a lábadba csapódik"))
b.events(77, hp(-4, reason="a jégcsóva téged is elér"))
b.events(164, hp(-3, reason="a Vaspofájú kitépi a nyílvesszőt"))
b.events(252, hp(-7, reason="két nyílvessző talál el"))
b.choice(252, 145)["requires_hp"] = "alive"
b.choice(252, 20)["requires_hp"] = "dead"
b.events(124, hp(formula="-4d6", reason="a lángoszlop"))
b.choice(124, 276)["requires_hp"] = "alive"
b.events(280, hp(formula="-2d6", reason="az ősöreg arc csapása (támadási képessége 26: biztosan talál)"))
b.choice(280, 246)["requires_hp"] = "alive"
b.events(73, stat("tamadasi_kepesseg", -2, reason="a démon elveszi az erődet", permanent=True))
b.events(114, hp(-5, reason="az életenergiád egy része átáramlik", permanent=True))
b.events(158, hp(-2, reason="a szellem kétszer is támadt"), hp(-2, reason="a szellem sebei maradandóak", permanent=True))
b.dice(34, "1d6", parity="even", desc="Páros dobásnál a szimbólum hatni kezd rajtad (150), páratlannál kitörsz belőle és harcolsz (89)")
b.dice(109, "1d6", parity="even", desc="Páros dobás: sikerül szétfeszíteni a rácsot")
b.dice(143, "2d6", threshold=22, add_stat="tamadasi_kepesseg", desc="Harci dobás a menekülő gnóm ellen (2d6 + támadási képesség, védettségi szint 21)")
b.dice(229, "2d6", threshold=0, against_stat="vedettsegi_szint", add=15,
       desc="Harci dobás a saját védettségi szinted ellen 15-ös támadóértékkel (ha sikeres, a lövedék talál)")

# ── Foes ─────────────────────────────────────────────────────────────────────
b.sec(162).update({"has_combat": False, "enemies": []})
b.set_enemies(11, foe("Orgyilkos íjász", 23, 13, 14, "1-6"))
b.set_enemies(295, foe("Íjász", 23, 13, 14, "1-6"))
b.set_enemies(12, foe("Őr", 18, 13, 13, "1-6"))
b.set_enemies(14, foe("Bérgyilkos", 21, 17, 15, "1-6"))
for n in (19, 49, 195, 220, 272):
    b.set_enemies(n, foe("Farkasember", 35, 16, 17, "1-6"))
for n in (21, 168):
    b.set_enemies(n, foe("Törpe", 48, 20, 16, "2-12"))
for n in (23, 83, 165, 227):
    b.set_enemies(n, foe("Sötét tünde 1.", 20, 14, 13, "1-6"), foe("Sötét tünde 2.", 20, 14, 13, "1-6"))
for n in (36, 144):
    b.set_enemies(n, foe("Félvér ork", 26, 16, 11, "2-4"))
for n in (40, 58, 66):
    b.set_enemies(n, foe("Gnóm", 25, 18, 14, "3-9"))
b.set_enemies(51, *[foe(f"Őr {i}.", 19, 13, 9, "1-6") for i in range(1, 4)])
b.set_enemies(61, *[foe(f"Őr {i}.", 19, 13, 9, "1-6") for i in range(1, 3)])
b.set_enemies(215, *[foe(f"Őr {i}.", 19, 13, 9, "1-6") for i in range(1, 4)])
b.set_enemies(56, foe("Őrző", 50, 23, 24, "3-18"))
b.set_enemies(75, *[foe(f"Városi őr {i}.", 19, 11, 13, "1-6") for i in range(1, 5)])
b.set_enemies(89, foe("Papnő", 28, 12, 17, "2-4"))
b.set_enemies(130, *[foe(f"Húsevő virág {i}.", 10, 16, 12, "2-4") for i in range(1, 5)])
b.set_enemies(167, *[foe(f"Húsevő virág {i}.", 10, 16, 12, "2-4") for i in range(1, 4)])
for n in (142, 230):
    b.set_enemies(n, *[foe(f"Tolvaj {i}.", 22, 14, 12, "1-6") for i in range(1, 4)])
for n in (158, 258):
    b.set_enemies(n, foe("Szellem", 30, 16, 8, "2"))
for n in (207, 240, 260):
    b.set_enemies(n, foe("Sötét tünde 1.", 24, 15, 16, "2-7"), foe("Sötét tünde 2.", 24, 15, 16, "2-7"),
                  foe("Sötét tünde varázsló", 24, 15, 16, "2-7"))
b.set_enemies(212, foe("„Vaspofájú”", 24, 16, 15, "2-12"))
b.set_enemies(228, foe("Pókdémon", 29, 17, 19, "2-7"))
b.set_enemies(246, foe("Szörnyszülött", 29, 16, 15, "1-6"))
b.set_enemies(250, foe("Lélekör", 40, 0, 22, "1-6"))
b.set_enemies(278, *[foe(f"Félvér ork szerzetes {i}.", 25, 13, 12, "1-6") for i in range(1, 5)])
b.set_enemies(284, foe("Óriás csiga", 31, 15, 14, "2-12"))
b.set_enemies(294, foe("Démon nő", 28, 16, 15, "1-6"))

# ── Combat special rules ─────────────────────────────────────────────────────
b.events(12, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2}, "reason": "ismeretlen fegyver"}))
b.events(14, combat({"type": "multi_attack", "count": 2}, {"type": "attack_damages", "list": ["1-6", "1-6"]},
                    {"type": "enemy_first_round"}))
for n in (19, 49, 195, 220, 272):
    b.events(n, combat({"type": "multi_attack", "count": 3}, {"type": "attack_damages", "list": ["1-6", "1-6", "2-12"]}))
for n in (21, 168):
    b.events(n, combat({"type": "multi_attack", "count": 2}, {"type": "attack_damages", "list": ["2-12", "2-12"]}))
for n in (23, 83, 165):
    b.events(n, combat({"type": "penalty_after_first_attack", "stats": {"tamadasi_kepesseg": 4},
                        "reason": "teljes sötétség borul rátok az első csapásod után"}))
b.events(165, combat({"type": "player_pre_damage", "formula": "d6", "reason": "a menekülő hátába lőtt nyílvessző"}))
b.events(227, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 4}, "reason": "teljes sötétség"}))
for n in (36, 144):
    b.events(n, combat({"type": "player_attacks_twice"}, {"type": "player_damage_range", "range": "1-2"}))
for n in (40, 58, 66):
    b.events(n, combat({"type": "first_hit_absorbed"}))
for n in (51, 61, 215):
    b.events(n, combat({"type": "max_attackers", "count": 1}))
for i in range(1, 5):
    b.events(75, combat({"type": "fixed_weapon_damage", "amount": 19, "target": f"Városi őr {i}."}))
b.events(89, combat({"type": "enemy_magic", "mp": 28}))
for n in (158, 258):
    b.events(n, combat({"type": "permanent_part", "amount": 1}))
for n in (207, 240, 260):
    b.events(n, combat({"type": "enemy_magic", "mp": 15, "target": "Sötét tünde varázsló"}))
b.events(240, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2}, "reason": "sérült láb"}))
b.events(212, combat({"type": "multi_attack", "count": 2}, {"type": "attack_damages", "list": ["2-12", "2-12"]},
                     {"type": "player_attacks_twice"}, {"type": "player_damage_range", "range": "2-4"}))
b.events(228, combat({"type": "skip_first_round", "reason": "az első csapás a tiéd"}, {"type": "player_first_round"},
                     {"type": "multi_attack", "count": 2}, {"type": "attack_damages", "list": ["2-7", "2-7"]}))
b.events(246, combat({"type": "multi_attack", "count": 2}, {"type": "attack_damages", "list": ["1-6", "1-6"]},
                     {"type": "periodic_attack", "every": 1, "stats": {"eletero": 2}, "temp": True, "needs_hit": False,
                      "parity": "even", "name": "Mentális támadás (a harc végén visszatér)"}))
b.events(250, combat({"type": "enemy_magic", "mp": 35, "flee_when_empty": True}, {"type": "mirror_images", "count": 4}))
b.events(278, combat({"type": "max_attackers", "count": 2}))
b.events(284, combat({"type": "player_combat_penalty", "stats": {"vedettsegi_szint": 2}, "reason": "alig bírsz mozogni"}))
b.events(294, combat({"type": "multi_attack", "count": 6},
                     {"type": "attack_damages", "list": ["1-6", "1-6", "1-3", "3-9", "2-8", "1-6"]}))

# ── Defeat routes: the second printed link of every fight is the loss ─────────
SURVIVE = {75: 5}                                  # sec 75: the guards overpower you, sec 204 is the cell
for n, s in b.S.items():
    if not s.get("has_combat"):
        continue
    ch = s["choices"]
    assert len(ch) in (1, 2), (n, ch)       # sec 246 prints no defeat link ("Ha nem, kalandod véget ért")
    if len(ch) == 1:
        continue
    ch[1]["defeat"] = True
    if int(n) in SURVIVE:
        ch[1]["survive_defeat"] = SURVIVE[int(n)]
        ch[1].pop("defeat")

# Loop-back rule: secs 87 / 267 send the hero back through the flower corridor ("vállalva a növények újabb támadását"),
# so the fight of sec 167 is a new one on every visit.
b.sec(167)["repeat_combat"] = True

b.save()
