"""
18_curate_a_jegmezo_harcosa.py

Hand-curated game data for "A jégmező harcosa" (Harcos Képzelet #38, William McGregor, Cherubion 2000).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py a-jegmezo-harcosa transcript.txt --apply
    python pipeline/18_curate_a_jegmezo_harcosa.py
    python pipeline/16_audit_rules.py
    python pipeline/generate_section_map.py a-jegmezo-harcosa

Safe to re-run. The book has no riddles. Damage ranges such as "3-18" are the book's "Sebzési értékek
táblázata" entries (3-18 = d6*3, 2-12 = d6*2, 3-8 = d6+2, 2-4 = d6/2+1), so life losses use those formulas.

Simplifications (also listed in the PR / CLAUDE.md):
 * history branches ("ha már jártál ott") that are not about an item stay as two open choices;
 * Kargor's healing potion, the demon wolf's TK-2 bite, the Smaragd piton's poison (folded into 2-7 damage),
   the owl-tribe chief's spell in sec 140, the two free arrows of secs 124/258, the giants of sec 58 who attack
   one at a time, and the breastplate's ice blast (secs 42/106) are not simulated;
 * secs 215 / 124 / 258 / 264: the foes must all be beaten (the book lets the fight end earlier / has four
   warriors fighting two at a time, here two slots with the HP of two warriors each);
 * the Szellem (secs 157 / 246) takes 1 life per hit instead of a random permanent stat point;
 * sec 233's three crossbow shots are one fixed 3d6+3 loss, the falls of sec 248 only cost life on the first visit;
 * gold rolled with 5d6 is given as 17 (the average); the luck potion (sec 262) has no action in the engine.
"""
from curate_lib import Book, foe

b = Book("a-jegmezo-harcosa")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Item names ───────────────────────────────────────────────────────────────
STAFF = "Csontbot (zafír nélkül)"
STAFF_FULL = "Csontbot (zafírral)"
MAP = "Térkép"
RING_FIRE = "Tűz gyűrűje"
RING_GUARD = "Védelem gyűrűje"
TIP = "A sámán tanácsa"
CUBS = "Medvebocsok"
BEAK = "Bagolycsőr"
HORNS = ["Óriások csontkürtje", "Óriások főpapjának sípja", "Baglyok kürtje"]
GEM = "Drágakő"

# ── The bone staff and the sapphire ──────────────────────────────────────────
STAFF_ITEM = {"name": STAFF, "note": "Vörös csontbot, az egyik végén kék drágakő foglalata üres. A szelleme a hajón lakott"}
FULL_ITEM = {"name": STAFF_FULL, "note": "A zafír a helyén: az ősmágusok varázstárgya, a szelleme teleportálni tud vele"}
for n in (13, 73):
    b.events(n, gain(STAFF_ITEM))
b.events(120, b.flag("szellem_megolve"))
for n in (80, 114, 296):
    b.events(n, lose(STAFF), gain(FULL_ITEM))
# "Ha nálad van a bot" branches
for n in (38, 107, 209):
    b.requires(n, 128, req=[STAFF])
    b.requires(n, 195, absent=[STAFF])
for n in (90, 242):
    b.requires(n, 167, req=[STAFF])
    b.requires(n, 12, absent=[STAFF])
for n in (148, 234, 297):
    b.requires(n, 62, req=[STAFF])
    b.requires(n, 201, absent=[STAFF])
b.requires(281, 72, req=[STAFF])

# ── Map, horns, cubs, beak, the shaman's advice ──────────────────────────────
b.events(98, b.gold(6), gain({"name": MAP, "note": "A királyság térképe: két fekete kereszt a Jégóriások és a Szürke Baglyok földjén"}))
b.events(149, b.gold(20), gain({"name": MAP, "note": "A királyság térképe: két fekete kereszt a Jégóriások és a Szürke Baglyok földjén"}))
for n in (17, 69, 71):
    b.requires(n, 65, req=[MAP])
    b.requires(n, 193, absent=[MAP])
for n in (60, 102, 235, 289):
    b.events(n, gain({"name": HORNS[0], "note": "Ha megfújod, segítségedre sietnek az óriások"}))
b.events(189, gain({"name": HORNS[1], "note": "Ha megfújod, segítségedre sietnek az óriások"}))
b.events(160, gain({"name": HORNS[2], "note": "Ha megfújod, a Szürke Baglyok segítségedre sietnek"}))
b.choice(161, 300)["requires_any"] = HORNS
b.requires(161, 188, absent=HORNS)
b.events(155, gain({"name": CUBS, "note": "Két kicsiny jegesmedve-bocs"}))
b.events(265, lose(CUBS))
b.requires(189, 115, req=[CUBS])
b.events(259, {**gain({"name": BEAK, "note": "A legyőzött óriás bagoly csőre, bizonyíték a Baglyok főnökének"}), "optional": True})
b.requires(259, 291, req=[BEAK])
b.requires(259, 40, absent=[BEAK])
b.events(158, gain({"name": TIP, "note": "Tudod, hogyan hatástalaníthatók a Jégtorony csapdái"}))
b.requires(89, 199, req=[TIP])
b.requires(89, 166, absent=[TIP])

# ── Armour, weapon, rings, loot ──────────────────────────────────────────────
PLATE = {"name": "Fagydémon mellvért", "slot": "armor", "stat_bonus": {"vedettsegi_szint": 3},
         "note": "Védettségi szint +3. A benne lakó fagydémon jégcsóvát is lőhetne (2-7, naponta háromszor): ezt a játék nem szimulálja"}
AXE = {"name": "Mágikus csatabárd", "stat_bonus": {"tamadasi_kepesseg": 4}, "note": "Kétkezes csatabárd, könnyebb, mint a régi: támadó képesség +4"}
b.events(42, gain(PLATE))
b.events(84, gain(AXE))
b.events(106, gain(PLATE), gain(AXE))
FIRE = {"name": RING_FIRE, "slot": "ring", "no_auto_equip": True, "note": "A tűz szimbólumával: megvéd a forró víztől"}
b.events(262, gain(FIRE),
         gain({"name": "Gyógyital", "note": "2d6 életerőpontot gyógyít"}),
         gain({"name": "Szerencseital", "note": "1-6 szerencsepontot ad vissza (a játék nem kezeli)"}))
for n, yes, no in [(52, 179, 91), (272, 179, 91), (197, 170, 45)]:
    a, z = b.choice(n, yes), b.choice(n, no)
    a.pop("requires", None); z.pop("requires_absent", None)
    a["requires_equipped"] = [RING_FIRE]; z["requires_unequipped"] = [RING_FIRE]; z["keep_open"] = True
b.events(64, gain({"name": RING_GUARD, "slot": "ring", "damage_reduction": 2,
                   "note": "Minden sebzésből 2 pontot levonhatsz, amíg viseled"}))
b.events(92, gain({"name": "Gyógykenőcs", "note": "2d6 életerőpontot gyógyít"}))
for n in (154, 276, 261):
    b.events(n, gain({"name": GEM, "quantity": 3, "note": "Értékes drágakő"}), b.gold(17))
b.events(156, b.rest_to_base("eletero", "varazserő"))

# ── Life lost outside combat (the book's table: 3-18 = d6*3, 2-12 = d6*2 ...) ─
for n, f, why in ((3, "-d6*3", "a sárkány jégcsóvája"), (26, "-d6*3", "a kis sárkány jégcsóvája"),
                  (55, "-d6*3", "a boszorkány tüze"), (45, "-d6+2", "forró víz"),
                  (166, "-d6*2", "a jégcsóva"), (179, "-d6/2+1", "becsapódás a tóba"),
                  (153, "-d6*2", "a kövek összevagdosnak"), (282, "-d6*2", "esés"),
                  (233, "-3d6+3", "a számszeríjak nyilai (három lövés)"), (248, "-d6/2+1", "újabb esés a tóba")):
    b.events(n, hp(formula=f, reason=why))
for n, alive, dead in ((3, 204, 30), (26, 110, 30), (166, 43, 82), (153, 97, 129), (282, 100, 245), (233, 162, 51)):
    b.choice(n, alive)["requires_hp"] = "alive"
    b.choice(n, dead)["requires_hp"] = "dead"

# ── Dice ─────────────────────────────────────────────────────────────────────
b.dice(83, "4d6-4d6", threshold=1,
       desc="Dobj négy kockával kétszer: ha az első összeg a nagyobb, megmenekülsz (264), ha a második, leráztad őket (46).")
b.choice(83, 264)  # sanity: success first

# ── Foes ─────────────────────────────────────────────────────────────────────
W1, W2 = (23, 16, 15, "2-7"), (22, 15, 16, "1-6")
for n in (5, 210, 215, 286):
    b.set_enemies(n, foe("Első harcos", *W1), foe("Második harcos", *W2))
b.set_enemies(75, foe("Második harcos", *W2))
b.set_enemies(9, foe("Kétfejű óriás", 30, 15, 16, "2-7"))
b.set_enemies(34, foe("Bajnok", 27, 16, 16, "2-7"))
b.set_enemies(54, foe("Prémruhás harcos", 23, 16, 15, "2-7"))
b.set_enemies(58, foe("Első óriás", 27, 13, 14, "3-9"), foe("Második óriás", 27, 13, 14, "3-9"))
b.set_enemies(59, foe("Óriás Ettrik", 32, 13, 12, "2-12"))
for n in (70, 279):
    b.set_enemies(n, foe("Smaragd piton", 25, 13, 17, "2-7"))
b.set_enemies(96, foe("Jéggólem", 30, 15, 14, "3-8"))
b.set_enemies(97, foe("Kígyómágus", 30, 8, 14, "1-3"))
for n in (110, 288):
    b.set_enemies(n, foe("Jégsárkány", 40, 15, 17, "1-2"))
b.set_enemies(123, foe("Démonfarkas", 26, 16, 17, "1-6"))
for n in (124, 258, 264):          # four warriors, two at a time: two slots with two warriors' HP each
    b.set_enemies(n, foe("Harcosok I.", 46, 14, 13, "1-6"), foe("Harcosok II.", 46, 14, 13, "1-6"))
b.set_enemies(125, foe("Sámán", 22, 10, 16, "2-4"))
for n in (134, 196, 270):
    b.set_enemies(n, foe("Óriás", 30, 10, 9, "3-9"))
b.set_enemies(140, foe("Első harcos", 23, 15, 14, "2-7"), foe("Második harcos", 23, 15, 14, "2-7"))
b.set_enemies(150, foe("Madárember", 30, 17, 16, "1-6"))
for n in (157, 246):
    b.set_enemies(n, foe("Szellem", 28, 16, 14, "1-1"))
b.set_enemies(163, foe("Kargor Del Monr", 25, 19, 20, "2-7"))
b.set_enemies(185, foe("Óriás ősmadár", 27, 16, 12, "2-12"))
b.set_enemies(216, foe("Első kardfogú párduc", 25, 15, 16, "1-6"), foe("Második kardfogú párduc", 25, 15, 16, "1-6"))
b.set_enemies(285, foe("Óriás bagoly", 28, 16, 12, "1-2"))

# ── Combat special rules ─────────────────────────────────────────────────────
b.events(9, combat({"type": "multi_attack", "count": 2, "target": "Kétfejű óriás"}))
b.events(34, combat({"type": "multi_attack", "count": 2, "target": "Bajnok"}))
b.events(75, combat({"type": "skip_first_round"}))
b.events(286, combat({"type": "skip_first_round"}))
b.events(96, combat({"type": "enemy_regenerate", "amount": 2, "target": "Jéggólem"}))
b.events(97, combat({"type": "enemy_magic", "mp": 27, "target": "Kígyómágus"}),
         combat({"type": "player_pre_damage", "formula": "d6+3", "reason": "a vörös szikra a mágus szeméből"}))
for n in (110, 288):
    b.events(n, combat({"type": "multi_attack", "count": 3, "target": "Jégsárkány"},
                       {"type": "attack_damages", "list": ["1-2", "1-2", "1-6"], "target": "Jégsárkány"}))
b.events(288, combat({"type": "player_pre_damage", "formula": "d6*3", "reason": "a jégsárkány jégcsóvája"}))
b.events(285, combat({"type": "multi_attack", "count": 3, "target": "Óriás bagoly"},
                     {"type": "attack_damages", "list": ["1-2", "1-2", "1-6"], "target": "Óriás bagoly"}))
b.events(125, combat({"type": "enemy_magic", "mp": 29, "target": "Sámán"},
                     {"type": "player_damage_penalty", "amount": 2}))
b.events(150, combat({"type": "multi_attack", "count": 2, "target": "Madárember"},
                     {"type": "enemy_magic", "mp": 23, "rounds": "even", "target": "Madárember"}))
b.events(185, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2},
                      "reason": "A jelenlegi fegyveredet nem szoktad meg"}))

# ── Defeat routes ────────────────────────────────────────────────────────────
# lose target per combat section; SURVIVE = the printed defeat is not death (captured, rescued, spared)
LOSE = {5: 22, 9: 102, 34: 145, 54: 256, 58: 86, 59: 198, 70: 104, 75: 27, 96: 53, 97: 135, 110: 30, 123: 260,
        124: 14, 125: 57, 134: 47, 140: 32, 150: 99, 157: 109, 163: 229, 185: 209, 196: 47, 210: 22, 215: 22,
        216: 24, 246: 109, 258: 14, 264: 137, 270: 47, 279: 104, 285: 77, 286: 22, 288: 30}
SURVIVE = {9, 34, 54, 185, 216, 264}
for n, t in LOSE.items():
    c = b.choice(n, t)
    if n in SURVIVE:
        c["survive_defeat"] = 1
    else:
        c["defeat"] = True

b.sec(5)["repeat_combat"] = True   # the printed text brings the foe back ("újra küzdened kell" / "megint")
b.add_choice(48, "Ha megpróbálod kinyitni,", 279, index=0)
b.add_choice(100, "Ha megpróbálod kinyitni,", 208)
b.save()
