/**
 * The compendium packs built from Rules/data (tools/lib/packs.mjs and friends).
 */
import {after, before, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {compilePack, extractPack} from "@foundryvtt/foundryvtt-cli";
import {markdownToHtml, typstToHtml} from "../tools/lib/markup.mjs";
import {buildPackDocuments, descriptionsFor, loadGearDescriptions, PACKS, parseArmorClass, stableId} from "../tools/lib/packs.mjs";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {loadSpells} from "../tools/lib/spells.mjs";
import {itemFormChanges} from "../system/module/sheets/item-context.mjs";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const noFoundry = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

const data = await loadRulesData();
const spells = await loadSpells();
const gearDescriptions = await loadGearDescriptions();
const versions = {coreVersion: "14.371", systemVersion: "0.1.0"};
const documents = buildPackDocuments({data, spells, gearDescriptions, versions});

const items = pack => documents[pack].filter(d => d._key.startsWith("!items!"));
const folders = pack => documents[pack].filter(d => d._key.startsWith("!folders!"));
const named = (pack, name) => items(pack).find(d => d.name === name);

describe("converting the rules' text to HTML", () => {
  test("Typst: paragraphs from blank lines, lines joined, bold and italic", () => {
    assert.equal(typstToHtml("One sentence.\nAnother.\n\n*Drop.* It _drops_ it."),
      "<p>One sentence. Another.</p>\n<p><strong>Drop.</strong> It <em>drops</em> it.</p>");
  });

  test("Typst: bullet items that wrap onto indented lines", () => {
    assert.equal(typstToHtml("Choose one:\n- First, which\n  wraps.\n- Second."),
      "<p>Choose one:</p>\n<ul><li>First, which wraps.</li><li>Second.</li></ul>");
  });

  test("Markdown: **bold** and *italic*; HTML is escaped", () => {
    assert.equal(markdownToHtml("**Rope.** Has *2* hit points & <bursts>."),
      "<p><strong>Rope.</strong> Has <em>2</em> hit points &amp; &lt;bursts&gt;.</p>");
  });

  test("words with underscores or asterisks inside are left alone", () => {
    assert.equal(typstToHtml("snake_case_name and 2*3*4"), "<p>snake_case_name and 2*3*4</p>");
  });
});

describe("spells", () => {
  test("all of them, by tier", () => {
    assert.equal(spells.length, 307);
    assert.equal(spells.filter(s => s.tier === 0).length, 16);
  });

  test("casting time in segments where it is a number, as text otherwise", () => {
    const command = spells.find(s => s.name === "Command");
    assert.deepEqual([command.castingTime, command.segments], ["3", 3]);
    const alarm = spells.find(s => s.name === "Alarm");
    assert.deepEqual([alarm.castingTime, alarm.segments, alarm.ritual], ["1 minute", null, true]);
  });

  test("components, and descriptions as HTML", () => {
    const alarm = spells.find(s => s.name === "Alarm");
    assert.deepEqual(alarm.components, {verbal: true, somatic: true, material: true,
      materials: "a tiny bell and a piece of fine silver wire"});
    assert.match(spells.find(s => s.name === "Command").description, /<p><strong>Approach\.<\/strong> The target moves/);
    assert.match(spells.find(s => s.name === "Control Normal Fire").description, /<ul><li>Extinguishing a fire/);
  });
});

describe("pack documents", () => {
  test("every spell, weapon, armor and gear entry, in folders", () => {
    assert.equal(items("spells").length, spells.length);
    assert.equal(items("weapons").length, data.equipment.weapons.length);
    assert.equal(items("armor").length, data.equipment.armor.length);
    assert.equal(items("gear").length, data.equipment.gear.length);
    assert.deepEqual(folders("spells").map(f => f.name), ["Cantrips", ...Array.from({length: 9}, (_, i) => `Tier ${i + 1}`)]);
  });

  test("ids are unique, the same on every build, and keyed for LevelDB", () => {
    const all = Object.values(documents).flat();
    assert.equal(new Set(all.map(d => d._id)).size, all.length, "unique");
    for ( const d of all ) assert.match(d._id, /^[A-Za-z0-9]{16}$/);
    for ( const d of all ) assert.equal(d._key, `!${d._key.startsWith("!items!") ? "items" : "folders"}!${d._id}`);
    const again = buildPackDocuments({data, spells, gearDescriptions, versions});
    assert.deepEqual(Object.values(again).flat().map(d => d._id), all.map(d => d._id));
    assert.equal(stableId("weapons/rapier"), named("weapons", "Rapier")._id);
  });

  test("every item is in a folder of its own pack", () => {
    for ( const {name} of PACKS ) {
      const ids = new Set(folders(name).map(f => f._id));
      assert.deepEqual(items(name).filter(i => !ids.has(i.folder)).map(i => i.name), [], name);
    }
  });

  test("armor class is read from the armor table", () => {
    assert.deepEqual(parseArmorClass("12 + Dex Mod"), {base: 12, dex: true, maxDex: null, shield: 0, opponents: null});
    assert.deepEqual(parseArmorClass("13 + Dex Mod (max +2)"), {base: 13, dex: true, maxDex: 2, shield: 0, opponents: null});
    assert.deepEqual(parseArmorClass("+2 to 3 opponents"), {base: null, dex: false, maxDex: null, shield: 2, opponents: 3});
    assert.throws(() => parseArmorClass("sturdy"), /Cannot read the armor class/);
    assert.equal(named("armor", "Leather").system.ac.base, 12);
  });

  test("gear is priced and weighed one at a time: a bundle of 20 arrows is 20 arrows", () => {
    const arrows = named("gear", "Arrows").system;
    assert.deepEqual([arrows.quantity, arrows.bundle, arrows.cost, arrows.weight], [20, 20, 5, 0.05]);
    assert.equal(named("gear", "Sling bullets").system.cost, 0.2);
  });

  test("light sources and containers", () => {
    assert.deepEqual(named("gear", "Lantern, hooded").system.light,
      {source: true, bright: 30, dim: 30, shape: "radius", minutes: 360, fuel: "Oil (flask)", lit: false, remaining: 0});
    assert.equal(named("gear", "Lantern, bullseye").system.light.shape, "cone");
    assert.deepEqual(named("gear", "Quiver").system.container, {enabled: true, capacity: "20 arrows"});
    assert.equal(named("gear", "Abacus").system.light.source, false);
  });

  test("every gear description in the equipment chapter is given to an item", () => {
    const used = new Set(data.equipment.gear.flatMap(g => descriptionsFor(g, gearDescriptions).map(d => d.heading)));
    assert.ok(gearDescriptions.length >= 40, `found ${gearDescriptions.length}; has the chapter's format changed?`);
    assert.deepEqual(gearDescriptions.filter(d => !used.has(d.heading)).map(d => d.heading), []);
    assert.match(named("gear", "Healer's kit").system.description, /ten uses/);
    assert.match(named("gear", "Oil (flask)").system.description, /lamps and lanterns[\s\S]*Military oil/);
    assert.equal(named("gear", "Abacus").system.description, "");
    assert.match(named("gear", "Lantern, bullseye").system.description, /60-foot long by 20-foot wide cone/,
      "the chapter's runs of dashes are hyphens");
  });

  test("spellbooks and prayerbooks can have spells written in them", () => {
    assert.deepEqual(items("gear").filter(g => g.system.spellbook).map(g => g.name).sort(), ["Prayerbook", "Spellbook"]);
    assert.match(named("gear", "Prayerbook").system.description, /leather-bound tome/);
  });

  test("system.json declares exactly these packs", async () => {
    const manifest = JSON.parse(await readFile(path.join(SYSTEM_DIR, "system.json"), "utf8"));
    assert.deepEqual(manifest.packs.map(p => [p.name, p.label, p.path, p.type]),
      PACKS.map(p => [p.name, p.label, `packs/${p.name}`, p.type]));
    assert.deepEqual(manifest.packFolders[0].packs, PACKS.map(p => p.name));
  });
});

describe("pack documents against Foundry's data models", {skip: noFoundry}, () => {
  let ITEM_MODELS;
  before(async () => {
    await import(pathToFileURL(COMMON).href);
    ({ITEM_MODELS} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
  });

  test("every item is valid, and none of its data is dropped by the schema", () => {
    const problems = [];
    for ( const doc of Object.values(documents).flat().filter(d => d._key.startsWith("!items!")) ) {
      try {
        const model = new ITEM_MODELS[doc.type](structuredClone(doc.system), {strict: true});
        assert.deepEqual(model.toObject(), doc.system);
      }
      catch(err) {
        problems.push(`${doc.name}: ${err.message.split("\n")[0]}`);
      }
    }
    assert.deepEqual(problems, []);
  });
});

describe("compiling packs with Foundry's CLI", () => {
  let dir;
  before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), "mfa-packs-")); });
  after(async () => { await rm(dir, {recursive: true, force: true}); });

  test("a pack compiles and reads back the same", async () => {
    const source = path.join(dir, "source");
    await mkdir(source);
    for ( const doc of documents.armor ) await writeFile(path.join(source, `${doc._id}.json`), JSON.stringify(doc));
    await compilePack(source, path.join(dir, "armor"));
    await extractPack(path.join(dir, "armor"), path.join(dir, "out"), {log: false});
    const back = await Promise.all((await readdir(path.join(dir, "out"))).map(async f => JSON.parse(await readFile(path.join(dir, "out", f), "utf8"))));
    assert.equal(back.length, documents.armor.length);
    const leather = back.find(d => d.name === "Leather");
    assert.deepEqual(leather.system, named("armor", "Leather").system);
  });
});

describe("saving an item's form", () => {
  test("properties typed as a list, spell list checkboxes, and a numeric casting time", () => {
    assert.deepEqual(itemFormChanges({system: {properties: "Finesse, light , "}}).system.properties, ["Finesse", "light"]);
    assert.deepEqual(itemFormChanges({system: {lists: {Arcane: true, Divine: false, Primal: true}}}).system.lists, ["Arcane", "Primal"]);
    assert.equal(itemFormChanges({system: {castingTime: " 4 "}}).system.segments, 4);
    assert.equal(itemFormChanges({system: {castingTime: "1 minute"}}).system.segments, null);
    assert.deepEqual(itemFormChanges({name: "Just a name"}), {name: "Just a name"});
  });
});
