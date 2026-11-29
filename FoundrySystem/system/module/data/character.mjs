import {MFA} from "../config.mjs";
import {ABILITY_KEYS} from "../rules/abilities.mjs";
import {deriveCharacter} from "../rules/character.mjs";

const {ArrayField, BooleanField, NumberField, SchemaField, StringField} = foundry.data.fields;

/** Rows the sheet shows before the player adds more (Requirements: Saves and Skills Block 6 and 8). */
export const CORE_SKILL_ROWS = 12;
export const ANCILLARY_SKILL_ROWS = 4;

/** Class slots on the sheet (Requirements: Identity Block). */
export const CLASS_SLOTS = 3;

/** A whole number field that is always present. */
const integer = (initial, options={}) => new NumberField({required: true, nullable: false, integer: true, initial, ...options});

/** A text field that may be empty. */
const text = () => new StringField({required: true, blank: true});

/**
 * Data model for player characters.
 *
 * Stored fields are what the player enters. prepareDerivedData() adds what
 * is calculated from them; see rules/character.mjs. Keys for race, class and
 * skill are the keys in CONFIG.MFA. They are not limited to a fixed list here,
 * so a key the rules data later drops makes that entry blank rather than
 * making the whole character invalid.
 *
 * Derived values, added to the stored structure:
 *   level, proficiency                      total level and its proficiency bonus
 *   abilities.<key>.mod, .check, .save      modifier, ability check total, saving throw total
 *   skills.core[i] / skills.ancillary[i]:   name, category, bonus, values: [{ability, total}]
 *   initiative.total
 *   speed.combat, speed.movement            feet per round and per minute
 *   spellcasting                            one entry per casting class: maxTier,
 *                                           prepared, cantrips, lists: [{list, ability, mod, bonus}]
 */
export default class CharacterData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const skillRow = () => new SchemaField({
      key: text(),
      classSkill: new BooleanField(),
      expertise: new BooleanField()
    });
    const blankSkillRows = count => () => Array.from({length: count}, () => ({key: "", classSkill: false, expertise: false}));

    return {
      // Identity block
      race: text(),
      alignment: text(),
      xp: integer(0, {min: 0}),
      classes: new ArrayField(new SchemaField({
        key: text(),
        level: integer(0, {min: 0})
      }), {initial: () => Array.from({length: CLASS_SLOTS}, () => ({key: "", level: 0}))}),

      // Selection block
      rollOptions: new SchemaField({
        audience: new StringField({required: true, choices: ["public", "judge"], initial: "public"}),
        advantage: new StringField({required: true, choices: ["advantage", "normal", "disadvantage"], initial: "normal"})
      }),

      // Attributes block, and the saving throw checkboxes
      abilities: new SchemaField(Object.fromEntries(ABILITY_KEYS.map(key => [key, new SchemaField({
        value: integer(10, {min: 1, max: 25}),
        saveProficient: new BooleanField()
      })]))),

      // Saves and skills block
      skills: new SchemaField({
        core: new ArrayField(skillRow(), {initial: blankSkillRows(CORE_SKILL_ROWS)}),
        ancillary: new ArrayField(skillRow(), {initial: blankSkillRows(ANCILLARY_SKILL_ROWS)})
      }),

      // Combat block
      hp: new SchemaField({
        value: integer(0),
        max: integer(0, {min: 0})
      }),
      ac: new SchemaField({value: integer(10)}),
      initiative: new SchemaField({bonus: integer(0)}),
      speed: new SchemaField({bonus: integer(0)}),
      exhaustion: integer(0, {min: 0, max: 6}),

      // Inventory block: coins carried (Requirements: Inventory Block 2-3)
      coins: new SchemaField({
        cp: integer(0, {min: 0}),
        sp: integer(0, {min: 0}),
        gp: integer(0, {min: 0})
      })
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    const derived = deriveCharacter(this, MFA);
    this.level = derived.level;
    this.proficiency = derived.proficiency;
    for ( const key of ABILITY_KEYS ) Object.assign(this.abilities[key], derived.abilities[key]);
    for ( const list of ["core", "ancillary"] ) {
      this.skills[list].forEach((row, i) => Object.assign(row, derived.skills[list][i]));
    }
    this.initiative.total = derived.initiative.total;
    Object.assign(this.speed, derived.speed);
    this.spellcasting = derived.spellcasting;
  }
}
