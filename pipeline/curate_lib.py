"""
curate_lib.py — small helpers shared by the hand-curation scripts of the
Cherubion "Harcos Képzelet" books (13_curate_halalvadasz.py, 14_curate_remkiraly.py,
15_curate_a_halalontuli_kiraly.py).

A curation script runs AFTER 10_apply_rescan.py has rebuilt text / choices /
enemies from the transcript. It adds what a transcript cannot carry: events
(stat changes, items, gold), dice checks, riddle answers, item requirements on
choices and special combat rules. Every script resets its own curated data first,
so it is safe to re-run.
"""
import json
from pathlib import Path

ROOT = Path(__file__).parent.parent


class Book:
    def __init__(self, book_id):
        self.id = book_id
        self.path = ROOT / "books" / book_id / "sections.json"
        self.data = json.loads(self.path.read_text(encoding="utf-8"))
        self.S = self.data["sections"]
        # Reset curated data so the script can be re-run on a freshly applied transcript
        for s in self.S.values():
            s["events"] = []
            for k in ("dice_check", "has_dice_check", "chase", "has_chase"):
                s.pop(k, None)

    # ── access ────────────────────────────────────────────────────────────
    def sec(self, n):
        return self.S[str(n)]

    def choice(self, n, target):
        return next(c for c in self.sec(n)["choices"] if c["target"] == target)

    def add_choice(self, n, text, target, index=None):
        """Add a printed link the generic parser could not read (e.g. one in parentheses)."""
        c = {"text": text, "target": target}
        ch = self.sec(n)["choices"]
        if any(x["target"] == target for x in ch):
            return
        ch.insert(len(ch) if index is None else index, c)

    def events(self, n, *evs):
        s = self.sec(n)
        out = list(s.get("events", []))
        for ev in evs:
            # the engine reads only the first COMBAT event of a section, so merge their rules
            prev = next((e for e in out if e["kind"] == "COMBAT"), None) if ev["kind"] == "COMBAT" else None
            if prev:
                prev["special_rules"] += ev["special_rules"]
            else:
                out.append(ev)
        s["events"] = out

    def requires(self, n, target, req=None, absent=None):
        c = self.choice(n, target)
        if req:
            c["requires"] = req
        if absent:
            c["requires_absent"] = absent

    # ── event builders ───────────────────────────────────────────────────
    @staticmethod
    def hp(amount=None, formula=None, reason=None, **extra):
        return Book.stat("eletero", amount, reason, formula=formula, **extra)

    @staticmethod
    def stat(key, amount=None, reason=None, permanent=False, formula=None, **extra):
        e = {"kind": "STAT_CHANGE", "stat": key, "timing": "on_enter"}
        if formula:
            e["formula"] = formula
        else:
            e["amount"] = amount
        if reason:
            e["reason"] = reason
        if permanent:
            e["permanent"] = True
        e.update(extra)
        return e

    @staticmethod
    def gain(*items):
        return {"kind": "ITEM_GAIN", "timing": "on_enter", "items": list(items)}

    @staticmethod
    def lose(*names):
        return {"kind": "ITEM_LOSE", "timing": "on_enter", "items": list(names)}

    @staticmethod
    def use(name, quantity=1):
        """Consume `quantity` of a stackable item (food ration, a charge…)."""
        return {"kind": "ITEM_LOSE", "timing": "on_enter", "items": [{"name": name, "quantity": quantity}]}

    @staticmethod
    def gold(amount=None, fraction=None):
        e = {"kind": "GOLD_CHANGE", "timing": "on_enter"}
        if fraction:
            e["fraction"] = fraction
        else:
            e["amount"] = amount
        return e

    @staticmethod
    def day():
        return {"kind": "DAY_PASS", "timing": "on_enter"}

    @staticmethod
    def rest_to_base(*stats):
        return {"kind": "REST", "timing": "on_enter", "restores": list(stats)}

    @staticmethod
    def flag(name, value=True):
        return {"kind": "FLAG_SET", "flag": name, "value": value, "timing": "on_enter"}

    @staticmethod
    def combat(*rules):
        return {"kind": "COMBAT", "special_rules": list(rules)}

    # ── mechanics ────────────────────────────────────────────────────────
    def dice(self, n, formula, threshold=None, parity=None, max_=None, desc="", **extra):
        s = self.sec(n)
        s["has_dice_check"] = True
        s["has_luck_test"] = False
        chk = {"formula": formula, "description": desc}
        if parity:
            chk["parity"] = parity
        elif max_ is not None:
            chk["max"] = max_
        else:
            chk["threshold"] = threshold
        chk.update(extra)
        s["dice_check"] = chk

    def race(self, n, description, escaped_idx=1, **race):
        s = self.sec(n)
        s["has_chase"] = True
        s["chase"] = {"description": description, "race": race, "escaped_idx": escaped_idx}

    def set_enemies(self, n, *enemies):
        s = self.sec(n)
        s["has_combat"] = True
        s["enemies"] = [dict(e) for e in enemies]

    def riddle(self, n, answer, fail_target):
        s = self.sec(n)
        s.update({"has_puzzle": True, "puzzle_fail_target": fail_target, "puzzle_answer": answer})
        s["choices"] = []

    def save(self):
        self.path.write_text(json.dumps(self.data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("Curated", sum(1 for s in self.S.values() if s.get("events")), "sections with events,",
              sum(1 for s in self.S.values() if s.get("has_combat")), "combats in", self.id)


def foe(name, hp, tk, vs, damage, **extra):
    e = {"name": name, "eletero": hp, "tamadasi_kepesseg": tk, "vedettsegi_szint": vs, "damage": damage}
    e.update(extra)
    return e
