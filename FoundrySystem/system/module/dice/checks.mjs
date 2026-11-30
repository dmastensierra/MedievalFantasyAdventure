/**
 * Rolling a character's d20 checks and posting them to chat.
 *
 * Every check follows the sheet's two toggles: Advantage / Normal /
 * Disadvantage picks the d20, and Public / To Judge picks who sees the
 * message. The bonuses come from the character's derived data, so what the
 * sheet shows is what is rolled.
 *
 * Uses Foundry's Roll and ChatMessage, so it runs in Foundry, or in the tests
 * with stand-ins for those two.
 */
import {MFA} from "../config.mjs";
import {EXHAUSTION_CHECK_PENALTY} from "../rules/character.mjs";
import {encumbranceAdvantage} from "../rules/encumbrance.mjs";
import {
  DEATH_SAVE, MESSAGE_MODES, checkFormula, combineAdvantage, deathSaveResult, goodRestResult
} from "../rules/checks.mjs";

const localize = key => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const abilityName = key => localize(MFA.abilities[key].label);
const abilityAbbreviation = key => localize(MFA.abilities[key].abbreviation);

/** Labels for each check, shared with the sheet's tooltips. */
export const checkLabel = {
  ability: ability => format("MFA.Check.Ability", {ability: abilityName(ability)}),
  save: ability => format("MFA.Check.Save", {ability: abilityName(ability)}),
  skill: (skill, ability) => format("MFA.Check.Skill", {skill: MFA.skills[skill].name, ability: abilityAbbreviation(ability)}),
  initiative: () => localize("MFA.Check.Initiative"),
  deathSave: () => localize("MFA.Check.DeathSave"),
  morale: () => localize("MFA.Morale.Check")
};

/** The d20 a roll kept: the higher or lower of two with advantage or disadvantage. */
export function naturalD20(roll) {
  const results = roll.dice[0]?.results ?? [];
  const kept = results.find(r => (r.active !== false) && !r.discarded) ?? results[0];
  return kept?.result ?? null;
}

/**
 * Roll a d20 check, without posting it.
 * @param {Actor} actor
 * @param {object} options
 * @param {number} options.bonus
 * @param {number|null} [options.dc]  for checks against a known DC
 * @param {string} [options.advantage]  overrides the sheet's toggle
 * @returns {Promise<{roll: Roll, advantage: string, natural: number|null, total: number,
 *   dc: number|null, success: boolean|null}>}
 */
export async function evaluateCheck(actor, {bonus, dc=null, advantage}) {
  advantage ??= actor.system.rollOptions.advantage;
  const roll = await new Roll(checkFormula(advantage, bonus)).evaluate();
  return {
    roll, advantage, dc,
    natural: naturalD20(roll),
    total: roll.total,
    success: dc === null ? null : roll.total >= dc
  };
}

/**
 * Post an evaluated check to chat: "Dexterity save · Advantage · DC 10 · Success · Natural 20".
 * @param {Actor} actor
 * @param {object} check     from evaluateCheck()
 * @param {object} options
 * @param {string} options.label
 * @param {string[]} [options.notes]  anything more to say, appended in order
 */
export function postCheck(actor, check, {label, notes=[]}) {
  const parts = [label];
  if ( check.advantage === "advantage" ) parts.push(localize("MFA.Roll.Advantage"));
  if ( check.advantage === "disadvantage" ) parts.push(localize("MFA.Roll.Disadvantage"));
  if ( check.dc !== null ) {
    parts.push(format("MFA.Check.VsDC", {dc: check.dc}), localize(check.success ? "MFA.Check.Success" : "MFA.Check.Failure"));
  }
  if ( check.natural === 20 ) parts.push(localize("MFA.Check.Natural20"));
  else if ( check.natural === 1 ) parts.push(localize("MFA.Check.Natural1"));
  parts.push(...notes);
  return check.roll.toMessage(
    {speaker: ChatMessage.getSpeaker({actor}), flavor: parts.join(" · ")},
    {messageMode: MESSAGE_MODES[actor.system.rollOptions.audience] ?? MESSAGE_MODES.public}
  );
}

/** Roll a check and post it. */
export async function rollCheck(actor, {label, bonus, dc, advantage, notes}) {
  const check = await evaluateCheck(actor, {bonus, dc, advantage});
  await postCheck(actor, check, {label, notes});
  return check;
}

/**
 * The d20 for a roll with an ability: the sheet's toggle, and disadvantage
 * while encumbrance says so (Str, Dex and Con when heavily encumbered).
 * @returns {{advantage: string, notes: string[]}}  notes: why, for the chat message
 */
export function abilityAdvantage(actor, ability) {
  const load = encumbranceAdvantage(actor.system.encumbrance, ability);
  return {
    advantage: combineAdvantage(actor.system.rollOptions.advantage, load),
    notes: load === "disadvantage" ? [format("MFA.Roll.Encumbered", {level: actor.system.encumbrance.level})] : []
  };
}

/** An ability check: the modifier, less exhaustion, plus Jack of All Trades for bards. */
export function rollAbilityCheck(actor, ability) {
  return rollCheck(actor, {label: checkLabel.ability(ability), bonus: actor.system.abilities[ability].check,
    ...abilityAdvantage(actor, ability)});
}

/** A saving throw. */
export function rollSave(actor, ability) {
  return rollCheck(actor, {label: checkLabel.save(ability), bonus: actor.system.abilities[ability].save,
    ...abilityAdvantage(actor, ability)});
}

/**
 * A skill check. A skill on the sheet uses its total for the attribute; the
 * judge may call for an attribute the skill does not list, which uses the
 * same proficiency. A skill not on the sheet is a check without proficiency.
 * @param {Actor} actor
 * @param {string} skillKey
 * @param {string} [ability]  defaults to the skill's first attribute
 */
export function rollSkill(actor, skillKey, ability) {
  const skill = MFA.skills[skillKey];
  if ( !skill ) throw new Error(`Unknown skill "${skillKey}"`);
  if ( actor.type === "monster" ) return rollMonsterSkill(actor, skillKey, ability);
  ability ??= skill.abilities[0];
  const {abilities, skills, exhaustion} = actor.system;
  const row = [...skills.core, ...skills.ancillary].find(r => r.key === skillKey);
  let bonus = abilities[ability].check;
  const {advantage, notes} = abilityAdvantage(actor, ability);
  if ( row ) {
    const listed = row.values.find(v => v.ability === ability);
    bonus = listed?.total ?? ((abilities[ability].mod ?? 0) + row.bonus - (exhaustion * EXHAUSTION_CHECK_PENALTY));
  }
  else notes.push(localize("MFA.Check.NotProficient"));
  return rollCheck(actor, {label: checkLabel.skill(skillKey, ability), bonus, advantage, notes});
}

/**
 * A monster's skill: the total its stat block gives, or a plain ability check
 * for a skill it does not list.
 */
function rollMonsterSkill(actor, skillKey, ability) {
  const rows = actor.system.skills.filter(r => r.key === skillKey);
  const row = rows.find(r => !ability || (r.ability === ability)) ?? null;
  ability ??= row?.ability ?? MFA.skills[skillKey].abilities[0];
  const notes = row ? [] : [localize("MFA.Check.NotProficient")];
  return rollCheck(actor, {label: checkLabel.skill(skillKey, ability), bonus: row ? row.total : actor.system.abilities[ability].check, notes});
}

/**
 * A morale check: a d20 plus the creature's morale against the DC for what
 * has happened to its side (12-encounters-and-combat.md, Morale). Player
 * characters never check morale; nor do creatures marked as never checking it.
 * @param {Actor} actor  a monster
 * @param {object} options
 * @param {number} options.dc
 * @param {string} [options.advantage]  the Judge's call, when one side has a clear advantage
 * @returns {Promise<object|null>}  null if the creature does not check morale
 */
export async function rollMorale(actor, {dc, advantage}={}) {
  const morale = actor.system.morale;
  if ( !morale || morale.never ) {
    ui.notifications.warn(format("MFA.Morale.Never", {name: actor.name}));
    return null;
  }
  const check = await evaluateCheck(actor, {bonus: morale.value, dc, advantage});
  await postCheck(actor, check, {label: checkLabel.morale(), notes: [localize(check.success ? "MFA.Morale.Holds" : "MFA.Morale.Breaks")]});
  return check;
}

/**
 * Initiative. In a combat the roll goes to the combat tracker; otherwise it is
 * posted like any other check.
 */
export function rollInitiative(actor) {
  if ( actor.inCombat ) return actor.rollInitiative({rerollInitiative: true});
  return rollCheck(actor, {label: checkLabel.initiative(), bonus: actor.system.initiative.total});
}

/**
 * A death save: DC 10, adjusted only by the Constitution modifier. A failure
 * costs 3 hit points, and at -10 or fewer the character is dead.
 * @returns {Promise<object|null>}  null if the character is not at 0 hit points or fewer
 */
export async function rollDeathSave(actor) {
  const hp = actor.system.hp.value;
  if ( hp > 0 ) {
    ui.notifications.warn(format("MFA.Death.NotDying", {name: actor.name}));
    return null;
  }
  const check = await evaluateCheck(actor, {bonus: actor.system.abilities.con.mod ?? 0, dc: DEATH_SAVE.dc});
  const result = deathSaveResult(hp, check.success);
  const notes = [];
  if ( result.lost ) {
    notes.push(format("MFA.Death.LosesHP", {lost: result.lost, hp: result.hp}));
    await actor.update({"system.hp.value": result.hp});
  }
  if ( result.dead ) notes.push(format("MFA.Death.Dies", {name: actor.name}));
  await postCheck(actor, check, {label: checkLabel.deathSave(), notes});
  return {...check, ...result};
}

/**
 * The good rest check: a Constitution check against the DC for where the
 * character slept, at disadvantage if any listed circumstance applies.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} options.arrangement     a key of CONFIG.MFA.rest.arrangements
 * @param {string[]} [options.disadvantage]  the circumstances that apply
 */
export async function rollGoodRest(actor, {arrangement, disadvantage=[]}) {
  const place = MFA.rest.arrangements[arrangement];
  if ( !place ) throw new Error(`Unknown sleeping arrangement "${arrangement}"`);
  const advantage = combineAdvantage(actor.system.rollOptions.advantage, disadvantage.length ? "disadvantage" : "normal");
  const check = await evaluateCheck(actor, {bonus: actor.system.abilities.con.check, dc: place.dc, advantage});
  const result = goodRestResult(check.total, place);
  const notes = [localize(result.goodRest ? "MFA.Rest.Good" : "MFA.Rest.NotGood")];
  if ( result.exposure !== null ) {
    notes.push(format(result.exposure ? "MFA.Rest.ExposureMade" : "MFA.Rest.ExposureMissed", {dc: place.exposureDc}));
  }
  await postCheck(actor, check, {label: format("MFA.Check.GoodRest", {arrangement: place.name}), notes});
  return {...check, ...result};
}
