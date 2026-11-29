/**
 * Carrying capacity and encumbrance, from Rules/data/encumbrance.yaml.
 */

/**
 * How encumbered a character carrying `weight` pounds is.
 * @param {number} weight    pounds carried
 * @param {number} strength  Strength score
 * @param {{carryingCapacity: number, pushDragLift: number,
 *          levels: {name: string, above: number, speed: number, disadvantage: string[]}[]}} rule
 * @returns {{capacity: number, pushDragLift: number, overCapacity: boolean,
 *            level: string|null, speed: number, disadvantage: string[]}}
 *   `level` names the heaviest level reached, or is null when unencumbered;
 *   `speed` is the change to speed in feet.
 */
export function encumbrance(weight, strength, rule) {
  const capacity = strength * rule.carryingCapacity;
  let reached = null;
  for ( const level of rule.levels ) {
    if ( weight > strength * level.above ) reached = level;
  }
  return {
    capacity,
    pushDragLift: strength * rule.pushDragLift,
    overCapacity: weight > capacity,
    level: reached?.name ?? null,
    speed: reached?.speed ?? 0,
    disadvantage: reached?.disadvantage ?? []
  };
}

/**
 * Whether encumbrance puts a check, save or attack roll with an ability at
 * disadvantage: "disadvantage", or "normal".
 * @param {{disadvantage?: string[]}|undefined} load  from encumbrance()
 * @param {string} ability
 */
export function encumbranceAdvantage(load, ability) {
  return load?.disadvantage?.includes(ability) ? "disadvantage" : "normal";
}
