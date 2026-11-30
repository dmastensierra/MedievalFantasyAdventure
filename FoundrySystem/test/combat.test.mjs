/**
 * The order of combat: initiative every round and in groups, spells that take
 * effect their casting time after they are begun, and morale
 * (system/module/rules/combat.mjs, dice/combat.mjs, documents/combat.mjs and
 * the combat tracker's notes).
 *
 * The rules are plain functions. The rest runs against stand-ins for Foundry's
 * Combat, Combatant, Roll and ChatMessage, with the system's real data models
 * for the creatures, so it is skipped when Foundry is not installed.
 */
import {before, beforeEach, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {
  LEADER_FALLEN_DC, castingDue, castingEffect, castingStart, castingUnderway, groupInitiativeModifier, initiativeRolls,
  isCasualty, moraleCheck, sideOf
} from "../system/module/rules/combat.mjs";
import {makeCharacter} from "./helpers/actors.mjs";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

describe("initiative rules", () => {
  test("a group adds its lowest Dexterity modifier only if every member's is above 0", () => {
    assert.equal(groupInitiativeModifier([2, 1, 3]), 1);
    assert.equal(groupInitiativeModifier([2, 0, 3]), 0);
    assert.equal(groupInitiativeModifier([2, -1]), 0);
    assert.equal(groupInitiativeModifier([null, 2]), 0);
    assert.equal(groupInitiativeModifier([]), 0);
  });

  test("one roll for each combatant on their own, one for each group", () => {
    assert.deepEqual(initiativeRolls([
      {id: "izin", modifier: 2, dex: 2},
      {id: "orc1", group: "Orcs", modifier: 0, dex: 0},
      {id: "gob1", group: "Goblins", modifier: 1, dex: 1},
      {id: "orc2", group: "Orcs", modifier: 0, dex: 0},
      {id: "gob2", group: " Goblins ", modifier: 1, dex: 2}
    ]), [
      {ids: ["izin"], group: "", modifier: 2},
      {ids: ["orc1", "orc2"], group: "Orcs", modifier: 0},
      {ids: ["gob1", "gob2"], group: "Goblins", modifier: 1}
    ]);
  });
});

describe("spells cast in combat", () => {
  test("a spell begins at the caster's count, or later in the round if they waited", () => {
    assert.deepEqual(castingStart({round: 2, count: 20}, 17), {round: 2, count: 17}, "said before their turn");
    assert.deepEqual(castingStart({round: 2, count: 9}, 17), {round: 2, count: 9}, "waited until count 9");
    assert.deepEqual(castingStart({round: 2, count: null}, 17), {round: 2, count: 17});
    assert.equal(castingStart({round: 2, count: 12}, null), null, "no initiative yet");
  });

  test("it takes effect its casting time later; below 0 it carries into the next round from 20", () => {
    assert.deepEqual(castingEffect({round: 1, count: 17}, 5), {round: 1, count: 12}, "12-encounters-and-combat.md");
    assert.deepEqual(castingEffect({round: 1, count: 16}, 5), {round: 1, count: 11}, "14-magic.md");
    assert.deepEqual(castingEffect({round: 1, count: 4}, 8), {round: 2, count: 16}, "4 - 8 = -4; 20 - 4 = 16");
    assert.deepEqual(castingEffect({round: 1, count: 5}, 5), {round: 1, count: 0});
    assert.deepEqual(castingEffect({round: 1, count: 3}, 30), {round: 3, count: 13});
  });

  test("it takes effect just after its count: those on the count act first", () => {
    const effect = {round: 1, count: 12};
    assert.equal(castingDue(effect, {round: 1, count: 13}), false);
    assert.equal(castingDue(effect, {round: 1, count: 12}), false);
    assert.equal(castingDue(effect, {round: 1, count: 11}), true);
    assert.equal(castingDue(effect, {round: 1, count: null}), true, "the end of the round");
    assert.equal(castingDue(effect, {round: 2, count: 20}), true);
    assert.equal(castingDue({round: 2, count: 16}, {round: 1, count: null}), false, "not until next round");
  });

  test("damage counts against a casting only once it has begun", () => {
    const start = {round: 2, count: 12};
    assert.equal(castingUnderway(start, {round: 2, count: 15}), false);
    assert.equal(castingUnderway(start, {round: 2, count: 12}), true);
    assert.equal(castingUnderway(start, {round: 3, count: 20}), true);
    assert.equal(castingUnderway(start, {round: 1, count: 3}), false);
  });
});

describe("morale rules", () => {
  test("a casualty is down, defeated, or incapacitated", () => {
    assert.equal(isCasualty({hp: 5}), false);
    assert.equal(isCasualty({hp: 0}), true);
    assert.equal(isCasualty({hp: 5, defeated: true}), true);
    assert.equal(isCasualty({hp: 5, statuses: new Set(["paralysis"])}), true);
    assert.equal(isCasualty({hp: 5, statuses: ["prone", "restrain"]}), false, "restrained is the Judge's call");
  });

  test("sides by disposition; secret tokens are hostile", () => {
    assert.deepEqual([1, 0, -1, -2].map(sideOf), ["friendly", "neutral", "hostile", "hostile"]);
  });

  test("a quarter down is DC 10, half DC 12, the leader fallen DC 15, each once", () => {
    const side = (down, {leaderDown=false}={}) => Array.from({length: 8}, (_, i) => ({casualty: i < down || (leaderDown && i === 7), leader: i === 7}));
    assert.equal(moraleCheck(side(1)), null);
    const quarter = moraleCheck(side(2));
    assert.deepEqual([quarter.dc, quarter.reasons, quarter.casualties, quarter.total, quarter.made], [10, ["quarter"], 2, 8, {quarter: true}]);
    assert.equal(moraleCheck(side(3), quarter.made), null, "the quarter check is made once");
    assert.deepEqual(moraleCheck(side(4), quarter.made).reasons, ["half"]);
    const both = moraleCheck(side(4));
    assert.deepEqual([both.dc, both.reasons], [12, ["quarter", "half"]], "two at once are one check at the higher DC");
    const leader = moraleCheck(side(0, {leaderDown: true}));
    assert.deepEqual([leader.dc, leader.reasons], [LEADER_FALLEN_DC, ["leader"]]);
    assert.equal(moraleCheck([]), null);
  });
});

/** Natural d20 results the next rolls will get, in order. */
let dice = [];
/** Messages created, warnings shown. */
let created = [];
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
    this.dice = [{results: [{result: natural, active: true}]}];
    return this;
  }
}

describe("combat in Foundry", {skip}, () => {
  let combatDice;
  let rules;
  let models;
  let monsterSystem;
  let loadMonsters;
  let monsters;
  let izinFixture;
  let combatantNotes;
  let MFACombatTracker;
  let spells;
  let MFACombat;

  before(async () => {
    await import(pathToFileURL(COMMON).href);
    const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));
    const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;
    const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, name) => data[name]);
    globalThis.game = {i18n: {localize, format}, user: {isGM: true}, combats: []};
    globalThis.Roll = ScriptedRoll;
    globalThis.ChatMessage = {
      getSpeaker: ({actor}) => ({alias: actor?.name}),
      create: async (data, options) => { created.push({data, options}); return data; }
    };
    globalThis.ui = {notifications: {warn: message => warnings.push(message)}};
    globalThis.CONFIG = {sounds: {dice: "sounds/dice.wav"}};
    globalThis.Hooks = {callAll: () => {}};

    const Handlebars = createRequire(path.join(FOUNDRY_APP, "package.json"))("handlebars");
    Handlebars.registerHelper("localize", key => localize(key));
    // Stand-ins for the browser-only classes the combat code extends.
    class Combat {
      async update(data, options) { this.updates.push({data, options}); }
      async updateEmbeddedDocuments(type, updates, options) { this.embedded.push({type, updates, options}); }
      getTimeDelta() { return 6; }
      _sortCombatants(a, b) { return (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity); }
    }
    foundry.documents = {Combat};
    foundry.applications = {
      handlebars: {renderTemplate: async (template, context) => {
        const source = await readFile(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length)), "utf8");
        return Handlebars.compile(source, {strict: true})(context);
      }},
      api: {DialogV2: class {}},
      sidebar: {tabs: {CombatTracker: class { _getEntryContextOptions() { return []; } }}}
    };

    combatDice = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/combat.mjs")).href);
    ({combatantNotes, default: MFACombatTracker} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/sheets/combat-tracker.mjs")).href));
    spells = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/dice/spells.mjs")).href);
    ({default: MFACombat} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/documents/combat.mjs")).href));
    models = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href);
    ({monsterSystem, loadMonsters} = await import("../tools/lib/monsters.mjs"));
    rules = await (await import("../tools/lib/rules-data.mjs")).loadRulesData();
    monsters = await loadMonsters();
    izinFixture = JSON.parse(await readFile(new URL("./fixtures/izin.json", import.meta.url), "utf8"));
  });

  beforeEach(() => {
    dice = [];
    created = [];
    warnings = [];
  });

  /** Flags as Foundry keeps them: getFlag, setFlag (dotted keys too) and unsetFlag. */
  const flagged = (flags={}) => ({
    flags: {mfa: flags},
    getFlag(scope, key) { return foundry.utils.getProperty(this.flags, `${scope}.${key}`); },
    async setFlag(scope, key, value) { foundry.utils.setProperty(this.flags, `${scope}.${key}`, value); },
    async unsetFlag(scope, key) { delete this.flags[scope][key]; }
  });

  /** A monster from the compendium data, as an actor. */
  function monster(name, id) {
    const system = new models.MonsterData(structuredClone(monsterSystem(monsters.find(m => m.name === name), rules).system));
    system.prepareDerivedData();
    return {id, name, type: "monster", system, statuses: new Set(), uuid: `Actor.${id}`, isOwner: true,
      prototypeToken: {disposition: -1}, items: new foundry.utils.Collection()};
  }

  /** Izin, the test wizard, as an actor. */
  function izin() {
    const actor = makeCharacter(models, izinFixture);
    return Object.assign(actor, {type: "character", statuses: new Set(), uuid: "Actor.izin", isOwner: true});
  }

  /**
   * A combat on its round and turn, with combatants: {id, actor, initiative,
   * disposition, flags, hidden, defeated}.
   */
  function combatOf(entries, {round=1, turn=0, kind=null}={}) {
    const combat = Object.assign(kind ? new kind() : {}, flagged(), {
      id: "combat0000000001", round, turn, started: true, updates: [], embedded: [],
      settings: {skipDefeated: false},
      getCombatantsByActor(actor) { return this.combatants.filter(c => c.actor === actor); }
    });
    // The combatant whose turn it is, in initiative order.
    Object.defineProperty(combat, "combatant", {
      get() { return [...this.combatants].sort((a, b) => (b.initiative ?? -99) - (a.initiative ?? -99))[this.turn]; }
    });
    const combatants = entries.map(({id, actor, initiative=null, disposition=-1, flags={}, hidden=false, defeated=false}) => [id,
      Object.assign(flagged(flags), {
        id, name: actor.name, actor, actorId: actor.id, initiative, hidden, isDefeated: defeated, isOwner: true, combat,
        token: {disposition},
        getInitiativeRoll() { return new Roll(`1d20 + ${actor.system.initiative.total}`); },
        updateSource(data) { Object.assign(this, data); },
        toObject() { return {_id: this.id, initiative: this.initiative, flags: this.flags}; }
      })
    ]);
    combat.combatants = new foundry.utils.Collection(combatants);
    combat.combatants.toObject = () => combat.combatants.map(c => c.toObject());
    game.combat = combat;
    game.combats = [combat];
    return combat;
  }

  /** The text of a created message, tags removed. */
  const text = message => message.data.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    .replaceAll("&#x27;", "'").replaceAll("&amp;", "&");

  describe("initiative", () => {
    test("each rolls on their own, and a group once for all of them", async () => {
      const combat = combatOf([
        {id: "izin", actor: izin(), disposition: 1},
        {id: "orc1", actor: monster("Orc", "orc"), flags: {group: "Orcs"}},
        {id: "orc2", actor: monster("Orc", "orc"), flags: {group: "Orcs"}}
      ]);
      dice = [14, 9];
      const {updates, results} = await combatDice.evaluateInitiative(combat, ["izin", "orc1", "orc2"]);
      assert.deepEqual(results.map(r => [r.ids, r.group, r.roll.formula]),
        [[["izin"], "", "1d20 + 1"], [["orc1", "orc2"], "Orcs", "1d20 + 0"]], "orcs' Dex 12 is +0 in MFA");
      assert.deepEqual(updates, [{_id: "izin", initiative: 15}, {_id: "orc1", initiative: 9}, {_id: "orc2", initiative: 9}]);
    });

    test("one joining a group that has rolled takes its count; rolling one member rolls them all", async () => {
      const combat = combatOf([
        {id: "orc1", actor: monster("Orc", "orc"), initiative: 11, flags: {group: "Orcs"}},
        {id: "orc3", actor: monster("Orc", "orc"), flags: {group: "Orcs"}},
        {id: "gob1", actor: monster("Goblin", "gob"), flags: {group: "Goblins"}},
        {id: "gob2", actor: monster("Goblin", "gob"), flags: {group: "Goblins"}}
      ]);
      dice = [7];
      const {updates, results} = await combatDice.evaluateInitiative(combat, ["orc3", "gob1"]);
      assert.deepEqual(updates, [{_id: "orc3", initiative: 11}, {_id: "gob1", initiative: 8}, {_id: "gob2", initiative: 8}]);
      assert.equal(results[0].roll.formula, "1d20 + 1", "goblins' Dex 14 is +1 for every one of them");
    });

    test("posted as one card, highest first, with hidden combatants on a card for the Judge", async () => {
      const combat = combatOf([
        {id: "izin", actor: izin()},
        {id: "orc1", actor: monster("Orc", "orc"), flags: {group: "Orcs"}},
        {id: "orc2", actor: monster("Orc", "orc"), flags: {group: "Orcs"}},
        {id: "ghost", actor: monster("Ghost", "ghost"), hidden: true}
      ]);
      dice = [3, 15, 12];
      const {results} = await combatDice.evaluateInitiative(combat, ["izin", "orc1", "orc2", "ghost"]);
      await combatDice.postInitiative(combat, results, {round: 2});
      assert.equal(created.length, 2);
      assert.equal(text(created[0]), "Round 2: initiative 15 Orcs (Orc, Orc) 1d20 + 0 4 Izin 1d20 + 1");
      assert.equal(created[0].options.messageMode, "public");
      assert.deepEqual([created[1].options.messageMode, text(created[1])], ["gm", "Round 2: initiative 13 Ghost 1d20 + 1"]);
      assert.equal(created[0].data.rolls.length, 2, "the dice go with the card");
    });

    test("a new round: everyone rolls again, and the round starts with the highest, in one update", async () => {
      const combat = combatOf([
        {id: "izin", actor: izin(), initiative: 20},
        {id: "orc1", actor: monster("Orc", "orc"), initiative: 5}
      ], {round: 3, turn: 1, kind: MFACombat});
      dice = [2, 18];
      await combat.nextRound();
      const [{data, options}] = combat.updates;
      assert.deepEqual([data.round, data.turn, data["flags.mfa.initiativeRound"]], [4, 0, 4]);
      assert.deepEqual(data.combatants.map(c => [c._id, c.initiative]), [["izin", 3], ["orc1", 18]]);
      assert.equal(options.direction, 1);
      assert.equal(text(created.at(-1)), "Round 4: initiative 18 Orc 1d20 + 0 3 Izin 1d20 + 1");
    });
  });

  describe("casting", () => {
    /** Izin, at count 17, casting Sleep (casting time 3), in round 1. */
    function casting({initiative=17, turnCount=null}={}) {
      const actor = izin();
      const entries = [{id: "izin", actor, initiative, disposition: 1}, {id: "orc1", actor: monster("Orc", "orc"), initiative: turnCount ?? 20}];
      const combat = combatOf(entries, {turn: 0});
      return {combat, actor, combatant: combat.combatants.get("izin"), sleep: actor.items.find(i => i.name === "Sleep")};
    }

    test("begun at the caster's count, it takes effect its casting time later; the card says when", async () => {
      const {combat, combatant, sleep} = casting();
      const begun = await combatDice.beginCasting(combatant, {name: "Sleep", time: sleep.system.segments, spellId: sleep.id, options: {tier: 1}});
      assert.deepEqual([begun.start, begun.effect], [{round: 1, count: 17}, {round: 1, count: 17 - sleep.system.segments}]);
      assert.deepEqual(combatDice.castingOf(combatant).spellId, sleep.id);
      assert.equal(text(created[0]), `Izin begins casting Sleep: it takes effect after count ${17 - sleep.system.segments}.`);
      assert.equal(combatDice.castingPreview(combatant.actor, 8), "after count 9");
      assert.equal(combatDice.castingPreview(combatant.actor, 20), "after count 17 next round");
      assert.equal(combat.round, 1);
    });

    test("without initiative there is nothing to count from", async () => {
      const {combatant} = casting({initiative: null});
      assert.equal(await combatDice.beginCasting(combatant, {name: "Sleep", time: 3}), null);
      assert.deepEqual(warnings, ["Izin must roll initiative before beginning a spell."]);
    });

    test("it takes effect after its count: a card with the casting check, at disadvantage if hurt meanwhile", async () => {
      // Izin says he will cast at his count, 12, while the orc's turn at 20 is on.
      const {combat, combatant, sleep} = casting({initiative: 12});
      await combatDice.beginCasting(combatant, {name: "Sleep", time: 5, spellId: sleep.id, options: {tier: 1}});
      created = [];
      await combatDice.noteDamageWhileCasting(combatant.actor);
      assert.equal(combatDice.castingOf(combatant).damaged, false, "hurt at 20, before his count came round: no matter");
      combat.turn = 1;
      await combatDice.noteDamageWhileCasting(combatant.actor);
      assert.equal(combatDice.castingOf(combatant).damaged, true, "hurt at 12, while casting");
      assert.equal(await combatDice.resolveCastings(combat, {round: 1, count: 7}), 0, "those on count 7 act first");
      assert.equal(await combatDice.resolveCastings(combat, {round: 1, count: 6}), 1);
      assert.equal(combatDice.castingOf(combatant), null, "cleared");
      assert.equal(text(created[0]), "Izin's Sleep takes effect. Izin was hurt while casting: the casting check is at disadvantage. Roll the casting check");
      assert.deepEqual(created[0].data.flags.mfa.casting.options, {tier: 1});
      assert.equal(created[0].data.flags.mfa.casting.actorUuid, "Actor.izin");
    });

    test("a monster's spell, named in the tracker, just takes effect", async () => {
      const mage = monster("Mage", "mage");
      const combat = combatOf([{id: "mage", actor: mage, initiative: 4}]);
      await combatDice.beginCasting(combat.combatants.get("mage"), {name: "Fireball", time: 8});
      assert.equal(text(created[0]), "Mage begins casting Fireball: it takes effect after count 16 next round.");
      assert.equal(created[0].options.messageMode, "gm", "a monster's rolls go to the Judge");
      assert.equal(await combatDice.resolveCastings(combat, {round: 1, count: null}), 0, "not this round");
      assert.equal(await combatDice.resolveCastings(combat, {round: 2, count: 15}), 1);
      assert.equal(text(created[1]), "Mage's Fireball takes effect.", "no casting check button");
    });

    test("in combat the cast dialog offers to begin the spell, and then does not ask about damage", async () => {
      // Izin, at 12, during the orc's turn at 20: Magic Missile (casting time 3) would take effect after 9.
      const {combat, actor} = casting({initiative: 12});
      const missile = actor.items.find(i => i.name === "Magic Missile");
      let content = "";
      let answer = null;
      foundry.applications.api.DialogV2.input = async options => {
        content = options.content;
        return answer;
      };
      const cast = (data, spell=missile) => {
        answer = data;
        return spells.promptCastSpell(actor, spell);
      };
      game.combat = combat;
      try {
        await cast(null);
        assert.match(content, /name="begin" checked> Begin casting now: it takes effect after count 9/);
        assert.ok(content.includes('<p class="hint mfa-cast-later">Damage taken before then is noted as it happens'));
        assert.ok(content.includes('<label class="checkbox mfa-cast-now"><input type="checkbox" name="damaged">'),
          "the stylesheet hides it while Begin is ticked");
        const asked = {tier: 1, ritual: false, melee: false, armored: false};
        assert.deepEqual(await cast({tier: "1", begin: "on", damaged: "on"}), {...asked, damaged: false, begin: true},
          "a box ticked before Begin does not count");
        assert.deepEqual(await cast({tier: "1", damaged: "on"}), {...asked, damaged: true, begin: false}, "cast at once: as asked");
        assert.deepEqual(spells.quickCast(actor, missile), {begin: true}, "Shift-click begins it");
        assert.deepEqual(spells.quickCast(actor, actor.items.find(i => i.name === "Detect Magic")), {},
          "a ritual read from the book is cast at once");
      }
      finally {
        game.combat = undefined;
      }
      assert.deepEqual(spells.quickCast(actor, missile), {}, "outside combat it is cast at once");
    });

    test("the card's casting check is at disadvantage if the caster was hurt; it rolls the attack line if there is one", async () => {
      const {actor, sleep} = casting();
      const calls = [];
      actor.castSpell = async (id, options) => calls.push(["cast", id, options]);
      actor.rollAttack = async (id, options) => calls.push(["attack", id, options]);
      globalThis.fromUuid = async uuid => (uuid === actor.uuid ? actor : null);
      const click = async casting => {
        let handler = null;
        const button = {addEventListener: (type, listener) => { handler = listener; }};
        combatDice.activateCombatCard({flags: {mfa: {casting: {actorUuid: actor.uuid, ...casting}}}},
          {querySelector: selector => (selector === "[data-mfa-complete-cast]" ? button : null)});
        await handler({preventDefault() {}});
        return button.disabled;
      };
      assert.equal(await click({spellId: sleep.id, attackId: "", options: {tier: 1, armored: false}, damaged: true}), true,
        "the button is used once");
      await click({spellId: sleep.id, attackId: "sleepAttack", options: {tier: 2, armored: false}, damaged: false});
      assert.deepEqual(calls, [
        ["cast", sleep.id, {tier: 1, armored: false, damaged: true}],
        ["attack", "sleepAttack", {cast: {tier: 2, armored: false, damaged: false}}]
      ]);
    });

    test("the Judge can mark a caster hurt, or not, from the tracker", async () => {
      const {combat, combatant, sleep} = casting();
      await combatDice.beginCasting(combatant, {name: "Sleep", time: 3, spellId: sleep.id});
      const entries = Object.assign(new MFACombatTracker(), {viewed: combat})._getEntryContextOptions();
      const entry = label => entries.find(e => e.label === `MFA.Casting.${label}`);
      const li = {dataset: {combatantId: "izin"}};
      assert.deepEqual([entry("MarkHurt").visible(li), entry("MarkUnhurt").visible(li)], [true, false]);
      await entry("MarkHurt").onClick({}, li);
      assert.equal(combatDice.castingOf(combatant).damaged, true);
      assert.deepEqual([entry("MarkHurt").visible(li), entry("MarkUnhurt").visible(li)], [false, true]);
      await entry("MarkUnhurt").onClick({}, li);
      assert.equal(combatDice.castingOf(combatant).damaged, false);
      game.user.isGM = false;
      try {
        assert.deepEqual([entry("MarkHurt").visible(li), entry("MarkUnhurt").visible(li)], [false, false], "the Judge's call");
      }
      finally {
        game.user.isGM = true;
      }
    });
  });

  describe("morale", () => {
    /** Four goblins against Izin; the last goblin leads. */
    function skirmish({down=0, leaderDown=false}={}) {
      const goblins = Array.from({length: 4}, (_, i) => {
        const actor = monster("Goblin", `gob${i}`);
        if ( (i < down) || (leaderDown && i === 3) ) actor.system.hp.value = 0;
        return {id: `gob${i}`, actor, flags: {leader: i === 3}};
      });
      return combatOf([{id: "izin", actor: izin(), disposition: 1}, ...goblins]);
    }

    test("a side a quarter down is called on to check, once; the Judge gets the card", async () => {
      const combat = skirmish({down: 1});
      assert.deepEqual(await combatDice.callForMorale(combat), ["hostile"], "player characters never check morale");
      assert.equal(text(created[0]), "Morale check: the hostile side, DC 10 1 of 4 are casualties: a quarter or more. Roll morale for them");
      assert.deepEqual([created[0].options.messageMode, created[0].data.flags.mfa.morale], ["gm", {combatId: combat.id, side: "hostile", dc: 10}]);
      assert.deepEqual(await combatDice.callForMorale(combat), [], "made once");
    });

    test("the leader falling is DC 15", async () => {
      const combat = skirmish({leaderDown: true});
      await combatDice.callForMorale(combat);
      assert.match(text(created[0]), /DC 15 1 of 4 are casualties: a quarter or more\. Its leader has fallen\./,
        "his fall is also the first casualty: one check, at the higher DC");
    });

    test("a side that never checks morale is not called on", async () => {
      const bones = Array.from({length: 2}, (_, i) => ({id: `sk${i}`, actor: monster("Skeleton", `sk${i}`)}));
      bones[0].actor.system.hp.value = 0;
      assert.deepEqual(await combatDice.callForMorale(combatOf(bones)), []);
    });

    test("rolling for a side: each still standing rolls d20 + morale; who holds and who breaks", async () => {
      const combat = skirmish({down: 1});
      dice = [15, 5, 13];
      const results = await combatDice.rollSideMorale(combat, "hostile", 10);
      assert.deepEqual(results.map(r => [r.total, r.holds]), [[12, true], [2, false], [10, true]], "goblins' morale is -3");
      assert.equal(text(created[0]), "Morale DC 10: the hostile side 12 Goblin: holds 2 Goblin: breaks 10 Goblin: holds");
      assert.equal(created[0].options.messageMode, "gm");
    });
  });

  test("the tracker shows a combatant's group, its leader to the Judge, and the spell it casts to those who may know", () => {
    const i18n = game.i18n;
    const combat = combatOf([{id: "mage", actor: monster("Mage", "mage"), initiative: 12,
      flags: {group: "Cult", leader: true, casting: {name: "Fireball", effect: {round: 1, count: 4}, damaged: true}}}]);
    const mage = combat.combatants.get("mage");
    assert.deepEqual(combatantNotes(mage, {isGM: true}, i18n).map(n => n.text), ["Cult", "Leader", "Fireball → 4 · hurt"]);
    mage.isOwner = false;
    assert.deepEqual(combatantNotes(mage, {isGM: false}, i18n).map(n => n.text), ["Cult", "casting"]);
    mage.flags.mfa.casting.effect.round = 2;
    assert.equal(combatantNotes(mage, {isGM: true}, i18n).at(-1).text, "Fireball → 4, round 2 · hurt");
  });
});
