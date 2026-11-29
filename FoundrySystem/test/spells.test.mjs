/**
 * Casting and preparing spells (system/module/rules/spells.mjs), spell
 * attacks' proficiency, and what the Spells tab shows, for Izin, a 5th level
 * wizard (test/fixtures/izin.json).
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {MFA} from "../system/module/config.mjs";
import {deriveCharacter} from "../system/module/rules/character.mjs";
import {
  cannotPrepare, castable, castingBonus, castingDc, castingOutcome, characterPreparationPlan, formatMinutes,
  preparationMinutes, preparationsLost, preparedByClass, spellCaster
} from "../system/module/rules/spells.mjs";
import {prepareSpellsContext} from "../system/module/sheets/spells-context.mjs";
import {preparePreparationContext} from "../system/module/apps/spell-preparation-context.mjs";

const izin = JSON.parse(await readFile(new URL("./fixtures/izin.json", import.meta.url), "utf8"));
const lang = JSON.parse(await readFile(new URL("../system/lang/en.json", import.meta.url), "utf8"));
const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
const i18n = {localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name])};

/** Izin's items as the rules see them, with some spells' data replaced: {name: changes}. */
function items(changes={}) {
  return izin.items.map(i => ({id: i._id, name: i.name, type: i.type, system: {...structuredClone(i.system), ...changes[i.name]}}));
}
const spellsOf = list => list.filter(i => i.type === "spell");
const spell = (list, name) => list.find(i => i.name === name);

/** Izin, with some system fields and spells changed, as the Spells tab sees him. */
function character({system={}, spells={}}={}) {
  const data = {...structuredClone(izin.system), ...system};
  const list = items(spells);
  const {spellcasting} = deriveCharacter(data, MFA, {spells: spellsOf(list)});
  return {name: izin.name, system: {...data, spellcasting}, items: list};
}

const BOOK = "izinSpellbook000";
const arcane = {spellcasting: deriveCharacter(izin.system, MFA).spellcasting};

describe("the casting check", () => {
  test("the DC is 14 plus the tier cast at", () => {
    assert.equal(castingDc(0), 14);
    assert.equal(castingDc(1), 15);
    assert.equal(castingDc(9), 23);
  });

  test("the bonus: -2 per tier above the highest, -3 for arcane magic in armor", () => {
    assert.equal(castingBonus({bonus: 5, castTier: 3, maxTier: 3}), 5);
    assert.equal(castingBonus({bonus: 5, castTier: 5, maxTier: 3}), 1);
    assert.equal(castingBonus({bonus: 5, castTier: 1, maxTier: 3, arcaneInArmor: true}), 2);
    assert.equal(castingBonus({bonus: 5, castTier: 4, maxTier: null}), 5, "no highest tier, no penalty");
  });

  test("meeting the DC succeeds; failing by more than 4 loses the preparation", () => {
    const at = (natural, total) => castingOutcome({natural, total, dc: 15});
    assert.deepEqual(at(10, 15), {success: true, critical: false, lost: false, mishap: false});
    assert.deepEqual(at(9, 14), {success: false, critical: false, lost: false, mishap: false});
    assert.deepEqual(at(6, 11), {success: false, critical: false, lost: false, mishap: false}, "failed by 4");
    assert.deepEqual(at(5, 10), {success: false, critical: false, lost: true, mishap: false}, "failed by 5");
  });

  test("a natural 20 is a critical success, except for arcane magic in armor", () => {
    assert.equal(castingOutcome({natural: 20, total: 25, dc: 15}).critical, true);
    assert.equal(castingOutcome({natural: 20, total: 22, dc: 15, noCriticalSuccess: true}).critical, false);
    assert.equal(castingOutcome({natural: 20, total: 22, dc: 15, noCriticalSuccess: true}).success, true);
    assert.equal(castingOutcome({natural: 20, total: 14, dc: 23}).critical, false, "a 20 that misses the DC");
  });

  test("a natural 1, or a total of 1 or less, is a mishap and fails", () => {
    assert.deepEqual(castingOutcome({natural: 1, total: 16, dc: 15}), {success: false, critical: false, lost: false, mishap: true});
    assert.equal(castingOutcome({natural: 3, total: 1, dc: 14}).mishap, true);
    assert.equal(castingOutcome({natural: 3, total: 1, dc: 14}).lost, true);
  });
});

describe("which class casts a spell", () => {
  const list = items();

  test("Izin casts his arcane spells as a wizard", () => {
    const caster = spellCaster(spell(list, "Magic Missile").system, arcane.spellcasting);
    assert.equal(caster.entry.class, "wizard");
    assert.equal(caster.list.list, "Arcane");
  });

  test("no class of his casts a divine spell", () => {
    assert.equal(spellCaster({lists: ["Divine"], castingClass: ""}, arcane.spellcasting), null);
  });

  test("a cleric-wizard casts a spell on both lists with the class it is set to, or the first that can", () => {
    const {spellcasting} = deriveCharacter({...structuredClone(izin.system),
      classes: [{key: "cleric", level: 2}, {key: "wizard", level: 3}, {key: "", level: 0}]}, MFA);
    const both = {lists: ["Arcane", "Divine"], castingClass: ""};
    assert.equal(spellCaster(both, spellcasting).entry.class, "cleric");
    assert.equal(spellCaster({...both, castingClass: "wizard"}, spellcasting).entry.class, "wizard");
    assert.equal(spellCaster({...both, castingClass: "wizard"}, spellcasting).list.list, "Arcane");
    assert.equal(spellCaster({lists: ["Arcane"], castingClass: ""}, spellcasting).entry.class, "wizard");
  });
});

describe("preparing spells", () => {
  test("a spell can be cast if it is prepared, or is a ritual in one of the character's books", () => {
    const books = new Set([BOOK]);
    const list = items();
    assert.deepEqual(castable(spell(list, "Magic Missile").system, books), {prepared: true, fromBook: false, any: true});
    assert.deepEqual(castable(spell(list, "Detect Magic").system, books), {prepared: false, fromBook: true, any: true});
    assert.deepEqual(castable(spell(list, "Alarm").system, books), {prepared: false, fromBook: false, any: false},
      "a ritual not written in his book");
    assert.deepEqual(castable(spell(list, "Sleep").system, books), {prepared: false, fromBook: false, any: false},
      "in his book, but not a ritual");
    assert.equal(castable(spell(list, "Detect Magic").system, new Set()).any, false, "without the book");
  });

  test("10 minutes a cantrip, 30 a tier, twice that above the highest tier", () => {
    assert.equal(preparationMinutes(0, 3), 10);
    assert.equal(preparationMinutes(1, 3), 30);
    assert.equal(preparationMinutes(3, 3), 90);
    assert.equal(preparationMinutes(4, 3), 240);
    assert.equal(preparationMinutes(4, null), 120);
  });

  test("Izin's preparations: 6 spells and 4 cantrips", () => {
    assert.deepEqual(preparedByClass(spellsOf(items()), arcane.spellcasting), {wizard: {spells: 6, cantrips: 4}});
    assert.equal(formatMinutes(310), "5 h 10 min");
    assert.equal(formatMinutes(60), "1 h");
    assert.equal(formatMinutes(20), "20 min");
    assert.equal(formatMinutes(0), "0 min");
  });

  test("falling to 0 hit points loses every preparation", () => {
    const list = spellsOf(items());
    const prepared = list.filter(s => s.system.prepared).map(s => s.id);
    assert.equal(prepared.length, 9);
    assert.deepEqual(preparationsLost({hp: 5, int: 16}, {hp: 0, int: 16}, list, arcane.spellcasting), prepared);
    assert.deepEqual(preparationsLost({hp: 0, int: 16}, {hp: -3, int: 16}, list, arcane.spellcasting), [], "already lost");
    assert.deepEqual(preparationsLost({hp: 17, int: 16}, {hp: 4, int: 16}, list, arcane.spellcasting), []);
  });

  test("a wizard's Intelligence falling below 13 loses the wizard's preparations only", () => {
    const {spellcasting} = deriveCharacter({...structuredClone(izin.system),
      classes: [{key: "wizard", level: 3}, {key: "cleric", level: 2}, {key: "", level: 0}]}, MFA);
    const list = [
      {id: "arcane", system: {lists: ["Arcane"], castingClass: "", prepared: 1}},
      {id: "divine", system: {lists: ["Divine"], castingClass: "", prepared: 2}},
      {id: "none", system: {lists: ["Arcane"], castingClass: "", prepared: 0}}
    ];
    assert.deepEqual(preparationsLost({hp: 10, int: 13}, {hp: 10, int: 12}, list, spellcasting), ["arcane"]);
    assert.deepEqual(preparationsLost({hp: 10, int: 12}, {hp: 10, int: 11}, list, spellcasting), [], "already below");
  });
});

describe("spell attacks", () => {
  /** A Scorching Ray attack line, rolled with Intelligence and proficiency: Izin's Magic Missile line, changed. */
  const ray = spellId => ({
    ...structuredClone(izin.system.attacks[0]), id: "izinRay000000001", name: "Scorching Ray", spellId,
    toHit: {enabled: true, ability: "int", proficiency: "proficient", bonus: 0, critical: 20},
    damage: {enabled: true, formula: "2d6", ability: "", bonus: 0, type: "fire"}
  });

  test("take proficiency from the casting class's level, weapons from the character's", () => {
    // Wizard 3 (proficiency +2) and thief 6: 9th level (+4).
    const system = {...structuredClone(izin.system), attacks: [ray("izinScorchingRay"), ray("")],
      classes: [{key: "wizard", level: 3}, {key: "thief", level: 6}, {key: "", level: 0}]};
    const [spellAttack, plain] = deriveCharacter(system, MFA, {spells: spellsOf(items())}).attacks;
    assert.equal(spellAttack.toHit.bonus, 2 + 2);
    assert.equal(plain.toHit.bonus, 2 + 4);
  });

  test("Izin's Burning Hands takes its DC from his wizard spells", () => {
    const index = izin.system.attacks.findIndex(a => a.name === "Burning Hands");
    const burning = deriveCharacter(izin.system, MFA, {spells: spellsOf(items())}).attacks[index];
    assert.deepEqual(burning.save, {dc: 13, ability: "dex", effect: "half damage"});
  });
});

describe("the Spells tab", () => {
  test("Izin's casting: Intelligence, DC 13, +5; and his limits, all used", () => {
    const {classes} = prepareSpellsContext(character(), MFA, i18n);
    assert.deepEqual(classes, [{
      name: "Wizard", level: 5,
      lists: [{list: "Arcane", showList: false, ability: "Int", bonus: "+5", saveDc: 13}],
      maxTier: 3, prepared: 6, preparedLimit: 6, overPrepared: false,
      cantrips: 4, cantripLimit: 4, overCantrips: false, fromList: false
    }]);
  });

  test("spells by tier, alphabetically, marked if they cannot be cast", () => {
    const {tiers} = prepareSpellsContext(character(), MFA, i18n);
    assert.deepEqual(tiers.map(t => t.label), ["Cantrips", "Tier 1", "Tier 2", "Tier 3"]);
    const first = tiers[1].spells;
    assert.deepEqual(first.map(s => s.name),
      ["Alarm", "Burning Hands", "Detect Magic", "Identify", "Magic Missile", "Shield", "Sleep"]);
    assert.deepEqual(first.filter(s => !s.castable).map(s => s.name), ["Alarm", "Sleep"]);
    assert.deepEqual(first.filter(s => s.fromBook).map(s => s.name), ["Detect Magic", "Identify"]);
    const missile = first.find(s => s.name === "Magic Missile");
    assert.equal(missile.prepared, 2);
    assert.equal(missile.components, "V S");
    assert.equal(missile.castLabel, "Cast Magic Missile");
  });

  test("more preparations than the class allows are flagged, not refused", () => {
    const [wizard] = prepareSpellsContext(character({spells: {Sleep: {prepared: 1}, Light: {prepared: 2}}}), MFA, i18n).classes;
    assert.equal(wizard.prepared, 7);
    assert.equal(wizard.overPrepared, true);
    assert.equal(wizard.cantrips, 5);
    assert.equal(wizard.overCantrips, true);
  });

  test("a cleric prepares from the whole divine list", () => {
    const cleric = character({system: {classes: [{key: "cleric", level: 1}, {key: "", level: 0}, {key: "", level: 0}]}});
    const [entry] = prepareSpellsContext(cleric, MFA, i18n).classes;
    assert.equal(entry.name, "Cleric");
    assert.equal(entry.fromList, true);
    assert.equal(entry.prepared, 0, "his arcane spells are no cleric's");
  });

  test("a character with no casting class, and no spells", () => {
    const thief = {...character({system: {classes: [{key: "thief", level: 5}]}}), items: []};
    assert.deepEqual(prepareSpellsContext(thief, MFA, i18n), {classes: [], tiers: [], hasSpells: false});
  });
});

describe("planning preparations after a good rest", () => {
  /** Izin's plan, with some spells' counts planned: {name: count}. */
  function plan(counts={}, changes={}) {
    const izinNow = character(changes);
    const planned = Object.fromEntries(Object.entries(counts).map(([name, count]) => [spell(izinNow.items, name).id, count]));
    const result = characterPreparationPlan(izinNow, planned, MFA);
    const row = name => result.spells.find(r => r.id === spell(izinNow.items, name).id);
    return {...result, row};
  }

  test("nothing planned: no change, no time; his limits are reached, so nothing can be added", () => {
    const {spells, classes, minutes, over, changed, row} = plan();
    assert.equal(spells.length, 14);
    assert.deepEqual(classes.wizard, {spells: 6, cantrips: 4, spellLimit: 6, cantripLimit: 4, overSpells: false, overCantrips: false});
    assert.deepEqual({minutes, over, changed}, {minutes: 0, over: false, changed: false});
    assert.deepEqual(spells.filter(r => r.canAdd), []);
    assert.deepEqual(row("Magic Missile"), {id: "izinMagicMissile", classKey: "wizard", tier: 1, from: 2, to: 2, minutes: 0,
      cannot: null, canAdd: false, canRemove: true});
    assert.equal(row("Sleep").canRemove, false, "not prepared, so nothing to take away");
  });

  test("swapping Burning Hands for Sleep: half an hour, and still 6 of 6", () => {
    const {classes, minutes, changed, row} = plan({"Burning Hands": 0, "Sleep": 1});
    assert.equal(classes.wizard.spells, 6);
    assert.deepEqual({minutes, changed}, {minutes: 30, changed: true});
    assert.deepEqual([row("Sleep").from, row("Sleep").to, row("Sleep").minutes], [0, 1, 30]);
    assert.equal(row("Burning Hands").minutes, 0, "taking away takes no time");
  });

  test("taking one away frees a preparation for any spell, at its own time", () => {
    const {row, minutes} = plan({"Magic Missile": 1});
    assert.equal(minutes, 0);
    assert.equal(row("Scorching Ray").canAdd, true);
    assert.equal(row("Magic Missile").canAdd, true);
    assert.equal(row("Light").canAdd, false, "cantrips have their own limit, still reached");
    assert.equal(plan({"Magic Missile": 1, "Scorching Ray": 1}).minutes, 60);
    assert.equal(plan({"Magic Missile": 1, "Fireball": 2}).minutes, 90);
  });

  test("above his highest tier takes twice as long", () => {
    const {minutes} = plan({"Burning Hands": 0, "Scorching Ray": 1}, {spells: {"Scorching Ray": {tier: 4}}});
    assert.equal(minutes, 240);
  });

  test("more than a class allows is over, and flagged per kind", () => {
    const spells = plan({"Sleep": 1});
    assert.deepEqual([spells.over, spells.classes.wizard.overSpells, spells.classes.wizard.overCantrips], [true, true, false]);
    const cantrips = plan({"Light": 2});
    assert.deepEqual([cantrips.over, cantrips.classes.wizard.overCantrips], [true, true]);
  });

  test("a wizard prepares only what is in one of his books: Alarm cannot be added", () => {
    const {row} = plan({"Magic Missile": 1, "Alarm": 1});
    assert.deepEqual([row("Alarm").cannot, row("Alarm").to, row("Alarm").canAdd], ["book", 0, false]);
    const bookless = plan({"Magic Missile": 1}, {spells: {"Magic Missile": {spellbooks: []}}});
    assert.equal(bookless.row("Magic Missile").cannot, "book");
    assert.equal(bookless.row("Magic Missile").canRemove, true, "what is prepared can still be taken away");
  });

  test("a wizard with Intelligence below 13 prepares nothing", () => {
    const {row, minutes} = plan({"Magic Missile": 1, "Sleep": 1},
      {system: {abilities: {...structuredClone(izin.system.abilities), int: {value: 12, saveProficient: true}}}});
    assert.deepEqual([row("Sleep").cannot, row("Sleep").to], ["intelligence", 0]);
    assert.equal(minutes, 0);
  });

  test("which classes need the spell in a book", () => {
    const books = new Set([BOOK]);
    const inBook = {spellbooks: [BOOK]};
    const notInBook = {spellbooks: []};
    assert.equal(cannotPrepare(inBook, "wizard", {bookIds: books, fromBook: true, intelligence: 16}), null);
    assert.equal(cannotPrepare(notInBook, "wizard", {bookIds: books, fromBook: true, intelligence: 16}), "book");
    assert.equal(cannotPrepare(notInBook, "cleric", {bookIds: books, fromBook: false, intelligence: 8}), null,
      "a cleric prays for any spell on the list");
    assert.equal(cannotPrepare(inBook, "wizard", {bookIds: books, fromBook: true, intelligence: 12}), "intelligence");
    assert.equal(cannotPrepare(inBook, "bard", {bookIds: books, fromBook: true, intelligence: 8}), null,
      "Intelligence 13 is a wizard's rule");
  });

  test("spells none of his classes casts are left out", () => {
    const thief = character({system: {classes: [{key: "thief", level: 5}, {key: "", level: 0}, {key: "", level: 0}]}});
    assert.deepEqual(characterPreparationPlan(thief, {}, MFA), {spells: [], classes: {}, minutes: 0, over: false, changed: false});
  });
});

describe("the preparation window", () => {
  const context = (counts={}, changes={}) => {
    const izinNow = character(changes);
    const planned = Object.fromEntries(Object.entries(counts).map(([name, count]) => [spell(izinNow.items, name).id, count]));
    return preparePreparationContext(izinNow, planned, MFA, i18n);
  };
  const row = (ctx, name) => ctx.tiers.flatMap(t => t.spells).find(s => s.name === name);

  test("his limits as planned, the spells by tier, and the time", () => {
    const ctx = context({"Burning Hands": 0, "Sleep": 1});
    assert.deepEqual(ctx.classes, [{name: "Wizard", level: 5, spells: "6 / 6", overSpells: false, cantrips: "4 / 4", overCantrips: false}]);
    assert.deepEqual(ctx.tiers.map(t => t.label), ["Cantrips", "Tier 1", "Tier 2", "Tier 3"]);
    assert.deepEqual(ctx.tiers[1].spells.map(s => s.name),
      ["Alarm", "Burning Hands", "Detect Magic", "Identify", "Magic Missile", "Shield", "Sleep"]);
    assert.deepEqual({time: ctx.time, over: ctx.over, changed: ctx.changed, empty: ctx.empty},
      {time: "30 min", over: false, changed: true, empty: false});
  });

  test("each spell: its count as planned, what changed, and why it cannot be added", () => {
    const ctx = context({"Burning Hands": 0, "Sleep": 1});
    const sleep = row(ctx, "Sleep");
    assert.deepEqual({count: sleep.count, added: sleep.added, change: sleep.change, className: sleep.className},
      {count: 1, added: true, change: "+1 · 30 min", className: ""});
    assert.equal(sleep.addLabel, "Prepare Sleep once more");
    const burning = row(ctx, "Burning Hands");
    assert.deepEqual({count: burning.count, removed: burning.removed, change: burning.change, canRemove: burning.canRemove},
      {count: 0, removed: true, change: "−1", canRemove: false});
    assert.equal(row(ctx, "Alarm").cannot, "not in a spellbook");
    assert.equal(row(ctx, "Fireball").change, "");
  });

  test("over a limit says so", () => {
    const ctx = context({"Light": 2});
    assert.equal(ctx.over, true);
    assert.equal(ctx.classes[0].cantrips, "5 / 4");
    assert.equal(ctx.classes[0].overCantrips, true);
  });

  test("a wizard and cleric: each spell says which class prepares it", () => {
    const ctx = context({}, {system: {classes: [{key: "wizard", level: 3}, {key: "cleric", level: 2}, {key: "", level: 0}]}});
    assert.deepEqual(ctx.classes.map(c => c.name), ["Wizard", "Cleric"]);
    assert.equal(row(ctx, "Sleep").className, "Wizard");
  });

  test("no spells to prepare", () => {
    const thief = character({system: {classes: [{key: "thief", level: 5}, {key: "", level: 0}, {key: "", level: 0}]}});
    const ctx = preparePreparationContext(thief, {}, MFA, i18n);
    assert.deepEqual({classes: ctx.classes, tiers: ctx.tiers, empty: ctx.empty, time: ctx.time},
      {classes: [], tiers: [], empty: true, time: "0 min"});
  });
});
