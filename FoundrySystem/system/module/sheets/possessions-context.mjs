/**
 * What the Possessions tab renders (Requirements: Possessions Page): the
 * places the character keeps things, everything they own grouped by where it
 * is, and their spellbooks with the spells written in each. Kept apart from
 * the sheet class so the tests can build it without a browser.
 */
import {TENURES, inventoryItems, isContainer, itemLocation, possessionsByLocation} from "../rules/inventory.mjs";
import {formatPounds} from "./core-context.mjs";

/**
 * A storage location's name for lists: "Townhouse, Stonebridge", or as much of
 * that as the player has filled in. "" if nothing is.
 */
export function locationLabel(location) {
  const named = [location.description, location.settlement].map(s => s?.trim()).filter(Boolean).join(", ");
  return named || location.kingdom?.trim() || "";
}

/**
 * @param {{system: object, items: Iterable<object>}} actor  with derived data prepared
 * @param {object} rules  CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 */
export function preparePossessionsContext(actor, rules, i18n) {
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const items = [...(actor.items ?? [])];
  const byId = new Map(inventoryItems(items).map(i => [i.id, i]));
  const {locations} = actor.system;
  const labelOf = location => locationLabel(location) || format("MFA.Possessions.LocationN", {n: locations.indexOf(location) + 1});
  const carriedLabel = localize("MFA.Possessions.Carried");
  const unknownLabel = localize("MFA.Possessions.Unknown");
  const whereChoices = [{value: "", label: carriedLabel}, ...locations.map(l => ({value: l.id, label: labelOf(l)}))];

  // Where the character keeps things (Possessions Page 4-5).
  const places = locations.map((location, i) => ({
    ...location,
    prefix: `system.locations.${i}`,
    label: labelOf(location),
    tenures: TENURES.map(t => ({value: t, label: localize(`MFA.Possessions.Tenure.${t}`), selected: location.tenure === t})),
    deleteLabel: format("MFA.Possessions.DeleteLocation", {location: labelOf(location)})
  }));

  // Everything owned, by where it is; contents under their container (Possessions Page 1, 3).
  const groups = possessionsByLocation(items, locations)
    .filter(group => (group.id !== null) || group.lines.length)
    .map(group => ({
      title: group.id === "" ? carriedLabel : (group.id === null ? unknownLabel : labelOf(group.location)),
      unknown: group.id === null,
      weight: formatPounds(group.weight) || "0",
      lines: group.lines.map(({item, depth, weight}) => {
        const where = item.system.location;
        const options = whereChoices.map(c => ({...c, selected: c.value === where}));
        if ( !whereChoices.some(c => c.value === where) ) options.push({value: where, label: unknownLabel, selected: true});
        return {
          id: item.id,
          name: item.name,
          quantity: item.system.quantity,
          weight: formatPounds(weight),
          container: isContainer(item),
          contained: depth > 0,
          depth: Math.min(depth, 3),
          // An item in a container goes wherever its container goes.
          inside: depth > 0 ? format("MFA.Possessions.Inside", {container: byId.get(item.system.containerId)?.name ?? ""}) : "",
          where: options,
          quantityLabel: format("MFA.Inventory.Quantity", {item: item.name}),
          whereLabel: format("MFA.Possessions.Where", {item: item.name}),
          showLabel: format("MFA.Inventory.Show", {item: item.name}),
          deleteLabel: format("MFA.Possessions.DeleteItem", {item: item.name})
        };
      }),
      empty: !group.lines.length
    }));

  // Spellbooks and prayer books, and what is written in each (Possessions Page 2).
  const spells = items.filter(i => i.type === "spell");
  const spellbooks = [...byId.values()].filter(i => (i.type === "gear") && i.system.spellbook)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(book => {
      const where = itemLocation(book, byId);
      const location = locations.find(l => l.id === where);
      const written = spells.filter(s => s.system.spellbooks.includes(book.id));
      const tiers = Array.from({length: 10}, (_, tier) => ({
        label: tier === 0 ? localize("MFA.Spell.Cantrips") : format("MFA.Item.TierN", {tier}),
        spells: written.filter(s => s.system.tier === tier).map(s => s.name).sort((a, b) => a.localeCompare(b)).join(", ")
      })).filter(t => t.spells);
      return {
        id: book.id,
        name: book.name,
        where: where === "" ? carriedLabel : (location ? labelOf(location) : unknownLabel),
        carried: where === "",
        tiers,
        count: written.length,
        showLabel: format("MFA.Inventory.Show", {item: book.name})
      };
    });

  return {places, groups, spellbooks, hasSpellbooks: spellbooks.length > 0};
}
