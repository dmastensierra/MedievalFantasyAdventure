/**
 * Loads Rules/data/*.yaml into the shape the Foundry system uses.
 *
 * Rules/data stays the single source of truth: the book renders it with
 * Typst, and this turns it into system/generated/rules-data.mjs for Foundry.
 * Everything is validated on the way through, and every problem found is
 * reported at once rather than stopping at the first.
 */
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import YAML from "yaml";
import {ABILITY_KEYS} from "../../system/module/rules/abilities.mjs";
import {parseCost, parseDuration, parseWeight} from "../../system/module/rules/units.mjs";

export const RULES_DIR = fileURLToPath(new URL("../../../Rules/", import.meta.url));
export const DATA_DIR = path.join(RULES_DIR, "data");

const CLASS_STATUSES = ["playable", "draft", "not-implemented"];

/**
 * A stable key from a display name: "Lock Picking" -> "lock-picking",
 * "Brewing & Vinting" -> "brewing-and-vinting", "Thieves' tools" -> "thieves-tools".
 */
export function slugify(name) {
  return String(name).toLowerCase()
    .replaceAll("&", " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** kebab-case keys to camelCase, recursively. Values are left alone. */
function camelKeys(value) {
  if ( Array.isArray(value) ) return value.map(camelKeys);
  if ( value && (typeof value === "object") ) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => {
      return [k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), camelKeys(v)];
    }));
  }
  return value;
}

const isInt = n => Number.isInteger(n);

/** Collects problems so they can all be reported together. */
class Problems {
  #list = [];

  add(file, where, message) {
    this.#list.push(`${file} > ${where}: ${message}`);
  }

  /** Record a problem unless the condition holds. Returns the condition. */
  check(condition, file, where, message) {
    if ( !condition ) this.add(file, where, message);
    return condition;
  }

  throwIfAny() {
    if ( !this.#list.length ) return;
    const error = new Error(`Rules data has ${this.#list.length} problem(s):\n  - ${this.#list.join("\n  - ")}`);
    error.problems = [...this.#list];
    throw error;
  }
}

/** Resolve display names to keys, recording any that do not exist. */
function resolveNames(names, lookup, problems, file, where, kind) {
  return (names ?? []).map(name => {
    const key = lookup.get(String(name).toLowerCase());
    problems.check(key, file, where, `unknown ${kind} "${name}"`);
    return key ?? slugify(name);
  });
}

function checkAbilityMap(map, problems, file, where, label) {
  for ( const [ability, value] of Object.entries(map ?? {}) ) {
    problems.check(ABILITY_KEYS.includes(ability), file, where, `${label}: "${ability}" is not an ability`);
    problems.check(isInt(value), file, where, `${label}: ${ability} must be a whole number`);
  }
}

/* -------------------------------------------- */

function buildAbilityModifiers(doc, problems) {
  const file = "ability-modifiers.yaml";
  const rows = (doc?.modifiers ?? []).map(({min, max, modifier}) => ({min, max, modifier}));
  problems.check(rows.length, file, "modifiers", "no rows");
  rows.sort((a, b) => a.min - b.min);
  rows.forEach((row, i) => {
    const where = `score ${row.min}-${row.max}`;
    problems.check(isInt(row.min) && isInt(row.max) && isInt(row.modifier), file, where, "min, max and modifier must be whole numbers");
    problems.check(row.min <= row.max, file, where, "min is greater than max");
    if ( i > 0 ) problems.check(row.min > rows[i - 1].max, file, where, `overlaps the row ending at ${rows[i - 1].max}`);
  });
  return rows;
}

function buildProficiency(doc, problems) {
  const file = "proficiency.yaml";
  const rows = camelKeys(doc?.levels ?? []);
  problems.check(rows.length, file, "levels", "no rows");
  rows.forEach((row, i) => {
    const where = `level ${row.level}`;
    problems.check(row.level === i + 1, file, where, `expected level ${i + 1}; rows must run 1, 2, 3, ... without gaps`);
    problems.check(isInt(row.proficiency) && isInt(row.expertise), file, where, "proficiency and expertise must be whole numbers");
  });
  return rows;
}

function buildSkills(doc, problems) {
  const file = "skills.yaml";
  const skills = {};
  for ( const category of ["core", "ancillary"] ) {
    problems.check(Array.isArray(doc?.[category]), file, category, "missing list");
    for ( const entry of doc?.[category] ?? [] ) {
      const skill = camelKeys(entry);
      const where = skill.name ?? "(unnamed)";
      if ( !problems.check(skill.name, file, category, "an entry has no name") ) continue;
      const key = slugify(skill.name);
      problems.check(!skills[key], file, where, "listed twice");
      const abilities = skill.abilities ?? [];
      problems.check((abilities.length >= 1) && (abilities.length <= 2), file, where, "needs one or two abilities");
      for ( const a of abilities ) problems.check(ABILITY_KEYS.includes(a), file, where, `"${a}" is not an ability`);
      skills[key] = {key, name: skill.name, category, abilities, ...(skill.guess ? {guess: skill.guess} : {})};
    }
  }
  return skills;
}

function checkFormula(formula, problems, file, where) {
  if ( !formula ) return;
  problems.check(typeof formula.perLevel === "number", file, where, "per-level must be a number");
  problems.check((formula.plus ?? 0) === Number(formula.plus ?? 0), file, where, "plus must be a number");
  problems.check(["up", "down", undefined].includes(formula.round), file, where, "round must be up or down");
}

function buildClasses(doc, skillKeys, problems) {
  const file = "classes.yaml";
  const spellcastingAbilities = doc?.["spellcasting-abilities"] ?? {};
  for ( const [list, ability] of Object.entries(spellcastingAbilities) ) {
    problems.check(ABILITY_KEYS.includes(ability), file, `spellcasting-abilities > ${list}`, `"${ability}" is not an ability`);
  }
  const spellSaveDc = camelKeys(doc?.["spell-save-dc"] ?? {});
  problems.check(isInt(spellSaveDc.base), file, "spell-save-dc", "base must be a whole number");

  const classes = {};
  for ( const entry of doc?.classes ?? [] ) {
    const c = camelKeys(entry);
    if ( !problems.check(c.name, file, "classes", "an entry has no name") ) continue;
    const where = c.name;
    const key = slugify(c.name);
    problems.check(!classes[key], file, where, "listed twice");
    const status = c.status ?? "playable";
    problems.check(CLASS_STATUSES.includes(status), file, where, `status must be one of ${CLASS_STATUSES.join(", ")}`);
    checkAbilityMap(c.prerequisites, problems, file, where, "prerequisites");

    const cls = {
      key, name: c.name, optional: Boolean(c.optional), status,
      prerequisites: c.prerequisites ?? {},
      hitDie: c.hitDie ?? null,
      highLevelHp: c.highLevelHp ?? null,
      armor: c.armor ?? null,
      weapons: c.weapons ?? null,
      saves: c.saves ?? [],
      skills: {mandatory: [], choose: 0, from: []},
      spellcasting: null,
      ...(c.guess ? {guess: c.guess} : {})
    };

    if ( status !== "not-implemented" ) {
      problems.check(/^d(4|6|8|10|12)$/.test(cls.hitDie ?? ""), file, where, "hit-die must be d4, d6, d8, d10 or d12");
      problems.check(isInt(cls.highLevelHp?.hp) && isInt(cls.highLevelHp?.afterLevel), file, where, "high-level-hp needs whole-number hp and after-level");
      problems.check((cls.saves.length === 2) && (new Set(cls.saves).size === 2), file, where, "needs two different saves");
      for ( const s of cls.saves ) problems.check(ABILITY_KEYS.includes(s), file, where, `save "${s}" is not an ability`);
      cls.skills = {
        mandatory: resolveNames(c.skills?.mandatory, skillKeys, problems, file, `${where} > skills`, "skill"),
        choose: c.skills?.choose ?? 0,
        from: resolveNames(c.skills?.from, skillKeys, problems, file, `${where} > skills`, "skill")
      };
      problems.check(isInt(cls.skills.choose) && (cls.skills.choose <= cls.skills.from.length), file, where, "skills: choose must be a whole number no larger than the list");
    }

    if ( c.spellcasting ) {
      const sc = c.spellcasting;
      const scWhere = `${where} > spellcasting`;
      for ( const list of sc.lists ?? [] ) {
        problems.check(list in spellcastingAbilities, file, scWhere, `list "${list}" has no entry in spellcasting-abilities`);
      }
      problems.check(["list", "spellbook"].includes(sc.preparesFrom), file, scWhere, "prepares-from must be list or spellbook");
      checkFormula(sc.prepared, problems, file, `${scWhere} > prepared`);
      checkFormula(sc.maxTier, problems, file, `${scWhere} > max-tier`);
      (sc.cantrips ?? []).forEach((row, i, rows) => {
        problems.check(isInt(row.fromLevel) && isInt(row.count), file, `${scWhere} > cantrips`, "from-level and count must be whole numbers");
        if ( i === 0 ) problems.check(row.fromLevel === 1, file, `${scWhere} > cantrips`, "the first row must start at level 1");
        else problems.check(row.fromLevel > rows[i - 1].fromLevel, file, `${scWhere} > cantrips`, "rows must be in rising level order");
      });
      cls.spellcasting = {
        lists: sc.lists ?? [],
        preparesFrom: sc.preparesFrom,
        prepared: sc.prepared ?? null,
        maxTier: sc.maxTier ?? null,
        cantrips: sc.cantrips ?? null,
        ...(sc.guess ? {guess: sc.guess} : {})
      };
    }
    classes[key] = cls;
  }
  return {classes, spellcastingAbilities, spellSaveDc};
}

function buildDamageTypes(doc, problems) {
  const file = "damage-types.yaml";
  const types = doc?.["damage-types"] ?? [];
  problems.check(types.length && types.every(t => typeof t === "string"), file, "damage-types", "must be a list of names");
  problems.check(new Set(types).size === types.length, file, "damage-types", "a type is listed twice");
  return types;
}

function buildRaces(doc, skillKeys, classKeys, problems) {
  const file = "races.yaml";
  const races = {};
  for ( const entry of doc?.races ?? [] ) {
    const r = camelKeys(entry);
    if ( !problems.check(r.name, file, "races", "an entry has no name") ) continue;
    const where = r.name;
    const key = slugify(r.name);
    problems.check(!races[key], file, where, "listed twice");
    problems.check(isInt(r.speed) && (r.speed > 0), file, where, "speed must be a whole number of feet");
    problems.check((r.darkvision === undefined) || isInt(r.darkvision), file, where, "darkvision must be a whole number of feet");
    checkAbilityMap(r.abilityMinimum, problems, file, where, "ability-minimum");
    checkAbilityMap(r.abilityMaximum, problems, file, where, "ability-maximum");
    const increase = r.abilityIncrease ?? {};
    if ( "choose" in increase ) {
      problems.check(isInt(increase.choose) && isInt(increase.maxEach), file, where, "ability-increase: choose and max-each must be whole numbers");
    }
    else checkAbilityMap(increase, problems, file, where, "ability-increase");

    races[key] = {
      key, name: r.name, speed: r.speed, darkvision: r.darkvision ?? 0,
      abilityMinimum: r.abilityMinimum ?? {}, abilityMaximum: r.abilityMaximum ?? {}, abilityIncrease: increase,
      skills: resolveNames(r.skills, skillKeys, problems, file, where, "skill"),
      languages: r.languages ?? null,
      classes: r.classes ? resolveNames(r.classes, classKeys, problems, file, where, "class") : null,
      traits: r.traits ?? []
    };
  }
  return races;
}

/** An armor, weapon or gear entry, with its cost and weight as numbers. */
function buildItem(entry, problems, file, where) {
  const item = camelKeys(entry);
  const name = item.name ?? "(unnamed)";
  problems.check(item.name, file, where, "an entry has no name");
  let costCp = 0;
  let weightLb = 0;
  try { costCp = parseCost(item.cost); }
  catch(err) { problems.add(file, `${where} > ${name}`, err.message); }
  try { weightLb = parseWeight(item.weight); }
  catch(err) { problems.add(file, `${where} > ${name}`, err.message); }
  return {key: slugify(name), ...item, cost: item.cost ?? null, costCp, weight: item.weight ?? null, weightLb};
}

function checkUniqueKeys(items, problems, file, where) {
  const seen = new Set();
  for ( const item of items ) {
    problems.check(!seen.has(item.key), file, `${where} > ${item.name}`, "listed twice");
    seen.add(item.key);
  }
}

function buildEquipment(equipmentDoc, gearDoc, problems) {
  const armor = (equipmentDoc?.armor ?? []).map(e => buildItem(e, problems, "equipment.yaml", "armor"));
  // Damage is a formula, so text even when YAML reads it as a number (the blowgun's "1").
  const weapons = (equipmentDoc?.weapons ?? []).map(e => buildItem(e, problems, "equipment.yaml", "weapons"))
    .map(w => (w.damage === undefined ? w : {...w, damage: String(w.damage)}));
  const gear = [
    ...(gearDoc?.["adventuring-gear"] ?? []).map(e => ({...buildItem(e, problems, "gear.yaml", "adventuring-gear"), category: "Adventuring Gear"})),
    ...(gearDoc?.tools ?? []).map(e => ({...buildItem(e, problems, "gear.yaml", "tools"), category: "Tools"}))
  ];
  checkUniqueKeys(armor, problems, "equipment.yaml", "armor");
  checkUniqueKeys(weapons, problems, "equipment.yaml", "weapons");
  checkUniqueKeys(gear, problems, "gear.yaml", "gear");

  const gearKeys = new Map(gear.map(g => [g.name.toLowerCase(), g.key]));
  for ( const item of gear ) {
    const where = `gear > ${item.name}`;
    if ( item.bundle !== undefined ) problems.check(isInt(item.bundle) && (item.bundle > 1), "gear.yaml", where, "bundle must be a whole number above 1");
    if ( item.uses !== undefined ) problems.check(isInt(item.uses) && (item.uses > 0), "gear.yaml", where, "uses must be a whole number above 0");
    if ( !item.light ) continue;
    const light = item.light;
    problems.check(isInt(light.bright) && isInt(light.dim), "gear.yaml", where, "light: bright and dim must be whole numbers of feet");
    problems.check([undefined, "cone"].includes(light.shape), "gear.yaml", where, "light: shape must be cone or omitted");
    try { light.burnsMinutes = parseDuration(light.burns); }
    catch(err) { problems.add("gear.yaml", where, `light: ${err.message}`); }
    if ( light.fuel ) light.fuel = resolveNames([light.fuel], gearKeys, problems, "gear.yaml", where, "fuel item")[0];
  }
  return {armor, weapons, gear};
}

function buildEncumbrance(doc, problems) {
  const file = "encumbrance.yaml";
  const rule = camelKeys(doc ?? {});
  for ( const field of ["carryingCapacity", "pushDragLift"] ) {
    problems.check((typeof rule[field] === "number") && (rule[field] > 0), file, field, "must be a positive number");
  }
  const levels = (rule.levels ?? []).map(level => ({
    name: level.name, above: level.above, speed: level.speed ?? 0, disadvantage: level.disadvantage ?? []
  }));
  levels.forEach((level, i) => {
    const where = `levels > ${level.name ?? i + 1}`;
    problems.check(level.name, file, where, "needs a name");
    problems.check(typeof level.above === "number", file, where, "above must be a number");
    problems.check(isInt(level.speed), file, where, "speed must be a whole number of feet");
    for ( const a of level.disadvantage ) problems.check(ABILITY_KEYS.includes(a), file, where, `"${a}" is not an ability`);
    if ( i > 0 ) problems.check(level.above > levels[i - 1].above, file, where, "levels must be in rising order");
  });
  return {
    carryingCapacity: rule.carryingCapacity, pushDragLift: rule.pushDragLift, levels,
    ...(rule.guess ? {guess: rule.guess} : {})
  };
}

function buildAlignments(doc, problems) {
  const file = "alignments.yaml";
  const alignments = {};
  for ( const entry of doc?.alignments ?? [] ) {
    if ( !problems.check(entry.name && entry.abbreviation, file, "alignments", "each entry needs a name and an abbreviation") ) continue;
    const key = slugify(entry.name);
    problems.check(!alignments[key], file, entry.name, "listed twice");
    alignments[key] = {key, name: entry.name, abbreviation: entry.abbreviation};
  }
  return alignments;
}

function buildRest(doc, problems) {
  const file = "rest.yaml";
  const arrangements = {};
  for ( const entry of camelKeys(doc?.arrangements ?? []) ) {
    if ( !problems.check(entry.name, file, "arrangements", "an entry has no name") ) continue;
    const key = slugify(entry.name);
    problems.check(!arrangements[key], file, entry.name, "listed twice");
    problems.check(isInt(entry.dc), file, entry.name, "dc must be a whole number");
    if ( entry.exposureDc !== undefined ) {
      problems.check(isInt(entry.exposureDc) && (entry.exposureDc < entry.dc), file, entry.name,
        "exposure-dc must be a whole number below dc");
    }
    arrangements[key] = {key, name: entry.name, dc: entry.dc, exposureDc: entry.exposureDc ?? null};
  }
  problems.check(Object.keys(arrangements).length, file, "arrangements", "no entries");
  const disadvantage = doc?.disadvantage ?? [];
  problems.check(disadvantage.every(d => typeof d === "string"), file, "disadvantage", "must be a list of text");
  return {arrangements, disadvantage};
}

/* -------------------------------------------- */

/** The YAML files read, by the key they load into. */
export const DATA_FILES = Object.freeze({
  abilityModifiers: "ability-modifiers.yaml",
  proficiency: "proficiency.yaml",
  skills: "skills.yaml",
  classes: "classes.yaml",
  races: "races.yaml",
  equipment: "equipment.yaml",
  gear: "gear.yaml",
  encumbrance: "encumbrance.yaml",
  alignments: "alignments.yaml",
  rest: "rest.yaml",
  damageTypes: "damage-types.yaml"
});

/**
 * Read, validate and normalize the rules data.
 * @param {string} [dir]  The Rules/data directory
 * @returns {Promise<object>}
 * @throws {Error} listing every problem found
 */
export async function loadRulesData(dir=DATA_DIR) {
  const docs = {};
  for ( const [key, file] of Object.entries(DATA_FILES) ) {
    const text = await readFile(path.join(dir, file), "utf8");
    try { docs[key] = YAML.parse(text); }
    catch(err) { throw new Error(`${file}: ${err.message}`, {cause: err}); }
  }

  const problems = new Problems();
  const abilityModifiers = buildAbilityModifiers(docs.abilityModifiers, problems);
  const proficiency = buildProficiency(docs.proficiency, problems);
  const skills = buildSkills(docs.skills, problems);
  const skillKeys = new Map(Object.values(skills).map(s => [s.name.toLowerCase(), s.key]));
  const {classes, spellcastingAbilities, spellSaveDc} = buildClasses(docs.classes, skillKeys, problems);
  const classKeys = new Map(Object.values(classes).map(c => [c.name.toLowerCase(), c.key]));
  const races = buildRaces(docs.races, skillKeys, classKeys, problems);
  const equipment = buildEquipment(docs.equipment, docs.gear, problems);
  const encumbrance = buildEncumbrance(docs.encumbrance, problems);
  const alignments = buildAlignments(docs.alignments, problems);
  const rest = buildRest(docs.rest, problems);
  const damageTypes = buildDamageTypes(docs.damageTypes, problems);
  problems.throwIfAny();

  return {
    abilityModifiers, proficiency, skills, spellcastingAbilities, spellSaveDc, classes, races, alignments, equipment,
    encumbrance, rest, damageTypes
  };
}

/**
 * Every value marked `guess` in the data, for the build summary.
 * @returns {{file: string, name: string, guess: string}[]}
 */
export function listGuesses(data) {
  const guesses = [];
  const guessedLevels = data.proficiency.filter(r => r.guess);
  if ( guessedLevels.length ) {
    guesses.push({
      file: "proficiency.yaml",
      name: `levels ${guessedLevels[0].level}-${guessedLevels.at(-1).level}`,
      guess: guessedLevels[0].guess
    });
  }
  for ( const s of Object.values(data.skills) ) if ( s.guess ) guesses.push({file: "skills.yaml", name: s.name, guess: s.guess});
  for ( const c of Object.values(data.classes) ) {
    if ( c.guess ) guesses.push({file: "classes.yaml", name: c.name, guess: c.guess});
    if ( c.spellcasting?.guess ) guesses.push({file: "classes.yaml", name: `${c.name} spellcasting`, guess: c.spellcasting.guess});
  }
  if ( data.spellSaveDc.guess ) guesses.push({file: "classes.yaml", name: "spell save DC", guess: data.spellSaveDc.guess});
  if ( data.encumbrance.guess ) guesses.push({file: "encumbrance.yaml", name: "the whole rule", guess: data.encumbrance.guess});
  return guesses;
}

/** The text of system/generated/rules-data.mjs. */
export function renderModule(data) {
  return [
    "// GENERATED by FoundrySystem/tools/build-data.mjs from Rules/data/*.yaml.",
    "// Do not edit: change the YAML and run `npm run build` in FoundrySystem/.",
    `export default ${JSON.stringify(data, null, 2)};`,
    ""
  ].join("\n");
}
