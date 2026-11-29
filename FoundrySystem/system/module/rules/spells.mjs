/**
 * Casting and preparing spells (14-magic.md, and each casting class in
 * 05-classes.md). Plain functions, no Foundry.
 */
import {inventoryItems, isCarried} from "./inventory.mjs";

/** Kept here too, where the spell code first used it. */
export {formatMinutes} from "./units.mjs";

/** "The DC for casting a spell is 14 plus the spell level." */
export const CASTING_DC_BASE = 14;

/** "If the check fails by more than 4, that spell preparation is lost." */
export const LOST_PREPARATION_MARGIN = 4;

/** "The skill check is made at -2 per spell tier difference" above the caster's maximum. */
export const HIGHER_TIER_PENALTY = 2;

/** "The casting check for arcane magic while wearing armor is made with a -3 adjustment." */
export const ARCANE_ARMOR_PENALTY = 3;

/** "Each cantrip takes 10 minutes to prepare"; each spell "½ hour per spell tier". */
export const CANTRIP_PREPARATION_MINUTES = 10;
export const PREPARATION_MINUTES_PER_TIER = 30;

/** Wizards lose their prepared spells while Intelligence is below 13 (05-classes.md, Wizard). */
export const WIZARD_MINIMUM_INTELLIGENCE = 13;

export const castingDc = tier => CASTING_DC_BASE + tier;

/**
 * Ids of the spellbooks and prayer books a character carries: only those can
 * be cast from or prepared from (Requirements: Spells Page 3 and 5). A book
 * left at home, or in a chest there, does not count.
 * @param {Iterable<{id: string, type: string, system: object}>} items
 * @returns {Set<string>}
 */
export function spellbookIds(items) {
  const byId = new Map(inventoryItems(items).map(i => [i.id, i]));
  return new Set([...byId.values()].filter(i => (i.type === "gear") && i.system.spellbook && isCarried(i, byId)).map(i => i.id));
}

/**
 * Which of a character's casting classes casts a spell, and from which of
 * that class's lists: the class the spell is set to, or else the first class
 * whose lists include one of the spell's.
 * @param {{lists: string[], castingClass: string}} spell  the spell's system data
 * @param {object[]} spellcasting  the character's derived spellcasting entries
 * @returns {{entry: object, list: object}|null}  null if none of the character's classes casts it
 */
export function spellCaster(spell, spellcasting) {
  const pick = entry => {
    const list = entry.lists.find(l => spell.lists.includes(l.list)) ?? entry.lists[0];
    return list ? {entry, list} : null;
  };
  const chosen = spellcasting.find(e => e.class === spell.castingClass);
  if ( chosen ) return pick(chosen);
  const matching = spellcasting.find(e => e.lists.some(l => spell.lists.includes(l.list)));
  return matching ? pick(matching) : null;
}

/**
 * The casting check's bonus: the spellcasting bonus (ability modifier and the
 * class's proficiency), less 2 per tier above the caster's highest, less 3 for
 * arcane magic in armor.
 */
export function castingBonus({bonus, castTier, maxTier, arcaneInArmor=false}) {
  const above = Math.max(0, castTier - (maxTier ?? castTier));
  return bonus - (above * HIGHER_TIER_PENALTY) - (arcaneInArmor ? ARCANE_ARMOR_PENALTY : 0);
}

/**
 * What a casting check achieved.
 *   success: the spell works. critical: a critical success, which arcane magic
 *   in armor cannot have. lost: failed by more than 4, so the preparation is
 *   lost. mishap: a natural 1 or a total of 1 or less.
 * @param {{natural: number, total: number, dc: number, noCriticalSuccess?: boolean}} roll
 * @returns {{success: boolean, critical: boolean, lost: boolean, mishap: boolean}}
 */
export function castingOutcome({natural, total, dc, noCriticalSuccess=false}) {
  const mishap = (natural === 1) || (total <= 1);
  const success = !mishap && (total >= dc);
  return {
    success,
    critical: success && (natural === 20) && !noCriticalSuccess,
    lost: total < dc - LOST_PREPARATION_MARGIN,
    mishap
  };
}

/**
 * Whether a spell can be cast now, and how.
 *   prepared: it is prepared at least once.
 *   fromBook: a ritual written in a spellbook or prayer book the character
 *   has, which can be cast from the book without being prepared.
 * @param {{prepared: number, ritual: boolean, spellbooks: string[]}} spell
 * @param {Set<string>} bookIds  ids of the spellbooks the character has
 */
export function castable(spell, bookIds) {
  const prepared = spell.prepared > 0;
  const fromBook = spell.ritual && spell.spellbooks.some(id => bookIds.has(id));
  return {prepared, fromBook, any: prepared || fromBook};
}

/**
 * Minutes to prepare a spell once: 10 for a cantrip, 30 per tier otherwise,
 * twice that above the caster's highest tier.
 */
export function preparationMinutes(tier, maxTier) {
  if ( tier === 0 ) return CANTRIP_PREPARATION_MINUTES;
  const minutes = tier * PREPARATION_MINUTES_PER_TIER;
  return (maxTier !== null && tier > maxTier) ? minutes * 2 : minutes;
}

/**
 * Prepared spells, counted against each class's limits.
 * @param {{system: object}[]} spells  the character's spell items
 * @param {object[]} spellcasting      derived spellcasting entries
 * @param {(spell: {system: object}) => number} [countOf]  how many times each spell is prepared;
 *                                                          as it is now if omitted
 * @returns {Record<string, {spells: number, cantrips: number}>}  by class key
 */
export function preparedByClass(spells, spellcasting, countOf=spell => spell.system.prepared) {
  const counts = Object.fromEntries(spellcasting.map(e => [e.class, {spells: 0, cantrips: 0}]));
  for ( const spell of spells ) {
    const count = countOf(spell);
    if ( !count ) continue;
    const caster = spellCaster(spell.system, spellcasting);
    if ( !caster ) continue;
    counts[caster.entry.class][spell.system.tier === 0 ? "cantrips" : "spells"] += count;
  }
  return counts;
}

/**
 * Why a class cannot prepare a spell, or null if it can (limits aside):
 *   "book": the class prepares from a spellbook, and the spell is written in
 *   none of the character's.
 *   "intelligence": a wizard whose Intelligence is below 13.
 * @param {{spellbooks: string[]}} spell  the spell's system data
 * @param {string} classKey               the class that casts it
 * @param {object} context
 * @param {Set<string>} context.bookIds   the character's spellbooks
 * @param {boolean} context.fromBook      whether that class prepares from a spellbook
 * @param {number} context.intelligence   the character's Intelligence score
 * @returns {"book"|"intelligence"|null}
 */
export function cannotPrepare(spell, classKey, {bookIds, fromBook, intelligence}) {
  if ( (classKey === "wizard") && (intelligence < WIZARD_MINIMUM_INTELLIGENCE) ) return "intelligence";
  if ( fromBook && !spell.spellbooks.some(id => bookIds.has(id)) ) return "book";
  return null;
}

/**
 * A plan for preparing spells after a good rest (14-magic.md, Spell
 * Preparation): how many times each spell is to be prepared, against how
 * many it is now. Each preparation added takes preparationMinutes();
 * taking one away takes no time. A spell the class cannot prepare can be
 * taken away but not added to.
 *
 * Spells none of the character's classes casts are left out.
 * @param {{id: string, system: object}[]} spells  the character's spell items
 * @param {object[]} spellcasting  derived spellcasting entries
 * @param {Record<string, number>} planned  the planned count, by spell id; the rest stay as they are
 * @param {object} context
 * @param {Set<string>} context.bookIds  the character's spellbooks
 * @param {(classKey: string) => boolean} context.fromBook  whether a class prepares from a spellbook
 * @param {number} context.intelligence  the character's Intelligence score
 * @returns {{
 *   spells: {id: string, classKey: string, tier: number, from: number, to: number, minutes: number,
 *            cannot: string|null, canAdd: boolean, canRemove: boolean}[],
 *   classes: Record<string, {spells: number, cantrips: number, spellLimit: number|null,
 *            cantripLimit: number|null, overSpells: boolean, overCantrips: boolean}>,
 *   minutes: number, over: boolean, changed: boolean
 * }}
 */
export function planPreparation(spells, spellcasting, planned, {bookIds, fromBook, intelligence}) {
  const rows = [];
  for ( const spell of spells ) {
    const s = spell.system;
    const caster = spellCaster(s, spellcasting);
    if ( !caster ) continue;
    const classKey = caster.entry.class;
    const cannot = cannotPrepare(s, classKey, {bookIds, fromBook: fromBook(classKey), intelligence});
    const from = s.prepared;
    const wanted = Math.max(0, Math.floor(planned[spell.id] ?? from));
    const to = cannot ? Math.min(wanted, from) : wanted;
    const minutes = Math.max(0, to - from) * preparationMinutes(s.tier, caster.entry.maxTier);
    rows.push({id: spell.id, classKey, tier: s.tier, from, to, minutes, cannot});
  }

  const toById = new Map(rows.map(r => [r.id, r.to]));
  const counts = preparedByClass(spells, spellcasting, spell => toById.get(spell.id) ?? 0);
  const classes = Object.fromEntries(spellcasting.map(entry => {
    const count = counts[entry.class];
    return [entry.class, {
      ...count,
      spellLimit: entry.prepared,
      cantripLimit: entry.cantrips,
      overSpells: (entry.prepared !== null) && (count.spells > entry.prepared),
      overCantrips: (entry.cantrips !== null) && (count.cantrips > entry.cantrips)
    }];
  }));

  // A class whose limit is reached can add nothing more of that kind.
  const full = row => {
    const c = classes[row.classKey];
    return row.tier === 0 ? (c.cantripLimit !== null) && (c.cantrips >= c.cantripLimit)
      : (c.spellLimit !== null) && (c.spells >= c.spellLimit);
  };
  return {
    spells: rows.map(row => ({...row, canAdd: !row.cannot && !full(row), canRemove: row.to > 0})),
    classes,
    minutes: rows.reduce((sum, r) => sum + r.minutes, 0),
    over: Object.values(classes).some(c => c.overSpells || c.overCantrips),
    changed: rows.some(r => r.to !== r.from)
  };
}

/**
 * planPreparation() for a character: their spells and spellbooks, their
 * Intelligence, and which of their classes prepare from a spellbook.
 * @param {{system: object, items: Iterable<object>}} actor  with derived data prepared
 * @param {Record<string, number>} planned  the planned count, by spell id
 * @param {object} rules  CONFIG.MFA
 */
export function characterPreparationPlan(actor, planned, rules) {
  const items = [...actor.items];
  return planPreparation(items.filter(i => i.type === "spell"), actor.system.spellcasting, planned, {
    bookIds: spellbookIds(items),
    fromBook: classKey => rules.classes[classKey]?.spellcasting?.preparesFrom === "spellbook",
    intelligence: actor.system.abilities.int.value
  });
}

/**
 * The spells whose preparations are lost by a change to the character:
 * every one when hit points fall to 0 or below (12-encounters-and-combat.md),
 * and a wizard's when Intelligence falls below 13.
 * @param {{hp: number, int: number}} before
 * @param {{hp: number, int: number}} after
 * @param {{id: string, system: object}[]} spells
 * @param {object[]} spellcasting
 * @returns {string[]}  ids of prepared spells to unprepare
 */
export function preparationsLost(before, after, spells, spellcasting) {
  const prepared = spells.filter(s => s.system.prepared > 0);
  if ( (before.hp > 0) && (after.hp <= 0) ) return prepared.map(s => s.id);
  if ( (before.int >= WIZARD_MINIMUM_INTELLIGENCE) && (after.int < WIZARD_MINIMUM_INTELLIGENCE) ) {
    return prepared.filter(s => spellCaster(s.system, spellcasting)?.entry.class === "wizard").map(s => s.id);
  }
  return [];
}

