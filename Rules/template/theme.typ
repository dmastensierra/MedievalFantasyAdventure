// Visual theme for the Medieval Fantasy Adventure rulebook.
//
// Everything about how the book *looks* lives here: page size, fonts,
// colours and heading styles. book.typ handles structure; statblock.typ
// handles the repeated game elements. Keeping them apart means a redesign
// never has to touch content.

// ---------------------------------------------------------------- palette

#let ink = rgb("#1a1613") // body text
#let accent = rgb("#7a2e2e") // headings, rules — oxblood
#let accent-light = rgb("#a85c3c")
#let muted = rgb("#6b6259") // captions, folios
#let panel = rgb("#f2ece0") // stat block / sidebar fill
#let panel-edge = rgb("#c9b99a")

// ------------------------------------------------------------------ fonts
//
// Listed most- to least-preferred; Typst falls through to whichever is
// installed, so the book still builds on a machine without the first choice.

#let body-font = ("Book Antiqua", "Palatino Linotype", "Georgia")
#let display-font = ("Cambria", "Constantia", "Georgia")
#let table-font = ("Cambria", "Georgia")

// ------------------------------------------------------------------ sizes

#let body-size = 9.75pt
#let leading = 0.62em

// ------------------------------------------------------------ pandoc glue
//
// Pandoc's Typst writer emits `#horizontalrule` for a Markdown thematic
// break and expects the template to define it. It is the only helper pandoc
// relies on (`pandoc -D typst` lists them).

#let horizontalrule = align(center, line(length: 35%, stroke: 0.6pt + panel-edge))

// -------------------------------------------------------------- full width
//
// Prose runs in two columns; a wide table should span both, the way it does
// in most rulebooks. `scope: "parent"` breaks the element out of its column
// and floats it to the top or bottom of the page, with the prose closing up
// underneath.
//
// Two things to know before reaching for this:
//
//  - A float cannot break across pages, so it is for tables that fit on
//    one. At full width rows rarely wrap, so a table that looked several
//    pages long squeezed into a column usually fits comfortably — the 37
//    weapons ran to two and a half cramped pages in-column and fit on one
//    at full width. For anything genuinely longer than a page, split it
//    into its natural sections and make each one wide.
//
//  - A float lands at the top (or bottom) of its page, not at the point in
//    the text where it was written. A table can therefore appear just above
//    the heading that introduces it. Printed rulebooks accept this; if a
//    particular table has to stay put, leave it in the column instead.
//
// `placement` takes top, bottom or auto.

#let wide(body, placement: top) = place(
  placement,
  scope: "parent",
  float: true,
  clearance: 1.3em,
  block(width: 100%, body),
)

// Marker a chapter can use to make the *next* Markdown table full width:
//
//     ```{=typst}
//     #wide-next
//     ```
//
//     | Name | Cost |
//     | ---- | ---- |
//
// build.ps1 rewrites the marker plus the table that follows into a #wide
// call. The binding below only exists so a stray marker degrades to nothing
// instead of failing the build.
#let wide-next = none

// --------------------------------------------------------------- the rule
//
// Apply with:  #show: book-theme.with(title: "...", draft: false)

#let book-theme(
  title: "Medieval Fantasy Adventure",
  subtitle: none,
  version: none,
  draft: false,
  body,
) = {
  set document(title: title, author: "Medieval Fantasy Adventure")

  set page(
    paper: "us-letter",
    margin: (top: 0.85in, bottom: 0.85in, inside: 0.8in, outside: 0.65in),
    binding: left,
    columns: 2,
    header: context {
      // No running head on the first page of a chapter.
      let here = counter(page).get().first()
      let chapters = query(heading.where(level: 1))
      let on-chapter-start = chapters.any(h => h.location().page() == here)
      if on-chapter-start { return }

      let before = chapters.filter(h => h.location().page() <= here)
      let name = if before.len() > 0 { upper(before.last().body) } else { upper(title) }

      set text(size: 7.5pt, fill: muted, font: display-font, tracking: 0.08em)
      grid(
        columns: (1fr, auto),
        align: (left, right),
        name, upper(title),
      )
      v(-0.55em)
      line(length: 100%, stroke: 0.4pt + panel-edge)
    },
    footer: context {
      set align(center)
      set text(size: 8.5pt, fill: muted, font: display-font)
      counter(page).display("1")
    },
  )

  set text(font: body-font, size: body-size, fill: ink, lang: "en", hyphenate: true)
  set par(justify: true, leading: leading, spacing: 0.75em, first-line-indent: (amount: 1.1em, all: false))

  set list(indent: 0.6em, spacing: 0.6em)
  set enum(indent: 0.6em, spacing: 0.6em)

  // ------------------------------------------------------------- headings

  set heading(numbering: none)

  // Level 1 — chapter opener. Starts a new page and spans both columns.
  show heading.where(level: 1): it => {
    pagebreak(weak: true)
    place(
      top,
      scope: "parent",
      float: true,
      clearance: 1.6em,
      block(width: 100%)[
        #set align(center)
        #line(length: 100%, stroke: 1.2pt + accent)
        #v(0.35em)
        #text(font: display-font, size: 26pt, weight: "bold", fill: accent, tracking: 0.02em)[
          #upper(it.body)
        ]
        #v(0.35em)
        #line(length: 100%, stroke: 1.2pt + accent)
      ],
    )
  }

  show heading.where(level: 2): it => block(above: 1.4em, below: 0.55em)[
    #set text(font: display-font, size: 14pt, weight: "bold", fill: accent)
    #it.body
    #v(-0.5em)
    #line(length: 100%, stroke: 0.6pt + accent-light)
  ]

  show heading.where(level: 3): it => block(above: 1.1em, below: 0.4em)[
    #set text(font: display-font, size: 11pt, weight: "bold", fill: accent-light)
    #it.body
  ]

  show heading.where(level: 4): it => block(above: 0.9em, below: 0.3em)[
    #set text(font: display-font, size: 9.75pt, weight: "bold", style: "italic", fill: ink)
    #it.body
  ]

  // ------------------------------------------------------ tables & figures

  set table(
    stroke: (x, y) => (
      top: if y == 0 { 0.9pt + accent } else if y == 1 { 0.5pt + panel-edge } else { 0pt },
      bottom: 0.4pt + panel-edge.lighten(35%),
    ),
    inset: (x: 0.4em, y: 0.4em),
    fill: (x, y) => if calc.odd(y) { panel.lighten(55%) },
  )
  show table: set text(font: table-font, size: 8.5pt, hyphenate: false)
  // Justified, hyphenated text in a narrow cell turns "piercing" into
  // "pierc-ing". Cells are short enough that ragged-right reads better.
  show table: set par(justify: false, leading: 0.5em)
  show table.cell.where(y: 0): set text(weight: "bold", fill: accent)

  set figure(gap: 0.7em)
  show figure.caption: set text(size: 8pt, fill: muted, style: "italic")

  // Pandoc wraps every Markdown table in a figure, and a figure does not
  // break across pages by default — a long table then overflows the column
  // and prints on top of whatever follows. Let them break.
  show figure.where(kind: table): set block(breakable: true)
  show figure.where(kind: table): set figure(placement: none)

  // ---------------------------------------------------------------- misc

  show link: set text(fill: accent)
  set quote(block: true)
  show quote: it => block(
    inset: (left: 1em, y: 0.35em),
    stroke: (left: 2pt + panel-edge),
    text(style: "italic", it.body),
  )

  if draft {
    set page(background: rotate(
      -30deg,
      text(size: 90pt, fill: accent.transparentize(92%), weight: "bold")[DRAFT],
    ))
  }

  body
}

// Title page and table of contents. Kept out of book-theme so the front
// matter can be reordered or dropped without touching the styling.

#let front-matter(title: "", subtitle: none, version: none, cover: none) = {
  set page(header: none, footer: none, columns: 1)
  set align(center + horizon)

  if cover != none {
    block(width: 100%, height: 100%)[
      #set align(center + horizon)
      #image(cover, width: 100%, fit: "contain")
    ]
  } else {
    block[
      #line(length: 60%, stroke: 1.5pt + accent)
      #v(0.6em)
      #text(font: display-font, size: 40pt, weight: "bold", fill: accent)[#upper(title)]
      #if subtitle != none [
        #v(0.8em)
        #text(font: display-font, size: 15pt, fill: muted, style: "italic")[#subtitle]
      ]
      #v(0.6em)
      #line(length: 60%, stroke: 1.5pt + accent)
      #if version != none [
        #v(2em)
        #text(font: display-font, size: 10pt, fill: muted)[#version]
      ]
    ]
  }

  pagebreak()

  set align(top + left)
  counter(page).update(1)

  text(font: display-font, size: 20pt, weight: "bold", fill: accent)[Contents]
  v(0.6em)
  columns(2)[
    #show outline.entry.where(level: 1): it => {
      v(0.55em, weak: true)
      text(font: display-font, weight: "bold", fill: accent, it)
    }
    #outline(title: none, depth: 2)
  ]
  pagebreak()
}
