"""
12_curate_megmergezve.py

Hand-curated game data for "Megmérgezve" (Harcos Képzelet #26). Run AFTER
10_apply_rescan.py has rebuilt text/choices/enemies/flags from the transcript:

    python pipeline/10_apply_rescan.py megmergezve transcript.txt --apply
    python pipeline/12_curate_megmergezve.py
    python pipeline/generate_section_map.py megmergezve

Adds what a transcript cannot carry: the poison clock (12 HP and one day per
night), HP-dependent branches, dice checks, item / stat events, riddle setup,
combat special rules. Safe to re-run.
"""
import json
from pathlib import Path

PATH = Path(__file__).parent.parent / "books" / "megmergezve" / "sections.json"
data = json.loads(PATH.read_text(encoding="utf-8"))
S = data["sections"]


def sec(n):
    return S[str(n)]


def add_events(n, *events):
    sec(n).setdefault("events", [])
    sec(n)["events"] = [e for e in sec(n)["events"]] + list(events)


def hp(amount=None, formula=None, reason=None, **extra):
    e = {"kind": "STAT_CHANGE", "stat": "eletero", "timing": "on_enter"}
    if formula:
        e["formula"] = formula
    else:
        e["amount"] = amount
    if reason:
        e["reason"] = reason
    e.update(extra)
    return e


def stat(key, amount, reason=None, permanent=False):
    e = {"kind": "STAT_CHANGE", "stat": key, "amount": amount, "timing": "on_enter"}
    if reason:
        e["reason"] = reason
    if permanent:
        e["permanent"] = True
    return e


def gain(*items):
    return {"kind": "ITEM_GAIN", "timing": "on_enter", "items": list(items)}


def lose(*names):
    return {"kind": "ITEM_LOSE", "timing": "on_enter", "items": list(names)}


def gold(amount=None, fraction=None):
    e = {"kind": "GOLD_CHANGE", "timing": "on_enter"}
    if fraction:
        e["fraction"] = fraction
    else:
        e["amount"] = amount
    return e


def combat(*rules):
    return {"kind": "COMBAT", "special_rules": list(rules)}


def choice(n, target):
    return next(c for c in sec(n)["choices"] if c["target"] == target)


# Reset curated data so the script can be re-run on a freshly applied transcript
for s in S.values():
    s["events"] = []
    for k in ("dice_check", "has_dice_check"):
        s.pop(k, None)

# ── Link repairs for printed prose the generic parser can't read ────────────
# 77: "(… ha valamelyik válaszért nem tudsz fizetni, … lapozz a 158-ra!)" is a real menu entry
sec(77)["choices"].insert(0, {"text": "Ha valamelyik válaszért nem tudsz fizetni, vagy nem akarsz", "target": 158})
# 162: the printed line ends "lapozz a 273-ra!." (stray dot) and was skipped
sec(162)["text"] = sec(162)["text"].replace("273-ra!.", "273-ra!")
sec(162)["choices"].insert(0, {"text": "Ha elmész a tanácsra érdeklődni,", "target": 273})

# ── The riddle (sec 182): chest word Z _ A _ A R → ZHATAR → 15+26+10+24+10+25 = 110 ──
sec(182).update({"has_puzzle": True, "puzzle_fail_target": 265, "puzzle_answer": "zhatar"})
sec(182)["choices"] = []

# ── The poison clock ─────────────────────────────────────────────────────────
# Every night costs 12 HP and one day; after three days the poison wins.
POISON = "a méreg"
day = {"kind": "DAY_PASS", "timing": "on_enter"}
for n in (12, 175, 196):
    add_events(n, hp(-12, reason=POISON), dict(day))
add_events(195, hp(-12, reason=POISON), dict(day),
           {"kind": "FLAG_SET", "flag": "veres_tor_nap", "value": True, "timing": "on_enter"})
# Sec 263: skip the day (and the 12 HP) if the Véres Tőr visit already counted it
add_events(263, hp(-12, reason=POISON, unless_flag="veres_tor_nap"),
           {"kind": "DAY_PASS", "timing": "on_enter", "unless_flag": "veres_tor_nap"})
for n, doom in ((175, 223), (196, 101)):
    for c in sec(n)["choices"]:
        if c["target"] == doom:
            c["min_days"] = 3
        else:
            c["max_days"] = 2

# ── Life lost outside combat, with printed alive / dead branches ─────────────
for n, loss, dead_t, alive_t in ((3, None, 78, 243), (119, -4, 216, 55), (176, -20, 73, 144)):
    choice(n, alive_t)["requires_hp"] = "alive"
    choice(n, dead_t)["requires_hp"] = "dead"
    if loss:
        add_events(n, hp(loss, reason="nyílvesszők" if n != 176 else "csapdák"))
add_events(3, hp(-12, reason="robbanás"), hp(formula="-d6*4", reason="lángra kap a felszerelésed"))
add_events(30, hp(-3, reason="a koldus ütése"))
add_events(117, hp(-3, reason="a koldus ütése"))
add_events(146, hp(-3, reason="a koldus ütése"))
add_events(170, hp(-10, reason="a víz a falnak csapkod"))
add_events(172, hp(-2, reason="a csontot őrző apróságok"))
add_events(225, hp(-4, reason="robbanás szele"))
add_events(218, hp(formula="-2d6", reason="a deszkák alá kerülsz"))

# ── Permanent rewards for killing the lícs ───────────────────────────────────
for n in (71, 163):
    add_events(n, stat("tamadasi_kepesseg", 5, "a lícs legyőzéséért", True),
               stat("vedettsegi_szint", 3, "a lícs legyőzéséért", True),
               stat("varazserő", 6, "a lícs legyőzéséért", True))

# ── Dice checks printed in the text ──────────────────────────────────────────
def dice(n, **check):
    sec(n)["has_dice_check"] = True
    sec(n)["dice_check"] = check


# 48 / 106: disarm four traps — each roll of 5-6 costs 5 life, but all four are rolled
for n in (48, 106):
    go = next(i for i, c in enumerate(sec(n)["choices"]) if "sikerült" in (c["text"] or ""))
    dice(n, formula="1d6", max=4, trials=4, fail_damage=5, go=go,
         description="Négy szerkezetet kell hatástalanítanod. Minden dobásnál az 5 vagy 6 azt jelenti, hogy hibáztál (−5 életerő).")
dice(168, formula="1d6", threshold=3,
     description="A koporsó felnyitása: 1 vagy 2 esetén kudarc (nem próbálkozhatsz újra).")
dice(193, formula="1d6", threshold=6, retry=True, fail_damage=4, go=0, fail=1,
     description="Tapogasd végig a falat: 6-os dobásnál megtalálod a bejáratot, egyébként 4 életerőt veszítesz a csapdáktól. Addig ismételheted, amíg be nem jutsz vagy meg nem halsz.")
dice(220, formula="3d6", threshold=14,
     description="Dobj háromszor hatoldalú kockával: az összeg legalább 14 legyen.")
sec(220)["dice_check"]["description"] = "Dobj háromszor hatoldalú kockával: az összeg legalább 14 legyen."

# ── Items ────────────────────────────────────────────────────────────────────
POTION12 = {"item": "Gyógyital", "note": "12 életerőpontot gyógyít"}
POTION_MAX = {"item": "Gyógyital (teljes)", "note": "Életerődet a maximális értékre állítja vissza"}
add_events(94, gain(POTION12))
add_events(234, gain(POTION12))
add_events(10, gain(POTION_MAX))
sec(102)["events"] = [{"kind": "SHOP", "items": [
    {"item": POTION_MAX["item"], "note": POTION_MAX["note"], "price": 15, "currency": "arany"}]}]
add_events(100, gain({"item": "Oltalmazó gyűrű", "note": "+6 védettségi szint, amíg viseled", "stat_bonus": {"vedettsegi_szint": 6}}))
add_events(260, gain({"item": "Oltalmazó gyűrű (nem viseled)", "note": "Később a 100. szakaszban felhúzhatod (lásd a szöveget)"}))
LOOT = [gain({"item": "Tőr", "note": "3-5 életerőpont veszteséget okoz", "damage": "3-5"},
             {"item": "Acél karpántok", "note": "+2 védettségi szint", "stat_bonus": {"vedettsegi_szint": 2}},
             {"item": "Sasmedalion", "note": "Kitárt szárnyú sast ábrázoló medalion"})]
add_events(141, *LOOT)
add_events(252, *LOOT)
add_events(268, gain({"item": "Vésett karpánt", "note": "+3 támadóerő, +3 sebzés minden fegyveres találatnál",
                       "stat_bonus": {"tamadasi_kepesseg": 3}, "damage_bonus": 3}))
add_events(292, gain({"item": "Mellvért", "note": "+4 védettségi szint", "slot": "armor", "stat_bonus": {"vedettsegi_szint": 4}}))
add_events(110, lose("Kard"),
           gain({"item": "Zhatar kard", "note": "Mágikus kard: +5 támadóerő, 2-12 sebzés", "slot": "weapon",
                 "damage": "2-12", "magic": True, "stat_bonus": {"tamadasi_kepesseg": 5}}))

# Components (flavour: Aldiana wants three). They only decorate the inventory; the book's twist is not handing them over.
BLOOD = {"item": "Vérpatkány vére", "note": "Komponens: egy üvegcse vérpatkány vér"}
BONE = {"item": "Lícs csontja", "note": "Komponens: lícs csontdarab"}
HORN = {"item": "Kétfejű sárkány szarva", "note": "Komponens"}
for n in (20, 63, 128, 297):
    add_events(n, gain(BLOOD))
for n in (47, 118, 151, 172, 191, 253):
    add_events(n, gain(BONE))
add_events(71, gain(BONE))
add_events(120, gain(HORN))
add_events(165, gain(HORN))

# Prisoner: sec 9 asks whether you hold a varangyember prisoner
add_events(217, gain({"item": "Varangyember (fogoly)", "note": "Megkötözött fogoly"}))
choice(9, 161)["requires"] = ["Varangyember (fogoly)"]
choice(9, 66)["requires_absent"] = ["Varangyember (fogoly)"]

# What you may offer the bloodrats (sec 254)
choice(254, 128)["requires"] = ["Varázskönyv"]
choice(254, 20)["requires"] = ["Sasmedalion"]
choice(254, 209)["requires"] = ["Zhatar kard"]
add_events(128, lose("Varázskönyv"))
add_events(63, gold(fraction=1.0))

# Paid bribes with a fixed price
for n, g in ((41, -3), (44, -1), (46, -5), (113, -10), (147, -10), (280, -1), (191, -50), (253, -50)):
    add_events(n, gold(g))

# ── Combat special rules ─────────────────────────────────────────────────────
for n in (29, 226):
    add_events(n, combat({"type": "enemy_magic", "mp": 19, "flee_when_empty": True, "target": "Thon pap"}))
for n in (235, 266):
    add_events(n, combat({"type": "enemy_magic", "mp": 27, "target": "Aldiana"}))
add_events(88, combat({"type": "only_magic", "target": "Lidérc"},
                      {"type": "permanent_damage", "target": "Lidérc"}))
sec(88)["enemies"][0]["damage"] = "4-4"
for n in (90, 212):
    add_events(n, combat({"type": "only_magic", "target": "Lícs"}))
for n in (60, 87):
    add_events(n, combat({"type": "enemy_first_round"}))
for n in (103, 210):
    add_events(n, combat({"type": "yield_at_hp", "hp": 7, "target": "Varangyember"}))
add_events(246, combat({"type": "yield_at_hp", "hp": 7, "target": "Varangyember"},
                       {"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 5, "vedettsegi_szint": 5},
                        "reason": "süllyedsz az iszapban"}))
add_events(240, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 5, "vedettsegi_szint": 2},
                        "reason": "a sötétség"}))
for n in (117, 146):
    add_events(n, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 2, "vedettsegi_szint": 2},
                          "reason": "fájó boka"}))
add_events(128, combat({"type": "no_magic"}))
# Enemy damage the printed block gave for the unarmed / weapon-less foes
for n in (29, 226):
    sec(n)["enemies"][0]["damage"] = "1-6"

PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Curated", sum(1 for s in S.values() if s.get("events")), "sections with events")
