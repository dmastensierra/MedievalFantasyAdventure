/**
 * Carried items, containers, storage locations, ammunition and light
 * (Requirements: Inventory Block, Possessions Page). Plain functions over
 * item-like objects ({id, name, type, system}), no Foundry.
 *
 * An item is carried when it is in no storage location ("" location), or is in
 * a container that is carried. Weight and quantity are per item: a line weighs
 * quantity x weight, and a container line its contents too.
 */
import {coinWeight} from "./units.mjs";

/** Item types that can be owned and carried: everything but spells. */
export const CARRIED_TYPES = Object.freeze(["weapon", "armor", "gear"]);

/** How a storage location is held (Requirements: Possessions Page 5). */
export const TENURES = Object.freeze(["owned", "leased"]);

/**
 * The cone of a bullseye lantern, in degrees: its dim light reaches 120 feet
 * and is 60 feet wide there (09-equipment.md), about 28°. Foundry gives bright
 * and dim light one angle, so the bright cone is a little wider than the
 * chapter's 20 feet at 60.
 */
export const CONE_ANGLE = Math.round(2 * Math.atan((60 / 2) / 120) * 180 / Math.PI);

/** A character's weapons, armor and gear. */
export const inventoryItems = items => [...items].filter(i => CARRIED_TYPES.includes(i.type));

/** Whether an item can hold others. */
export const isContainer = item => (item?.type === "gear") && Boolean(item.system.container?.enabled);

/** Pounds for one line: quantity x weight each. */
export const lineWeight = item => (item.system.quantity ?? 0) * (item.system.weight ?? 0);

/** Items by id. */
const indexed = items => new Map(inventoryItems(items).map(i => [i.id, i]));

/** The container an item is in, if it is one of the character's containers. */
function containerOf(item, byId) {
  const container = item.system.containerId ? byId.get(item.system.containerId) : null;
  return isContainer(container) && (container.id !== item.id) ? container : null;
}

/**
 * Where an item is: its outermost container's location, or its own.
 * @param {object} item
 * @param {Map<string, object>} byId  the character's items by id
 * @returns {string}  a storage location's id, or "" for carried
 */
export function itemLocation(item, byId) {
  const seen = new Set([item.id]);
  let outermost = item;
  for ( let c = containerOf(item, byId); c && !seen.has(c.id); c = containerOf(c, byId) ) {
    seen.add(c.id);
    outermost = c;
  }
  return outermost.system.location ?? "";
}

/** Whether an item is carried, in hand or in a carried container. */
export const isCarried = (item, byId) => itemLocation(item, byId) === "";

/**
 * Items as lines in display order: each item followed by what is inside it,
 * alphabetically, with its depth and its weight (its own line plus contents).
 * @param {object[]} items  the items to show; a container's contents must be among them to show inside it
 * @returns {{item: object, depth: number, weight: number}[]}
 */
export function inventoryLines(items) {
  const byId = new Map(items.map(i => [i.id, i]));
  const contents = new Map();
  const outer = [];
  for ( const item of items ) {
    const container = containerOf(item, byId);
    if ( container ) contents.set(container.id, [...(contents.get(container.id) ?? []), item]);
    else outer.push(item);
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  const lines = [];
  const placed = new Set();
  const place = (item, depth) => {
    placed.add(item.id);
    const line = {item, depth, weight: lineWeight(item)};
    lines.push(line);
    for ( const inner of (contents.get(item.id) ?? []).sort(byName) ) {
      if ( !placed.has(inner.id) ) line.weight += place(inner, depth + 1);
    }
    return line.weight;
  };
  for ( const item of outer.sort(byName) ) place(item, 0);
  // Containers inside one another in a loop reach no outer item: show them at the top.
  for ( const item of items.filter(i => !placed.has(i.id)).sort(byName) ) place(item, 0);
  return lines;
}

/**
 * The weight a character carries: carried items, containers' contents, and coins.
 * @param {Iterable<object>} items  all the character's items
 * @param {{cp?: number, sp?: number, gp?: number}} coins
 * @returns {number}  pounds
 */
export function carriedWeight(items, coins) {
  const byId = indexed(items);
  let weight = coinWeight(coins);
  for ( const item of byId.values() ) if ( isCarried(item, byId) ) weight += lineWeight(item);
  return weight;
}

/**
 * The containers an item can be put in: the character's containers, other
 * than itself and anything inside it.
 * @param {object} item
 * @param {Iterable<object>} items  all the character's items
 * @returns {object[]}  alphabetically
 */
export function containerChoices(item, items) {
  const byId = indexed(items);
  const inside = new Set([item.id]);
  // Anything whose chain of containers reaches the item is inside it.
  for ( const other of byId.values() ) {
    const seen = new Set([other.id]);
    for ( let c = containerOf(other, byId); c && !seen.has(c.id); c = containerOf(c, byId) ) {
      if ( c.id === item.id ) inside.add(other.id);
      seen.add(c.id);
    }
  }
  return [...byId.values()].filter(c => isContainer(c) && !inside.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What an attack line uses up when rolled: the carried items linked to it,
 * alphabetically (Requirements, top level 3-4).
 * @param {string} attackId
 * @param {Iterable<object>} items  all the character's items
 * @returns {{linked: object[], available: object[]}}  available: those with any left
 */
export function ammunitionFor(attackId, items) {
  const byId = indexed(items);
  const linked = [...byId.values()]
    .filter(i => attackId && (i.system.attackId === attackId) && isCarried(i, byId))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {linked, available: linked.filter(i => i.system.quantity > 0)};
}

/**
 * What lighting a light source takes. One with time left just relights.
 * Otherwise it burns a fuel item the character carries (a lantern's flask of
 * oil), or one of itself (a torch from the stack).
 * @param {object} item     the light source
 * @param {Iterable<object>} items  all the character's items
 * @returns {{use: object|null, minutes: number, missing: string|null}}
 *   use: the item to take one from; minutes: how long it will burn;
 *   missing: the name of what is needed and not carried
 */
export function lighting(item, items) {
  const light = item.system.light;
  if ( light.remaining > 0 ) return {use: null, minutes: light.remaining, missing: null};
  if ( light.fuel ) {
    const byId = indexed(items);
    const wanted = light.fuel.trim().toLowerCase();
    const fuel = [...byId.values()].find(i => (i.name.trim().toLowerCase() === wanted) && (i.system.quantity > 0) && isCarried(i, byId));
    return fuel ? {use: fuel, minutes: light.minutes, missing: null} : {use: null, minutes: 0, missing: light.fuel};
  }
  if ( item.system.quantity < 1 ) return {use: null, minutes: 0, missing: item.name};
  return {use: item, minutes: light.minutes, missing: null};
}

/**
 * The light a character's token gives off: the farthest-reaching lit light
 * source they carry, in Foundry's terms (dim is the outer radius).
 * @param {Iterable<object>} items
 * @returns {{bright: number, dim: number, angle: number}|null}  null when nothing is lit
 */
export function tokenLight(items) {
  const byId = indexed(items);
  const lit = [...byId.values()].filter(i => i.system.light?.source && i.system.light.lit && isCarried(i, byId));
  if ( !lit.length ) return null;
  const reach = i => i.system.light.bright + i.system.light.dim;
  const best = lit.reduce((a, b) => (reach(b) > reach(a) ? b : a));
  const {bright, shape} = best.system.light;
  return {bright, dim: reach(best), angle: shape === "cone" ? CONE_ANGLE : 360};
}

/**
 * A character's possessions by where they are: carried first, then each
 * storage location in order, then any whose location has been deleted.
 * @param {Iterable<object>} items  all the character's items
 * @param {{id: string}[]} locations  the character's storage locations
 * @returns {{id: string|null, location: object|null, lines: object[], weight: number}[]}
 *   id: "" for carried, a location's id, or null for unknown; lines as inventoryLines()
 */
export function possessionsByLocation(items, locations) {
  const byId = indexed(items);
  const known = new Set(locations.map(l => l.id));
  const groups = [
    {id: "", location: null, items: []},
    ...locations.map(location => ({id: location.id, location, items: []})),
    {id: null, location: null, items: []}
  ];
  const groupOf = new Map(groups.map(g => [g.id, g]));
  for ( const item of byId.values() ) {
    const where = itemLocation(item, byId);
    groupOf.get(where === "" ? "" : (known.has(where) ? where : null)).items.push(item);
  }
  return groups.map(({items: grouped, ...group}) => {
    const lines = inventoryLines(grouped);
    return {...group, lines, weight: lines.filter(l => l.depth === 0).reduce((sum, l) => sum + l.weight, 0)};
  });
}

/**
 * An item's changes, with what they imply: an item put in a container, or
 * left in a storage location, is no longer equipped (Requirements: Inventory
 * Block 9).
 * @param {Record<string, *>} changes  flat changes: {"system.containerId": "abc"}
 * @returns {Record<string, *>}
 */
export function withImpliedChanges(changes) {
  const stowed = changes["system.containerId"] || changes["system.location"];
  return stowed ? {...changes, "system.equipped": false} : changes;
}

/**
 * The change an input on the character sheet makes to one of the character's
 * items (inputs marked data-item-field, inside an element with the item's
 * data-item-id): a checkbox's state, a whole number of at least 0, or text.
 * @param {{type: string, value: string, checked?: boolean, dataset: object}} input
 * @returns {Record<string, *>}  flat changes, with what they imply
 */
export function itemFieldChanges(input) {
  const field = input.dataset.itemField;
  let value = input.value;
  if ( input.type === "checkbox" ) value = Boolean(input.checked);
  else if ( input.type === "number" ) value = Math.max(0, Math.floor(Number(input.value) || 0));
  return withImpliedChanges({[field]: value});
}
