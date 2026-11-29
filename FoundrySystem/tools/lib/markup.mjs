/**
 * Turn the rules' text into HTML for Foundry's item descriptions.
 *
 * Covers what the rules actually use: paragraphs separated by blank lines,
 * one sentence per line (so lines in a paragraph join with spaces), "- "
 * bullet lists whose items may wrap onto indented lines, and bold and italic.
 * Rules/data text is Typst markup (*bold*, _italic_); the chapters are
 * Markdown (**bold**, *italic*).
 */

const escapeHTML = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * Text wrapped in a marker, where the markers sit at word boundaries, so
 * "snake_case" and "2*3*4" are left alone.
 */
const wrapped = marker => new RegExp(`(^|[^\\w])${marker}([^\\s${marker[marker.length - 1]}](?:[^${marker[marker.length - 1]}]*[^\\s${marker[marker.length - 1]}])?)${marker}(?=[^\\w]|$)`, "g");
const BOLD_TYPST = wrapped("\\*");
const ITALIC_TYPST = wrapped("_");
const BOLD_MARKDOWN = wrapped("\\*\\*");
const ITALIC_MARKDOWN = wrapped("\\*");

/** Typst emphasis: *bold* and _italic_. */
function typstInline(text) {
  return escapeHTML(text).replace(BOLD_TYPST, "$1<strong>$2</strong>").replace(ITALIC_TYPST, "$1<em>$2</em>");
}

/** Markdown emphasis: **bold** and *italic*. */
function markdownInline(text) {
  return escapeHTML(text).replace(BOLD_MARKDOWN, "$1<strong>$2</strong>").replace(ITALIC_MARKDOWN, "$1<em>$2</em>");
}

/**
 * Paragraphs and bullet lists, with a function for the emphasis inside them.
 * A line starting "- " opens a list item; an indented line continues it.
 */
function blocks(text, inline) {
  const html = [];
  for ( const block of String(text ?? "").replace(/\r\n/g, "\n").trim().split(/\n\s*\n/) ) {
    let paragraph = [];
    let items = null;
    const flushParagraph = () => {
      if ( paragraph.length ) html.push(`<p>${inline(paragraph.join(" "))}</p>`);
      paragraph = [];
    };
    const flushList = () => {
      if ( items ) html.push(`<ul>${items.map(item => `<li>${inline(item)}</li>`).join("")}</ul>`);
      items = null;
    };
    for ( const line of block.split("\n") ) {
      if ( /^- /.test(line) ) {
        flushParagraph();
        (items ??= []).push(line.slice(2).trim());
      }
      else if ( items && /^\s/.test(line) ) items[items.length - 1] += ` ${line.trim()}`;
      else {
        flushList();
        if ( line.trim() ) paragraph.push(line.trim());
      }
    }
    flushParagraph();
    flushList();
  }
  return html.join("\n");
}

/** HTML from a Rules/data text field (Typst markup). */
export function typstToHtml(text) {
  return text ? blocks(text, typstInline) : "";
}

/** HTML from a passage of a rules chapter (Markdown). */
export function markdownToHtml(text) {
  return text ? blocks(text, markdownInline) : "";
}
