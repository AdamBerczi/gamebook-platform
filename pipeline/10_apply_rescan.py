"""
10_apply_rescan.py

Applies a clean, page-by-page re-transcription of a book to its sections.json.

Why: the original OCR of some books (two-page spreads read as one page,
merged sections, dropped headers) left wrong text and wrong links. A
re-transcription made from cropped, high-resolution scans fixes the text;
this script rebuilds the derived data from it and keeps hand-made data.

Input: a plain-text transcript where every section starts with its number
alone on a line ("42."), followed by its text. Choice lines look like the
printed book: "Ha ..., lapozz a 42-re!" or "Lapozz a 42-re!".

What is rebuilt from the transcript:
  text, choices, enemies, has_combat, has_luck_test, is_ending,
  has_puzzle + puzzle_fail_target (riddle sections)
What is kept from the existing sections.json:
  events, shop/has_shop, chase/has_chase, dice_check/has_dice_check,
  has_return, puzzle_multiplier, and any `requires` on a choice whose
  target is unchanged.

Only choice LINES count as links. A "lapozz a N" inside a parenthesis in the
middle of a paragraph (e.g. "ha később el akarod olvasni, lapozz az 55-re")
is an instruction, not a menu choice, and is left in the text only.

Usage:
  python pipeline/10_apply_rescan.py a-demon-szeme path/to/transcript.txt          # dry run
  python pipeline/10_apply_rescan.py a-demon-szeme path/to/transcript.txt --apply
"""

import argparse
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent

# Reuse the enemy stat-block parser from 03_parse_sections.py
_spec = importlib.util.spec_from_file_location("parse03", ROOT / "pipeline" / "03_parse_sections.py")
_parse03 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_parse03)
extract_enemies = _parse03.extract_enemies

HEADER_RE = re.compile(r"^(\d{1,3})\.$")
CHOICE_RE = re.compile(r"^(Ha\s.*?|)\s*[Ll]apozz\s+(?:vissza\s+)?(?:az?\s+)?(\d{1,3})-r[ae][!.]?(\s*\(.*\))?$")
PUZZLE_MARK = "Rejtvények és rejtjelkulcsok"
PUZZLE_FAIL_RE = re.compile(r"^Ha nem tudod a választ")

KEEP_FIELDS = ("events", "shop", "has_shop", "chase", "has_chase", "dice_check",
               "has_dice_check", "has_return", "puzzle_multiplier")


def split_transcript(text: str) -> dict[int, str]:
    sections, cur, buf = {}, None, []
    for line in text.splitlines():
        m = HEADER_RE.match(line.strip())
        if m:
            if cur is not None:
                sections[cur] = "\n".join(buf).strip()
            cur, buf = int(m.group(1)), []
            if cur in sections:
                raise SystemExit(f"Duplicate section header {cur} in transcript")
        elif cur is not None:
            buf.append(line)
    if cur is not None:
        sections[cur] = "\n".join(buf).strip()
    return sections


def parse_choices(text: str) -> list[dict]:
    choices = []
    for line in text.splitlines():
        m = CHOICE_RE.match(line.strip())
        if m:
            choices.append({"text": m.group(1).strip() or None, "target": int(m.group(2))})
    return choices


def build_section(sid: int, text: str, old: dict) -> dict:
    choices = parse_choices(text)
    lower = text.lower()
    sec = {"id": sid, "text": text}

    # Keep `requires` for choices whose target didn't change
    old_req = {c["target"]: c["requires"] for c in old.get("choices", []) if c.get("requires")}
    for c in choices:
        if c["target"] in old_req:
            c["requires"] = old_req[c["target"]]

    if PUZZLE_MARK in text:
        sec["has_puzzle"] = True
        fail = [c["target"] for c in choices if c["text"] and PUZZLE_FAIL_RE.match(c["text"])]
        if fail:
            sec["puzzle_fail_target"] = fail[0]
        choices = []
    elif old.get("has_puzzle"):
        # Riddle worded without the marker: keep the old puzzle setup.
        sec["has_puzzle"] = True
        if "puzzle_fail_target" in old:
            sec["puzzle_fail_target"] = old["puzzle_fail_target"]
        choices = []

    sec["choices"] = choices
    sec["enemies"] = extract_enemies(text)
    # A multi-foe block ("életerő 28 (26, 31, 29 a másik három...)") parses as one
    # enemy; keep a hand-split list from the old data when it starts the same way.
    old_en = old.get("enemies") or []
    if len(old_en) > len(sec["enemies"]) >= 1 and \
            old_en[0].get("eletero") == sec["enemies"][0].get("eletero"):
        sec["enemies"] = old_en
    sec["is_ending"] = (not choices and not sec.get("has_puzzle")
                        and ("véget ért" in lower or "gratulálunk" in lower
                             or old.get("is_ending", False)))
    sec["has_combat"] = bool(sec["enemies"])
    sec["has_luck_test"] = "szerencsepróbát" in lower and len(choices) == 2

    for f in KEEP_FIELDS:
        if f in old:
            sec[f] = old[f]
    return sec


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("book_id")
    ap.add_argument("transcript")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    path = ROOT / "books" / args.book_id / "sections.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    total = data.get("total_sections", 300)

    new_texts = split_transcript(Path(args.transcript).read_text(encoding="utf-8"))
    missing = sorted(set(range(1, total + 1)) - set(new_texts))
    if missing:
        print(f"WARNING: transcript lacks sections {missing}; they are left unchanged")

    changed_links = []
    for sid, text in sorted(new_texts.items()):
        old = data["sections"].get(str(sid), {})
        new = build_section(sid, text, old)
        old_t = sorted(c["target"] for c in old.get("choices", []))
        new_t = sorted(c["target"] for c in new["choices"])
        if old_t != new_t or old.get("puzzle_fail_target") != new.get("puzzle_fail_target"):
            changed_links.append((sid, old_t, new_t))
        data["sections"][str(sid)] = new

    # Validate: every target exists
    ids = {int(k) for k in data["sections"]}
    dangling = [(s["id"], c["target"]) for s in data["sections"].values()
                for c in s["choices"] if c["target"] not in ids]

    print(f"Sections replaced: {len(new_texts)}")
    print(f"Sections whose links changed: {len(changed_links)}")
    for sid, o, n in changed_links:
        print(f"  sec {sid}: {o} -> {n}")
    print(f"Dangling targets: {dangling or 'none'}")

    if args.apply:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")
    else:
        print("Dry run. Re-run with --apply to save.")


if __name__ == "__main__":
    main()
