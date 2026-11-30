import * as attacks from "../dice/attacks.mjs";
import * as checks from "../dice/checks.mjs";
import {noteDamageWhileCasting} from "../dice/combat.mjs";
import * as monsters from "../dice/monsters.mjs";
import * as spells from "../dice/spells.mjs";
import SpellPreparation from "../apps/spell-preparation.mjs";
import {preparationsLost} from "../rules/spells.mjs";

/**
 * MFA actors. The roll methods follow the sheet's Advantage and Public / To
 * Judge toggles, and work from macros too: `actor.rollSkill("stealth")`.
 */
export default class MFAActor extends foundry.documents.Actor {
  /** @param {string} ability  str, dex, con, int, wis or cha */
  rollAbilityCheck(ability) {
    return checks.rollAbilityCheck(this, ability);
  }

  /** @param {string} ability */
  rollSave(ability) {
    return checks.rollSave(this, ability);
  }

  /**
   * @param {string} skill      a skill key, e.g. "lock-picking"
   * @param {string} [ability]  which of its attributes; the first if omitted
   */
  rollSkill(skill, ability) {
    return checks.rollSkill(this, skill, ability);
  }

  rollDeathSave() {
    return checks.rollDeathSave(this);
  }

  /** @param {{arrangement: string, disadvantage?: string[]}} options */
  rollGoodRest(options) {
    return checks.rollGoodRest(this, options);
  }

  /**
   * A monster's morale check: `actor.rollMorale({dc: 12})`.
   * @param {{dc: number, advantage?: string}} options
   */
  rollMorale(options) {
    return checks.rollMorale(this, options);
  }

  /** Roll a monster's hit points from its hit dice. */
  rollHitPoints(options) {
    return monsters.rollHitPoints(this, options);
  }

  /**
   * Roll an attack line: its attack roll, damage and saving throw, in one chat card.
   * An attack that casts a spell casts it first: `actor.rollAttack("Fireball", {cast: {tier: 4}})`.
   * @param {string} attackId  an attack's id, or its name
   * @param {{cast?: object}} [options]  cast: as for castSpell
   */
  rollAttack(attackId, options) {
    const attack = this.system.attacks.find(a => (a.id === attackId) || (a.name === attackId));
    if ( !attack ) throw new Error(`${this.name} has no attack "${attackId}"`);
    return attacks.rollAttack(this, attack.id, options);
  }

  /**
   * Cast one of this character's spells: `actor.castSpell("Sleep", {tier: 2})`.
   * @param {string} spell  the spell item's id or name
   * @param {{tier?: number, ritual?: boolean, damaged?: boolean, melee?: boolean, armored?: boolean}} [options]
   */
  castSpell(spell, options) {
    return spells.castSpell(this, this.#spell(spell), options);
  }

  /**
   * Prepare spells. With no counts, open the preparation window; with them,
   * prepare at once: `actor.prepareSpells({"Magic Missile": 2, "Sleep": 0})`.
   * @param {Record<string, number>} [counts]  times to prepare each spell, by its id or name;
   *                                           spells left out stay as they are
   */
  prepareSpells(counts) {
    if ( !counts ) return SpellPreparation.open(this);
    const planned = Object.fromEntries(Object.entries(counts).map(([spell, count]) => [this.#spell(spell).id, count]));
    return spells.prepareSpells(this, planned);
  }

  /** One of this character's spells, by id or name. */
  #spell(spell) {
    const item = this.items.find(i => (i.type === "spell") && ((i.id === spell) || (i.name === spell)));
    if ( !item ) throw new Error(`${this.name} has no spell "${spell}"`);
    return item;
  }

  /* -------------------------------------------- */
  /*  Losing prepared spells                       */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if ( allowed === false ) return false;
    if ( ["character", "monster"].includes(this.type) ) {
      options.mfaBefore = {hp: this.system.hp.value, int: this.system.abilities.int.value};
    }
  }

  /**
   * At 0 hit points or fewer a character loses every prepared spell, and a
   * wizard whose Intelligence falls below 13 loses their wizard spells.
   * @inheritDoc
   */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if ( (userId !== game.user.id) || !options.mfaBefore ) return;
    const after = {hp: this.system.hp.value, int: this.system.abilities.int.value};
    // Damage while casting a spell in combat: the casting check is at disadvantage (14-magic.md).
    if ( after.hp < options.mfaBefore.hp ) noteDamageWhileCasting(this);
    if ( this.type !== "character" ) return;
    const lost = preparationsLost(options.mfaBefore, after, this.items.filter(i => i.type === "spell"), this.system.spellcasting);
    if ( !lost.length ) return;
    this.updateEmbeddedDocuments("Item", lost.map(_id => ({_id, "system.prepared": 0})));
    ui.notifications.info(game.i18n.format("MFA.Spell.PreparationsLost", {name: this.name, count: lost.length}));
  }
}
