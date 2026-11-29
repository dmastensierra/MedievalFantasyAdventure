/**
 * Rolling an attack line and applying its damage.
 *
 * An attack posts one chat card: the attack roll, if the line has one; each
 * damage roll, doubled dice on a critical hit; and the saving throw, if any.
 * Each damage roll has buttons to apply it to the selected tokens in full, at
 * half (resistance) or doubled (vulnerability).
 */
import {criticalFormula, formulaFrom} from "../rules/attacks.mjs";
import {MESSAGE_MODES, checkFormula} from "../rules/checks.mjs";
import {MFA} from "../config.mjs";
import {naturalD20} from "./checks.mjs";
import {castSpell} from "./spells.mjs";

export const ATTACK_CARD = "systems/mfa/templates/chat/attack.hbs";

const localize = key => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/**
 * The attack roll's formula: a d20 for the advantage setting, the attack's own
 * bonus, then each global attack modifier, labelled: "1d20 + 6 + 1d4[Bless]".
 */
export function toHitFormula(advantage, toHit) {
  return formulaFrom([{formula: `+${checkFormula(advantage, toHit.bonus)}`}, ...toHit.extra]);
}

/** "with Bless, Sneak attack", for the global modifiers a roll includes. */
function withModifiers(names) {
  return names.length ? format("MFA.Attack.With", {names: names.join(", ")}) : null;
}

/**
 * What a natural d20 means for an attack (12-encounters-and-combat.md):
 * a 20 always hits and is a critical; a 1 always misses. A lower critical
 * range (Improved Critical) is a critical only if the attack hits.
 * @returns {"critical"|"critical-if-hit"|"miss"|null}
 */
export function naturalOutcome(natural, criticalOn) {
  if ( natural === 20 ) return "critical";
  if ( natural === 1 ) return "miss";
  if ( natural >= criticalOn ) return "critical-if-hit";
  return null;
}

/**
 * Damage taken after resistance or vulnerability: halved rounding down, or
 * doubled, and never below 0 (12-encounters-and-combat.md).
 */
export function damageTaken(amount, multiplier=1) {
  return Math.max(0, Math.floor(Math.max(0, amount) * multiplier));
}

/**
 * Roll an attack line and post it.
 * @param {Actor} actor
 * @param {string} attackId
 * @param {object} [options]
 * @param {object} [options.cast]  how to cast the attack's spell, if it has one: see castSpell()
 * @returns {Promise<ChatMessage|null>}  null if the attack's spell could not be cast
 */
export async function rollAttack(actor, attackId, {cast={}}={}) {
  const attack = actor.system.attacks.find(a => a.id === attackId);
  if ( !attack ) throw new Error(`${actor.name} has no attack ${attackId}`);

  // An attack that casts a spell: the spell must be cast first, and the attack follows only if it works.
  if ( attack.spellId ) {
    const spell = actor.items.get(attack.spellId);
    if ( !spell ) {
      ui.notifications.warn(format("MFA.Attack.SpellMissing", {name: attack.name}));
      return null;
    }
    const result = await castSpell(actor, spell, cast);
    if ( !result?.outcome.success ) return null;
  }

  const {toHit, damage, save} = attack.derived;
  const {advantage, audience} = actor.system.rollOptions;
  const rolls = [];

  let hit = null;
  if ( toHit ) {
    const roll = await new Roll(toHitFormula(advantage, toHit)).evaluate();
    rolls.push(roll);
    const parts = [localize("MFA.Attack.AttackRoll")];
    if ( advantage !== "normal" ) parts.push(localize(`MFA.Roll.${advantage === "advantage" ? "Advantage" : "Disadvantage"}`));
    parts.push(withModifiers([...new Set(toHit.extra.map(e => e.label).filter(Boolean))]));
    hit = {roll, outcome: naturalOutcome(naturalD20(roll), toHit.critical), flavor: parts.filter(Boolean).join(" · ")};
  }
  const critical = ["critical", "critical-if-hit"].includes(hit?.outcome);

  const damageRolls = [];
  for ( const d of damage ) {
    const roll = await new Roll(critical ? criticalFormula(d.formula) : d.formula).evaluate();
    rolls.push(roll);
    const parts = [d.type ? format("MFA.Attack.DamageOfType", {type: d.type}) : localize("MFA.Attack.Damage")];
    if ( critical ) parts.push(localize("MFA.Attack.Critical"));
    parts.push(withModifiers(d.extra));
    damageRolls.push({roll, total: damageTaken(roll.total), flavor: parts.filter(Boolean).join(" · ")});
  }

  const content = await foundry.applications.handlebars.renderTemplate(ATTACK_CARD, {
    toHit: hit ? {
      html: await hit.roll.render({flavor: hit.flavor}),
      note: hit.outcome ? localize(`MFA.Attack.Outcome.${hit.outcome}`) : ""
    } : null,
    damage: await Promise.all(damageRolls.map(async d => ({html: await d.roll.render({flavor: d.flavor}), total: d.total}))),
    save: save ? {
      text: format("MFA.Attack.SaveLine", {
        dc: save.dc ?? "?",
        ability: localize(MFA.abilities[save.ability]?.label ?? save.ability)
      }),
      effect: save.effect
    } : null,
    range: attack.range,
    description: attack.description,
    labels: {apply: localize("MFA.Damage.Apply"), half: localize("MFA.Damage.Half"), double: localize("MFA.Damage.Double")}
  });

  return ChatMessage.create(
    {speaker: ChatMessage.getSpeaker({actor}), flavor: attack.name, content, rolls, sound: CONFIG.sounds?.dice},
    {messageMode: MESSAGE_MODES[audience] ?? MESSAGE_MODES.public}
  );
}

/**
 * Take damage off an actor's hit points.
 * @returns {Promise<number>}  the damage taken
 */
export async function applyDamage(actor, amount, multiplier=1) {
  const taken = damageTaken(amount, multiplier);
  await actor.update({"system.hp.value": actor.system.hp.value - taken});
  return taken;
}

/**
 * Wire up an attack card's damage buttons when it is shown in chat. Applies to
 * the tokens the user has selected, as long as the user owns them.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
export function activateAttackCard(message, html) {
  for ( const button of html.querySelectorAll("[data-mfa-apply]") ) {
    button.addEventListener("click", async event => {
      event.preventDefault();
      const amount = Number(button.closest("[data-amount]")?.dataset.amount ?? 0);
      const multiplier = Number(button.dataset.mfaApply);
      const actors = [...new Set(canvas.tokens.controlled.map(t => t.actor))].filter(a => a?.system?.hp);
      if ( !actors.length ) {
        ui.notifications.warn(localize("MFA.Damage.SelectTokens"));
        return;
      }
      for ( const actor of actors ) {
        if ( !actor.isOwner ) {
          ui.notifications.warn(format("MFA.Damage.NotOwner", {name: actor.name}));
          continue;
        }
        const taken = await applyDamage(actor, amount, multiplier);
        ui.notifications.info(format("MFA.Damage.Taken", {name: actor.name, damage: taken}));
      }
    });
  }
}
