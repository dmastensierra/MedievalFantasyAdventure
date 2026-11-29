/**
 * Proficiency and expertise bonuses by level.
 */

/**
 * The proficiency and expertise bonuses at a level.
 *
 * Below level 1 there is no bonus: a character with no levels in a class gets
 * nothing from that class. Past the end of the table the last row applies.
 *
 * @param {number} level
 * @param {{level: number, proficiency: number, expertise: number}[]} table
 *   Rules/data/proficiency.yaml: one row per level, starting at 1
 * @returns {{proficiency: number, expertise: number}}
 */
export function bonusesAtLevel(level, table) {
  if ( !(level >= 1) ) return {proficiency: 0, expertise: 0};
  const row = table[Math.min(Math.floor(level), table.length) - 1];
  return {proficiency: row.proficiency, expertise: row.expertise};
}
