"""
13_curate_halalvadasz.py

Hand-curated game data for "Halálvadász" (Harcos Képzelet #40). Run AFTER
10_apply_rescan.py has rebuilt text / choices / enemies from the transcript:

    python pipeline/10_apply_rescan.py halalvadasz transcript.txt --apply
    python pipeline/13_curate_halalvadasz.py
    python pipeline/generate_section_map.py halalvadasz

Safe to re-run. Simplifications (listed in the PR): the Borostyángyík's spell
reflection (1-3 on a d6), "Zvarabdra always starts the round", the sequential
charpix / lizardman fights (they are fought as one multi-foe combat) are not
simulated exactly.
"""
import json
from curate_lib import Book, ROOT, foe

b = Book("halalvadasz")
hp, stat, gain, lose, use, day, combat = b.hp, b.stat, b.gain, b.lose, b.use, b.day, b.combat

# ── Starting equipment (prologue): printed kit + the Green Cloaks' gifts ─────
rules_path = ROOT / "books" / "halalvadasz" / "rules.json"
rules = json.loads(rules_path.read_text(encoding="utf-8"))
# always start from the printed standard kit (same rules as Megmérgezve) so re-running does not duplicate items
base = json.loads((ROOT / "books" / "megmergezve" / "rules.json").read_text(encoding="utf-8"))
kit = [i for i in base["starting_equipment"] if i["item"] != "Kard"]
kit += [
    {"item": "Kard", "note": "3-18 veszteséget okoz", "slot": "weapon", "damage": "3-18"},
    {"item": "Nyaklánc", "note": "Mágikus: a mocsár felszínén úgy haladhatsz, mintha földön járnál"},
    {"item": "Homlokpánt", "note": "Mágikus: víz alatti lélegzés, egyhuzamban legfeljebb három órán át"},
    {"item": "Csuklóvédő", "quantity": 2, "note": "Mágikus: töltetenként egyszer gyíkember külsőt adhat néhány percre (2 töltet)"},
    {"item": "Gyógyital (4d6)", "note": "4d6 életerőpontot gyógyít"},
    {"item": "Könnyű vért", "note": "+5 védettségi szint", "slot": "armor", "stat_bonus": {"vedettsegi_szint": 5}},
    {"item": "Szarvas sisak", "note": "Mágikus: +4 védettségi szint, +3 támadási képesség, +10 varázserő",
     "stat_bonus": {"vedettsegi_szint": 4, "tamadasi_kepesseg": 3, "varazserő": 10}},
]
rules["starting_equipment"] = kit
rules_path.write_text(json.dumps(rules, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# ── Link repairs for printed links the generic parser can't read ─────────────
b.add_choice(179, "Ha követed,", 135, index=0)      # printed in parentheses
b.add_choice(115, "Ha még szétnézel idelent,", 246)  # printed with a stray "!!"

# ── Riddles (rules.puzzle_key: letter values summed → section number) ────────
b.riddle(32, "tükör", 272)     # TÜKÖR: 24+34+12+29+25 = 124
b.riddle(89, "yvgron", 240)    # Y+V (assath) + G+R+O+N (gron): 21+9+11+25+17+32 = 115

# ── Days and food ────────────────────────────────────────────────────────────
for n in (3, 179):
    b.events(n, use("Étel és ital"), day())

# ── Life lost outside combat ─────────────────────────────────────────────────
for n, loss, why in ((48, -1, "a lándzsa horzsol"), (153, -12, "dárdák"), (159, -6, "acéltüske"),
                     (186, -15, "a lándzsa"), (157, -8, "a szarvas gyík"), (265, -15, "a fogak"),
                     (282, -3, "esés"), (288, -11, "forró iszap"), (41, -5, "a lándzsa kihúzása")):
    b.events(n, hp(loss, reason=why))
b.events(196, hp(formula="-2d6", reason="a beáramló víz"))
b.events(232, hp(formula="-3d6", reason="esés"))
b.events(264, hp(formula="-6d6", reason="a pengék"))
b.events(166, stat("eletero", reason="a szörny elszívta az életerődet", permanent=True, fraction=-0.5))
b.events(104, b.rest_to_base("szerencse"))
b.events(175, *[stat(k, reason="az oltár áldása", permanent=True, formula="1d6")
                for k in ("eletero", "tamadasi_kepesseg", "vedettsegi_szint", "varazserő")])

# ── Items ────────────────────────────────────────────────────────────────────
BELT = {"item": "Charpix-lovas öve", "note": "+5 támadóerő, amíg viseled", "stat_bonus": {"tamadasi_kepesseg": 5}}
SCALE = {"item": "Pikkelyes alkarvédő", "note": "+10 védettségi szint", "stat_bonus": {"vedettsegi_szint": 10}}
for n in (39, 50, 113):
    b.events(n, gain(BELT))
for n in (68, 169):
    b.events(n, gain(BELT, SCALE))
for n in (136, 191, 203):
    b.events(n, gain(SCALE))
b.events(142, gain({"item": "Megszentelt medalion", "note": "A halott gilf nyakából, mágikus ezüstlap"}))
b.events(12, lose("Megszentelt medalion"))
b.events(223, gain({"item": "Gyíkember tőre", "note": "A nyelében tekercs: Yvassath gron svaaasth", "damage": "1-6"}))
b.events(266, gain({"item": "Agyagtőr", "note": "A gyíkemberek szószólójának agyagtőre"}))
b.events(175, lose("Agyagtőr"))
b.requires(75, 12, req=["Megszentelt medalion"])
b.requires(75, 215, absent=["Megszentelt medalion"])
b.requires(111, 175, req=["Agyagtőr"])
b.requires(111, 60, absent=["Agyagtőr"])

# The wristguard has two charges (item quantity)
for n in (5, 206, 247, 163, 294):
    b.events(n, use("Csuklóvédő"))
for n, t in ((25, 247), (156, 247), (176, 5), (76, 163), (79, 294)):
    b.requires(n, t, req=["Csuklóvédő"])
b.requires(76, 192, absent=["Csuklóvédő"])

# Sec 263: every magical item and the sword are handed over
b.events(263, lose("Nyaklánc", "Homlokpánt", "Csuklóvédő", "Szarvas sisak", "Kard"),
         gain({"item": "Puszta kéz", "note": "Fegyver nélkül 1 életerőpontot sebzel", "slot": "weapon", "damage": "1-1"}))

# ── Dice checks ──────────────────────────────────────────────────────────────
b.dice(109, "1d6", threshold=2, desc="Mássz fel a fatörzsön! Egyes dobás esetén leesel.")
b.dice(120, "1d6", threshold=6, desc="Dobj egy kockával: hatosnál az utolsó pillanatban lebuksz a lándzsa elől.")
b.dice(181, "1d6", parity="even", desc="Dobj egy kockával! Páros szám esetén az üldözők elszakadnak egymástól.")
b.dice(279, "1d6", threshold=6, desc="Dobj egy kockával! Hatosnál nem engeded el a manót, egyébként kicsúszik a kezedből.")
b.race(207, "Dobj magadnak, aztán a gólemnek! A gólem 5 méterre van mögötted; a harminc lépést a kapuig kell megtenned.",
       target=30, gap=5)

# ── Foes the generic stat-block parser cannot read ───────────────────────────
CHARPIX = foe("Charpix", 55, 30, 11, "7-12")
RIDER = foe("Charpix lovasa", 19, 20, 18, "1-6")
LIZARD = foe("Gyíkember", 22, 14, 20, "1-6")
for n in (165, 203, 259):
    b.set_enemies(n, CHARPIX, RIDER)
for n in (41, 138, 253):
    b.set_enemies(n, CHARPIX, RIDER, LIZARD)
for n in (205, 251):
    b.set_enemies(n, foe("Pszionata nő", 22, 0, 19, "0-0"))
    b.events(n, combat({"type": "mental_drain", "target": "Pszionata nő"}, {"type": "no_magic"}))

# Flat damage the printed blocks give as a single number
for n, name, dmg in ((118, "Borostyángyík", "6-6"), (121, "Borostyángyík", "6-6"), (187, "Borostyángyík", "6-6"),
                     (200, "Borostyángyík", "6-6"), (236, "Borostyángyík", "6-6"), (238, "Patkánysáska", "6-6"),
                     (227, "Óriáspatkány", "2-2")):
    for e in b.sec(n)["enemies"]:
        if e["name"] == name:
            e["damage"] = dmg

# ── Combat special rules ─────────────────────────────────────────────────────
for n in (19, 132, 152, 241):
    b.events(n, combat({"type": "no_magic"}))          # the swamp horror is immune to magic
for n in (121, 200, 224):
    b.events(n, combat({"type": "enemy_first_round"}))  # printed: the foe wins the first initiative
b.events(253, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 10, "vedettsegi_szint": 10},
                       "reason": "a lándzsa a sebedben"}))
b.events(15, combat({"type": "enemy_magic", "mp": 18, "target": "Démon"}))
b.events(105, combat({"type": "enemy_magic", "mp": 33, "target": "Démonfatty"}))
b.events(224, combat({"type": "enemy_magic", "mp": 20, "target": "Zvarabdra"}))
b.events(195, combat({"type": "enemy_magic", "mp": 29, "target": "Idegen férfi"}))

b.save()
