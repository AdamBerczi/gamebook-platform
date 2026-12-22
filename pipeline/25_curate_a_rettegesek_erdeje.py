"""
25_curate_a_rettegesek_erdeje.py

Hand-curated game data for "A Rettegés Erdeje" (Harcos Képzelet #45, Garry Hamilton, Cherubion 2002).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py a-rettegesek-erdeje transcript.txt --apply
    python pipeline/25_curate_a_rettegesek_erdeje.py
    python pipeline/16_audit_rules.py
    python pipeline/23_audit_foe_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/generate_section_map.py a-rettegesek-erdeje

Safe to re-run. The game starts at section 28 (the prologue offers 28 = walk on, 112 = attack the guards, which is a
death page that only the prologue links to). The ending is 176. Rules = Megmérgezve's rules pages, but the prince
keeps the spellbook, so the kit has none.

Mechanics:
 * six trophies (Vaddisznóagyar, Sárkánykarom, Rubinszobor, Óriás fülbevalója, Kentaur pajzsa, Fehérarany nyakék) are
   checked in sec 64 (all six -> 273 -> 176, else 121 = death);
 * three dragon riddles (secs 155 HOLD -> 72, 72 SZŐLŐ + 12 -> 84, 84 KAKAS + 1 -> 53, failure 196 = death);
 * cliff jumps (3d6 above the attack skill = fall: secs 25, 59, 67, 237) and climbs (three 3d6 rolls, the first sum above
   the attack skill decides the route: secs 30, 165, 219, 290, `dice_check.climb`);
 * the altar of Aery (secs 213 / 83 / 164 / 95 / 261 / 299 / 4 / 87 / 131): an offered item comes back with the sword;
 * the robbers (sec 217: the fight ends in defeat below half of the starting life -> 97, `player_yield_below`).

Simplifications (also in CLAUDE.md / the PR):
 * the wand (Varázspálca) kills a lone foe in one stroke in any fight (its printed use "a mozdulatlanná tévő pálca" is only
   shown against the boar and as a rule for "one use"), the Vasfű magja lasts one fight (printed: ten minutes);
 * sec 70's -3 attack / -2 defence "until healed" counts for the fight with the lizardmen only;
 * the female centaur (sec 243) yields at 9 life points and her fight goes on in sec 24 with 9 life points and the young
   centaur; 3d6 / 2d6 / 2d6+2 damage of the dragon / zombie / giant are rolled as printed;
 * the rizghírek (secs 197 / 254): four at a time, the fight is won when four (197) or seven (254) are dead;
 * the Aery sword's gift of -2 to every foe wound (sec 20 only) is a separate item (Aery áldása);
 * a food / drink or a healing potion is the printed one (no heal when the wording says "elteheted").
"""
from curate_lib import Book, foe

b = Book("a-rettegesek-erdeje")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Names ────────────────────────────────────────────────────────────────────
TUSK = "Vaddisznóagyar"
CLAW = "Sárkánykarom"
RUBY = "Rubinszobor"
EARRING = "Óriás fülbevalója"
SHIELD = "Kentaur pajzsa"
NECKLACE = "Fehérarany nyakék"
TROPHIES = [TUSK, CLAW, RUBY, EARRING, SHIELD, NECKLACE]
AMULET = "Csont amulett"
WAND = "Varázspálca"
CAP = "Manó sapkája"
SAW_CAP = "Sapkát láttál"
GEMS = "Zöld drágakő"
AERY_SWORD = "Aery kardja"
AERY_BLESS = "Aery áldása"
FAVOUR = "Aery kegye"
WOMAN_SWORD = "A nő kardja"
SKELETON = "Csontvázat felrúgtál"
WOOD = "Favágónak segítettél"
RIZ = "Rizghírekkel találkoztál"
OFFER_ITEM = "Áldozat: tárgy"
OFFER_BLOOD = "Áldozat: vércsepp"
BALL = "Gyógygolyó"
RED_BOTTLE = "Piros üveg"
DWARF_OINT = "Törpe kenőcse"
ACORN = "Makk alakú üveg"
DWARF_POT = "Törpe gyógykenőcse"
HEALERS = ["Gyógyital", RED_BOTTLE, DWARF_OINT, ACORN, BALL, DWARF_POT]
note = lambda n, t: {"name": n, "note": t, "no_auto_equip": True}


def optional(ev):
    """An ITEM_GAIN the player may refuse ('ha gondolod, elveheted'): shown as a button."""
    ev["optional"] = True
    return ev


# ── Trophies ─────────────────────────────────────────────────────────────────
b.events(257, gain({"name": TUSK, "note": "A vadkan harminc centis agyara, győzelmed bizonyítéka"}))
for n in (53, 256):
    b.events(n, gain({"name": CLAW, "note": "Sárkánykarom, a herceg megbízásához kell"}))
b.events(253, optional(gain({"name": RUBY, "note": "Rubinból faragott gyíkistenség-szobrocska, a banshee ellen véd"})))
b.events(103, optional(gain({"name": EARRING, "note": "Ezüst fülbevaló az óriás füléből"})))
b.events(48, gain({"name": SHIELD, "slot": "shield", "stat_bonus": {"vedettsegi_szint": 2},
                   "note": "Gyönyörűen megmunkált pajzs: védettségi szint +2, amíg viseled"}),
         optional(gain({"name": "Kentaur bunkója", "slot": "weapon", "damage": "2-7", "note": "Szöges bunkó, 2-7 (d6+1) sebzés"})))
b.events(159, gain({"name": NECKLACE, "note": "Vékony fehéraranyból való nyakék"}))
b.events(265, gain(note("Kentaur sörénye", "A kentaurok hajából csavart karika, a győzelmed jele")))
b.events(282, gain(note("Medvekarom", "A medve levágott karma, a győzelmed jele")))
b.choice(64, 273)["requires"] = TROPHIES
b.choice(64, 121)["requires_not_all"] = TROPHIES

# ── Altar of Aery ────────────────────────────────────────────────────────────
b.events(164, {"kind": "ITEM_LOSE", "timing": "on_enter", "choose_any": True, "pledge": True, "marker": OFFER_ITEM,
               "prompt": "Melyik tárgyadat teszed a tálkába?"})
b.events(95, gain(note(OFFER_BLOOD, "Egy csepp vért áldoztál az úrnőnek")))
b.events(261, gain({"name": GEMS, "quantity": 2, "note": "A szobor két zöld ékkőszeme"}))
AERY = {"name": AERY_SWORD, "slot": "weapon", "damage": "4-9", "magic": True, "stat_bonus": {"tamadasi_kepesseg": 3, "vedettsegi_szint": 3},
        "note": "Aery ajándéka: támadási képesség és védettségi szint +3, ha ezt forgatod; 4-9 (d6+3) sebzés"}
b.events(20, gain(AERY), gain({"name": AERY_BLESS, "damage_reduction": 2, "note": "Ezután minden harcban 2 ponttal kevesebbet sebez rajtad az ellenfél"}),
         b.rest_to_base("eletero"), gain(note(FAVOUR, "Az erdő úrnője jóindulatú hozzád")), lose(OFFER_BLOOD))
b.events(212, {"kind": "ITEM_RESTORE", "timing": "on_enter"}, gain(AERY), b.rest_to_base("eletero"),
         gain(note(FAVOUR, "Az erdő úrnője jóindulatú hozzád")), lose(OFFER_ITEM))
b.events(131, gain(note(FAVOUR, "Az erdő úrnője nem haragszik rád")))
b.events(87, lose(GEMS), hp(-15, reason="az úrnő villáma"),
         stat("tamadasi_kepesseg", -5, "az úrnő haragja", permanent=True), stat("vedettsegi_szint", -5, "az úrnő haragja", permanent=True))
b.choice(299, 4)["requires_any"] = [OFFER_ITEM, OFFER_BLOOD]
b.choice(299, 87)["requires"] = [{"item": GEMS, "qty": 2}]
b.choice(299, 87)["requires_absent"] = [OFFER_ITEM, OFFER_BLOOD]
b.choice(299, 131)["requires_absent"] = [GEMS, OFFER_ITEM, OFFER_BLOOD]
b.choice(4, 212)["requires"] = [OFFER_ITEM]
b.choice(4, 20)["requires"] = [OFFER_BLOOD]
b.choice(88, 272)["requires"] = [AERY_SWORD]
b.choice(88, 201)["requires_absent"] = [AERY_SWORD]
b.choice(181, 58)["requires"] = [FAVOUR]
b.choice(181, 107)["requires_absent"] = [FAVOUR]

# ── Robbers ──────────────────────────────────────────────────────────────────
KEEP = ["@weapon", "Étel és ital"]
for n in (97, 188):
    b.events(n, {"kind": "ITEM_LOSE", "timing": "on_enter", "all_except": KEEP})
b.events(107, {"kind": "ITEM_LOSE", "timing": "on_enter", "all_except": []},
         gain({"name": "Husáng", "slot": "weapon", "damage": "1-5", "note": "Erős husáng, 1-5 (d6-1) sebzés, amíg nem lesz más fegyvered"}))

# ── Other items ──────────────────────────────────────────────────────────────
b.events(80, gain({"name": AMULET, "slot": "amulet", "note": "Csontból faragott amulett: kígyó tekeredik egy állkapocs nélküli koponya köré"}),
         gain({"name": WOMAN_SWORD, "slot": "weapon", "damage": "2-7", "note": "Vívótőr-szerű kard, 2-7 (d6+1) sebzés"}),
         gain({"name": "Étel és ital", "quantity": 1, "unit": "napi adag"}), gain({"name": "Aranypénz", "quantity": 8}))
b.choice(123, 156)["requires"] = [AMULET]
b.choice(123, 74)["requires_absent"] = [AMULET]
b.events(200, gain({"name": WAND, "action": "paralyze", "note": "Egy töltet: mozdulatlanná tesz valakit tíz percre"}))
b.choice(154, 295)["requires"] = [WAND]
b.events(295, lose(WAND))
b.events(129, gain(note(SAW_CAP, "Láttál egy elhagyott sapkát egy bokron")))
b.events(145, gain({"name": CAP, "note": "A manó elvesztett sapkája"}))
b.choice(251, 291)["requires"] = [SAW_CAP]
b.choice(251, 76)["requires_absent"] = [SAW_CAP]
b.choice(291, 162)["requires"] = [CAP]
b.choice(291, 76)["requires"] = [CAP]
b.choice(291, 76)["keep_open"] = True
b.choice(291, 175)["requires_absent"] = [CAP]
b.events(162, lose(CAP), gain({"name": "Vasfű magja", "combat_buff": {"stats": {"tamadasi_kepesseg": 5, "vedettsegi_szint": 5}, "foe_damage_cut": 5},
                               "note": "Egy harc idejére: támadási képesség +5, védettségi szint +5, az ellenfelek sebzése −5"}))
b.events(175, gain({"name": ACORN, "note": "15 életerőpontot gyógyít"}))
b.events(116, gain({"name": DWARF_OINT, "note": "5 életerőpontot gyógyít"}))
b.events(77, gain({"name": RED_BOTTLE, "note": "15 életerőpontot gyógyít"}))
b.events(220, gain({"name": DWARF_POT, "note": "12 életerőpontot gyógyít"}),
         gain({"name": "Törpe csatabárd", "slot": "weapon", "damage": "4-9", "note": "Díszes csatabárd, 4-9 (d6+3) sebzés"}),
         gain({"name": "Aranypénz", "quantity": 16}, {"name": "Ezüstpénz", "quantity": 8}))
b.events(231, gain({"name": "Aranypénz", "quantity": 8}, {"name": "Ezüstpénz", "quantity": 19}))
b.events(43, hp(10, reason="a gyógygolyó"), gain({"name": BALL, "note": "10 életerőpontot gyógyít"}))
b.events(136, gain({"name": BALL, "quantity": 2, "note": "10 életerőpontot gyógyít"}))
b.events(191, gain(note("Papír és ólomrúd", "Térképrajzoláshoz")))
b.events(233, gain(note("Vessző emberke", "Gallyakból font emberbáb")))
b.events(41, optional(gain({"name": "Kőbalta", "slot": "weapon", "damage": "1-6", "note": "Rizghír kőbaltája, 1-6 sebzés"})))
b.events(205, hp(2, reason="a forrásvíz"))
b.events(284, hp(6, reason="a kék gyümölcs"))
b.events(194, gain(note(SKELETON, "Felrúgtál egy csontvázat a sötétben")))
b.choice(55, 167)["requires"] = [SKELETON]
b.choice(55, 135)["requires_absent"] = [SKELETON]
b.events(65, gain(note(WOOD, "Segítettél a favágónak kidönteni egy fát")))
b.choice(258, 22)["requires"] = [WOOD]
b.choice(258, 100)["requires_absent"] = [WOOD]
b.events(11, gain(note(RIZ, "Láttál egy rizghír-csapatot")))
b.events(254, gain(note(RIZ, "Láttál egy rizghír-csapatot")))
b.choice(285, 116)["requires"] = [RIZ]
b.choice(285, 239)["requires_absent"] = [RIZ]
b.choice(75, 5)["requires"] = [RUBY]
b.choice(75, 170)["requires_absent"] = [RUBY]
c = b.choice(142, 228)
c["requires_any"] = HEALERS
c["consume_any"] = HEALERS
b.events(19, stat("tamadasi_kepesseg", -1, "az átkozott gyűrű", permanent=True), stat("vedettsegi_szint", -1, "az átkozott gyűrű", permanent=True))

# ── Hit points lost outside a fight ──────────────────────────────────────────
for n, amount, why in ((26, 5, "esés a sziklafalról"), (32, 8, "esés a sziklafalról"), (36, 2, "a méhek csípései"),
                       (56, 5, "a mérges gomba"), (71, 5, "esés"), (92, 8, "esés"), (94, 10, "esés"), (117, 4, "esés"),
                       (141, 10, "esés"), (147, 12, "esés"), (152, 15, "esés"), (223, 15, "esés"), (230, 3, "esés"),
                       (238, 4, "az oroszlán karmai"), (245, 12, "esés"), (264, 4, "esés")):
    b.events(n, hp(-amount, reason=why))
b.events(70, hp(-3, reason="a dobótőr sebe"))

# ── Luck tests, dice checks, climbs ──────────────────────────────────────────
b.sec(113)["has_luck_test"] = True
b.choice(113, 182)["luck_fail_from"] = 293      # you were heading north-west when you came from 293
b.choice(113, 293)["luck_fail_from"] = 182      # south-east when you came from 182
ATK = "tamadasi_kepesseg"
for n, go, fail in ((25, 1, 0), (59, 1, 0), (67, 0, 1), (237, 1, 0)):
    b.dice(n, "3d6", vs_stat=ATK, go=go, fail=fail, desc="Dobj három kockával: ha az összeg nem nagyobb a támadási képességednél, átugrod a szakadékot.")
# sec 225: two printed links are not "Ha ..." lines (jump -> 59, back from the south-east -> 267)
b.add_choice(225, "Megpróbálod átugrani a szakadékot,", 59, index=0)
b.add_choice(225, "Ha délkelet felől jöttél,", 267, index=2)
b.add_choice(30, "Ha visszafordulsz, és másik útvonalat választasz,", 66)
for n in (30, 165, 219, 290):
    b.dice(n, "3d6", vs_stat=ATK, climb={"fails": [0, 1, 2], "go": 3},
           desc="Háromszor dobj három kockával: az első olyan összeg, amelyik nagyobb a támadási képességednél, elbuktat.")

# ── Riddles (HOLD = 72, SZŐLŐ + 12 = 84, KAKAS + 1 = 53) ─────────────────────
b.riddle(155, "HOLD", 196)
b.riddle(72, "SZŐLŐ", 196)
b.sec(72)["puzzle_offset"] = 12
b.riddle(84, "KAKAS", 196)
b.sec(84)["puzzle_offset"] = 1

# ── Foes ─────────────────────────────────────────────────────────────────────
rizs = [(8, 9, 8), (6, 9, 7), (9, 13, 9), (11, 12, 7), (7, 10, 8), (9, 10, 8), (8, 8, 10), (8, 10, 7), (11, 9, 7), (10, 11, 10)]
mk = lambda k: [foe(f"Rizghír {i}.", *rizs[i - 1], "1-6") for i in range(1, k + 1)]
b.set_enemies(197, *mk(7))
b.set_enemies(254, *mk(10))
b.set_enemies(70, foe("Első gyíkember", 13, 10, 13, "1-6"), foe("Második gyíkember", 18, 9, 12, "1-6"))
b.set_enemies(263, foe("Első gyíkember", 13, 10, 13, "1-6"), foe("Második gyíkember", 18, 9, 12, "1-6"))
b.set_enemies(93, foe("Zombi", 17, 10, 12, "2d6"))
b.set_enemies(98, foe("Törpe", 14, 16, 14, "4-9"))
b.set_enemies(114, foe("Erdei disznó", 25, 12, 11, "2-7"))
b.set_enemies(127, foe("Mocsári rém", 15, 13, 9, "2-7"))
b.set_enemies(139, foe("Medve", 25, 13, 14, "3-8"))
for n in (171, 238):
    b.set_enemies(n, foe("Hegyi oroszlán", 18, 11, 13, "3-8"))
b.set_enemies(201, foe("Sárkány", 50, 16, 20, "3d6"))
b.set_enemies(259, foe("Sárkány", 58, 16, 20, "3d6"))
b.set_enemies(272, foe("Sárkány", 38, 16, 20, "3d6"))
b.set_enemies(217, foe("Első rabló", 10, 11, 11, "1-6"), foe("Második rabló", 12, 9, 12, "1-6"), foe("Harmadik rabló", 10, 13, 11, "1-6"))
b.set_enemies(243, foe("Nőstény kentaur", 26, 13, 12, "1-6"))
b.set_enemies(24, foe("Nőstény kentaur", 9, 13, 12, "1-6"), foe("Ifjú kentaur", 20, 14, 13, "1-6"))
b.set_enemies(288, foe("Kentaur", 25, 14, 12, "2-7"))
b.set_enemies(294, foe("Óriás", 49, 15, 14, "2d6+2"))

# ── Special rules ────────────────────────────────────────────────────────────
b.events(93, combat({"type": "attacks_last"}))
b.events(294, combat({"type": "attacks_last"}))
b.events(288, combat({"type": "multi_attack", "count": 2, "target": "Kentaur"},
                     {"type": "attack_damages", "list": ["2-7", "1-6"], "target": "Kentaur"}))
b.events(70, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 3, "vedettsegi_szint": 2}}))
b.events(243, combat({"type": "yield_at_hp", "hp": 9, "target": "Nőstény kentaur"}))
b.events(217, combat({"type": "player_yield_below", "fraction": 0.5}))
b.events(197, combat({"type": "max_attackers", "count": 4}, {"type": "win_after_kills", "count": 4}))
b.events(254, combat({"type": "max_attackers", "count": 4}, {"type": "win_after_kills", "count": 7}))

# Loop-back rule: the rizghír hordes roam the forest, so a revisit of those paths is a new fight
for n in (197, 254):
    b.sec(n)["repeat_combat"] = True

# ── Defeat routes ────────────────────────────────────────────────────────────
LOSE = {24: 275, 70: 296, 93: 211, 98: 248, 114: 270, 127: 42, 139: 300, 171: 292, 197: 178, 201: 180, 238: 292, 243: 275,
        254: 203, 259: 180, 263: 296, 272: 180, 288: 174, 294: 252}
for n, t in LOSE.items():
    b.choice(n, t)["defeat"] = True
b.choice(217, 97)["survive_defeat"] = "keep"
b.sec(176)["is_ending"] = True
b.save()
