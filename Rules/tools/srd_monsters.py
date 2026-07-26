"""Parse monster stat blocks out of SRD5.1-CCBY4.0License.pdf.

Companion to srd.py, which handles spells; this module reuses its text
extraction and paragraph recovery and adds the stat-block grammar.

A stat block in the text layer looks like this, with the run-in bold that
separates one trait from the next lost entirely:

    Aboleth
    Large aberration, lawful evil
    Armor Class 17 (natural armor) Hit Points 135 (18d10 + 36) Speed 10 ft.
    STR DEX CON INT WIS CHA 21 (+5) 9 (-1) ...
    Saving Throws Con +6, ... Challenge 10 (5,900 XP)
    Amphibious. The aboleth can breathe air and water. Mucous Cloud. While ...
    Actions
    Multiattack. The aboleth makes three tentacle attacks. Tentacle. Melee ...

So the size-and-type line is the anchor, the labelled fields are pulled out
by name, and traits and actions are split back apart on their Title Case
run-in labels.
"""

from __future__ import annotations

import re
import sys
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import srd  # noqa: E402

SIZE_LINE = re.compile(
    r"^(?P<size>Tiny|Small|Medium|Large|Huge|Gargantuan) "
    r"(?P<type>[a-z][a-z ]*?)(?: \((?P<tag>[^)]*)\))?, (?P<alignment>.+?)"
    r"(?=\s+Armor Class |$)"
)

PAGE_HEADING = re.compile(r"^Monsters \([A-Z]\) ")

# A monster's body runs to the next stat block, but the last one in a run is
# followed by whatever chapter comes next. Stop there instead of swallowing
# it — without this, Ogre Zombie absorbs the whole conditions appendix.
SECTION_BREAK = re.compile(r"^Appendix\b")

# Stat blocks that are not monsters: these two sit inside magic item
# descriptions (the Deck of Many Things and the Ebony Fly figurine) rather
# than in the monster list, and belong with those items if they are ever
# migrated.
NOT_MONSTERS = {"Avatar of Death", "Giant Fly"}

# Trailing run of capitalised words in the paragraph before the size line.
NAME_TAIL = re.compile(
    r"((?:[A-Z][A-Za-z'/-]*)(?: (?:of|the|and|in|from)? ?[A-Z][A-Za-z'/-]*)*)$"
)

# The SRD prints a group heading — "Angels", "Dragons, Chromatic" — on the
# same line as the first creature under it. There is nothing in the text
# layer to tell a heading from part of a name, so the affected entries are
# listed explicitly rather than guessed at with a prefix rule (which would
# also wrongly strip "Black Dragon" from "Black Dragon Wyrmling").
GROUP_HEADINGS = {
    "Angels Deva": "Deva",
    "Animated Objects Animated Armor": "Animated Armor",
    "Chromatic Black Dragon Ancient Black Dragon": "Ancient Black Dragon",
    "Demons Balor": "Balor",
    "Devils Barbed Devil": "Barbed Devil",
    "Dinosaurs Plesiosaurus": "Plesiosaurus",
    "Elementals Air Elemental": "Air Elemental",
    "Fungi Shrieker": "Shrieker",
    "Genies Djinni": "Djinni",
    "Ghouls Ghast": "Ghast",
    "Giants Cloud Giant": "Cloud Giant",
    "Golems Clay Golem": "Clay Golem",
    "Green Dragon Ancient Green Dragon": "Ancient Green Dragon",
    "Hags Green Hag": "Green Hag",
    "Lycanthropes Werebear": "Werebear",
    "Mephits Dust Mephit": "Dust Mephit",
    "Metallic Brass Dragon Ancient Brass Dragon": "Ancient Brass Dragon",
    "Mummies Mummy": "Mummy",
    "Nagas Guardian Naga": "Guardian Naga",
    "Bronze Dragon Ancient Bronze Dragon": "Ancient Bronze Dragon",
    "Copper Dragon Ancient Copper Dragon": "Ancient Copper Dragon",
    "Gold Dragon Ancient Gold Dragon": "Ancient Gold Dragon",
    "Silver Dragon Ancient Silver Dragon": "Ancient Silver Dragon",
    "Red Dragon Ancient Red Dragon": "Ancient Red Dragon",
    "White Dragon Ancient White Dragon": "Ancient White Dragon",
    "Oozes Black Pudding": "Black Pudding",
    "Skeletons Skeleton": "Skeleton",
    "Sphinxes Androsphinx": "Androsphinx",
    "Vampires Vampire": "Vampire",
    "Zombies Zombie": "Zombie",
}

FIELDS = (
    "Armor Class",
    "Hit Points",
    "Speed",
    "Saving Throws",
    "Skills",
    "Damage Vulnerabilities",
    "Damage Resistances",
    "Damage Immunities",
    "Condition Immunities",
    "Senses",
    "Languages",
    "Challenge",
)
FIELD_ALTERNATION = "|".join(re.escape(f) for f in FIELDS)

ABILITY_ROW = re.compile(
    r"STR DEX CON INT WIS CHA\s+"
    + r"\s+".join([r"(\d+) \([+-]\d+\)"] * 6)
)

SECTIONS = ("Actions", "Reactions", "Legendary Actions")

# A trait or action name: Title Case words, optional lowercase connectives,
# an optional parenthetical such as "(3/Day)" or "(Recharge 5-6)", then a
# full stop. Requiring every significant word to be capitalised is what
# stops ordinary sentences ("The hand can't attack.") matching.
LABEL = (
    r"[A-Z][A-Za-z'-]*"
    r"(?:[ ](?:and|of|the|or|in|from|to|with)[ ][A-Z][A-Za-z'-]*|[ ][A-Z][A-Za-z'/-]*){0,4}"
    r"(?:[ ]\([^)]{1,40}\))?"
)
ENTRY_SPLIT = re.compile(rf"(?<=[.!?]) (?={LABEL}\. )")
ENTRY = re.compile(rf"^(?P<name>{LABEL})\.\s+(?P<text>.+)$", re.S)


def _clean_name(previous: str) -> str:
    name = PAGE_HEADING.sub("", previous).strip()
    m = NAME_TAIL.search(name)
    if m:
        name = m.group(1)
    return GROUP_HEADINGS.get(name, name)


def _split_entries(text: str) -> list[dict]:
    entries = []
    for chunk in ENTRY_SPLIT.split(text.strip()):
        chunk = chunk.strip()
        if not chunk:
            continue
        m = ENTRY.match(chunk)
        if m:
            entries.append({"name": m.group("name"), "text": m.group("text").strip()})
        elif entries:
            # Prose with no label of its own continues the previous entry.
            entries[-1]["text"] += " " + chunk
        else:
            entries.append({"name": "", "text": chunk})
    return entries


def _parse_fields(text: str) -> dict:
    """Pull the labelled stat lines out of one run of text."""
    found: dict[str, str] = {}
    matches = list(re.finditer(rf"\b({FIELD_ALTERNATION})\s+", text))
    for n, m in enumerate(matches):
        end = matches[n + 1].start() if n + 1 < len(matches) else len(text)
        found[m.group(1)] = text[m.end() : end].strip()
    return found


def _raw_name(previous: str) -> str:
    """The name exactly as it sits at the end of the preceding paragraph."""
    stripped = PAGE_HEADING.sub("", previous).strip()
    m = NAME_TAIL.search(stripped)
    return m.group(1) if m else stripped


def parse_monsters(text: str) -> list[dict]:
    paras = srd.paragraphs(text)
    starts = [i for i, p in enumerate(paras) if SIZE_LINE.match(p)]
    monsters = []

    for n, i in enumerate(starts):
        head = SIZE_LINE.match(paras[i])
        if n + 1 < len(starts):
            end = starts[n + 1] - 1
            # The next monster's name is usually its own paragraph, but a
            # column break can leave it stuck on the end of this monster's
            # last one. Keep the paragraph and cut the name off it, rather
            # than dropping a whole block of actions with it.
            tail_para = PAGE_HEADING.sub("", paras[end]).strip()
            trailing = _raw_name(paras[end])
            remainder = tail_para[: len(tail_para) - len(trailing)].strip()
            body = paras[i:end] + ([remainder] if remainder else [])
        else:
            body = paras[i:]

        cut = next((k for k, p in enumerate(body) if SECTION_BREAK.match(p)), None)
        if cut is not None:
            body = body[:cut]

        # Where does the ability row sit? Everything before it is stat
        # lines, everything after is traits and sections.
        joined = " ".join(body)
        abilities_match = ABILITY_ROW.search(joined)
        if not abilities_match:
            continue

        before = joined[: abilities_match.start()]
        after = joined[abilities_match.end() :]

        fields = _parse_fields(before)
        # Saving Throws through Challenge usually follow the ability row.
        fields.update(_parse_fields(after))
        rest = after
        first_field = re.search(rf"\b({FIELD_ALTERNATION})\s+", after)
        if first_field:
            challenge = re.search(r"\bChallenge\s+[^ ]+(?: \([^)]*\))?", after)
            rest = after[challenge.end() :] if challenge else ""

        name = _clean_name(paras[i - 1])
        if name in NOT_MONSTERS:
            continue

        monster = {
            "name": name,
            "size": head.group("size"),
            "type": head.group("type").strip(),
            "tag": head.group("tag"),
            "alignment": head.group("alignment").strip(),
            "abilities": {
                key: int(abilities_match.group(k + 1))
                for k, key in enumerate(("str", "dex", "con", "int", "wis", "cha"))
            },
            **{
                key.lower().replace(" ", "_"): value
                for key, value in fields.items()
                if key != "Challenge"
            },
            # Challenge is the last labelled field, so the raw capture runs
            # on into the traits; keep only the rating and its XP value.
            "challenge": (
                re.match(r"[\d/]+(?: \([^)]*\))?", fields.get("Challenge", "") or "")
                or re.match("", "")
            ).group(0),
        }

        # Split the remainder into traits and the named sections.
        sections: dict[str, str] = {"traits": ""}
        current = "traits"
        for piece in re.split(rf"\b({'|'.join(SECTIONS)})\b(?=\s+[A-Z])", rest):
            if piece in SECTIONS:
                current = piece.lower().replace(" ", "_")
                sections[current] = ""
            else:
                sections[current] = sections.get(current, "") + piece

        for key in ("traits", "actions", "reactions", "legendary_actions"):
            monster[key] = _split_entries(sections.get(key, ""))
        monsters.append(monster)

    return monsters


def challenge_rating(challenge: str) -> Fraction | None:
    m = re.match(r"(\d+)/(\d+)|(\d+)", challenge.strip())
    if not m:
        return None
    if m.group(1):
        return Fraction(int(m.group(1)), int(m.group(2)))
    return Fraction(int(m.group(3)))


def mfa_hit_points(cr: Fraction | None) -> str:
    """README task 3.3: hit points become Xd8 where X is twice the challenge
    rating. The smallest ratings would round to nothing, so 0 and 1/8 become
    1d4 and 1/4 becomes 1d6."""
    if cr is None:
        return ""
    if cr <= Fraction(1, 8):
        return "1d4"
    if cr == Fraction(1, 4):
        return "1d6"
    return f"{int(cr * 2)}d8"


# --------------------------------------------------------------------- morale
#
# README task 3.5 asks for a morale score from -10 (flees unless cornered)
# through 0 (average) to +10 (fanatical), and a marker for creatures that
# never check morale at all because they do not know pain or death.
#
# These are seed values, not final ones: task 3.6 is a human pass over all
# of them. The heuristic below is deliberately simple and is written out
# here so it is obvious why any given creature got the number it did.

MINDLESS_TYPES = {"construct", "ooze", "plant", "undead"}

# An animated or mindless thing checks no morale. The cut is on Intelligence
# rather than type alone: a skeleton (Int 6) and a zombie (Int 3) never
# check, but a vampire (Int 17) or a treant (Int 12) has enough sense of
# self-preservation to break off a fight.
MINDLESS_INTELLIGENCE = 10

# Base morale by creature type.
TYPE_MORALE = {
    "aberration": 4,
    "beast": -2,
    "celestial": 7,
    "construct": 0,
    "dragon": 5,
    "elemental": 5,
    "fey": 1,
    "fiend": 6,
    "giant": 3,
    "humanoid": 0,
    "monstrosity": 2,
    "ooze": 0,
    "plant": 2,
    "undead": 5,
}

# Creatures whose disposition the type alone gets wrong.
NAME_MORALE = {
    "Commoner": -6,
    "Noble": -4,
    "Bandit": -2,
    "Cultist": 5,
    "Cult Fanatic": 8,
    "Acolyte": 1,
    "Guard": 1,
    "Thug": 0,
    "Scout": 0,
    "Spy": 0,
    "Tribal Warrior": 2,
    "Berserker": 7,
    "Gladiator": 5,
    "Knight": 6,
    "Veteran": 5,
    "Assassin": 4,
    "Archmage": 4,
    "Mage": 2,
    "Priest": 3,
    "Druid": 3,
    "Warhorse": 3,
    "Mastiff": 2,
    "Blink Dog": 1,
    "Lemure": 10,
    "Imp": 2,
    "Quasit": 2,
    "Kobold": -4,
    "Goblin": -3,
    "Grimlock": 0,
    "Hobgoblin": 4,
    "Bugbear": 2,
    "Gnoll": 2,
    "Orc": 3,
    "Lizardfolk": 1,
    "Sahuagin": 3,
    "Duergar": 3,
    "Drow": 2,
}


def seed_morale(monster: dict) -> int | str:
    """A starting morale score, or "never" for creatures that do not check.

    Intelligence decides only whether a creature checks morale *at all* —
    whether there is a mind there to know pain and death. It is deliberately
    not used to scale the score itself: a black bear is not clever and still
    runs from someone shouting at it, so cowardice and stupidity are not the
    same axis. What is left is the creature's nature (its type), how used to
    winning it is (challenge rating), and a list of individual overrides
    where neither of those captures how a creature actually behaves.
    """
    name = monster["name"]
    intelligence = monster["abilities"]["int"]

    if monster["type"] in MINDLESS_TYPES and intelligence < MINDLESS_INTELLIGENCE:
        return "never"

    if name in NAME_MORALE:
        return NAME_MORALE[name]

    morale = TYPE_MORALE.get(monster["type"], 0)

    cr = challenge_rating(monster["challenge"])
    if cr is not None:
        if cr >= 10:
            morale += 2
        elif cr >= 5:
            morale += 1
        elif cr >= 1:
            morale += 1
        elif cr <= Fraction(1, 4):
            morale -= 1

    return max(-10, min(10, morale))


# ------------------------------------------------------------------ migration

from yamlgen import (  # noqa: E402
    block,
    markup,
    quote,
    read_entries,
    read_ledger,
    update_ledger,
)

DATA = srd.RULES / "data" / "monsters"

FILE_FOR_TYPE = {
    "aberration": "aberrations",
    "beast": "beasts",
    "celestial": "celestials",
    "construct": "constructs",
    "dragon": "dragons",
    "elemental": "elementals",
    "fey": "fey",
    "fiend": "fiends",
    "giant": "giants",
    "humanoid": "humanoids",
    "monstrosity": "monstrosities",
    "ooze": "oozes",
    "plant": "plants",
    "undead": "undead",
}

# The SRD sets these italic; the text layer drops the emphasis.
ATTACK_LEAD = re.compile(
    r"\b((?:Melee|Ranged|Melee or Ranged) (?:Weapon|Spell) Attack:|Hit:)"
)


def _entry_text(text: str) -> str:
    return ATTACK_LEAD.sub(r"_\1_", text)


def _render_entries(key: str, entries: list[dict]) -> list[str]:
    if not entries:
        return []
    out = [f"    {key}:"]
    for entry in entries:
        name = entry["name"]
        out.append(f"      - name: {quote(name)}" if name else "      - name: \"\"")
        out.append("        text: |")
        out.extend(block([_entry_text(entry["text"])], indent="            "))
    return out


def render(monster: dict) -> str:
    kind = monster["type"]
    if monster["tag"]:
        kind = f"{kind} ({monster['tag']})"

    cr = challenge_rating(monster["challenge"])
    out = [
        f"  - name: {quote(monster['name'])}",
        f"    size: {monster['size']}",
        f"    kind: {quote(kind)}",
        f"    alignment: {quote(monster['alignment'])}",
    ]
    if cr is not None:
        out.append(f"    srd-cr: {quote(str(cr))}  # not printed; kept so hp can be recomputed")
    morale = monster["morale"]
    out.append(f"    morale: {morale if isinstance(morale, int) else quote(morale)}")
    out.append(f"    ac: {quote(monster.get('armor_class', ''))}")
    out.append(f"    hp: {mfa_hit_points(cr)}  # 2 x CR, per README task 3.3")
    out.append(f"    speed: {quote(monster.get('speed', ''))}")
    a = monster["abilities"]
    out.append(
        "    abilities: {{ str: {str}, dex: {dex}, con: {con},"
        " int: {int}, wis: {wis}, cha: {cha} }}".format(**a)
    )
    for field, key in (
        ("saving_throws", "saves"),
        ("skills", "skills"),
        ("damage_vulnerabilities", "damage-vulnerabilities"),
        ("damage_resistances", "damage-resistances"),
        ("damage_immunities", "damage-immunities"),
        ("condition_immunities", "condition-immunities"),
        ("senses", "senses"),
        ("languages", "languages"),
    ):
        value = monster.get(field)
        if value:
            out.append(f"    {key}: {quote(markup(value))}")

    out.extend(_render_entries("traits", monster["traits"]))
    out.extend(_render_entries("actions", monster["actions"]))
    out.extend(_render_entries("reactions", monster["reactions"]))
    out.extend(_render_entries("legendary-actions", monster["legendary_actions"]))
    return "\n".join(out)


HEADER = """\
# {title}.
#
# Migrated from the SRD by Rules/tools/srd_monsters.py. Hand-edit freely:
# the tool never touches an entry that already exists, and never re-adds one
# listed in Rules/data/srd-migrated.txt.
#
# MFA transforms, per README task 3:
#   - hit points are Xd8, X being twice the SRD challenge rating (3.3)
#   - there is no Challenge line; `srd-cr` is kept but not printed (3.4)
#   - ability modifiers are looked up from ability-modifiers.yaml at render
#     time rather than stored, so they follow MFA's progression (3.2)
#   - `morale` is a seed value awaiting review (3.5, 3.6). `never` means the
#     creature does not check morale at all.
"""


def main(argv: list[str]) -> int:
    write = "--write" in argv
    monsters = parse_monsters(srd.extract_text())
    for m in monsters:
        m["morale"] = seed_morale(m)

    migrated = read_ledger("monster")
    by_file: dict[str, list[dict]] = {}
    for m in monsters:
        by_file.setdefault(FILE_FOR_TYPE.get(m["type"], "other"), []).append(m)

    added: dict[str, int] = {}
    kept = 0
    for stem, group in sorted(by_file.items()):
        path = DATA / f"{stem}.yaml"
        header, existing = read_entries(path)
        kept += len(existing)
        blocks = dict(existing)
        for m in group:
            if m["name"] in existing or m["name"] in migrated:
                continue
            blocks[m["name"]] = render(m)
            added[stem] = added.get(stem, 0) + 1
        if not blocks:
            continue
        body = "\n\n".join(blocks[n] for n in sorted(blocks))
        title = stem.replace("-", " ").capitalize()
        content = f"{header or HEADER.format(title=title).rstrip()}\n\nmonsters:\n{body}\n"
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")

    if write:
        update_ledger("monster", {m["name"] for m in monsters})

    total = sum(added.values())
    print(f"{'wrote' if write else 'would add'} {total} monsters; kept {kept} existing")
    for stem in sorted(added):
        print(f"  {stem + '.yaml':<18} +{added[stem]}")

    never = [m["name"] for m in monsters if m["morale"] == "never"]
    print(f"\n{len(never)} never check morale: {', '.join(sorted(never))}")
    if not write:
        print("\nnothing written; re-run with --write")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
