/**
 * Fields characters and monsters share: attack lines, global modifiers, the
 * roll toggles, and small helpers for the rest.
 */
import {ATTACK_PROFICIENCY, MODIFIER_TARGETS} from "../rules/attacks.mjs";

const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

/** A whole number field that is always present. */
export const integer = (initial, options={}) => new NumberField({required: true, nullable: false, integer: true, initial, ...options});

/** A text field that may be empty. */
export const text = (initial="") => new StringField({required: true, blank: true, initial});

/** Rich text, edited with Foundry's editor. */
export const html = () => new HTMLField({required: true, blank: true});

/** The Selection block's toggles: who sees rolls, and advantage. */
export const rollOptionsField = (audience="public") => new SchemaField({
  audience: new StringField({required: true, choices: ["public", "judge"], initial: audience}),
  advantage: new StringField({required: true, choices: ["advantage", "normal", "disadvantage"], initial: "normal"})
});

/** One set of damage on an attack (Requirements: Combat Block 6.6-6.10). */
const damageField = (enabled, ability) => new SchemaField({
  enabled: new BooleanField({initial: enabled}),
  formula: text(),
  ability: text(ability),
  bonus: integer(0),
  type: text()
});

/**
 * Attack lines (Requirements: Combat Block 3-6). Ability fields hold an
 * ability key, or "" for none.
 */
export const attacksField = () => new ArrayField(new SchemaField({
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
}));

/** Global attack, damage and AC modifiers (Requirements: Combat Block 7-8). */
export const modifiersField = initial => new ArrayField(new SchemaField({
  active: new BooleanField({initial: true}),
  target: new StringField({required: true, choices: MODIFIER_TARGETS, initial: "attack"}),
  value: text(),
  name: text(),
  type: text()
}), {initial});
