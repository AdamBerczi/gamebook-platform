"""
11_curate_a_fekete_lovag.py

Hand-curated game data for "A Fekete Lovag" (vol. 47). Run AFTER
10_apply_rescan.py, which rebuilds text/choices/enemies/flags from the transcript:

    python pipeline/10_apply_rescan.py a-fekete-lovag transcript.txt --apply
    python pipeline/11_curate_a_fekete_lovag.py

Adds what a transcript cannot carry: enemy damage ranges, combat special rules,
dice checks, item/stat events and item requirements. Safe to re-run.
"""
import json
import sys
from pathlib import Path

PATH = Path(__file__).parent.parent / "books" / "a-fekete-lovag" / "sections.json"
data = json.loads(PATH.read_text(encoding="utf-8"))
S = data["sections"]


def sec(n):
    return S[str(n)]


def ev(n, *events):
    sec(n)["events"] = list(events)


def stat(stat_key, amount=None, formula=None, reason=None, permanent=False, **extra):
    e = {"kind": "STAT_CHANGE", "stat": stat_key, "timing": "on_enter"}
    if formula:
        e["formula"] = formula
    if amount is not None:
        e["amount"] = amount
    if permanent:
        e["permanent"] = True
    if reason:
        e["reason"] = reason
    e.update(extra)
    return e


def gain(*items):
    return {"kind": "ITEM_GAIN", "timing": "on_enter", "items": list(items)}


def lose(*names):
    return {"kind": "ITEM_LOSE", "timing": "on_enter", "items": list(names)}


def combat(*rules):
    return {"kind": "COMBAT", "special_rules": list(rules)}


# ── Enemy damage (the printed "N-M életerő veszteséget okoz") ────────────────
DAMAGE = {
    "Kétfejű ogár (első)": "2-6",
    "Kétfejű ogár (második)": "3-3",      # fixed 3 (its opening magic is not simulated)
    "Zybal-bogár": "2-7",
    "Majomember": "3-8",
    "Bryfran": "2-7",
    "Vízi szörny": "2-7",
    "Rondellan": "2-12",
    "Óriás csontváz": "3-18",
    "Csápos rettenet": "10-10",           # three tentacles, 10 each
    "Brutális fickó": "7-12",
    "Gadlicon": "2-7",                    # three attacks 1-6/1-6/2-12, simulated as 3 x 2-7
    "Gargoyle (első)": "2-7",
    "Gargoyle (második)": "5-5",
    "Rendhar harcos": "3-18",
}
for s in S.values():
    for e in s.get("enemies", []):
        if e["name"] in DAMAGE:
            e["damage"] = DAMAGE[e["name"]]
        if e["name"] == "Óriás csontváz":
            e["undead"] = True

# Sec 285: the Black Knight copies the player's stats at the start of the fight
sec(285)["enemies"] = [{"name": "Fekete Lovag", "eletero": 30, "tamadasi_kepesseg": 20,
                        "vedettsegi_szint": 20, "damage": "1-6"}]  # placeholders, overwritten at fight start
sec(285)["has_combat"] = True
ev(285, combat({"type": "mirror_player", "target": "Fekete Lovag"}))

# ── Combat special rules ─────────────────────────────────────────────────────
ev(22, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 12, "vedettsegi_szint": 12},
               "reason": "a fán harcoltok, folyamatosan az egyensúlyodra kell ügyelned"}))
ev(216, combat({"type": "player_combat_penalty", "stats": {"tamadasi_kepesseg": 10},
                "reason": "a gargoyle-ok a fészküket védik"}))
ev(92, combat({"type": "no_magic"}))
ev(198, combat({"type": "no_magic"}))
ev(45, combat({"type": "no_magic"},
               {"type": "stat_drain", "target": "Bryfran", "stat": "varazserő", "amount": 1}))
# Rondellan: the scorpion tail strikes every second round (−2 TK and VS); simulated as −1 TK per hit
ev(75, combat({"type": "stat_drain", "target": "Rondellan", "stat": "tamadasi_kepesseg", "amount": 1}))
ev(144, combat({"type": "multi_attack", "target": "Csápos rettenet", "count": 3}))
ev(195, combat({"type": "multi_attack", "target": "Gadlicon", "count": 3}))

# ── Dice checks ──────────────────────────────────────────────────────────────
def dice(n, formula, threshold=None, parity=None, desc=""):
    s = sec(n)
    s["has_dice_check"] = True
    d = {"formula": formula, "description": desc}
    if threshold is not None:
        d["threshold"] = threshold
    if parity:
        d["parity"] = parity
    s["dice_check"] = d

dice(7, "2d6", threshold=9, desc="Dobj két hatoldalú kockával! Ha az összeg nagyobb nyolcnál, sikerül.")
dice(32, "1d6", parity="even", desc="Dobj egy hatoldalú kockával! Páros: sikerült. Páratlan: baj van.")
dice(109, "3d6", threshold=10, desc="Dobj három hatoldalú kockával! Ha az összeg 10 vagy több, sikerül az ugrás.")
dice(204, "3d6", threshold=13, desc="Dobj három hatoldalú kockával! Ha az összeg tizenkettőnél több, sikerül.")

# ── Items: finds and exchanges ───────────────────────────────────────────────
STONE = {"name": "Éjfekete kő", "note": "Egy szabályos, ébenfekete kő; valaminek a része"}
RING_FROST = {"name": "Fagytól Védő Gyűrű", "note": "Megvéd a dermesztő hidegtől"}
SPEED = {"name": "Gyorsító ital", "note": "Egy összecsapásban minden támadásnál kétszer támadhatsz"}
MAGIC_SWORD = {"name": "Varázskard", "note": "2-12 veszteséget okoz", "slot": "weapon", "damage": "2-12"}

ev(126, gain(STONE))
ev(148, gain(STONE))
for n in (152, 168, 171, 294):
    events = [gain(RING_FROST, SPEED)]
    if n == 294:
        events.insert(0, stat("eletero", formula="-2d6", reason="lezuhantál a sziklaszirtről"))
    ev(n, *events)
for n in (134, 158, 140):
    ev(n, lose("Kard", "Rozsdás tőr"), gain(MAGIC_SWORD))
ev(106, gain({"name": "Védelmi gyűrű", "note": "+10 védettségi szint", "stat_bonus": {"vedettsegi_szint": 10}},
             {"name": "Fegyverolaj", "note": "+2 maradandóan a vele bevont fegyver sebzéséhez (csak egy fegyverre elég)"},
             {"name": "Különleges gyógyital", "note": "30 életerőpontot gyógyít"}))
ev(130, gain({"name": "Gyógyital (3d6)", "quantity": 2, "note": "3d6 életerőpontot gyógyít"}))
ev(219, gain({"name": "Telekinézis gyűrű", "note": "A kőhalmok eltávolításához"}))
ev(280, gain({"name": "Karpánt", "note": "Minden rád mért sebzésből elnyel 3 pontot", "damage_reduction": 3}))
ev(234, lose("Kard"), gain({"name": "Rozsdás tőr", "note": "Elátkozott: 1-3 veszteséget okoz, TK −10", "slot": "weapon",
                             "damage": "1-3", "stat_bonus": {"tamadasi_kepesseg": -10}}))
ev(160, lose("Láncing"))

# ── Stat changes ─────────────────────────────────────────────────────────────
ev(26, stat("eletero", amount=-10, reason="nem láttad, hova esel"))
ev(53, stat("eletero", formula="-1d6", reason="a sérült szimbólum érintése"))
ev(277, stat("eletero", formula="-5d6", reason="zuhanás a létráról"))
ev(290, stat("eletero", formula="-2d6", reason="átverekedted magad a szűk járaton"))
ev(103, stat("varazserő", fraction=-0.5, mirror_stat="eletero", reason="a mágia visszacsapott"))
ev(264, stat("varazserő", amount=-12, reason="Semlegesítés varázslat"))
ev(276, stat("eletero", formula="-2d6", reason="a mágia visszacsapott (a varázslat költsége helyett becsült érték)"))
ev(110, stat("eletero", amount=10, reason="pihenés"))
ev(178, stat("varazserő", amount=10, permanent=True, reason="a remete gyümölcse"))
ev(240, stat("szerencse", amount=-2, permanent=True, reason="a gnóm halála balsors"))
ev(269, stat("tamadasi_kepesseg", amount=-10, reason="iszonyú hideg"),
        stat("vedettsegi_szint", amount=-10, reason="iszonyú hideg"))

# ── Item requirements on choices ─────────────────────────────────────────────
def requires(n, idx, req=None, absent=None):
    c = sec(n)["choices"][idx]
    if req:
        c["requires"] = req
    if absent:
        c["requires_absent"] = absent

requires(78, 0, req=["Fagytól Védő Gyűrű"])
requires(78, 1, absent=["Fagytól Védő Gyűrű"])
requires(135, 0, req=[{"item": "Éjfekete kő", "qty": 3}])
requires(153, 0, req=["Varázskard"])
requires(153, 1, absent=["Varázskard"])

PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Curated", PATH)
