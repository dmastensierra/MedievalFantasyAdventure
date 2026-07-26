"""Index every spell in SRD5.1-CCBY4.0License.pdf.

Groundwork for the spell migration (README task 2): it says what is in the
SRD, what each spell's casting time is, and therefore what the MFA casting
time becomes. It does not write any rules content — migrating a spell into
Rules/data/spells/ is a separate, deliberate step.

The SRD is typeset in two columns, so `pdftotext -layout` interleaves them.
`pdftotext` without -layout keeps reading order but puts roughly one word
per line, so the text is flattened to a single string and parsed with a
regex anchored on the "Nth-level school / Casting Time: / Range: /
Components: / Duration:" block that opens every spell entry.

Requires pdftotext (poppler). Writes JSON to Rules/build/srd-spells.json;
the output is regenerable, so it is not committed.

Usage (from the repository root):
    python Rules/tools/srd_index.py
    python Rules/tools/srd_index.py --casting-times
    python Rules/tools/srd_index.py --reactions
"""

from __future__ import annotations

import collections
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

RULES = Path(__file__).resolve().parent.parent
PDF = RULES / "SRD5.1-CCBY4.0License.pdf"
OUT = RULES / "build" / "srd-spells.json"

# Words that appear inside a spell name and would otherwise end the capture.
CONNECTIVES = r"(?:of|the|from|and|or|to|with|via|in|on|against|upon)"

ENTRY = re.compile(
    rf"(?P<name>[A-Z][A-Za-z'/-]*"
    rf"(?:[ ](?:{CONNECTIVES}[ ])?[A-Z][A-Za-z'/-]*|[ ]{CONNECTIVES}(?=[ ][A-Z]))*)"
    r"[ ](?:(?P<level>\d)(?:st|nd|rd|th)[- ]*level[ ](?P<school>\w+)"
    r"|(?P<cantrip_school>\w+)[ ]cantrip)"
    r"(?P<ritual>[ ]\(ritual\))?"
    r"[ ]Casting Time:[ ](?P<casting_time>.+?)"
    r"[ ]Range:[ ](?P<range>.+?)"
    r"[ ]Components:[ ](?P<components>.+?)"
    r"[ ]Duration:[ ](?P<duration>.+?)[ ][A-Z]"
)

# Section and page headings that run into the name capture.
HEADINGS = ("Spell Descriptions", "Gale Storm", "Storm")


def extract_text() -> str:
    if not PDF.exists():
        raise SystemExit(f"not found: {PDF}")
    with tempfile.TemporaryDirectory() as tmp:
        txt = Path(tmp) / "srd.txt"
        subprocess.run(
            ["pdftotext", str(PDF), str(txt)],
            check=True,
            stderr=subprocess.DEVNULL,
        )
        raw = txt.read_text(encoding="utf-8", errors="replace")

    raw = raw.replace("—", "-").replace("–", "-").replace("’", "'")
    flat = re.sub(r"\s+", " ", raw)
    # Page footers land mid-sentence and would otherwise be captured as part
    # of a field value.
    return re.sub(r" ?System Reference Document 5\.1 \d+ ?", " ", flat)


def clean_name(name: str) -> str:
    # The first spell in the chapter picks up the preceding index of 9th
    # level spells; cutting at the last heading marker leaves the real name.
    for heading in HEADINGS:
        marker = heading + " "
        if marker in name:
            name = name.rsplit(marker, 1)[1]
    return name.strip()


def parse(flat: str) -> list[dict]:
    spells = []
    for m in ENTRY.finditer(flat):
        spells.append(
            {
                "name": clean_name(m.group("name")),
                "level": int(m.group("level")) if m.group("level") else 0,
                "school": (m.group("school") or m.group("cantrip_school")).lower(),
                "ritual": bool(m.group("ritual")),
                "casting_time": m.group("casting_time").strip(),
                "range": m.group("range").strip(),
                "components": m.group("components").strip(),
                "duration": m.group("duration").strip(),
            }
        )
    return spells


def mfa_casting_time(spell: dict) -> int | str:
    """README task 2.1: 5e's '1 action' and '1 bonus action' become 2 plus
    the spell's tier. Every other casting time is carried over verbatim."""
    if re.fullmatch(r"1 (bonus )?action", spell["casting_time"]):
        return 2 + spell["level"]
    return spell["casting_time"]


def main(argv: list[str]) -> int:
    spells = parse(extract_text())
    if not spells:
        print("parsed nothing — has the PDF or pdftotext changed?", file=sys.stderr)
        return 1

    for spell in spells:
        spell["mfa_casting_time"] = mfa_casting_time(spell)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(spells, indent=1), encoding="utf-8")

    if "--reactions" in argv:
        # README task 2.2: these need significant rewriting by hand.
        for s in spells:
            if "reaction" in s["casting_time"]:
                print(f"{s['name']} — tier {s['level']} {s['school']}")
                print(f"    {s['casting_time']}")
        return 0

    if "--casting-times" in argv:
        counts = collections.Counter(s["casting_time"] for s in spells)
        for value, count in counts.most_common():
            print(f"{count:>4}  {value}")
        return 0

    by_level = collections.Counter(s["level"] for s in spells)
    print(f"{len(spells)} spells -> {OUT.relative_to(RULES.parent).as_posix()}")
    print("  cantrips: " + str(by_level[0]))
    for level in range(1, 10):
        print(f"  tier {level}:   {by_level[level]}")
    reactions = [s["name"] for s in spells if "reaction" in s["casting_time"]]
    print(f"\n  {len(reactions)} reaction spells need rewriting: {', '.join(reactions)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
