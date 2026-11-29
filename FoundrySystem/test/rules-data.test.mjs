/**
 * Rules/data must agree with what the chapters say in prose.
 *
 * The YAML is what the software reads; the chapters are what players read.
 * Where both state a value these tests compare them. Where the YAML fills a
 * gap the chapter leaves, the entry must carry `guess:`, and the test says
 * so when the chapter later settles it.
 *
 * Each test collects every disagreement and reports them together.
 */
import {describe, test} from "node:test";
import assert from "node:assert/strict";
import {loadRulesData} from "../tools/lib/rules-data.mjs";
import {abilityModifier} from "../system/module/rules/abilities.mjs";
import {
  parseAbilityModifierTable, parseAlignments, parseClassesChapter, parseDamageTypes, parseProficiencyTable,
  parseRaceSpeeds, parseRestTable, parseSkillsChapter, readChapter
} from "./helpers/chapters.mjs";

const data = await loadRulesData();

describe("skills.yaml and src/06-skills.md", async () => {
  const chapter = parseSkillsChapter(await readChapter("06-skills.md"));
  const yaml = Object.values(data.skills);
  const byName = new Map(yaml.map(s => [s.name.toLowerCase(), s]));

  test("the chapter lists skills", () => {
    assert.ok(chapter.length > 30, `found only ${chapter.length} skills; has the chapter's format changed?`);
  });

  test("every skill in the chapter is in skills.yaml, with the same category and attributes", () => {
    const problems = [];
    for ( const skill of chapter ) {
      const entry = byName.get(skill.name.toLowerCase());
      if ( !entry ) {
        problems.push(`${skill.name}: in the chapter but not in skills.yaml`);
        continue;
      }
      if ( entry.category !== skill.category ) {
        problems.push(`${skill.name}: chapter says ${skill.category}, skills.yaml says ${entry.category}`);
      }
      if ( skill.abilities && entry.guess ) {
        problems.push(`${skill.name}: the chapter now gives (${skill.abilities.join(", ")}); update skills.yaml and remove its guess`);
      }
      else if ( skill.abilities && (skill.abilities.join() !== entry.abilities.join()) ) {
        problems.push(`${skill.name}: chapter says (${skill.abilities.join(", ")}), skills.yaml says (${entry.abilities.join(", ")})`);
      }
      else if ( !skill.abilities && !entry.guess ) {
        problems.push(`${skill.name}: the chapter gives no attribute, so skills.yaml should mark its value as a guess`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test("skills.yaml has nothing the chapter lacks, except marked guesses", () => {
    const inChapter = new Set(chapter.map(s => s.name.toLowerCase()));
    const extra = yaml.filter(s => !inChapter.has(s.name.toLowerCase()) && !s.guess).map(s => s.name);
    assert.deepEqual(extra, [], "in skills.yaml but not in the chapter");
  });
});

describe("proficiency.yaml and src/06-skills.md", async () => {
  const chapter = parseProficiencyTable(await readChapter("06-skills.md"));

  test("the chapter has a proficiency table", () => {
    assert.ok(chapter.length >= 10, `found ${chapter.length} rows; has the table's format changed?`);
  });

  test("rows in the chapter match, and only rows past it are guesses", () => {
    const problems = [];
    for ( const row of chapter ) {
      const yaml = data.proficiency[row.level - 1];
      if ( !yaml ) problems.push(`level ${row.level}: in the chapter but not in proficiency.yaml`);
      else if ( (yaml.proficiency !== row.proficiency) || (yaml.expertise !== row.expertise) ) {
        problems.push(`level ${row.level}: chapter says +${row.proficiency}/+${row.expertise}, proficiency.yaml says +${yaml.proficiency}/+${yaml.expertise}`);
      }
      else if ( yaml.guess ) problems.push(`level ${row.level}: the chapter now covers this level; remove its guess`);
    }
    for ( const yaml of data.proficiency.slice(chapter.length) ) {
      if ( !yaml.guess ) problems.push(`level ${yaml.level}: not in the chapter, so it should be marked as a guess`);
    }
    assert.deepEqual(problems, []);
  });
});

describe("ability-modifiers.yaml and src/02-character-creation.md", async () => {
  const chapter = parseAbilityModifierTable(await readChapter("02-character-creation.md"));

  test("every score in the chapter's table has the same modifier", () => {
    assert.ok(chapter.length >= 5, `found ${chapter.length} rows; has the table's format changed?`);
    const problems = [];
    for ( const row of chapter ) {
      for ( let score = row.min; score <= row.max; score++ ) {
        const yaml = abilityModifier(score, data.abilityModifiers);
        if ( yaml !== row.modifier ) problems.push(`score ${score}: chapter says ${row.modifier}, ability-modifiers.yaml says ${yaml}`);
      }
    }
    assert.deepEqual(problems, []);
  });
});

describe("classes.yaml and src/05-classes.md", async () => {
  const chapter = parseClassesChapter(await readChapter("05-classes.md"));
  const chapterClasses = Object.entries(chapter).filter(([name]) => name !== "Classes");

  test("every class in the chapter is in classes.yaml", () => {
    const yamlNames = new Set(Object.values(data.classes).map(c => c.name));
    assert.deepEqual(chapterClasses.map(([name]) => name).filter(name => !yamlNames.has(name)), []);
  });

  test("hit dice and saving throws match the chapter", () => {
    const problems = [];
    for ( const cls of Object.values(data.classes) ) {
      if ( cls.status === "not-implemented" ) continue;
      const prose = chapter[cls.name];
      if ( !prose ) {
        problems.push(`${cls.name}: no section in the chapter`);
        continue;
      }
      if ( prose.hitDie && (prose.hitDie !== cls.hitDie) ) {
        problems.push(`${cls.name}: chapter says ${prose.hitDie}, classes.yaml says ${cls.hitDie}`);
      }
      if ( !prose.hitDie && !cls.guess ) {
        problems.push(`${cls.name}: the chapter gives no hit die, so classes.yaml should mark it as a guess`);
      }
      if ( prose.saves && ([...prose.saves].sort().join() !== [...cls.saves].sort().join()) ) {
        problems.push(`${cls.name}: chapter saves are ${prose.saves.join(", ")}, classes.yaml has ${cls.saves.join(", ")}`);
      }
    }
    assert.deepEqual(problems, []);
  });
});

describe("alignments.yaml and src/08-alignment.md", async () => {
  const chapter = parseAlignments(await readChapter("08-alignment.md"));

  test("the same alignments, with the same abbreviations", () => {
    assert.ok(chapter.length >= 9, `found ${chapter.length} alignments; has the chapter's format changed?`);
    const yaml = Object.values(data.alignments).map(a => `${a.name.toLowerCase()} (${a.abbreviation})`).sort();
    assert.deepEqual(yaml, chapter.map(a => `${a.name.toLowerCase()} (${a.abbreviation})`).sort());
  });
});

describe("rest.yaml and src/11-adventuring.md", async () => {
  const chapter = parseRestTable(await readChapter("11-adventuring.md"));

  test("the same sleeping arrangements and DCs", () => {
    assert.ok(chapter.arrangements.length >= 4, `found ${chapter.arrangements.length} rows; has the table's format changed?`);
    const yaml = Object.values(data.rest.arrangements).map(({name, dc, exposureDc}) => ({name, dc, exposureDc}));
    assert.deepEqual(yaml, chapter.arrangements);
  });

  test("the same circumstances give disadvantage", () => {
    assert.deepEqual(data.rest.disadvantage, chapter.disadvantage);
  });
});

describe("damage-types.yaml and src/12-encounters-and-combat.md", async () => {
  const chapter = parseDamageTypes(await readChapter("12-encounters-and-combat.md"));

  test("the same damage types", () => {
    assert.ok(chapter.length >= 10, `found ${chapter.length} types; has the chapter's format changed?`);
    assert.deepEqual([...data.damageTypes].sort(), [...chapter].sort());
  });
});

describe("races.yaml and src/03-races.md", async () => {
  const chapter = parseRaceSpeeds(await readChapter("03-races.md"));

  test("every race's speed matches the chapter, and no race is missing", () => {
    const problems = [];
    const races = Object.values(data.races);
    for ( const race of races ) {
      if ( chapter[race.name] === undefined ) problems.push(`${race.name}: no speed found in the chapter`);
      else if ( chapter[race.name] !== race.speed ) problems.push(`${race.name}: chapter says ${chapter[race.name]}', races.yaml says ${race.speed}'`);
    }
    for ( const name of Object.keys(chapter) ) {
      if ( !races.some(r => r.name === name) ) problems.push(`${name}: in the chapter but not in races.yaml`);
    }
    assert.deepEqual(problems, []);
  });
});
