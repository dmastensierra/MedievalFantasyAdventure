import AttackConfig from "../apps/attack-config.mjs";
import SpellPreparation from "../apps/spell-preparation.mjs";
import {blankModifier} from "../rules/attacks.mjs";
import {promptAmmunition} from "../dice/attacks.mjs";
import {rollInitiative} from "../dice/checks.mjs";
import {promptGoodRest} from "../dice/good-rest-prompt.mjs";
import {postSpell, promptCastSpell, quickCast, spellbookForNewSpell} from "../dice/spells.mjs";
import {toggleLight} from "../documents/inventory.mjs";
import {itemFieldChanges} from "../rules/inventory.mjs";
import {spellbookIds} from "../rules/spells.mjs";
import {BIO_TEXTS, prepareBioContext} from "./bio-context.mjs";
import {prepareCoreContext} from "./core-context.mjs";
import {fitAll, fitText} from "./fit-text.mjs";
import {locationLabel, preparePossessionsContext} from "./possessions-context.mjs";
import {prepareSpellsContext} from "./spells-context.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

const TEMPLATES = "systems/mfa/templates/actor/character";

/** The Core tab's blocks, rendered as partials from core.hbs. */
const CORE_PARTIALS = ["options", "identity", "selection", "attributes", "saves-skills", "skill-cells", "combat", "inventory"]
  .map(name => `${TEMPLATES}/core/${name}.hbs`);

/**
 * The MFA character sheet: Core, Spells, Possessions and Bio tabs.
 *
 * The Core tab follows FoundryCharSheet/MFACharSheetCoreTab.png; the others
 * follow FoundryCharSheet/Requirements.md. Inputs that change one of the
 * character's items rather than the character (a spell's prepared count, an
 * item's quantity or location) carry data-item-field and save to that item.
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
      goodRest: CharacterSheet.#onGoodRest,
      rollAttack: CharacterSheet.#onRollAttack,
      editAttack: CharacterSheet.#onEditAttack,
      addAttack: CharacterSheet.#onAddAttack,
      addModifier: CharacterSheet.#onAddModifier,
      castSpell: CharacterSheet.#onCastSpell,
      spellToChat: CharacterSheet.#onSpellToChat,
      showSpell: CharacterSheet.#onShowSpell,
      openSpellList: CharacterSheet.#onOpenSpellList,
      prepareSpells: CharacterSheet.#onPrepareSpells,
      showItem: CharacterSheet.#onShowItem,
      toggleLight: CharacterSheet.#onToggleLight,
      createItem: CharacterSheet.#onCreateItem,
      deleteItem: CharacterSheet.#onDeleteItem,
      addLocation: CharacterSheet.#onAddLocation,
      deleteLocation: CharacterSheet.#onDeleteLocation,
      addTitle: CharacterSheet.#onAddTitle,
      deleteTitle: CharacterSheet.#onDeleteTitle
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
    context.spells = prepareSpellsContext(this.actor, CONFIG.MFA, game.i18n);
    context.possessions = preparePossessionsContext(this.actor, CONFIG.MFA, game.i18n);
    return context;
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( partId in context.tabs ) context.tab = context.tabs[partId];
    if ( partId === "bio" ) {
      const {TextEditor} = foundry.applications.ux;
      const enriched = {};
      for ( const key of BIO_TEXTS ) {
        enriched[key] = await TextEditor.implementation.enrichHTML(this.actor.system.bio[key], {relativeTo: this.actor});
      }
      context.bio = prepareBioContext(this.actor, game.i18n, {enriched, editable: this.isEditable});
    }
    return context;
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Refit a value as it is typed or chosen.
    this.element.addEventListener("input", event => {
      if ( event.target.matches?.(".mfa-fit") ) fitText(event.target);
    });
    // A spell's prepared count, an item's quantity, equipped box or location belong to the item.
    this.element.addEventListener("change", event => {
      const input = event.target.closest?.("[data-item-field]");
      if ( !input ) return;
      const item = this.actor.items.get(input.closest("[data-item-id]")?.dataset.itemId);
      item?.update(itemFieldChanges(input));
    });
  }

  /**
   * Add a dropped item. A spell dropped on a character who prepares from a
   * spellbook, and has just one, is written into that book.
   * @inheritDoc
   */
  async _onDropItem(event, item) {
    const created = await super._onDropItem(event, item);
    if ( (created?.type === "spell") && !created.system.spellbooks.length ) {
      const books = [...spellbookIds(this.actor.items)];
      const book = spellbookForNewSpell(this.actor.system.spellcasting, CONFIG.MFA, books);
      if ( book ) await created.update({"system.spellbooks": [book]});
    }
    return created;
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
   * Ask where the character slept, then roll the good rest check. A good
   * rest lets a spellcaster prepare spells, so their preparation window opens.
   * @this {CharacterSheet}
   */
  static async #onGoodRest() {
    const choice = await promptGoodRest();
    if ( !choice ) return;
    const result = await this.actor.rollGoodRest(choice);
    if ( result?.goodRest && this.actor.system.spellcasting.length ) SpellPreparation.open(this.actor);
  }

  /**
   * Open the spell preparation window.
   * @this {CharacterSheet}
   */
  static #onPrepareSpells() {
    SpellPreparation.open(this.actor);
  }

  /** The id of the attack line a clicked element belongs to. */
  static #attackId(target) {
    return target.closest("[data-attack-id]")?.dataset.attackId;
  }

  /**
   * Roll an attack line. One that casts a spell asks how to cast it first,
   * as the Spells tab does, unless Shift is held: then, in combat, it is begun.
   * @this {CharacterSheet}
   */
  static async #onRollAttack(event, target) {
    const attackId = CharacterSheet.#attackId(target);
    // With more than one kind of ammunition left (arrows, and arrows +1), which to use.
    const ammo = event.shiftKey ? {} : await promptAmmunition(this.actor, attackId);
    if ( !ammo ) return;
    const spellId = this.actor.system.attacks.find(a => a.id === attackId)?.spellId;
    const spell = spellId ? this.actor.items.get(spellId) : null;
    const cast = !spell ? {} : (event.shiftKey ? quickCast(this.actor, spell) : await promptCastSpell(this.actor, spell));
    if ( cast ) return this.actor.rollAttack(attackId, {cast, ...ammo});
  }

  /**
   * Open an attack line's setup window, or bring it forward if it is open.
   * @this {CharacterSheet}
   */
  static #onEditAttack(event, target) {
    CharacterSheet.openAttackConfig(this.actor, CharacterSheet.#attackId(target));
  }

  /**
   * Add an attack line and open its setup window.
   * @this {CharacterSheet}
   */
  static async #onAddAttack() {
    const id = foundry.utils.randomID();
    const attacks = [...foundry.utils.deepClone(this.actor._source.system.attacks), {id, name: game.i18n.localize("MFA.Attack.New")}];
    await this.actor.update({"system.attacks": attacks});
    CharacterSheet.openAttackConfig(this.actor, id);
  }

  /**
   * Add a global modifier row, ready to use.
   * @this {CharacterSheet}
   */
  static async #onAddModifier() {
    const modifiers = [...foundry.utils.deepClone(this.actor._source.system.modifiers), {...blankModifier(), active: true}];
    await this.actor.update({"system.modifiers": modifiers});
  }

  /** The spell item a clicked element belongs to. */
  static #spell(sheet, target) {
    return sheet.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  /**
   * Cast a spell: ask how first, or cast it at its own tier with Shift held
   * (in combat, begin casting it).
   * @this {CharacterSheet}
   */
  static async #onCastSpell(event, target) {
    const spell = CharacterSheet.#spell(this, target);
    if ( !spell ) return;
    const options = event.shiftKey ? quickCast(this.actor, spell) : await promptCastSpell(this.actor, spell);
    if ( options ) return this.actor.castSpell(spell.id, options);
  }

  /**
   * Post a spell's description to chat.
   * @this {CharacterSheet}
   */
  static #onSpellToChat(event, target) {
    const spell = CharacterSheet.#spell(this, target);
    if ( spell ) return postSpell(this.actor, spell);
  }

  /**
   * Open a spell's sheet, to read or change it.
   * @this {CharacterSheet}
   */
  static #onShowSpell(event, target) {
    CharacterSheet.#spell(this, target)?.sheet.render(true);
  }

  /** Open the Spells compendium, to drag spells from. */
  static #onOpenSpellList() {
    game.packs.get("mfa.spells")?.render(true);
  }

  /** The item a clicked element belongs to. */
  static #item(sheet, target) {
    return sheet.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  /**
   * Open an item's sheet: its details, container, location and more.
   * @this {CharacterSheet}
   */
  static #onShowItem(event, target) {
    CharacterSheet.#item(this, target)?.sheet.render(true);
  }

  /**
   * Light a light source, or put it out.
   * @this {CharacterSheet}
   */
  static #onToggleLight(event, target) {
    const item = CharacterSheet.#item(this, target);
    if ( item ) return toggleLight(this.actor, item);
  }

  /**
   * Add a new piece of gear, carried, and open it to fill in.
   * @this {CharacterSheet}
   */
  static async #onCreateItem() {
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{name: game.i18n.localize("MFA.Possessions.NewItemName"), type: "gear"}]);
    item?.sheet.render(true);
  }

  /**
   * Delete an item, after asking.
   * @this {CharacterSheet}
   */
  static #onDeleteItem(event, target) {
    return CharacterSheet.#item(this, target)?.deleteDialog();
  }

  /**
   * Add a storage location.
   * @this {CharacterSheet}
   */
  static async #onAddLocation() {
    const locations = [...foundry.utils.deepClone(this.actor._source.system.locations), {id: foundry.utils.randomID()}];
    await this.actor.update({"system.locations": locations});
  }

  /**
   * Delete a storage location, after asking. What is kept there stays listed,
   * under "Location deleted", to be moved.
   * @this {CharacterSheet}
   */
  static async #onDeleteLocation(event, target) {
    const id = target.closest("[data-location-id]")?.dataset.locationId;
    const location = this.actor.system.locations.find(l => l.id === id);
    if ( !location ) return;
    const name = locationLabel(location) || game.i18n.localize("MFA.Possessions.ThisLocation");
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("MFA.Possessions.DeleteLocationTitle")},
      content: `<p>${foundry.utils.escapeHTML(game.i18n.format("MFA.Possessions.DeleteLocationConfirm", {location: name}))}</p>`
    });
    if ( !confirmed ) return;
    await this.actor.update({"system.locations": this.actor._source.system.locations.filter(l => l.id !== id)});
  }

  /**
   * Add a title granted.
   * @this {CharacterSheet}
   */
  static async #onAddTitle() {
    const titles = [...foundry.utils.deepClone(this.actor._source.system.bio.titles), {title: "", grantedBy: ""}];
    await this.actor.update({"system.bio.titles": titles});
  }

  /**
   * Delete a title.
   * @this {CharacterSheet}
   */
  static async #onDeleteTitle(event, target) {
    const index = Number(target.closest("[data-index]")?.dataset.index);
    const titles = this.actor._source.system.bio.titles.filter((_, i) => i !== index);
    await this.actor.update({"system.bio.titles": titles});
  }

  /** Show the setup window for one of an actor's attacks. */
  static openAttackConfig(actor, attackId) {
    const id = `mfa-attack-${actor.id}-${attackId}`;
    const app = foundry.applications.instances.get(id) ?? new AttackConfig({actor, attackId});
    return app.render({force: true});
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
