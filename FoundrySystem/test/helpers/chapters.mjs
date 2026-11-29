/**
 * Read the numbers that the rules chapters state in prose, so the tests can
 * check that Rules/data agrees with them.
 */
import {readFile} from "node:fs/promises";
import path from "node:path";
import {RULES_DIR} from "../../tools/lib/rules-data.mjs";

/** Ability abbreviations as the chapters print them. MFA writes Charisma as "Chr". */
const ABBREVIATIONS = {str: "str", dex: "dex", con: "con", int: "int", wis: "wis", chr: "cha", cha: "cha"};
const FULL_NAMES = {
  strength: "str", dexterity: "dex", constitution: "con",
  intelligence: "int", wisdom: "wis", charisma: "cha"
};

export function readChapter(file) {
  return readFile(path.join(RULES_DIR, "src", file), "utf8");
}

const lines = text => text.split(/\r?\n/);

/**
 * 06-skills.md: every skill under "Core skills" and "Ancillary Skills".
 * Lines look like `**Lock Picking (Dex \| Int)** -- text` or `**Riding** -- text`.
 * @returns {{name: string, category: string, abilities: string[]|null}[]}
 */
export function parseSkillsChapter(text) {
  const skills = [];
  let category = null;
  for ( const line of lines(text) ) {
    if ( /^###\s+Core skills/i.test(line) ) category = "core";
    else if ( /^###\s+Ancillary skills/i.test(line) ) category = "ancillary";
    else if ( /^#{1,3}\s/.test(line) ) category = null;
    else if ( category && line.startsWith("**") ) {
      const plain = line.replaceAll("**", "").replaceAll("\\", "");
      const match = plain.match(/^([A-Za-z&' ]+?)\s*(?:\(([^)]*)\)|--|-|$)/);
      if ( !match ) continue;
      const abilities = match[2]
        ? match[2].split("|").map(a => ABBREVIATIONS[a.trim().toLowerCase()] ?? `unknown "${a.trim()}"`)
        : null;
      skills.push({name: match[1].trim(), category, abilities});
    }
  }
  return skills;
}

/**
 * 06-skills.md: the proficiency and expertise table.
 * @returns {{level: number, proficiency: number, expertise: number}[]}
 */
export function parseProficiencyTable(text) {
  return lines(text).flatMap(line => {
    const m = line.match(/^\|\s*(\d+)\s*\|\s*([+-]\d+)\s*\|\s*([+-]\d+)\s*\|\s*$/);
    return m ? [{level: Number(m[1]), proficiency: Number(m[2]), expertise: Number(m[3])}] : [];
  });
}

/**
 * 02-character-creation.md: the ability score table ("4-5 | -2").
 * @returns {{min: number, max: number, modifier: number}[]}
 */
export function parseAbilityModifierTable(text) {
  return lines(text).flatMap(line => {
    const m = line.match(/^\|\s*(\d+)(?:\s*-\s*(\d+))?\s*\|\s*([+-]?\d+)\s*\|\s*$/);
    return m ? [{min: Number(m[1]), max: Number(m[2] ?? m[1]), modifier: Number(m[3])}] : [];
  });
}

/**
 * 05-classes.md: each class's hit die and saving throws, where stated.
 * @returns {Record<string, {hitDie: string|null, saves: string[]|null}>}  keyed by class name
 */
export function parseClassesChapter(text) {
  const classes = {};
  let current = null;
  for ( const line of lines(text) ) {
    const heading = line.match(/^##\s+(.+?)(?:\s*\(Optional\))?\s*$/);
    if ( heading ) {
      current = {hitDie: null, saves: null};
      classes[heading[1]] = current;
      continue;
    }
    if ( !current ) continue;
    const hitDie = line.match(/^\*\*Hit Dice:\*\*\s*(d\d+)/);
    if ( hitDie ) current.hitDie = hitDie[1];
    const saves = line.match(/^\*\*Saving Throws:\*\*\s*(.+)$/);
    if ( saves ) {
      current.saves = saves[1].split(/,|\band\b/).map(s => s.trim().toLowerCase()).filter(Boolean)
        .map(s => FULL_NAMES[s] ?? `unknown "${s}"`);
    }
  }
  return classes;
}

/**
 * 08-alignment.md: alignments the chapter gives an abbreviation for,
 * from lines like `**Lawful good** (LG) creatures ...`.
 * @returns {{name: string, abbreviation: string}[]}
 */
export function parseAlignments(text) {
  return lines(text).flatMap(line => {
    const m = line.match(/^\*\*(.+?)\*\*\s*\((\w+)\)/);
    return m ? [{name: m[1].trim(), abbreviation: m[2]}] : [];
  });
}

/**
 * 11-adventuring.md: the good rest table in "Resting".
 * Rows look like `| Own bed | 5 |`, `| ... wet bedroll\* | 21 (15) |` or
 * `| Combat occurs during rest period | Disadvantage |`.
 * @returns {{arrangements: {name: string, dc: number, exposureDc: number|null}[], disadvantage: string[]}}
 */
export function parseRestTable(text) {
  const section = text.split(/^## /m).find(s => s.startsWith("Resting")) ?? "";
  const arrangements = [];
  const disadvantage = [];
  for ( const line of lines(section) ) {
    const m = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$/);
    if ( !m || m[1].startsWith("**") ) continue;
    const name = m[1].replace(/\\?\*/g, "").trim();
    const dc = m[2].match(/^(\d+)(?:\s*\((\d+)\))?$/);
    if ( dc ) arrangements.push({name, dc: Number(dc[1]), exposureDc: dc[2] ? Number(dc[2]) : null});
    else if ( /disadvantage/i.test(m[2]) ) disadvantage.push(name);
  }
  return {arrangements, disadvantage};
}

/**
 * 12-encounters-and-combat.md: the damage types, from lines like `***Acid.***`
 * under "Damage Types".
 * @returns {string[]}
 */
export function parseDamageTypes(text) {
  const section = text.split(/^#### /m).find(s => s.startsWith("Damage Types")) ?? "";
  return lines(section).flatMap(line => {
    const m = line.match(/^\*\*\*([A-Za-z]+)\.\*\*\*/);
    return m ? [m[1]] : [];
  });
}

/**
 * 03-races.md: base movement speed by race heading.
 * @returns {Record<string, number>}  keyed by race name
 */
export function parseRaceSpeeds(text) {
  const speeds = {};
  let current = null;
  for ( const line of lines(text) ) {
    const heading = line.match(/^#{2,3}\s+(.+?)\s*$/);
    if ( heading ) current = heading[1];
    const speed = line.match(/base movement speed of (\d+)/);
    if ( speed && current ) speeds[current] = Number(speed[1]);
  }
  return speeds;
}
