# MFA Rules — writing and publishing

The rules are written as Markdown, laid out by Typst, and published as a PDF
attached to a tagged release. Nothing in the pipeline is binary, so every
change to the rules shows up as a readable `git diff`.

```
src/*.md      prose            --pandoc-->  build/generated/*.typ  --.
data/*.yaml   spells, monsters, tables ------------------------------+--typst--> build/MFA.pdf
template/*.typ  layout ---------------------------------------------'
```

## Building

```powershell
python tools/srd_index.py             # index every spell in the SRD PDF
python tools/srd_index.py --reactions # the ones that need rewriting by hand
python tools/srd_migrate.py           # show what a spell migration would add
python tools/srd_migrate.py --write   # add missing spells to data/spells/
python tools/srd_monsters.py          # same, for monsters
python tools/srd_monsters.py --write
```

Both tools only ever *add* entries, so they are safe to re-run and never
overwrite hand-written wording. They also skip anything listed in
`data/srd-migrated.txt`, which is what makes a deliberate deletion stick
rather than reappearing on the next run.

```powershell
./build.ps1              # build/MFA.pdf
./build.ps1 -Watch       # rebuild continuously while you write (src/, data/, template/)
./build.ps1 -Draft       # same, with a DRAFT watermark
./build.ps1 -Gaps        # list headings that have no content yet
./build.ps1 -Clean       # delete build/
./build.ps1 -Release v0.2.0
```

Requires [pandoc](https://pandoc.org) and [Typst](https://typst.app) on
PATH:

```powershell
winget install JohnMacFarlane.Pandoc
winget install Typst.Typst
```

`-Watch` runs two watchers: `typst watch` for the template and the YAML in
`data/`, and a child process that re-runs pandoc over `src/*.md`. Typst only
watches files it reads itself, and `src/*.md` is pandoc's input, not
Typst's — without the second watcher, editing prose does nothing. Ctrl+C
stops both.

Typst is pre-1.0 and its syntax still moves between minor releases, so
`build.ps1` warns if the installed version is not 0.15.x. Pin it when
upgrading deliberately, not by accident.

## Writing

### Where things live

| Path | What it is |
| --- | --- |
| `src/NN-name.md` | Prose. One file per chapter; the number sets the order. |
| `data/` | Spells, monsters and the ability score table, as YAML. |
| `template/` | Layout. `theme.typ` is the look, `statblock.typ` is spells and monsters, `book.typ` is the running order. |
| `tools/` | Small Python helpers used by the build. |
| `assets/` | Images. |
| `build/` | Output. Not committed. |
| `Brandon 5e.docx` | The original Word document, frozen. Read-only — `src/` is the source of truth now. |

Adding a chapter means adding a numbered file to `src/`. Nothing else needs
updating; `build.ps1` picks it up and the table of contents follows.

### One sentence per line

Start every sentence on its own line and never hard-wrap a paragraph:

```markdown
The judge decides how a spell interacts with an unusual situation.
Players should expect a ruling, not a debate.
```

Reword one sentence and the diff is one line. Hard-wrapped paragraphs
re-flow entirely and bury the actual change. Typst re-flows the text when it
lays out the page, so this has no effect on the PDF.

`python tools/semantic_linebreaks.py src/*.md` re-flows anything that has
drifted; `--check` reports instead of rewriting, which makes it usable as a
pre-commit hook.

### Prose or data?

Write it as **prose** in `src/` if it is explanation, procedure or flavour —
anything a person reads start to finish.

Put it in **`data/`** if it is a record with the same fields as hundreds of
others: spells, monsters, weapons, magic items. Three reasons:

- Bulk changes become a script instead of hundreds of hand-edits. "Every
  spell with casting time *1 action* becomes 2 + its tier" is a few lines
  over YAML and a reviewable field-by-field diff.
- The Foundry VTT system needs the same numbers. One source, two consumers,
  no drift; see `data/README.md`.
- Layout stays consistent for free, and changing it is one edit in
  `template/statblock.typ`.

A chapter pulls in data with a raw Typst block:

````markdown
```{=typst}
#render-spells("/data/spells/cantrips.yaml")
```
````

Available: `render-spells(path)`, `render-monsters(path)`, `render-armor()`,
`render-weapons()`, `render-ability-modifiers()`. See `data/README.md` for
the field reference.

### Full-width tables

Prose runs in two columns. A table wider than about four columns is cramped
there and should span the page instead, the way equipment tables do in most
rulebooks. Put a `#wide-next` marker in front of it:

````markdown
```{=typst}
#wide-next
```

| Name | Cost | Damage | Weight | Properties |
| ---- | ---- | ------ | ------ | ---------- |
````

The tables generated from `data/` are already full width.

Two things to know:

- **A wide table must fit on one page.** It becomes a float, and floats do
  not break. This is less limiting than it sounds — at full width rows stop
  wrapping, so tables get much shorter. The 37 weapons ran to two and a half
  cramped pages in a column and fit on one at full width. Split anything
  genuinely longer into its natural sections and make each one wide.
- **A float lands at the top of its page**, not where it sits in the text,
  so a table can appear just above the heading that introduces it. Printed
  rulebooks accept this. If a table has to stay put, leave it in the column.

Narrow tables — two or three columns — read better in the column. Don't mark
those.

### Images

Reference them relative to `src/`, so GitHub's preview resolves them too:

```markdown
![](../assets/image1.jpg)
```

## Publishing

The PDF is not committed on every build — it is a binary that changes on
every keystroke and would bloat the repository. Releases are tagged and the
PDF attached:

```powershell
./build.ps1 -Release v0.2.0
git tag -a v0.2.0 -m "Rules v0.2.0"
git push origin v0.2.0
gh release create v0.2.0 build/MFA-v0.2.0.pdf --title "Rules v0.2.0"
```

`-Release` prints these commands after it builds.

## Reading the original Word document in diffs

`.gitattributes` marks `*.docx` with a `word` diff driver. Enable it once per
clone:

```powershell
git config diff.word.textconv "pandoc --to=markdown"
```

## Known gaps

`./build.ps1 -Gaps` lists headings with nothing under them — 13 at the time
of the conversion, all of them pre-existing gaps in the Word document rather
than conversion damage.

### Spells needing hand attention

The SRD migration left four kinds of entry that a script cannot finish:

- **Reaction casting times** — Counterspell, Feather Fall, Hellish Rebuke
  and Shield. Their casting time is the string `reaction` and prints
  verbatim (README task 2.2).
- **No spell list** — Branding Smite, Compulsion, Divine Favor, Eldritch
  Blast, Enthrall, Find Steed, Glibness, Hellish Rebuke, Heroism, Hunter's
  Mark and Vicious Mockery have `lists: []`. In 5e only a bard, paladin,
  ranger, sorcerer or warlock could cast them, and MFA has none of those.
  Assign them a list or delete the entry.
- **Flattened tables** — Animate Objects, Confusion, Reincarnate and
  Control Weather each contain a table that the PDF text layer renders as a
  run-on sentence. They need rebuilding as real tables.
- **Dropped text** — the PDF's text layer omits "for each slo[t]" from
  Animal Friendship. Restored by hand against the printed SRD, and marked
  with a comment in the data file. It is the only instance a scan for stray
  single letters turned up, but it shows the text layer is not perfect.

One other thing carried over from the conversion still wants a decision:

- **Block quotes in `05-classes.md`.** Word indentation became Markdown block
  quotes (Fighting Styles, and similar lists). They may want to be indented
  lists or plain paragraphs instead.
