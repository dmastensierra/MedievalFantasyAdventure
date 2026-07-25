"""Reflow Markdown prose to one sentence per line (semantic line breaks).

Rewording one sentence then shows up as a one-line diff instead of a
re-wrapped paragraph. Renderers reflow the text anyway, so the output is
unchanged.

Only prose paragraphs and list items are touched. Headings, tables, code
blocks, YAML front matter, block quotes, image/attribute lines and blank
lines pass through untouched.

Usage:
    python semantic_linebreaks.py FILE [FILE ...]     # rewrite in place
    python semantic_linebreaks.py --check FILE ...    # exit 1 if changes needed
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

# A period following one of these does not end a sentence.
ABBREVIATIONS = {
    "e.g", "i.e", "etc", "vs", "cf", "approx", "est", "max", "min",
    "lb", "lbs", "ft", "in", "oz", "sq", "hr", "hrs", "sec", "pp", "no",
    "mr", "mrs", "ms", "dr", "st", "sgt", "capt", "lt", "gen",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct",
    "nov", "dec",
}

# End of sentence: . ! or ? possibly followed by closing quotes/brackets,
# then whitespace, then something that can start a new sentence.
SENTENCE_END = re.compile(
    r"""(?<=[.!?])          # sentence-ending punctuation
        (["')\]\*]*)        # optional trailing quotes/brackets/emphasis
        [ \t]+              # the whitespace we will replace
        (?=["'(\[\*]*       # optional opening quotes/brackets/emphasis
           [A-Z0-9])        # next sentence starts with a capital or digit
    """,
    re.VERBOSE,
)

# Lines that must never be reflowed.
SKIP_LINE = re.compile(
    r"""^\s*(
          \#              # ATX heading
        | \|              # pipe / grid table row
        | \+[-=]          # grid table rule
        | [-=]{3,}\s*$    # setext underline or thematic break
        | >               # block quote
        | ```|~~~         # fenced code
        | !\[             # image
        | :               # definition-list body
        | \[.+\]:         # link reference definition
        )""",
    re.VERBOSE,
)

FENCE = re.compile(r"^\s*(```|~~~)")
LIST_ITEM = re.compile(r"^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$")
INDENTED_CODE = re.compile(r"^(?: {4,}|\t)")


def _protect(text: str) -> str:
    """Mask periods that belong to abbreviations or initials so they do not
    read as sentence ends."""
    def repl(m: re.Match[str]) -> str:
        word = m.group(1)
        if word.lower().rstrip(".") in ABBREVIATIONS or len(word.rstrip(".")) == 1:
            return word.replace(".", "\x00") + m.group(2)
        return m.group(0)

    # A word ending in a period, followed by whitespace.
    return re.sub(r"\b([A-Za-z](?:\.[A-Za-z])*\.|\w+\.)([ \t])", repl, text)


def _unprotect(text: str) -> str:
    return text.replace("\x00", ".")


def split_sentences(text: str) -> list[str]:
    protected = _protect(text)
    pieces = SENTENCE_END.sub(lambda m: m.group(1) + "\n", protected).split("\n")
    return [_unprotect(p).rstrip() for p in pieces if p.strip()]


def reflow(source: str) -> str:
    lines = source.splitlines()
    out: list[str] = []
    in_fence = False
    in_front_matter = lines[:1] == ["---"]

    for i, line in enumerate(lines):
        if in_front_matter:
            out.append(line)
            if i > 0 and line.strip() in ("---", "..."):
                in_front_matter = False
            continue

        if FENCE.match(line):
            in_fence = not in_fence
            out.append(line)
            continue

        if in_fence or not line.strip() or SKIP_LINE.match(line) or INDENTED_CODE.match(line):
            out.append(line)
            continue

        item = LIST_ITEM.match(line)
        if item:
            marker, body = item.groups()
            sentences = split_sentences(body)
            if not sentences:
                out.append(line)
                continue
            out.append(marker + sentences[0])
            out.extend(" " * len(marker) + s for s in sentences[1:])
            continue

        indent = line[: len(line) - len(line.lstrip())]
        out.extend(indent + s for s in split_sentences(line))

    return "\n".join(out) + "\n"


def main(argv: list[str]) -> int:
    check = "--check" in argv
    paths = [Path(a) for a in argv if not a.startswith("--")]
    if not paths:
        print(__doc__)
        return 2

    changed = []
    for path in paths:
        original = path.read_text(encoding="utf-8")
        updated = reflow(original)
        if updated != original:
            changed.append(path)
            if not check:
                path.write_text(updated, encoding="utf-8", newline="\n")

    if check and changed:
        for path in changed:
            print(f"needs reflow: {path}")
        return 1
    if not check:
        print(f"reflowed {len(changed)} of {len(paths)} file(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
