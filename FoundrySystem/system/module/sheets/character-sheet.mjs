const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

const TEMPLATES = "systems/mfa/templates/actor/character";

/**
 * The MFA character sheet: Core, Spells, Possessions and Bio tabs.
 *
 * The tabs are placeholders until Phase 3 lays out the Core tab from
 * FoundryCharSheet/MFACharSheetCoreTab.png.
 */
export default class CharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["mfa", "character"],
    position: {width: 840, height: 900},
    window: {resizable: true},
    form: {submitOnChange: true}
  };

  /** @override */
  static PARTS = {
    tabs: {template: "templates/generic/tab-navigation.hbs"},
    core: {template: `${TEMPLATES}/core.hbs`, scrollable: [""]},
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
    const {skills, classes, races, proficiency, equipment} = CONFIG.MFA;
    const skillList = Object.values(skills);
    context.actor = this.actor;
    context.rulesSummary = {
      coreSkills: skillList.filter(s => s.category === "core").length,
      ancillarySkills: skillList.filter(s => s.category === "ancillary").length,
      classes: Object.values(classes).map(c => c.name).join(", "),
      races: Object.values(races).map(r => r.name).join(", "),
      levels: proficiency.length,
      items: equipment.armor.length + equipment.weapons.length + equipment.gear.length
    };
    return context;
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( partId in context.tabs ) context.tab = context.tabs[partId];
    return context;
  }
}
