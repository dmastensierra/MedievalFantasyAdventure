/**
 * Attacks and global modifiers: the numbers on the combat block, and the
 * formulas that get rolled. Plain functions, no Foundry.
 */
import {bonusesAtLevel} from "./proficiency.mjs";

/** One term of a modifier: a signed whole number or dice. */
const TERM = /([+-]?)\s*(\d*d\d+|\d+)/gi;
/** A whole modifier: terms joined by + or -. */
const VALID = /^\s*[+-]?\s*(\d*d\d+|\d+)(\s*[+-]\s*(\d*d\d+|\d+))*\s*$/i;

/** What each proficiency choice on an attack means. */
export const ATTACK_PROFICIENCY = Object.freeze(["none", "proficient", "expert"]);

/** What a global modifier can modify (Requirements: Combat Block 8). */
export const MODIFIER_TARGETS = Object.freeze(["attack", "damage", "ac"]);

/** A blank global modifier row. */
export const blankModifier = () => ({active: false, target: "attack", value: "", name: "", type: ""});

/** A number with its sign: "+3", "-1", "+0". */
const signed = n => (n < 0 ? `-${Math.abs(n)}` : `+${n}`);

/**
 * Split a modifier such as "+1d4", "-2" or "1d6+1" into a number and dice.
 * @param {string} text
 * @returns {{number: number, dice: string[], valid: boolean, empty: boolean}}
 *   dice keep their sign: "+1d4", "-1d6"
 */
export function parseModifier(text) {
  const value = String(text ?? "").trim();
  if ( !value ) return {number: 0, dice: [], valid: true, empty: true};
  if ( !VALID.test(value) ) return {number: 0, dice: [], valid: false, empty: false};
  let number = 0;
  const dice = [];
  for ( const [, sign, term] of value.matchAll(TERM) ) {
    if ( /d/i.test(term) ) dice.push(`${sign === "-" ? "-" : "+"}${term.toLowerCase().replace(/^d/, "1d")}`);
    else number += (sign === "-" ? -1 : 1) * Number(term);
  }
  return {number, dice, valid: true, empty: false};
}

/**
 * Sort the active global modifiers by what they modify.
 *
 * Attack and damage modifiers stay separate terms, each labelled with the
 * modifier's name (or else its damage type), so a roll's breakdown shows where
 * every die came from: "1d8 + 3 + 3d6[Sneak attack]". Armor class modifiers
 * add up, and must be numbers.
 * @param {{active: boolean, target: string, value: string, name: string, type: string}[]} modifiers
 * @returns {{
 *   attack: {formula: string, label: string}[],
 *   damage: {formula: string, label: string, type: string}[],
 *   ac: number,
 *   invalid: Set<number>
 * }}  each formula is one signed term ("+1d4", "-1"); invalid holds the indexes
 *     of active modifiers that could not be read
 */
export function sumModifiers(modifiers) {
  const sum = {attack: [], damage: [], ac: 0, invalid: new Set()};
  (modifiers ?? []).forEach((modifier, i) => {
    if ( !modifier.active ) return;
    const parsed = parseModifier(modifier.value);
    if ( parsed.empty ) return;
    if ( !parsed.valid || (modifier.target === "ac" && parsed.dice.length) ) {
      sum.invalid.add(i);
      return;
    }
    if ( modifier.target === "ac" ) {
      sum.ac += parsed.number;
      return;
    }
    const label = ((modifier.name ?? "").trim() || (modifier.type ?? "").trim()).replace(/[[\]]/g, "");
    const terms = [...parsed.dice, ...(parsed.number ? [signed(parsed.number)] : [])].map(formula => ({formula, label}));
    if ( modifier.target === "attack" ) sum.attack.push(...terms);
    else if ( modifier.target === "damage" ) sum.damage.push(...terms.map(t => ({...t, type: modifier.type ?? ""})));
  });
  return sum;
}

/**
 * The proficiency bonus an attack adds.
 *
 * proficient: proficiency for total level. expert (weapon specialization,
 * 06-skills.md: "equivalent to having expertise"): the expertise column for
 * the highest class level, never less than proficient.
 * @param {string} choice  one of ATTACK_PROFICIENCY
 * @param {{totalLevel: number, highestClassLevel: number}} levels
 * @param {object[]} table  CONFIG.MFA.proficiency
 */
export function attackProficiency(choice, {totalLevel, highestClassLevel}, table) {
  const {proficiency} = bonusesAtLevel(totalLevel, table);
  if ( choice === "proficient" ) return proficiency;
  if ( choice === "expert" ) return Math.max(proficiency, bonusesAtLevel(highestClassLevel, table).expertise);
  return 0;
}

/**
 * Double every die in a formula, for a critical hit: "2d6+3" -> "4d6+3"
 * (12-encounters-and-combat.md: roll all of the attack's damage dice twice).
 */
export function criticalFormula(formula) {
  return formula.replace(/(\d*)d(\d+)/gi, (_, count, faces) => `${2 * Number(count || 1)}d${faces}`);
}

/**
 * Join signed terms into a formula: [+2d6, +4, +1d6 labelled fire] -> "2d6 + 4 + 1d6[fire]".
 * Zero terms are dropped. A label shows in Foundry's dice breakdown.
 * @param {{formula: string, label?: string}[]} terms  each formula starts with + or -
 * @returns {string}  "0" if nothing is left
 */
export function formulaFrom(terms) {
  const kept = terms.filter(t => t.formula && !/^[+-]?0$/.test(t.formula));
  if ( !kept.length ) return "0";
  return kept.map((t, i) => {
    const negative = t.formula.startsWith("-");
    const body = t.formula.replace(/^[+-]/, "") + (t.label ? `[${t.label}]` : "");
    if ( i === 0 ) return negative ? `-${body}` : body;
    return `${negative ? "-" : "+"} ${body}`;
  }).join(" ");
}

/**
 * Everything the combat block shows and rolls for one attack line.
 * @param {object} attack  the stored attack
 * @param {object} context
 * @param {Record<string, {mod: number|null}>} context.abilities
 * @param {number} context.totalLevel
 * @param {number} context.highestClassLevel
 * @param {object[]} context.table          CONFIG.MFA.proficiency
 * @param {object} context.modifiers        from sumModifiers()
 * @param {Record<string, number>} context.saveDcs  DC for each save DC source
 * @param {number} [context.penalty=0]      taken off the attack roll: exhaustion
 * @param {number|null} [context.proficiencyBonus=null]  a monster's proficiency bonus, which proficient
 *                                          and expert attacks add instead of the level tables'
 * @returns {{
 *   toHit: {bonus: number, label: string, extra: object[], critical: number}|null,
 *   damage: {formula: string, label: string, type: string, valid: boolean, extra: string[]}[],
 *   save: {dc: number|null, ability: string, effect: string}|null
 * }}
 *   label: the attack's own bonus or damage, as the attack list shows it.
 *   toHit.extra: global attack modifier terms, added when rolled.
 *   damage[].formula: what is rolled, global damage modifiers included.
 *   damage[].extra: names of the global damage modifiers in that roll.
 */
export function deriveAttack(attack, {abilities, totalLevel, highestClassLevel, table, modifiers, saveDcs, penalty=0,
  proficiencyBonus=null}) {
  const mod = ability => (ability ? (abilities[ability]?.mod ?? 0) : 0);
  const proficiency = choice => {
    if ( proficiencyBonus === null ) return attackProficiency(choice, {totalLevel, highestClassLevel}, table);
    return ATTACK_PROFICIENCY.indexOf(choice) > 0 ? proficiencyBonus : 0;
  };

  let toHit = null;
  if ( attack.toHit.enabled ) {
    const bonus = mod(attack.toHit.ability) + proficiency(attack.toHit.proficiency) + attack.toHit.bonus - penalty;
    toHit = {bonus, label: signed(bonus), extra: modifiers.attack, critical: attack.toHit.critical};
  }

  // Global damage modifiers are added once to the attack, on top of all its
  // damage. They ride on the first damage roll.
  const damage = [attack.damage, attack.damage2].filter(d => d.enabled && d.formula.trim()).map((d, i) => {
    const parsed = parseModifier(d.formula);
    const baseDice = parsed.valid ? parsed.dice.map(formula => ({formula})) : [{formula: `+${d.formula.trim()}`}];
    const number = (parsed.valid ? parsed.number : 0) + mod(d.ability) + d.bonus;
    const own = [...baseDice, {formula: signed(number)}];
    const extra = i === 0 ? modifiers.damage : [];
    return {
      formula: formulaFrom([...own, ...extra]),
      label: formulaFrom(own).replace(/\s/g, ""),
      type: d.type,
      valid: parsed.valid,
      extra: [...new Set(extra.map(e => e.label).filter(Boolean))]
    };
  });

  const save = attack.save.enabled ? {
    dc: attack.save.dcSource === "fixed" ? attack.save.dc : (saveDcs[attack.save.dcSource] ?? null),
    ability: attack.save.ability,
    effect: attack.save.effect
  } : null;

  return {toHit, damage, save};
}

/**
 * The save DCs a character can use on an attack: their value by source key.
 *   spell:<class>:<list>  the spell save DC for one of the character's casting classes
 *   ability:<ability>     base + total proficiency + that ability's modifier, for class features
 * @param {object[]} spellcasting  derived spellcasting entries, each list with its saveDc
 * @param {Record<string, {mod: number|null}>} abilities
 * @param {number} proficiency  for total level
 * @param {number} base         CONFIG.MFA.spellSaveDc.base
 */
export function saveDcSources(spellcasting, abilities, proficiency, base) {
  const sources = {};
  for ( const sc of spellcasting ) {
    for ( const list of sc.lists ) sources[`spell:${sc.class}:${list.list}`] = list.saveDc;
  }
  for ( const [key, ability] of Object.entries(abilities) ) sources[`ability:${key}`] = base + proficiency + (ability.mod ?? 0);
  return sources;
}

/**
 * A new attack line filled in from a weapon in CONFIG.MFA.equipment.weapons.
 *
 * Ranged weapons use Dexterity; finesse weapons whichever of Strength and
 * Dexterity is better; other melee weapons Strength (12-encounters-and-combat.md).
 * @param {object} weapon
 * @param {Record<string, {mod: number|null}>} abilities
 * @returns {object}  the fields of an attack line to set
 */
export function attackFromWeapon(weapon, abilities) {
  const properties = (weapon.properties ?? []).map(p => String(p));
  const has = name => properties.some(p => p.toLowerCase().startsWith(name));
  const ranged = /ranged/i.test(weapon.category ?? "");
  let ability = "str";
  if ( ranged ) ability = "dex";
  else if ( has("finesse") && ((abilities.dex?.mod ?? 0) > (abilities.str?.mod ?? 0)) ) ability = "dex";

  const rangeProperty = properties.map(p => p.match(/range\s+([\d/]+)/i)).find(Boolean);
  const range = rangeProperty ? `${rangeProperty[1]} ft.` : (has("reach") ? "Melee, reach" : "Melee");
  const notes = properties.filter(p => /versatile|two-handed|heavy|light|loading|special/i.test(p));

  return {
    name: weapon.name,
    range,
    toHit: {enabled: true, ability, proficiency: "proficient", bonus: 0, critical: 20},
    damage: {enabled: true, formula: weapon.damage ?? "", ability, bonus: 0, type: weapon.damageType ?? ""},
    description: notes.join(", ")
  };
}
