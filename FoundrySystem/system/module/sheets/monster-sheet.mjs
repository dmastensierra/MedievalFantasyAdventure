import {blankModifier} from "../rules/attacks.mjs";
import {rollInitiative} from "../dice/checks.mjs";
import {promptMorale} from "../dice/monsters.mjs";
import CharacterSheet from "./character-sheet.mjs";
import {fitAll} from "./fit-text.mjs";
import {MONSTER_TEXTS, prepareMonsterContext} from "./monster-context.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

/**
 * The monster sheet: a stat block (18-monsters.md) whose values roll when
 * clicked. Ability modifiers, saves, skills and attacks are worked out with
 * MFA's modifiers; see rules/monster.mjs.
 */
export default class MonsterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["mfa", "monster"],
    position: {width: 720, height: 860},
    window: {resizable: true},
    form: {submitOnChange: true},
    actions: {
      roll: MonsterSheet.#onRoll,
      rollMorale: MonsterSheet.#onRollMorale,
      rollHitPoints: MonsterSheet.#onRollHitPoints,
      rollAttack: MonsterSheet.#onRollAttack,
      editAttack: MonsterSheet.#onEditAttack,
      addAttack: MonsterSheet.#onAddAttack,
      addModifier: MonsterSheet.#onAddModifier,
      addSkill: MonsterSheet.#onAddSkill,
      deleteSkill: MonsterSheet.#onDeleteSkill
    }
  };

  /** @override */
  static PARTS = {
    sheet: {
      template: "systems/mfa/templates/actor/monster/sheet.hbs",
      // Shared with the character sheet's Core tab: the roll toggles and dropdown options.
      templates: ["selection", "options"].map(name => `systems/mfa/templates/actor/character/core/${name}.hbs`),
      scrollable: [""]
    }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const {TextEditor} = foundry.applications.ux;
    const enriched = {};
    for ( const key of MONSTER_TEXTS ) {
      enriched[key] = await TextEditor.implementation.enrichHTML(this.actor.system[key], {relativeTo: this.actor});
    }
    context.actor = this.actor;
    context.monster = prepareMonsterContext(this.actor, CONFIG.MFA, game.i18n, {enriched, editable: this.isEditable});
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    fitAll(this.element);
  }

  /**
   * Roll the check a clicked value stands for.
   * @this {MonsterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target  data-check is ability, save, skill, initiative or death
   */
  static async #onRoll(event, target) {
    const {check, ability, skill} = target.dataset;
    switch ( check ) {
      case "ability": return this.actor.rollAbilityCheck(ability);
      case "save": return this.actor.rollSave(ability);
      case "skill": {
        const row = this.actor.system.skills[Number(target.dataset.index)];
        return skill && row ? this.actor.rollSkill(skill, row.ability) : null;
      }
      case "initiative": return rollInitiative(this.actor);
      case "death": return this.actor.rollDeathSave();
      default: throw new Error(`Unknown check "${check}"`);
    }
  }

  /**
   * Ask which morale check this is (a quarter lost, half, or the leader
   * fallen), then roll it. Shift rolls the first.
   * @this {MonsterSheet}
   */
  static async #onRollMorale(event) {
    const choice = event.shiftKey ? {dc: 10} : await promptMorale(this.actor);
    if ( choice ) return this.actor.rollMorale(choice);
  }

  /**
   * Roll hit points from the hit dice.
   * @this {MonsterSheet}
   */
  static #onRollHitPoints() {
    return this.actor.rollHitPoints();
  }

  /** The id of the attack line a clicked element belongs to. */
  static #attackId(target) {
    return target.closest("[data-attack-id]")?.dataset.attackId;
  }

  /**
   * Roll an attack line.
   * @this {MonsterSheet}
   */
  static #onRollAttack(event, target) {
    return this.actor.rollAttack(MonsterSheet.#attackId(target));
  }

  /**
   * Open an attack line's setup window.
   * @this {MonsterSheet}
   */
  static #onEditAttack(event, target) {
    CharacterSheet.openAttackConfig(this.actor, MonsterSheet.#attackId(target));
  }

  /**
   * Add an attack line and open its setup window.
   * @this {MonsterSheet}
   */
  static async #onAddAttack() {
    const id = foundry.utils.randomID();
    const attacks = [...foundry.utils.deepClone(this.actor._source.system.attacks), {id, name: game.i18n.localize("MFA.Attack.New")}];
    await this.actor.update({"system.attacks": attacks});
    CharacterSheet.openAttackConfig(this.actor, id);
  }

  /**
   * Add a global modifier row.
   * @this {MonsterSheet}
   */
  static async #onAddModifier() {
    const modifiers = [...foundry.utils.deepClone(this.actor._source.system.modifiers), {...blankModifier(), active: true}];
    await this.actor.update({"system.modifiers": modifiers});
  }

  /**
   * Add a skill row.
   * @this {MonsterSheet}
   */
  static async #onAddSkill() {
    const skills = [...foundry.utils.deepClone(this.actor._source.system.skills), {key: "", ability: "wis", bonus: this.actor.system.proficiency}];
    await this.actor.update({"system.skills": skills});
  }

  /**
   * Remove a skill row.
   * @this {MonsterSheet}
   */
  static async #onDeleteSkill(event, target) {
    const index = Number(target.closest("[data-index]")?.dataset.index);
    const skills = this.actor._source.system.skills.filter((_, i) => i !== index);
    await this.actor.update({"system.skills": skills});
  }
}
