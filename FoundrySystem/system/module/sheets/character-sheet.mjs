import {rollInitiative} from "../dice/checks.mjs";
import {promptGoodRest} from "../dice/good-rest-prompt.mjs";
import {prepareCoreContext} from "./core-context.mjs";
import {fitAll, fitText} from "./fit-text.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

const TEMPLATES = "systems/mfa/templates/actor/character";

/** The Core tab's blocks, rendered as partials from core.hbs. */
const CORE_PARTIALS = ["options", "identity", "selection", "attributes", "saves-skills", "skill-cells", "combat", "inventory"]
  .map(name => `${TEMPLATES}/core/${name}.hbs`);

/**
 * The MFA character sheet: Core, Spells, Possessions and Bio tabs.
 *
 * The Core tab follows FoundryCharSheet/MFACharSheetCoreTab.png; the other
 * tabs are placeholders until their phases.
 */
export default class CharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["mfa", "character"],
    position: {width: 860, height: 1000},
    window: {resizable: true},
    form: {submitOnChange: true},
    actions: {
      addSkillRow: CharacterSheet.#onAddSkillRow,
      roll: CharacterSheet.#onRoll,
      goodRest: CharacterSheet.#onGoodRest
    }
  };

  /**
   * The Core tab's values roll when clicked: ability modifiers, saves, skill
   * boxes and initiative, plus the death save and good rest buttons.
   * @override
   */
  static PARTS = {
    tabs: {template: "templates/generic/tab-navigation.hbs"},
    core: {template: `${TEMPLATES}/core.hbs`, templates: CORE_PARTIALS, scrollable: [""]},
    spells: {template: `${TEMPLATES}/spells.hbs`, scrollable: [""]},
    possessions: {template: `${TEMPLATES}/possessions.hbs`, scrollable: [""]},
    bio: {template: `${TEMPLATES}/bio.hbs`, scrollable: [""]}
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [{id: "core"}, {id: "spells"}, {id: "possessions"}, {id: "bio"}],
      initial: "core",
      labelPrefix: "MFA.Tab"
    }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.actor = this.actor;
    context.core = prepareCoreContext(this.actor, CONFIG.MFA, game.i18n);
    return context;
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( partId in context.tabs ) context.tab = context.tabs[partId];
    return context;
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Refit a value as it is typed or chosen.
    this.element.addEventListener("input", event => {
      if ( event.target.matches?.(".mfa-fit") ) fitText(event.target);
    });
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    fitAll(this.element);
  }

  /** @inheritDoc */
  changeTab(tab, group, options) {
    super.changeTab(tab, group, options);
    // Values on a tab that was hidden could not be measured until now.
    fitAll(this.element);
  }

  /**
   * Roll the check a clicked value stands for.
   * @this {CharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target  data-check is ability, save, skill, initiative or death;
   *                              data-ability and data-skill say which
   */
  static async #onRoll(event, target) {
    const {check, ability, skill} = target.dataset;
    switch ( check ) {
      case "ability": return this.actor.rollAbilityCheck(ability);
      case "save": return this.actor.rollSave(ability);
      case "skill": return this.actor.rollSkill(skill, ability);
      case "initiative": return rollInitiative(this.actor);
      case "death": return this.actor.rollDeathSave();
      default: throw new Error(`Unknown check "${check}"`);
    }
  }

  /**
   * Ask where the character slept, then roll the good rest check.
   * @this {CharacterSheet}
   */
  static async #onGoodRest() {
    const choice = await promptGoodRest();
    if ( choice ) await this.actor.rollGoodRest(choice);
  }

  /**
   * Add an empty row to the core or ancillary skills.
   * @this {CharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target  carries data-list="core" or "ancillary"
   */
  static async #onAddSkillRow(event, target) {
    const list = target.dataset.list;
    const rows = foundry.utils.deepClone(this.actor._source.system.skills[list]);
    rows.push({key: "", classSkill: false, expertise: false});
    await this.actor.update({[`system.skills.${list}`]: rows});
  }
}
