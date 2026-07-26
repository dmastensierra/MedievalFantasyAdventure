"""Report on the spells in SRD5.1-CCBY4.0License.pdf.

Reads nothing but the PDF and writes nothing but a JSON dump under
Rules/build/. Use srd_migrate.py to actually add spells to the rules.

Usage (from the repository root):
    python Rules/tools/srd_index.py
    python Rules/tools/srd_index.py --casting-times
    python Rules/tools/srd_index.py --reactions
    python Rules/tools/srd_index.py --lists
"""

from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import srd  # noqa: E402

OUT = srd.RULES / "build" / "srd-spells.json"


def main(argv: list[str]) -> int:
    text = srd.extract_text()
    spells = srd.parse_spells(text)
    if not spells:
        print("parsed nothing — has the PDF or pdftotext changed?", file=sys.stderr)
        return 1

    known = {s["name"] for s in spells}
    resolved, unresolved = srd.resolve_lists(srd.parse_lists(text), known)
    for spell in spells:
        spell["mfa_casting_time"] = srd.mfa_casting_time(spell)
        spell["lists"] = sorted(k for k in resolved if spell["name"] in resolved[k])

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
        for value, count in collections.Counter(
            s["casting_time"] for s in spells
        ).most_common():
            print(f"{count:>4}  {value}")
        return 0

    if "--lists" in argv:
        for name in ("Divine", "Primal", "Arcane"):
            print(f"{name} ({len(resolved[name])})")
        homeless = [s["name"] for s in spells if not s["lists"]]
        print(f"\non no MFA list ({len(homeless)}): {', '.join(sorted(homeless))}")
        return 0

    by_level = collections.Counter(s["level"] for s in spells)
    print(f"{len(spells)} spells -> {OUT.relative_to(srd.RULES.parent).as_posix()}")
    print(f"  cantrips: {by_level[0]}")
    for level in range(1, 10):
        print(f"  tier {level}:   {by_level[level]}")
    if unresolved:
        print(f"\n  {len(unresolved)} class-list entries did not resolve:")
        for u in unresolved:
            print("   ", u)
    reactions = [s["name"] for s in spells if "reaction" in s["casting_time"]]
    print(f"\n  {len(reactions)} reaction spells need rewriting: {', '.join(reactions)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
