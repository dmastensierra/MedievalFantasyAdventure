// Data-driven reference tables: armor and weapons.
//
// These run full width across both columns, the way equipment tables do in
// most rulebooks. At full width the rows do not wrap, which is what makes
// them fit on a page at all — the same data squeezed into a single column
// ran to two and a half pages of hyphenated fragments.

#import "theme.typ": accent, accent-light, panel, panel-edge, muted, display-font, wide

// A category heading inside a table — "Light Armor", "Martial Melee
// Weapons" — spanning every column.
#let category-row(label, span) = table.cell(
  colspan: span,
  fill: panel,
  align: left,
  text(style: "italic", weight: "bold", fill: accent)[#label],
)

// Emits header, then the rows grouped under their category heading.
#let grouped-table(items, columns: (), align: (), headers: (), cells: none) = {
  let span = headers.len()
  let body = ()
  let current = none
  for item in items {
    let category = item.at("category", default: none)
    if category != current {
      current = category
      if category != none { body.push(category-row(category, span)) }
    }
    body += cells(item)
  }
  table(
    columns: columns,
    align: align,
    table.header(..headers),
    ..body,
  )
}

#let dash = text(fill: muted)[--]
#let field(item, key) = {
  let value = item.at(key, default: "")
  if value == "" { dash } else { value }
}

// --------------------------------------------------------------------- armor

#let armor-table(armor) = wide(
  figure(
    grouped-table(
      armor,
      columns: (1.6fr, 0.7fr, 1.5fr, 1fr, 0.6fr, 0.7fr, 0.8fr),
      align: (left, right, left, center, center, center, right),
      headers: ([Item], [Cost], [Armor Class (AC)], [Stealth], [Rest], [Arcane], [Weight]),
      cells: item => (
        item.name,
        field(item, "cost"),
        field(item, "ac"),
        field(item, "stealth"),
        field(item, "rest"),
        field(item, "arcane"),
        field(item, "weight"),
      ),
    ),
    caption: [Armor and shields.],
  ),
)

// ------------------------------------------------------------------- weapons

#let weapons-table(weapons) = wide(
  figure(
    grouped-table(
      weapons,
      columns: (1.3fr, 0.7fr, 1.3fr, 0.7fr, 3fr),
      align: (left, right, left, right, left),
      headers: ([Name], [Cost], [Damage], [Weight], [Properties]),
      cells: item => {
        let damage = item.at("damage", default: "")
        let kind = item.at("damage-type", default: "")
        (
          item.name,
          field(item, "cost"),
          if damage == "" { dash } else [#damage #kind],
          field(item, "weight"),
          {
            let properties = item.at("properties", default: ())
            if properties.len() == 0 { dash } else { properties.join(", ") }
          },
        )
      },
    ),
    caption: [Weapons.],
  ),
)
