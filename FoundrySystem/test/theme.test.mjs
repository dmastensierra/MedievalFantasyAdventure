/**
 * The sheet's colors meet contrast guidelines in both themes
 * (Requirements, Appearance 2).
 *
 * Reads the color tokens from styles/mfa.css and checks each pairing the
 * sheet uses: WCAG AA's 4.5:1 for text, and 3:1 for borders and other parts
 * of the interface.
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const css = await readFile(new URL("../system/styles/mfa.css", import.meta.url), "utf8");

/** The --mfa-* color tokens declared in the first rule whose selector matches. */
function tokens(selectorPattern) {
  const rule = css.match(new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `no rule matching ${selectorPattern} in mfa.css`);
  return Object.fromEntries([...rule[1].matchAll(/--mfa-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2]]));
}

const light = tokens("\\n\\.application\\.mfa");
const dark = {...light, ...tokens("\\.theme-dark \\.application\\.mfa,\\s*\\.application\\.mfa\\.theme-dark")};
const forcedLight = tokens("\\.application\\.mfa\\.theme-light");

/** WCAG relative luminance and contrast ratio. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = [
  ["text", "bg"], ["text", "surface"], ["muted", "bg"], ["muted", "surface"],
  ["on-accent", "accent"], ["on-selected", "selected"],
  ["coin-text", "cp"], ["coin-text", "sp"], ["coin-text", "gp"],
  ["danger", "surface"], ["danger", "bg"], ["flame", "surface"], ["flame", "bg"]
];
const INTERFACE = [
  ["border-strong", "surface"], ["border-strong", "bg"], ["border", "surface"],
  ["accent", "bg"], ["accent", "surface"],
  ["cp-edge", "surface"], ["sp-edge", "surface"], ["gp-edge", "surface"]
];

for ( const [theme, colors] of Object.entries({light, dark}) ) {
  describe(`${theme} theme contrast`, () => {
    for ( const [pairs, minimum, kind] of [[TEXT, 4.5, "text"], [INTERFACE, 3, "interface"]] ) {
      test(`${kind} pairs reach ${minimum}:1`, () => {
        const failures = pairs
          .map(([fg, bg]) => [fg, bg, contrast(colors[fg], colors[bg])])
          .filter(([, , ratio]) => ratio < minimum)
          .map(([fg, bg, ratio]) => `${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
        assert.deepEqual(failures, []);
      });
    }
  });
}

test("a sheet forced to the light theme uses the same colors as the light default", () => {
  for ( const [name, value] of Object.entries(forcedLight) ) assert.equal(value, light[name], `--mfa-${name}`);
});
