/**
 * Data models for items: weapons, armor, gear (tools included) and spells.
 *
 * Compendium entries come from Rules/data via tools/build-packs.mjs. On a
 * character, carried items also record what is equipped, carried in what,
 * and kept where; see rules/inventory.mjs.
 */
const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

const integer = (initial, options={}) => new NumberField({required: true, nullable: false, integer: true, initial, ...options});
const number = (initial, options={}) => new NumberField({required: true, nullable: false, initial, ...options});
const optionalInteger = (options={}) => new NumberField({required: true, nullable: true, integer: true, initial: null, ...options});
const text = (initial="") => new StringField({required: true, blank: true, initial});
const html = () => new HTMLField({required: true, blank: true});

/**
 * What every carried item has. Weight and cost are for one of them.
 *
 * On a character (Requirements: Inventory Block, Possessions Page):
 *   equipped     worn or in hand; never while in a container
 *   location     the id of one of the character's storage locations, or "" for
 *                carried. An item in a container is wherever its container is.
 *   containerId  the id of the container item it is in, or ""
 *   attackId     the id of the attack line that uses one up each time it is
 *                rolled (arrows for a bow), or ""
 */
function carried() {
  return {
    description: html(),
    quantity: integer(1, {min: 0}),
    weight: number(0, {min: 0}),  // pounds, each
    cost: number(0, {min: 0}),    // copper pieces, each; a sling bullet is 0.2
    category: text(),
    equipped: new BooleanField(),
    location: text(),
    containerId: text(),
    attackId: text()
  };
}

export class WeaponData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    return {
      ...carried(),
      damage: new SchemaField({formula: text(), type: text()}),
      properties: new ArrayField(new StringField({required: true, blank: false})),
      range: text()
    };
  }
}

export class ArmorData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    return {
      ...carried(),
      // "13 + Dex Mod (max +2)": base 13, dex, maxDex 2. A shield: "+2 to 3 opponents".
      ac: new SchemaField({
        base: optionalInteger({min: 0}),
        dex: new BooleanField(),
        maxDex: optionalInteger({min: 0}),
        shield: integer(0, {min: 0}),
        opponents: optionalInteger({min: 0})
      }),
      acText: text(),
      stealth: text(),
      rest: text(),
      arcane: text()
    };
  }
}

export class GearData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    return {
      ...carried(),
      group: text(),
      bundle: integer(1, {min: 1}),  // how many are sold together
      uses: new SchemaField({value: integer(0, {min: 0}), max: integer(0, {min: 0})}),
      // A spellbook or prayer book: spells can be written in it (Requirements: Inventory Block 12).
      spellbook: new BooleanField(),
      light: new SchemaField({
        source: new BooleanField(),
        bright: integer(0, {min: 0}),
        dim: integer(0, {min: 0}),      // beyond the bright radius, as the rules word it
        shape: new StringField({required: true, choices: ["radius", "cone"], initial: "radius"}),
        minutes: number(0, {min: 0}),   // how long one light, or one fuel, lasts
        fuel: text(),                   // the item it burns, by name
        lit: new BooleanField(),
        remaining: number(0, {min: 0})  // minutes left before it goes out
      }),
      container: new SchemaField({enabled: new BooleanField(), capacity: text()})
    };
  }
}

export class SpellData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    return {
      description: html(),
      tier: integer(0, {min: 0, max: 9}),
      school: text(),
      lists: new ArrayField(new StringField({required: true, blank: false})),
      castingTime: text(),              // as printed: "3", "1 minute"
      segments: optionalInteger({min: 0}),  // the casting time when it is a number of segments
      range: text(),
      components: new SchemaField({
        verbal: new BooleanField(),
        somatic: new BooleanField(),
        material: new BooleanField(),
        materials: text()
      }),
      duration: text(),
      concentration: new BooleanField(),
      ritual: new BooleanField(),
      higherTiers: html(),

      // On a character: how many times the spell is prepared (a caster may prepare
      // the same spell more than once), which of their classes casts it ("" works it
      // out from the spell lists), and the ids of the spellbooks it is written in.
      prepared: integer(0, {min: 0}),
      castingClass: text(),
      spellbooks: new ArrayField(new StringField({required: true, blank: false}))
    };
  }
}
