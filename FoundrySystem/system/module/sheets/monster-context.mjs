/**
 * What the monster sheet renders, prepared from a monster: a stat block
 * whose numbers can be changed, and whose values roll when clicked.
 * Kept apart from the sheet class so the tests can build it without a browser.
 */
import {ABILITY_KEYS, formatModifier} from "../rules/abilities.mjs";
import {SIZES} from "../rules/monster.mjs";
import {attackRows, dropdown, modifierRows, selectionToggles} from "./core-context.mjs";

/** The stat block's text lines, in the order a stat block prints them. */
export const MONSTER_LINES = Object.freeze(["senses", "languages", "vulnerabilities", "resistances", "immunities", "conditionImmunities"]);

/** The stat block's longer texts, edited with Foundry's editor. */
export const MONSTER_TEXTS = Object.freeze(["traits", "actions", "reactions", "legendary", "notes"]);

/**
 * @param {{name: string, uuid?: string, system: object}} actor  with derived data prepared
 * @param {object} rules       CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 * @param {object} [options]
 * @param {Record<string, string>} [options.enriched]  each text's HTML, enriched for display
 * @param {boolean} [options.editable]
 */
export function prepareMonsterContext(actor, rules, i18n, {enriched={}, editable=true}={}) {
  const system = actor.system;
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const abilityName = key => localize(rules.abilities[key].label);
  const abilityChoices = ABILITY_KEYS.map(key => ({value: key, label: localize(rules.abilities[key].abbreviation)}));
  const skillChoices = Object.values(rules.skills).map(s => ({value: s.key, label: s.name}));

  return {
    size: dropdown("system.size", system.size, SIZES.map(s => ({value: s, label: localize(`MFA.Size.${s}`)})), {blank: null}),
    kind: system.kind,
    alignment: system.alignment,
    ac: {value: system.ac.value, note: system.ac.note, total: system.ac.total},
    hp: {
      value: system.hp.value,
      max: system.hp.max,
      formula: system.hp.formula,
      rollLabel: format("MFA.Monster.RollHP", {formula: system.hp.formula || "?"}),
      average: system.hp.average
    },
    speed: system.speed,
    combatSpeed: system.speedCombat,
    initiative: formatModifier(system.initiative.total),
    initiativeLabel: localize("MFA.Check.Initiative"),
    proficiency: system.proficiency,
    exhaustion: system.exhaustion,
    morale: {
      value: system.morale.value,
      never: system.morale.never,
      label: system.morale.never ? localize("MFA.Monster.MoraleNever") : formatModifier(system.morale.value),
      rollLabel: localize("MFA.Morale.Roll")
    },
    abilities: ABILITY_KEYS.map(key => {
      const a = system.abilities[key];
      return {
        key,
        abbreviation: localize(rules.abilities[key].abbreviation),
        name: `system.abilities.${key}.value`,
        value: a.value,
        mod: formatModifier(a.mod),
        save: formatModifier(a.save),
        saveName: `system.abilities.${key}.saveProficient`,
        saveProficient: a.saveProficient,
        checkLabel: format("MFA.Check.Ability", {ability: abilityName(key)}),
        saveLabel: format("MFA.Check.Save", {ability: abilityName(key)}),
        proficiencyLabel: format("MFA.Check.SaveProficiency", {ability: abilityName(key)})
      };
    }),
    skills: system.skills.map((row, i) => ({
      index: i,
      prefix: `system.skills.${i}`,
      key: dropdown(`system.skills.${i}.key`, row.key, skillChoices, {blank: localize("MFA.Skill.Choose")}),
      ability: dropdown(`system.skills.${i}.ability`, row.ability, abilityChoices, {blank: null}),
      bonus: row.bonus,
      total: formatModifier(row.total),
      skill: row.key,
      rollLabel: format("MFA.Check.Skill", {skill: row.name || "?", ability: localize(rules.abilities[row.ability]?.abbreviation ?? row.ability)}),
      deleteLabel: format("MFA.Monster.DeleteSkill", {skill: row.name || "?"})
    })),
    lines: MONSTER_LINES.map(key => ({key, name: `system.${key}`, value: system[key], label: localize(`MFA.Monster.${key}`)})),
    texts: MONSTER_TEXTS.map(key => ({
      key, name: `system.${key}`, value: system[key], html: enriched[key] ?? system[key], label: localize(`MFA.Monster.${key}`)
    })),
    attacks: attackRows(system, i18n),
    modifiers: modifierRows(system, localize),
    damageTypes: rules.damageTypes,
    selection: selectionToggles(system, localize),
    // 12-encounters-and-combat.md: monsters roll death saves as characters do.
    deathSaveDisabled: system.hp.value > 0,
    editable,
    uuid: actor.uuid
  };
}
