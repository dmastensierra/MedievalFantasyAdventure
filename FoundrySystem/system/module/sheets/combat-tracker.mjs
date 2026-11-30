import {FLAGS, beginCasting, castingOf, groupOf, isLeader} from "../dice/combat.mjs";
import {sideOf} from "../rules/combat.mjs";

const {CombatTracker} = foundry.applications.sidebar.tabs;
const {DialogV2} = foundry.applications.api;

export const GROUP_DIALOG = "systems/mfa/templates/dialogs/initiative-group.hbs";
export const CASTING_DIALOG = "systems/mfa/templates/dialogs/begin-casting.hbs";

const localize = key => game.i18n.localize(key);

/** Removes a flag in an update (Foundry v14 replaced "-=key" with this). */
const removed = () => new foundry.data.operators.ForcedDeletion();
const format = (key, data) => game.i18n.format(key, data);

/**
 * What the tracker shows under a combatant's name: its initiative group, a
 * crown for its side's leader (the Judge only), and the spell it is casting.
 * Others see that an enemy is casting, not what.
 * @param {Combatant} combatant
 * @param {{isGM: boolean}} user
 * @param {{localize: Function, format: Function}} i18n
 * @returns {{icon: string, text: string, css: string}[]}
 */
export function combatantNotes(combatant, user, i18n) {
  const notes = [];
  const group = groupOf(combatant);
  if ( group ) notes.push({icon: "fa-solid fa-people-group", text: group, css: "mfa-group"});
  if ( user.isGM && isLeader(combatant) ) notes.push({icon: "fa-solid fa-crown", text: i18n.localize("MFA.Morale.Leader"), css: "mfa-leader"});
  const casting = castingOf(combatant);
  if ( casting ) {
    const known = user.isGM || combatant.isOwner;
    const when = casting.effect.round === combatant.combat?.round
      ? i18n.format("MFA.Casting.Note", {count: casting.effect.count})
      : i18n.format("MFA.Casting.NoteRound", {count: casting.effect.count, round: casting.effect.round});
    notes.push({
      icon: "fa-solid fa-wand-sparkles",
      text: known ? `${casting.name} ${when}${casting.damaged ? ` · ${i18n.localize("MFA.Casting.Hurt")}` : ""}` : i18n.localize("MFA.Casting.Casting"),
      css: "mfa-casting"
    });
  }
  return notes;
}

/**
 * The combat tracker, with initiative groups, side leaders and spells being
 * cast shown under each name, and set from each combatant's context menu.
 */
export default class MFACombatTracker extends CombatTracker {
  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const combat = this.viewed;
    if ( !combat ) return;
    for ( const li of this.element.querySelectorAll("li.combatant[data-combatant-id]") ) {
      const combatant = combat.combatants.get(li.dataset.combatantId);
      const notes = combatant ? combatantNotes(combatant, game.user, game.i18n) : [];
      if ( !notes.length ) continue;
      const row = document.createElement("div");
      row.className = "mfa-combatant-notes";
      for ( const note of notes ) {
        const span = document.createElement("span");
        span.className = `mfa-combatant-note ${note.css}`;
        span.innerHTML = `<i class="${note.icon}" inert></i> `;
        span.append(note.text);
        row.append(span);
      }
      li.querySelector(".token-name")?.append(row);
    }
  }

  /** @inheritDoc */
  _getEntryContextOptions() {
    const options = super._getEntryContextOptions();
    const combatantOf = li => this.viewed?.combatants.get(li.dataset.combatantId);
    options.unshift({
      label: "MFA.Initiative.SetGroup",
      icon: "fa-solid fa-people-group",
      visible: () => game.user.isGM,
      onClick: (event, li) => promptGroup(combatantOf(li))
    }, {
      label: "MFA.Morale.MakeLeader",
      icon: "fa-solid fa-crown",
      visible: li => game.user.isGM && !isLeader(combatantOf(li)),
      onClick: (event, li) => makeLeader(combatantOf(li))
    }, {
      label: "MFA.Morale.NotLeader",
      icon: "fa-solid fa-crown",
      visible: li => game.user.isGM && isLeader(combatantOf(li)),
      onClick: (event, li) => combatantOf(li)?.unsetFlag(FLAGS, "leader")
    }, {
      label: "MFA.Casting.Begin",
      icon: "fa-solid fa-wand-sparkles",
      visible: li => Boolean(this.viewed?.started && combatantOf(li)?.isOwner),
      onClick: (event, li) => promptCasting(combatantOf(li))
    }, {
      label: "MFA.Casting.Stop",
      icon: "fa-solid fa-ban",
      visible: li => Boolean(combatantOf(li)?.isOwner && castingOf(combatantOf(li))),
      onClick: (event, li) => combatantOf(li)?.unsetFlag(FLAGS, "casting")
    }, {
      // Damage while casting is noted as hit points go down; the Judge can correct it.
      label: "MFA.Casting.MarkHurt",
      icon: "fa-solid fa-heart-crack",
      visible: li => game.user.isGM && (castingOf(combatantOf(li))?.damaged === false),
      onClick: (event, li) => combatantOf(li)?.setFlag(FLAGS, "casting.damaged", true)
    }, {
      label: "MFA.Casting.MarkUnhurt",
      icon: "fa-solid fa-heart",
      visible: li => game.user.isGM && (castingOf(combatantOf(li))?.damaged === true),
      onClick: (event, li) => combatantOf(li)?.setFlag(FLAGS, "casting.damaged", false)
    });
    return options;
  }
}

/** The combatants like this one on its side: tokens of the same actor. */
function sameKind(combatant) {
  const side = sideOf(combatant.token?.disposition ?? -1);
  return combatant.combat.combatants.filter(c => (c.actorId === combatant.actorId) && (sideOf(c.token?.disposition ?? -1) === side));
}

/**
 * Put a combatant, and optionally everyone of its kind on its side, in an
 * initiative group: one die is rolled for all of them (12-encounters-and-combat.md).
 * An empty name takes them out of any group.
 */
export async function promptGroup(combatant) {
  if ( !combatant ) return null;
  const groups = [...new Set(combatant.combat.combatants.map(groupOf).filter(Boolean))].sort();
  const kind = sameKind(combatant);
  const content = await foundry.applications.handlebars.renderTemplate(GROUP_DIALOG, {
    group: groupOf(combatant) || (kind.length > 1 ? combatant.actor?.name ?? combatant.name : ""),
    groups,
    all: kind.length > 1 ? format("MFA.Initiative.AllOfKind", {count: kind.length, name: combatant.actor?.name ?? combatant.name}) : ""
  });
  const data = await DialogV2.input({
    window: {title: format("MFA.Initiative.GroupTitle", {name: combatant.name})},
    content,
    ok: {label: localize("MFA.Initiative.SetGroup"), icon: "fa-solid fa-people-group"}
  });
  if ( !data ) return null;
  const name = String(data.group ?? "").trim();
  const targets = data.all ? kind : [combatant];
  const updates = targets.map(c => ({_id: c.id, flags: {[FLAGS]: {group: name || removed()}}}));
  return combatant.combat.updateEmbeddedDocuments("Combatant", updates);
}

/** Mark a combatant as its side's leader, the one leader of that side. */
export async function makeLeader(combatant) {
  if ( !combatant ) return null;
  const side = sideOf(combatant.token?.disposition ?? -1);
  const updates = combatant.combat.combatants
    .filter(c => (c.id !== combatant.id) && isLeader(c) && (sideOf(c.token?.disposition ?? -1) === side))
    .map(c => ({_id: c.id, flags: {[FLAGS]: {leader: removed()}}}));
  updates.push({_id: combatant.id, flags: {[FLAGS]: {leader: true}}});
  return combatant.combat.updateEmbeddedDocuments("Combatant", updates);
}

/**
 * Begin casting a spell by name and casting time: for monsters, whose spells
 * are in their stat block. A character's spells are cast from the Spells tab.
 */
export async function promptCasting(combatant) {
  if ( !combatant ) return null;
  const content = await foundry.applications.handlebars.renderTemplate(CASTING_DIALOG, {});
  const data = await DialogV2.input({
    window: {title: format("MFA.Casting.BeginTitle", {name: combatant.name})},
    content,
    ok: {label: localize("MFA.Casting.Begin"), icon: "fa-solid fa-wand-sparkles"}
  });
  if ( !data?.spell?.trim() ) return null;
  return beginCasting(combatant, {name: data.spell.trim(), time: Math.max(0, Math.round(Number(data.time) || 0))});
}
