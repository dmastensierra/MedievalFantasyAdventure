// Everything a generated chapter file needs in scope.
//
// Typst evaluates each file as its own module, so an included chapter cannot
// see anything defined in book.typ. build.ps1 therefore prepends
//
//     #import "/template/prelude.typ": *
//
// to every generated chapter. That gives a chapter the theme helpers pandoc
// depends on (horizontalrule) plus the render- functions a writer can call
// from a ```{=typst} block in the Markdown source.

#import "theme.typ": *
#import "statblock.typ": *
#import "tables.typ": *

// --------------------------------------------------------------------- data

#let modifiers = yaml("/data/ability-modifiers.yaml").modifiers

// Renders a string of Typst markup held in a YAML field. Lets spell and
// monster text in the data files use *bold* and _italic_ the same way the
// Markdown chapters do.
#let md(value) = if value == none { none } else { eval(value.trim(), mode: "markup") }

// ---------------------------------------------------------------- rendering
//
// Call these from a chapter, e.g.
//
//     ```{=typst}
//     #render-spells("/data/spells/cantrips.yaml")
//     ```

// `list` filters to one spell list, so a chapter section such as "Tier 1
// Divine Spells" can draw from the whole tier's file:
//
//     #render-spells("/data/spells/tier-1.yaml", list: "Divine")
//
// Omit it to render every spell in the file.
#let render-spells(path, list: none) = {
  let all = yaml(path).spells
  let selected = if list == none { all } else {
    all.filter(s => list in s.at("lists", default: ()))
  }
  for s in selected {
    spell(
      name: s.name,
      tier: s.at("tier", default: 0),
      school: s.at("school", default: none),
      lists: s.at("lists", default: ()),
      casting-time: s.at("casting-time", default: none),
      range: s.at("range", default: none),
      components: s.at("components", default: none),
      duration: s.at("duration", default: none),
      concentration: s.at("concentration", default: false),
      ritual: s.at("ritual", default: false),
    )[
      #md(s.at("text", default: none))
      #let higher = s.at("higher-tiers", default: none)
      #if higher != none [
        #parbreak()
        #text(weight: "bold", style: "italic")[At Higher Tiers.]
        #md(higher)
      ]
    ]
  }
}

#let render-monsters(path) = {
  for m in yaml(path).monsters {
    monster(
      name: m.name,
      size: m.at("size", default: none),
      kind: m.at("kind", default: none),
      alignment: m.at("alignment", default: none),
      ac: m.at("ac", default: none),
      hp: m.at("hp", default: none),
      speed: m.at("speed", default: none),
      morale: m.at("morale", default: none),
      abilities: m.at("abilities", default: none),
      modifiers: modifiers,
      saves: m.at("saves", default: none),
      skills: m.at("skills", default: none),
      damage-vulnerabilities: m.at("damage-vulnerabilities", default: none),
      damage-resistances: m.at("damage-resistances", default: none),
      damage-immunities: m.at("damage-immunities", default: none),
      condition-immunities: m.at("condition-immunities", default: none),
      senses: m.at("senses", default: none),
      languages: m.at("languages", default: none),
      traits: m.at("traits", default: ()).map(t => (name: t.name, text: md(t.text))),
      actions: m.at("actions", default: ()).map(a => (name: a.name, text: md(a.text))),
      reactions: m.at("reactions", default: ()).map(r => (name: r.name, text: md(r.text))),
      legendary-actions: m.at("legendary-actions", default: ()).map(
        l => (name: l.name, text: md(l.text))),
    )
  }
}

// The ability score reference table (README tasks 3.1 and 4).
#let render-ability-modifiers() = modifier-table(modifiers)

#let equipment = yaml("/data/equipment.yaml")
#let render-armor() = armor-table(equipment.armor)
#let render-weapons() = weapons-table(equipment.weapons)
