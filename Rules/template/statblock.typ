// Rendering for the repeated game elements: spells and monsters.
//
// These functions are the only place that decides what a spell or a monster
// *looks like*. The content itself lives as data in Rules/data/, so a layout
// change never means editing 300 entries, and a data fix never means editing
// layout.

#import "theme.typ": accent, accent-light, panel, panel-edge, muted, ink, display-font, body-font

// ------------------------------------------------------------------ spells

// Casting time is stored as a number of segments, per MFA's house rule that
// 5e's "1 action" / "1 bonus action" becomes 2 + the spell's tier. Anything
// non-numeric (notably "reaction") is printed verbatim.
#let format-casting-time(value) = {
  if type(value) == int [#value #if value == 1 [segment] else [segments]] else [#value]
}

#let format-components(components) = {
  if components == none { return [--] }
  let letters = components.at("letters", default: ())
  let material = components.at("material", default: none)
  let joined = letters.join(", ")
  if material != none [#joined (#material)] else [#joined]
}

#let spell(
  name: "",
  tier: 0,
  school: none,
  lists: (),
  casting-time: none,
  range: none,
  components: none,
  duration: none,
  concentration: false,
  ritual: false,
  body,
) = block(breakable: true, above: 1.1em, below: 1.1em, width: 100%)[
  // The name and the stat lines stay together — splitting a four-line
  // header across a column break makes a spell very hard to scan. The
  // description below is free to break.
  #block(breakable: false, width: 100%)[
    #text(font: display-font, size: 11pt, weight: "bold", fill: accent-light)[#name]
    #if ritual [ #text(size: 8pt, fill: muted, style: "italic")[(ritual)]]

    #v(-0.35em)
    #text(size: 8.25pt, style: "italic", fill: muted)[
      #if tier == 0 [#school cantrip] else [Tier #tier #school]
      #if lists.len() > 0 [ · #lists.join(", ")]
    ]

    #v(0.2em)
    #set par(first-line-indent: 0em, leading: 0.5em)
    #set text(size: 8.5pt)
    #grid(
      columns: (auto, 1fr),
      column-gutter: 0.6em,
      row-gutter: 0.45em,
      text(weight: "bold")[Casting Time], format-casting-time(casting-time),
      text(weight: "bold")[Range], [#range],
      text(weight: "bold")[Components], format-components(components),
      text(weight: "bold")[Duration],
      [#if concentration [Concentration, ]#duration],
    )
  ]

  #v(0.3em)
  #set par(first-line-indent: (amount: 1.1em, all: false), leading: 0.6em)
  #set text(size: 9.25pt)
  #body
]

// ---------------------------------------------------------------- monsters

// MFA uses its own ability modifier progression, so a monster's printed
// modifier is looked up rather than computed with 5e's (score - 10) / 2.
// The table is data (Rules/data/ability-modifiers.yaml) and is passed in.
#let ability-modifier(score, table) = {
  let hit = table.find(row => score >= row.min and score <= row.max)
  if hit == none { return "--" }
  if hit.modifier >= 0 { "+" + str(hit.modifier) } else { str(hit.modifier) }
}

#let ability-row(abilities, modifiers) = {
  let keys = ("str", "dex", "con", "int", "wis", "cha")
  set text(size: 8.25pt)
  table(
    columns: (1fr,) * 6,
    align: center,
    stroke: none,
    fill: none,
    inset: (x: 0.2em, y: 0.35em),
    ..keys.map(k => text(weight: "bold", fill: accent)[#upper(k)]),
    ..keys.map(k => {
      let score = abilities.at(k)
      [#score (#ability-modifier(score, modifiers))]
    })
  )
}

#let named-entry(name, text-body) = block(below: 0.45em, width: 100%)[
  #set par(first-line-indent: 0em)
  #text(weight: "bold", style: "italic")[#name.] #text-body
]

#let section-rule(label) = block(above: 0.6em, below: 0.4em, width: 100%)[
  #text(font: display-font, size: 10pt, weight: "bold", fill: accent)[#label]
  #v(-0.55em)
  #line(length: 100%, stroke: 0.6pt + accent-light)
]

// Morale prints as a signed score, or as a dash for a creature that never
// checks — one that does not know pain or death.
#let format-morale(value) = {
  if value == none { return none }
  if type(value) == int {
    if value >= 0 { [+#value] } else { [#value] }
  } else [--- #text(size: 7.5pt, style: "italic", fill: muted)[never checks]]
}

// `Challenge` is deliberately absent — MFA drops it, and hit points are
// expressed as dice (2 x CR d8) at data-entry time instead.
#let monster(
  name: "",
  size: none,
  kind: none,
  alignment: none,
  ac: none,
  hp: none,
  speed: none,
  morale: none,
  abilities: none,
  modifiers: (),
  saves: none,
  skills: none,
  damage-vulnerabilities: none,
  damage-resistances: none,
  damage-immunities: none,
  condition-immunities: none,
  senses: none,
  languages: none,
  traits: (),
  actions: (),
  reactions: (),
  legendary-actions: (),
) = block(
  breakable: true,
  width: 100%,
  fill: panel,
  stroke: (left: 2.5pt + accent, rest: 0.5pt + panel-edge),
  inset: (x: 0.75em, y: 0.7em),
  above: 1.2em,
  below: 1.2em,
)[
  #set par(first-line-indent: 0em, leading: 0.55em, spacing: 0.45em)
  #set text(size: 8.75pt)

  #text(font: display-font, size: 13pt, weight: "bold", fill: accent)[#name]
  #v(-0.4em)
  #text(size: 8pt, style: "italic", fill: muted)[#size #kind#if alignment != none [, #alignment]]

  #v(0.15em)
  #line(length: 100%, stroke: 0.6pt + accent-light)

  #if ac != none [*Armor Class* #ac \ ]
  #if hp != none [*Hit Points* #hp \ ]
  #if speed != none [*Speed* #speed \ ]
  #if morale != none [*Morale* #format-morale(morale)]

  #v(0.15em)
  #line(length: 100%, stroke: 0.6pt + accent-light)
  #if abilities != none [#ability-row(abilities, modifiers)]
  #line(length: 100%, stroke: 0.6pt + accent-light)
  #v(0.2em)

  #if saves != none [*Saving Throws* #saves \ ]
  #if skills != none [*Skills* #skills \ ]
  #if damage-vulnerabilities != none [*Damage Vulnerabilities* #damage-vulnerabilities \ ]
  #if damage-resistances != none [*Damage Resistances* #damage-resistances \ ]
  #if damage-immunities != none [*Damage Immunities* #damage-immunities \ ]
  #if condition-immunities != none [*Condition Immunities* #condition-immunities \ ]
  #if senses != none [*Senses* #senses \ ]
  #if languages != none [*Languages* #languages]

  #if traits.len() > 0 [
    #v(0.35em)
    #for t in traits [#named-entry(t.name, t.text)]
  ]

  #if actions.len() > 0 [
    #section-rule("Actions")
    #for a in actions [#named-entry(a.name, a.text)]
  ]

  #if reactions.len() > 0 [
    #section-rule("Reactions")
    #for r in reactions [#named-entry(r.name, r.text)]
  ]

  #if legendary-actions.len() > 0 [
    #section-rule("Legendary Actions")
    #for l in legendary-actions [
      // The first entry is the unnamed preamble explaining how many
      // legendary actions the creature gets.
      #if l.name == "" [#l.text #parbreak()] else [#named-entry(l.name, l.text)]
    ]
  ]
]

// The ability modifier reference table that opens the monster chapter.
#let modifier-table(modifiers) = figure(
  table(
    columns: (auto, auto),
    align: center,
    table.header([Score], [Modifier]),
    ..modifiers
      .map(row => {
        let label = if row.min == row.max { str(row.min) } else { str(row.min) + "–" + str(row.max) }
        let value = if row.modifier >= 0 { "+" + str(row.modifier) } else { str(row.modifier) }
        (label, value)
      })
      .flatten()
  ),
  caption: [MFA ability score modifiers.],
)
