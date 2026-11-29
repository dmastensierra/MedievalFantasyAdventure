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
    foundry.applications = {
      api: {HandlebarsApplicationMixin: Base => class extends Base {}, ApplicationV2: class {}, DialogV2: class {}},
      sheets: {ActorSheetV2, ItemSheetV2: class {}}
    };
    const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));
    const translate = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
    const format = (key, data) => translate(key).replace(/\{(\w+)\}/g, (_, name) => data[name]);
    globalThis.game = {i18n: {localize: translate, format}};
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

  /** The buttons that roll a check: what each rolls, and the text it shows. */
  function rollButtons(html) {
    return [...html.matchAll(/<button([^>]*data-action="roll"[^>]*)>(.*?)<\/button>/g)].map(([, attributes, content]) => ({
      ...Object.fromEntries([...attributes.matchAll(/data-(check|ability|skill)="([^"]*)"/g)].map(m => [m[1], m[2]])),
      disabled: / disabled\b/.test(attributes),
      text: content.replace(/<[^>]*>/g, "").trim()
    }));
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

    test("attributes: scores to edit, modifiers that roll ability checks", () => {
      for ( const fragment of ['name="system.abilities.dex.value" value="18"', 'name="system.abilities.str.value" value="9"'] ) {
        assert.ok(html.includes(fragment), `missing: ${fragment}`);
      }
      const shown = rollButtons(html).filter(b => b.check === "ability").map(b => `${b.ability} ${b.text}`);
      assert.deepEqual(shown, ["str 0", "dex +3", "con 0", "int +2", "wis 0", "cha +2"]);
    });

    test("saving throws: proficiency boxes, totals that roll saves", () => {
      assert.ok(html.includes('name="system.abilities.dex.saveProficient" checked'));
      assert.ok(html.includes('name="system.abilities.cha.saveProficient" aria-label'), "Charisma is not ticked");
      const shown = rollButtons(html).filter(b => b.check === "save").map(b => `${b.ability} ${b.text}`);
      assert.deepEqual(shown, ["str 0", "dex 6", "con 0", "int 5", "wis 0", "cha 2"]);
    });

    test("skills", () => {
      // Each filled row as "<Class/Expert boxes ticked> <skill>: <attribute> <total>, ..."
      const rows = [...html.matchAll(/<li class="mfa-skill">(.*?)<\/li>/g)].map(([, row]) => {
        const skill = row.match(/<option value="[^"]*" selected>([^<]*)<\/option>/)?.[1];
        const ticked = (/classSkill" checked/.test(row) ? "C" : "") + (/expertise" checked/.test(row) ? "E" : "");
        const cells = [...row.matchAll(/<span class="mfa-skill-ability">([^<]*)<\/span><(?:button|output) [^>]*>([^<]*)<\/(?:button|output)>/g)]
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

    test("initiative rolls, and death saves wait for 0 hit points", () => {
      const buttons = rollButtons(html);
      assert.deepEqual(buttons.filter(b => b.check === "initiative").map(b => b.text), ["3"]);
      assert.deepEqual(buttons.filter(b => b.check === "death").map(b => b.disabled), [true], "28 hit points: no death saves");
    });

    expect("combat",
      "<output class=\"mfa-box mfa-speed-value\">30'</output>",
      "<output class=\"mfa-box mfa-speed-value\">120'</output>",
      'name="system.ac.value" value="13"',
      'name="system.hp.max" value="33"',
      'name="system.hp.value" value="28"');

    expect("coins",
      'name="system.coins.cp" value="26"',
      'name="system.coins.sp" value="371"',
      'name="system.coins.gp" value="296"');

    test("attack lines: name to roll, bonus, damage and type, and a setup button", () => {
      assert.deepEqual(attackLines(html), [
        "dougalRapier0001: Rapier +6 1d8+3 piercing [setup]",
        "dougalShortbow03: Shortbow +6 1d6+3 piercing [setup]"
      ]);
    });
  });

  /** Each attack line as "<id>: <name> <bonus> <damage> [setup]". */
  function attackLines(html) {
    return [...html.matchAll(/<li class="mfa-attack" data-attack-id="([^"]+)">(.*?)<\/li>/g)].map(([, id, line]) => {
      const name = line.match(/data-action="rollAttack"[^>]*>([^<]*)<\/button>/)?.[1];
      const bonus = line.match(/<span class="mfa-attack-bonus">([^<]*)<\/span>/)?.[1];
      const damage = line.match(/<span class="mfa-attack-damage[^"]*"[^>]*>([^<]*)<\/span>/)?.[1];
      return `${id}: ${name} ${bonus} ${damage}${line.includes('data-action="editAttack"') ? " [setup]" : ""}`;
    });
  }

  test("attack lines show the weapon's own numbers, whatever global modifiers are active", async () => {
    const system = structuredClone(dougal.system);
    system.modifiers = [
      {active: true, target: "attack", value: "+1d4", name: "Bless", type: ""},
      {active: true, target: "damage", value: "+3d6", name: "Sneak attack", type: ""}
    ];
    system.attacks[0].damage2 = {enabled: true, formula: "2d6", ability: "", bonus: 0, type: "fire"};
    assert.deepEqual(attackLines(await renderTab("core", system)), [
      "dougalRapier0001: Rapier +6 1d8+3 piercing, 2d6 fire [setup]",
      "dougalShortbow03: Shortbow +6 1d6+3 piercing [setup]"
    ]);
  });

  test("armor class: the shield shows the total with AC modifiers, the base is edited below it", async () => {
    const modifiers = [{active: true, target: "ac", value: "+1", name: "Ring of protection", type: ""}];
    const html = await renderTab("core", {...structuredClone(dougal.system), modifiers});
    assert.ok(html.includes('<output class="mfa-ac-value">14</output>'));
    assert.ok(html.includes('name="system.ac.value" value="13"'));
  });

  test("an active modifier that cannot be read is marked", async () => {
    const modifiers = [{active: true, target: "attack", value: "lots", name: "", type: ""}];
    const html = await renderTab("core", {...structuredClone(dougal.system), modifiers});
    assert.ok(html.includes('<li class="mfa-modifier mfa-invalid">'));
  });

  describe("the attack setup window", () => {
    let prepareAttackConfigContext;
    let updatedAttacks;
    let source;
    before(async () => {
      ({prepareAttackConfigContext} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/apps/attack-config-context.mjs")).href));
      ({updatedAttacks} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/apps/attack-config.mjs")).href));
      source = await readFile(path.join(SYSTEM_DIR, "templates/apps/attack-config.hbs"), "utf8");
    });

    /** Render the window for one of a character's attacks. */
    function renderConfig(system, attackId) {
      const context = prepareAttackConfigContext({system: characterData(system)}, attackId, globalThis.CONFIG.MFA, globalThis.game.i18n);
      return Handlebars.compile(source, {strict: true})(context).replace(/\s+/g, " ");
    }

    test("renders for each of Black Dougal's attacks, with what it adds up to", () => {
      for ( const {id} of dougal.system.attacks ) assert.doesNotThrow(() => renderConfig(dougal.system, id), id);
      const flameTongue = structuredClone(dougal.system);
      flameTongue.attacks[0].damage2 = {enabled: true, formula: "2d6", ability: "", bonus: 0, type: "fire"};
      const html = renderConfig(flameTongue, "dougalRapier0001");
      assert.ok(html.includes('name="name" value="Rapier"'));
      assert.ok(html.includes('<option value="dex" selected>Dexterity</option>'));
      assert.ok(html.includes('name="damage2.formula" value="2d6"'));
      assert.ok(html.includes("Attack bonus +6, critical on 20"));
      assert.ok(html.includes("1d8+3 piercing") && html.includes("2d6 fire"));
      assert.ok(!html.includes("Rolled with global modifiers"), "none are active");
    });

    test("says which global modifiers will be added when the attack is rolled", () => {
      const sneaking = structuredClone(dougal.system);
      sneaking.modifiers[0].active = true;
      const html = renderConfig(sneaking, "dougalRapier0001");
      assert.ok(html.includes("Rolled with global modifiers: Sneak attack +3d6"));
      assert.ok(html.includes("Attack bonus +6"), "the attack's own numbers are unchanged");
    });

    test("every field saves to a real place in the attack", () => {
      const html = renderConfig(dougal.system, "dougalRapier0001");
      const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
      const stored = characterData(dougal.system).toObject().attacks[0];
      assert.deepEqual(names.filter(n => foundry.utils.getProperty(stored, n) === undefined), []);
      assert.ok(names.length >= 20, "all of requirement 6's fields are there");
    });

    test("a wizard can take the save DC from their spells", () => {
      const wizard = {...structuredClone(dougal.system), classes: [{key: "wizard", level: 5}]};
      const html = renderConfig(wizard, "dougalRapier0001");
      assert.ok(html.includes('<option value="spell:wizard:Arcane">Wizard spells (DC 13)</option>'));
      assert.ok(html.includes('<option value="ability:dex">Dexterity (DC 14)</option>'));
    });

    test("weapons are offered by category, to fill the attack in", () => {
      const html = renderConfig(dougal.system, "dougalRapier0001");
      assert.ok(html.includes('<optgroup label="Martial Melee Weapons">'));
      assert.ok(html.includes('<option value="rapier">Rapier</option>'));
    });

    test("saving changes one attack and leaves the others alone", () => {
      const attacks = structuredClone(dougal.system.attacks);
      const changed = updatedAttacks(attacks, "dougalShortbow03", {name: "Longbow", damage: {formula: "1d8"}});
      assert.equal(changed[1].name, "Longbow");
      assert.equal(changed[1].damage.formula, "1d8");
      assert.equal(changed[1].damage.type, "piercing", "fields not changed are kept");
      assert.deepEqual(changed[0], attacks[0]);
      assert.equal(attacks[1].name, "Shortbow", "the original list is not changed");
    });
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

  test("every roll button names a check this character can make", async () => {
    const {MFA} = globalThis.CONFIG;
    const html = await renderTab("core", dougal.system);
    const buttons = rollButtons(html);
    const rows = [...dougal.system.skills.core, ...dougal.system.skills.ancillary].map(r => r.key);
    const problems = buttons.flatMap(b => {
      if ( !["ability", "save", "skill", "initiative", "death"].includes(b.check) ) return [`unknown check "${b.check}"`];
      if ( ["ability", "save"].includes(b.check) && !(b.ability in MFA.abilities) ) return [`${b.check}: no ability "${b.ability}"`];
      if ( b.check !== "skill" ) return [];
      const skill = MFA.skills[b.skill];
      if ( !skill ) return [`no skill "${b.skill}"`];
      if ( !skill.abilities.includes(b.ability) ) return [`${skill.name} does not use ${b.ability}`];
      return rows.includes(b.skill) ? [] : [`${skill.name} is not on the sheet`];
    });
    assert.deepEqual(problems, []);
    assert.equal(buttons.filter(b => b.check === "skill").length, 11, "one per filled skill box");
  });

  test("the death save button is enabled at 0 hit points or fewer", async () => {
    const html = await renderTab("core", {...structuredClone(dougal.system), hp: {value: 0, max: 33}});
    assert.deepEqual(rollButtons(html).filter(b => b.check === "death").map(b => b.disabled), [false]);
  });

  test("the good rest dialog offers every sleeping arrangement and circumstance", async () => {
    const {MFA} = globalThis.CONFIG;
    const {goodRestContext, goodRestChoice, GOOD_REST_TEMPLATE} = await import(
      pathToFileURL(path.join(SYSTEM_DIR, "module/dice/good-rest-prompt.mjs")).href);
    const source = await readFile(path.join(SYSTEM_DIR, GOOD_REST_TEMPLATE.slice("systems/mfa/".length)), "utf8");
    const html = Handlebars.compile(source, {strict: true})(goodRestContext(MFA.rest));
    assert.equal([...html.matchAll(/<option /g)].length, Object.keys(MFA.rest.arrangements).length);
    assert.ok(html.includes("Wilderness with inadequate or a wet bedroll (DC 21, exposure 15)"));
    assert.equal([...html.matchAll(/type="checkbox" name="condition\d"/g)].length, MFA.rest.disadvantage.length);
    assert.deepEqual(goodRestChoice({arrangement: "own-bed", condition0: false, condition1: true}, MFA.rest),
      {arrangement: "own-bed", disadvantage: ["Combat occurs during rest period"]});
  });

  describe("the item sheet", () => {
    let ItemSheet;
    let ITEM_MODELS;
    let prepareItemContext;
    let packItems;
    before(async () => {
      ({ItemSheet} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/_module.mjs")).href));
      ({ITEM_MODELS} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
      ({prepareItemContext} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/item-context.mjs")).href));
      const {buildPackDocuments, loadGearDescriptions} = await import("../tools/lib/packs.mjs");
      const {loadRulesData} = await import("../tools/lib/rules-data.mjs");
      const {loadSpells} = await import("../tools/lib/spells.mjs");
      const documents = buildPackDocuments({
        data: await loadRulesData(), spells: await loadSpells(), gearDescriptions: await loadGearDescriptions(),
        versions: {coreVersion: "14", systemVersion: "0"}
      });
      packItems = Object.values(documents).flat().filter(d => d._key.startsWith("!items!"));
    });

    /** Render every part of the sheet for one compendium item. */
    async function renderItem(name, {editable}) {
      const doc = packItems.find(d => d.name === name);
      const item = {...doc, uuid: `Compendium.mfa.test.Item.${doc._id}`, system: new ITEM_MODELS[doc.type](structuredClone(doc.system))};
      const context = {
        ...prepareItemContext(item, globalThis.CONFIG.MFA, globalThis.game.i18n),
        editable,
        descriptionHTML: doc.system.description,
        higherTiersHTML: doc.system.higherTiers ?? ""
      };
      const templates = [ItemSheet.PARTS.header.template, ItemSheet.DETAILS[doc.type], ItemSheet.PARTS.description.template];
      let html = "";
      for ( const template of templates ) {
        const source = await readFile(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length)), "utf8");
        html += Handlebars.compile(source, {strict: true})(context);
      }
      return {html: html.replace(/\s+/g, " "), stored: {name: doc.name, img: doc.img, system: item.system.toObject()}};
    }

    for ( const name of ["Rapier", "Leather", "Lantern, hooded", "Arrows", "Command"] ) {
      test(`${name}: renders, editable and read-only, and every field saves to a real place`, async () => {
        await assert.doesNotReject(renderItem(name, {editable: false}));
        const {html, stored} = await renderItem(name, {editable: true});
        const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
        // The spell list checkboxes are turned into a list when the form is saved (itemFormChanges).
        const unknown = names.filter(n => !n.startsWith("system.lists.") && (foundry.utils.getProperty(stored, n) === undefined));
        assert.deepEqual(unknown, []);
        assert.ok(html.includes("<prose-mirror"), "the description can be edited");
      });
    }

    test("a compendium item shows its description, and spells their higher tiers", async () => {
      const {html} = await renderItem("Command", {editable: false});
      assert.ok(html.includes("<strong>Approach.</strong>"));
      assert.ok(!html.includes("<prose-mirror"));
      const fireball = await renderItem("Fireball", {editable: false});
      assert.match(fireball.html, /At higher tiers.*1d6 for each tier/);
    });

    test("weapon properties and costs read naturally", async () => {
      const {html} = await renderItem("Dagger", {editable: true});
      assert.ok(html.includes('name="system.properties" value="Finesse, light, thrown (range 20/60)"'));
      assert.ok(html.includes("2 gp, 1 lb."));
      const arrows = await renderItem("Arrows", {editable: true});
      assert.ok(arrows.html.includes("5 cp, 0.05 lb."));
    });

    test("spell tiers and lists", async () => {
      const {html} = await renderItem("Command", {editable: true});
      assert.ok(html.includes('<option value="1" selected>Tier 1</option>'));
      assert.ok(html.includes('name="system.lists.Divine" checked'));
      assert.ok(html.includes('name="system.lists.Arcane">'));
    });
  });
});
