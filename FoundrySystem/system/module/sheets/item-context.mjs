/**
 * What the item sheet's templates render, and how its form saves.
 * Kept apart from the sheet class so the tests can use it without a browser.
 */
import {formatCost, formatWeight} from "../rules/units.mjs";

/** Item types with quantity, weight and cost. */
export const CARRIED_TYPES = Object.freeze(["weapon", "armor", "gear"]);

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
  }
  return context;
}

/**
 * Adjust an item form's submitted data before it is saved: weapon properties
 * typed as "Finesse, light" become a list, the spell list checkboxes become a
 * list of names, and a casting time that is a number sets the segments too.
 * @param {object} data  the expanded form data; changed in place and returned
 */
export function itemFormChanges(data) {
  const system = data.system;
  if ( !system ) return data;
  if ( typeof system.properties === "string" ) {
    system.properties = system.properties.split(",").map(p => p.trim()).filter(Boolean);
  }
  if ( system.lists && !Array.isArray(system.lists) ) {
    system.lists = Object.entries(system.lists).filter(([, checked]) => checked).map(([list]) => list);
  }
  if ( typeof system.castingTime === "string" ) {
    system.segments = /^\d+$/.test(system.castingTime.trim()) ? Number(system.castingTime.trim()) : null;
  }
  return data;
}
