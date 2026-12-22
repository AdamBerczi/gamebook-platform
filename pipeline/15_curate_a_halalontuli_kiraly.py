"""
15_curate_a_halalontuli_kiraly.py

Hand-curated game data for "A Halálontúli Király" (Harcos Képzelet #44). Run AFTER
10_apply_rescan.py has rebuilt text / choices / enemies from the transcript:

    python pipeline/10_apply_rescan.py a-halalontuli-kiraly transcript.txt --apply
    python pipeline/15_curate_a_halalontuli_kiraly.py
    python pipeline/generate_section_map.py a-halalontuli-kiraly

Safe to re-run. Differences from the other two books: the prologue raises the
base rolls (ÉP +3d6, TK +2d6+6, VS +1d6+10, VE +1d6+10), a special armour absorbs
2 points of every physical wound, and the sword does 2-12. Simplifications (listed
in the PR): the armour does not absorb spell damage; the sword's "re-roll on a six"
and the optional luck re-roll of the prologue are not simulated; the giant spiders'
2 permanent points per bite, the exploding magic items (secs 6, 35, 59, 132, 157,
178, 298), the gem recharging costs (secs 29, 73, 142, 146, 198), the green nut's
free choice of stat and the +2 of the luck test in sec 150 are text only.
"""
import json
from curate_lib import Book, ROOT, foe

b = Book("a-halalontuli-kiraly")
hp, stat, gain, lose, use, combat = b.hp, b.stat, b.gain, b.lose, b.use, b.combat

# ── Starting equipment: the sword is 2-12 ────────────────────────────────────
rules_path = ROOT / "books" / "a-halalontuli-kiraly" / "rules.json"
rules = json.loads(rules_path.read_text(encoding="utf-8"))
base = json.loads((ROOT / "books" / "megmergezve" / "rules.json").read_text(encoding="utf-8"))
rules["starting_equipment"] = base["starting_equipment"]
for it in rules["starting_equipment"]:
    if it["item"] == "Kard":
        it.update({"note": "2-12 veszteséget okoz (hatosnál újradobható, lásd az Előzményeket)", "damage": "2-12"})
rules_path.write_text(json.dumps(rules, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# ── Prologue: raised base values and the special armour ─────────────────────
b.events(1,
         stat("eletero", reason="az Ordinis beavatottjaként", permanent=True, formula="3d6"),
         stat("tamadasi_kepesseg", reason="az Ordinis beavatottjaként", permanent=True, formula="2d6+6"),
         stat("vedettsegi_szint", reason="az Ordinis beavatottjaként", permanent=True, formula="1d6+10"),
         stat("varazserő", reason="az Ordinis beavatottjaként", permanent=True, formula="1d6+10"),
         gain({"item": "Különleges páncél", "note": "Minden téged ért sebzésből 2 pontot elnyel",
               "slot": "armor", "damage_reduction": 2, "magic_damage_reduction": 2}))

# ── Link repairs for printed links the generic parser can't read ─────────────
b.add_choice(289, "Belépsz a kapun,", 204)

# ── Riddles (rules.puzzle_key) ───────────────────────────────────────────────
b.sec(3)["puzzle_fail_target"] = None
b.riddle(3, "harbdorae", 0)
b.riddle(77, "harbdorae", 0)       # HARB DORAE: 26+10+25+3 + 6+17+25+10+31 = 153
b.riddle(299, "hold", 4)           # HOLD: 26+17+23+6 = 72
for n in (3, 77):
    b.sec(n).pop("puzzle_fail_target", None)

# ── Dice checks printed in the text ──────────────────────────────────────────
b.dice(37, "3d6", threshold=14, desc="Dobj három kockával! Ha az összeg nagyobb 13-nál, sikerül az ugrás.")
for n in (50, 116):
    b.dice(n, "5d6", threshold=21, desc="Dobj ötször a kockával! Ha az összeg nagyobb 20-nál, leráztad az üldözőidet.")
b.dice(104, "6d6", threshold=25, desc="Dobj hatszor a kockával! Ha az összeg nagyobb 24-nél, sikerül.")
b.dice(253, "3d6", threshold=13, desc="Dobj három kockával! Ha az összeg több 12-nél, a drágakő összetörik.")
for n in (71, 264):
    b.dice(n, "1d6", parity="even", desc="Dobj egy kockával! Páros: legyűrted a viszketést. Páratlan: elengedted a kapaszkodót.")
b.events(104, stat("szerencse", -1, "a Szerencse Istene megadta a második esélyt", permanent=True))
b.race(167, "A híd mögötted semmivé válik: 4 méter előnyöd van, körönként 3 méter tűnik el, 30 métert kell megtenned.",
       escaped_idx=0, target=30, lead=4, fall_rate=3)

# ── Life lost / stats changed outside combat ─────────────────────────────────
for n, f, why in ((34, "-1d6", "esés"), (48, "-2d6", "esés"), (215, "-3d6", "esés"), (89, "-3d6", "a papír elég"),
                  (164, "-3d6", "a papír elég"), (100, "-3d6", "szilánkok"), (267, "-3d6", "szilánkok"),
                  (119, "-2d6", "felrobbanó varázstárgy"), (160, "-2d6", "esés"), (231, "-2d6", "esés"),
                  (200, "-1d6", "esés"), (236, "-1d6+4", "esés"), (244, "-1d6+2", "esés")):
    b.events(n, hp(formula=f, reason=why))
b.events(97, hp(formula="-1d6", reason="zuhanás"), hp(formula="-3d6", reason="acélnyársak"))
b.events(197, *[stat(k, -2, "a fagyos átok", permanent=True)
                for k in ("eletero", "tamadasi_kepesseg", "vedettsegi_szint", "varazserő", "szerencse")])
b.events(293, stat("tamadasi_kepesseg", -3, "a kimerültség"), stat("vedettsegi_szint", -3, "a kimerültség"))
b.events(123, b.rest_to_base("szerencse"))
# The magic puddle: d6 less attack but as much spell power, d6 less defence but as much life
for n in (179, 201):
    b.events(n, stat("tamadasi_kepesseg", reason="a mágikus tócsa", permanent=True, formula="-1d6",
                     mirror_stat="varazserő", mirror_sign=-1),
             stat("vedettsegi_szint", reason="a mágikus tócsa", permanent=True, formula="-1d6",
                  mirror_stat="eletero", mirror_sign=-1))

# ── Items ────────────────────────────────────────────────────────────────────
b.events(72, gain({"item": "Gyógyital (teljes)", "note": "Életerődet a maximális értékre állítja vissza"},
                  {"item": "Védő karpánt", "note": "+5 védettségi szint", "stat_bonus": {"vedettsegi_szint": 5}},
                  {"item": "Zöld dió", "note": "Megeszed: egy általad választott főértéked maradandóan +4 (a választást a Kalandlapon kell elvégezni)"}))
b.events(192, gain({"item": "Tűzálló nyaklánc", "note": "Védelem a tűz ellen, még a mágikus tűz ellen is"}))
b.events(49, lose("Különleges páncél", "Védő karpánt", "Gyógyital (teljes)", "Zöld dió", "Tűzálló nyaklánc"))

# ── Foes (the stat-block parser misses damage and multi-foe blocks) ──────────
SK = lambda n: foe(n, 18, 20, 20, "1-6")
b.set_enemies(136, *[SK(f"Lebegő koponya {i}") for i in range(1, 7)])
b.set_enemies(292, foe("Első ikerpenge", 25, 30, 35, "1-6"), foe("Második ikerpenge", 25, 30, 35, "1-6"))

def dmg(n, name, value):
    for e in b.sec(n)["enemies"]:
        if e["name"] == name:
            e["damage"] = value

for n in (15, 62):
    dmg(n, "Tükörszörny", "3-18")
for n in (31, 45, 83, 245, 261, 278, 283):
    dmg(n, "Kóbor zabáló", "6-14")
dmg(32, "Első óriáspók", "2-7")
dmg(32, "Második óriáspók", "3-8")
for n in (69, 75):
    dmg(n, "Agyaras óriás", "3-18")
dmg(105, "Kétfejű wyvern", "1-6")
for n in (113, 165):
    dmg(n, "Lovag", "6-11")
dmg(135, "Szarvas-oroszlán", "2-7")
for n in (188, 224):
    dmg(n, "Első manó", "1-6")
    dmg(n, "Második manó", "2-7")
    dmg(n, "Manósámán", "0-0")
dmg(195, "Sybrath démon", "7-12")
for n in (199, 255):
    dmg(n, "Vízi kígyó", "15-15")
for n in (225, 241):
    dmg(n, "Démonszöcske", "10-10")
dmg(285, "Halálontúli Király", "3-18")

# ── Combat special rules ─────────────────────────────────────────────────────
for n in (15, 62, 225, 241, 292):
    b.events(n, combat({"type": "no_magic"}))          # mirror monster, demon locust and twin blades are immune to magic
b.events(105, combat({"type": "multi_attack", "count": 2, "target": "Kétfejű wyvern"}))
b.events(135, combat({"type": "enemy_magic", "mp": 40, "target": "Szarvas-oroszlán"}))
b.events(195, combat({"type": "enemy_magic", "mp": 33, "target": "Sybrath démon"}))
for n in (188, 224):
    b.events(n, combat({"type": "enemy_magic", "mp": 25, "flee_when_empty": False, "target": "Manósámán"}))
b.events(278, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 10, "vedettsegi_szint": 10},
                      "reason": "ebben a küzdelemben"}))

b.save()
