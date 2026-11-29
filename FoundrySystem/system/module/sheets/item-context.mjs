/**
 * What the item sheet's templates render, and how its form saves.
 * Kept apart from the sheet class so the tests can use it without a browser.
 */
import {CARRIED_TYPES, containerChoices, inventoryItems, inventoryLines, isContainer} from "../rules/inventory.mjs";
import {formatCost, formatWeight} from "../rules/units.mjs";
import {dropdown} from "./core-context.mjs";
import {locationLabel} from "./possessions-context.mjs";

/** Item types with quantity, weight and cost. */
export {CARRIED_TYPES} from "../rules/inventory.mjs";

/**
 * @param {{type: string, name: string, img: string, system: object}} item
 * @param {object} rules  CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 */
export function prepareItemContext(item, rules, i18n) {
  const s = item.system;
  const localize = key => i18n.localize(key);
  const context = {
    item,
    system: s,
    typeLabel: localize(`TYPES.Item.${item.type}`),
    carried: CARRIED_TYPES.includes(item.type),
    isSpell: item.type === "spell",
    damageTypes: rules.damageTypes
  };
  if ( context.carried ) {
    context.costText = formatCost(s.cost);
    context.weightText = formatWeight(s.weight);
    context.inventory = item.parent ? prepareInventoryFields(item, item.parent, i18n) : null;
  }
  if ( item.type === "weapon" ) context.propertiesText = s.properties.join(", ");
  if ( item.type === "gear" ) {
    context.shapes = ["radius", "cone"].map(value => ({value, label: localize(`MFA.Item.Shape.${value}`), selected: s.light.shape === value}));
  }
  if ( item.type === "spell" ) {
    context.tiers = Array.from({length: 10}, (_, tier) => ({
      value: tier,
      label: tier === 0 ? localize("MFA.Item.Cantrip") : i18n.format("MFA.Item.TierN", {tier}),
      selected: s.tier === tier
    }));
    context.lists = Object.keys(rules.spellcastingAbilities).map(list => ({
      name: `system.lists.${list}`, label: list, checked: s.lists.includes(list)
    }));

    // On a character: which of their classes casts it, and which of their books it is written in.
    const actor = item.parent ?? null;
    context.owned = Boolean(actor);
    if ( actor ) {
      context.castingClass = dropdown("system.castingClass", s.castingClass,
        (actor.system.spellcasting ?? []).map(e => ({value: e.class, label: rules.classes[e.class]?.name ?? e.class})),
        {blank: localize("MFA.Spell.AutoClass")});
      context.books = [...actor.items].filter(i => (i.type === "gear") && i.system.spellbook).map(book => ({
        name: `system.spellbooks.${book.id}`, label: book.name, checked: s.spellbooks.includes(book.id)
      }));
    }
  }
  return context;
}

/**
 * A carried item's place on its character (Requirements: Inventory Block
 * 6-11): equipped, the container it is in, where it is kept, and the attack
 * that uses it up.
 */
function prepareInventoryFields(item, actor, i18n) {
  const localize = key => i18n.localize(key);
  const s = item.system;
  const items = [...actor.items];
  const unknown = localize("MFA.Possessions.Unknown");
  // A value whose container, location or attack is gone shows as unknown, and is kept until changed.
  const choose = (name, value, choices, blank) => {
    const field = dropdown(name, value, choices, {blank});
    for ( const option of field.options ) if ( option.value && !choices.some(c => c.value === option.value) ) option.label = unknown;
    return field;
  };
  const inContainer = Boolean(s.containerId);
  const contents = isContainer(item) ? inventoryLines(inventoryItems(items)).find(l => l.item.id === item.id) : null;
  return {
    inContainer,
    container: choose("system.containerId", s.containerId,
      containerChoices(item, items).map(c => ({value: c.id, label: c.name})), localize("MFA.Item.NotInContainer")),
    location: choose("system.location", s.location,
      (actor.system.locations ?? []).map((l, i) => ({value: l.id, label: locationLabel(l) || i18n.format("MFA.Possessions.LocationN", {n: i + 1})})),
      localize("MFA.Possessions.Carried")),
    attack: choose("system.attackId", s.attackId,
      (actor.system.attacks ?? []).map(a => ({value: a.id, label: a.name || localize("MFA.Attack.Unnamed")})), localize("MFA.Item.NoAttack")),
    // A container weighs itself and what is in it (Inventory Block 14).
    totalWeight: contents ? i18n.format("MFA.Item.WithContents", {weight: formatWeight(contents.weight)}) : ""
  };
}

/**
 * Adjust an item form's submitted data before it is saved: weapon properties
 * typed as "Finesse, light" become a list, the spell list and spellbook
 * checkboxes become lists, a casting time that is a number sets the
 * segments too, and an item put in a container or left in storage is no
 * longer equipped.
 * @param {object} data  the expanded form data; changed in place and returned
 */
export function itemFormChanges(data) {
  const system = data.system;
  if ( !system ) return data;
  if ( typeof system.properties === "string" ) {
    system.properties = system.properties.split(",").map(p => p.trim()).filter(Boolean);
  }
  // Checkboxes named system.lists.<list> and system.spellbooks.<id> become lists of the ticked ones.
  for ( const field of ["lists", "spellbooks"] ) {
    if ( system[field] && !Array.isArray(system[field]) ) {
      system[field] = Object.entries(system[field]).filter(([, checked]) => checked).map(([key]) => key);
    }
  }
  if ( typeof system.castingTime === "string" ) {
    system.segments = /^\d+$/.test(system.castingTime.trim()) ? Number(system.castingTime.trim()) : null;
  }
  if ( system.containerId || system.location ) system.equipped = false;
  return data;
}
