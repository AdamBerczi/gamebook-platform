"""
21_curate_a_magus_kuldetese.py

Hand-curated game data for "A Mágus küldetése" (Harcos Képzelet #25, William MacGregor, Cherubion 1998).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py a-magus-kuldetese transcript.txt --apply
    python pipeline/21_curate_a_magus_kuldetese.py
    python pipeline/16_audit_rules.py
    python pipeline/17_audit_item_choices.py
    python pipeline/generate_section_map.py a-magus-kuldetese

Safe to re-run. 300 numbered sections, 300/300 reachable counting the riddle of sec 116
(GÖDÖR: G2 + Ö22 + D3 + Ö22 + R8 = 57, "add hozzá 100-at" = sec 157, `puzzle_offset` 100).

Story state that the book keeps on the "Kalandlap" is carried by note items (no combat or stat effect):
"Követted a kopaszt", "Elmondtad a templomban a házat", "Jártál az őrszobán", "Kérdeztél a rablókról",
"Kővé dermedtél", "A harmadik pap megszökött", "Migafren megölte a harmadik papot".

Simplifications (also listed in the PR / CLAUDE.md):
 * companions are not simulated in combat: Migafren (snow tiger, secs 23/34/102/175/194) and Dorina
   (secs 92/93/119/228) only open their printed branches; in sec 34 the tiger is modelled by letting you
   face two kobolds instead of the whole pack, in secs 194 / 175 the tiger's own fights are a printed result
   (175 is a 1d6 check, 1-5 = the tiger wins). The bone horn (Csontkürt) has four blows: sec 23, then secs 34 / 194
   (a choice that consumes one) and the horn breaks in sec 128;
 * six kobolds fighting four at a time (secs 17 / 208) are four slots with 36 / 36 / 18 / 18 life; the "+2" of one
   of them, the archer's five arrows, the Rejtőzködő's first strike damage doubling, the second highwayman's
   attack from behind in secs 155 / 245's late orc, the guards' +2 from behind, the 3-round limit of sec 69 and the
   priest's head start in sec 294 (a one-round advantage) are text only or folded into one rule;
 * the knight of sec 157 attacks every second round: modelled as halved damage (2-4);
 * the Légy (secs 82 / 286) does not destroy magic items; the vampire's permanent loss is 2 per hit and he also casts;
 * the giant spider (sec 205) makes you roll luck on every hit: a hit kills with a 2d6 = 7 roll (about the same odds);
 * "Jégpajzs" in secs 8 / 31 / 282 is the table's Jégfal (6 VE) and "Krill Pajzsa" (sec 271) costs 4 VE; casting works
   whenever you can pay, there is no activation roll;
 * the dice of sec 69 (three throws at the high priest) is one 1d6 check; sec 263 (door vs sword) is a 50 % check;
 * the magic items named in secs 124 / 234 are the Harci jogar, the Fénygömb, the Aranyhajszál, the Véropál, the
   Ezüstgyűrű and the Gondolatolvasó ital; the hand-over of one (sec 135) is a choice made on arrival;
 * the Óriáserő ital (+5 attack and damage for six rounds), the second silver-for-weapon price of sec 145,
   the potion of luck (drink it now in sec 71, later use is text only), the paid 50 gold of sec 100 and the
   Gyógyital doses are items / text, not separate actions.
"""
from curate_lib import Book, foe

b = Book("a-magus-kuldetese")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Item names ───────────────────────────────────────────────────────────────
VAKHARC, REJTOZES = "Vakharc", "Rejtőzés"
TUNDER, CSAPDA, NYOM = "Tündér nyelv ismerete", "Csapdakeresés", "Nyomolvasás"
HORN = "Csontkürt"
POTION2 = "Gyógyital (2d6)"
POTION_FULL = "Gyógyító ital (teljes)"
BANDAGE = "Kötszer"
OPAL = "Véropál"
HAIR = "Aranyhajszál"
MINDPOT = "Gondolatolvasó ital"
ORB = "Fénygömb"
KEY = "Sámán kulcs"
JOGAR = "Harci jogar"
RING = "Ezüstgyűrű"
GIANT = "Óriáserő ital"
SPEED = "Gyorsító ital"
DORINA = "Éjholló Dorina"
FOLLOWED, TOLD = "Követted a kopaszt", "Elmondtad a templomban a házat"
GUARD, ASKED = "Jártál az őrszobán", "Kérdeztél a rablókról"
PETRI, ESCAPED, KILLED = "Kővé dermedtél", "A harmadik pap megszökött", "Migafren megölte a harmadik papot"
MAGIC = [JOGAR, ORB, HAIR, OPAL, RING, MINDPOT]


def note(name, text):
    return {"item": name, "note": text}


def once(flag, *evs):
    """Events that fire only the first time any section of this group is entered."""
    out = []
    for e in evs:
        e = dict(e)
        e["unless_flag"] = flag
        out.append(e)
    return out + [b.flag(flag)]


# ── Skills ("jártasságok") ───────────────────────────────────────────────────
b.events(1, gain(note(VAKHARC, "Jártasság: harc a látásod nélkül"), note(REJTOZES, "Jártasság: észrevétlenül mozogsz")))
b.events(11, gain(note(TUNDER, "Jártasság: érted a tündér nyelvet")))
b.events(19, gain(note(CSAPDA, "Jártasság: csapdák felismerése")))
b.events(93, gain(note(NYOM, "Jártasság: nyomolvasás"), note(DORINA, "Társad: Éjholló Dorina (22 / 12 / 11, VE 24)")))
b.events(108, gain(note(NYOM, "Jártasság: nyomolvasás")))
b.events(228, gain(note(DORINA, "Társad: Éjholló Dorina (22 / 12 / 11, VE 24)")))
b.requires(112, 201, req=[CSAPDA]); b.requires(112, 49, absent=[CSAPDA])
b.requires(215, 204, req=[TUNDER]); b.requires(215, 229, absent=[TUNDER])
b.requires(148, 188, req=[TUNDER]); b.requires(148, 283, absent=[TUNDER])

# ── Companions ───────────────────────────────────────────────────────────────
for n in (97, 142):
    b.requires(n, 134, req=[DORINA]); b.requires(n, 117, absent=[DORINA])
# Migafren: the bone horn has four blows (sec 23, then 34 / 194 each use one)
b.events(102, gain({"item": HORN, "quantity": 4, "note": "Hófehér csontkürt: négyszer hívhatod Migafrent, a hótigrist"}))
b.events(23, b.use(HORN))
b.choice(102, 23)["requires"] = [HORN]
b.choice(71, 23)["requires"] = [HORN]
for n, t, alt in ((181, 34, 17), (58, 194, 208)):
    b.choice(n, t)["requires"] = [HORN]
    b.choice(n, t)["consume_any"] = [HORN]
    b.choice(n, alt)["keep_open"] = True            # "Ha nem akarod megfújni" stays possible
b.events(128, lose(HORN))
for n, t, alt in ((70, 136, 198), (238, 175, 183)):
    b.requires(n, t, req=[HORN]); b.requires(n, alt, absent=[HORN])
b.events(165, gain(note(KILLED, "Migafren elintézte a harmadik papot")))
b.requires(248, 259, req=[KILLED]); b.requires(248, 281, absent=[KILLED])
b.events(281, gain(note(ESCAPED, "Az egyik pap elmenekült")))
b.requires(233, 241, req=[ESCAPED]); b.requires(233, 264, absent=[ESCAPED])

# ── Story state kept on the Kalandlap ────────────────────────────────────────
b.events(161, gain(note(FOLLOWED, "Követted a kopasz fickót a fogadóból")))
b.requires(45, 234, req=[FOLLOWED]); b.requires(45, 145, absent=[FOLLOWED])
b.requires(296, 276, req=[FOLLOWED]); b.requires(296, 231, absent=[FOLLOWED])
b.events(18, gain(note(TOLD, "Larius templomában elmondtad, milyen házhoz követted a kopaszt")))
b.requires(294, 90, req=[TOLD]); b.requires(294, 257, absent=[TOLD])
b.requires(268, 78, req=[TOLD]); b.requires(268, 54, absent=[TOLD])
b.events(77, gain(note(GUARD, "Beszéltél a városi őrség őrmesterével")))
b.requires(27, 174, req=[GUARD]); b.requires(27, 261, absent=[GUARD])
b.events(223, gain(note(ASKED, "Kérdeztél a koboldoktól a rablókról")))
b.events(100, gain(note(ASKED, "Kérdeztél a koboldoktól a rablókról")), b.gold(-50))
b.requires(126, 197, req=[ASKED]); b.requires(126, 232, absent=[ASKED])
b.events(156, gain(note(PETRI, "A kígyó marása kővé dermesztett")))
b.requires(75, 16, req=[PETRI]); b.requires(75, 119, absent=[PETRI])

# ── Items, money, healing ────────────────────────────────────────────────────
POT_GIFT = [gain({"item": POTION2, "quantity": 2, "note": "2d6 életerőpontot gyógyít"})]
for n in (14, 18):
    b.events(n, *[dict(e, unless_flag="templom_gyogyital") for e in POT_GIFT], b.flag("templom_gyogyital"))
ROOM = [gain({"item": POTION2, "note": "2d6 életerőpontot gyógyít"},
             {"item": GIANT, "note": "Hat körre +5 támadóerő és +5 sebzés (nincs külön gomb, lásd a szöveget)"},
             {"item": JOGAR, "slot": "weapon", "damage": "2-4", "magic": True,
              "note": "Harci jogar, 2-4 sebzés; mágikus védelmű lényeket is megsebez"})]
for n in (20, 216):
    b.events(n, *[dict(e, unless_flag="kis_terem") for e in ROOM], b.flag("kis_terem"))
b.events(30, gain({"item": RING, "use_section": 150,
                   "note": "Ezüstgyűrű, belsejében egy szó. Felhúzáskor lapozz a 150-re"}),
         gain({"item": "Aranypénz", "quantity": 18}, {"item": "Ezüstpénz", "quantity": 30}))
b.events(150, lose(RING), stat("vedettsegi_szint", 5, "a Morgf gyűrű (viselve)", permanent=True))
b.events(44, gain({"item": "Aranypénz", "quantity": 2}))
b.events(43, gain({"item": "Ezüstpénz", "quantity": 5}))
b.events(252, gain(note(KEY, "A sámán nyakából kiszakított kulcs")))
b.events(62, gain(note(ORB, "Kicsi fémgömb: felső felét elfordítva vakító fény; a sötétséget is eloszlatja")))
b.events(80, gain(note(ORB, "Kicsi fémgömb: felső felét elfordítva vakító fény; a sötétséget is eloszlatja")))
b.requires(43, 62, req=[KEY]); b.requires(43, 80, absent=[KEY])
b.requires(272, 149, req=[ORB]); b.requires(272, 182, absent=[ORB])
b.events(71, b.rest_to_base("szerencse"))
b.events(185, gain({"item": POTION_FULL, "note": "Életerődet a maximális értékre állítja vissza"},
                   {"item": BANDAGE, "quantity": 4, "note": "3 életerőpontot gyógyít adagonként"},
                   note(OPAL, "Tűzelementált lehet vele idézni")))
b.events(249, gain({"item": POTION_FULL, "note": "Életerődet a maximális értékre állítja vissza"},
                   {"item": SPEED, "note": "Öt körön át két támadás (fizikális), akár két ellenfélre"},
                   {"item": BANDAGE, "quantity": 4, "note": "3 életerőpontot gyógyít adagonként"},
                   note(OPAL, "Tűzelementált lehet vele idézni")))
b.events(265, gain({"item": POTION2, "note": "2d6 életerőpontot gyógyít"},
                   note(MINDPOT, "Gondolatolvasás: a ketrecbe zárt lény gondolatait kifürkészheted"),
                   note(HAIR, "Aranyhajszál: két szóra kötéllé nő, a másodikra hozzátapad, amire mutatsz"),
                   {"item": "Aranypénz", "quantity": 5}, {"item": "Ezüstpénz", "quantity": 8}))
b.requires(138, 242, req=[HAIR]); b.requires(138, 282, absent=[HAIR])
b.requires(273, 243, req=[MINDPOT])
b.events(243, lose(MINDPOT))
b.events(170, b.use("Fáklya"))
b.events(125, b.rest_to_base("szerencse"), stat("tamadasi_kepesseg", 5, "a korona ereje", permanent=True),
         stat("vedettsegi_szint", 5, "a korona ereje", permanent=True))
b.events(209, lose("Korona"))

# gold / silver costs
b.events(210, b.gold(-2))
b.events(184, b.use("Ezüstpénz", 4))
b.events(222, b.use("Ezüstpénz", 5))
b.events(133, b.gold(-10))
b.events(179, b.gold(-20))

# magic item prices (secs 124 / 234 / 135)
b.choice(234, 124)["requires_any"] = MAGIC
b.choice(234, 106)["requires_absent"] = MAGIC
b.choice(124, 135)["requires_any"] = MAGIC
b.events(135, {"kind": "ITEM_LOSE", "timing": "on_enter", "choose_one_of": MAGIC,
               "prompt": "Melyik varázstárgyadat adod át a fickónak?"})

# ── Spells ───────────────────────────────────────────────────────────────────
b.choice(8, 31)["requires_mp"] = 6
b.events(31, stat("varazserő", -6, "Jégpajzs (Jégfal)"))
b.choice(282, 68)["requires_mp"] = 6
b.choice(282, 267)["requires_mp_lack"] = 6
b.events(68, stat("varazserő", -6, "Jégpajzs (Jégfal)"))
b.choice(271, 104)["requires_mp"] = 4
b.choice(271, 156)["requires_mp_lack"] = 4
b.events(104, stat("varazserő", -4, "Krill Pajzsa"))
b.choice(84, 294)["requires_mp"] = 4
b.choice(84, 69)["requires_mp_lack"] = 4

# ── Life lost outside combat ─────────────────────────────────────────────────
b.events(40, hp(-12, reason="a tűz lángoszlopa"))
b.events(267, hp(formula="-2d6", reason="a láva forrósága"))
b.choice(40, 89)["requires_hp"] = "alive"
b.choice(40, 63)["requires_hp"] = "dead"

# ── Luck tests, dice checks, riddle ──────────────────────────────────────────
b.sec(4)["has_luck_test"] = True
b.sec(205)["has_luck_test"] = False
b.dice(251, "1d6", max_=4, desc="Dobj egy kockával: 1-4 = sikerült kinyitni (212), különben 217.")
b.dice(263, "1d6", max_=3, desc="Az ajtó és a kard közül melyik törik el előbb? 1-3: az ajtó (271), 4-6: a kard (214).")
b.dice(206, "1d6", max_=3, desc="Újabb próbálkozás egy másik fegyverrel: 1-3 az ajtó törik (271), 4-6 a fegyver (9).")
b.sec(206)["choices"].sort(key=lambda c: 0 if c["target"] == 271 else 1)
b.dice(175, "1d6", max_=5, desc="A hótigris győz (165) hacsak nem dobsz 6-ot (128).")
b.dice(69, "1d6", max_=5, desc="Eltalálod-e a főpapot a három dobásból? 1-5: igen (294), 6: nem (268).")
b.riddle(116, "GÖDÖR", 129)
b.sec(116)["puzzle_offset"] = 100

# ── Foes ─────────────────────────────────────────────────────────────────────
KOB = [foe("Kobold (két harcos)", 36, 9, 12, "1-6"), foe("Kobold (két harcos) ", 36, 9, 12, "1-6"),
       foe("Kobold", 18, 9, 12, "1-6"), foe("Kobold ", 18, 9, 12, "1-6")]
b.set_enemies(17, *KOB)
b.set_enemies(34, foe("Kobold", 18, 9, 12, "1-6"), foe("Kobold ", 18, 9, 12, "1-6"))
b.set_enemies(60, foe("Kobold", 18, 9, 12, "1-6"), foe("Kobold ", 18, 9, 12, "1-6"))
b.set_enemies(208, foe("Sámán", 16, 9, 11, "1-6"), *KOB)
RA, IJ = foe("Rejtőzködő alak", 17, 8, 12, "1-6"), foe("Íjász", 16, 9, 11, "1-6")
for n in (25, 91, 191):
    b.set_enemies(n, RA, IJ)
b.set_enemies(48, foe("Útonálló", 20, 20, 12, "2-7"), foe("Útonálló (hátulról)", 20, 22, 12, "6-11"))
b.set_enemies(288, foe("Útonálló", 20, 20, 12, "2-7"), foe("Útonálló (hátulról)", 20, 22, 12, "4-9"))
b.set_enemies(81, foe("Vámpír", 22, 13, 14, "2"))
b.set_enemies(82, foe("Elementál", 26, 14, 10, "3-9"), foe("Légy", 11, 12, 15, "1-6"))
b.set_enemies(275, foe("Elementál", 26, 14, 10, "3-9"))
b.set_enemies(286, foe("Légy", 11, 12, 15, "1-6"))
b.set_enemies(94, foe("Kopasz fickó", 19, 11, 11, "1-6"), foe("Társ", 15, 10, 10, "1-6"), foe("Társ ", 15, 10, 10, "1-6"))
b.set_enemies(196, foe("Éjholló Dorina", 22, 12, 11, "1-6"))
for n in (118, 182, 198):
    b.set_enemies(n, foe("Csáp", 10, 13, 10, "0"))
b.set_enemies(139, foe("Első pap", 19, 11, 12, "1-6"), foe("Második pap", 19, 11, 12, "1-6"))
b.set_enemies(183, foe("Első pap", 19, 11, 12, "1-6"), foe("Második pap", 19, 11, 12, "1-6"))
b.set_enemies(147, foe("Őr", 18, 13, 12, "1-6"))
b.set_enemies(155, *[foe(f"Őr {i}", 20, 12, 12, "1-6") for i in (1, 2, 3, 4)])
b.set_enemies(157, foe("Lovag", 25, 16, 17, "2-4"))
b.set_enemies(158, *[foe(f"Pap {i}", 16, 9, 10, "1-6") for i in (1, 2, 3, 4)])
for n in (166, 230):
    b.set_enemies(n, foe("Troll", 18, 14, 12, "1-6"))
b.set_enemies(205, foe("Óriáspók", 11, 9, 14, "1-3"))
b.set_enemies(211, foe("Fekete köpenyes alak", 21, 13, 11, "1-6"))
b.set_enemies(245, foe("Fogadós", 15, 11, 9, "1-3"), foe("Ork", 22, 13, 12, "1-6"))
b.set_enemies(253, foe("Zsoldos", 20, 13, 14, "2-7"))
b.set_enemies(284, foe("Halállovag", 32, 18, 18, "5-10"))
b.sec(175)["has_combat"] = False
b.sec(175)["enemies"] = []

b.events(25, combat({"type": "enemy_first_round"}))
b.events(191, combat({"type": "first_round_bonus", "target": "Rejtőzködő alak", "roll": 4, "damage_mult": 2}))
b.events(48, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": -1}, "reason": "A harag erőt ad (+1 támadóerő)"}))
b.events(288, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2}, "reason": "A háló zavar a harcban"}))
b.events(81, combat({"type": "permanent_damage"}, {"type": "enemy_magic", "mp": 16, "target": "Vámpír"}))
b.events(94, combat({"type": "player_first_round"}))
b.events(196, combat({"type": "enemy_magic", "mp": 24, "target": "Éjholló Dorina"}))
for n in (118, 182, 198):
    b.events(n, combat({"type": "consecutive_hits_to_lose", "count": 2}))
b.events(139, combat({"type": "enemy_first_round"},
                     {"type": "enemy_magic", "mp": 19, "target": "Első pap"},
                     {"type": "enemy_magic", "mp": 19, "target": "Második pap"}))
b.events(183, combat({"type": "player_first_round"},
                     {"type": "enemy_magic", "mp": 19, "target": "Első pap"},
                     {"type": "enemy_magic", "mp": 19, "target": "Második pap"}))
b.events(147, combat({"type": "player_first_round"}))
b.events(208, combat({"type": "enemy_magic", "mp": 14, "target": "Sámán"}))
for n in (166, 230):
    b.events(n, combat({"type": "enemy_regenerate", "amount": 1}, {"type": "multi_attack", "count": 2},
                       {"type": "attack_damages", "list": ["1-6", "1-6"]}))
b.events(205, combat({"type": "death_roll", "total": 7}))
b.events(211, combat({"type": "enemy_first_round"}))
b.events(245, combat({"type": "multi_attack", "count": 2, "target": "Fogadós"}))
b.events(253, combat({"type": "player_first_round"}))
b.events(284, combat({"type": "enemy_magic", "mp": 30, "target": "Halállovag"}))

# defeat link of each combat (secs where being beaten is not the end: survive_defeat)
LOSE = {17: 28, 34: 28, 60: 28, 208: 28, 25: 250, 91: 250, 191: 250, 48: 152, 288: 152, 81: 12, 82: 269, 275: 269,
        94: 203, 196: 219, 118: 254, 182: 254, 198: 254, 139: 65, 183: 65, 147: 285, 155: 277, 157: 36, 158: 290,
        166: 22, 230: 22, 205: 7, 211: 218, 245: 297, 253: 289, 284: 168}
SURVIVE = {94, 196}
for n, t in LOSE.items():
    c = b.choice(n, t)
    if n in SURVIVE:
        c["survive_defeat"] = 1
    else:
        c["defeat"] = True
b.choice(286, 237)["requires_absent"] = MAGIC

# ── Endings ──────────────────────────────────────────────────────────────────
b.sec(230)["repeat_combat"] = True   # the printed text brings the foe back ("újra küzdened kell" / "megint")
b.sec(300)["is_ending"] = True

b.save()
