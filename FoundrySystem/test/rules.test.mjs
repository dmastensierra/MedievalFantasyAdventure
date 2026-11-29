/**
 * The rules calculations in system/module/rules/, run against the real
 * tables in Rules/data.
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {
  abilityModifier, bonusesAtLevel, cantripCount, checkFormula, coinWeight, combineAdvantage, deathSaveResult,
  encumbrance, formatModifier, goodRestResult, maxSpellTier, parseCost, parseDuration, parseWeight, preparedSpellCount
} from "../system/module/rules/_module.mjs";

const data = await loadRulesData();

describe("ability modifiers", () => {
  test("follow the table", () => {
    const cases = {3: -3, 5: -2, 8: -1, 9: 0, 12: 0, 13: 1, 16: 2, 18: 3, 20: 4};
    for ( const [score, modifier] of Object.entries(cases) ) {
      assert.equal(abilityModifier(Number(score), data.abilityModifiers), modifier, `score ${score}`);
    }
  });

  test("are null for a score the table does not cover", () => {
    assert.equal(abilityModifier(0, data.abilityModifiers), null);
    assert.equal(abilityModifier(Number.NaN, data.abilityModifiers), null);
  });

  test("show a plus sign on positive values only", () => {
    assert.equal(formatModifier(3), "+3");
    assert.equal(formatModifier(0), "0");
    assert.equal(formatModifier(-1), "-1");
    assert.equal(formatModifier(null), "—");
  });
});

describe("proficiency and expertise", () => {
  test("follow the table", () => {
    assert.deepEqual(bonusesAtLevel(1, data.proficiency), {proficiency: 2, expertise: 3});
    assert.deepEqual(bonusesAtLevel(5, data.proficiency), {proficiency: 3, expertise: 5});
    assert.deepEqual(bonusesAtLevel(12, data.proficiency), {proficiency: 4, expertise: 8});
  });

  test("are zero without levels, and use the last row past the end of the table", () => {
    assert.deepEqual(bonusesAtLevel(0, data.proficiency), {proficiency: 0, expertise: 0});
    assert.deepEqual(bonusesAtLevel(99, data.proficiency), bonusesAtLevel(data.proficiency.length, data.proficiency));
  });
});

describe("spellcasting limits", () => {
  const wizard = data.classes.wizard.spellcasting;

  test("highest tier is half the class level, rounded up", () => {
    // 14-magic.md: "Izin, a wizard of level 5 ... normally only has up to tier 3 spells".
    assert.equal(maxSpellTier(5, wizard), 3);
    assert.deepEqual([1, 2, 3, 4].map(l => maxSpellTier(l, wizard)), [1, 1, 2, 2]);
  });

  test("prepared spells are class level plus one", () => {
    assert.equal(preparedSpellCount(1, wizard), 2);
    assert.equal(preparedSpellCount(5, wizard), 6);
  });

  test("cantrips are 3 at levels 1-3, 4 at 4-9, 5 from 10", () => {
    assert.deepEqual([1, 3, 4, 9, 10, 20].map(l => cantripCount(l, wizard)), [3, 3, 4, 4, 5, 5]);
  });

  test("are null for a class without them", () => {
    assert.equal(maxSpellTier(5, data.classes.fighter.spellcasting), null);
    assert.equal(preparedSpellCount(5, data.classes.bard.spellcasting), null, "bard limits are not settled yet");
  });
});

describe("money, weight and time", () => {
  test("costs are read into copper pieces", () => {
    assert.equal(parseCost("4 cp"), 4);
    assert.equal(parseCost("5 sp"), 50);
    assert.equal(parseCost("1,000 gp"), 100000);
    assert.equal(parseCost(undefined), 0);
    assert.throws(() => parseCost("five gold"), /Cannot read the cost/);
  });

  test("weights are read into pounds", () => {
    assert.equal(parseWeight("2 lb."), 2);
    assert.equal(parseWeight("1/4 lb."), 0.25);
    assert.equal(parseWeight("1½ lb."), 1.5);
    assert.equal(parseWeight("5 lb. (full)"), 5);
    assert.equal(parseWeight("—"), 0);
    assert.throws(() => parseWeight("heavy"), /Cannot read the weight/);
  });

  test("burn times are read into minutes", () => {
    assert.equal(parseDuration("1 hour"), 60);
    assert.equal(parseDuration("6 hours"), 360);
    assert.throws(() => parseDuration("a while"), /Cannot read the duration/);
  });

  test("coins weigh 200 copper or silver, or 100 gold, to the pound", () => {
    assert.equal(coinWeight({cp: 200}), 1);
    assert.equal(coinWeight({sp: 100, gp: 50}), 1);
  });

  test("light sources burn their fuel for the time the chapter gives", () => {
    const gear = Object.fromEntries(data.equipment.gear.map(g => [g.key, g]));
    assert.equal(gear.torch.light.burnsMinutes, 60);
    assert.equal(gear.lamp.light.burnsMinutes, 360);
    assert.equal(gear.lamp.light.fuel, "oil-flask");
  });
});

describe("d20 checks", () => {
  test("the formula for each advantage setting", () => {
    assert.equal(checkFormula("normal", 6), "1d20 + 6");
    assert.equal(checkFormula("advantage", -1), "2d20kh - 1");
    assert.equal(checkFormula("disadvantage", 0), "2d20kl");
    assert.equal(checkFormula(undefined, 2), "1d20 + 2", "an unknown setting rolls normally");
  });

  test("advantage and disadvantage cancel out", () => {
    assert.equal(combineAdvantage("advantage", "normal"), "advantage");
    assert.equal(combineAdvantage("normal", "disadvantage"), "disadvantage");
    assert.equal(combineAdvantage("advantage", "disadvantage"), "normal");
    assert.equal(combineAdvantage("advantage", "disadvantage", "disadvantage"), "normal");
  });

  test("death saves: a failure costs 3 hit points, and -10 is death", () => {
    assert.deepEqual(deathSaveResult(0, true), {hp: 0, lost: 0, dead: false});
    assert.deepEqual(deathSaveResult(0, false), {hp: -3, lost: 3, dead: false});
    assert.deepEqual(deathSaveResult(-7, false), {hp: -10, lost: 3, dead: true});
  });

  test("good rest: the DC makes it good; the exposure DC staves off exhaustion", () => {
    const wet = data.rest.arrangements["wilderness-with-inadequate-or-a-wet-bedroll"];
    assert.deepEqual(goodRestResult(21, wet), {goodRest: true, exposure: true});
    assert.deepEqual(goodRestResult(15, wet), {goodRest: false, exposure: true});
    assert.deepEqual(goodRestResult(14, wet), {goodRest: false, exposure: false});
    assert.deepEqual(goodRestResult(5, data.rest.arrangements["own-bed"]), {goodRest: true, exposure: null});
  });
});

describe("encumbrance (SRD 5.1 rule, provisional)", () => {
  const rule = data.encumbrance;

  test("capacity is 15 x Strength, and pushing or dragging 30 x", () => {
    assert.equal(encumbrance(0, 10, rule).capacity, 150);
    assert.equal(encumbrance(0, 10, rule).pushDragLift, 300);
  });

  test("levels start above 5 x and 10 x Strength", () => {
    assert.equal(encumbrance(50, 10, rule).level, null);
    assert.deepEqual(encumbrance(51, 10, rule), {
      capacity: 150, pushDragLift: 300, overCapacity: false, level: "Encumbered", speed: -10, disadvantage: []
    });
    const heavy = encumbrance(101, 10, rule);
    assert.equal(heavy.level, "Heavily Encumbered");
    assert.equal(heavy.speed, -20);
    assert.deepEqual(heavy.disadvantage, ["str", "dex", "con"]);
    assert.equal(encumbrance(151, 10, rule).overCapacity, true);
  });
});

/*
 * Black Dougal, the level 5 thief on FoundryCharSheet/MFACharSheetCoreTab.png.
 * The mockup's numbers were worked out by hand, so they check the tables
 * end to end.
 */
describe("the character sheet mockup (Black Dougal, thief 5)", () => {
  const scores = {str: 9, dex: 18, con: 12, int: 16, wis: 10, cha: 16};
  const mod = ability => abilityModifier(scores[ability], data.abilityModifiers);
  const {proficiency, expertise} = bonusesAtLevel(5, data.proficiency);

  test("ability modifiers", () => {
    assert.deepEqual(Object.keys(scores).map(mod), [0, 3, 0, 2, 0, 2]);
  });

  test("skill rows", () => {
    // [skill key, expertise?, the numbers in the mockup's modifier boxes]
    const rows = [
      ["acrobatics", true, [8]],
      ["appraisal", false, [5, 5]],
      ["stealth", true, [8]],
      ["climbing", false, [3]],
      ["traps", false, [6, 5]],
      ["lock-picking", false, [6, 5]],
      ["cobbler", false, [6, 5]]
    ];
    for ( const [key, isExpert, expected] of rows ) {
      const skill = data.skills[key];
      const bonus = isExpert ? expertise : proficiency;
      assert.deepEqual(skill.abilities.map(a => mod(a) + bonus), expected, skill.name);
    }
  });

  test("saving throws use proficiency for total level", () => {
    // The mockup shows Dex 5 and Int 4, drawn before saves were settled on
    // total level. At level 5 that is +3, so the proficient saves are 6 and 5.
    assert.equal(mod("dex") + proficiency, 6);
    assert.equal(mod("int") + proficiency, 5);
    // Saves without proficiency are the bare modifier, as the mockup shows.
    assert.deepEqual(["str", "con", "wis", "cha"].map(mod), [0, 0, 0, 2]);
  });
});
