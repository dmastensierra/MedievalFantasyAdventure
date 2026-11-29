import {prepareSpells} from "../dice/spells.mjs";
import {preparePreparationContext} from "./spell-preparation-context.mjs";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;

/**
 * Preparing spells after a good rest (14-magic.md, Spell Preparation): add
 * and take away preparations, see each class's limits and the time it will
 * take, then prepare. Nothing changes on the character until then.
 */
export default class SpellPreparation extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {Actor} options.actor
   */
  constructor({actor, ...options}={}) {
    super({id: SpellPreparation.idFor(actor), ...options});
    this.actor = actor;
    /** The planned count, by spell id; spells not in it stay as they are. */
    this.planned = {};
  }

  /** The button to focus again after re-rendering: {id, action}. */
  #focus = null;

  /** @override */
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["mfa", "mfa-preparation"],
    window: {resizable: true, icon: "fa-solid fa-book-open-reader"},
    position: {width: 460, height: "auto"},
    form: {handler: SpellPreparation.#onSubmit, closeOnSubmit: false},
    actions: {
      addPreparation: SpellPreparation.#onAdd,
      removePreparation: SpellPreparation.#onRemove
    }
  };

  /** @override */
  static PARTS = {
    form: {template: "systems/mfa/templates/apps/spell-preparation.hbs", scrollable: [".mfa-prep-tiers"]}
  };

  /** One window per character. */
  static idFor(actor) {
    return `mfa-prepare-${actor.id}`;
  }

  /** Show a character's preparation window, or bring it forward if it is open. */
  static open(actor) {
    const app = foundry.applications.instances.get(SpellPreparation.idFor(actor)) ?? new SpellPreparation({actor});
    return app.render({force: true});
  }

  /** @override */
  get title() {
    return game.i18n.format("MFA.Prepare.Title", {name: this.actor.name});
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    return preparePreparationContext(this.actor, this.planned, CONFIG.MFA, game.i18n);
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Re-render with the actor, so a spell added or lost meanwhile shows.
    this.actor.apps[this.id] = this;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // Keep the focus on the clicked button, or its row's other one once it is disabled.
    if ( !this.#focus ) return;
    const row = this.element.querySelector(`[data-spell-id="${this.#focus.id}"]`);
    const button = row?.querySelector(`[data-action="${this.#focus.action}"]:not(:disabled)`)
      ?? row?.querySelector("button:not(:disabled)");
    button?.focus();
    this.#focus = null;
  }

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    delete this.actor.apps[this.id];
  }

  /** Change a spell's planned count by one. */
  #change(target, by) {
    const id = target.closest("[data-spell-id]")?.dataset.spellId;
    const spell = this.actor.items.get(id);
    if ( !spell ) return;
    this.planned[id] = Math.max(0, (this.planned[id] ?? spell.system.prepared) + by);
    this.#focus = {id, action: target.dataset.action};
    return this.render();
  }

  /** @this {SpellPreparation} */
  static #onAdd(event, target) {
    return this.#change(target, 1);
  }

  /** @this {SpellPreparation} */
  static #onRemove(event, target) {
    return this.#change(target, -1);
  }

  /**
   * Prepare as planned, and close; a refused plan (too many prepared) stays open.
   * @this {SpellPreparation}
   */
  static async #onSubmit() {
    if ( await prepareSpells(this.actor, this.planned) ) await this.close();
  }
}
