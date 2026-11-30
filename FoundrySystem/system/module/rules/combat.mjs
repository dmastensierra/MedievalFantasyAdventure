/**
 * The order of combat (12-encounters-and-combat.md, 14-magic.md): initiative
 * rolled every round, group initiative, when a spell being cast takes effect,
 * and when a side checks morale. Plain functions, no Foundry.
 *
 * A point in a combat is {round, count}: the round, and the initiative count
 * reached in it. Counts run down, so a later point in a round has a lower count.
 */

/** A spell whose casting time takes it below count 0 carries into the next round from 20 (14-magic.md). */
export const ROUND_START_COUNT = 20;

/**
 * The modifier added to a group's initiative roll: one d20 for the whole
 * group, plus the lowest Dexterity modifier among them if every member's is
 * above 0. Otherwise nothing is added.
 * @param {(number|null)[]} modifiers  each member's Dexterity modifier
 */
export function groupInitiativeModifier(modifiers) {
  if ( !modifiers.length || !modifiers.every(m => (m ?? 0) > 0) ) return 0;
  return Math.min(...modifiers);
}

/**
 * Who rolls initiative, and with what: one roll for each combatant on their
 * own, and one for each group, which all its members share.
 * @param {{id: string, group?: string, modifier: number, dex: number|null}[]} combatants
 *   modifier: what the combatant adds to their own roll; dex: their Dexterity modifier
 * @returns {{ids: string[], group: string, modifier: number}[]}  in the order first met
 */
export function initiativeRolls(combatants) {
  const rolls = [];
  const groups = new Map();
  for ( const c of combatants ) {
    const group = (c.group ?? "").trim();
    if ( !group ) {
      rolls.push({ids: [c.id], group: "", modifier: c.modifier});
      continue;
    }
    if ( !groups.has(group) ) {
      const roll = {ids: [], group, dex: []};
      groups.set(group, roll);
      rolls.push(roll);
    }
    groups.get(group).ids.push(c.id);
    groups.get(group).dex.push(c.dex);
  }
  return rolls.map(({dex, ...roll}) => (roll.group ? {...roll, modifier: groupInitiativeModifier(dex)} : roll));
}

/**
 * Where a caster begins casting: at their initiative count, or at the count
 * the round has reached if that is later (a caster who waited for their turn).
 * @param {object} combat
 * @param {number} combat.round
 * @param {number|null} combat.count    the count of the turn the combat is on
 * @param {number|null} initiative       the caster's
 * @returns {{round: number, count: number}|null}  null before the caster has rolled initiative
 */
export function castingStart({round, count}, initiative) {
  if ( !Number.isFinite(initiative) ) return null;
  return {round, count: Number.isFinite(count) ? Math.min(initiative, count) : initiative};
}

/**
 * When a spell takes effect: casting-time counts after it is begun, just
 * after that count. A count below 0 carries into the next round from 20:
 * begun at 4 with a casting time of 8, it takes effect at 16 next round.
 * @param {{round: number, count: number}} start
 * @param {number} castingTime  in initiative counts (a spell's segments)
 * @returns {{round: number, count: number}}
 */
export function castingEffect({round, count}, castingTime) {
  let at = count - castingTime;
  let next = round;
  while ( at < 0 ) {
    at += ROUND_START_COUNT;
    next += 1;
  }
  return {round: next, count: at};
}

/**
 * Whether a point in the combat is past a spell's effect: a later round, or a
 * turn below its count. Combatants on the effect's own count act before it.
 * @param {{round: number, count: number}} effect
 * @param {{round: number, count: number|null}} now  a null count is the end of the round
 */
export function castingDue(effect, {round, count}) {
  if ( round !== effect.round ) return round > effect.round;
  return !Number.isFinite(count) || (count < effect.count);
}

/**
 * Whether a casting begun at one point is under way at another: that point,
 * or later. Damage taken before a caster's count comes round does not
 * disturb a spell they have said they will cast.
 * @param {{round: number, count: number}} start
 * @param {{round: number, count: number|null}} now  a null count is the end of the round
 */
export function castingUnderway(start, {round, count}) {
  if ( round !== start.round ) return round > start.round;
  return !Number.isFinite(count) || (count <= start.count);
}

/* -------------------------------------------- */
/*  Morale                                      */
/* -------------------------------------------- */

/** Morale checks a side makes for its casualties, in order (12-encounters-and-combat.md, Morale). */
export const MORALE_CHECKS = Object.freeze([
  {reason: "quarter", share: 0.25, dc: 10},
  {reason: "half", share: 0.5, dc: 12}
]);

/** The morale DC when a side's leader has fallen or is otherwise removed from combat. */
export const LEADER_FALLEN_DC = 15;

/**
 * Conditions that make a creature a casualty: incapacitated, unconscious,
 * stunned, paralyzed, petrified or dead, as Foundry's status effects name them.
 * Restrained creatures may be casualties too; that is left to the Judge.
 */
export const CASUALTY_STATUSES = Object.freeze(["dead", "unconscious", "sleep", "stun", "paralysis", "petrified"]);

/**
 * Whether a creature counts as a casualty: at 0 hit points or fewer, marked
 * defeated, or with one of the casualty conditions.
 * @param {{hp: number|null, defeated?: boolean, statuses?: Iterable<string>}} creature
 */
export function isCasualty({hp, defeated=false, statuses=[]}) {
  if ( defeated || (Number.isFinite(hp) && hp <= 0) ) return true;
  return [...statuses].some(s => CASUALTY_STATUSES.includes(s));
}

/** The sides of a combat, by token disposition: friendly, neutral and hostile. Secret tokens are hostile. */
export function sideOf(disposition) {
  if ( disposition > 0 ) return "friendly";
  if ( disposition === 0 ) return "neutral";
  return "hostile";
}

/**
 * The morale check a side has to make, if any: at the end of a round, once
 * a quarter of it are casualties (DC 10), then half (DC 12), and when its
 * leader falls (DC 15). Each is made once; two at once are one check at the
 * higher DC.
 * @param {{casualty: boolean, leader?: boolean}[]} members  everyone on the side
 * @param {Record<string, boolean>} [made]  the checks the side has already made, by reason
 * @returns {{dc: number, reasons: string[], casualties: number, total: number, made: Record<string, boolean>}|null}
 *   made: what has been made once this one is
 */
export function moraleCheck(members, made={}) {
  if ( !members.length ) return null;
  const casualties = members.filter(m => m.casualty).length;
  const share = casualties / members.length;
  const reasons = [];
  let dc = 0;
  for ( const check of MORALE_CHECKS ) {
    if ( (share >= check.share) && !made[check.reason] ) {
      reasons.push(check.reason);
      dc = Math.max(dc, check.dc);
    }
  }
  if ( !made.leader && members.some(m => m.leader && m.casualty) ) {
    reasons.push("leader");
    dc = Math.max(dc, LEADER_FALLEN_DC);
  }
  if ( !reasons.length ) return null;
  return {dc, reasons, casualties, total: members.length, made: {...made, ...Object.fromEntries(reasons.map(r => [r, true]))}};
}
