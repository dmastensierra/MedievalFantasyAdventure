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
import {createRequire} from "node:module";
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

  async render({flavor}={}) {
    return `<div class="dice-roll">${flavor}: ${this.formula} = ${this.total}</div>`;
  }
}

/** Chat messages created directly, as attack cards are. */
let created = [];

describe("rolling checks", {skip}, () => {
  let checks;
  let attacks;
  let CharacterData;
  let dougal;

  before(async () => {
    await import(pathToFileURL(COMMON).href);
    const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));
    const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
    const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]);
    globalThis.game = {i18n: {localize, format}};
    globalThis.Roll = ScriptedRoll;
    globalThis.ChatMessage = {
      getSpeaker: ({actor}) => ({alias: actor.name}),
      create: async (data, options) => { created.push({data, options}); return data; }
    };
    globalThis.ui = {notifications: {warn: message => warnings.push(message)}};
    globalThis.CONFIG = {sounds: {dice: "sounds/dice.wav"}};

    // Attack cards render through the real template, in strict mode.
    const Handlebars = createRequire(path.join(FOUNDRY_APP, "package.json"))("handlebars");
    foundry.applications = {handlebars: {renderTemplate: async (template, context) => {
      const source = await readFile(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length)), "utf8");
      return Handlebars.compile(source, {strict: true})(context);
    }}};

    checks = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/checks.mjs")).href);
    attacks = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/attacks.mjs")).href);
    ({CharacterData} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href));
    dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8")).system;
  });

  beforeEach(() => {
    dice = [];
    posted = [];
    warnings = [];
    created = [];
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

  describe("attacks", () => {
    const RAPIER = "dougalRapier0001";

    /** Black Dougal's rapier as a flame tongue: a second damage of 2d6 fire. */
    function flameTongue() {
      const attacks = structuredClone(dougal.attacks);
      attacks[0].damage2 = {enabled: true, formula: "2d6", ability: "", bonus: 0, type: "fire"};
      return attacks;
    }

    /** Black Dougal's global modifiers with Sneak attack switched on. */
    function sneakAttack() {
      const modifiers = structuredClone(dougal.modifiers);
      modifiers[0].active = true;
      return modifiers;
    }

    /** The one attack card created: its rolls' formulas, its content, and who sees it. */
    function card() {
      assert.equal(created.length, 1, "created one chat card");
      const {data, options} = created[0];
      return {formulas: data.rolls.map(r => r.formula), content: data.content.replace(/\s+/g, " "), data, options};
    }

    test("an attack roll and its damage in one card, posted as the sheet's toggles say", async () => {
      dice = [12, 5];
      await attacks.rollAttack(actor(), RAPIER);
      const {formulas, content, data, options} = card();
      assert.deepEqual(formulas, ["1d20 + 6", "1d8 + 3"]);
      assert.equal(data.flavor, "Rapier");
      assert.equal(options.messageMode, "public");
      assert.match(content, /Attack roll: 1d20 \+ 6 = 18/);
      assert.match(content, /piercing damage: 1d8 \+ 3 = 8/);
      assert.match(content, /data-amount="8"/, "the apply buttons carry the damage");
    });

    test("advantage and To Judge apply to attacks too", async () => {
      await attacks.rollAttack(actor({rollOptions: {audience: "judge", advantage: "advantage"}}), RAPIER);
      assert.equal(card().formulas[0], "2d20kh + 6");
      assert.equal(card().options.messageMode, "gm");
      assert.match(card().content, /Attack roll · Advantage/);
    });

    test("sneak attack is added once, on top of the weapon's damage", async () => {
      dice = [12];
      await attacks.rollAttack(actor({attacks: flameTongue(), modifiers: sneakAttack()}), RAPIER);
      assert.deepEqual(card().formulas, ["1d20 + 6", "1d8 + 3 + 3d6[Sneak attack]", "2d6"]);
      assert.match(card().content, /piercing damage · with Sneak attack:/);
      assert.match(card().content, /fire damage: 2d6/, "the second damage has no sneak attack");
    });

    test("a natural 20 is a critical hit: every damage die doubled, sneak attack and the second damage too", async () => {
      dice = [20];
      await attacks.rollAttack(actor({attacks: flameTongue(), modifiers: sneakAttack()}), RAPIER);
      assert.deepEqual(card().formulas, ["1d20 + 6", "2d8 + 3 + 6d6[Sneak attack]", "4d6"]);
      assert.match(card().content, /Natural 20: a critical hit/);
      assert.match(card().content, /piercing damage · Critical · with Sneak attack/);
    });

    test("a natural 1 misses, and its damage is not doubled", async () => {
      dice = [1];
      await attacks.rollAttack(actor(), RAPIER);
      assert.deepEqual(card().formulas, ["1d20 + 6", "1d8 + 3"]);
      assert.match(card().content, /Natural 1: a miss/);
    });

    test("Improved Critical: a 19 is a critical, if it hits", async () => {
      const fighter = structuredClone(dougal.attacks);
      fighter[0].toHit.critical = 19;
      dice = [19];
      await attacks.rollAttack(actor({attacks: fighter}), RAPIER);
      assert.deepEqual(card().formulas, ["1d20 + 6", "2d8 + 3"]);
      assert.match(card().content, /A critical hit, if it hits/);
    });

    test("global modifiers: Bless on the attack, a flaming weapon's fire on the damage", async () => {
      const modifiers = [
        {active: true, target: "attack", value: "+1d4", name: "Bless", type: ""},
        {active: true, target: "damage", value: "1d6", name: "Flame tongue", type: "fire"}
      ];
      dice = [20];
      await attacks.rollAttack(actor({modifiers}), RAPIER);
      assert.deepEqual(card().formulas, ["1d20 + 6 + 1d4[Bless]", "2d8 + 3 + 2d6[Flame tongue]"]);
      assert.match(card().content, /Attack roll · with Bless:/);
    });

    test("a saving throw line instead of an attack roll", async () => {
      const fireball = [{
        id: "fireball00000001", name: "Fireball", range: "150 ft.",
        toHit: {enabled: false},
        damage: {enabled: true, formula: "8d6", ability: "", bonus: 0, type: "fire"},
        save: {enabled: true, ability: "dex", dcSource: "fixed", dc: 14, effect: "half damage"},
        description: ""
      }];
      await attacks.rollAttack(actor({attacks: fireball}), "fireball00000001");
      assert.deepEqual(card().formulas, ["8d6"]);
      assert.match(card().content, /<strong>DC 14 Dexterity save<\/strong>: half damage/);
      assert.match(card().content, /150 ft\./);
    });

    test("damage taken: halved rounding down, doubled, never below 0", async () => {
      assert.equal(attacks.damageTaken(9, 0.5), 4);
      assert.equal(attacks.damageTaken(9, 2), 18);
      assert.equal(attacks.damageTaken(-3), 0);
      const target = actor();
      assert.equal(await attacks.applyDamage(target, 9, 0.5), 4);
      assert.deepEqual(target.updates, [{"system.hp.value": 24}]);
    });

    test("an unknown attack is an error", async () => {
      await assert.rejects(attacks.rollAttack(actor(), "nope"), /no attack nope/);
    });
  });
});
