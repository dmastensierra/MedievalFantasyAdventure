/**
 * Carried items, containers, storage locations, ammunition, light and
 * encumbrance (system/module/rules/inventory.mjs), and what the Inventory
 * block, the Possessions tab, the Bio tab and an item's sheet show, for Black
 * Dougal and Izin (test/fixtures).
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {MFA} from "../system/module/config.mjs";
import {deriveCharacter} from "../system/module/rules/character.mjs";
import {
  ammunitionFor, carriedWeight, containerChoices, inventoryLines, isCarried, itemFieldChanges, itemLocation, lighting,
  possessionsByLocation, tokenLight, withImpliedChanges
} from "../system/module/rules/inventory.mjs";
import {spellbookIds} from "../system/module/rules/spells.mjs";
import {coinWeight} from "../system/module/rules/units.mjs";
import {prepareBioContext} from "../system/module/sheets/bio-context.mjs";
import {prepareInventory} from "../system/module/sheets/core-context.mjs";
import {itemFormChanges, prepareItemContext} from "../system/module/sheets/item-context.mjs";
import {locationLabel, preparePossessionsContext} from "../system/module/sheets/possessions-context.mjs";

const fixture = async name => JSON.parse(await readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const dougal = await fixture("black-dougal.json");
const izin = await fixture("izin.json");
const lang = JSON.parse(await readFile(new URL("../system/lang/en.json", import.meta.url), "utf8"));
const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
const i18n = {localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name])};

/** A character's items as the rules see them, with some items' data replaced: {name: changes}. */
function itemsOf(character, changes={}) {
  return character.items.map(i => ({id: i._id, name: i.name, type: i.type, system: {...structuredClone(i.system), ...changes[i.name]}}));
}
const named = (items, name) => items.find(i => i.name === name);
const indexed = items => new Map(items.map(i => [i.id, i]));
const ROOM = "dougalRoomStnbrg";

/** A character with derived weight, encumbrance and spellcasting, as the sheet's contexts see them. */
function character(source, {system={}, items: changes={}}={}) {
  const data = {...structuredClone(source.system), ...system};
  const items = itemsOf(source, changes);
  const derived = deriveCharacter(data, MFA, {spells: items.filter(i => i.type === "spell"), items});
  return {
    name: source.name, uuid: "Actor.test",
    system: {...data, weight: derived.weight, encumbrance: derived.encumbrance, spellcasting: derived.spellcasting},
    items, derived
  };
}

/** Dougal's carried weight: his gear, and his purse. */
const DOUGAL_GEAR = 2 + 2 + 15 + 1 + (18 * 0.05) + (4 * 0.05) + 5 + 3 + (2 * 2) + 1 + 1;
const DOUGAL_COINS = coinWeight(dougal.system.coins);

describe("where things are", () => {
  test("an item is where its outermost container is", () => {
    const items = itemsOf(dougal);
    const byId = indexed(items);
    assert.equal(itemLocation(named(items, "Arrows"), byId), "", "in his quiver, which he carries");
    assert.equal(itemLocation(named(items, "Lantern, hooded"), byId), ROOM);
    const packAtHome = itemsOf(dougal, {Backpack: {location: ROOM}});
    assert.equal(itemLocation(named(packAtHome, "Torch"), indexed(packAtHome)), ROOM, "the torches go with the pack");
    assert.equal(isCarried(named(packAtHome, "Torch"), indexed(packAtHome)), false);
  });

  test("a container that is gone, or not a container, or a loop, leaves the item where it says", () => {
    const gone = itemsOf(dougal, {Torch: {containerId: "noSuchItem00000", location: ROOM}});
    assert.equal(itemLocation(named(gone, "Torch"), indexed(gone)), ROOM);
    const notContainer = itemsOf(dougal, {Torch: {containerId: "dougalRapier0000"}});
    assert.equal(itemLocation(named(notContainer, "Torch"), indexed(notContainer)), "");
    const loop = itemsOf(dougal, {Backpack: {containerId: "dougalQuiver0000", location: ROOM}, Quiver: {containerId: "dougalBackpack00"}});
    assert.equal(itemLocation(named(loop, "Torch"), indexed(loop)), "", "the loop is broken at the quiver, which is carried");
  });

  test("lines: alphabetical, each container's contents under it, a container weighing its contents too", () => {
    const items = itemsOf(dougal);
    const byId = indexed(items);
    const lines = inventoryLines(items.filter(i => (i.type !== "spell") && isCarried(i, byId)));
    assert.deepEqual(lines.map(l => `${"  ".repeat(l.depth)}${l.item.name}`), [
      "Backpack", "  Rations (1 day)", "  Tinderbox", "  Torch",
      "Leather",
      "Quiver", "  Arrows", "  Arrows +1",
      "Rapier", "Shortbow", "Thieves' tools"
    ]);
    const weight = name => lines.find(l => l.item.name === name).weight;
    assert.equal(weight("Backpack"), 5 + 4 + 1 + 3);
    assert.ok(Math.abs(weight("Quiver") - 2.1) < 1e-9);
  });

  test("containers inside one another in a loop still show", () => {
    const loop = itemsOf(dougal, {Backpack: {containerId: "dougalQuiver0000"}, Quiver: {containerId: "dougalBackpack00"}});
    const names = inventoryLines(loop.filter(i => i.type !== "spell")).map(l => l.item.name);
    assert.ok(names.includes("Backpack") && names.includes("Quiver") && names.includes("Torch"));
  });

  test("what he carries weighs his gear, and his coins (09-equipment.md)", () => {
    assert.ok(Math.abs(carriedWeight(itemsOf(dougal), dougal.system.coins) - (DOUGAL_GEAR + DOUGAL_COINS)) < 1e-9);
    assert.ok(Math.abs(DOUGAL_COINS - ((26 / 200) + (371 / 200) + (296 / 100))) < 1e-9);
  });

  test("a container cannot go in itself, or in anything inside it", () => {
    const items = itemsOf(dougal, {Quiver: {containerId: "dougalBackpack00"}});
    const names = item => containerChoices(named(items, item), items).map(c => c.name);
    assert.deepEqual(names("Torch"), ["Backpack", "Quiver"]);
    assert.deepEqual(names("Quiver"), ["Backpack"]);
    assert.deepEqual(names("Backpack"), [], "the quiver is in the backpack");
  });

  test("by where they are: carried, the rented room, and anything whose location was deleted", () => {
    const items = itemsOf(dougal, {Rope: {}, "Rope, hempen (50 feet)": {location: "deletedPlace0000"}});
    const groups = possessionsByLocation(items, dougal.system.locations);
    assert.deepEqual(groups.map(g => g.id), ["", ROOM, null]);
    assert.deepEqual(groups[1].lines.map(l => l.item.name), ["Clothes, fine", "Lantern, hooded", "Oil (flask)"]);
    assert.equal(groups[1].weight, 6 + 2 + 2);
    assert.deepEqual(groups[2].lines.map(l => l.item.name), ["Rope, hempen (50 feet)"]);
  });

  test("only the spellbooks a character carries count", () => {
    assert.deepEqual([...spellbookIds(itemsOf(izin))], ["izinSpellbook000"], "his old spellbook is at the tower");
    assert.deepEqual([...spellbookIds(itemsOf(izin, {Backpack: {location: "izinTowerRoom000"}}))], [], "nor when his pack is left there");
  });
});

describe("ammunition", () => {
  test("the shortbow uses the arrows in his quiver, alphabetically", () => {
    const {linked, available} = ammunitionFor("dougalShortbow03", itemsOf(dougal));
    assert.deepEqual(linked.map(i => i.name), ["Arrows", "Arrows +1"]);
    assert.deepEqual(available.map(i => i.name), ["Arrows", "Arrows +1"]);
    assert.deepEqual(ammunitionFor("dougalRapier0001", itemsOf(dougal)), {linked: [], available: []});
  });

  test("none left, or left at home, cannot be used", () => {
    const empty = ammunitionFor("dougalShortbow03", itemsOf(dougal, {Arrows: {quantity: 0}}));
    assert.deepEqual(empty.available.map(i => i.name), ["Arrows +1"]);
    const home = ammunitionFor("dougalShortbow03", itemsOf(dougal, {Quiver: {location: ROOM}}));
    assert.deepEqual(home, {linked: [], available: []});
  });
});

describe("light", () => {
  test("a torch burns one of itself; one with time left relights", () => {
    const items = itemsOf(dougal);
    const torch = named(items, "Torch");
    assert.deepEqual(lighting(torch, items), {use: torch, minutes: 60, missing: null});
    torch.system.light.remaining = 20;
    assert.deepEqual(lighting(torch, items), {use: null, minutes: 20, missing: null});
    const none = itemsOf(dougal, {Torch: {quantity: 0}});
    assert.deepEqual(lighting(named(none, "Torch"), none), {use: null, minutes: 0, missing: "Torch"});
  });

  test("a lantern burns a flask of oil the character carries", () => {
    const atHome = itemsOf(dougal, {"Lantern, hooded": {location: ""}});
    assert.deepEqual(lighting(named(atHome, "Lantern, hooded"), atHome), {use: null, minutes: 0, missing: "Oil (flask)"},
      "his oil is in his room");
    const carried = itemsOf(dougal, {"Lantern, hooded": {location: ""}, "Oil (flask)": {location: ""}});
    const how = lighting(named(carried, "Lantern, hooded"), carried);
    assert.deepEqual([how.use.name, how.minutes], ["Oil (flask)", 360]);
  });

  test("the token's light: the farthest-reaching lit source carried, dim as Foundry's outer radius", () => {
    assert.equal(tokenLight(itemsOf(dougal)), null);
    const lit = (name, extra={}) => ({[name]: {light: {...named(itemsOf(dougal), name).system.light, lit: true}, ...extra}});
    assert.deepEqual(tokenLight(itemsOf(dougal, lit("Torch"))), {bright: 20, dim: 40, angle: 360});
    const both = itemsOf(dougal, {...lit("Torch"), ...lit("Lantern, hooded", {location: ""})});
    assert.deepEqual(tokenLight(both), {bright: 30, dim: 60, angle: 360});
    assert.equal(tokenLight(itemsOf(dougal, lit("Lantern, hooded"))), null, "a lantern lit at home lights nothing here");
    const bullseye = {light: {source: true, bright: 60, dim: 60, shape: "cone", lit: true}};
    const withBullseye = [...itemsOf(dougal), {id: "bullseye", name: "Lantern, bullseye", type: "gear", system: {quantity: 1, location: "", containerId: "", ...bullseye}}];
    assert.deepEqual(tokenLight(withBullseye), {bright: 60, dim: 120, angle: 28}, "60 feet wide at 120 feet");
  });
});

describe("editing items", () => {
  test("an item put in a container, or left in storage, is no longer equipped", () => {
    assert.deepEqual(withImpliedChanges({"system.containerId": "abc"}), {"system.containerId": "abc", "system.equipped": false});
    assert.deepEqual(withImpliedChanges({"system.location": ROOM}), {"system.location": ROOM, "system.equipped": false});
    assert.deepEqual(withImpliedChanges({"system.location": ""}), {"system.location": ""});
    assert.deepEqual(itemFormChanges({system: {containerId: "abc", equipped: true}}).system.equipped, false);
    assert.deepEqual(itemFormChanges({system: {containerId: "", location: "", equipped: true}}).system.equipped, true);
  });

  test("inputs on the sheet that change an item: checkboxes, whole numbers, text", () => {
    const input = (type, value, field, checked) => ({type, value, checked, dataset: {itemField: field}});
    assert.deepEqual(itemFieldChanges(input("checkbox", "on", "system.equipped", true)), {"system.equipped": true});
    assert.deepEqual(itemFieldChanges(input("number", "7.6", "system.quantity")), {"system.quantity": 7});
    assert.deepEqual(itemFieldChanges(input("number", "-2", "system.quantity")), {"system.quantity": 0});
    assert.deepEqual(itemFieldChanges(input("select-one", ROOM, "system.location")), {"system.location": ROOM, "system.equipped": false});
  });
});

describe("encumbrance (SRD 5.1, provisional)", () => {
  test("Dougal carries 40 lb. of his 135: unencumbered, still 30 feet", () => {
    const {derived} = character(dougal);
    assert.ok(Math.abs(derived.weight - (DOUGAL_GEAR + DOUGAL_COINS)) < 1e-9);
    assert.deepEqual([derived.encumbrance.capacity, derived.encumbrance.level, derived.speed.combat], [135, null, 30]);
  });

  test("over 45 lb. he is encumbered and 10 feet slower; over 90, 20 slower and at disadvantage", () => {
    const encumbered = character(dougal, {items: {"Rope, hempen (50 feet)": {location: ""}}}).derived;
    assert.deepEqual([encumbered.encumbrance.level, encumbered.speed.combat, encumbered.speed.movement], ["Encumbered", 20, 80]);
    const heavy = character(dougal, {items: {Leather: {quantity: 6}}}).derived;
    assert.deepEqual([heavy.encumbrance.level, heavy.speed.combat, heavy.encumbrance.disadvantage],
      ["Heavily Encumbered", 10, ["str", "dex", "con"]]);
  });
});

describe("the Inventory block", () => {
  test("Dougal's lines: equipped, contents indented under their containers, a flame for the torch", () => {
    const {lines} = prepareInventory(character(dougal), MFA, i18n);
    const line = name => lines.find(l => l.name === name);
    assert.deepEqual(lines.map(l => l.name).slice(0, 4), ["Backpack", "Rations (1 day)", "Tinderbox", "Torch"]);
    assert.deepEqual({...line("Backpack"), light: undefined}, {
      id: "dougalBackpack00", name: "Backpack", quantity: 1, equipped: true, contained: false, depth: 0, container: true,
      weight: "13", light: undefined,
      equippedLabel: "Backpack is equipped", quantityLabel: "How many Backpack", showLabel: "Show Backpack"
    });
    assert.deepEqual([line("Torch").contained, line("Torch").depth, line("Torch").weight], [true, 1, "3"]);
    assert.deepEqual(line("Torch").light, {lit: false, label: "Light Torch"});
    assert.equal(line("Arrows").weight, "0.9");
    assert.equal(line("Rapier").light, null);
    assert.ok(!lines.some(l => l.name === "Lantern, hooded"), "the lantern is in his room");
  });

  test("the load: weight against capacity, and what it does", () => {
    const light = prepareInventory(character(dougal), MFA, i18n);
    assert.deepEqual({capacity: light.capacity, status: light.status, effects: light.effects, encumbered: light.encumbered},
      {capacity: 135, status: "Unencumbered", effects: "", encumbered: false});
    assert.equal(light.weight, "40.05", "40.045 lb.: his gear, and 4.945 lb. of coins");
    const heavy = prepareInventory(character(dougal, {items: {Leather: {quantity: 6}}}), MFA, i18n);
    assert.deepEqual([heavy.status, heavy.effects, heavy.encumbered],
      ["Heavily Encumbered", "20 ft. slower; disadvantage on Str, Dex, Con", true]);
  });

  test("a lit torch says how long it has left", () => {
    const torch = named(itemsOf(dougal), "Torch").system.light;
    const lit = prepareInventory(character(dougal, {items: {Torch: {light: {...torch, lit: true, remaining: 45}}}}), MFA, i18n);
    assert.deepEqual(lit.lines.find(l => l.name === "Torch").light, {lit: true, label: "Put out Torch (45 min left)"});
  });

  test("nothing carried", () => {
    const purse = character(dougal);
    purse.system.weight = DOUGAL_COINS;
    const {lines, empty, weight} = prepareInventory({...purse, items: []}, MFA, i18n);
    assert.deepEqual([lines, empty, weight], [[], true, String(Number(DOUGAL_COINS.toFixed(2)))]);
  });
});

describe("the Possessions tab", () => {
  test("his storage location, with its fields", () => {
    const {places} = preparePossessionsContext(character(dougal), MFA, i18n);
    assert.equal(places.length, 1);
    const [room] = places;
    assert.deepEqual({prefix: room.prefix, label: room.label, tenure: room.tenures.find(t => t.selected).value, owner: room.owner},
      {prefix: "system.locations.0", label: "Rented room over the Gilded Goose, Stonebridge", tenure: "leased", owner: "Widow Marsh"});
    assert.equal(locationLabel({kingdom: "Westmarch", settlement: "", description: ""}), "Westmarch");
    assert.equal(locationLabel({kingdom: "", settlement: "", description: ""}), "");
  });

  test("everything, by where it is, with where each top-level item is kept", () => {
    const {groups} = preparePossessionsContext(character(dougal), MFA, i18n);
    assert.deepEqual(groups.map(g => [g.title, g.lines.length]),
      [["Carried", 11], ["Rented room over the Gilded Goose, Stonebridge", 4]], "no deleted-location group when nothing is in one");
    const lantern = groups[1].lines.find(l => l.name === "Lantern, hooded");
    assert.deepEqual(lantern.where.map(o => `${o.label}${o.selected ? "*" : ""}`),
      ["Carried", "Rented room over the Gilded Goose, Stonebridge*"]);
    const arrows = groups[0].lines.find(l => l.name === "Arrows");
    assert.deepEqual([arrows.contained, arrows.inside], [true, "in Quiver"]);
    assert.equal(groups[1].weight, "20");
  });

  test("a deleted location's items are listed apart, still pointing at it", () => {
    const {groups} = preparePossessionsContext(character(dougal, {system: {locations: []}}), MFA, i18n);
    const lost = groups.find(g => g.unknown);
    assert.equal(lost.title, "Location deleted");
    assert.deepEqual(lost.lines[0].where.map(o => `${o.label}${o.selected ? "*" : ""}`), ["Carried", "Location deleted*"]);
  });

  test("Izin's spellbooks: the one he carries, and the old one at the tower, with what is written in each", () => {
    const {spellbooks, hasSpellbooks} = preparePossessionsContext(character(izin), MFA, i18n);
    assert.equal(hasSpellbooks, true);
    assert.deepEqual(spellbooks.map(b => [b.name, b.where, b.carried, b.count]), [
      ["Old spellbook", "Tower room at the Collegium, Wyvernmere", false, 1],
      ["Spellbook", "Carried", true, 13]
    ]);
    assert.deepEqual(spellbooks[0].tiers, [{label: "Tier 1", spells: "Alarm"}]);
    assert.deepEqual(spellbooks[1].tiers[0], {label: "Cantrips", spells: "Light, Mage Hand, Minor Illusion, Prestidigitation"});
    assert.equal(preparePossessionsContext(character(dougal), MFA, i18n).hasSpellbooks, false);
  });
});

describe("the Bio tab", () => {
  test("his looks, titles and writing", () => {
    const bio = prepareBioContext(character(dougal), i18n, {enriched: {backstory: "<p>enriched</p>"}, editable: true});
    assert.deepEqual(bio.fields.map(f => `${f.label}: ${f.value}`), [
      "Age: 34", "Size: Medium", "Height: 5' 9\"", "Weight: 150 lb.", "Eye color: Grey", "Skin color: Olive", "Hair color: Black, tied back"
    ]);
    assert.deepEqual(bio.titles, [{title: "Freeman of Stonebridge", grantedBy: "The Stonebridge town council",
      prefix: "system.bio.titles.0", index: 0, deleteLabel: "Delete Freeman of Stonebridge"}]);
    assert.deepEqual(bio.texts.map(t => [t.name, t.label]), [
      ["system.bio.description", "Description"], ["system.bio.connections", "Family, allies and organizations"],
      ["system.bio.backstory", "Backstory"]
    ]);
    assert.equal(bio.texts[2].html, "<p>enriched</p>");
    assert.equal(bio.texts[0].html, dougal.system.bio.description, "shown as stored when not enriched");
  });
});

describe("an item's sheet, on the character", () => {
  /** Dougal's item as the item sheet sees it: with its parent. */
  function itemContext(name, changes={}) {
    const actor = character(dougal, changes);
    const item = {...named(actor.items, name), parent: actor};
    return prepareItemContext(item, MFA, i18n);
  }
  const options = dropdown => dropdown.options.map(o => `${o.label}${o.selected ? "*" : ""}`);

  test("arrows: in his quiver, carried, used up by the shortbow", () => {
    const {inventory} = itemContext("Arrows");
    assert.equal(inventory.inContainer, true);
    assert.deepEqual(options(inventory.container), ["Not in a container", "Backpack", "Quiver*"]);
    assert.deepEqual(options(inventory.location), ["Carried*", "Rented room over the Gilded Goose, Stonebridge"]);
    assert.deepEqual(options(inventory.attack), ["None", "Rapier", "Shortbow*"]);
    assert.equal(inventory.totalWeight, "");
  });

  test("a container says what it weighs with its contents", () => {
    assert.equal(itemContext("Backpack").inventory.totalWeight, "13 lb. with what is in it");
  });

  test("a container or attack that is gone shows as gone, and is kept", () => {
    const {inventory} = itemContext("Arrows", {items: {Arrows: {containerId: "goneContainer00", attackId: "goneAttack000000"}}});
    assert.deepEqual(options(inventory.container), ["Not in a container", "Backpack", "Quiver", "Location deleted*"]);
    assert.deepEqual(options(inventory.attack), ["None", "Rapier", "Shortbow", "Location deleted*"]);
  });

  test("not on a character: no inventory fields", () => {
    const item = {...named(itemsOf(dougal), "Arrows"), parent: null};
    assert.equal(prepareItemContext(item, MFA, i18n).inventory, null);
  });
});
