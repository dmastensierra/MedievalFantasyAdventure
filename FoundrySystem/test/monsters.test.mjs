/**
 * Monsters: reading Rules/data/monsters into the Monsters compendium
 * (tools/lib/monsters.mjs), and what a monster's sheet works out from it
 * with MFA's modifiers (system/module/rules/monster.mjs).
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {
  attackFromAction, entriesHtml, loadMonsters, monsterSystem, parseDamage, parseMonsterAc, parseSaves, parseSkills
} from "../tools/lib/monsters.mjs";
import {buildPackDocuments} from "../tools/lib/packs.mjs";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {
  TOKEN_SIZES, averageRoll, deriveMonster, monsterModifier, parseChallenge, proficiencyForChallenge, srdModifier,
  walkingSpeed
} from "../system/module/rules/monster.mjs";

const rules = await loadRulesData();
const monsters = await loadMonsters();
const entry = name => monsters.find(m => m.name === name);
const read = name => monsterSystem(entry(name), rules).system;
const derived = (name, changes={}) => deriveMonster({...read(name), ...changes}, rules);
const reader = name => {
  const m = entry(name);
  const scores = m.abilities;
  return {scores, proficiency: proficiencyForChallenge(m["srd-cr"]), damageTypes: rules.damageTypes, saveDcBase: rules.spellSaveDc.base};
};
const action = (monster, name) => entry(monster).actions.find(a => a.name === name);

describe("monster numbers", () => {
  test("ability modifiers come from MFA's table; past its top, the top row", () => {
    const table = rules.abilityModifiers;
    assert.deepEqual([3, 10, 16, 20, 25].map(s => monsterModifier(s, table)), [-3, 0, 2, 4, 8]);
    assert.equal(monsterModifier(30, table), 8, "Str 30 uses the row for 25");
    assert.deepEqual([7, 10, 17, 30].map(srdModifier), [-2, 0, 3, 10], "the SRD's, which its printed numbers used");
  });

  test("proficiency from the SRD challenge rating: +2 to 4, one more each four after", () => {
    assert.deepEqual(["0", "1/8", "1/2", "4", "5", "12", "17", "24", "30"].map(proficiencyForChallenge), [2, 2, 2, 2, 3, 4, 6, 7, 9]);
    assert.equal(parseChallenge("1/4"), 0.25);
  });

  test("hit points: the dice's average, rounded down, at least 1", () => {
    assert.deepEqual(["1d4", "1d6", "1d8", "4d8", "2d6 + 3", "1d4 - 5"].map(averageRoll), [2, 3, 4, 18, 10, 1]);
    assert.equal(averageRoll("lots"), null);
  });

  test("speed: the first number, the creature's walking speed", () => {
    assert.equal(walkingSpeed("30 ft., climb 30 ft."), 30);
    assert.equal(walkingSpeed("0 ft., fly 30 ft. (hover)"), 0);
    assert.equal(walkingSpeed(""), 0);
  });

  test("token sizes in squares: a Medium creature fills one 2.5-foot square", () => {
    assert.deepEqual(TOKEN_SIZES, {tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4});
  });
});

describe("reading a stat block", () => {
  test("armor class, saving throw proficiencies and skills", () => {
    assert.deepEqual(parseMonsterAc("13 (hide armor)"), {value: 13, note: "hide armor"});
    assert.deepEqual(parseMonsterAc("10 in humanoid form, 11 (natural armor) in bear and hybrid form"),
      {value: 10, note: "in humanoid form, 11 (natural armor) in bear and hybrid form"});
    assert.deepEqual([...parseSaves("Con +6, Int +8, Wis +6")], ["con", "int", "wis"]);
    const goblin = parseSkills("Stealth +6", {dex: 14}, rules.skills);
    assert.deepEqual(goblin, {skills: [{key: "stealth", ability: "dex", bonus: 4}], unread: []},
      "what the SRD added to Dex +2: its proficiency and more");
    assert.deepEqual(parseSkills("Stealth +4 (+6 in dim light or darkness)", {dex: 14}, rules.skills).skills,
      [{key: "stealth", ability: "dex", bonus: 2}]);
    assert.deepEqual(parseSkills("Intimidation +2", {cha: 10, str: 16}, rules.skills).skills,
      [{key: "intimidation", ability: "cha", bonus: 2}], "the SRD's ability, which MFA's Intimidation also has");
    assert.deepEqual(parseSkills("Juggling +3", {}, rules.skills).unread, ["Juggling +3"]);
  });

  test("damage: the first, and one added with 'plus'; an alternative stays in the text", () => {
    assert.deepEqual(parseDamage("10 (2d6 + 3) piercing damage plus 3 (1d6) fire damage.", rules.damageTypes),
      [{dice: "2d6", flat: 3, type: "Piercing"}, {dice: "1d6", flat: 0, type: "Fire"}]);
    assert.deepEqual(parseDamage("4 (1d6 + 1) slashing damage, or 5 (1d8 + 1) slashing damage if used with two hands.", rules.damageTypes),
      [{dice: "1d6", flat: 1, type: "Slashing"}]);
    assert.deepEqual(parseDamage("1 piercing damage.", rules.damageTypes), [{dice: "", flat: 1, type: "Piercing"}]);
  });

  test("an orc's greataxe: Strength, no extra; reach 5 feet in the SRD is 2.5 in MFA", () => {
    const greataxe = attackFromAction(action("Orc", "Greataxe"), reader("Orc"));
    assert.equal(greataxe.range, "reach 2.5 ft.");
    assert.deepEqual(greataxe.toHit, {enabled: true, ability: "str", proficiency: "proficient", bonus: 0, critical: 20});
    assert.deepEqual(greataxe.damage, {enabled: true, formula: "1d12", ability: "str", bonus: 0, type: "Slashing"});
    assert.equal(greataxe.damage2.enabled, false);
    assert.equal(greataxe.save.enabled, false);
    const javelin = attackFromAction(action("Orc", "Javelin"), reader("Orc"));
    assert.equal(javelin.range, "reach 2.5 ft. or range 30/120 ft.", "its text wraps onto two lines");
  });

  test("a goblin's shortbow uses Dexterity", () => {
    const bow = attackFromAction(action("Goblin", "Shortbow"), reader("Goblin"));
    assert.deepEqual([bow.toHit.ability, bow.toHit.bonus, bow.damage.ability, bow.range], ["dex", 0, "dex", "range 80/320 ft."]);
  });

  test("a dragon's bite adds fire; its breath is a saving throw whose DC follows its Constitution", () => {
    const dragon = reader("Adult Red Dragon");
    const bite = attackFromAction(action("Adult Red Dragon", "Bite"), dragon);
    assert.deepEqual([bite.range, bite.damage.formula, bite.damage2.formula, bite.damage2.type, bite.damage2.ability],
      ["reach 5 ft.", "2d10", "2d6", "Fire", ""]);
    const breath = attackFromAction(action("Adult Red Dragon", "Fire Breath (Recharge 5--6)"), dragon);
    assert.equal(breath.name, "Fire Breath (Recharge 5–6)");
    assert.equal(breath.toHit.enabled, false);
    assert.deepEqual(breath.save, {enabled: true, ability: "dex", dcSource: "ability:con", dc: 21, effect: "half damage on a success"});
    assert.deepEqual([breath.damage.formula, breath.damage.type, breath.range], ["18d6", "Fire", "60-foot cone"]);
  });

  test("poison a bite's target saves against is the attack's second damage, and only it is halved", () => {
    const bite = attackFromAction(action("Giant Spider", "Bite"), reader("Giant Spider"));
    assert.deepEqual([bite.damage.formula, bite.damage.type, bite.damage2.formula, bite.damage2.type], ["1d8", "Piercing", "2d8", "Poison"]);
    assert.equal(bite.save.effect, "half the poison damage on a success");
  });

  test("an attack whose bonus is not the usual ability's keeps what is left as a bonus", () => {
    const touch = attackFromAction(action("Ghost", "Withering Touch"), reader("Ghost"));
    assert.deepEqual([touch.toHit.ability, touch.toHit.bonus, touch.damage.ability, touch.damage.bonus], ["dex", 2, "dex", 2]);
  });

  test("actions that are not attacks or saving throws make no attack line", () => {
    assert.equal(attackFromAction(action("Adult Red Dragon", "Multiattack"), reader("Adult Red Dragon")), null);
  });

  test("traits and actions as HTML, each starting with its name", () => {
    assert.equal(entriesHtml([{name: "Aggressive", text: "As a bonus action,\nthe orc can move."}]),
      "<p><strong><em>Aggressive.</em></strong> As a bonus action, the orc can move.</p>");
    assert.match(read("Orc").actions, /<em>Melee Weapon Attack:<\/em> \+5 to hit/, "the printed text is the SRD's");
  });
});

describe("every monster", () => {
  test("all 311 are read, and everything in their stat blocks is understood", () => {
    assert.equal(monsters.length, 311);
    assert.equal(new Set(monsters.map(m => m.key)).size, monsters.length, "no two share a name");
    assert.deepEqual(monsters.flatMap(m => monsterSystem(m, rules).problems.map(p => `${m.name}: ${p}`)), []);
  });

  test("every attack action has an attack line with a to-hit roll", () => {
    const missing = monsters.flatMap(m => (m.actions ?? []).filter(a => /Attack:_/.test(a.text))
      .filter(a => !monsterSystem(m, rules).system.attacks.some(x => x.toHit.enabled && (x.name === a.name.replaceAll("--", "–"))))
      .map(a => `${m.name}: ${a.name}`));
    assert.deepEqual(missing, []);
  });

  test("morale, or never: skeletons do not know fear", () => {
    assert.deepEqual(read("Orc").morale, {value: 3, never: false});
    assert.deepEqual(read("Skeleton").morale, {value: 0, never: true});
  });
});

describe("what a monster's sheet works out", () => {
  test("an orc with MFA's modifiers: Str 16 is +2, so the greataxe is +4 and 1d12+2", () => {
    const orc = derived("Orc");
    assert.deepEqual([orc.abilities.str.mod, orc.abilities.dex.mod, orc.abilities.int.mod], [2, 0, -1]);
    assert.deepEqual(orc.attacks.map(a => `${a.toHit.label} ${a.damage.map(d => d.label).join(" + ")}`), ["+4 1d12+2", "+4 1d6+2"]);
    assert.deepEqual(orc.skills, [{name: "Intimidation", total: 2}]);
    assert.deepEqual([orc.initiative.total, orc.speed.combat, orc.hp.average, orc.ac.total], [0, 30, 4, 13]);
  });

  test("saves add proficiency where the stat block lists them", () => {
    const dragon = derived("Adult Red Dragon");
    assert.deepEqual([dragon.abilities.dex.save, dragon.abilities.str.save], [0 + 6, 8]);
    assert.equal(dragon.saveDcs["ability:con"], 8 + 6 + 8, "the breath's DC, with MFA's Con 25 +8");
  });

  test("exhaustion costs 2 a level on checks, saves and attacks, and 5 feet of speed", () => {
    const tired = derived("Orc", {exhaustion: 2});
    assert.deepEqual([tired.abilities.str.check, tired.attacks[0].toHit.bonus, tired.speed.combat, tired.initiative.total],
      [2 - 4, 4 - 4, 20, -4]);
  });

  test("global modifiers apply as they do for characters", () => {
    const blessed = derived("Orc", {modifiers: [{active: true, target: "attack", value: "+1d4", name: "Bless", type: ""},
      {active: true, target: "ac", value: "+2", name: "Shield", type: ""}]});
    assert.deepEqual([blessed.attacks[0].toHit.extra.map(e => e.formula), blessed.ac.total], [["+1d4"], 15]);
  });
});

describe("the Monsters compendium", () => {
  const documents = buildPackDocuments({data: rules, spells: [], gearDescriptions: [], monsters, versions: {coreVersion: "14", systemVersion: "0"}});
  const actors = documents.monsters.filter(d => d._key.startsWith("!actors!"));
  const folders = documents.monsters.filter(d => d._key.startsWith("!folders!"));

  test("every monster, in a folder for each creature type", () => {
    assert.equal(actors.length, 311);
    assert.deepEqual(folders.map(f => f.name), ["Aberrations", "Beasts", "Celestials", "Constructs", "Dragons", "Elementals", "Fey",
      "Fiends", "Giants", "Humanoids", "Monstrosities", "Oozes", "Plants", "Undead"]);
    assert.ok(folders.every(f => f.type === "Actor"));
    assert.ok(actors.every(a => a.type === "monster" && folders.some(f => f._id === a.folder)));
  });

  test("tokens: sized by the creature, not linked, hostile, with a hit point bar", () => {
    const dragon = actors.find(a => a.name === "Adult Red Dragon").prototypeToken;
    assert.deepEqual([dragon.width, dragon.height, dragon.actorLink, dragon.disposition, dragon.bar1.attribute], [3, 3, false, -1, "hp"]);
    assert.equal(actors.find(a => a.name === "Goblin").prototypeToken.width, 1);
  });

  test("ids are the same every build, attack lines included", () => {
    const again = buildPackDocuments({data: rules, spells: [], gearDescriptions: [], monsters, versions: {coreVersion: "14", systemVersion: "0"}});
    const orc = docs => docs.monsters.find(d => d.name === "Orc");
    assert.equal(orc(again)._id, orc(documents)._id);
    assert.deepEqual(orc(again).system.attacks.map(a => a.id), orc(documents).system.attacks.map(a => a.id));
  });
});
