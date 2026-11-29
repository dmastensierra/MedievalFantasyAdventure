/**
 * Shrink a value's text until it fits its box (Requirements, Appearance 4-6).
 *
 * Each element marked .mfa-fit starts at its stylesheet font size, 16px or
 * more for values, and steps down a pixel at a time, never below 12px.
 */

/** The smallest a value's text may become (Requirements, Appearance 6). */
export const MIN_FONT_SIZE = 12;

/** Room a dropdown's arrow takes from its text. */
const SELECT_ARROW = 20;

let canvas;

/** The text an element shows. */
function shownText(element) {
  if ( element instanceof HTMLSelectElement ) return element.selectedOptions[0]?.textContent ?? "";
  if ( element instanceof HTMLInputElement ) return element.value;
  return element.textContent;
}

/** Fit one element's text to its width. */
export function fitText(element) {
  element.style.fontSize = "";
  const style = getComputedStyle(element);
  const available = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    - (element instanceof HTMLSelectElement ? SELECT_ARROW : 0);
  if ( available <= 0 ) return; // Not laid out, e.g. on a hidden tab.

  canvas ??= document.createElement("canvas");
  const context = canvas.getContext("2d");
  const text = shownText(element);
  const largest = parseFloat(style.fontSize);
  let size = largest;
  while ( size > MIN_FONT_SIZE ) {
    context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    if ( context.measureText(text).width <= available ) break;
    size -= 1;
  }
  if ( size !== largest ) element.style.fontSize = `${size}px`;
}

/** Fit every .mfa-fit element under a root. */
export function fitAll(root) {
  for ( const element of root.querySelectorAll(".mfa-fit") ) fitText(element);
}
