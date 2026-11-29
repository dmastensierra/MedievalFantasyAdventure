import {MFA} from "../config.mjs";
import {ABILITY_KEYS} from "../rules/abilities.mjs";
import {ATTACK_PROFICIENCY, MODIFIER_TARGETS, blankModifier} from "../rules/attacks.mjs";
import {deriveCharacter} from "../rules/character.mjs";
import {TENURES} from "../rules/inventory.mjs";

const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

/** Rows the sheet shows before the player adds more (Requirements: Saves and Skills Block 6 and 8). */
export const CORE_SKILL_ROWS = 12;
export const ANCILLARY_SKILL_ROWS = 4;

/** Class slots on the sheet (Requirements: Identity Block). */
export const CLASS_SLOTS = 3;

/** Global modifier rows the sheet starts with. */
export const MODIFIER_ROWS = 3;

/** A whole number field that is always present. */
const integer = (initial, options={}) => new NumberField({required: true, nullable: false, integer: true, initial, ...options});

/** A text field that may be empty. */
const text = (initial="") => new StringField({required: true, blank: true, initial});

/** Rich text, edited with Foundry's editor. */
const html = () => new HTMLField({required: true, blank: true});

/** One set of damage on an attack (Requirements: Combat Block 6.6-6.10). */
const damageField = (enabled, ability) => new SchemaField({
  enabled: new BooleanField({initial: enabled}),
  formula: text(),
  ability: text(ability),
  bonus: integer(0),
  type: text()
});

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
 *   speed.combat, speed.movement            feet per round and per minute, after encumbrance
 *   weight, encumbrance                     pounds carried, coins included, and what that does
 *   ac.total                                armor class with global modifiers
 *   attacks[i].derived                      toHit, damage and save; see rules/attacks.mjs
 *   modifiers[i].invalid                    an active modifier that could not be read
 *   saveDcs                                 save DC by source, for attacks with saving throws
 *   spellcasting                            one entry per casting class: maxTier,
 *                                           prepared, cantrips, lists: [{list, ability, mod, bonus, saveDc}]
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

      // Attacks and spellcasting (Requirements: Combat Block 3-6). Ability fields
      // hold an ability key, or "" for none.
      attacks: new ArrayField(new SchemaField({
        id: new StringField({required: true, blank: false, initial: () => foundry.utils.randomID()}),
        name: text(),
        range: text(),
        spellId: text(),  // a spell item the attack casts: it must be prepared, and the casting check comes first
        toHit: new SchemaField({
          enabled: new BooleanField({initial: true}),
          ability: text("str"),
          proficiency: new StringField({required: true, choices: ATTACK_PROFICIENCY, initial: "proficient"}),
          bonus: integer(0),
          critical: integer(20, {min: 2, max: 20})
        }),
        damage: damageField(true, "str"),
        damage2: damageField(false, ""),
        save: new SchemaField({
          enabled: new BooleanField(),
          ability: text("dex"),
          dcSource: text("fixed"),
          dc: integer(10, {min: 0}),
          effect: text()
        }),
        description: text()
      })),

      // Global attack, damage and AC modifiers (Requirements: Combat Block 7-8)
      modifiers: new ArrayField(new SchemaField({
        active: new BooleanField({initial: true}),
        target: new StringField({required: true, choices: MODIFIER_TARGETS, initial: "attack"}),
        value: text(),
        name: text(),
        type: text()
      }), {initial: () => Array.from({length: MODIFIER_ROWS}, blankModifier)}),

      // Inventory block: coins carried (Requirements: Inventory Block 2-3)
      coins: new SchemaField({
        cp: integer(0, {min: 0}),
        sp: integer(0, {min: 0}),
        gp: integer(0, {min: 0})
      }),

      // Possessions page: where the character keeps things with some safety
      // (Requirements: Possessions Page 4-5). Items name a location by its id.
      locations: new ArrayField(new SchemaField({
        id: new StringField({required: true, blank: false, initial: () => foundry.utils.randomID()}),
        kingdom: text(),
        settlement: text(),
        description: text(),
        tenure: new StringField({required: true, choices: TENURES, initial: "owned"}),
        paidThrough: text(),  // a date, as the player writes it
        owner: text(),        // the owner, or the liege it is held from
        notes: text()
      })),

      // Bio page
      bio: new SchemaField({
        age: text(),
        size: text(),
        height: text(),
        weight: text(),
        eyes: text(),
        skin: text(),
        hair: text(),
        titles: new ArrayField(new SchemaField({title: text(), grantedBy: text()})),
        description: html(),
        connections: html(),  // family, allies and organizations
        backstory: html()
      })
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    const items = this.parent?.items ? [...this.parent.items] : [];
    const derived = deriveCharacter(this, MFA, {spells: items.filter(i => i.type === "spell"), items});
    this.level = derived.level;
    this.proficiency = derived.proficiency;
    for ( const key of ABILITY_KEYS ) Object.assign(this.abilities[key], derived.abilities[key]);
    for ( const list of ["core", "ancillary"] ) {
      this.skills[list].forEach((row, i) => Object.assign(row, derived.skills[list][i]));
    }
    this.initiative.total = derived.initiative.total;
    Object.assign(this.speed, derived.speed);
    this.weight = derived.weight;
    this.encumbrance = derived.encumbrance;
    this.ac.total = derived.ac.total;
    this.attacks.forEach((attack, i) => { attack.derived = derived.attacks[i]; });
    this.modifiers.forEach((modifier, i) => { modifier.invalid = derived.invalidModifiers.includes(i); });
    this.saveDcs = derived.saveDcs;
    this.spellcasting = derived.spellcasting;
  }
}
