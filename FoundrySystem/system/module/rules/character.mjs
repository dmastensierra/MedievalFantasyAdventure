/**
 * Everything a character's sheet shows that is calculated rather than typed:
 * ability modifiers, saves, skill bonuses, initiative, speeds and
 * spellcasting limits.
 *
 * Pure functions over plain data, so they run under Node for the tests and in
 * the character data model's prepareDerivedData() in Foundry.
 */
import {ABILITY_KEYS, abilityModifier} from "./abilities.mjs";
import {deriveAttack, saveDcSources, sumModifiers} from "./attacks.mjs";
import {bonusesAtLevel} from "./proficiency.mjs";
import {encumbrance} from "./encumbrance.mjs";
import {carriedWeight} from "./inventory.mjs";
import {cantripCount, maxSpellTier, preparedSpellCount} from "./spellcasting.mjs";
import {spellCaster} from "./spells.mjs";

/** Penalty to skill checks, attack rolls and saving throws per level of exhaustion (13-conditions.md). */
export const EXHAUSTION_CHECK_PENALTY = 2;

/** Feet of speed lost per level of exhaustion (13-conditions.md). */
export const EXHAUSTION_SPEED_PENALTY = 5;

/** Normal walking speed per minute is four times the movement rate (11-adventuring.md). */
export const MOVEMENT_MULTIPLIER = 4;

/**
 * The class with Jack of All Trades (05-classes.md, Bard): half the
 * proficiency bonus, rounded down, on any ability check that does not
 * already include proficiency.
 */
export const JACK_OF_ALL_TRADES_CLASS = "bard";

/**
 * The class slots that hold a known class with at least one level, each with
 * its class data attached.
 * @param {{key: string, level: number}[]} classes
 * @param {object} rules  CONFIG.MFA
 * @returns {{key: string, level: number, data: object}[]}
 */
export function activeClasses(classes, rules) {
  return (classes ?? [])
    .filter(c => c?.key && (c.level >= 1) && rules.classes[c.key])
    .map(c => ({key: c.key, level: c.level, data: rules.classes[c.key]}));
}

/** Whether a class has the skill on its skill list. */
function listsSkill(cls, skillKey) {
  const {mandatory, from} = cls.data.skills;
  return mandatory.includes(skillKey) || from.includes(skillKey);
}

/**
 * The level that sets a class skill's proficiency.
 *
 * 06-skills.md: class skills advance with the level in that class, and a
 * skill that is a class skill for several of the character's classes adds
 * their levels together. When the sheet marks a skill as a class skill but
 * none of the character's classes lists it, the highest class level is used.
 */
export function classSkillLevel(skillKey, active) {
  const listing = active.filter(c => listsSkill(c, skillKey));
  if ( listing.length ) return listing.reduce((sum, c) => sum + c.level, 0);
  return Math.max(0, ...active.map(c => c.level));
}

/**
 * The level of the class a skill's expertise came from: the highest level
 * among the classes that list the skill, or else the highest class level.
 */
export function expertiseClassLevel(skillKey, active) {
  const listing = active.filter(c => listsSkill(c, skillKey));
  return Math.max(0, ...(listing.length ? listing : active).map(c => c.level));
}

/**
 * The proficiency or expertise bonus for a skill the character has.
 *
 * 06-skills.md: general skills use total level and class skills use class
 * level. Expertise uses the expertise column for the level of the class it
 * came from, or proficiency for total level if that is higher. Ancillary
 * skills cannot have expertise.
 *
 * @param {{classSkill: boolean, expertise: boolean}} row  the sheet's skill row
 * @param {{key: string, category: string}} skill
 * @param {{key: string, level: number, data: object}[]} active  from activeClasses()
 * @param {number} totalLevel
 * @param {object[]} table  CONFIG.MFA.proficiency
 * @returns {number}
 */
export function skillBonus(row, skill, active, totalLevel, table) {
  const general = bonusesAtLevel(totalLevel, table).proficiency;
  if ( row.expertise && (skill.category === "core") ) {
    return Math.max(general, bonusesAtLevel(expertiseClassLevel(skill.key, active), table).expertise);
  }
  if ( row.classSkill ) return bonusesAtLevel(classSkillLevel(skill.key, active), table).proficiency;
  return general;
}

/**
 * Calculate a character's derived values.
 * @param {object} system  the character's system data, as stored
 * @param {object} rules   CONFIG.MFA
 * @param {object} [options]
 * @param {{id: string, system: object}[]} [options.spells]  the character's spell items, for
 *   attacks that cast a spell: those use the casting class's level for proficiency
 * @param {{id: string, type: string, system: object}[]} [options.items]  all the character's items,
 *   for the weight carried
 * @returns {{
 *   level: number, proficiency: number,
 *   abilities: Record<string, {mod: number|null, check: number, save: number}>,
 *   skills: {core: object[], ancillary: object[]},
 *   initiative: {total: number},
 *   speed: {combat: number, movement: number},
 *   weight: number, encumbrance: object,  see rules/encumbrance.mjs; it slows the character
 *   spellcasting: object[]
 * }}  Skill rows line up with system.skills, one for one.
 */
export function deriveCharacter(system, rules, {spells=[], items=[]}={}) {
  const active = activeClasses(system.classes, rules);
  const level = active.reduce((sum, c) => sum + c.level, 0);
  const {proficiency} = bonusesAtLevel(level, rules.proficiency);
  const checkPenalty = (system.exhaustion ?? 0) * EXHAUSTION_CHECK_PENALTY;

  // Saving throw proficiency uses total level. An ability check (a raw
  // ability check, or a skill the character is not proficient in) gets Jack
  // of All Trades instead of proficiency.
  const jackOfAllTrades = active.some(c => c.key === JACK_OF_ALL_TRADES_CLASS) ? Math.floor(proficiency / 2) : 0;
  const abilities = {};
  for ( const key of ABILITY_KEYS ) {
    const {value, saveProficient} = system.abilities[key];
    const mod = abilityModifier(value, rules.abilityModifiers);
    abilities[key] = {
      mod,
      check: (mod ?? 0) + jackOfAllTrades - checkPenalty,
      save: (mod ?? 0) + (saveProficient ? proficiency : 0) - checkPenalty
    };
  }

  const deriveSkill = row => {
    const skill = rules.skills[row.key];
    if ( !skill ) return {name: null, category: null, bonus: null, values: []};
    const bonus = skillBonus(row, skill, active, level, rules.proficiency);
    return {
      name: skill.name,
      category: skill.category,
      bonus,
      values: skill.abilities.map(ability => ({ability, total: (abilities[ability].mod ?? 0) + bonus - checkPenalty}))
    };
  };

  // What the character carries, coins included, slows them once it is heavy enough.
  const weight = carriedWeight(items, system.coins);
  const load = encumbrance(weight, system.abilities.str.value, rules.encumbrance);

  const race = rules.races[system.race];
  const combat = Math.max(0, (race?.speed ?? 0) + (system.speed?.bonus ?? 0)
    - ((system.exhaustion ?? 0) * EXHAUSTION_SPEED_PENALTY) + load.speed);

  // Spellcasting proficiency uses the casting class's level.
  const spellcasting = active.filter(c => c.data.spellcasting).map(c => {
    const sc = c.data.spellcasting;
    const classProficiency = bonusesAtLevel(c.level, rules.proficiency).proficiency;
    return {
      class: c.key,
      level: c.level,
      maxTier: maxSpellTier(c.level, sc),
      prepared: preparedSpellCount(c.level, sc),
      cantrips: cantripCount(c.level, sc),
      lists: sc.lists.map(list => {
        const ability = rules.spellcastingAbilities[list];
        const mod = abilities[ability].mod ?? 0;
        return {list, ability, mod, bonus: mod + classProficiency, saveDc: rules.spellSaveDc.base + classProficiency + mod};
      })
    };
  });

  // Attacks, with the global modifiers that apply to every one of them.
  const modifiers = sumModifiers(system.modifiers);
  const saveDcs = saveDcSources(spellcasting, abilities, proficiency, rules.spellSaveDc.base);
  const highestClassLevel = Math.max(0, ...active.map(c => c.level));
  const attacks = (system.attacks ?? []).map(attack => {
    // An attack that casts a spell takes proficiency from the casting class's level.
    const spell = attack.spellId ? spells.find(s => s.id === attack.spellId) : null;
    const caster = spell ? spellCaster(spell.system, spellcasting) : null;
    const levels = caster
      ? {totalLevel: caster.entry.level, highestClassLevel: caster.entry.level}
      : {totalLevel: level, highestClassLevel};
    return deriveAttack(attack, {abilities, ...levels, table: rules.proficiency, modifiers, saveDcs, penalty: checkPenalty});
  });

  return {
    level,
    proficiency,
    abilities,
    skills: {
      core: (system.skills?.core ?? []).map(deriveSkill),
      ancillary: (system.skills?.ancillary ?? []).map(deriveSkill)
    },
    // Exhaustion slows initiative as it does every other check.
    initiative: {total: (abilities.dex.mod ?? 0) + (system.initiative?.bonus ?? 0) - checkPenalty},
    speed: {combat, movement: combat * MOVEMENT_MULTIPLIER},
    weight,
    encumbrance: load,
    ac: {total: (system.ac?.value ?? 10) + modifiers.ac},
    attacks,
    invalidModifiers: [...modifiers.invalid],
    saveDcs,
    spellcasting
  };
}
