/**
 * The sheet's templates and labels exist.
 *
 * Sheets run only in the browser, so their Foundry base classes are replaced
 * with empty stand-ins here. That is enough to read the static PARTS and TABS
 * and catch a misspelled template path or a missing translation before
 * Foundry does.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile, readdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));

globalThis.foundry = {
  applications: {
    api: {HandlebarsApplicationMixin: Base => class extends Base {}, ApplicationV2: class {}, DialogV2: class {}},
    sheets: {ActorSheetV2: class {}, ItemSheetV2: class {}}
  }
};
const {CharacterSheet, ItemSheet, MonsterSheet} = await import("../system/module/sheets/_module.mjs");
const {default: AttackConfig} = await import("../system/module/apps/attack-config.mjs");
const {default: SpellPreparation} = await import("../system/module/apps/spell-preparation.mjs");
const {COIN_KEYS} = await import("../system/module/sheets/core-context.mjs");
const {MONSTER_LINES, MONSTER_TEXTS} = await import("../system/module/sheets/monster-context.mjs");
const {SIZES} = await import("../system/module/rules/monster.mjs");
const {MFA} = await import("../system/module/config.mjs");
const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));

/** Look up a dotted key in the nested language file. */
const translate = key => key.split(".").reduce((node, part) => node?.[part], lang);

/** Every file under a folder, as paths relative to the system folder. */
async function filesUnder(folder) {
  const entries = await readdir(path.join(SYSTEM_DIR, folder), {recursive: true, withFileTypes: true});
  return entries.filter(e => e.isFile()).map(e => path.relative(SYSTEM_DIR, path.join(e.parentPath, e.name)));
}

/** The windows the system renders with Handlebars. */
const WINDOWS = {CharacterSheet, ItemSheet, MonsterSheet, AttackConfig, SpellPreparation};

/** A window's own templates (its parts, and the item sheet's per-type details) and the partials it loads. */
function templatesOf(Window) {
  const parts = Object.values(Window.PARTS);
  return {
    main: [...parts.map(p => p.template), ...Object.values(Window.DETAILS ?? {})].filter(t => t.startsWith("systems/mfa/")),
    partials: parts.flatMap(p => p.templates ?? [])
  };
}

/** The file behind a template path. */
const templateFile = template => path.join(SYSTEM_DIR, template.slice("systems/mfa/".length));

test("every template and partial each window loads exists", () => {
  for ( const [name, Window] of Object.entries(WINDOWS) ) {
    const {main, partials} = templatesOf(Window);
    assert.deepEqual([...main, ...partials].filter(t => !existsSync(templateFile(t))), [], name);
  }
});

test("every partial a window's templates include is loaded by that window", async () => {
  for ( const [name, Window] of Object.entries(WINDOWS) ) {
    const {main, partials} = templatesOf(Window);
    const included = new Set();
    const pending = [...main];
    while ( pending.length ) {
      const source = await readFile(templateFile(pending.pop()), "utf8");
      for ( const [, partial] of source.matchAll(/\{\{>\s*"([^"]+)"/g) ) {
        if ( !included.has(partial) ) pending.push(partial);
        included.add(partial);
      }
    }
    assert.deepEqual([...included].filter(p => !partials.includes(p)), [], `${name} renders partials it does not load`);
  }
});

test("every tab has a template part and a translated label", () => {
  for ( const [group, {tabs, labelPrefix}] of Object.entries(CharacterSheet.TABS) ) {
    for ( const {id} of tabs ) {
      assert.ok(CharacterSheet.PARTS[id], `${group}.${id} has no template part`);
      assert.equal(typeof translate(`${labelPrefix}.${id}`), "string", `${labelPrefix}.${id} is missing from en.json`);
    }
  }
});

test("every label in the templates is translated", async () => {
  const keys = [];
  for ( const file of await filesUnder("templates") ) {
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    keys.push(...[...source.matchAll(/localize\s+"([^"]+)"/g)].map(m => m[1]));
  }
  assert.ok(keys.length > 10, "found the template labels");
  assert.deepEqual(keys.filter(k => typeof translate(k) !== "string"), []);
});

test("clicking a value rolls the check it stands for", async () => {
  const calls = [];
  const actor = {
    inCombat: true,
    rollAbilityCheck: ability => calls.push(`ability ${ability}`),
    rollSave: ability => calls.push(`save ${ability}`),
    rollSkill: (skill, ability) => calls.push(`skill ${skill} ${ability}`),
    rollDeathSave: () => calls.push("death"),
    rollInitiative: options => calls.push(`initiative ${JSON.stringify(options)}`)
  };
  const roll = CharacterSheet.DEFAULT_OPTIONS.actions.roll;
  for ( const dataset of [
    {check: "ability", ability: "dex"},
    {check: "save", ability: "int"},
    {check: "skill", skill: "traps", ability: "int"},
    {check: "initiative"},
    {check: "death"}
  ] ) await roll.call({actor}, new Event("click"), {dataset});
  assert.deepEqual(calls, [
    "ability dex", "save int", "skill traps int", 'initiative {"rerollInitiative":true}', "death"
  ]);
  await assert.rejects(roll.call({actor}, new Event("click"), {dataset: {check: "attack"}}), /Unknown check/);
});

/** An actor's items, as Foundry's Collection offers them to the sheet: by id, and iterating the items. */
function itemsOf(items) {
  const collection = new Map(items.map(i => [i.id, i]));
  collection.filter = condition => [...collection.values()].filter(condition);
  collection.find = condition => [...collection.values()].find(condition);
  collection[Symbol.iterator] = () => collection.values();
  return collection;
}

/** A wizard's prepared Shield, and the wizard, as far as the sheet's spell buttons need them. */
function wizardWithShield(calls) {
  const spell = {
    id: "spell1", name: "Shield",
    system: {tier: 1, lists: ["Arcane"], castingClass: "", prepared: 1, ritual: false, spellbooks: []},
    sheet: {render: force => calls.push(`show ${force}`)}
  };
  return {
    id: "actor1", name: "Izin",
    system: {
      spellcasting: [{class: "wizard", level: 5, maxTier: 3, lists: [{list: "Arcane", bonus: 5}]}],
      attacks: [{id: "rapier", spellId: ""}, {id: "shieldAttack", spellId: "spell1"}]
    },
    items: itemsOf([spell]),
    castSpell: (id, options) => calls.push(`cast ${id} ${JSON.stringify(options)}`),
    rollAttack: (id, options) => calls.push(`roll ${id} ${JSON.stringify(options)}`)
  };
}

/** The cast dialog: what it was asked with, and the answer it gives. */
function castDialog(calls, answer) {
  globalThis.game = {i18n: {localize: key => key, format: key => key}};
  foundry.applications.handlebars = {renderTemplate: async (template, context) => {
    calls.push(`dialog: ${context.tiers.length} tiers`);
    return "";
  }};
  foundry.applications.api.DialogV2.input = async () => answer;
}

test("clicking an attack rolls it; its gear opens its setup window", async () => {
  const calls = [];
  const actor = wizardWithShield(calls);
  const line = {closest: () => ({dataset: {attackId: "rapier"}}), dataset: {}};
  // An open setup window for that attack is brought forward rather than opened twice.
  foundry.applications.instances = new Map([
    ["mfa-attack-actor1-rapier", {render: options => calls.push(`open ${JSON.stringify(options)}`)}]
  ]);
  const {rollAttack, editAttack} = CharacterSheet.DEFAULT_OPTIONS.actions;
  await rollAttack.call({actor}, new Event("click"), line);
  await editAttack.call({actor}, new Event("click"), line);
  assert.deepEqual(calls, ['roll rapier {"cast":{}}', 'open {"force":true}']);
});

test("an attack that casts a spell asks how to cast it first, unless Shift is held", async () => {
  const calls = [];
  const actor = wizardWithShield(calls);
  const line = {closest: () => ({dataset: {attackId: "shieldAttack"}}), dataset: {}};
  const {rollAttack} = CharacterSheet.DEFAULT_OPTIONS.actions;
  castDialog(calls, {tier: "2"});
  await rollAttack.call({actor}, new Event("click"), line);
  await rollAttack.call({actor}, {shiftKey: true}, line);
  castDialog(calls, null);
  await rollAttack.call({actor}, new Event("click"), line);
  assert.deepEqual(calls, [
    "dialog: 9 tiers", 'roll shieldAttack {"cast":{"tier":2,"ritual":false,"damaged":false,"melee":false,"armored":false,"begin":false}}',
    'roll shieldAttack {"cast":{}}',
    "dialog: 9 tiers"
  ], "dismissing the dialog rolls nothing");
});

test("clicking a spell asks how to cast it, then casts it; Shift casts it at once; the book opens it", async () => {
  const calls = [];
  const actor = wizardWithShield(calls);
  const row = {closest: () => ({dataset: {itemId: "spell1"}}), dataset: {}};
  const {castSpell, showSpell, spellToChat, openSpellList} = CharacterSheet.DEFAULT_OPTIONS.actions;
  castDialog(calls, {tier: "3", damaged: true});
  await castSpell.call({actor}, new Event("click"), row);
  await castSpell.call({actor}, {shiftKey: true}, row);
  castDialog(calls, null);
  await castSpell.call({actor}, new Event("click"), row);
  await showSpell.call({actor}, new Event("click"), row);
  assert.deepEqual(calls, [
    "dialog: 9 tiers", 'cast spell1 {"tier":3,"ritual":false,"damaged":true,"melee":false,"armored":false,"begin":false}',
    "cast spell1 {}",
    "dialog: 9 tiers",
    "show true"
  ]);
  assert.equal(typeof spellToChat, "function");
  assert.equal(typeof openSpellList, "function");
});

test("a spell that cannot be cast is not asked about: casting it says why", async () => {
  const calls = [];
  const actor = wizardWithShield(calls);
  actor.items.get("spell1").system.prepared = 0;
  const row = {closest: () => ({dataset: {itemId: "spell1"}}), dataset: {}};
  castDialog(calls, {tier: "1"});
  await CharacterSheet.DEFAULT_OPTIONS.actions.castSpell.call({actor}, new Event("click"), row);
  assert.deepEqual(calls, ["cast spell1 {}"]);
});

test("Prepare spells opens the preparation window; so does a good rest, for a spellcaster", async () => {
  const calls = [];
  const actor = wizardWithShield(calls);
  // An open window for the character is brought forward rather than opened twice.
  foundry.applications.instances = new Map([
    ["mfa-prepare-actor1", {render: options => calls.push(`prepare ${JSON.stringify(options)}`)}]
  ]);
  globalThis.game = {i18n: {localize: key => key, format: key => key}};
  foundry.applications.handlebars = {renderTemplate: async () => ""};
  foundry.applications.api.DialogV2.input = async () => ({arrangement: "own-bed"});
  const {prepareSpells, goodRest} = CharacterSheet.DEFAULT_OPTIONS.actions;

  await prepareSpells.call({actor}, new Event("click"), {dataset: {}});
  for ( const restful of [true, false] ) {
    actor.rollGoodRest = async choice => {
      calls.push(`rest ${choice.arrangement}`);
      return {goodRest: restful};
    };
    await goodRest.call({actor}, new Event("click"), {dataset: {}});
  }
  const thief = {...actor, system: {...actor.system, spellcasting: []}};
  thief.rollGoodRest = async () => ({goodRest: true});
  await goodRest.call({actor: thief}, new Event("click"), {dataset: {}});
  assert.deepEqual(calls, [
    'prepare {"force":true}',
    "rest own-bed", 'prepare {"force":true}',
    "rest own-bed"
  ], "not after a poor rest, nor for a character who casts nothing");
});

test("an attack with more than one kind of ammunition left asks which, unless Shift is held", async () => {
  const calls = [];
  const arrows = (id, name, quantity) => ({id, name, type: "gear", system: {quantity, attackId: "bow", location: "", containerId: ""}});
  const actor = {
    id: "actor1", name: "Dougal",
    system: {attacks: [{id: "bow", name: "Shortbow", spellId: ""}]},
    items: itemsOf([arrows("a1", "Arrows", 5), arrows("a2", "Arrows +1", 2), arrows("a3", "Arrows +2", 0)]),
    rollAttack: (id, options) => calls.push(`roll ${id} ${JSON.stringify(options)}`)
  };
  globalThis.game = {i18n: {localize: key => key, format: key => key}};
  foundry.applications.handlebars = {renderTemplate: async (template, context) => {
    calls.push(`ask ${context.items.map(i => `${i.id}${i.checked ? "*" : ""}`).join(" ")}`);
    return "";
  }};
  foundry.applications.api.DialogV2.input = async () => ({ammo: "a2"});
  const {rollAttack} = CharacterSheet.DEFAULT_OPTIONS.actions;
  const line = {closest: () => ({dataset: {attackId: "bow"}}), dataset: {}};
  await rollAttack.call({actor}, new Event("click"), line);
  await rollAttack.call({actor}, {shiftKey: true}, line);
  foundry.applications.api.DialogV2.input = async () => null;
  await rollAttack.call({actor}, new Event("click"), line);
  actor.items.get("a2").system.quantity = 0;
  await rollAttack.call({actor}, new Event("click"), line);
  assert.deepEqual(calls, [
    "ask a1* a2", 'roll bow {"cast":{},"ammo":"a2"}',
    'roll bow {"cast":{}}',
    "ask a1* a2",
    'roll bow {"cast":{}}'
  ], "Shift takes the first; dismissing rolls nothing; with one kind left there is nothing to ask");
});

test("an item's line opens it, lights it, or deletes it", async () => {
  const calls = [];
  const torch = {
    id: "torch1", name: "Torch", type: "gear",
    system: {quantity: 2, light: {source: true, lit: false, remaining: 0, minutes: 60, fuel: "", bright: 20, dim: 20, shape: "radius"}},
    sheet: {render: force => calls.push(`show ${force}`)},
    deleteDialog: () => calls.push("delete?")
  };
  const actor = {
    items: itemsOf([torch]),
    updateEmbeddedDocuments: async (type, updates) => calls.push(`${type} ${JSON.stringify(updates)}`),
    update: async data => calls.push(`token light ${data.prototypeToken.light.bright}`)
  };
  const line = {closest: () => ({dataset: {itemId: "torch1"}}), dataset: {}};
  const {showItem, toggleLight, deleteItem} = CharacterSheet.DEFAULT_OPTIONS.actions;
  await showItem.call({actor}, new Event("click"), line);
  await toggleLight.call({actor}, new Event("click"), line);
  await deleteItem.call({actor}, new Event("click"), line);
  assert.deepEqual(calls, [
    "show true",
    'Item [{"_id":"torch1","system.light.lit":true,"system.light.remaining":60,"system.quantity":1}]',
    "token light 0",
    "delete?"
  ], "the stand-in torch is not really lit, so the token stays dark");
});

test("every label in the code is translated", async () => {
  const keys = Object.values(MFA.abilities).flatMap(a => [a.label, a.abbreviation]);
  keys.push(...COIN_KEYS.map(k => `MFA.Coin.${k}`));
  keys.push(...["attack", "damage", "ac"].map(t => `MFA.Modifier.${t}`));
  keys.push(...["none", "proficient", "expert"].map(p => `MFA.Attack.Proficiency.${p}`));
  keys.push(...["critical", "critical-if-hit", "miss"].map(o => `MFA.Attack.Outcome.${o}`));
  keys.push(...["CriticalSuccess", "Success", "Failure"].map(r => `MFA.Spell.${r}`));
  keys.push(...["book", "intelligence"].map(r => `MFA.Prepare.Cannot.${r}`));
  keys.push(...["owned", "leased"].map(t => `MFA.Possessions.Tenure.${t}`));
  keys.push(...["age", "size", "height", "weight", "eyes", "skin", "hair", "description", "connections", "backstory"]
    .map(k => `MFA.Bio.${k}`));
  keys.push(...SIZES.map(s => `MFA.Size.${s}`));
  keys.push(...[...MONSTER_LINES, ...MONSTER_TEXTS].map(k => `MFA.Monster.${k}`));
  keys.push(...["quarter", "half", "leader"].flatMap(r => [`MFA.Morale.Choice.${r}`, `MFA.Morale.Reason.${r}`]));
  keys.push(...["friendly", "neutral", "hostile"].map(s => `MFA.Morale.Side.${s}`));
  for ( const file of [
    "module/sheets/monster-context.mjs", "module/sheets/monster-sheet.mjs", "module/sheets/combat-tracker.mjs",
    "module/dice/combat.mjs", "module/dice/monsters.mjs", "module/documents/combat.mjs",
    "mfa.mjs", "module/sheets/core-context.mjs", "module/sheets/character-sheet.mjs", "module/dice/checks.mjs",
    "module/dice/good-rest-prompt.mjs", "module/dice/attacks.mjs", "module/apps/attack-config.mjs",
    "module/apps/attack-config-context.mjs", "module/dice/spells.mjs", "module/sheets/spells-context.mjs",
    "module/sheets/item-context.mjs", "module/documents/actor.mjs", "module/apps/spell-preparation.mjs",
    "module/apps/spell-preparation-context.mjs", "module/documents/inventory.mjs", "module/sheets/possessions-context.mjs",
    "module/sheets/bio-context.mjs", "module/sheets/item-sheet.mjs"
  ] ) {
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    keys.push(...[...source.matchAll(/"(MFA\.[\w.]+)"/g)].map(m => m[1]));
  }
  // Tab label prefixes ("MFA.Tab") are completed by Foundry with each tab's id; tested above.
  const prefixes = new Set(Object.values(CharacterSheet.TABS).map(t => t.labelPrefix));
  assert.deepEqual(keys.filter(k => !prefixes.has(k) && (typeof translate(k) !== "string")), []);
});
