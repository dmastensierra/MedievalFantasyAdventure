# Rules data

Records with repeating fields — spells, monsters, the ability score table —
live here as YAML rather than in the prose. Typst reads YAML natively, so
these files are consumed directly by the template with no generation step
and no intermediate file to fall out of sync.

Text fields are **Typst markup**, not Markdown, though for the formatting
that appears in rules text they are the same: `*bold*` and `_italic_` both
work. Use a `|` block for anything longer than a line.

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
the book prints them. Splitting them into value and unit is worth doing when
the Roll20 sheet needs arithmetic on them — it is not needed for the PDF.

## `monsters/*.yaml`

Grouped by creature type. Top-level key is `monsters:`.

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | |
| `size`, `kind`, `alignment` | | The italic line under the name |
| `ac` | | Free text, e.g. `13 (hide armor)` |
| `hp` | | `Xd8`, where X is twice the source challenge rating. CR 1/2 → `1d8`, CR 3 → `6d8`. |
| `speed` | | Free text |
| `abilities` | | Raw scores only: `{ str: 16, dex: 12, ... }` |
| `saves`, `skills`, `senses`, `languages` | | Free text |
| `traits`, `actions`, `reactions` | | Lists of `{ name, text }` |
| `srd-cr` | | The source challenge rating. Not printed; kept so hit points can be recomputed if the rule changes. |

Two deliberate absences:

- **No `challenge` field.** MFA drops the Challenge line entirely.
- **No stored modifiers.** `STR 16` prints as `16 (+2)` because the modifier
  is looked up from `ability-modifiers.yaml` at render time. Change the
  progression and every stat block in the book follows.
