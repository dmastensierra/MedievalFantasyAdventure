import {MFA} from "../config.mjs";
import {ABILITY_KEYS} from "../rules/abilities.mjs";
import {MAX_MONSTER_SCORE, MORALE_RANGE, SIZES, deriveMonster} from "../rules/monster.mjs";
import {attacksField, html, integer, modifiersField, rollOptionsField, text} from "./fields.mjs";

const {ArrayField, BooleanField, SchemaField, StringField} = foundry.data.fields;

/**
 * Data model for monsters, and for NPCs taken from the Monsters compendium
 * (18-monsters.md). The fields follow a stat block in Rules/data/monsters/.
 *
 * Derived values, added to the stored structure; see rules/monster.mjs:
 *   abilities.<key>.mod, .check, .save   MFA modifier, check and saving throw totals
 *   skills[i].name, .total
 *   initiative.total
 *   speedCombat                          feet per round, from the first number in speed
 *   hp.average                           the hit dice's average
 *   ac.total                             armor class with global modifiers
 *   attacks[i].derived, modifiers[i].invalid, saveDcs   as for characters
 */
export default class MonsterData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    return {
      size: new StringField({required: true, choices: SIZES, initial: "medium"}),
      kind: text(),       // "humanoid (orc)"
      alignment: text(),

      // Morale: added to a d20 against the morale DC. Some creatures never check it.
      morale: new SchemaField({
        value: integer(0, MORALE_RANGE),
        never: new BooleanField()
      }),

      // The SRD challenge rating's proficiency bonus, for attacks, saves and DCs.
      proficiency: integer(2, {min: 0}),
      rollOptions: rollOptionsField("judge"),

      abilities: new SchemaField(Object.fromEntries(ABILITY_KEYS.map(key => [key, new SchemaField({
        value: integer(10, {min: 1, max: MAX_MONSTER_SCORE}),
        saveProficient: new BooleanField()
      })]))),

      // A skill the monster is good at: the rules' skill key, the ability it
      // uses, and what it adds on top of that ability's modifier.
      skills: new ArrayField(new SchemaField({
        key: text(),
        ability: text("wis"),
        bonus: integer(0)
      })),

      hp: new SchemaField({
        value: integer(1),
        max: integer(1, {min: 0}),
        formula: text("1d8")   // MFA gives hit points as dice: twice the SRD challenge rating, in d8s
      }),
      ac: new SchemaField({
        value: integer(10),
        note: text()           // "hide armor"
      }),
      speed: text("30 ft."),
      exhaustion: integer(0, {min: 0, max: 6}),

      senses: text(),
      languages: text(),
      vulnerabilities: text(),
      resistances: text(),
      immunities: text(),
      conditionImmunities: text(),

      attacks: attacksField(),
      modifiers: modifiersField(() => []),

      traits: html(),
      actions: html(),
      reactions: html(),
      legendary: html(),
      notes: html()
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    const derived = deriveMonster(this, MFA);
    for ( const key of ABILITY_KEYS ) Object.assign(this.abilities[key], derived.abilities[key]);
    this.skills.forEach((row, i) => Object.assign(row, derived.skills[i]));
    this.initiative = derived.initiative;
    this.speedCombat = derived.speed.combat;
    this.hp.average = derived.hp.average;
    this.ac.total = derived.ac.total;
    this.attacks.forEach((attack, i) => { attack.derived = derived.attacks[i]; });
    this.modifiers.forEach((modifier, i) => { modifier.invalid = derived.invalidModifiers.includes(i); });
    this.saveDcs = derived.saveDcs;
    // What the roll helpers shared with characters look for.
    this.spellcasting = [];
    this.encumbrance = null;
  }
}
