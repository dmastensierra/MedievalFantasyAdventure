/**
 * Monsters for the Monsters compendium, from Rules/data/monsters/*.yaml.
 *
 * A stat block's printed numbers are the SRD's. What goes into the
 * compendium is what the SRD worked them out from: which ability an attack,
 * save or skill uses, the proficiency bonus, and anything extra (a magic
 * weapon's +1). The monster's sheet then works the numbers out again with
 * MFA's ability modifiers (README, Rules decisions: monster attack bonuses).
 *
 * Attack lines are read from the actions' text: "_Melee Weapon Attack:_ +5 to
 * hit, reach 5 ft., one target. _Hit:_ 9 (1d12 + 3) slashing damage." and
 * actions that call for a saving throw ("must make a DC 13 Dexterity saving
 * throw, taking 22 (4d10) fire damage on a failed save").
 */
import {readFile, readdir} from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import {ABILITY_KEYS} from "../../system/module/rules/abilities.mjs";
import {averageRoll, proficiencyForChallenge, srdModifier} from "../../system/module/rules/monster.mjs";
import {typstToHtml} from "./markup.mjs";
import {DATA_DIR, slugify} from "./rules-data.mjs";

const ABILITY_NAMES = Object.freeze({
  Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha"
});

/** The ability the SRD uses for each of its skills, which its printed bonuses were worked out with. */
const SRD_SKILL_ABILITIES = Object.freeze({
  "acrobatics": "dex", "animal-handling": "wis", "arcana": "int", "athletics": "str", "deception": "cha",
  "history": "int", "insight": "wis", "intimidation": "cha", "investigation": "int", "medicine": "wis",
  "nature": "int", "perception": "wis", "performance": "cha", "persuasion": "cha", "religion": "int",
  "sleight-of-hand": "dex", "stealth": "dex", "survival": "wis"
});

/** Which ability a save DC in an action most likely comes from, in the order to try them. */
const SAVE_DC_ABILITIES = Object.freeze(["con", "int", "wis", "cha", "str", "dex"]);

/** Typst dashes: "Recharge 5--6" -> "Recharge 5–6". */
const dashes = text => String(text ?? "").replaceAll("---", "—").replaceAll("--", "–");

/** An action's text on one line, without Typst emphasis. */
const plain = text => dashes(text).replace(/\s+/g, " ").replace(/[_*]/g, "").trim();

/**
 * Every monster, with the folder it goes in: its file's creature type.
 * @param {string} [dir]  the Rules/data/monsters directory
 * @returns {Promise<object[]>}  the YAML entries, plus key and group
 */
export async function loadMonsters(dir=path.join(DATA_DIR, "monsters")) {
  const monsters = [];
  for ( const file of (await readdir(dir)).filter(f => f.endsWith(".yaml")).sort() ) {
    const doc = YAML.parse(await readFile(path.join(dir, file), "utf8"));
    const type = path.basename(file, ".yaml");
    const group = type.charAt(0).toUpperCase() + type.slice(1);
    for ( const m of doc?.monsters ?? [] ) monsters.push({...m, key: slugify(m.name), group});
  }
  return monsters;
}

/** Armor class: "13 (hide armor)" -> {value: 13, note: "hide armor"}. */
export function parseMonsterAc(text) {
  const value = String(text ?? "").trim();
  const match = value.match(/^(\d+)\s*(.*)$/);
  if ( !match ) return {value: 10, note: value};
  const note = match[2].trim();
  return {value: Number(match[1]), note: note.match(/^\(([^()]*)\)$/)?.[1] ?? note};
}

/** Saving throw proficiencies: "Con +6, Int +8" -> {con, int}. */
export function parseSaves(text) {
  return new Set([...String(text ?? "").matchAll(/\b(Str|Dex|Con|Int|Wis|Cha)\b/g)].map(m => m[1].toLowerCase()));
}

/**
 * Skills: "Medicine +4, Religion +2". Each keeps what the SRD added on top of
 * its ability modifier (proficiency, or expertise), and uses the ability the
 * rules give the skill: the SRD's, if the skill has it, otherwise its first.
 * @param {string} text
 * @param {Record<string, number>} scores    ability scores
 * @param {Record<string, object>} ruleSkills  CONFIG.MFA.skills
 * @returns {{skills: {key: string, ability: string, bonus: number}[], unread: string[]}}
 */
export function parseSkills(text, scores, ruleSkills) {
  const skills = [];
  const unread = [];
  for ( const part of String(text ?? "").split(",").map(p => p.trim()).filter(Boolean) ) {
    // "Stealth +4 (+6 in dim light or darkness)": the trait that gives the +6 says so.
    const match = part.match(/^([A-Za-z' ]+?) ([+-]\d+)(?: \([^)]*\))?$/);
    const key = match ? slugify(match[1]) : "";
    const rule = ruleSkills[key];
    if ( !rule ) {
      unread.push(part);
      continue;
    }
    const srdAbility = SRD_SKILL_ABILITIES[key] ?? rule.abilities[0];
    const ability = rule.abilities.includes(srdAbility) ? srdAbility : rule.abilities[0];
    skills.push({key, ability, bonus: Number(match[2]) - srdModifier(scores[srdAbility])});
  }
  return {skills, unread};
}

/**
 * The damage an action deals: its first damage, and one added with "plus"
 * ("9 (1d12 + 3) slashing damage plus 3 (1d6) fire damage"). A damage given
 * as an alternative ("or 8 (1d10 + 3) slashing damage if used with two
 * hands") is left to the text.
 * @param {string} text
 * @param {string[]} damageTypes  CONFIG.MFA.damageTypes
 * @returns {{dice: string, flat: number, type: string}[]}  at most two
 */
export function parseDamage(text, damageTypes) {
  const types = damageTypes.map(t => t.toLowerCase()).join("|");
  const pattern = new RegExp(`(?:(\\d+) \\((\\d+d\\d+)(?:\\s*([+\\-−–])\\s*(\\d+))?\\)|\\b(\\d+)) (${types}) damage`, "gi");
  const found = [...text.matchAll(pattern)].map(m => ({
    dice: m[2] ?? "",
    flat: m[2] ? (m[4] ? Number(m[4]) * (m[3] === "+" ? 1 : -1) : 0) : Number(m[5]),
    type: damageTypes.find(t => t.toLowerCase() === m[6].toLowerCase()),
    plus: /plus $/.test(text.slice(Math.max(0, m.index - 5), m.index))
  }));
  if ( !found.length ) return [];
  const extra = found.slice(1).find(d => d.plus);
  return [found[0], ...(extra ? [extra] : [])].map(({dice, flat, type}) => ({dice, flat, type}));
}

/** A damage set for an attack line. */
function damageSet({dice, flat, type}, ability, bonus) {
  return {enabled: true, formula: dice || String(flat), ability: dice ? ability : "", bonus: dice ? bonus : 0, type};
}

/** No damage. */
const noDamage = () => ({enabled: false, formula: "", ability: "", bonus: 0, type: ""});

/**
 * An attack line from an action, or null for an action that is neither an
 * attack nor a saving throw (Multiattack, most traits).
 * @param {{name: string, text: string}} action
 * @param {object} monster
 * @param {Record<string, number>} monster.scores   ability scores
 * @param {number} monster.proficiency
 * @param {string[]} monster.damageTypes
 * @param {number} monster.saveDcBase               CONFIG.MFA.spellSaveDc.base
 * @returns {object|null}  an attack line's fields, without its id
 */
export function attackFromAction(action, {scores, proficiency, damageTypes, saveDcBase}) {
  const text = dashes(action.text).replace(/\s+/g, " ").trim();
  const attack = text.match(/^_(Melee or Ranged|Melee|Ranged) (Weapon|Spell) Attack:_ ([+-]\d+) to hit\b(.*?)_Hit:_ (.*)$/);
  const save = text.match(/DC (\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/);
  if ( !attack && !save ) return null;
  const srd = ability => srdModifier(scores[ability]);

  // Which ability the attack uses: of those usual for the kind of attack, the
  // one the SRD's bonus works out from, or else comes closest to. What is left
  // over (a magic weapon's +1) is kept as a bonus.
  let toHit = {enabled: false, ability: "", proficiency: "none", bonus: 0, critical: 20};
  let ability = "";
  if ( attack ) {
    const [, reach, kind, bonus] = attack;
    const order = kind === "Spell" ? ["int", "wis", "cha"].sort((a, b) => scores[b] - scores[a])
      : (reach === "Ranged" ? ["dex", "str"] : ["str", "dex"]);
    const left = a => Number(bonus) - srd(a) - proficiency;
    ability = order.reduce((best, a) => (Math.abs(left(a)) < Math.abs(left(best)) ? a : best));
    toHit = {enabled: true, ability, proficiency: "proficient", bonus: left(ability), critical: 20};
  }

  // Damage: an attack's own damage adds the attack's ability as the SRD's
  // does; anything more is the magic weapon's bonus again, or a fixed amount.
  // Damage the saving throw is against ("taking 9 (2d8) poison damage on a
  // failed save") comes after the attack's own.
  const body = attack ? attack[5] : text;
  const cut = save ? body.indexOf(save[0]) : -1;
  const hitDamage = parseDamage(cut >= 0 ? body.slice(0, cut) : body, damageTypes).map(d => {
    const extra = d.flat - (ability ? srd(ability) : 0);
    if ( ability && ((extra === 0) || ((extra > 0) && (extra === toHit.bonus))) ) return damageSet(d, ability, extra);
    return damageSet(d, "", d.flat);
  });
  const saveDamage = cut >= 0 ? parseDamage(body.slice(cut), damageTypes).slice(0, 1).map(d => damageSet(d, "", d.flat)) : [];
  const damage = [...hitDamage, ...saveDamage].slice(0, 2);
  const halved = hitDamage.length ? saveDamage[0] : null;  // the save halves only its own damage

  // A saving throw: its DC is worked out from an ability as the SRD's was,
  // where one gives the printed DC, so it follows MFA's modifiers too.
  let saveFields = {enabled: false, ability: "dex", dcSource: "fixed", dc: 10, effect: ""};
  if ( save ) {
    const dc = Number(save[1]);
    const from = SAVE_DC_ABILITIES.find(a => saveDcBase + proficiency + srd(a) === dc);
    const after = text.slice(save.index + save[0].length).split(/\.(?: |$)/)[0].replace(/^[,;]?\s*/, "");
    const half = /half as much damage/.test(after);
    const effect = half ? (halved ? `half the ${halved.type.toLowerCase()} damage on a success` : "half damage on a success")
      : after.replace(/[_*]/g, "");
    saveFields = {enabled: true, ability: ABILITY_NAMES[save[2]], dcSource: from ? `ability:${from}` : "fixed", dc, effect};
  }

  // Reach in MFA is half the SRD's: most creatures reach 2.5 feet, as a
  // 2.5-foot square is MFA's 5-foot square (12-encounters-and-combat.md).
  const where = attack ? attack[4] : text;
  const reach = where.match(/reach (\d+) ft/);
  const range = attack ? where.match(/range (\d+(?:\/\d+)?) ft/) : text.match(/(\d+)-foot (cone|line|cube|sphere|radius)|within (\d+) feet/);
  const rangeText = [
    reach ? `reach ${Number(reach[1]) / 2} ft.` : "",
    range ? (attack ? `range ${range[1]} ft.` : range[0]) : ""
  ].filter(Boolean).join(" or ");

  return {
    name: dashes(action.name),
    range: rangeText,
    spellId: "",
    toHit,
    damage: damage[0] ?? noDamage(),
    damage2: damage[1] ?? noDamage(),
    save: saveFields,
    description: plain(action.text)
  };
}

/** Traits, actions and the like as HTML: each starts with its name in bold italics. */
export function entriesHtml(entries) {
  return (entries ?? []).map(({name, text}) => typstToHtml(name ? `*_${dashes(name)}._* ${dashes(text)}` : dashes(text)))
    .join("\n");
}

/**
 * A monster's data for its compendium entry.
 * @param {object} monster        a Rules/data/monsters entry
 * @param {object} rules          the rules data: skills, damageTypes, spellSaveDc
 * @param {Function} [attackId]   an id for the monster's nth attack line
 * @returns {{system: object, attacks: number, problems: string[]}}
 */
export function monsterSystem(monster, rules, attackId=i => `attack${i}`) {
  const problems = [];
  const scores = Object.fromEntries(ABILITY_KEYS.map(key => [key, Number(monster.abilities?.[key] ?? 10)]));
  const proficiency = proficiencyForChallenge(monster["srd-cr"]);
  const saves = parseSaves(monster.saves);
  const {skills, unread} = parseSkills(monster.skills, scores, rules.skills);
  if ( unread.length ) problems.push(`skills: could not read "${unread.join(", ")}"`);
  const read = {scores, proficiency, damageTypes: rules.damageTypes, saveDcBase: rules.spellSaveDc.base};
  const attacks = [...(monster.actions ?? []), ...(monster.reactions ?? [])]
    .map(action => attackFromAction(action, read))
    .filter(Boolean)
    .map((attack, i) => ({id: attackId(i), ...attack}));
  const hp = averageRoll(monster.hp) ?? 1;
  const never = monster.morale === "never";

  return {
    attacks: attacks.length,
    problems,
    system: {
      size: String(monster.size ?? "Medium").toLowerCase(),
      kind: monster.kind ?? "",
      alignment: monster.alignment ?? "",
      morale: {value: never ? 0 : Number(monster.morale ?? 0), never},
      proficiency,
      rollOptions: {audience: "judge", advantage: "normal"},
      abilities: Object.fromEntries(ABILITY_KEYS.map(key => [key, {value: scores[key], saveProficient: saves.has(key)}])),
      skills,
      hp: {value: hp, max: hp, formula: String(monster.hp ?? "")},
      ac: parseMonsterAc(monster.ac),
      speed: String(monster.speed ?? ""),
      exhaustion: 0,
      senses: monster.senses ?? "",
      languages: monster.languages ?? "",
      vulnerabilities: monster["damage-vulnerabilities"] ?? "",
      resistances: monster["damage-resistances"] ?? "",
      immunities: monster["damage-immunities"] ?? "",
      conditionImmunities: monster["condition-immunities"] ?? "",
      attacks,
      modifiers: [],
      traits: entriesHtml(monster.traits),
      actions: entriesHtml(monster.actions),
      reactions: entriesHtml(monster.reactions),
      legendary: entriesHtml(monster["legendary-actions"]),
      notes: ""
    }
  };
}
