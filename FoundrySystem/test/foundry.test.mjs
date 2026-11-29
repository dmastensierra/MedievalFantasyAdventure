/**
 * Checks against Foundry v14 itself, without launching it.
 *
 * Foundry ships its shared data layer (common/) as ES modules that run under
 * Node, so these tests validate system.json and the data models with
 * Foundry's own schemas. Set FOUNDRY_APP to the install's resources/app
 * folder if Foundry is not in the default location; without it these tests
 * are skipped.
 */
import {before, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {loadRulesData, renderModule} from "../tools/lib/rules-data.mjs";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const manifest = JSON.parse(await readFile(path.join(SYSTEM_DIR, "system.json"), "utf8"));

const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

describe("against Foundry's own schemas", {skip}, () => {
  before(async () => {
    await import(pathToFileURL(COMMON).href);
    // The Foundry server provides these globals; manifest validation needs them.
    globalThis.getDocumentClass ??= name => foundry.documents[`Base${name}`];
    const {release} = JSON.parse(await readFile(path.join(FOUNDRY_APP, "package.json"), "utf8"));
    globalThis.release ??= {
      ...release,
      version: `${release.generation}.${release.build}`,
      maxGeneration: release.generation,
      maxStableGeneration: release.generation
    };
  });

  test("system.json is a valid system manifest for the installed Foundry", () => {
    // Validation normalizes its input in place, so give it a copy.
    const system = new foundry.packages.BaseSystem(structuredClone(manifest), {strict: true});
    assert.equal(system.id, "mfa");
    const codes = foundry.CONST.PACKAGE_AVAILABILITY_CODES;
    const name = Object.keys(codes).find(k => codes[k] === system.availability);
    assert.ok([codes.VERIFIED, codes.AVAILABLE].includes(system.availability),
      `Foundry ${globalThis.release.version} reports this system as ${name}`);
  });

  test("every declared document type has a data model, and each one builds", async () => {
    const {ACTOR_MODELS, ITEM_MODELS} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href);
    const declared = manifest.documentTypes;
    assert.deepEqual(Object.keys(ACTOR_MODELS).sort(), Object.keys(declared.Actor ?? {}).sort(), "Actor types");
    assert.deepEqual(Object.keys(ITEM_MODELS).sort(), Object.keys(declared.Item ?? {}).sort(), "Item types");
    for ( const [type, Model] of Object.entries({...ACTOR_MODELS, ...ITEM_MODELS}) ) {
      assert.ok(Model.prototype instanceof foundry.abstract.TypeDataModel, `${type} extends TypeDataModel`);
      assert.doesNotThrow(() => new Model({}), `${type} builds from empty data`);
    }
  });

  describe("character data", () => {
    let CharacterData;
    let dougal;
    before(async () => {
      ({CharacterData} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
      dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8"));
    });

    test("a new character has 3 class slots, 12 core and 4 ancillary skill rows", () => {
      const blank = new CharacterData({});
      assert.equal(blank.classes.length, 3);
      assert.equal(blank.skills.core.length, 12);
      assert.equal(blank.skills.ancillary.length, 4);
      assert.equal(blank.abilities.str.value, 10);
      assert.deepEqual(blank.rollOptions.toObject?.() ?? {...blank.rollOptions}, {audience: "public", advantage: "normal"});
    });

    test("Black Dougal's fixture is valid and derives the mockup's numbers", () => {
      const model = new CharacterData(structuredClone(dougal.system), {strict: true});
      model.prepareDerivedData();
      assert.equal(model.level, 5);
      assert.equal(model.abilities.dex.mod, 3);
      assert.equal(model.abilities.dex.save, 6);
      assert.deepEqual(model.skills.core[1].values, [{ability: "int", total: 5}, {ability: "cha", total: 5}]);
      assert.equal(model.skills.ancillary[0].name, "Cobbler");
      assert.equal(model.initiative.total, 3);
      assert.equal(model.speed.movement, 120);
    });

    test("calculated values are not saved", () => {
      const model = new CharacterData(structuredClone(dougal.system));
      model.prepareDerivedData();
      const saved = model.toObject();
      assert.equal(saved.abilities.dex.mod, undefined);
      assert.equal(saved.skills.core[0].values, undefined);
      assert.equal(saved.speed.combat, undefined);
    });

    test("ability scores are kept to whole numbers from 1 to 25, and text is refused", () => {
      // Foundry clamps and rounds numbers into range rather than refusing them.
      const score = value => new CharacterData({abilities: {str: {value}}}, {strict: true}).abilities.str.value;
      assert.deepEqual([0, 26, 12.5, "7"].map(score), [1, 25, 13, 7]);
      assert.throws(() => score("abc"), /must be a number/);
    });

    test("roll options accept only their listed choices", () => {
      assert.throws(() => new CharacterData({rollOptions: {advantage: "double"}}, {strict: true}));
    });

    test("a new character has no attacks and three blank global modifier rows", () => {
      const blank = new CharacterData({});
      assert.deepEqual(blank.toObject().attacks, []);
      assert.deepEqual(blank.toObject().modifiers.map(m => m.active), [false, false, false]);
    });

    test("a new attack line gets its defaults and its own id", () => {
      const model = new CharacterData({attacks: [{name: "Club"}, {name: "Dagger"}]}, {strict: true});
      const [club, dagger] = model.toObject().attacks;
      assert.match(club.id, /^[A-Za-z0-9]{16}$/);
      assert.notEqual(club.id, dagger.id);
      assert.deepEqual(club.toHit, {enabled: true, ability: "str", proficiency: "proficient", bonus: 0, critical: 20});
      assert.deepEqual(club.damage2, {enabled: false, formula: "", ability: "", bonus: 0, type: ""});
      assert.equal(club.save.dcSource, "fixed");
    });

    test("attack proficiency and modifier targets accept only their listed choices", () => {
      assert.throws(() => new CharacterData({attacks: [{toHit: {proficiency: "master"}}]}, {strict: true}));
      assert.throws(() => new CharacterData({modifiers: [{target: "speed"}]}, {strict: true}));
    });

    test("skill rows submitted by a form as {0: ..., 1: ...} are stored as a list", () => {
      // Foundry replaces a list field whole, so the sheet's form must send every row.
      const model = new CharacterData({});
      model.updateSource({skills: {core: {
        0: {key: "stealth", classSkill: true, expertise: true},
        1: {key: "traps", classSkill: true, expertise: false}
      }}});
      assert.deepEqual(model.toObject().skills.core.map(r => r.key), ["stealth", "traps"]);
    });
  });
});

describe("system files", () => {
  test("everything system.json loads exists", () => {
    const paths = [
      ...manifest.esmodules ?? [],
      ...manifest.styles ?? [],
      ...(manifest.languages ?? []).map(l => l.path)
    ];
    const missing = paths.filter(p => !existsSync(path.join(SYSTEM_DIR, p)));
    assert.deepEqual(missing, []);
  });

  test("the generated rules data is up to date with Rules/data", async () => {
    const file = path.join(SYSTEM_DIR, "generated", "rules-data.mjs");
    assert.ok(existsSync(file), "system/generated/rules-data.mjs is missing: run `npm run build`");
    const current = await readFile(file, "utf8");
    assert.ok(current === renderModule(await loadRulesData()), "system/generated/rules-data.mjs is stale: run `npm run build`");
  });
});
