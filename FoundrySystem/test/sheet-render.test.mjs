/**
 * Render the character sheet's templates with the context the sheet really
 * prepares, using Foundry's own data model and its copy of Handlebars.
 *
 * Templates compile in strict mode, so a misspelled property path fails here
 * instead of rendering as a silent blank in Foundry. Every form field the
 * Core tab renders is checked against the character's stored data, so a
 * misspelled field name fails here instead of silently not saving. The
 * sheet's Foundry base class is replaced with a minimal stand-in, since
 * sheets need a browser.
 *
 * Skipped when Foundry is not installed; see foundry.test.mjs for FOUNDRY_APP.
 */
import {before, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile, readdir} from "node:fs/promises";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

const TAB_IDS = ["core", "spells", "possessions", "bio"];

describe("character sheet templates", {skip}, () => {
  let Handlebars;
  let CharacterSheet;
  let CharacterData;
  let dougal;

  before(async () => {
    await import(pathToFileURL(COMMON).href);
    Handlebars = createRequire(path.join(FOUNDRY_APP, "package.json"))("handlebars");

    // Stand-ins for the browser-only base classes and globals the sheet uses.
    class ActorSheetV2 {
      constructor(actor) { this.document = actor; }
      get actor() { return this.document; }
      async _prepareContext() {
        const tabs = Object.fromEntries(TAB_IDS.map(id => [id, {
          id, group: "primary", active: id === "core", cssClass: id === "core" ? "active" : ""
        }]));
        return {tabs};
      }
      async _preparePartContext(partId, context) { return context; }
    }
    foundry.applications = {api: {HandlebarsApplicationMixin: Base => class extends Base {}}, sheets: {ActorSheetV2}};
    const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));
    const translate = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
    globalThis.game = {i18n: {localize: translate}};
    const {MFA} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/config.mjs")).href);
    globalThis.CONFIG = {MFA};

    // What Foundry does for the sheet: its localize helper, and every template loaded as a partial by path.
    Handlebars.registerHelper("localize", key => translate(key));
    const files = await readdir(path.join(SYSTEM_DIR, "templates"), {recursive: true, withFileTypes: true});
    for ( const file of files.filter(f => f.isFile()) ) {
      const full = path.join(file.parentPath, file.name);
      const id = `systems/mfa/${path.relative(SYSTEM_DIR, full).replaceAll("\\", "/")}`;
      Handlebars.registerPartial(id, Handlebars.compile(await readFile(full, "utf8"), {strict: true}));
    }

    ({CharacterSheet} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/_module.mjs")).href));
    ({CharacterData} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
    dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8"));
  });

  /** Build a character's data model with its derived values. */
  function characterData(system) {
    const model = new CharacterData(structuredClone(system));
    model.prepareDerivedData();
    return model;
  }

  /** Render one tab for a character, the way the sheet would. */
  async function renderTab(tabId, system) {
    const actor = {name: "Black Dougal", img: "icons/svg/mystery-man.svg", system: characterData(system)};
    const sheet = new CharacterSheet(actor);
    const context = await sheet._preparePartContext(tabId, await sheet._prepareContext({}), {});
    const file = CharacterSheet.PARTS[tabId].template.slice("systems/mfa/".length);
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    return Handlebars.compile(source, {strict: true})(context).replace(/\s+/g, " ");
  }

  test("every tab renders for Black Dougal", async () => {
    for ( const id of TAB_IDS ) await assert.doesNotReject(renderTab(id, dougal.system), id);
  });

  test("every tab renders for a brand new character", async () => {
    for ( const id of TAB_IDS ) await assert.doesNotReject(renderTab(id, {}), id);
  });

  test("every Core tab field saves to a real place in the character's data", async () => {
    const html = await renderTab("core", dougal.system);
    const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
    const stored = {name: "Black Dougal", system: characterData(dougal.system).toObject()};
    const unknown = names.filter(name => foundry.utils.getProperty(stored, name) === undefined);
    assert.deepEqual(unknown, []);
    assert.ok(names.includes("system.skills.core.11.key"), "all 12 core skill rows are in the form");
    assert.ok(names.includes("system.skills.ancillary.3.key"), "all 4 ancillary skill rows are in the form");
  });

  describe("the Core tab shows Black Dougal as the mockup does", () => {
    let html;
    before(async () => { html = await renderTab("core", dougal.system); });

    /** Each fragment must appear; on failure, show what was rendered where it should start. */
    const expect = (label, ...fragments) => test(label, () => {
      for ( const fragment of fragments ) {
        if ( html.includes(fragment) ) continue;
        const start = html.indexOf(fragment.slice(0, 30));
        const nearby = start >= 0 ? html.slice(start, start + fragment.length + 40) : "(its start is not in the page either)";
        assert.fail(`missing:  ${fragment}\nrendered: ${nearby}`);
      }
    });

    expect("identity",
      'name="name" value="Black Dougal"',
      '<option value="human" selected>Human</option>',
      '<option value="thief" selected>Thief</option>',
      'name="system.classes.0.level" value="5"',
      'name="system.classes.1.level" value=""',
      'name="system.xp" value="8645"',
      '<option value="chaotic-neutral" selected>Chaotic Neutral</option>');

    expect("selection toggles",
      'value="public" checked><span>Public</span>',
      'value="normal" checked><span>Normal</span>');

    expect("attributes",
      '<output class="mfa-attribute-mod">+3</output> <input class="mfa-attribute-score" type="number" name="system.abilities.dex.value" value="18"',
      '<output class="mfa-attribute-mod">0</output> <input class="mfa-attribute-score" type="number" name="system.abilities.str.value" value="9"');

    expect("saving throws",
      'name="system.abilities.dex.saveProficient" checked> <output class="mfa-save-total">6</output> <span>Dexterity</span>',
      'name="system.abilities.cha.saveProficient"> <output class="mfa-save-total">2</output> <span>Charisma</span>');

    test("skills", () => {
      // Each filled row as "<Class/Expert boxes ticked> <skill>: <attribute> <total>, ..."
      const rows = [...html.matchAll(/<li class="mfa-skill">(.*?)<\/li>/g)].map(([, row]) => {
        const skill = row.match(/<option value="[^"]*" selected>([^<]*)<\/option>/)?.[1];
        const ticked = (/classSkill" checked/.test(row) ? "C" : "") + (/expertise" checked/.test(row) ? "E" : "");
        const cells = [...row.matchAll(/<span class="mfa-skill-ability">([^<]*)<\/span><output class="mfa-box">([^<]*)<\/output>/g)]
          .map(([, label, total]) => `${label} ${total}`.trim());
        return skill ? `${ticked} ${skill}: ${cells.join(", ")}`.trim() : null;
      }).filter(Boolean);
      assert.deepEqual(rows, [
        "CE Acrobatics: Dex 8, -",
        "C Appraisal: Int 5, Chr 5",
        "CE Stealth: Dex 8, -",
        "C Climbing: Str 3, -",
        "C Traps: Dex 6, Int 5",
        "C Lock Picking: Dex 6, Int 5",
        "Cobbler: Dex 6, Int 5"
      ]);
    });

    expect("combat",
      '<output class="mfa-initiative-value">3</output>',
      "<output class=\"mfa-box mfa-speed-value\">30'</output>",
      "<output class=\"mfa-box mfa-speed-value\">120'</output>",
      'name="system.ac.value" value="13"',
      'name="system.hp.max" value="33"',
      'name="system.hp.value" value="28"');

    expect("coins",
      'name="system.coins.cp" value="26"',
      'name="system.coins.sp" value="371"',
      'name="system.coins.gp" value="296"');
  });

  test("a stored value the dropdown's list lacks is kept, not cleared", async () => {
    const html = await renderTab("core", {...structuredClone(dougal.system), race: "half-orc"});
    assert.ok(html.includes('<option value="half-orc" selected>half-orc</option>'));
  });

  test("classes the rules mark not implemented are not offered", async () => {
    const html = await renderTab("core", dougal.system);
    assert.ok(!html.includes('value="sorcerer"'));
    assert.ok(html.includes('value="knight"'), "draft classes are offered");
  });
});
