/**
 * Rolling checks (module/dice/checks.mjs), with stand-ins for Foundry's Roll
 * and ChatMessage that return scripted dice. Checks the formula each check
 * and toggle rolls, who sees the message, what it says, and what death saves
 * and good rests do to the character.
 *
 * Uses Foundry's own data model for the character, so it is skipped when
 * Foundry is not installed; see foundry.test.mjs for FOUNDRY_APP.
 */
import {before, beforeEach, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

/** Natural d20 results the next rolls will get, in order. */
let dice = [];
/** Messages posted, and warnings shown. */
let posted = [];
let warnings = [];

/** Rolls the scripted d20 and adds the formula's bonus. */
class ScriptedRoll {
  constructor(formula) {
    this.formula = formula;
  }

  async evaluate() {
    const natural = dice.shift() ?? 10;
    const bonus = this.formula.match(/ ([+-]) (\d+)$/);
    this.total = natural + (bonus ? Number(`${bonus[1]}${bonus[2]}`) : 0);
    // With advantage or disadvantage the other d20 is dropped.
    const dropped = this.formula.startsWith("2d20") ? [{result: 1, active: false, discarded: true}] : [];
    this.dice = [{results: [...dropped, {result: natural, active: true}]}];
    return this;
  }

  async toMessage(data, options) {
    posted.push({formula: this.formula, flavor: data.flavor, speaker: data.speaker, ...options});
  }
}

describe("rolling checks", {skip}, () => {
  let checks;
  let CharacterData;
  let dougal;

  before(async () => {
    await import(pathToFileURL(COMMON).href);
    const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));
    const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
    const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]);
    globalThis.game = {i18n: {localize, format}};
    globalThis.Roll = ScriptedRoll;
    globalThis.ChatMessage = {getSpeaker: ({actor}) => ({alias: actor.name})};
    globalThis.ui = {notifications: {warn: message => warnings.push(message)}};

    checks = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/checks.mjs")).href);
    ({CharacterData} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
    dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8")).system;
  });

  beforeEach(() => {
    dice = [];
    posted = [];
    warnings = [];
  });

  /** Black Dougal as an actor, with some of his data replaced. */
  function actor(changes={}) {
    const system = new CharacterData({...structuredClone(dougal), ...changes});
    system.prepareDerivedData();
    return {
      name: "Black Dougal", system, inCombat: false, updates: [], initiative: null,
      async update(data) { this.updates.push(data); },
      async rollInitiative(options) { this.initiative = options; }
    };
  }

  /** The one message a roll posted. */
  function message() {
    assert.equal(posted.length, 1, "posted one message");
    return posted[0];
  }

  describe("the sheet's toggles", () => {
    test("Normal and Public: one d20, posted for everyone", async () => {
      dice = [12];
      const result = await checks.rollSave(actor(), "dex");
      assert.equal(result.total, 18);
      assert.deepEqual(message(), {
        formula: "1d20 + 6", flavor: "Dexterity save", speaker: {alias: "Black Dougal"}, messageMode: "public"
      });
    });

    test("Advantage keeps the higher of two d20s and says so", async () => {
      await checks.rollSave(actor({rollOptions: {audience: "public", advantage: "advantage"}}), "dex");
      assert.equal(message().formula, "2d20kh + 6");
      assert.equal(message().flavor, "Dexterity save · Advantage");
    });

    test("Disadvantage keeps the lower", async () => {
      await checks.rollSave(actor({rollOptions: {audience: "public", advantage: "disadvantage"}}), "dex");
      assert.equal(message().formula, "2d20kl + 6");
    });

    test("To Judge posts for the judge and the roller only", async () => {
      await checks.rollSave(actor({rollOptions: {audience: "judge", advantage: "normal"}}), "dex");
      assert.equal(message().messageMode, "gm");
    });

    test("natural 20s and 1s are called out, on the d20 that was kept", async () => {
      dice = [20];
      await checks.rollSave(actor({rollOptions: {audience: "public", advantage: "advantage"}}), "dex");
      assert.equal(message().flavor, "Dexterity save · Advantage · Natural 20");
      posted = [];
      dice = [1];
      await checks.rollSave(actor(), "dex");
      assert.equal(message().flavor, "Dexterity save · Natural 1");
    });
  });

  describe("what each value on the sheet rolls", () => {
    test("an ability check: the modifier alone for a thief", async () => {
      await checks.rollAbilityCheck(actor(), "str");
      assert.deepEqual([message().formula, message().flavor], ["1d20", "Strength check"]);
    });

    test("a skill on the sheet, for the attribute clicked", async () => {
      await checks.rollSkill(actor(), "appraisal", "cha");
      assert.deepEqual([message().formula, message().flavor], ["1d20 + 5", "Appraisal (Chr)"]);
    });

    test("a skill's first attribute when none is given", async () => {
      await checks.rollSkill(actor(), "traps");
      assert.deepEqual([message().formula, message().flavor], ["1d20 + 6", "Traps (Dex)"]);
    });

    test("a skill for an attribute it does not list keeps its proficiency", async () => {
      // Stealth with expertise (+5) on Intelligence (+2), when the judge calls for it.
      await checks.rollSkill(actor(), "stealth", "int");
      assert.equal(message().formula, "1d20 + 7");
    });

    test("a skill not on the sheet is rolled without proficiency", async () => {
      await checks.rollSkill(actor(), "athletics");
      assert.deepEqual([message().formula, message().flavor], ["1d20", "Athletics (Str) · not proficient"]);
    });

    test("initiative outside combat is posted like a check", async () => {
      await checks.rollInitiative(actor());
      assert.deepEqual([message().formula, message().flavor], ["1d20 + 3", "Initiative"]);
    });

    test("initiative in combat goes to the combat tracker", async () => {
      const dougalInCombat = {...actor(), inCombat: true};
      await checks.rollInitiative(dougalInCombat);
      assert.deepEqual(dougalInCombat.initiative, {rerollInitiative: true});
      assert.equal(posted.length, 0);
    });
  });

  describe("death saves", () => {
    test("are not rolled above 0 hit points", async () => {
      const result = await checks.rollDeathSave(actor());
      assert.equal(result, null);
      assert.equal(posted.length, 0);
      assert.match(warnings[0], /above 0 hit points/);
    });

    test("a failure costs 3 hit points", async () => {
      dice = [5];
      const dying = actor({hp: {value: 0, max: 33}});
      const result = await checks.rollDeathSave(dying);
      assert.equal(result.success, false);
      assert.deepEqual(dying.updates, [{"system.hp.value": -3}]);
      assert.equal(message().flavor, "Death save · DC 10 · Failure · loses 3 hit points, now at -3");
      assert.equal(message().formula, "1d20", "Constitution modifier only, which is +0");
    });

    test("a failure that reaches -10 is death", async () => {
      dice = [2];
      await checks.rollDeathSave(actor({hp: {value: -8, max: 33}}));
      assert.match(message().flavor, /now at -11 · Black Dougal dies$/);
    });

    test("a success costs nothing", async () => {
      dice = [15];
      const dying = actor({hp: {value: -2, max: 33}});
      await checks.rollDeathSave(dying);
      assert.deepEqual(dying.updates, []);
      assert.equal(message().flavor, "Death save · DC 10 · Success");
    });
  });

  describe("the good rest check", () => {
    test("a Constitution check against where the character slept", async () => {
      dice = [4];
      const result = await checks.rollGoodRest(actor(), {arrangement: "own-bed"});
      assert.equal(result.goodRest, false);
      assert.equal(message().flavor,
        "Good rest check: Own bed · DC 5 · Failure · not a good rest: no healing or spell preparation");
    });

    test("a disturbed rest is rolled at disadvantage", async () => {
      await checks.rollGoodRest(actor(), {arrangement: "own-bed", disadvantage: ["Combat occurs during rest period"]});
      assert.equal(message().formula, "2d20kl");
    });

    test("the sheet's advantage and a disturbed rest cancel out", async () => {
      const rested = actor({rollOptions: {audience: "public", advantage: "advantage"}});
      await checks.rollGoodRest(rested, {arrangement: "own-bed", disadvantage: ["Less than 12 hours since last rest"]});
      assert.equal(message().formula, "1d20");
    });

    test("a wet bedroll checks exposure with the same roll", async () => {
      dice = [16];
      const result = await checks.rollGoodRest(actor(), {arrangement: "wilderness-with-inadequate-or-a-wet-bedroll"});
      assert.deepEqual([result.goodRest, result.exposure], [false, true]);
      assert.match(message().flavor, /DC 21 · Failure · not a good rest.* · made the exposure DC 15: exhaustion staved off$/);
    });
  });
});
