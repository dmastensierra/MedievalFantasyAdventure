/**
 * Spellcasting limits that depend on class level.
 *
 * Each function takes a class's `spellcasting` block from
 * Rules/data/classes.yaml and returns null when the class does not define
 * that limit (a non-caster, or a value the rules have not settled yet).
 */

/**
 * level * perLevel + plus, rounded.
 * @param {number} level
 * @param {{perLevel: number, plus?: number, round?: "up"|"down"}} formula
 */
function linear(level, {perLevel, plus=0, round="down"}) {
  const raw = (level * perLevel) + plus;
  return round === "up" ? Math.ceil(raw) : Math.floor(raw);
}

/** The highest spell tier the class casts without penalty. */
export function maxSpellTier(level, spellcasting) {
  if ( !spellcasting?.maxTier || !(level >= 1) ) return null;
  return linear(level, spellcasting.maxTier);
}

/** How many tier 1+ spells the class can have prepared at once. */
export function preparedSpellCount(level, spellcasting) {
  if ( !spellcasting?.prepared || !(level >= 1) ) return null;
  return linear(level, spellcasting.prepared);
}

/** How many cantrips the class can have prepared at once. */
export function cantripCount(level, spellcasting) {
  if ( !spellcasting?.cantrips || !(level >= 1) ) return null;
  let count = null;
  for ( const row of spellcasting.cantrips ) {
    if ( level >= row.fromLevel ) count = row.count;
  }
  return count;
}
