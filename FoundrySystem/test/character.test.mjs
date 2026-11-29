/**
 * Character calculations (system/module/rules/character.mjs) against the
 * real rules data.
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {classSkillLevel, deriveCharacter, expertiseClassLevel, activeClasses} from "../system/module/rules/character.mjs";

const rules = await loadRulesData();
const dougal = JSON.parse(await readFile(new URL("./fixtures/black-dougal.json", import.meta.url), "utf8")).system;

/** A character's system data: Black Dougal with some fields replaced. */
const character = (changes={}) => ({...structuredClone(dougal), ...changes});

/** A skill row as the sheet stores it. */
const row = (key, {classSkill=false, expertise=false}={}) => ({key, classSkill, expertise});

/** The totals for one skill row, by ability. */
const totals = derivedRow => Object.fromEntries(derivedRow.values.map(v => [v.ability, v.total]));

describe("Black Dougal matches the Core tab mockup", () => {
  const d = deriveCharacter(dougal, rules);

  test("level 5 thief, proficiency +3", () => {
    assert.equal(d.level, 5);
    assert.equal(d.proficiency, 3);
  });

  test("ability modifiers", () => {
    assert.deepEqual(Object.fromEntries(Object.entries(d.abilities).map(([k, a]) => [k, a.mod])),
      {str: 0, dex: 3, con: 0, int: 2, wis: 0, cha: 2});
  });

  test("saving throws use total level", () => {
    // The mockup shows Dex 5 and Int 4; it was drawn before saves were settled on total level.
    assert.deepEqual(Object.fromEntries(Object.entries(d.abilities).map(([k, a]) => [k, a.save])),
      {str: 0, dex: 6, con: 0, int: 5, wis: 0, cha: 2});
  });

  test("skill rows", () => {
    const shown = rows => rows.filter(r => r.name).map(r => [r.name, totals(r)]);
    assert.deepEqual(shown(d.skills.core), [
      ["Acrobatics", {dex: 8}],
      ["Appraisal", {int: 5, cha: 5}],
      ["Stealth", {dex: 8}],
      ["Climbing", {str: 3}],
      ["Traps", {dex: 6, int: 5}],
      ["Lock Picking", {dex: 6, int: 5}]
    ]);
    assert.deepEqual(shown(d.skills.ancillary), [["Cobbler", {dex: 6, int: 5}]]);
  });

  test("blank skill rows stay blank, one for one with the sheet", () => {
    assert.equal(d.skills.core.length, dougal.skills.core.length);
    assert.deepEqual(d.skills.core.at(-1), {name: null, category: null, bonus: null, values: []});
  });

  test("initiative, combat speed and movement speed", () => {
    assert.equal(d.initiative.total, 3);
    assert.deepEqual(d.speed, {combat: 30, movement: 120});
  });

  test("a thief casts no spells", () => {
    assert.deepEqual(d.spellcasting, []);
  });
});

describe("multiclass proficiency", () => {
  // Fighter 3 / Ranger 2: both list Athletics; only the ranger lists Survival.
  const classes = [{key: "fighter", level: 3}, {key: "ranger", level: 2}, {key: "", level: 0}];
  const active = activeClasses(classes, rules);

  test("a class skill on several classes' lists adds their levels together", () => {
    assert.equal(classSkillLevel("athletics", active), 5);
    assert.equal(classSkillLevel("survival", active), 2);
  });

  test("a skill marked as a class skill that no class lists uses the highest class level", () => {
    assert.equal(classSkillLevel("forgery", active), 3);
  });

  test("expertise uses the level of the class it came from", () => {
    assert.equal(expertiseClassLevel("survival", active), 2);
  });

  test("expertise is never below proficiency for total level", () => {
    // Expertise at ranger level 2 is +3; proficiency at total level 5 is +3 as well.
    // Push total level to 9 with a thief: proficiency +4 beats expertise +3.
    const c = character({
      classes: [{key: "ranger", level: 2}, {key: "thief", level: 7}, {key: "", level: 0}],
      skills: {core: [row("survival", {classSkill: true, expertise: true})], ancillary: []}
    });
    assert.equal(deriveCharacter(c, rules).skills.core[0].bonus, 4);
  });

  test("general skills use total level; class skills use only the listing classes", () => {
    const c = character({
      classes,
      skills: {core: [row("survival"), row("survival", {classSkill: true})], ancillary: []}
    });
    const [general, classSkill] = deriveCharacter(c, rules).skills.core;
    assert.equal(general.bonus, 3, "total level 5");
    assert.equal(classSkill.bonus, 2, "ranger level 2");
  });

  test("ancillary skills ignore expertise", () => {
    const c = character({skills: {core: [], ancillary: [row("cobbler", {expertise: true})]}});
    assert.equal(deriveCharacter(c, rules).skills.ancillary[0].bonus, 3);
  });
});

describe("attacks and global modifiers", () => {
  test("Black Dougal's attack lines", () => {
    const d = deriveCharacter(dougal, rules);
    assert.deepEqual(d.attacks.map(a => `${a.toHit.label} ${a.damage.map(x => x.label).join(" + ")}`),
      ["+6 1d8+3", "+6 1d6+3"]);
  });

  test("AC modifiers add to the base armor class", () => {
    const modifiers = [
      {active: true, target: "ac", value: "+1", name: "Ring", type: ""},
      {active: true, target: "ac", value: "+2", name: "Shield of faith", type: ""},
      {active: false, target: "ac", value: "+5", name: "Not today", type: ""}
    ];
    assert.equal(deriveCharacter(character({modifiers}), rules).ac.total, 13 + 3);
  });

  test("active modifiers that cannot be read are listed", () => {
    const modifiers = [
      {active: true, target: "attack", value: "+1", name: "", type: ""},
      {active: true, target: "attack", value: "lots", name: "", type: ""}
    ];
    assert.deepEqual(deriveCharacter(character({modifiers}), rules).invalidModifiers, [1]);
  });
});

describe("ability checks", () => {
  test("are the modifier for most characters", () => {
    const d = deriveCharacter(dougal, rules);
    assert.deepEqual(Object.fromEntries(Object.entries(d.abilities).map(([k, a]) => [k, a.check])),
      {str: 0, dex: 3, con: 0, int: 2, wis: 0, cha: 2});
  });

  test("add half proficiency, rounded down, for a bard (Jack of All Trades)", () => {
    // Bard 5 / thief 0: proficiency +3, so +1.
    const d = deriveCharacter(character({classes: [{key: "bard", level: 5}]}), rules);
    assert.equal(d.abilities.dex.check, 3 + 1);
    assert.equal(d.abilities.dex.save, 6, "saves are unchanged");
  });
});

describe("exhaustion", () => {
  const d = deriveCharacter(character({exhaustion: 2}), rules);

  test("costs 2 per level on skill checks, ability checks and saving throws", () => {
    assert.equal(d.abilities.dex.save, 6 - 4);
    assert.equal(d.abilities.dex.check, 3 - 4);
    assert.deepEqual(totals(d.skills.core[0]), {dex: 8 - 4});
  });

  test("costs 5 feet of speed per level, never below zero", () => {
    assert.deepEqual(d.speed, {combat: 20, movement: 80});
    assert.equal(deriveCharacter(character({exhaustion: 6, race: "dwarf"}), rules).speed.combat, 0);
  });

  test("costs 2 per level on initiative too", () => {
    assert.equal(d.initiative.total, 3 - 4);
  });

  test("costs 2 per level on attack rolls, not on damage", () => {
    const tired = deriveCharacter({...dougal, exhaustion: 2}, rules);
    assert.deepEqual(tired.attacks.map(a => `${a.toHit.label} ${a.damage.map(x => x.label).join(" + ")}`),
      ["+2 1d8+3", "+2 1d6+3"]);
  });
});

describe("speed", () => {
  test("comes from the race, plus any bonus", () => {
    assert.equal(deriveCharacter(character({race: "sylvan-elf"}), rules).speed.combat, 35);
    assert.equal(deriveCharacter(character({race: "dwarf", speed: {bonus: 10}}), rules).speed.combat, 35);
  });

  test("is zero until a race is chosen", () => {
    assert.equal(deriveCharacter(character({race: ""}), rules).speed.combat, 0);
  });
});

describe("spellcasting", () => {
  test("a level 5 wizard: tier 3, six spells, four cantrips, Int plus wizard proficiency", () => {
    const d = deriveCharacter(character({classes: [{key: "wizard", level: 5}]}), rules);
    assert.deepEqual(d.spellcasting, [{
      class: "wizard", level: 5, maxTier: 3, prepared: 6, cantrips: 4,
      lists: [{list: "Arcane", ability: "int", mod: 2, bonus: 5, saveDc: 8 + 3 + 2}]
    }]);
  });

  test("proficiency comes from the casting class's level, not total level", () => {
    const d = deriveCharacter(character({classes: [{key: "thief", level: 8}, {key: "cleric", level: 1}]}), rules);
    assert.equal(d.proficiency, 4, "total level 9");
    assert.deepEqual(d.spellcasting[0].lists, [{list: "Divine", ability: "wis", mod: 0, bonus: 2, saveDc: 8 + 2}]);
  });

  test("a bard casts from two lists with their own abilities; unsettled limits stay unset", () => {
    const [bard] = deriveCharacter(character({classes: [{key: "bard", level: 3}]}), rules).spellcasting;
    assert.deepEqual(bard.lists.map(l => [l.list, l.ability]), [["Arcane", "int"], ["Primal", "wis"]]);
    assert.equal(bard.prepared, null);
  });
});

describe("incomplete characters", () => {
  test("a new character with no class, race or skills", () => {
    const d = deriveCharacter({
      classes: [{key: "", level: 0}],
      abilities: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(k => [k, {value: 10, saveProficient: true}])),
      skills: {core: [row("")], ancillary: []}
    }, rules);
    assert.equal(d.level, 0);
    assert.equal(d.abilities.str.save, 0, "no levels, no proficiency");
    assert.equal(d.skills.core[0].name, null);
    assert.equal(d.speed.combat, 0);
  });

  test("keys the rules data no longer has are ignored", () => {
    const d = deriveCharacter(character({classes: [{key: "monk", level: 4}, {key: "thief", level: 5}]}), rules);
    assert.equal(d.level, 5);
  });
});
