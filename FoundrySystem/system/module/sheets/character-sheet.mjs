import {ABILITY_KEYS, formatModifier} from "../rules/abilities.mjs";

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
    context.calculated = this.#prepareCalculated();
    return context;
  }

  /**
   * The derived values, as text, for the placeholder Core tab. Phase 3 replaces
   * this with the real layout.
   */
  #prepareCalculated() {
    const system = this.actor.system;
    const {abilities, classes} = CONFIG.MFA;
    const localize = key => game.i18n.localize(key);
    const unset = value => value ?? "not set";
    return {
      level: system.level,
      proficiency: formatModifier(system.proficiency),
      abilities: ABILITY_KEYS.map(key => ({
        label: localize(abilities[key].label),
        score: system.abilities[key].value,
        mod: formatModifier(system.abilities[key].mod),
        save: system.abilities[key].save,
        proficient: system.abilities[key].saveProficient
      })),
      skills: [...system.skills.core, ...system.skills.ancillary].filter(row => row.name).map(row => ({
        name: row.name,
        values: row.values.map(v => `${localize(abilities[v.ability].abbreviation)} ${v.total}`).join(", ")
      })),
      initiative: system.initiative.total,
      speed: system.speed,
      ac: system.ac.value,
      hp: system.hp,
      spellcasting: system.spellcasting.map(s => {
        const lists = s.lists.map(l => `${l.list} (${localize(abilities[l.ability].abbreviation)}) ${formatModifier(l.bonus)}`);
        return `${classes[s.class].name} ${s.level}: highest tier ${unset(s.maxTier)}; prepares ${unset(s.prepared)} `
          + `spells and ${unset(s.cantrips)} cantrips; casting ${lists.join(", ")}`;
      })
    };
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( partId in context.tabs ) context.tab = context.tabs[partId];
    return context;
  }
}
