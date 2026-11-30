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
import {makeCharacter} from "./helpers/actors.mjs";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

const TAB_IDS = ["core", "spells", "possessions", "bio"];

describe("character sheet templates", {skip}, () => {
  let Handlebars;
  let CharacterSheet;
  let CharacterData;
  let models;
  let dougal;
  let izin;

  before(async () => {
    await import(pathToFileURL(COMMON).href);
    Handlebars = createRequire(path.join(FOUNDRY_APP, "package.json"))("handlebars");

    // Stand-ins for the browser-only base classes and globals the sheet uses.
    class ActorSheetV2 {
      constructor(actor) { this.document = actor; }
      get actor() { return this.document; }
      get isEditable() { return true; }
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
      sheets: {ActorSheetV2, ItemSheetV2: class {}},
      // The Bio tab enriches its writing; here it is shown as stored.
      ux: {TextEditor: {implementation: {enrichHTML: async html => html}}}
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
    models = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href);
    ({CharacterData} = models);
    dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8"));
    izin = JSON.parse(await readFile(new URL("./fixtures/izin.json", import.meta.url), "utf8"));
  });

  /** Build a character's data model with its derived values. */
  function characterData(system) {
    const model = new CharacterData(structuredClone(system));
    model.prepareDerivedData();
    return model;
  }

  /** Elements that have no closing tag. */
  const VOID_ELEMENTS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

  /**
   * Foundry refuses to render a window part whose template is not exactly one
   * element ("Template part ... must render a single HTML element"), and the
   * window then never opens. Check a rendered part the same way.
   */
  function assertOneElement(html, part) {
    let depth = 0;
    let elements = 0;
    for ( const [, closing, name, selfClosing] of html.replace(/<!--.*?-->/gs, "").matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g) ) {
      if ( closing ) {
        depth--;
        continue;
      }
      if ( depth === 0 ) elements++;
      if ( !VOID_ELEMENTS.has(name.toLowerCase()) && !selfClosing ) depth++;
    }
    assert.equal(elements, 1, `${part} must render a single HTML element, as Foundry requires of a window part`);
    return html;
  }

  /** Render one tab for a character, the way the sheet would: Black Dougal's name, unless the items are someone else's. */
  async function renderTab(tabId, system, {name="Black Dougal", items=[]}={}) {
    const actor = makeCharacter(models, {name, system, items});
    const sheet = new CharacterSheet(actor);
    const context = await sheet._preparePartContext(tabId, await sheet._prepareContext({}), {});
    const file = CharacterSheet.PARTS[tabId].template.slice("systems/mfa/".length);
    const source = await readFile(path.join(SYSTEM_DIR, file), "utf8");
    return assertOneElement(Handlebars.compile(source, {strict: true})(context), file).replace(/\s+/g, " ");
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

  test("every tab renders for Izin, a wizard with a spellbook", async () => {
    for ( const id of TAB_IDS ) await assert.doesNotReject(renderTab(id, izin.system, izin), id);
  });

  describe("the Spells tab", () => {
    let html;
    before(async () => { html = await renderTab("spells", izin.system, izin); });

    /** Each spell line: its item, name, whether it can be cast, and its tags. */
    const spellLines = page => [...page.matchAll(/<li class="mfa-spell([^"]*)" data-item-id="([^"]+)">(.*?)<\/li>/g)]
      .map(([, classes, id, row]) => ({
        id,
        name: row.match(/data-action="castSpell"[^>]*>([^<]*)</)[1],
        castable: !classes.includes("mfa-unprepared"),
        prepared: Number(row.match(/class="mfa-spell-prepared"[^>]*value="(\d+)"/)[1]),
        tags: [...row.matchAll(/<span class="mfa-tag( mfa-tag-on)?"[^>]*>(\w)<\/span>/g)].map(m => m[2] + (m[1] ? "*" : ""))
      }));

    test("Izin's casting: Intelligence, DC 13, +5, and his limits", () => {
      assert.ok(html.includes('<h3 class="mfa-casting-class">Wizard 5</h3>'));
      for ( const value of ["Int", "13", "+5", "3", "6 / 6", "4 / 4"] ) {
        assert.ok(html.includes(`<output class="mfa-box">${value}</output>`), value);
      }
      assert.ok(html.includes('data-action="prepareSpells"'), "a button to prepare spells");
      assert.ok(!html.includes("mfa-over"), "nothing over its limit");
      assert.ok(!html.includes('data-action="openSpellList"'), "wizards prepare from their book, not the list");
    });

    test("one line per spell, for its own item, with what it needs to be cast", () => {
      const lines = spellLines(html);
      const spellIds = izin.items.filter(i => i.type === "spell").map(i => i._id);
      assert.deepEqual(lines.map(l => l.id).sort(), [...spellIds].sort());
      const line = name => lines.find(l => l.name === name);
      assert.deepEqual(line("Magic Missile"), {id: "izinMagicMissile", name: "Magic Missile", castable: true, prepared: 2, tags: []});
      assert.deepEqual(line("Detect Magic").tags, ["R*", "C"], "a ritual in his book, cast with concentration");
      assert.equal(line("Detect Magic").castable, true);
      assert.deepEqual(line("Alarm").tags, ["R"], "a ritual, but not written in his book");
      assert.deepEqual(lines.filter(l => !l.castable).map(l => l.name).sort(), ["Alarm", "Scorching Ray", "Sleep"]);
    });

    test("preparing a spell changes the spell, not the character: no field here is the character's", () => {
      assert.deepEqual([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]), []);
      assert.equal([...html.matchAll(/class="mfa-spell-prepared"[^>]*data-item-id="izin\w+"/g)].length, 14);
    });

    test("over the limit is flagged", async () => {
      const items = structuredClone(izin.items);
      items.find(i => i.name === "Sleep").system.prepared = 1;
      const over = await renderTab("spells", izin.system, {name: izin.name, items});
      assert.ok(over.includes('<div class="mfa-field mfa-over"><output class="mfa-box">7 / 6</output>'));
    });

    test("a cleric gets a button to the spell list; a thief is told he casts nothing", async () => {
      const cleric = await renderTab("spells", {...structuredClone(izin.system), classes: [{key: "cleric", level: 3}]});
      assert.ok(cleric.includes('data-action="openSpellList"'));
      const thief = await renderTab("spells", dougal.system);
      assert.ok(thief.includes("This character has no spellcasting class."));
      assert.ok(!thief.includes("mfa-spell-columns"));
      assert.ok(!thief.includes('data-action="prepareSpells"'));
    });
  });

  describe("the spell preparation window", () => {
    /** The window for Izin, with some spells' counts planned: {name: count}. */
    async function renderPreparation(counts={}) {
      const {preparePreparationContext} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/apps/spell-preparation-context.mjs")).href);
      const actor = makeCharacter(models, izin);
      const planned = Object.fromEntries(Object.entries(counts).map(([name, count]) => [actor.items.find(i => i.name === name).id, count]));
      const context = preparePreparationContext(actor, planned, CONFIG.MFA, game.i18n);
      const source = await readFile(path.join(SYSTEM_DIR, "templates/apps/spell-preparation.hbs"), "utf8");
      return assertOneElement(Handlebars.compile(source, {strict: true})(context), "spell-preparation.hbs").replace(/\s+/g, " ");
    }

    /** Each row: its spell, count, change, and which of its buttons work. */
    const rows = page => [...page.matchAll(/<li class="mfa-prep-spell([^"]*)" data-spell-id="([^"]+)">(.*?)<\/li>/g)]
      .map(([, classes, id, row]) => ({
        id,
        name: row.match(/<span class="mfa-prep-name">([^<]*)/)[1].trim(),
        count: Number(row.match(/<output class="mfa-prep-count"[^>]*>(\d+)</)[1]),
        change: row.match(/<span class="mfa-prep-change">(.*?)<\/span>/)[1].replace(/<[^>]*>/g, "").trim(),
        add: !/data-action="addPreparation"[^>]*disabled/.test(row),
        remove: !/data-action="removePreparation"[^>]*disabled/.test(row),
        added: classes.includes("mfa-prep-added")
      }));

    test("one row per spell; with every preparation in use, nothing can be added", async () => {
      const html = await renderPreparation();
      const list = rows(html);
      assert.equal(list.length, 14);
      assert.deepEqual(list.filter(r => r.add), []);
      assert.deepEqual(list.find(r => r.name === "Magic Missile"),
        {id: "izinMagicMissile", name: "Magic Missile", count: 2, change: "", add: false, remove: true, added: false});
      assert.equal(list.find(r => r.name === "Alarm").change, "not in a spellbook");
      assert.ok(html.includes("<output>6 / 6</output>"));
      assert.ok(html.includes("<strong>0 min</strong>"));
      assert.ok(!/<button type="submit"[^>]* disabled/.test(html));
      assert.deepEqual([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]), [], "nothing saves until Prepare");
    });

    test("a swap shows what changes and the time; going over a limit stops Prepare", async () => {
      const swap = rows(await renderPreparation({"Burning Hands": 0, "Sleep": 1}));
      assert.deepEqual(swap.find(r => r.name === "Sleep"),
        {id: "izinSleep0000000", name: "Sleep", count: 1, change: "+1 · 30 min", add: false, remove: true, added: true});
      const over = await renderPreparation({"Light": 2});
      assert.ok(over.includes('<span class="mfa-prep-limit mfa-over">'));
      assert.ok(over.includes('<p class="mfa-prep-over">'));
      assert.ok(/<button type="submit"[^>]* disabled/.test(over));
    });
  });

  test("the cast dialog asks about melee only for a ritual", async () => {
    const spells = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/spells.mjs")).href);
    const source = await readFile(path.join(SYSTEM_DIR, "templates/dialogs/cast-spell.hbs"), "utf8");
    const rendered = [];
    foundry.applications.handlebars = {renderTemplate: async (template, context) => {
      rendered.push(Handlebars.compile(source, {strict: true})(context));
      return rendered.at(-1);
    }};
    foundry.applications.api.DialogV2.input = async () => null;
    const actor = makeCharacter(models, izin);
    for ( const name of ["Detect Magic", "Shield"] ) await spells.promptCastSpell(actor, actor.items.find(i => i.name === name));
    const [ritual, plain] = rendered;
    assert.ok(ritual.includes('name="melee"'));
    assert.ok(ritual.includes('name="ritual" checked disabled'), "not prepared: only as a ritual, from the book");
    assert.ok(!plain.includes('name="melee"'));
    assert.ok(plain.includes('name="damaged"'));
  });

  /** Field names a rendered tab has that are not in the character's stored data. */
  function unknownFields(html, system, name="Black Dougal") {
    const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
    const stored = {name, system: characterData(system).toObject()};
    return {names, unknown: names.filter(field => foundry.utils.getProperty(stored, field) === undefined)};
  }

  describe("the Inventory block, the Possessions and Bio tabs, for Black Dougal and his gear", () => {
    let core;
    let possessions;
    let bio;
    before(async () => {
      core = await renderTab("core", dougal.system, dougal);
      possessions = await renderTab("possessions", dougal.system, dougal);
      bio = await renderTab("bio", dougal.system, dougal);
    });

    /** The Inventory block's lines: name, depth, weight, and whether it has a flame. */
    const inventoryLines = html => [...html.matchAll(/<li class="mfa-item-line([^"]*)" data-item-id="([^"]+)">(.*?)<\/li>/g)]
      .map(([, classes, id, row]) => ({
        id,
        name: row.match(/<span class="mfa-line-name[^"]*">(?:<i[^>]*><\/i> )?([^<]*)<\/span>/)[1].trim(),
        depth: Number(classes.match(/mfa-depth-(\d)/)?.[1] ?? 0),
        weight: row.match(/<span class="mfa-item-weight">([^<]*)<\/span>/)[1],
        flame: row.includes('data-action="toggleLight"'),
        equipped: /data-item-field="system.equipped" checked/.test(row)
      }));

    test("the Inventory block: what he carries, contents under their containers", () => {
      const lines = inventoryLines(core);
      assert.deepEqual(lines.map(l => `${"-".repeat(l.depth)}${l.name}`), [
        "Backpack", "-Rations (1 day)", "-Tinderbox", "-Torch", "Leather", "Quiver", "-Arrows", "-Arrows +1",
        "Rapier", "Shortbow", "Thieves&#x27; tools"
      ]);
      const line = name => lines.find(l => l.name === name);
      assert.deepEqual(line("Backpack"), {id: "dougalBackpack00", name: "Backpack", depth: 0, weight: "13", flame: false, equipped: true});
      assert.deepEqual([line("Torch").flame, line("Torch").equipped], [true, false]);
      assert.ok(core.includes("40.05 / 135 lb."));
      assert.ok(core.includes('<span class="mfa-load-status">Unencumbered</span>'));
    });

    test("every field on these tabs saves to a real place: item fields to the item, the rest to him", () => {
      for ( const [tab, html] of Object.entries({core, possessions, bio}) ) {
        assert.deepEqual(unknownFields(html, dougal.system).unknown, [], tab);
      }
      const itemFields = [...possessions.matchAll(/data-item-field="([^"]+)"/g)].map(m => m[1]);
      assert.deepEqual([...new Set(itemFields)].sort(), ["system.location", "system.quantity"]);
      assert.ok(unknownFields(possessions, dougal.system).names.includes("system.locations.0.id"), "a location keeps its id");
    });

    test("the Possessions tab: his room, and everything by where it is", () => {
      assert.ok(possessions.includes('name="system.locations.0.description" value="Rented room over the Gilded Goose"'));
      assert.ok(possessions.includes('<option value="leased" selected>Leased</option>'));
      const places = [...possessions.matchAll(/<h4 class="mfa-possession-place"><span>([^<]*)<\/span>/g)].map(m => m[1]);
      assert.deepEqual(places, ["Carried", "Rented room over the Gilded Goose, Stonebridge"]);
      assert.ok(possessions.includes('<span class="mfa-possession-inside">in Quiver</span>'));
      assert.equal([...possessions.matchAll(/data-item-field="system.location"/g)].length, 6 + 4,
        "a where-dropdown for each item not in a container");
      assert.ok(!possessions.includes("mfa-spellbooks"), "he has no spellbooks");
    });

    test("the Bio tab: looks, a title, and three editors", () => {
      assert.ok(bio.includes('name="system.bio.height" value="5&#x27; 9&quot;"'));
      assert.ok(bio.includes('name="system.bio.titles.0.title" value="Freeman of Stonebridge"'));
      assert.deepEqual([...bio.matchAll(/<prose-mirror name="([^"]+)"/g)].map(m => m[1]),
        ["system.bio.description", "system.bio.connections", "system.bio.backstory"]);
    });

    test("Izin's spellbooks are listed with their spells; a brand new character's tabs render empty", async () => {
      const izinPossessions = await renderTab("possessions", izin.system, izin);
      assert.ok(izinPossessions.includes("mfa-spellbooks"));
      assert.ok(izinPossessions.includes('<span class="mfa-label mfa-left-behind">Tower room at the Collegium, Wyvernmere</span>'));
      const blank = await renderTab("possessions", {});
      assert.ok(blank.includes("No storage locations yet."));
      assert.ok((await renderTab("bio", {})).includes("No titles yet."));
      assert.ok((await renderTab("core", {})).includes("Nothing carried."));
    });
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
    function renderConfig(system, attackId, items=[]) {
      const actor = makeCharacter(models, {system, items});
      const context = prepareAttackConfigContext(actor, attackId, globalThis.CONFIG.MFA, globalThis.game.i18n);
      return assertOneElement(Handlebars.compile(source, {strict: true})(context), "attack-config.hbs").replace(/\s+/g, " ");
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

    test("an attack can cast one of the character's spells", () => {
      const html = renderConfig(izin.system, "izinMissiles0001", izin.items);
      const spellSelect = html.match(/<select name="spellId">(.*?)<\/select>/)[1];
      assert.ok(spellSelect.startsWith('<option value="">None</option>'));
      assert.ok(spellSelect.includes('<option value="izinMagicMissile" selected>Magic Missile</option>'));
      assert.equal([...spellSelect.matchAll(/<option /g)].length, 15, "None and his 14 spells");
      const dagger = renderConfig(izin.system, "izinDaggerAtk001", izin.items);
      assert.ok(dagger.includes('<select name="spellId"><option value="" selected>None</option>'));
      const dougalsRapier = renderConfig(dougal.system, "dougalRapier0001");
      assert.equal(dougalsRapier.match(/<select name="spellId">(.*?)<\/select>/)[1].trim(), '<option value="" selected>None</option>',
        "a character with no spells has only None");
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
    let itemFormChanges;
    let packItems;
    before(async () => {
      ({ItemSheet} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/_module.mjs")).href));
      ({ITEM_MODELS} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
      ({prepareItemContext, itemFormChanges} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/item-context.mjs")).href));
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
        html += assertOneElement(Handlebars.compile(source, {strict: true})(context), template);
      }
      return {html: html.replace(/\s+/g, " "), stored: {name: doc.name, img: doc.img, system: item.system.toObject()}};
    }

    /** Render the details of one of Izin's own spells. */
    /** Render the details of one of Black Dougal's own carried items. */
    async function renderOwnedGear(name) {
      const actor = makeCharacter(models, dougal);
      const item = actor.items.find(i => i.name === name);
      const context = {...prepareItemContext(item, globalThis.CONFIG.MFA, globalThis.game.i18n), editable: true};
      const template = ItemSheet.DETAILS[item.type];
      const source = await readFile(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length)), "utf8");
      const html = assertOneElement(Handlebars.compile(source, {strict: true})(context), template);
      return {html: html.replace(/\s+/g, " "), stored: {system: item.system.toObject()}};
    }

    test("a carried item on a character: equipped, its container, where it is kept, the attack that uses it up", async () => {
      const {html, stored} = await renderOwnedGear("Arrows");
      const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
      assert.deepEqual(names.filter(n => foundry.utils.getProperty(stored, n) === undefined), []);
      for ( const name of ["system.equipped", "system.containerId", "system.location", "system.attackId"] ) {
        assert.ok(names.includes(name), name);
      }
      assert.ok(html.includes('<option value="dougalQuiver0000" selected>Quiver</option>'));
      assert.ok(html.includes('<option value="dougalShortbow03" selected>Shortbow</option>'));
      assert.ok(/name="system.location" disabled/.test(html), "it goes wherever its quiver goes");
      assert.ok(/name="system.equipped" disabled/.test(html), "nothing in a container is equipped");
    });

    test("a light source on a character can be lit there, and says how long it has left", async () => {
      const {html} = await renderOwnedGear("Torch");
      assert.ok(html.includes('<input type="checkbox" data-action="toggleLight">'));
      assert.ok(html.includes('name="system.light.remaining" value="0"'));
      const {html: rapier} = await renderOwnedGear("Rapier");
      assert.ok(rapier.includes('name="system.attackId"'), "weapons have the same fields");
    });

    async function renderOwnedSpell(name) {
      const actor = makeCharacter(models, izin);
      const item = actor.items.find(i => i.name === name);
      const context = {...prepareItemContext(item, globalThis.CONFIG.MFA, globalThis.game.i18n), editable: true};
      const source = await readFile(path.join(SYSTEM_DIR, ItemSheet.DETAILS.spell.slice("systems/mfa/".length)), "utf8");
      const html = assertOneElement(Handlebars.compile(source, {strict: true})(context), ItemSheet.DETAILS.spell);
      return {html: html.replace(/\s+/g, " "), stored: {system: item.system.toObject()}};
    }

    for ( const name of ["Rapier", "Leather", "Lantern, hooded", "Arrows", "Spellbook", "Command"] ) {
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

    test("a spellbook says it is one", async () => {
      const {html} = await renderItem("Spellbook", {editable: true});
      assert.ok(html.includes('name="system.spellbook" checked>'));
      const lantern = await renderItem("Lantern, hooded", {editable: true});
      assert.ok(lantern.html.includes('name="system.spellbook">'));
    });

    test("a character's own spell: times prepared, the class that casts it, the books it is written in", async () => {
      const {html, stored} = await renderOwnedSpell("Magic Missile");
      assert.ok(html.includes('name="system.prepared" value="2"'));
      assert.ok(html.includes('<select name="system.castingClass"><option value="" selected>Whichever class can</option>' +
        '<option value="wizard">Wizard</option> </select>'));
      assert.ok(html.includes('name="system.spellbooks.izinSpellbook000" checked> Spellbook</label>'));
      const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
      const unknown = names.filter(n => !/^system\.(lists|spellbooks)\./.test(n) && (foundry.utils.getProperty(stored, n) === undefined));
      assert.deepEqual(unknown, []);
      const alarm = await renderOwnedSpell("Alarm");
      assert.ok(alarm.html.includes('name="system.spellbooks.izinSpellbook000"> Spellbook</label>'), "not written in it");
    });

    test("a compendium spell is on no character, so has none of that", async () => {
      const {html} = await renderItem("Command", {editable: true});
      assert.ok(!html.includes("system.prepared") && !html.includes("system.spellbooks"));
    });

    test("ticked lists and books are saved as lists of the ticked ones", () => {
      const data = itemFormChanges({system: {lists: {Arcane: true, Divine: false}, spellbooks: {book1: false, book2: true}}});
      assert.deepEqual(data.system.lists, ["Arcane"]);
      assert.deepEqual(data.system.spellbooks, ["book2"]);
    });

    test("spell tiers and lists", async () => {
      const {html} = await renderItem("Command", {editable: true});
      assert.ok(html.includes('<option value="1" selected>Tier 1</option>'));
      assert.ok(html.includes('name="system.lists.Divine" checked'));
      assert.ok(html.includes('name="system.lists.Arcane">'));
    });
  });

  describe("the monster sheet, for monsters from the Monsters compendium", () => {
    let MonsterSheet;
    let MonsterData;
    let prepareMonsterContext;
    let monsterDocs;
    before(async () => {
      ({MonsterSheet} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/_module.mjs")).href));
      ({MonsterData} = models);
      ({prepareMonsterContext} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/monster-context.mjs")).href));
      const {buildPackDocuments} = await import("../tools/lib/packs.mjs");
      const {loadRulesData} = await import("../tools/lib/rules-data.mjs");
      const {loadMonsters} = await import("../tools/lib/monsters.mjs");
      const documents = buildPackDocuments({
        data: await loadRulesData(), spells: [], gearDescriptions: [], monsters: await loadMonsters(),
        versions: {coreVersion: "14", systemVersion: "0"}
      });
      monsterDocs = documents.monsters.filter(d => d._key.startsWith("!actors!"));
    });

    /** A compendium monster as an actor, with its derived data. */
    function monster(name, changes={}) {
      const doc = monsterDocs.find(d => d.name === name);
      const system = new MonsterData(foundry.utils.mergeObject(structuredClone(doc.system), changes));
      system.prepareDerivedData();
      return {name, img: doc.img, uuid: `Actor.${doc._id}`, system};
    }

    /** Render the monster sheet, as its one part. */
    async function renderMonster(actor) {
      const context = {actor, monster: prepareMonsterContext(actor, globalThis.CONFIG.MFA, globalThis.game.i18n)};
      const template = MonsterSheet.PARTS.sheet.template;
      const source = await readFile(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length)), "utf8");
      return assertOneElement(Handlebars.compile(source, {strict: true})(context), template).replace(/\s+/g, " ");
    }

    test("every monster's data is valid for the monster data model", () => {
      const invalid = [];
      for ( const doc of monsterDocs ) {
        try { new MonsterData(structuredClone(doc.system), {strict: true}); }
        catch(err) { invalid.push(`${doc.name}: ${err.message.split("\n")[0]}`); }
      }
      assert.deepEqual(invalid, []);
      assert.equal(monsterDocs.length, 311);
    });

    test("an orc's stat block, with MFA's modifiers", async () => {
      const html = await renderMonster(monster("Orc"));
      assert.ok(html.includes('<option value="medium" selected>Medium</option>'));
      assert.ok(html.includes('name="system.kind" value="humanoid (orc)"'));
      assert.ok(html.includes('name="system.ac.value" value="13"') && html.includes('name="system.ac.note" value="hide armor"'));
      assert.ok(html.includes('name="system.hp.formula" value="1d8"'));
      assert.ok(html.includes('data-check="ability" data-ability="str" data-tooltip="Strength check" aria-label="Strength check">+2</button>'));
      assert.ok(/data-attack-id="[^"]+"> <button[^>]*>Greataxe<\/button> <span class="mfa-attack-bonus">\+4<\/span> <span[^>]*>1d12\+2 Slashing<\/span>/.test(html));
      assert.ok(html.includes('name="system.morale.value" value="3"'));
      assert.ok(html.includes('<option value="intimidation" selected>Intimidation</option>'));
    });

    test("every field saves to a real place in the monster's data", async () => {
      for ( const name of ["Orc", "Adult Red Dragon", "Archmage"] ) {
        const actor = monster(name);
        const html = await renderMonster(actor);
        const names = [...new Set([...html.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))];
        const stored = {name, system: actor.system.toObject()};
        assert.deepEqual(names.filter(field => foundry.utils.getProperty(stored, field) === undefined), [], name);
        for ( const key of ["traits", "actions", "notes", "senses", "conditionImmunities", "skills.0.bonus", "abilities.cha.saveProficient"] ) {
          assert.ok(names.includes(`system.${key}`) || (key === "skills.0.bonus" && !actor.system.skills.length), `${name}: ${key}`);
        }
      }
    });

    test("a creature that never checks morale cannot roll it; one at 0 hit points rolls death saves", async () => {
      const skeleton = await renderMonster(monster("Skeleton"));
      assert.ok(/name="system.morale.value" value="0"[^>]* disabled/.test(skeleton));
      assert.ok(/data-action="rollMorale"[^>]* disabled/.test(skeleton));
      assert.ok(/data-check="death"[^>]* disabled/.test(skeleton));
      const down = await renderMonster(monster("Orc", {hp: {value: 0}}));
      assert.ok(!/data-check="death"[^>]* disabled/.test(down));
    });

    test("every roll button names a check a monster can make", async () => {
      const html = await renderMonster(monster("Adult Red Dragon"));
      const checks = [...html.matchAll(/data-check="(\w+)"/g)].map(m => m[1]);
      assert.deepEqual([...new Set(checks)].sort(), ["ability", "death", "initiative", "save", "skill"]);
      const skills = [...html.matchAll(/data-check="skill" data-skill="([^"]*)"/g)].map(m => m[1]);
      assert.deepEqual(skills, ["perception", "stealth"]);
    });
  });
});
