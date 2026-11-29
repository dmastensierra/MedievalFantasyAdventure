import {toggleLight} from "../documents/inventory.mjs";
import {itemFormChanges, prepareItemContext} from "./item-context.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

const TEMPLATES = "systems/mfa/templates/item";

/**
 * The sheet for MFA items: a header, the details for the item's type, and its
 * description. Compendium entries open in it read-only.
 */
export default class ItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["mfa", "item"],
    position: {width: 540, height: 620},
    window: {resizable: true},
    form: {submitOnChange: true},
    actions: {toggleLight: ItemSheet.#onToggleLight}
  };

  /** The details part's template is chosen by item type; see _configureRenderParts. */
  static PARTS = {
    header: {template: `${TEMPLATES}/header.hbs`},
    details: {
      template: `${TEMPLATES}/gear.hbs`,
      templates: [`${TEMPLATES}/carried.hbs`, "systems/mfa/templates/actor/character/core/options.hbs"]
    },
    description: {template: `${TEMPLATES}/description.hbs`, scrollable: [""]}
  };

  /** The details template for each item type. */
  static DETAILS = Object.freeze({
    weapon: `${TEMPLATES}/weapon.hbs`,
    armor: `${TEMPLATES}/armor.hbs`,
    gear: `${TEMPLATES}/gear.hbs`,
    spell: `${TEMPLATES}/spell.hbs`
  });

  /** @inheritDoc */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    parts.details.template = ItemSheet.DETAILS[this.item.type] ?? parts.details.template;
    return parts;
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    Object.assign(context, prepareItemContext(this.item, CONFIG.MFA, game.i18n));
    const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {relativeTo: this.item});
    context.descriptionHTML = await enrich(this.item.system.description);
    context.higherTiersHTML = this.item.type === "spell" ? await enrich(this.item.system.higherTiers) : "";
    return context;
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    return itemFormChanges(super._processFormData(event, form, formData));
  }

  /**
   * Light the item or put it out, as the Inventory block's flame does:
   * lighting uses fuel and lights the character's token.
   * @this {ItemSheet}
   */
  static async #onToggleLight() {
    if ( !this.item.parent ) return;
    if ( !await toggleLight(this.item.parent, this.item) ) this.render();
  }
}
