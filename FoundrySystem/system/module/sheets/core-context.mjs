/**
 * What the Core tab's templates render, prepared from a character.
 *
 * Kept apart from the sheet class so the tests can build it without a
 * browser. Field names, labels and selected options are all worked out here,
 * so the templates only lay things out.
 */
import {ABILITY_KEYS, formatModifier} from "../rules/abilities.mjs";

/** Coins on the Inventory block, in display order. */
export const COIN_KEYS = Object.freeze(["cp", "sp", "gp"]);

/**
 * A dropdown: its field name and its options, with the current value selected.
 * A value missing from the options (say, a skill the rules data no longer has)
 * is kept as an extra option, so saving the sheet never silently clears it.
 * @param {string} name                              form field name
 * @param {string} value                             current value
 * @param {{value: string, label: string}[]} choices
 */
export function dropdown(name, value, choices) {
  const options = [{value: "", label: ""}, ...choices];
  if ( value && !choices.some(c => c.value === value) ) options.push({value, label: value});
  return {name, value, options: options.map(o => ({...o, selected: o.value === (value ?? "")}))};
}

/** A group of radio buttons, for the Selection block's toggles. */
function radios(name, value, choices) {
  return choices.map(([choice, label]) => ({name, value: choice, label, checked: choice === value}));
}

/**
 * @param {{name: string, img: string, system: object}} actor  with derived data prepared
 * @param {object} rules                                       CONFIG.MFA
 * @param {(key: string) => string} localize
 */
export function prepareCoreContext(actor, rules, localize) {
  const system = actor.system;
  const abbreviation = key => localize(rules.abilities[key].abbreviation);
  const abilityName = key => localize(rules.abilities[key].label);

  const classChoices = Object.values(rules.classes)
    .filter(c => c.status !== "not-implemented")
    .map(c => ({value: c.key, label: c.name}));
  const skillChoices = category => Object.values(rules.skills)
    .filter(s => s.category === category)
    .map(s => ({value: s.key, label: s.name}));

  const skillRows = list => system.skills[list].map((row, i) => {
    const prefix = `system.skills.${list}.${i}`;
    const cells = [0, 1].map(j => {
      const value = row.values?.[j];
      return value ? {label: abbreviation(value.ability), total: value.total} : {label: "-", total: ""};
    });
    return {
      prefix, classSkill: row.classSkill, expertise: row.expertise, cells,
      ...dropdown(`${prefix}.key`, row.key, skillChoices(list))
    };
  });

  return {
    identity: {
      img: actor.img,
      name: actor.name,
      race: dropdown("system.race", system.race, Object.values(rules.races).map(r => ({value: r.key, label: r.name}))),
      classes: system.classes.map((c, i) => ({
        ...dropdown(`system.classes.${i}.key`, c.key, classChoices),
        levelName: `system.classes.${i}.level`,
        level: c.level || ""
      })),
      xp: system.xp,
      alignment: dropdown("system.alignment", system.alignment,
        Object.values(rules.alignments).map(a => ({value: a.key, label: a.name})))
    },

    selection: {
      audience: radios("system.rollOptions.audience", system.rollOptions.audience, [
        ["public", localize("MFA.Roll.Public")],
        ["judge", localize("MFA.Roll.Judge")]
      ]),
      advantage: radios("system.rollOptions.advantage", system.rollOptions.advantage, [
        ["advantage", localize("MFA.Roll.Advantage")],
        ["normal", localize("MFA.Roll.Normal")],
        ["disadvantage", localize("MFA.Roll.Disadvantage")]
      ])
    },

    abilities: ABILITY_KEYS.map(key => ({
      key,
      label: abilityName(key),
      mod: formatModifier(system.abilities[key].mod),
      name: `system.abilities.${key}.value`,
      score: system.abilities[key].value
    })),

    saves: ABILITY_KEYS.map(key => ({
      key,
      label: abilityName(key),
      name: `system.abilities.${key}.saveProficient`,
      proficient: system.abilities[key].saveProficient,
      total: system.abilities[key].save
    })),

    skills: {core: skillRows("core"), ancillary: skillRows("ancillary")},

    combat: {
      initiative: system.initiative.total,
      combatSpeed: system.speed.combat,
      movementSpeed: system.speed.movement,
      ac: system.ac.value,
      hp: {value: system.hp.value, max: system.hp.max},
      initiativeBonus: system.initiative.bonus,
      speedBonus: system.speed.bonus,
      exhaustion: system.exhaustion
    },

    coins: COIN_KEYS.map(key => ({
      key,
      label: localize(`MFA.Coin.${key}`),
      name: `system.coins.${key}`,
      value: system.coins[key]
    }))
  };
}
