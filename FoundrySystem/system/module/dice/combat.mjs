/**
 * The order of combat in Foundry (12-encounters-and-combat.md, 14-magic.md):
 * rolling initiative, alone or as a group; spells begun in combat, and the
 * card when they take effect; and the morale checks a side makes.
 *
 * A combatant keeps its initiative group, whether it leads its side, and the
 * spell it is casting in flags: flags.mfa.group, .leader and .casting. The
 * combat keeps the morale checks each side has made in flags.mfa.morale.
 *
 * Uses Foundry's Roll and ChatMessage, so it runs in Foundry, or in the tests
 * with stand-ins for those two.
 */
import {MESSAGE_MODES} from "../rules/checks.mjs";
import {
  castingDue, castingEffect, castingStart, castingUnderway, initiativeRolls, isCasualty, moraleCheck, sideOf
} from "../rules/combat.mjs";
import {evaluateCheck} from "./checks.mjs";

/** The flag scope: the system's id. */
export const FLAGS = "mfa";

export const INITIATIVE_CARD = "systems/mfa/templates/chat/initiative.hbs";
export const CASTING_CARD = "systems/mfa/templates/chat/casting.hbs";
export const MORALE_CARD = "systems/mfa/templates/chat/morale.hbs";

const localize = key => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);
const render = (template, data) => foundry.applications.handlebars.renderTemplate(template, data);

/** A combatant's initiative group, "" for none. */
export const groupOf = combatant => String(combatant?.getFlag?.(FLAGS, "group") ?? "").trim();

/** Whether a combatant leads its side: its fall calls for a morale check. */
export const isLeader = combatant => Boolean(combatant?.getFlag?.(FLAGS, "leader"));

/** The spell a combatant is casting, or null. */
export const castingOf = combatant => combatant?.getFlag?.(FLAGS, "casting") ?? null;

/** Where a combat has got to: its round, and the count of the turn it is on. */
export const combatPoint = combat => ({round: combat.round, count: combat.combatant?.initiative ?? null});

/* -------------------------------------------- */
/*  Initiative                                  */
/* -------------------------------------------- */

/**
 * What to roll for an initiative roll. Each combatant asked for rolls on
 * their own, unless they are in a group: a group rolls once for all its
 * members, and one joining a group that has already rolled takes its count.
 * @param {Combat} combat
 * @param {string[]} ids  the combatants asked for
 * @returns {{copy: {_id: string, initiative: number}[], rolls: {ids: string[], group: string, modifier: number}[]}}
 */
export function planInitiative(combat, ids) {
  const asked = new Set(ids);
  const copy = [];
  const toRoll = new Map();
  for ( const combatant of ids.map(id => combat.combatants.get(id)) ) {
    if ( !combatant?.isOwner ) continue;
    const group = groupOf(combatant);
    if ( !group ) {
      toRoll.set(combatant.id, combatant);
      continue;
    }
    const members = combat.combatants.filter(c => groupOf(c) === group);
    const rolled = members.find(c => !asked.has(c.id) && Number.isFinite(c.initiative));
    if ( rolled ) copy.push({_id: combatant.id, initiative: rolled.initiative});
    else for ( const member of members ) if ( member.isOwner ) toRoll.set(member.id, member);
  }
  const rolls = initiativeRolls([...toRoll.values()].map(c => ({
    id: c.id,
    group: groupOf(c),
    modifier: c.actor?.system.initiative?.total ?? 0,
    dex: c.actor?.system.abilities?.dex?.mod ?? null
  })));
  return {copy, rolls};
}

/**
 * Roll initiative, without saving it: a combatant's own roll is Foundry's
 * (1d20 + their initiative), a group's is 1d20 + the group's modifier.
 * @param {Combat} combat
 * @param {string[]} ids
 * @param {string|null} [formula]  instead of the system's, for a combatant's own roll
 * @returns {Promise<{updates: {_id: string, initiative: number}[], results: {ids: string[], group: string, roll: Roll}[]}>}
 */
export async function evaluateInitiative(combat, ids, formula=null) {
  const {copy, rolls} = planInitiative(combat, ids);
  const updates = [...copy];
  const results = [];
  for ( const entry of rolls ) {
    const roll = entry.group ? new Roll(`1d20 + ${entry.modifier}`)
      : combat.combatants.get(entry.ids[0]).getInitiativeRoll(formula);
    await roll.evaluate();
    updates.push(...entry.ids.map(_id => ({_id, initiative: roll.total})));
    results.push({...entry, roll});
  }
  return {updates, results};
}

/**
 * Post initiative as one card, highest first: what everyone can see, and a
 * second card for the Judge alone with hidden combatants.
 * @param {Combat} combat
 * @param {{ids: string[], group: string, roll: Roll}[]} results
 * @param {object} [options]
 * @param {number|null} [options.round]     the new round it was rolled for
 * @param {string} [options.messageMode]    for the card everyone can see
 */
export async function postInitiative(combat, results, {round=null, messageMode}={}) {
  const heading = round ? format("MFA.Initiative.Round", {round}) : localize("MFA.Initiative.Heading");
  const rows = results.map(({ids, group, roll}) => {
    const members = ids.map(id => combat.combatants.get(id)).filter(Boolean);
    return {
      total: roll.total,
      name: group || members[0]?.name || "",
      members: group ? members.map(m => m.name).join(", ") : "",
      formula: roll.formula,
      hidden: members.length > 0 && members.every(m => m.hidden),
      roll
    };
  }).sort((a, b) => b.total - a.total);
  const post = async (list, mode) => {
    if ( !list.length ) return null;
    const content = await render(INITIATIVE_CARD, {heading, rows: list});
    return ChatMessage.create({
      speaker: {alias: localize("MFA.Initiative.Speaker")}, content, rolls: list.map(r => r.roll),
      sound: CONFIG.sounds?.dice, flags: {core: {initiativeRoll: true}}
    }, {messageMode: mode});
  };
  await post(rows.filter(r => !r.hidden), messageMode ?? MESSAGE_MODES.public);
  await post(rows.filter(r => r.hidden), MESSAGE_MODES.judge);
}

/* -------------------------------------------- */
/*  Spells cast in combat                       */
/* -------------------------------------------- */

/** An actor's combatant in the combat being run, once it has started. */
export function castingCombatant(actor) {
  const combat = game.combat;
  if ( !combat?.started || !actor ) return null;
  return combat.getCombatantsByActor(actor)[0] ?? null;
}

/** When a spell begun now would take effect: "after count 12", "after count 16 next round". */
function effectText(start, effect) {
  if ( effect.round === start.round ) return format("MFA.Casting.AfterCount", {count: effect.count});
  if ( effect.round === start.round + 1 ) return format("MFA.Casting.AfterCountNextRound", {count: effect.count});
  return format("MFA.Casting.AfterCountInRound", {count: effect.count, round: effect.round});
}

/**
 * When a spell begun now would take effect, for the cast dialog to say.
 * @returns {string|null}  null if the actor is not in a started combat with initiative rolled
 */
export function castingPreview(actor, castingTime) {
  const combatant = castingCombatant(actor);
  if ( !combatant || !Number.isInteger(castingTime) ) return null;
  const start = castingStart(combatPoint(combatant.combat), combatant.initiative);
  return start ? effectText(start, castingEffect(start, castingTime)) : null;
}

/**
 * Begin casting a spell in combat. It takes effect its casting time in
 * counts after it is begun; the combat tracker shows when, and a card is
 * posted then, with a button for the casting check if there is one to make.
 * @param {Combatant} combatant
 * @param {object} casting
 * @param {string} casting.name           the spell's name
 * @param {number} casting.time           its casting time, in initiative counts
 * @param {string} [casting.spellId]      a character's spell item: the casting check is made when it takes effect
 * @param {string} [casting.attackId]     the attack line that casts it, rolled after the casting check
 * @param {object} [casting.options]      for the casting check: tier, armored
 * @returns {Promise<object|null>}  what was begun; null before the combatant has rolled initiative
 */
export async function beginCasting(combatant, {name, time, spellId="", attackId="", options={}}) {
  const combat = combatant.combat;
  const start = castingStart(combatPoint(combat), combatant.initiative);
  if ( !start ) {
    ui.notifications.warn(format("MFA.Casting.NoInitiative", {name: combatant.name}));
    return null;
  }
  const casting = {name, time, spellId, attackId, options, start, effect: castingEffect(start, time), damaged: false};
  await combatant.setFlag(FLAGS, "casting", casting);
  const actor = combatant.actor;
  const content = await render(CASTING_CARD, {
    text: format("MFA.Casting.Begins", {name: combatant.name, spell: name, when: effectText(start, casting.effect)}),
    note: "", button: ""
  });
  await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor, token: combatant.token}), content},
    {messageMode: MESSAGE_MODES[actor?.system.rollOptions?.audience] ?? MESSAGE_MODES.public});
  return casting;
}

/**
 * A spell taking effect: the card says so, and for a character's spell has
 * the button for the casting check, at disadvantage if the caster was hurt
 * while casting. The casting is cleared from the combatant.
 */
export async function completeCasting(combatant, casting) {
  await combatant.unsetFlag(FLAGS, "casting");
  const actor = combatant.actor;
  const check = Boolean(casting.spellId);
  const content = await render(CASTING_CARD, {
    text: format("MFA.Casting.TakesEffect", {name: combatant.name, spell: casting.name}),
    note: (check && casting.damaged) ? format("MFA.Casting.Damaged", {name: combatant.name}) : "",
    button: check ? localize("MFA.Casting.RollCheck") : ""
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({actor, token: combatant.token}), content,
    flags: {[FLAGS]: {casting: {...casting, actorUuid: actor?.uuid ?? null}}}
  }, {messageMode: MESSAGE_MODES[actor?.system.rollOptions?.audience] ?? MESSAGE_MODES.public});
}

/**
 * Every spell that has taken effect by a point in the combat, earliest first.
 * Run on the Judge's client as each turn starts and as each round ends.
 * @param {Combat} combat
 * @param {{round: number, count: number|null}} now
 */
export async function resolveCastings(combat, now) {
  const due = combat.combatants.contents
    .map(combatant => ({combatant, casting: castingOf(combatant)}))
    .filter(({casting}) => casting?.effect && castingDue(casting.effect, now))
    .sort((a, b) => (a.casting.effect.round - b.casting.effect.round) || (b.casting.effect.count - a.casting.effect.count));
  for ( const {combatant, casting} of due ) await completeCasting(combatant, casting);
  return due.length;
}

/**
 * Note that a caster took damage while casting, for the casting check's
 * disadvantage. Damage before the casting began does not count.
 * @param {Actor} actor
 */
export async function noteDamageWhileCasting(actor) {
  for ( const combat of game.combats ?? [] ) {
    if ( !combat.started ) continue;
    for ( const combatant of combat.getCombatantsByActor(actor) ) {
      const casting = castingOf(combatant);
      if ( casting && !casting.damaged && castingUnderway(casting.start, combatPoint(combat)) ) {
        await combatant.setFlag(FLAGS, "casting.damaged", true);
      }
    }
  }
}

/* -------------------------------------------- */
/*  Morale                                      */
/* -------------------------------------------- */

/** Whether a combatant is a casualty: down, defeated, or incapacitated. */
export function combatantCasualty(combatant) {
  const actor = combatant.actor;
  return isCasualty({hp: actor?.system.hp?.value ?? null, defeated: combatant.isDefeated, statuses: actor?.statuses ?? []});
}

/** Whether a combatant checks morale: a monster or NPC not marked as never checking it. Player characters never do. */
export const checksMorale = combatant => (combatant.actor?.type === "monster") && !combatant.actor.system.morale.never;

/** A combat's combatants by side, from their tokens' dispositions. */
export function combatSides(combat) {
  return Object.groupBy(combat.combatants.contents, c => sideOf(c.token?.disposition ?? c.actor?.prototypeToken?.disposition ?? -1));
}

/**
 * At the end of a round, each side that has lost enough, or its leader, is
 * called on to check morale: a card for the Judge, with a button to roll for
 * everyone on that side who checks it.
 * @param {Combat} combat
 * @returns {Promise<string[]>}  the sides called on
 */
export async function callForMorale(combat) {
  const made = foundry.utils.deepClone(combat.getFlag(FLAGS, "morale") ?? {});
  const called = [];
  for ( const [side, members] of Object.entries(combatSides(combat)) ) {
    if ( !members.some(c => checksMorale(c) && !combatantCasualty(c)) ) continue;
    const check = moraleCheck(members.map(c => ({casualty: combatantCasualty(c), leader: isLeader(c)})), made[side]);
    if ( !check ) continue;
    made[side] = check.made;
    called.push(side);
    const sideName = localize(`MFA.Morale.Side.${side}`);
    const content = await render(MORALE_CARD, {
      heading: format("MFA.Morale.Called", {side: sideName, dc: check.dc}),
      reasons: check.reasons.map(reason => format(`MFA.Morale.Reason.${reason}`, {casualties: check.casualties, total: check.total})),
      results: null,
      button: localize("MFA.Morale.RollSide")
    });
    await ChatMessage.create({
      speaker: {alias: localize("MFA.Morale.Check")}, content,
      flags: {[FLAGS]: {morale: {combatId: combat.id, side, dc: check.dc}}}
    }, {messageMode: MESSAGE_MODES.judge});
  }
  if ( called.length ) await combat.setFlag(FLAGS, "morale", made);
  return called;
}

/**
 * Roll morale for everyone on a side who checks it and is still standing,
 * and post the results for the Judge.
 * @param {Combat} combat
 * @param {string} side  friendly, neutral or hostile
 * @param {number} dc
 * @returns {Promise<{name: string, total: number, holds: boolean}[]>}
 */
export async function rollSideMorale(combat, side, dc) {
  const members = (combatSides(combat)[side] ?? []).filter(c => checksMorale(c) && !combatantCasualty(c));
  const results = [];
  const rolls = [];
  for ( const combatant of members ) {
    const check = await evaluateCheck(combatant.actor, {bonus: combatant.actor.system.morale.value, dc, advantage: "normal"});
    rolls.push(check.roll);
    results.push({name: combatant.name, total: check.total, holds: check.success,
      outcome: localize(check.success ? "MFA.Morale.Holds" : "MFA.Morale.Breaks")});
  }
  const content = await render(MORALE_CARD, {
    heading: format("MFA.Morale.Rolled", {side: localize(`MFA.Morale.Side.${side}`), dc}),
    reasons: [], results, button: ""
  });
  await ChatMessage.create({speaker: {alias: localize("MFA.Morale.Check")}, content, rolls, sound: CONFIG.sounds?.dice},
    {messageMode: MESSAGE_MODES.judge});
  return results;
}

/* -------------------------------------------- */
/*  Chat cards                                  */
/* -------------------------------------------- */

/**
 * Wire up the buttons on casting and morale cards when shown in chat.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
export function activateCombatCard(message, html) {
  const flags = message.flags?.[FLAGS] ?? {};
  const once = (selector, handler) => {
    const button = html.querySelector(selector);
    button?.addEventListener("click", async event => {
      event.preventDefault();
      button.disabled = true;
      try { await handler(); }
      catch(err) {
        button.disabled = false;
        throw err;
      }
    });
  };
  if ( flags.casting ) once("[data-mfa-complete-cast]", () => completeCastingCheck(flags.casting));
  if ( flags.morale ) once("[data-mfa-roll-morale]", () => {
    const combat = game.combats.get(flags.morale.combatId);
    if ( !combat ) return ui.notifications.warn(localize("MFA.Morale.CombatOver"));
    return rollSideMorale(combat, flags.morale.side, flags.morale.dc);
  });
}

/** The casting check for a spell that has taken effect: the spell, or the attack line that casts it. */
async function completeCastingCheck(casting) {
  const actor = casting.actorUuid ? await fromUuid(casting.actorUuid) : null;
  if ( !actor?.isOwner ) {
    ui.notifications.warn(localize("MFA.Casting.NotOwner"));
    return null;
  }
  const options = {...casting.options, damaged: casting.damaged};
  if ( casting.attackId ) return actor.rollAttack(casting.attackId, {cast: options});
  return actor.castSpell(casting.spellId, options);
}
