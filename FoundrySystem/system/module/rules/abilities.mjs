/**
 * Ability scores and modifiers.
 *
 * Everything in module/rules/ is plain JavaScript with no Foundry globals, so
 * the build tools and the tests can import it under Node as well.
 */

/** The six abilities, in sheet order. */
export const ABILITY_KEYS = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);

/**
 * The modifier for an ability score.
 * @param {number} score
 * @param {{min: number, max: number, modifier: number}[]} table  Rules/data/ability-modifiers.yaml
 * @returns {number|null}  null when no row of the table covers the score
 */
export function abilityModifier(score, table) {
  if ( !Number.isFinite(score) ) return null;
  const row = table.find(r => (score >= r.min) && (score <= r.max));
  return row ? row.modifier : null;
}

/**
 * A modifier as the sheet shows it: a plus sign on positive values only.
 * Requirements, Attribute Block 4.
 * @param {number|null} modifier
 * @returns {string}
 */
export function formatModifier(modifier) {
  if ( !Number.isFinite(modifier) ) return "—";
  return modifier > 0 ? `+${modifier}` : String(modifier);
}
