/**
 * Render the character sheet's templates with the context the sheet really
 * prepares, using Foundry's own data model and its copy of Handlebars.
 *
 * Templates compile in strict mode, so a misspelled property path fails here
 * instead of rendering as a silent blank in Foundry. The sheet's Foundry base
 * class is replaced with a minimal stand-in, since sheets need a browser.
 * Skipped when Foundry is not installed; see foundry.test.mjs for FOUNDRY_APP.
 */
import {before, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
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
    globalThis.game = {i18n: {localize: key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key}};
    const {MFA} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/config.mjs")).href);
    globalThis.CONFIG = {MFA};

    ({CharacterSheet} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/_module.mjs")).href));
    ({CharacterData} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
    dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8"));
  });

  /** Render one tab for an actor, the way the sheet would. */
  async function renderTab(tabId, system) {
    const model = new CharacterData(structuredClone(system));
    model.prepareDerivedData();
    const sheet = new CharacterSheet({name: "Black Dougal", system: model});
    const context = await sheet._preparePartContext(tabId, await sheet._prepareContext({}), {});
    const file = CharacterSheet.PARTS[tabId].template.slice("systems/mfa/".length);
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    return Handlebars.compile(source, {strict: true})(context);
  }

  test("every tab renders for Black Dougal", async () => {
    for ( const id of TAB_IDS ) await assert.doesNotReject(renderTab(id, dougal.system), id);
  });

  test("every tab renders for a brand new character", async () => {
    for ( const id of TAB_IDS ) await assert.doesNotReject(renderTab(id, {}), id);
  });

  test("the Core tab shows Black Dougal's calculated values", async () => {
    const html = (await renderTab("core", dougal.system)).replace(/\s+/g, " ");
    for ( const expected of [
      'value="Black Dougal"',
      "Level 5, proficiency +3",
      "Initiative 3, combat speed 30', movement speed 120'",
      "<td>Dexterity</td><td>18</td><td>+3</td> <td>6 (proficient)</td>",
      "<td>Appraisal</td><td>Int 5, Chr 5</td>",
      "<td>Cobbler</td><td>Dex 6, Int 5</td>"
    ] ) {
      assert.ok(html.includes(expected), `missing: ${expected}`);
    }
  });

  test("a caster's spellcasting line", async () => {
    const wizard = {...structuredClone(dougal.system), classes: [{key: "wizard", level: 5}]};
    const html = await renderTab("core", wizard);
    assert.match(html, /Wizard 5: highest tier 3; prepares 6 spells and 4 cantrips; casting Arcane \(Int\) \+5/);
  });
});
