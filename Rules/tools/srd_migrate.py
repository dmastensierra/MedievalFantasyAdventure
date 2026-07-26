"""Migrate SRD spells into Rules/data/spells/ (README task 2).

Writes one file per tier. Entries that are already in those files are left
completely untouched — several were hand-migrated with MFA wording that
differs from the SRD on purpose (Spare the Dying works on a creature below
0 hit points, Cure Wounds has no effect on constructs), and Control Normal
Fire is not an SRD spell at all. Only spells with no existing entry are
added, so the tool is safe to re-run.

Transformations applied, per README task 2:
  - casting time: "1 action" / "1 bonus action" become 2 + the spell's
    tier. Every other casting time carries over verbatim.
  - spell lists: MFA has three casters, so cleric -> Divine, druid ->
    Primal, wizard -> Arcane. A spell that appears on none of those three
    lists gets `lists: []` and is reported; it is a spell only a bard,
    paladin, ranger, sorcerer or warlock could cast, and MFA has none.
  - "At Higher Levels" becomes `higher-tiers`, with the SRD's spell-slot
    wording reworded as tiers.

Usage (from the repository root):
    python Rules/tools/srd_migrate.py            # report what would change
    python Rules/tools/srd_migrate.py --write
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import srd  # noqa: E402
from semantic_linebreaks import split_sentences  # noqa: E402

DATA = srd.RULES / "data" / "spells"

# Characters Typst reads as markup. Spell text is eval'd as markup so that
# *bold* and _italic_ work, which means these have to be escaped.
TYPST_SPECIAL = str.maketrans({c: "\\" + c for c in "#$@\\`<>"})

ENTRY_START = re.compile(r"^  - name: (.+?)\s*$")

# A short Title Case phrase ending in a period, standing as its own
# sentence: the SRD sets these bold and the PDF text drops the emphasis.
RUN_IN_LABEL = re.compile(r"[A-Z][A-Za-z'-]*(?: [A-Za-z'-]+){0,3}\.")


def tier_file(level: int) -> Path:
    return DATA / ("cantrips.yaml" if level == 0 else f"tier-{level}.yaml")


def read_entries(path: Path) -> tuple[str, dict[str, str]]:
    """Split an existing file into its header comment and per-spell blocks,
    keeping the text of each block exactly as written."""
    if not path.exists():
        return "", {}
    lines = path.read_text(encoding="utf-8").splitlines()
    try:
        first = next(i for i, l in enumerate(lines) if ENTRY_START.match(l))
    except StopIteration:
        return "\n".join(lines).rstrip() + "\n", {}

    # Drop the "spells:" key from the header — it is re-emitted below.
    head = lines[:first]
    while head and head[-1].strip() in ("", "spells:"):
        head.pop()
    header = "\n".join(head).rstrip()
    entries: dict[str, str] = {}
    name, buffer = None, []
    for line in lines[first:]:
        m = ENTRY_START.match(line)
        if m:
            if name:
                entries[name] = "\n".join(buffer).rstrip()
            name, buffer = m.group(1), [line]
        else:
            buffer.append(line)
    if name:
        entries[name] = "\n".join(buffer).rstrip()
    return header, entries


def quote(value: str) -> str:
    """Quote a YAML scalar only where it needs it."""
    if value == "" or value.lower() in {
        "y", "n", "yes", "no", "true", "false", "on", "off", "null", "none", "~",
    }:
        return f'"{value}"'
    if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 .+/()'-]*", value) and ":" not in value:
        return value
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def markup(text: str) -> str:
    return text.translate(TYPST_SPECIAL)


def block(paragraphs: list[str], indent: str = "      ") -> list[str]:
    """Render paragraphs as a YAML literal block.

    Sentences go on their own lines: Typst treats a single newline as a
    space, so the rendered paragraph is unaffected, but editing one sentence
    then shows up as a one-line diff. Bullets stay on one line each, since a
    wrapped continuation line would end the list item.
    """
    out: list[str] = []
    previous_was_list = False
    for n, para in enumerate(paragraphs):
        is_list = "•" in para
        # A blank line between two bullet paragraphs would end the list and
        # start a new one, so consecutive lists run together.
        if n and not (is_list and previous_was_list):
            out.append("")
        previous_was_list = is_list
        if is_list:
            lead, *items = para.split("•")
            if lead.strip():
                out.extend(indent + s for s in split_sentences(markup(lead.strip())))
                out.append("")
            out.extend(f"{indent}- {markup(i.strip())}" for i in items if i.strip())
        else:
            sentences = split_sentences(markup(para))
            # The SRD opens many paragraphs with a bold run-in label —
            # "Aquatic Adaptation.", "False Aura." — which the PDF text loses
            # entirely. Restore the emphasis and keep the label attached to
            # the sentence that follows it.
            if len(sentences) > 1 and RUN_IN_LABEL.fullmatch(sentences[0]):
                label = sentences.pop(0)
                sentences[0] = f"*{label}* {sentences[0]}"
            out.extend(indent + s for s in sentences)
    return out


def render(spell: dict, lists: list[str]) -> str:
    out = [f"  - name: {quote(spell['name'])}"]
    out.append(f"    tier: {spell['level']}")
    out.append(f"    school: {spell['school']}")
    out.append("    lists: [" + ", ".join(lists) + "]")
    if spell["ritual"]:
        out.append("    ritual: true")

    casting = srd.mfa_casting_time(spell)
    out.append(f"    casting-time: {casting if isinstance(casting, int) else quote(casting)}")
    out.append(f"    range: {quote(spell['range'])}")

    out.append("    components:")
    out.append("      letters: [" + ", ".join(spell["components"]["letters"]) + "]")
    if "material" in spell["components"]:
        out.append(f"      material: {quote(spell['components']['material'])}")

    out.append(f"    duration: {quote(spell['duration'])}")
    if spell["concentration"]:
        out.append("    concentration: true")

    out.append("    text: |")
    out.extend(block(spell["text"]))
    if spell["higher"]:
        out.append("    higher-tiers: |")
        out.extend(block([srd.to_tiers(spell["higher"])]))
    return "\n".join(out)


HEADER_TEMPLATE = """# {title}.
#
# Spells are listed alphabetically. `lists` says which MFA spell lists a
# spell appears on: Divine (cleric), Primal (druid), Arcane (wizard).
# An empty list means the spell was only castable by a 5e class MFA does
# not have, and needs a decision — see Rules/README.md.
#
# Casting time follows README task 2.1: {casting}. Any other SRD casting
# time carries over verbatim.
#
# Most entries here were migrated from the SRD by Rules/tools/srd_migrate.py.
# Hand-edit them freely; the tool only ever adds spells it cannot find.
"""


def header_for(level: int) -> str:
    title = "Cantrips (tier 0)" if level == 0 else f"Tier {level} spells"
    casting = (
        "a cantrip cast as an action is 2"
        if level == 0
        else f"an action or bonus action becomes {2 + level}"
    )
    return HEADER_TEMPLATE.format(title=title, casting=casting).rstrip()


def main(argv: list[str]) -> int:
    write = "--write" in argv

    text = srd.extract_text()
    spells = srd.parse_spells(text)
    known = {s["name"] for s in spells}
    resolved, unresolved = srd.resolve_lists(srd.parse_lists(text), known)
    if unresolved:
        print("could not resolve these class-list entries:", file=sys.stderr)
        for u in unresolved:
            print("   ", u, file=sys.stderr)
        return 1

    added: dict[int, list[str]] = {}
    kept = 0
    orphans: list[str] = []
    reactions: list[str] = []

    for level in range(0, 10):
        path = tier_file(level)
        header, existing = read_entries(path)
        kept += len(existing)
        blocks = dict(existing)

        for spell in (s for s in spells if s["level"] == level):
            if "reaction" in spell["casting_time"]:
                reactions.append(spell["name"])
            if spell["name"] in existing:
                continue
            lists = sorted(k for k in resolved if spell["name"] in resolved[k])
            if not lists:
                orphans.append(spell["name"])
            blocks[spell["name"]] = render(spell, lists)
            added.setdefault(level, []).append(spell["name"])

        if not blocks:
            continue
        body = "\n\n".join(blocks[n] for n in sorted(blocks))
        content = f"{header or header_for(level)}\n\nspells:\n{body}\n"
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")

    total = sum(len(v) for v in added.values())
    print(f"{'wrote' if write else 'would add'} {total} spells; kept {kept} existing")
    for level in sorted(added):
        print(f"  {tier_file(level).name:<14} +{len(added[level])}")

    print(f"\n{len(reactions)} reaction spells need rewriting by hand (task 2.2):")
    print("   ", ", ".join(sorted(reactions)))
    print(f"\n{len(orphans)} spells are on no Divine/Primal/Arcane list:")
    print("   ", ", ".join(sorted(orphans)))
    if not write:
        print("\nnothing written; re-run with --write")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
