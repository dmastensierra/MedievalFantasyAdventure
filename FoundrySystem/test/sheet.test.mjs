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
const {CharacterSheet, ItemSheet} = await import("../system/module/sheets/_module.mjs");
const {default: AttackConfig} = await import("../system/module/apps/attack-config.mjs");
const {COIN_KEYS} = await import("../system/module/sheets/core-context.mjs");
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
const WINDOWS = {CharacterSheet, ItemSheet, AttackConfig};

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

test("clicking an attack rolls it; its gear opens its setup window", async () => {
  const calls = [];
  const actor = {id: "actor1", rollAttack: id => calls.push(`roll ${id}`)};
  const line = {closest: () => ({dataset: {attackId: "dougalRapier0001"}}), dataset: {}};
  // An open setup window for that attack is brought forward rather than opened twice.
  foundry.applications.instances = new Map([
    ["mfa-attack-actor1-dougalRapier0001", {render: options => calls.push(`open ${JSON.stringify(options)}`)}]
  ]);
  const {rollAttack, editAttack} = CharacterSheet.DEFAULT_OPTIONS.actions;
  await rollAttack.call({actor}, new Event("click"), line);
  await editAttack.call({actor}, new Event("click"), line);
  assert.deepEqual(calls, ["roll dougalRapier0001", 'open {"force":true}']);
});

test("every label in the code is translated", async () => {
  const keys = Object.values(MFA.abilities).flatMap(a => [a.label, a.abbreviation]);
  keys.push(...COIN_KEYS.map(k => `MFA.Coin.${k}`));
  keys.push(...["attack", "damage", "ac"].map(t => `MFA.Modifier.${t}`));
  keys.push(...["none", "proficient", "expert"].map(p => `MFA.Attack.Proficiency.${p}`));
  keys.push(...["critical", "critical-if-hit", "miss"].map(o => `MFA.Attack.Outcome.${o}`));
  for ( const file of [
    "mfa.mjs", "module/sheets/core-context.mjs", "module/sheets/character-sheet.mjs", "module/dice/checks.mjs",
    "module/dice/good-rest-prompt.mjs", "module/dice/attacks.mjs", "module/apps/attack-config.mjs",
    "module/apps/attack-config-context.mjs"
  ] ) {
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    keys.push(...[...source.matchAll(/"(MFA\.[\w.]+)"/g)].map(m => m[1]));
  }
  // Tab label prefixes ("MFA.Tab") are completed by Foundry with each tab's id; tested above.
  const prefixes = new Set(Object.values(CharacterSheet.TABS).map(t => t.labelPrefix));
  assert.deepEqual(keys.filter(k => !prefixes.has(k) && (typeof translate(k) !== "string")), []);
});
