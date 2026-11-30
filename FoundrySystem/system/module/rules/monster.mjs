/**
 * Monsters (18-monsters.md and Rules/data/monsters/): what a monster's sheet
 * shows that is calculated rather than typed. Pure functions over plain data,
 * so they run under Node for the tests and in the monster data model.
 *
 * A monster's numbers are the SRD's, recomputed with MFA's ability modifiers:
 * its proficiency bonus comes from its SRD challenge rating, and each attack,
 * save and skill keeps the SRD's proficiency part but takes the modifier from
 * MFA's table.
 */
import {ABILITY_KEYS, abilityModifier} from "./abilities.mjs";
import {deriveAttack, saveDcSources, sumModifiers} from "./attacks.mjs";
import {EXHAUSTION_CHECK_PENALTY, EXHAUSTION_SPEED_PENALTY} from "./character.mjs";

/** Creature sizes, smallest first. */
export const SIZES = Object.freeze(["tiny", "small", "medium", "large", "huge", "gargantuan"]);

/**
 * A token's width and height in grid squares. MFA's 2.5-foot square holds a
 * Medium creature as the SRD's 5-foot square does (12-encounters-and-combat.md,
 * Sizes), so each size covers as many squares as it does in the SRD.
 */
export const TOKEN_SIZES = Object.freeze({tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4});

/** Morale runs from -10, fleeing unless cornered, to +10, fanatical (Rules/data/README.md). */
export const MORALE_RANGE = Object.freeze({min: -10, max: 10});

/** The highest ability score a monster has (the SRD's top). */
export const MAX_MONSTER_SCORE = 30;

/**
 * A monster's ability modifier. MFA's table stops at 25; a higher score uses
 * the table's top row, as the proficiency table does past its last level.
 * @param {number} score
 * @param {{min: number, max: number, modifier: number}[]} table  CONFIG.MFA.abilityModifiers
 * @returns {number|null}
 */
export function monsterModifier(score, table) {
  if ( !Number.isFinite(score) || !table.length ) return null;
  const top = Math.max(...table.map(r => r.max));
  const bottom = Math.min(...table.map(r => r.min));
  return abilityModifier(Math.min(Math.max(score, bottom), top), table);
}

/** The SRD's ability modifier, which the SRD's printed numbers were worked out with. */
export const srdModifier = score => Math.floor((score - 10) / 2);

/** A challenge rating as a number: "1/2" -> 0.5. */
export function parseChallenge(cr) {
  const text = String(cr ?? "0").trim();
  const fraction = text.match(/^(\d+)\/(\d+)$/);
  return fraction ? Number(fraction[1]) / Number(fraction[2]) : Number(text) || 0;
}

/**
 * The SRD's proficiency bonus for a challenge rating: +2 up to 4, then one
 * more every four. MFA's proficiency table gives the same by level for 1-20.
 */
export function proficiencyForChallenge(cr) {
  return 2 + Math.floor((Math.max(Math.ceil(parseChallenge(cr)), 1) - 1) / 4);
}

/**
 * The average of a dice formula, rounded down and never below 1, as the SRD
 * gives a monster's hit points: "4d8" -> 18, "2d6 + 3" -> 10.
 * @returns {number|null}  null if the formula is not dice and numbers
 */
export function averageRoll(formula) {
  const text = String(formula ?? "").replace(/\s+/g, "");
  if ( !/^[+-]?(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$/i.test(text) ) return null;
  let total = 0;
  for ( const [, sign, count, faces, number] of text.matchAll(/([+-]?)(?:(\d+)d(\d+)|(\d+))/gi) ) {
    const value = number !== undefined ? Number(number) : Number(count) * (Number(faces) + 1) / 2;
    total += sign === "-" ? -value : value;
  }
  return Math.max(1, Math.floor(total));
}

/** Feet per round from a monster's speed: the first number, "30 ft., climb 30 ft." -> 30. */
export function walkingSpeed(text) {
  const match = String(text ?? "").match(/\d+/);
  return match ? Number(match[0]) : 0;
}

/**
 * Everything a monster's sheet calculates.
 * @param {object} system  the monster's stored data
 * @param {object} rules   CONFIG.MFA: abilityModifiers, skills, spellSaveDc
 * @returns {{
 *   abilities: Record<string, {mod: number|null, check: number, save: number}>,
 *   skills: {name: string, total: number}[],
 *   initiative: {total: number},
 *   speed: {combat: number},
 *   hp: {average: number|null},
 *   ac: {total: number},
 *   attacks: object[], invalidModifiers: number[], saveDcs: Record<string, number>
 * }}  skills line up with system.skills, one for one
 */
export function deriveMonster(system, rules) {
  const penalty = (system.exhaustion ?? 0) * EXHAUSTION_CHECK_PENALTY;
  const proficiency = system.proficiency ?? 0;

  const abilities = {};
  for ( const key of ABILITY_KEYS ) {
    const {value, saveProficient} = system.abilities[key];
    const mod = monsterModifier(value, rules.abilityModifiers);
    abilities[key] = {mod, check: (mod ?? 0) - penalty, save: (mod ?? 0) + (saveProficient ? proficiency : 0) - penalty};
  }

  const skills = (system.skills ?? []).map(row => ({
    name: rules.skills[row.key]?.name ?? row.key,
    total: (abilities[row.ability]?.mod ?? 0) + row.bonus - penalty
  }));

  const modifiers = sumModifiers(system.modifiers);
  const saveDcs = saveDcSources([], abilities, proficiency, rules.spellSaveDc.base);
  const attacks = (system.attacks ?? []).map(attack => deriveAttack(attack, {
    abilities, totalLevel: 1, highestClassLevel: 1, table: [], modifiers, saveDcs, penalty, proficiencyBonus: proficiency
  }));

  return {
    abilities,
    skills,
    initiative: {total: (abilities.dex.mod ?? 0) - penalty},
    speed: {combat: Math.max(0, walkingSpeed(system.speed) - ((system.exhaustion ?? 0) * EXHAUSTION_SPEED_PENALTY))},
    hp: {average: averageRoll(system.hp?.formula)},
    ac: {total: (system.ac?.value ?? 10) + modifiers.ac},
    attacks,
    invalidModifiers: [...modifiers.invalid],
    saveDcs
  };
}
