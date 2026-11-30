/**
 * Casting spells and posting them to chat (14-magic.md).
 *
 * A cast is a casting check against DC 14 + the tier cast at. The spell must
 * be prepared, or be a ritual written in one of the caster's books. Failing
 * by more than 4 loses the preparation; a successful cast keeps it. A ritual
 * fails outright if the caster takes damage or is engaged in melee during it.
 */
import {MFA} from "../config.mjs";
import {MESSAGE_MODES, combineAdvantage} from "../rules/checks.mjs";
import {
  HIGHER_TIER_PENALTY, castable, castingBonus, castingDc, castingOutcome, characterPreparationPlan, formatMinutes,
  spellCaster, spellbookIds
} from "../rules/spells.mjs";
import {evaluateCheck} from "./checks.mjs";
import {beginCasting, castingCombatant, castingPreview} from "./combat.mjs";

export const SPELL_CARD = "systems/mfa/templates/chat/spell.hbs";
export const CAST_DIALOG = "systems/mfa/templates/dialogs/cast-spell.hbs";

const localize = key => game.i18n.localize(key);
const format = (key, data) => game.i18n.format(key, data);

/** Ids of the spellbooks and prayer books a character has. */
const booksOf = actor => spellbookIds(actor.items);

/** "Cantrip", "Tier 3". */
export const tierLabel = tier => (tier === 0 ? localize("MFA.Item.Cantrip") : format("MFA.Item.TierN", {tier}));

/** A spell's casting time, range, duration and components, for its card. */
function spellFacts(system) {
  const {verbal, somatic, material, materials} = system.components;
  const letters = [verbal && "V", somatic && "S", material && "M"].filter(Boolean).join(", ");
  const castingTime = (system.segments === null) ? system.castingTime
    : (system.segments === 1) ? localize("MFA.Spell.OneSegment")
      : format("MFA.Spell.Segments", {segments: system.segments});
  const duration = system.concentration ? format("MFA.Spell.Concentration", {duration: system.duration}) : system.duration;
  return [
    {label: localize("MFA.Item.CastingTime"), value: castingTime},
    {label: localize("MFA.Attack.Range"), value: system.range},
    {label: localize("MFA.Item.Components"), value: materials ? `${letters} (${materials})` : letters},
    {label: localize("MFA.Item.Duration"), value: duration}
  ].filter(f => f.value);
}

/** Render a spell's chat card and post it. */
async function postCard(actor, spell, {check=null, castTier=null, open=false}={}) {
  const s = spell.system;
  const content = await foundry.applications.handlebars.renderTemplate(SPELL_CARD, {
    heading: [
      tierLabel(s.tier),
      castTier > s.tier ? format("MFA.Spell.CastAtTier", {tier: castTier}) : null,
      s.school ? s.school.charAt(0).toUpperCase() + s.school.slice(1) : null,
      s.ritual ? localize("MFA.Item.Ritual") : null
    ].filter(Boolean).join(" · "),
    check,
    facts: spellFacts(s),
    description: s.description,
    higherTiers: castTier > s.tier ? s.higherTiers : "",
    open,
    labels: {description: localize("MFA.Spell.Description"), higherTiers: localize("MFA.Item.HigherTiers")}
  });
  return ChatMessage.create(
    {speaker: ChatMessage.getSpeaker({actor}), flavor: spell.name, content, rolls: check?.roll ? [check.roll] : [],
      sound: check?.roll ? CONFIG.sounds?.dice : undefined},
    {messageMode: MESSAGE_MODES[actor.system.rollOptions.audience] ?? MESSAGE_MODES.public}
  );
}

/**
 * Why a character cannot cast a spell now, or null if they can: none of
 * their classes casts it, or it is neither prepared nor a ritual in one of
 * their books.
 * @returns {string|null}  the warning to show
 */
export function cannotCast(actor, spell) {
  if ( !spellCaster(spell.system, actor.system.spellcasting) ) {
    return format("MFA.Spell.NoCaster", {name: actor.name, spell: spell.name});
  }
  if ( !castable(spell.system, booksOf(actor)).any ) return format("MFA.Spell.NotPrepared", {spell: spell.name});
  return null;
}

/** Post a spell's description to chat, without casting it. */
export function postSpell(actor, spell) {
  return postCard(actor, spell, {open: true});
}

/**
 * Cast a spell: check that it can be cast, roll the casting check, take off
 * a lost preparation, and post the result.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} [options]
 * @param {number} [options.tier]      the tier to cast at; the spell's own if omitted
 * @param {boolean} [options.ritual]   cast as a ritual: advantage, and 10 minutes longer
 * @param {boolean} [options.damaged]  took damage while casting: disadvantage, or a ritual fails
 * @param {boolean} [options.melee]    engaged in melee while casting: a ritual fails
 * @param {boolean} [options.armored]  wearing armor: for arcane magic, -3 and no critical success
 * @param {boolean} [options.begin]    in combat, begin casting instead: the check is made when it takes effect
 * @returns {Promise<{check: object|null, outcome: object, lost: boolean}|null>}  null if it cannot be
 *   cast, or was begun. check is null for a ritual that failed without a roll.
 */
export async function castSpell(actor, spell, {tier, ritual=false, damaged=false, melee=false, armored=false, begin=false}={}) {
  const problem = cannotCast(actor, spell);
  if ( problem ) {
    ui.notifications.warn(problem);
    return null;
  }
  if ( begin && !ritual ) {
    await beginSpell(actor, spell, {tier, armored});
    return null;
  }
  const s = spell.system;
  const caster = spellCaster(s, actor.system.spellcasting);
  const can = castable(s, booksOf(actor));

  // A ritual cast from the book, unprepared, can only be cast as a ritual.
  const asRitual = s.ritual && (ritual || !can.prepared);
  const castTier = Math.max(s.tier, tier ?? s.tier);

  // "A ritual casting automatically fails if the caster becomes engaged in melee combat or takes damage."
  if ( asRitual && (damaged || melee) ) {
    await postCard(actor, spell, {castTier, check: {
      roll: null,
      html: "",
      result: localize("MFA.Spell.RitualFails"),
      notes: [localize(melee ? "MFA.Spell.RitualMelee" : "MFA.Spell.RitualDamaged")]
    }});
    return {check: null, outcome: {success: false, critical: false, lost: false, mishap: false, interrupted: true}, lost: false};
  }

  const arcaneInArmor = armored && (caster.list.list === "Arcane");
  const dc = castingDc(castTier);
  const advantage = combineAdvantage(actor.system.rollOptions.advantage,
    asRitual ? "advantage" : "normal", damaged ? "disadvantage" : "normal");
  const bonus = castingBonus({bonus: caster.list.bonus, castTier, maxTier: caster.entry.maxTier, arcaneInArmor});
  const check = await evaluateCheck(actor, {bonus, dc, advantage});
  const outcome = castingOutcome({natural: check.natural, total: check.total, dc, noCriticalSuccess: arcaneInArmor});

  // A preparation is lost only if the cast used one: a ritual read from the book did not.
  const lost = outcome.lost && can.prepared;
  const left = s.prepared - 1;
  if ( lost ) await spell.update({"system.prepared": left});

  const notes = [];
  if ( asRitual ) notes.push(localize("MFA.Spell.RitualNote"));
  if ( castTier > (caster.entry.maxTier ?? castTier) ) {
    notes.push(format("MFA.Spell.AboveHighest", {penalty: (castTier - caster.entry.maxTier) * HIGHER_TIER_PENALTY}));
  }
  if ( arcaneInArmor ) notes.push(localize("MFA.Spell.ArmorNote"));
  if ( outcome.mishap ) notes.push(localize("MFA.Spell.Mishap"));
  if ( lost ) notes.push(format("MFA.Spell.Lost", {left}));

  const result = outcome.critical ? "CriticalSuccess" : (outcome.success ? "Success" : "Failure");
  const flavor = [localize("MFA.Spell.CastingCheck"), format("MFA.Check.VsDC", {dc})];
  if ( advantage !== "normal" ) flavor.push(localize(`MFA.Roll.${advantage === "advantage" ? "Advantage" : "Disadvantage"}`));
  await postCard(actor, spell, {
    castTier,
    check: {
      roll: check.roll,
      html: await check.roll.render({flavor: flavor.join(" · ")}),
      result: localize(`MFA.Spell.${result}`),
      notes
    }
  });
  return {check, outcome, lost};
}

/**
 * Begin casting a spell in combat (14-magic.md, Spell Casting in Combat): it
 * takes effect its casting time in initiative counts later, and the casting
 * check is made then, at disadvantage if the caster was hurt meanwhile.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} [options]
 * @param {number} [options.tier]
 * @param {boolean} [options.armored]
 * @param {string} [options.attackId]  an attack line that casts the spell, rolled after the check
 * @returns {Promise<object|null>}  the casting begun; null if it could not be
 */
export async function beginSpell(actor, spell, {tier, armored=false, attackId=""}={}) {
  const problem = cannotCast(actor, spell);
  if ( problem ) {
    ui.notifications.warn(problem);
    return null;
  }
  const combatant = castingCombatant(actor);
  const time = spell.system.segments;
  if ( !combatant || !Number.isInteger(time) ) {
    ui.notifications.warn(format("MFA.Casting.NotInCombat", {name: actor.name, spell: spell.name}));
    return null;
  }
  const castTier = Math.max(spell.system.tier, tier ?? spell.system.tier);
  return beginCasting(combatant, {name: spell.name, time, spellId: spell.id, attackId, options: {tier: castTier, armored}});
}

/**
 * When a spell would take effect if begun now, or null if it would be cast at
 * once. In a started combat a prepared spell with a casting time in counts is
 * begun (14-magic.md, Spell Casting in Combat); a ritual read from the book,
 * or a spell cast outside combat, is cast at once.
 * @returns {string|null}  "after count 12"
 */
export function beginsWhen(actor, spell) {
  if ( !castable(spell.system, booksOf(actor)).prepared ) return null;
  return castingPreview(actor, spell.system.segments);
}

/**
 * How to cast a spell without asking (Shift-click): at its own tier, and in
 * combat begun, to take effect its casting time later.
 */
export const quickCast = (actor, spell) => (beginsWhen(actor, spell) ? {begin: true} : {});

/**
 * Ask how to cast a spell: at what tier, as a ritual, after taking damage or
 * in melee, or in armor. In combat it asks whether to begin casting instead,
 * and then not about damage: that is noted as it is taken, until the spell
 * takes effect. A spell that cannot be cast is not asked about: the empty
 * answer lets castSpell() say why.
 * @returns {Promise<{tier?: number, ritual?: boolean, damaged?: boolean, melee?: boolean, armored?: boolean,
 *   begin?: boolean}|null>}  null if dismissed
 */
export async function promptCastSpell(actor, spell) {
  if ( cannotCast(actor, spell) ) return {};
  const s = spell.system;
  const caster = spellCaster(s, actor.system.spellcasting);
  const can = castable(s, booksOf(actor));
  const maxTier = caster?.entry.maxTier ?? null;
  const tiers = Array.from({length: 10 - s.tier}, (_, i) => s.tier + i).map(tier => {
    const above = maxTier === null ? 0 : Math.max(0, tier - maxTier);
    return {
      value: tier,
      selected: tier === s.tier,
      label: above
        ? format("MFA.Spell.TierOptionAbove", {tier: tierLabel(tier), dc: castingDc(tier), penalty: above * HIGHER_TIER_PENALTY})
        : format("MFA.Spell.TierOption", {tier: tierLabel(tier), dc: castingDc(tier)})
    };
  });
  // In combat a spell with a casting time in counts is begun now and takes effect later.
  const when = beginsWhen(actor, spell);
  const content = await foundry.applications.handlebars.renderTemplate(CAST_DIALOG, {
    tiers,
    ritual: s.ritual ? {required: !can.prepared, checked: !can.prepared} : null,
    arcane: caster?.list.list === "Arcane",
    begin: when ? format("MFA.Casting.BeginNow", {when}) : ""
  });
  const data = await foundry.applications.api.DialogV2.input({
    window: {title: format("MFA.Spell.CastTitle", {spell: spell.name})},
    content,
    ok: {label: localize("MFA.Spell.Cast"), icon: "fa-solid fa-wand-sparkles"}
  });
  if ( !data ) return null;
  // A spell begun is not asked about damage: a box ticked before choosing to begin it does not count.
  const ritual = Boolean(data.ritual);
  const begin = Boolean(data.begin) && !ritual;
  return {
    tier: Number(data.tier), ritual, damaged: !begin && Boolean(data.damaged),
    melee: !begin && Boolean(data.melee), armored: Boolean(data.armored), begin
  };
}

/**
 * The spellbook a newly added spell should be written in: the only one the
 * character has, when they cast from spellbooks. Otherwise none.
 * @param {object[]} spellcasting  derived spellcasting entries
 * @param {object} rules           CONFIG.MFA
 * @param {string[]} bookIds
 * @returns {string|null}
 */
export function spellbookForNewSpell(spellcasting, rules, bookIds) {
  const fromBooks = spellcasting.some(e => rules.classes[e.class]?.spellcasting?.preparesFrom === "spellbook");
  return (fromBooks && bookIds.length === 1) ? bookIds[0] : null;
}

export const PREPARATION_CARD = "systems/mfa/templates/chat/preparation.hbs";

/**
 * Prepare spells after a good rest: set each spell's prepared count as
 * planned, and post what changed and how long it took. Refused, with a
 * warning, if a class would have more prepared than it allows.
 * @param {Actor} actor
 * @param {Record<string, number>} planned  the planned count, by spell id; the rest stay as they are
 * @returns {Promise<object|null>}  the plan carried out (see planPreparation()), or null if refused
 */
export async function prepareSpells(actor, planned) {
  const plan = characterPreparationPlan(actor, planned, MFA);
  if ( plan.over ) {
    ui.notifications.warn(localize("MFA.Prepare.OverWarning"));
    return null;
  }
  const changes = plan.spells.filter(r => r.to !== r.from);
  if ( !changes.length ) return plan;
  await actor.updateEmbeddedDocuments("Item", changes.map(r => ({_id: r.id, "system.prepared": r.to})));

  // "Fireball, Magic Missile ×2": by tier, then by name.
  const named = changes.map(r => ({...r, name: actor.items.get(r.id).name}))
    .sort((a, b) => (a.tier - b.tier) || a.name.localeCompare(b.name));
  const list = rows => rows.map(r => {
    const times = Math.abs(r.to - r.from);
    return times > 1 ? `${r.name} ×${times}` : r.name;
  }).join(", ");
  const content = await foundry.applications.handlebars.renderTemplate(PREPARATION_CARD, {
    heading: format("MFA.Prepare.Card", {time: formatMinutes(plan.minutes)}),
    prepared: list(named.filter(r => r.to > r.from)),
    unprepared: list(named.filter(r => r.to < r.from)),
    labels: {prepared: localize("MFA.Prepare.Prepared"), unprepared: localize("MFA.Prepare.Unprepared")}
  });
  await ChatMessage.create(
    {speaker: ChatMessage.getSpeaker({actor}), flavor: localize("MFA.Prepare.Flavor"), content},
    {messageMode: MESSAGE_MODES[actor.system.rollOptions.audience] ?? MESSAGE_MODES.public}
  );
  return plan;
}
