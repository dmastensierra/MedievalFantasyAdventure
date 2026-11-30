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
import {makeCharacter} from "./helpers/actors.mjs";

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
  let spells;
  let config;
  let CharacterData;
  let models;
  let dougal;
  let dougalWithGear;
  let izin;
  let inventory;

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
    spells = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/spells.mjs")).href);
    config = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/config.mjs")).href);
    models = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href);
    ({CharacterData} = models);
    izin = JSON.parse(await readFile(new URL("./fixtures/izin.json", import.meta.url), "utf8"));
    dougalWithGear = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8"));
    dougal = dougalWithGear.system;
    inventory = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/documents/inventory.mjs")).href);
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
      name: "Black Dougal", system, items: new foundry.utils.Collection(), inCombat: false, updates: [], initiative: null,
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
      return {formulas: (data.rolls ?? []).map(r => r.formula), content: data.content.replace(/\s+/g, " "), data, options};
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

  describe("casting spells", () => {
    /** Izin, a 5th level wizard: Intelligence +2 and proficiency +3, highest tier 3. */
    const wizard = (changes={}) => makeCharacter(models, izin, changes);
    const spellOf = (character, name) => character.items.find(i => i.name === name);

    /** The one spell card posted: its roll's formula, its content, and its flavor. */
    function spellCard() {
      assert.equal(created.length, 1, "posted one spell card");
      const {data, options} = created[0];
      return {formulas: (data.rolls ?? []).map(r => r.formula), content: data.content.replace(/\s+/g, " "), flavor: data.flavor, options};
    }

    test("Magic Missile: DC 15 at +5; success keeps the preparation", async () => {
      dice = [10];
      const izinNow = wizard();
      const missile = spellOf(izinNow, "Magic Missile");
      const {outcome, lost} = await spells.castSpell(izinNow, missile);
      assert.deepEqual({success: outcome.success, lost}, {success: true, lost: false});
      const {formulas, content, flavor, options} = spellCard();
      assert.deepEqual(formulas, ["1d20 + 5"]);
      assert.equal(flavor, "Magic Missile");
      assert.equal(options.messageMode, "public");
      assert.match(content, /Casting check · DC 15: 1d20 \+ 5 = 15/);
      assert.match(content, /<strong>Success<\/strong>/);
      assert.match(content, /<dt>Casting time<\/dt><dd>3 segments<\/dd>/);
      assert.match(content, /<dt>Range<\/dt><dd>120 feet<\/dd>/);
      assert.ok(!content.includes("<details class=\"mfa-chat-details\" open>"), "the description is folded away");
      assert.deepEqual(missile.updates, []);
    });

    test("failing by more than 4 loses one preparation", async () => {
      dice = [5];
      const izinNow = wizard();
      const missile = spellOf(izinNow, "Magic Missile");
      const {outcome, lost} = await spells.castSpell(izinNow, missile);
      assert.deepEqual({success: outcome.success, lost}, {success: false, lost: true});
      assert.deepEqual(missile.updates, [{"system.prepared": 1}]);
      assert.match(spellCard().content, /<strong>Failure: the spell does not work<\/strong> · failed by more than 4: one preparation lost, 1 left/);
    });

    test("failing by 4 or less keeps it", async () => {
      dice = [6];
      const izinNow = wizard();
      const {lost} = await spells.castSpell(izinNow, spellOf(izinNow, "Magic Missile"));
      assert.equal(lost, false);
      assert.deepEqual(spellOf(izinNow, "Magic Missile").updates, []);
    });

    test("a natural 1 is a mishap", async () => {
      dice = [1];
      const izinNow = wizard();
      await spells.castSpell(izinNow, spellOf(izinNow, "Shield"));
      assert.match(spellCard().content, /a mishap/);
    });

    test("a natural 20 is a critical success, but not for arcane magic in armor, which is also -3", async () => {
      dice = [20];
      const izinNow = wizard();
      const critical = await spells.castSpell(izinNow, spellOf(izinNow, "Shield"));
      assert.equal(critical.outcome.critical, true);
      assert.match(spellCard().content, /Critical success/);
      created = [];
      dice = [20];
      const armored = await spells.castSpell(izinNow, spellOf(izinNow, "Shield"), {armored: true});
      assert.deepEqual(spellCard().formulas, ["1d20 + 2"]);
      assert.deepEqual({success: armored.outcome.success, critical: armored.outcome.critical}, {success: true, critical: false});
      assert.match(spellCard().content, /arcane magic in armor: -3, no critical success/);
    });

    test("cast above his highest tier: the higher DC, -2 a tier, and what the spell does at that tier", async () => {
      dice = [18];
      const izinNow = wizard();
      await spells.castSpell(izinNow, spellOf(izinNow, "Fireball"), {tier: 5});
      const {formulas, content} = spellCard();
      assert.deepEqual(formulas, ["1d20 + 1"]);
      assert.match(content, /<strong>Tier 3 · cast at tier 5 · Evocation<\/strong>/);
      assert.match(content, /DC 19/);
      assert.match(content, /above the highest tier: -4/);
      assert.match(content, /At higher tiers/);
    });

    test("a tier below the spell's own is cast at its own", async () => {
      const izinNow = wizard();
      await spells.castSpell(izinNow, spellOf(izinNow, "Misty Step"), {tier: 1});
      assert.match(spellCard().content, /DC 16/);
    });

    test("a ritual in his book, not prepared: cast as a ritual, with advantage, and no preparation to lose", async () => {
      dice = [3];
      const izinNow = wizard();
      const detect = spellOf(izinNow, "Detect Magic");
      const {outcome, lost} = await spells.castSpell(izinNow, detect);
      assert.deepEqual({failedBadly: outcome.lost, lost}, {failedBadly: true, lost: false});
      assert.deepEqual(detect.updates, []);
      const {formulas, content} = spellCard();
      assert.deepEqual(formulas, ["2d20kh + 5"]);
      assert.match(content, /Casting check · DC 15 · Advantage/);
      assert.match(content, /as a ritual, 10 minutes longer/);
    });

    test("taking damage while casting is disadvantage; melee does nothing to a spell cast the usual way", async () => {
      const izinNow = wizard();
      await spells.castSpell(izinNow, spellOf(izinNow, "Shield"), {damaged: true});
      assert.deepEqual(spellCard().formulas, ["2d20kl + 5"]);
      created = [];
      await spells.castSpell(izinNow, spellOf(izinNow, "Shield"), {melee: true});
      assert.deepEqual(spellCard().formulas, ["1d20 + 5"]);
    });

    test("a ritual fails, unrolled, if the caster takes damage or is engaged in melee during it", async () => {
      const izinNow = wizard();
      const identify = spellOf(izinNow, "Identify");
      identify.system.updateSource({prepared: 1});
      for ( const [options, why] of [
        [{damaged: true}, "the caster took damage during it"],
        [{melee: true}, "the caster was engaged in melee during it"],
        [{damaged: true, melee: true}, "the caster was engaged in melee during it"]
      ] ) {
        created = [];
        const {check, outcome, lost} = await spells.castSpell(izinNow, identify, {ritual: true, ...options});
        assert.deepEqual({check, success: outcome.success, interrupted: outcome.interrupted, lost},
          {check: null, success: false, interrupted: true, lost: false});
        const {formulas, content} = spellCard();
        assert.deepEqual(formulas, [], "nothing is rolled");
        assert.match(content, new RegExp(`<strong>Failure: the ritual fails</strong> · ${why}`));
      }
      assert.deepEqual(identify.updates, [], "no preparation is lost");
    });

    test("a prepared ritual is cast the usual way unless asked", async () => {
      const izinNow = wizard();
      const identify = spellOf(izinNow, "Identify");
      identify.system.updateSource({prepared: 1});
      await spells.castSpell(izinNow, identify);
      assert.deepEqual(spellCard().formulas, ["1d20 + 5"]);
      created = [];
      await spells.castSpell(izinNow, identify, {ritual: true});
      assert.deepEqual(spellCard().formulas, ["2d20kh + 5"]);
    });

    test("a spell that is not prepared, nor a ritual in one of his books, is not cast", async () => {
      const izinNow = wizard();
      for ( const name of ["Sleep", "Alarm"] ) {
        assert.equal(await spells.castSpell(izinNow, spellOf(izinNow, name)), null);
        assert.equal(spells.cannotCast(izinNow, spellOf(izinNow, name)),
          `${name} is not prepared, and is not a ritual in one of the character's books.`);
      }
      assert.deepEqual(warnings, [
        "Sleep is not prepared, and is not a ritual in one of the character's books.",
        "Alarm is not prepared, and is not a ritual in one of the character's books."
      ]);
      assert.deepEqual(created, []);
    });

    test("nor is a spell none of his classes casts", async () => {
      const thief = wizard({classes: [{key: "thief", level: 5}, {key: "", level: 0}, {key: "", level: 0}]});
      assert.equal(await spells.castSpell(thief, spellOf(thief, "Magic Missile")), null);
      assert.deepEqual(warnings, ["None of Izin's classes casts Magic Missile."]);
    });

    test("To Judge applies to spells too", async () => {
      const izinNow = wizard({rollOptions: {audience: "judge", advantage: "normal"}});
      await spells.castSpell(izinNow, spellOf(izinNow, "Shield"));
      assert.equal(spellCard().options.messageMode, "gm");
    });

    test("posting a spell to chat shows its description, unrolled", async () => {
      const izinNow = wizard();
      await spells.postSpell(izinNow, spellOf(izinNow, "Burning Hands"));
      const {formulas, content} = spellCard();
      assert.deepEqual(formulas, []);
      assert.match(content, /<details class="mfa-chat-details" open>/);
      assert.match(content, /<dt>Components<\/dt><dd>V, S<\/dd>/);
      assert.ok(!content.includes("At higher tiers"), "only when cast higher");
    });

    test("the only book a new spell can be written in, for a character who prepares from one", () => {
      const {spellcasting} = wizard().system;
      const {MFA} = config;
      assert.equal(spells.spellbookForNewSpell(spellcasting, MFA, ["book1"]), "book1");
      assert.equal(spells.spellbookForNewSpell(spellcasting, MFA, ["book1", "book2"]), null, "which one is the player's choice");
      assert.equal(spells.spellbookForNewSpell(spellcasting, MFA, []), null);
      const cleric = wizard({classes: [{key: "cleric", level: 5}, {key: "", level: 0}, {key: "", level: 0}]});
      assert.equal(spells.spellbookForNewSpell(cleric.system.spellcasting, MFA, ["book1"]), null, "clerics prepare from the list");
    });

    describe("preparing spells after a good rest", () => {
      /** Planned counts by spell name, as ids. */
      const plannedFor = (character, counts) => Object.fromEntries(Object.entries(counts)
        .map(([name, count]) => [spellOf(character, name).id, count]));

      test("sets each changed spell's count, and posts what changed and how long it took", async () => {
        const izinNow = wizard();
        const plan = await spells.prepareSpells(izinNow, plannedFor(izinNow,
          {"Magic Missile": 0, "Burning Hands": 0, "Sleep": 2, "Scorching Ray": 1, "Fireball": 1}));
        assert.equal(plan.minutes, 120);
        assert.deepEqual(spellOf(izinNow, "Magic Missile").updates, [{"system.prepared": 0}]);
        assert.deepEqual(spellOf(izinNow, "Sleep").updates, [{"system.prepared": 2}]);
        assert.deepEqual(spellOf(izinNow, "Fireball").updates, [], "unchanged, so not updated");
        const {formulas, content, flavor, options} = spellCard();
        assert.deepEqual(formulas, []);
        assert.equal(flavor, "Spell preparation");
        assert.equal(options.messageMode, "public");
        assert.match(content, /<strong>Spells prepared, taking 2 h<\/strong>/);
        assert.match(content, /<strong>Prepared:<\/strong> Sleep ×2, Scorching Ray/);
        assert.match(content, /<strong>Unprepared:<\/strong> Burning Hands, Magic Missile ×2/);
      });

      test("only adding: no Unprepared line; To Judge applies", async () => {
        const izinNow = wizard({rollOptions: {audience: "judge", advantage: "normal"}});
        // Burning Hands' preparation was lost to a bad cast: one is free.
        spellOf(izinNow, "Burning Hands").system.updateSource({prepared: 0});
        await spells.prepareSpells(izinNow, plannedFor(izinNow, {"Misty Step": 2}));
        const {content, options} = spellCard();
        assert.equal(options.messageMode, "gm");
        assert.match(content, /Spells prepared, taking 1 h/);
        assert.ok(!content.includes("Unprepared"));
      });

      test("more than his limits allow is refused", async () => {
        const izinNow = wizard();
        assert.equal(await spells.prepareSpells(izinNow, plannedFor(izinNow, {"Sleep": 1})), null);
        assert.deepEqual(warnings, ["More spells are planned than the character's classes allow."]);
        assert.deepEqual(spellOf(izinNow, "Sleep").updates, []);
        assert.deepEqual(created, []);
      });

      test("no change posts nothing", async () => {
        const izinNow = wizard();
        const plan = await spells.prepareSpells(izinNow, plannedFor(izinNow, {"Magic Missile": 2}));
        assert.equal(plan.changed, false);
        assert.deepEqual(created, []);
      });
    });

    describe("attacks that cast a spell", () => {
      test("cast the spell first, then attack", async () => {
        dice = [12, 7];
        const message = await attacks.rollAttack(wizard(), "izinMissiles0001");
        assert.ok(message);
        assert.equal(created.length, 2, "a spell card, then an attack card");
        assert.deepEqual(created.map(c => c.data.rolls.map(r => r.formula)), [["1d20 + 5"], ["3d4 + 3"]]);
        assert.match(created[1].data.content, /force damage: 3d4 \+ 3 = 10/);
      });

      test("a failed cast is no attack", async () => {
        dice = [6];
        assert.equal(await attacks.rollAttack(wizard(), "izinMissiles0001"), null);
        assert.equal(created.length, 1, "only the spell card");
      });

      test("how to cast it is passed on: Burning Hands at tier 2", async () => {
        dice = [12];
        await attacks.rollAttack(wizard(), "izinBurning00001", {cast: {tier: 2}});
        assert.match(created[0].data.content, /DC 16/);
        assert.match(created[1].data.content, /DC 13 Dexterity/);
      });

      test("a spell the character no longer has is no attack", async () => {
        const forgetful = wizard();
        forgetful.items.delete("izinMagicMissile");
        assert.equal(await attacks.rollAttack(forgetful, "izinMissiles0001"), null);
        assert.deepEqual(warnings, ["Magic Missile casts a spell this character no longer has."]);
        assert.deepEqual(created, []);
      });
    });
  });

  describe("things carried", () => {
    /** Black Dougal with his gear, some of it changed: {name: changes}. */
    function geared(changes={}) {
      const source = structuredClone(dougalWithGear);
      for ( const item of source.items ) Object.assign(item.system, changes[item.name]);
      return makeCharacter(models, source);
    }
    const itemOf = (character, name) => character.items.find(i => i.name === name);

    test("the shortbow uses up an arrow: the first kind with any left, unless told which", async () => {
      const bowman = geared();
      dice = [12];
      await attacks.rollAttack(bowman, "dougalShortbow03");
      assert.deepEqual(itemOf(bowman, "Arrows").updates, [{"system.quantity": 17}]);
      assert.match(created[0].data.content, /Arrows: 17 left/);
      created = [];
      await attacks.rollAttack(bowman, "dougalShortbow03", {ammo: "dougalArrows1000"});
      assert.deepEqual(itemOf(bowman, "Arrows +1").updates, [{"system.quantity": 3}]);
      assert.match(created[0].data.content, /Arrows \+1: 3 left/);
    });

    test("with no arrows left the shortbow is not rolled; the rapier uses nothing", async () => {
      const empty = geared({Arrows: {quantity: 0}, "Arrows +1": {quantity: 0}});
      assert.equal(await attacks.rollAttack(empty, "dougalShortbow03"), null);
      assert.deepEqual(warnings, ["Nothing left for Shortbow: Arrows, Arrows +1."]);
      assert.deepEqual(created, []);
      await attacks.rollAttack(empty, "dougalRapier0001");
      assert.equal(created.length, 1);
      assert.ok(empty.items.every(i => !i.updates.length), "nothing used up");
    });

    test("heavily encumbered: disadvantage on Strength, Dexterity and Constitution rolls only", async () => {
      const laden = geared({Leather: {quantity: 6}});
      assert.equal(laden.system.encumbrance.level, "Heavily Encumbered");
      await checks.rollSave(laden, "dex");
      await checks.rollSave(laden, "int");
      await checks.rollSkill(laden, "stealth");
      assert.deepEqual(posted.map(p => p.formula.split(" ")[0]), ["2d20kl", "1d20", "2d20kl"]);
      assert.match(posted[0].flavor, /Heavily Encumbered/);
      await attacks.rollAttack(laden, "dougalShortbow03");
      assert.equal(created[0].data.rolls[0].formula.split(" ")[0], "2d20kl");
      assert.match(created[0].data.content, /Attack roll · Disadvantage · Heavily Encumbered/);
    });

    test("lighting a torch takes one from the stack and lights his token; putting it out keeps its time", async () => {
      const lit = geared();
      const torch = itemOf(lit, "Torch");
      assert.equal(await inventory.toggleLight(lit, torch), true);
      assert.deepEqual(torch.updates, [{"system.light.lit": true, "system.light.remaining": 60, "system.quantity": 2}]);
      assert.deepEqual(lit.updates.at(-1).prototypeToken.light, {
        color: "#ffad58", alpha: 0.3, animation: {type: "torch", speed: 2, intensity: 2}, bright: 20, dim: 40, angle: 360
      });
      await inventory.toggleLight(lit, torch);
      assert.deepEqual(torch.updates.at(-1), {"system.light.lit": false});
      assert.deepEqual(lit.updates.at(-1).prototypeToken.light, {bright: 0, dim: 0, angle: 360, animation: {type: null}});
    });

    test("a lantern burns a flask of the oil he carries, and is not lit without it", async () => {
      const without = geared({"Lantern, hooded": {location: ""}});
      assert.equal(await inventory.toggleLight(without, itemOf(without, "Lantern, hooded")), false);
      assert.deepEqual(warnings, ["Lantern, hooded cannot be lit: the character carries no Oil (flask)."]);
      assert.deepEqual(without.updates, []);
      const withOil = geared({"Lantern, hooded": {location: ""}, "Oil (flask)": {location: ""}});
      await inventory.toggleLight(withOil, itemOf(withOil, "Lantern, hooded"));
      assert.deepEqual(itemOf(withOil, "Lantern, hooded").updates, [{"system.light.lit": true, "system.light.remaining": 360}]);
      assert.deepEqual(itemOf(withOil, "Oil (flask)").updates, [{"system.quantity": 1}]);
    });
  });

  describe("monsters", () => {
    let monsterDice;
    let monsterSystem;
    let entries;
    let rulesData;
    before(async () => {
      monsterDice = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/monsters.mjs")).href);
      const lib = await import("../tools/lib/monsters.mjs");
      monsterSystem = lib.monsterSystem;
      entries = await lib.loadMonsters();
      rulesData = await (await import("../tools/lib/rules-data.mjs")).loadRulesData();
    });

    /** A monster from the compendium data, as an actor. */
    function monster(name) {
      const system = new models.MonsterData(structuredClone(monsterSystem(entries.find(m => m.name === name), rulesData).system));
      system.prepareDerivedData();
      return {
        name, type: "monster", system, items: new foundry.utils.Collection(), inCombat: false, updates: [],
        async update(data) { this.updates.push(data); }
      };
    }

    test("a goblin's Stealth is its stat block's, with MFA's Dex; a skill it lacks is a plain check", async () => {
      dice = [10, 10];
      const goblin = monster("Goblin");
      await checks.rollSkill(goblin, "stealth");
      await checks.rollSkill(goblin, "athletics");
      assert.deepEqual(posted.map(p => p.formula), ["1d20 + 5", "1d20 - 1"], "Dex 14 is +1, plus the +4 the SRD adds; Str 8 is -1");
      assert.equal(posted[0].messageMode, "gm", "a monster's rolls go to the Judge");
      assert.match(posted[1].flavor, /not proficient$/);
    });

    test("morale: a d20 plus morale against the DC; it holds or breaks", async () => {
      dice = [12, 13];
      const goblin = monster("Goblin");
      const broke = await checks.rollMorale(goblin, {dc: 10});
      const held = await checks.rollMorale(goblin, {dc: 10});
      assert.deepEqual([broke.total, broke.success, held.total, held.success], [9, false, 10, true], "goblins' morale is -3");
      assert.deepEqual(posted.map(p => p.flavor), ["Morale · DC 10 · Failure · breaks", "Morale · DC 10 · Success · holds"]);
    });

    test("a creature that never checks morale does not roll", async () => {
      assert.equal(await checks.rollMorale(monster("Skeleton"), {dc: 10}), null);
      assert.deepEqual(warnings, ["Skeleton never checks morale."]);
      assert.deepEqual(posted, []);
    });

    test("the morale dialog offers the three checks the rules call for", () => {
      assert.deepEqual(monsterDice.moraleChoices(game.i18n).map(c => [c.dc, c.label, c.selected]), [
        [10, "A quarter of the side are casualties (DC 10)", true],
        [12, "Half of the side are casualties (DC 12)", false],
        [15, "The leader has fallen (DC 15)", false]
      ]);
    });

    test("hit points rolled from the hit dice set both current and maximum", async () => {
      dice = [7];
      const spider = monster("Giant Spider");
      assert.equal(await monsterDice.rollHitPoints(spider), 7);
      assert.deepEqual(spider.updates, [{"system.hp.value": 7, "system.hp.max": 7}]);
      assert.deepEqual([posted[0].formula, posted[0].flavor, posted[0].messageMode], ["2d8", "Hit points (2d8)", "gm"]);
    });

    test("an orc's greataxe is rolled with MFA's numbers", async () => {
      dice = [10, 6];
      const orc = monster("Orc");
      await attacks.rollAttack(orc, orc.system.attacks[0].id);
      const {data, options} = created[0];
      assert.deepEqual(data.rolls.map(r => r.formula), ["1d20 + 4", "1d12 + 2"]);
      assert.equal(options.messageMode, "gm");
    });

    test("a spell can be begun only in a combat that has started", async () => {
      const izinNow = makeCharacter(models, izin);
      const missile = izinNow.items.find(i => i.name === "Magic Missile");
      assert.equal(await spells.castSpell(izinNow, missile, {begin: true}), null);
      assert.deepEqual(warnings, ["Magic Missile can be begun only in a combat that has started; Izin is not in one."]);
      assert.deepEqual(created, [], "nothing rolled");
    });
  });
});
