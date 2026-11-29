/**
 * Attack and global modifier rules (system/module/rules/attacks.mjs).
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {
  attackFromWeapon, attackProficiency, criticalFormula, deriveAttack, formulaFrom, parseModifier, saveDcSources,
  sumModifiers
} from "../system/module/rules/attacks.mjs";

const rules = await loadRulesData();
const weapon = name => rules.equipment.weapons.find(w => w.name === name);

/** Black Dougal's ability modifiers. */
const dougal = {str: {mod: 0}, dex: {mod: 3}, con: {mod: 0}, int: {mod: 2}, wis: {mod: 0}, cha: {mod: 2}};

/** An attack line as stored, with some fields replaced. */
function attack(changes={}) {
  return foundryMerge({
    name: "Rapier", range: "Melee",
    toHit: {enabled: true, ability: "dex", proficiency: "proficient", bonus: 0, critical: 20},
    damage: {enabled: true, formula: "1d8", ability: "dex", bonus: 0, type: "piercing"},
    damage2: {enabled: false, formula: "", ability: "", bonus: 0, type: ""},
    save: {enabled: false, ability: "dex", dcSource: "fixed", dc: 10, effect: ""},
    description: ""
  }, changes);
}
function foundryMerge(base, changes) {
  const out = structuredClone(base);
  for ( const [k, v] of Object.entries(changes) ) out[k] = (v && typeof v === "object") ? {...out[k], ...v} : v;
  return out;
}

const noModifiers = sumModifiers([]);
const thief5 = {abilities: dougal, totalLevel: 5, highestClassLevel: 5, table: rules.proficiency, modifiers: noModifiers, saveDcs: {}};

describe("modifiers", () => {
  test("are read as a number plus dice", () => {
    assert.deepEqual(parseModifier("+2"), {number: 2, dice: [], valid: true, empty: false});
    assert.deepEqual(parseModifier("-1"), {number: -1, dice: [], valid: true, empty: false});
    assert.deepEqual(parseModifier("1d4"), {number: 0, dice: ["+1d4"], valid: true, empty: false});
    assert.deepEqual(parseModifier("d6"), {number: 0, dice: ["+1d6"], valid: true, empty: false});
    assert.deepEqual(parseModifier("2d6 - 1"), {number: -1, dice: ["+2d6"], valid: true, empty: false});
    assert.equal(parseModifier("").empty, true);
    assert.equal(parseModifier("abc").valid, false);
    assert.equal(parseModifier("1d4+").valid, false);
  });

  test("active ones add up by what they modify", () => {
    const sum = sumModifiers([
      {active: true, target: "attack", value: "+1d4", name: "Bless", type: ""},
      {active: true, target: "attack", value: "+1", name: "Magic", type: ""},
      {active: true, target: "damage", value: "+2", name: "Rage", type: ""},
      {active: true, target: "damage", value: "1d6", name: "Flame tongue", type: "fire"},
      {active: true, target: "ac", value: "+1", name: "Ring", type: ""},
      {active: false, target: "ac", value: "+5", name: "Not worn", type: ""}
    ]);
    // Attack and damage modifiers stay separate terms, labelled by name, so the roll shows each.
    assert.deepEqual(sum.attack, [{formula: "+1d4", label: "Bless"}, {formula: "+1", label: "Magic"}]);
    assert.deepEqual(sum.damage, [
      {formula: "+2", label: "Rage", type: ""},
      {formula: "+1d6", label: "Flame tongue", type: "fire"}
    ]);
    assert.equal(sum.ac, 1);
    assert.deepEqual([...sum.invalid], []);
  });

  test("unreadable ones, and dice on armor class, are set aside", () => {
    const sum = sumModifiers([
      {active: true, target: "attack", value: "lots", name: "", type: ""},
      {active: true, target: "ac", value: "1d4", name: "", type: ""},
      {active: true, target: "ac", value: "", name: "blank row", type: ""}
    ]);
    assert.deepEqual([...sum.invalid], [0, 1]);
    assert.equal(sum.ac, 0);
  });
});

describe("formulas", () => {
  test("terms join with their signs, zeros dropped", () => {
    assert.equal(formulaFrom([{formula: "+2d6"}, {formula: "+4"}, {formula: "+1d6", label: "fire"}]), "2d6 + 4 + 1d6[fire]");
    assert.equal(formulaFrom([{formula: "+1d4"}, {formula: "-1"}]), "1d4 - 1");
    assert.equal(formulaFrom([{formula: "+0"}]), "0");
  });

  test("a critical hit doubles every die, not the modifiers", () => {
    assert.equal(criticalFormula("2d6 + 4 + 1d6[fire]"), "4d6 + 4 + 2d6[fire]");
    assert.equal(criticalFormula("d8 + 1"), "2d8 + 1");
  });
});

describe("attack proficiency", () => {
  test("none, proficient for total level, or expert", () => {
    const levels = {totalLevel: 5, highestClassLevel: 5};
    assert.equal(attackProficiency("none", levels, rules.proficiency), 0);
    assert.equal(attackProficiency("proficient", levels, rules.proficiency), 3);
    assert.equal(attackProficiency("expert", levels, rules.proficiency), 5);
  });

  test("expert uses the highest class level's expertise, never below proficiency", () => {
    // Fighter 1 / thief 8: proficiency at 9 is +4; expertise at 8 is +6.
    assert.equal(attackProficiency("expert", {totalLevel: 9, highestClassLevel: 8}, rules.proficiency), 6);
    // Four classes at level 3 each: proficiency at 12 is +4; expertise at 3 is +4.
    assert.equal(attackProficiency("expert", {totalLevel: 12, highestClassLevel: 3}, rules.proficiency), 4);
  });
});

describe("an attack line", () => {
  test("Black Dougal's rapier: +6, 1d8 + 3 piercing", () => {
    const {toHit, damage, save} = deriveAttack(attack(), thief5);
    assert.deepEqual(toHit, {bonus: 6, label: "+6", extra: [], critical: 20});
    assert.deepEqual(damage, [{formula: "1d8 + 3", label: "1d8+3", type: "piercing", valid: true, extra: []}]);
    assert.equal(save, null);
  });

  test("global modifiers are rolled with the attack, but are not part of its own numbers", () => {
    const modifiers = sumModifiers([
      {active: true, target: "attack", value: "+1d4", name: "Bless", type: ""},
      {active: true, target: "damage", value: "+3d6", name: "Sneak attack", type: ""},
      {active: true, target: "damage", value: "+2", name: "Rage", type: ""}
    ]);
    const flameTongue = attack({damage2: {enabled: true, formula: "2d6", ability: "", bonus: 0, type: "fire"}});
    const {toHit, damage} = deriveAttack(flameTongue, {...thief5, modifiers});
    // What the attack list shows: the weapon's own numbers.
    assert.equal(toHit.label, "+6");
    assert.deepEqual(damage.map(d => d.label), ["1d8+3", "2d6"]);
    // What is rolled: global damage once, on top of all the weapon's damage.
    assert.deepEqual(toHit.extra, [{formula: "+1d4", label: "Bless"}]);
    assert.deepEqual(damage.map(d => d.formula), ["1d8 + 3 + 3d6[Sneak attack] + 2[Rage]", "2d6"]);
    assert.deepEqual(damage.map(d => d.extra), [["Sneak attack", "Rage"], []]);
  });

  test("a damage formula that cannot be read is flagged", () => {
    const {damage} = deriveAttack(attack({damage: {formula: "one die"}}), thief5);
    assert.equal(damage[0].valid, false);
  });

  test("no attack roll, damage only on what is enabled, and the save DC from its source", () => {
    const fireball = attack({
      toHit: {enabled: false},
      damage: {formula: "8d6", ability: "", type: "fire"},
      save: {enabled: true, ability: "dex", dcSource: "spell:wizard:Arcane", effect: "half damage"}
    });
    const {toHit, damage, save} = deriveAttack(fireball, {...thief5, saveDcs: {"spell:wizard:Arcane": 13}});
    assert.equal(toHit, null);
    assert.deepEqual(damage.map(d => d.formula), ["8d6"]);
    assert.deepEqual(save, {dc: 13, ability: "dex", effect: "half damage"});
  });

  test("a fixed save DC", () => {
    const poison = attack({save: {enabled: true, ability: "con", dcSource: "fixed", dc: 10, effect: "poisoned"}});
    assert.equal(deriveAttack(poison, thief5).save.dc, 10);
  });
});

describe("save DC sources", () => {
  test("each casting class's spells, and each ability", () => {
    const spellcasting = [{class: "wizard", lists: [{list: "Arcane", saveDc: 13}]}];
    const sources = saveDcSources(spellcasting, dougal, 3, 8);
    assert.equal(sources["spell:wizard:Arcane"], 13);
    assert.equal(sources["ability:dex"], 8 + 3 + 3);
    assert.equal(sources["ability:str"], 8 + 3);
  });
});

describe("filling an attack in from a weapon", () => {
  test("a finesse weapon uses the better of Strength and Dexterity", () => {
    assert.equal(attackFromWeapon(weapon("Rapier"), dougal).toHit.ability, "dex");
    assert.equal(attackFromWeapon(weapon("Rapier"), {str: {mod: 3}, dex: {mod: 1}}).toHit.ability, "str");
  });

  test("other melee weapons use Strength, ranged ones Dexterity", () => {
    assert.equal(attackFromWeapon(weapon("Longsword"), dougal).toHit.ability, "str");
    assert.equal(attackFromWeapon(weapon("Longbow"), dougal).toHit.ability, "dex");
  });

  test("damage, range and notable properties come from the weapon", () => {
    const longbow = attackFromWeapon(weapon("Longbow"), dougal);
    assert.deepEqual(longbow.damage, {enabled: true, formula: "1d8", ability: "dex", bonus: 0, type: "piercing"});
    assert.equal(longbow.range, "150/600 ft.");
    assert.equal(attackFromWeapon(weapon("Dagger"), dougal).range, "20/60 ft.");
    assert.equal(attackFromWeapon(weapon("Glaive"), dougal).range, "Melee, reach");
    assert.match(attackFromWeapon(weapon("Longsword"), dougal).description, /versatile/i);
  });
});
