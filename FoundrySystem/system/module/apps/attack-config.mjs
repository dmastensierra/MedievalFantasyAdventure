import {MFA} from "../config.mjs";
import {attackFromWeapon} from "../rules/attacks.mjs";
import {prepareAttackConfigContext} from "./attack-config-context.mjs";

const {ApplicationV2, DialogV2, HandlebarsApplicationMixin} = foundry.applications.api;

/**
 * A copy of a list of attacks with one of them changed.
 * Foundry replaces a list field whole, so every update writes the full list.
 * @param {object[]} attacks  the stored attacks
 * @param {string} attackId
 * @param {object} changes    fields to merge into that attack
 */
export function updatedAttacks(attacks, attackId, changes) {
  return attacks.map(a => (a.id === attackId ? foundry.utils.mergeObject(foundry.utils.deepClone(a), changes) : a));
}

/**
 * The setup window for one attack line (Requirements: Combat Block 5-6):
 * the attack roll, two sets of damage, a saving throw and a description.
 * Changes save as they are made.
 */
export default class AttackConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {Actor} options.actor
   * @param {string} options.attackId
   */
  constructor({actor, attackId, ...options}={}) {
    super({id: `mfa-attack-${actor.id}-${attackId}`, ...options});
    this.actor = actor;
    this.attackId = attackId;
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["mfa", "mfa-attack-config"],
    window: {resizable: true, icon: "fa-solid fa-hand-fist"},
    position: {width: 560, height: "auto"},
    form: {handler: AttackConfig.#onSubmit, submitOnChange: true, closeOnSubmit: false},
    actions: {
      fillFromWeapon: AttackConfig.#onFillFromWeapon,
      deleteAttack: AttackConfig.#onDeleteAttack
    }
  };

  /** @override */
  static PARTS = {
    form: {
      template: "systems/mfa/templates/apps/attack-config.hbs",
      templates: ["systems/mfa/templates/actor/character/core/options.hbs"]
    }
  };

  /** The attack being set up, or undefined once it is deleted. */
  get attack() {
    return this.actor.system.attacks.find(a => a.id === this.attackId);
  }

  /** @override */
  get title() {
    const name = this.attack?.name || game.i18n.localize("MFA.Attack.Unnamed");
    return game.i18n.format("MFA.Attack.Title", {name});
  }

  /** Close instead of rendering once the attack is gone. */
  _canRender(options) {
    if ( !this.attack ) {
      this.close();
      return false;
    }
    return super._canRender(options);
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    return prepareAttackConfigContext(this.actor, this.attackId, CONFIG.MFA, game.i18n);
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Re-render with the actor, so the preview follows changes made anywhere.
    this.actor.apps[this.id] = this;
  }

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    delete this.actor.apps[this.id];
  }

  /** Save the form into the attack. */
  static async #onSubmit(event, form, formData) {
    const changes = foundry.utils.expandObject(formData.object);
    await this.actor.update({"system.attacks": updatedAttacks(this.actor._source.system.attacks, this.attackId, changes)});
  }

  /** Fill the attack in from the weapon chosen in the list. */
  static async #onFillFromWeapon() {
    const key = this.element.querySelector("[data-weapon-choice]")?.value;
    const weapon = MFA.equipment.weapons.find(w => w.key === key);
    if ( !weapon ) return;
    const fill = attackFromWeapon(weapon, this.actor.system.abilities);
    await this.actor.update({"system.attacks": updatedAttacks(this.actor._source.system.attacks, this.attackId, fill)});
  }

  /** Delete the attack, after asking. */
  static async #onDeleteAttack() {
    const name = this.attack?.name || game.i18n.localize("MFA.Attack.Unnamed");
    const confirmed = await DialogV2.confirm({
      window: {title: game.i18n.localize("MFA.Attack.Delete")},
      content: `<p>${foundry.utils.escapeHTML(game.i18n.format("MFA.Attack.DeleteConfirm", {name}))}</p>`
    });
    if ( !confirmed ) return;
    await this.actor.update({"system.attacks": this.actor._source.system.attacks.filter(a => a.id !== this.attackId)});
    await this.close();
  }
}
