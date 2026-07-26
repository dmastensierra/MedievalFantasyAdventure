"""Shared helpers for writing Rules/data/*.yaml from parsed SRD content.

Used by srd_migrate.py (spells) and srd_monsters.py (monsters). Both write
files that are meant to be hand-edited afterwards, so the output aims to be
readable and to diff well rather than to be minimal.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from semantic_linebreaks import split_sentences  # noqa: E402

# Characters Typst reads as markup. Rules text is eval'd as markup so that
# *bold* and _italic_ work, which means these have to be escaped.
TYPST_SPECIAL = str.maketrans({c: "\\" + c for c in "#$@\\`<>"})

ENTRY_START = re.compile(r"^  - name: (.+?)\s*$")

# A short Title Case phrase ending in a period, standing as its own
# sentence: the SRD sets these bold and the PDF text drops the emphasis.
RUN_IN_LABEL = re.compile(r"[A-Z][A-Za-z'-]*(?: [A-Za-z'-]+){0,3}\.")

# Bare words that YAML would otherwise read as booleans or null.
YAML_RESERVED = {
    "y", "n", "yes", "no", "true", "false", "on", "off", "null", "none", "~",
}


def quote(value: str) -> str:
    """Quote a YAML scalar only where it needs it."""
    if value == "" or value.lower() in YAML_RESERVED:
        return f'"{value}"'
    if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 .+/()'-]*", value) and ":" not in value:
        return value
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def markup(text: str) -> str:
    return text.translate(TYPST_SPECIAL)


def block(paragraphs: list[str], indent: str = "      ") -> list[str]:
    """Render paragraphs as the body of a YAML literal block.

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


def read_entries(path: Path) -> tuple[str, dict[str, str]]:
    """Split an existing data file into its header comment and per-entry
    blocks, keeping the text of each block exactly as written.

    This is what lets the migration tools be re-run safely: an entry that is
    already present is copied through untouched, so hand-written wording is
    never overwritten.
    """
    if not path.exists():
        return "", {}
    lines = path.read_text(encoding="utf-8").splitlines()
    try:
        first = next(i for i, l in enumerate(lines) if ENTRY_START.match(l))
    except StopIteration:
        return "\n".join(lines).rstrip() + "\n", {}

    # Drop the collection key from the header — it is re-emitted by the
    # caller.
    head = lines[:first]
    while head and (head[-1].strip() == "" or head[-1].rstrip().endswith(":")):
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


# ---------------------------------------------------------------- the ledger
#
# The migration tools skip anything they can already find in the data files.
# On its own that means deleting an entry you do not want brings it straight
# back on the next run. The ledger records every name a tool has ever
# written, so a deletion is understood as a decision and stays deleted.
#
# It is plain text and committed, so removing a line is how you ask for an
# entry to be migrated again.

LEDGER = Path(__file__).resolve().parent.parent / "data" / "srd-migrated.txt"

LEDGER_HEADER = """\
# Every SRD entry the migration tools have written, as "kind: name".
#
# Written by Rules/tools/srd_migrate.py and srd_monsters.py. They skip
# anything listed here even if it is no longer in the data files, so an
# entry you delete on purpose stays deleted.
#
# To pull something back from the SRD, delete its line and re-run the tool.
"""


def read_ledger(kind: str) -> set[str]:
    if not LEDGER.exists():
        return set()
    prefix = kind + ": "
    return {
        line[len(prefix) :].strip()
        for line in LEDGER.read_text(encoding="utf-8").splitlines()
        if line.startswith(prefix)
    }


def update_ledger(kind: str, names: set[str]) -> None:
    entries: set[str] = set()
    if LEDGER.exists():
        entries = {
            line.strip()
            for line in LEDGER.read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.startswith("#")
        }
    entries |= {f"{kind}: {name}" for name in names}
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    LEDGER.write_text(
        LEDGER_HEADER + "\n" + "\n".join(sorted(entries)) + "\n",
        encoding="utf-8",
        newline="\n",
    )
