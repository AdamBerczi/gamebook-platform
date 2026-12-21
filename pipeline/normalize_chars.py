"""
normalize_chars.py

Fixes character-level OCR artifacts in a book's sections.json, without needing
the page scans. Safe to re-run: it only changes text that still has artifacts.

What it fixes:
  - Cyrillic letters that look like Latin ones (е → e, р → p, т → t, ...).
    The OCR model sometimes emits these; they look right on screen but break
    search and the "lapozz a N" link regex.
  - Wrong-codepage Hungarian accents: õ/ô → ő, û → ű (and capitals),
    plus a few other look-alikes (ê → é, ä/å/ą → á, ý → y, ...).
  - Soft hyphens (U+00AD) left over from line-break hyphenation.
  - English illustration notes the OCR model inserted, e.g.
    "[ILLUSTRATION: A sketch of ...]" or "[THIS IS FIGURE: ...]".
  - Leftover correction markup like "felé<d>" → "feléd".

What it does NOT fix: garbled words, merged sections, wrong numbers. Those
need the page scans.

Usage:
  python pipeline/normalize_chars.py viharuzok            # dry run, prints changes
  python pipeline/normalize_chars.py viharuzok --apply    # writes sections.json
"""

import argparse
import json
import re
import sys
from pathlib import Path

CHAR_MAP = {
    # Cyrillic look-alikes → Latin
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x",
    "к": "k", "т": "t", "п": "p", "д": "d", "б": "b", "м": "m", "н": "n",
    "А": "A", "Е": "E", "О": "O", "Р": "P", "С": "C", "Т": "T", "К": "K",
    "М": "M", "Н": "H", "Х": "X",
    # Wrong-codepage Hungarian double-acute letters
    "õ": "ő", "ô": "ő", "Õ": "Ő", "Ô": "Ő",
    "û": "ű", "Û": "Ű",
    # Other accent look-alikes that don't exist in Hungarian
    "ê": "é", "ä": "á", "å": "á", "ą": "á", "à": "á", "À": "Á",
    "ό": "ó", "ý": "y", "ď": "d", "š": "s", "ş": "s", "ė": "e", "ø": "ö",
    # Soft hyphen → nothing
    "\u00ad": "",
}

# "[ILLUSTRATION: ...]", "[THIS IS FIGURE: ...]", "[Image of ...]",
# "[Small illustration ...]", "[Below this is an illustration ...]"
ILLUSTRATION_RE = re.compile(
    r"\s*\[(?:ILLUSTRATION:|THIS IS FIGURE:|Image of|Small illustration|Below this is an illustration)[^\]]*\]",
    re.IGNORECASE,
)
# "felé<d>" → "feléd"
MARKUP_RE = re.compile(r"<(\w{1,4})>")

TRANSLATE = str.maketrans(CHAR_MAP)


def normalize(text: str) -> str:
    if not text:
        return text
    text = ILLUSTRATION_RE.sub("", text)
    text = MARKUP_RE.sub(r"\1", text)
    return text.translate(TRANSLATE)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("book_id", nargs="?", default="magusok-tornya")
    ap.add_argument("--apply", action="store_true", help="write changes to sections.json")
    args = ap.parse_args()

    path = Path(__file__).parent.parent / "books" / args.book_id / "sections.json"
    data = json.loads(path.read_text(encoding="utf-8"))

    changed = 0
    for sid, sec in data["sections"].items():
        fields = [("text", sec, "text")]
        fields += [(f"choice {i}", ch, "text") for i, ch in enumerate(sec.get("choices", []))]
        for label, obj, key in fields:
            old = obj.get(key)
            new = normalize(old)
            if new != old:
                changed += 1
                obj[key] = new
                print(f"sec {sid} {label}: {sum(a != b for a, b in zip(old, new)) + abs(len(old) - len(new))} chars changed")

    print(f"\n{changed} fields changed in {args.book_id}")
    if args.apply and changed:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")
    elif not args.apply:
        print("Dry run. Re-run with --apply to save.")


if __name__ == "__main__":
    main()
