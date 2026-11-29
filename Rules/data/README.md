# Rules data

Records with repeating fields — spells, monsters, the ability score table —
live here as YAML rather than in the prose. Typst reads YAML natively, so
these files are consumed directly by the template with no generation step
and no intermediate file to fall out of sync.

Text fields are **Typst markup**, not Markdown, though for the formatting
that appears in rules text they are the same: `*bold*` and `_italic_` both
work. Use a `|` block for anything longer than a line.

The Foundry system is the second consumer. `npm run build` in
`FoundrySystem/` reads these files, validates them, and writes what the
character sheet uses; see [FoundrySystem/README.md](../../FoundrySystem/README.md).

## Files read only by the Foundry system

These hold the numbers the character sheet calculates with. The chapters stay
the source for wording; each file's header lists its fields.

| File | Holds | Checked against |
| --- | --- | --- |
| `skills.yaml` | every skill, its category (core or ancillary) and attributes | `src/06-skills.md` |
| `proficiency.yaml` | proficiency and expertise bonus by level | the table in `src/06-skills.md` |
| `classes.yaml` | hit dice, saves, skill lists, spellcasting limits | `src/05-classes.md` |
| `races.yaml` | speed, darkvision, ability limits and increases, class restrictions | `src/03-races.md` |
| `gear.yaml` | adventuring gear and tools, with light sources, containers and bundles | |
| `encumbrance.yaml` | carrying capacity and encumbrance levels | |
| `alignments.yaml` | the nine alignments a character can take | `src/08-alignment.md` |
| `rest.yaml` | the good rest check: DCs by sleeping arrangement, and what gives disadvantage | the table in `src/11-adventuring.md` |
| `damage-types.yaml` | the thirteen damage types, for damage type fields | `src/12-encounters-and-combat.md` |

`npm test` in `FoundrySystem/` compares each file with its chapter wherever
both state a value, so a change to one without the other is caught.

### Guesses

Where a chapter does not settle a value yet, the entry carries a `guess:`
field saying what was assumed:

```yaml
- { level: 13, proficiency: +5, expertise: +9, guess: extrapolated past the chapter's table }
```

`npm run build` lists every guess. When the chapter later states the value,
the tests fail until the YAML matches and the `guess:` is removed, so a guess
never quietly outlives the rule it stood in for.

## `ability-modifiers.yaml`

The modifier progression, used for both the reference table at the start of
the monster chapter and every monster's printed modifiers. Ranges are
inclusive and must not overlap; a score outside every range renders as `--`.

```yaml
modifiers:
  - { min: 13, max: 15, modifier: +1 }
```

Currently covers 3–20, as the Word document did. Scores 1–2 and 21–25 are
still an open design decision — see the note in the file.

## `spells/*.yaml`

One file per tier — `cantrips.yaml`, `tier-1.yaml` … `tier-9.yaml` — with
`lists` saying which spell lists each spell appears on. Entries are
alphabetical. Top-level key is `spells:`.

Most entries were migrated from the SRD by `Rules/tools/srd_migrate.py`.
Edit them freely: the tool only ever *adds* spells it cannot already find by
name, so hand-written wording survives a re-run.

Tier is the unit of organisation rather than list, because a spell can be on
several lists at once (Detect Magic is Divine, Primal and Arcane) and would
otherwise have to be written out three times. A chapter section that covers
one list filters at render time:

```
#render-spells("/data/spells/tier-1.yaml", list: "Divine")
```

Omit `list:` to render every spell in the file.

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | |
| `tier` | yes | `0` for a cantrip |
| `school` | | Enchantment, Evocation, … |
| `lists` | | `[Divine]`, `[Divine, Arcane]`, … |
| `casting-time` | | An integer number of segments, or a string. MFA replaces 5e's "1 action" and "1 bonus action" with `2 + tier`. Any other SRD casting time carries over verbatim — Mending is `1 minute` in the SRD and stays that way. Spells that were a *reaction* need rewriting; leave them as the string `reaction` and they print verbatim. |
| `range` | | Free text |
| `components` | | `letters: [V, S, M]` plus optional `material:` |
| `duration` | | Free text |
| `concentration` | | `true` prefixes "Concentration," to the duration |
| `ritual` | | `true` marks the spell as a ritual |
| `text` | yes | The description |
| `higher-tiers` | | Rendered as the "At Higher Tiers" paragraph |

## `equipment.yaml`

Two top-level keys, `armor:` and `weapons:`. Both render full width across
both columns via `#render-armor()` and `#render-weapons()`.

`category` groups rows under a subheading in the table — "Light Armor",
"Martial Melee Weapons" — and controls the order they appear in.

| Field | Applies to | Notes |
| --- | --- | --- |
| `name`, `category`, `cost`, `weight` | both | |
| `ac`, `stealth`, `rest`, `arcane` | armor | Free text. `rest` and `arcane` must be quoted — bare `Yes`/`No` are YAML booleans. |
| `damage`, `damage-type` | weapons | Stored separately (`1d8` + `slashing`) so an attack roll can use the dice without parsing a sentence. They render joined. |
| `properties` | weapons | A list: `[Finesse, light, "thrown (range 20/60)"]`. Renders comma-joined. |

An omitted or empty field renders as `--`.

Cost and weight are display strings (`5 gp`, `1/4 lb.`) because that is how
the book prints them. The Foundry build parses them into copper pieces and
pounds, and fails on any it cannot read, so keep them in the forms already
used: `5 gp`, `1,000 gp`, `2 lb.`, `1/4 lb.`, `1½ lb.`. `gear.yaml` follows the
same convention.

## `monsters/*.yaml`

One file per creature type — `beasts.yaml`, `undead.yaml`, … — entries
alphabetical. Top-level key is `monsters:`.

Migrated from the SRD by `Rules/tools/srd_monsters.py`.

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | |
| `size`, `kind`, `alignment` | | The italic line under the name |
| `morale` | | MFA's own field, not in the SRD. An integer from -10 (flees unless cornered) through 0 (average) to +10 (fanatical), or the string `never` for a creature that does not check morale because it does not know pain or death. |
| `ac` | | Free text, e.g. `13 (hide armor)` |
| `hp` | | `Xd8`, X being twice the SRD challenge rating. CR 0 and 1/8 are `1d4`, CR 1/4 is `1d6`. |
| `speed` | | Free text |
| `abilities` | | Raw scores only: `{ str: 16, dex: 12, ... }` |
| `saves`, `skills`, `senses`, `languages` | | Free text |
| `damage-vulnerabilities`, `damage-resistances`, `damage-immunities`, `condition-immunities` | | Free text |
| `traits`, `actions`, `reactions`, `legendary-actions` | | Lists of `{ name, text }`. A legendary-actions entry with an empty name is the preamble saying how many the creature gets. |
| `srd-cr` | | The source challenge rating. Not printed; kept so hit points can be recomputed if the rule changes. |

Two deliberate absences:

- **No `challenge` field.** MFA drops the Challenge line.
- **No stored modifiers.** `STR 16` prints as `16 (+2)` because the modifier
  is looked up from `ability-modifiers.yaml` at render time. Change the
  progression and every stat block in the book follows.

### Morale seeds

The values are a starting point for the review in README task 3.6, not
final. `srd_monsters.py` derives them from the creature's type, how used to
winning it is (challenge rating), and a list of individual overrides.

Intelligence decides only whether a creature checks morale *at all*. It is
deliberately not used to scale the score: a black bear is not clever and
still runs from someone shouting at it, so cowardice and stupidity are not
the same axis.

## The migration ledger

`srd-migrated.txt` lists every entry the migration tools have written. They
skip anything on that list even if it is no longer in the data files, so a
spell or monster you delete on purpose stays deleted instead of reappearing
on the next run. To pull something back from the SRD, delete its line and
re-run the tool.
