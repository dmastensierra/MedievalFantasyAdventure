/**
 * Rolls only monsters make: hit points from their hit dice, and the morale
 * check from the monster's sheet.
 */
import {LEADER_FALLEN_DC, MORALE_CHECKS} from "../rules/combat.mjs";
import {MESSAGE_MODES} from "../rules/checks.mjs";

export const MORALE_DIALOG = "systems/mfa/templates/dialogs/morale.hbs";

const localize = key => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * Roll a monster's hit points from its hit dice (MFA gives them as dice
 * only), and set its current and maximum hit points to the result.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.post=true]  post the roll to the Judge
 * @returns {Promise<number|null>}  null if it has no hit dice
 */
export async function rollHitPoints(actor, {post=true}={}) {
  const formula = actor.system.hp.formula?.trim();
  if ( !formula || (Roll.validate && !Roll.validate(formula)) ) {
    ui.notifications.warn(format("MFA.Monster.NoHitDice", {name: actor.name}));
    return null;
  }
  const roll = await new Roll(formula).evaluate();
  const hp = Math.max(1, roll.total);
  await actor.update({"system.hp.value": hp, "system.hp.max": hp});
  if ( post ) {
    await roll.toMessage({speaker: ChatMessage.getSpeaker({actor}), flavor: format("MFA.Monster.HPRolled", {formula})},
      {messageMode: MESSAGE_MODES.judge});
  }
  return hp;
}

/** The morale DCs, and why each is called for (12-encounters-and-combat.md, Morale). */
export function moraleChoices(i18n) {
  return [
    ...MORALE_CHECKS.map(({reason, dc}) => ({dc, label: i18n.format(`MFA.Morale.Choice.${reason}`, {dc})})),
    {dc: LEADER_FALLEN_DC, label: i18n.format("MFA.Morale.Choice.leader", {dc: LEADER_FALLEN_DC})}
  ].map((choice, i) => ({...choice, selected: i === 0}));
}

/**
 * Ask which morale check a monster is making.
 * @returns {Promise<{dc: number}|null>}  null if dismissed
 */
export async function promptMorale(actor) {
  const content = await foundry.applications.handlebars.renderTemplate(MORALE_DIALOG, {choices: moraleChoices(game.i18n)});
  const data = await foundry.applications.api.DialogV2.input({
    window: {title: format("MFA.Morale.Title", {name: actor.name})},
    content,
    ok: {label: localize("MFA.Morale.Roll"), icon: "fa-solid fa-flag"}
  });
  return data ? {dc: Number(data.dc)} : null;
}
