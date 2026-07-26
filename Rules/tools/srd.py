"""Parse SRD5.1-CCBY4.0License.pdf into structured spell data.

Shared by srd_index.py (reporting) and srd_migrate.py (writing YAML).

The SRD is typeset in two columns, so `pdftotext -layout` interleaves them.
Plain `pdftotext` keeps reading order but puts roughly one word per line —
except that blank lines still mark real paragraph breaks. Rejoining words
between blank lines therefore recovers the paragraph structure, which is
what makes it possible to separate a spell's description from its
"At Higher Levels" paragraph.

Requires pdftotext (poppler).
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

RULES = Path(__file__).resolve().parent.parent
PDF = RULES / "SRD5.1-CCBY4.0License.pdf"

# MFA has three casters — cleric, druid and wizard — and one spell list each.
CLASS_TO_LIST = {"Cleric": "Divine", "Druid": "Primal", "Wizard": "Arcane"}

FOOTER = re.compile(r"\s*System Reference Document 5\.1(\s+\d+)?\s*")

# A spell name is letters, spaces, apostrophes, slashes and hyphens — no
# punctuation and no digits. Bounding it that tightly is what keeps the
# pattern from matching a body paragraph that happens to run into the next
# spell's header.
NAME = r"(?P<name>[A-Z][A-Za-z'/ -]{0,38}?)"
LEVEL_SCHOOL = (
    r"(?:(?P<level>\d)(?:st|nd|rd|th)-+level\s+(?P<school>\w+)"
    r"|(?P<cantrip_school>\w+)\s+cantrip)"
)
RITUAL = r"(?P<ritual>\s+\(ritual\))?"

# Does this paragraph *begin* a spell entry?
HEADER_START = re.compile(rf"^{NAME}\s+{LEVEL_SCHOOL}{RITUAL}(?:\s|$)")

# The full block, once enough paragraphs have been joined to contain it.
HEADER = re.compile(
    rf"^{NAME}\s+{LEVEL_SCHOOL}{RITUAL}"
    r"\s+Casting Time:\s*(?P<casting_time>.+?)"
    r"\s+Range:\s*(?P<range>.+?)"
    # "Component:" singular is an SRD typo, in Contagion.
    r"\s+Components?:\s*(?P<components>.+?)"
    r"\s+Duration:\s*(?P<duration>.+?)$"
)

# Marks the scaling paragraph; MFA prints it as "At Higher Tiers".
HIGHER = re.compile(r"^At Higher Levels\.\s*")

CLASS_HEADING = re.compile(
    r"^(Bard|Cleric|Druid|Paladin|Ranger|Sorcerer|Warlock|Wizard) Spells$"
)
LEVEL_HEADING = re.compile(r"^(?:Cantrips \(0 Level\)|(\d)(?:st|nd|rd|th) Level)$")


def extract_text() -> str:
    if not PDF.exists():
        raise SystemExit(f"not found: {PDF}")
    with tempfile.TemporaryDirectory() as tmp:
        txt = Path(tmp) / "srd.txt"
        subprocess.run(
            ["pdftotext", "-enc", "UTF-8", str(PDF), str(txt)],
            check=True,
            stderr=subprocess.DEVNULL,
        )
        raw = txt.read_text(encoding="utf-8")
    # The SRD sets "2nd-level" with a run of four different hyphen
    # characters - ASCII hyphen, soft hyphen, U+2010 and U+2011 - so any
    # pattern matching on it has to normalise them first. Soft hyphens are
    # discretionary line-break hints and are dropped outright.
    raw = raw.replace("­", "")
    # A compound-word hyphen is set as a run of several hyphen characters, so
    # map them all to ASCII and then collapse the run - otherwise "15-foot"
    # comes out as "15---foot".
    for dash in "‐‑‒":
        raw = raw.replace(dash, "-")
    raw = re.sub(r"-{2,}", "-", raw)
    # Real en and em dashes are punctuation. Typst writes them as -- and ---
    # and renders the correct glyph.
    raw = raw.replace("–", "--").replace("—", "---")
    raw = raw.replace("−", "-")
    for quote in "‘’`":
        raw = raw.replace(quote, "'")
    for quote in "“”":
        raw = raw.replace(quote, '"')
    return raw.replace(" ", " ")


# Where a column break falls between a spell's last paragraph and the next
# spell's name, the two run together. The name then sits at the very end of
# a body paragraph, which is specific enough to split on.
TRAILING_HEADER = re.compile(
    # Bullet items end without punctuation, so any word character will do as
    # the left boundary; the lookahead is specific enough on its own.
    r"(?<=[\w.!?)']) (?=[A-Z][A-Za-z'/ -]{0,38}?"
    r"(?: \d(?:st|nd|rd|th)-+level \w+| \w+ cantrip)"
    r"(?: \(ritual\))?$)"
)

PAGE_NUMBER = re.compile(r"^\d{1,3}$")

SECTION_HEADING = "Spell Descriptions"

# What follows the last spell (Zone of Truth). Without this the final
# spell's body swallows the whole rest of the document.
SECTION_END = re.compile(r"^Traps\b")


def paragraphs(text: str) -> list[str]:
    """Rejoin the one-word-per-line output into paragraphs."""
    out: list[str] = []
    buffer: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped:
            buffer.append(stripped)
        elif buffer:
            out.append(" ".join(buffer))
            buffer = []
    if buffer:
        out.append(" ".join(buffer))

    cleaned: list[str] = []
    for para in out:
        para = FOOTER.sub(" ", para).strip()
        if not para or PAGE_NUMBER.match(para):
            continue
        # The section heading runs straight into the first spell's name, and
        # unlike a sentence ending it gives the split below nothing to
        # anchor on ("Spell | Descriptions Acid Arrow 2nd-level evocation").
        # Peel it off first.
        if para.startswith(SECTION_HEADING):
            cleaned.append(SECTION_HEADING)
            para = para[len(SECTION_HEADING) :].strip()
            if not para:
                continue
        # A paragraph that is *already* a header must be left alone —
        # otherwise the split fires inside the name itself, since the second
        # word of "Charm Person 1st-level enchantment" satisfies the same
        # pattern ("Charm | Person 1st-level enchantment").
        if HEADER_START.match(para):
            cleaned.append(para)
            continue

        # Otherwise split once. The lookahead is anchored to the end of the
        # paragraph, so at most one header can be trailing, and the leftmost
        # match keeps the whole spell name together.
        cleaned.extend(p for p in TRAILING_HEADER.split(para, maxsplit=1) if p)

    # A paragraph broken across a column shows up as two paragraphs split
    # mid-sentence ("At any" / "time for the duration..."). Rejoin where one
    # ends without terminal punctuation and the next opens lower case.
    merged: list[str] = []
    for para in cleaned:
        if (
            merged
            # Terminal punctuation, optionally inside a closing bracket or
            # quote. A bare ")" does not end a sentence — "any Wisdom
            # (Perception)" runs on into "checks you make...".
            and not re.search(r"[.!?:][\"')\]]?$", merged[-1])
            and re.match(r"[a-z]", para)
        ):
            merged[-1] = f"{merged[-1]} {para}"
        else:
            merged.append(para)
    return merged


def _split_components(value: str) -> dict:
    material = None
    m = re.search(r"\((.+)\)\s*$", value)
    if m:
        material = m.group(1).strip()
        value = value[: m.start()].strip()
    letters = [p.strip() for p in value.split(",") if p.strip()]
    out: dict = {"letters": letters}
    if material:
        out["material"] = material
    return out


def _split_duration(value: str) -> tuple[str, bool, str]:
    """Return (duration, concentration, body-that-ran-on).

    The duration is the last stat line, so where a spell's description
    begins on the same line it lands in the same capture — "Instantaneous
    You touch a living creature...". Durations never contain an internal
    capitalised word, so the first one marks the start of the description.
    """
    overflow = ""
    parts = re.split(r"\s+(?=[A-Z])", value.strip(), maxsplit=1)
    if len(parts) == 2 and parts[0]:
        value, overflow = parts[0], parts[1]

    m = re.match(r"Concentration,\s*(.+)$", value.strip(), re.I)
    if m:
        return m.group(1).strip(), True, overflow
    return value.strip(), False, overflow


def parse_spells(text: str) -> list[dict]:
    paras = paragraphs(text)
    heading = "Spell Descriptions"
    try:
        start = next(i for i, p in enumerate(paras) if p.startswith(heading))
    except StopIteration:
        raise SystemExit("could not find the Spell Descriptions section")
    paras = paras[start:]
    paras[0] = paras[0][len(heading) :].strip()
    if not paras[0]:
        paras = paras[1:]
    end = next((i for i, p in enumerate(paras) if SECTION_END.match(p)), len(paras))
    paras = paras[:end]

    spells: list[dict] = []
    i = 0
    while i < len(paras):
        if not HEADER_START.match(paras[i]):
            i += 1
            continue
        # The four stat lines sometimes wrap into the next paragraph or two,
        # so join forward until Duration: turns up.
        chunk, j = paras[i], i
        while "Duration:" not in chunk and j + 1 < len(paras) and j - i < 3:
            j += 1
            chunk = f"{chunk} {paras[j]}"
        m = HEADER.match(chunk)
        if not m:
            i += 1
            continue

        duration, concentration, overflow = _split_duration(m.group("duration"))
        spell = {
            "name": m.group("name").strip(),
            "level": int(m.group("level")) if m.group("level") else 0,
            "school": (m.group("school") or m.group("cantrip_school")).lower(),
            "ritual": bool(m.group("ritual")),
            "casting_time": m.group("casting_time").strip(),
            "range": m.group("range").strip(),
            "components": _split_components(m.group("components")),
            "duration": duration,
            "concentration": concentration,
            "text": [],
            "higher": None,
        }

        if overflow:
            if HIGHER.match(overflow):
                spell["higher"] = HIGHER.sub("", overflow).strip()
            else:
                spell["text"].append(overflow)

        # Body runs until the next spell header.
        k = j + 1
        while k < len(paras):
            if HEADER_START.match(paras[k]):
                break
            if HIGHER.match(paras[k]):
                spell["higher"] = HIGHER.sub("", paras[k]).strip()
            elif spell["higher"] is not None:
                # "At Higher Levels" is the last thing in a spell entry, so
                # anything after it is a continuation of that paragraph, not
                # a return to the description.
                spell["higher"] += " " + paras[k]
            else:
                spell["text"].append(paras[k])
            k += 1

        spells.append(spell)
        i = k
    return spells


def parse_lists(text: str) -> dict[str, dict[int, list[str]]]:
    """The per-class spell lists at the end of the SRD.

    Words of a spell name are indented two spaces; a new name starts at
    three. That distinction is the only thing separating one name from the
    next, so callers should validate the result against parse_spells().
    """
    lines = text.splitlines()
    start = next(i for i, l in enumerate(lines) if l.strip() == "Spell Lists")
    end = next(i for i, l in enumerate(lines[start:], start) if "Spell Descriptions" in l)

    lists: dict[str, dict[int, list[str]]] = {}
    cls: str | None = None
    level: int | None = None
    current: list[str] = []

    def flush() -> None:
        nonlocal current
        if current and cls is not None and level is not None:
            lists.setdefault(cls, {}).setdefault(level, []).append(" ".join(current))
        current = []

    # In this section the footer arrives one word per line, so it has to be
    # dropped line by line rather than matched as a phrase. Skipping the
    # lines outright keeps the indentation of the names either side intact.
    footer_words = {"System", "Reference", "Document", "5.1"}

    for line in lines[start:end]:
        body = line.strip()
        if not body or body in footer_words or PAGE_NUMBER.match(body):
            continue
        if CLASS_HEADING.match(body):
            flush()
            cls = CLASS_HEADING.match(body).group(1)
            continue
        if LEVEL_HEADING.match(body):
            flush()
            m = LEVEL_HEADING.match(body)
            level = int(m.group(1)) if m.group(1) else 0
            continue
        if cls is None:
            continue
        indent = len(line) - len(line.lstrip())
        if indent >= 3 or not current:
            flush()
        current.append(body)
    flush()
    return lists


def resolve_lists(
    raw_lists: dict[str, dict[int, list[str]]], known: set[str]
) -> tuple[dict[str, set[str]], list[str]]:
    """Map class lists onto MFA's Divine/Primal/Arcane.

    Column breaks occasionally run two names together. The set of real spell
    names from parse_spells() is used as a dictionary to split them back
    apart; anything still unrecognised is returned for reporting rather than
    silently dropped.
    """
    resolved: dict[str, set[str]] = {v: set() for v in CLASS_TO_LIST.values()}
    unresolved: list[str] = []

    for cls, levels in raw_lists.items():
        spell_list = CLASS_TO_LIST.get(cls)
        for names in levels.values():
            for name in names:
                if name in known:
                    if spell_list:
                        resolved[spell_list].add(name)
                    continue
                parts = _segment(name, known)
                if parts is None:
                    unresolved.append(f"{cls}: {name}")
                elif spell_list:
                    resolved[spell_list].update(parts)
    return resolved, unresolved


def _segment(name: str, known: set[str]) -> list[str] | None:
    """Greedily split a run-together string into known spell names."""
    words = name.split()
    out: list[str] = []
    i = 0
    while i < len(words):
        for length in range(min(5, len(words) - i), 0, -1):
            candidate = " ".join(words[i : i + length])
            if candidate in known:
                out.append(candidate)
                i += length
                break
        else:
            return None
    return out or None


def mfa_casting_time(spell: dict) -> int | str:
    """README task 2.1: 5e's '1 action' and '1 bonus action' become 2 plus
    the spell's tier. Every other casting time carries over verbatim."""
    if re.fullmatch(r"1 (bonus )?action", spell["casting_time"]):
        return 2 + spell["level"]
    return spell["casting_time"]


def to_tiers(text: str) -> str:
    """Reword the SRD's slot-and-level scaling boilerplate as MFA tiers.

    Applied only to the "At Higher Levels" paragraph. Cantrip scaling talks
    about *character* level and must not be touched, which is why this is
    never run over the body text.
    """
    text = re.sub(
        r"using a spell slot of (\d+)(st|nd|rd|th) level or higher",
        r"at \1\2 tier or higher",
        text,
    )
    text = re.sub(r"for each slot level above", "for each tier above", text)
    return re.sub(r"\bspell slot\b", "tier", text)
