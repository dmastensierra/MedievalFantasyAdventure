/**
 * What the Core tab's templates render, prepared from a character.
 *
 * Kept apart from the sheet class so the tests can build it without a
 * browser. Field names, labels and selected options are all worked out here,
 * so the templates only lay things out.
 */
import {ABILITY_KEYS, formatModifier} from "../rules/abilities.mjs";
import {MODIFIER_TARGETS} from "../rules/attacks.mjs";
import {inventoryItems, inventoryLines, isCarried, isContainer} from "../rules/inventory.mjs";
import {formatMinutes} from "../rules/units.mjs";

/** Coins on the Inventory block, in display order. */
export const COIN_KEYS = Object.freeze(["cp", "sp", "gp"]);

/**
 * A dropdown: its field name and its options, with the current value selected.
 * A value missing from the options (say, a skill the rules data no longer has)
 * is kept as an extra option, so saving the sheet never silently clears it.
 * @param {string} name                              form field name
 * @param {string} value                             current value
 * @param {{value: string, label: string}[]} choices
 * @param {object} [options]
 * @param {string|null} [options.blank=""]  label for an empty first choice, or null for none
 */
export function dropdown(name, value, choices, {blank=""}={}) {
  const options = blank === null ? [...choices] : [{value: "", label: blank}, ...choices];
  if ( value && !choices.some(c => c.value === value) ) options.push({value, label: value});
  return {name, value, options: options.map(o => ({...o, selected: o.value === (value ?? "")}))};
}

/** A group of radio buttons, for the Selection block's toggles. */
function radios(name, value, choices) {
  return choices.map(([choice, label]) => ({name, value: choice, label, checked: choice === value}));
}

/** The Selection block's toggles: who sees rolls, and advantage. Characters and monsters have them. */
export function selectionToggles(system, localize) {
  return {
    audience: radios("system.rollOptions.audience", system.rollOptions.audience, [
      ["public", localize("MFA.Roll.Public")],
      ["judge", localize("MFA.Roll.Judge")]
    ]),
    advantage: radios("system.rollOptions.advantage", system.rollOptions.advantage, [
      ["advantage", localize("MFA.Roll.Advantage")],
      ["normal", localize("MFA.Roll.Normal")],
      ["disadvantage", localize("MFA.Roll.Disadvantage")]
    ])
  };
}

/** Attack lines as the combat block lists them: name, bonus, damage. */
export function attackRows(system, i18n) {
  return system.attacks.map(attack => {
    const name = attack.name || i18n.localize("MFA.Attack.Unnamed");
    const {toHit, damage, save} = attack.derived;
    return {
      id: attack.id,
      name,
      // An attack with only a saving throw shows its DC where the attack bonus would be.
      bonus: toHit?.label ?? (Number.isFinite(save?.dc) ? `DC ${save.dc}` : ""),
      damage: damage.map(d => [d.label, d.type].filter(Boolean).join(" ")).join(", "),
      invalid: damage.some(d => !d.valid),
      rollLabel: i18n.format("MFA.Attack.RollLabel", {name}),
      setupLabel: i18n.format("MFA.Attack.SetupLabel", {name})
    };
  });
}

/** Global modifier rows as the combat block lists them. */
export function modifierRows(system, localize) {
  return system.modifiers.map((modifier, i) => ({
    prefix: `system.modifiers.${i}`,
    active: modifier.active,
    value: modifier.value,
    name: modifier.name,
    type: modifier.type,
    invalid: modifier.invalid,
    target: dropdown(`system.modifiers.${i}.target`, modifier.target,
      MODIFIER_TARGETS.map(t => ({value: t, label: localize(`MFA.Modifier.${t}`)})), {blank: null})
  }));
}

/**
 * @param {{name: string, img: string, system: object}} actor  with derived data prepared
 * @param {object} rules                                       CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n        game.i18n
 */
export function prepareCoreContext(actor, rules, i18n) {
  const system = actor.system;
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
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
      if ( !value ) return {label: "-", total: "", rollable: false};
      const label = abbreviation(value.ability);
      return {
        label, total: value.total, rollable: true, skill: row.key, ability: value.ability,
        rollLabel: format("MFA.Check.Skill", {skill: row.name, ability: label})
      };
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

    selection: selectionToggles(system, localize),

    abilities: ABILITY_KEYS.map(key => ({
      key,
      label: abilityName(key),
      mod: formatModifier(system.abilities[key].mod),
      name: `system.abilities.${key}.value`,
      score: system.abilities[key].value,
      rollLabel: format("MFA.Check.Ability", {ability: abilityName(key)})
    })),

    saves: ABILITY_KEYS.map(key => ({
      key,
      label: abilityName(key),
      name: `system.abilities.${key}.saveProficient`,
      proficient: system.abilities[key].saveProficient,
      proficiencyLabel: format("MFA.Check.SaveProficiency", {ability: abilityName(key)}),
      total: system.abilities[key].save,
      rollLabel: format("MFA.Check.Save", {ability: abilityName(key)})
    })),

    skills: {core: skillRows("core"), ancillary: skillRows("ancillary")},

    combat: {
      initiative: system.initiative.total,
      initiativeLabel: localize("MFA.Check.Initiative"),
      combatSpeed: system.speed.combat,
      movementSpeed: system.speed.movement,
      acTotal: system.ac.total,
      acBase: system.ac.value,
      hp: {value: system.hp.value, max: system.hp.max},
      attacks: attackRows(system, i18n),
      modifiers: modifierRows(system, localize),
      damageTypes: rules.damageTypes,
      initiativeBonus: system.initiative.bonus,
      speedBonus: system.speed.bonus,
      exhaustion: system.exhaustion,
      // 12-encounters-and-combat.md: death saves start at 0 hit points or fewer.
      deathSaveDisabled: system.hp.value > 0
    },

    coins: COIN_KEYS.map(key => ({
      key,
      label: localize(`MFA.Coin.${key}`),
      name: `system.coins.${key}`,
      value: system.coins[key]
    })),

    inventory: prepareInventory(actor, rules, i18n)
  };
}

/** Pounds for an item line: "2", "0.25", "" for nothing. */
export const formatPounds = lb => (lb ? String(Number(lb.toFixed(2))) : "");

/**
 * The Inventory block: what the character carries, each container's contents
 * under it, and the total weight against what they can carry (Requirements:
 * Inventory Block 5-15).
 */
export function prepareInventory(actor, rules, i18n) {
  const {system} = actor;
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const byId = new Map(inventoryItems(actor.items ?? []).map(i => [i.id, i]));
  const carried = [...byId.values()].filter(i => isCarried(i, byId));

  const lines = inventoryLines(carried).map(({item, depth, weight}) => {
    const s = item.system;
    const light = s.light?.source ? {
      lit: s.light.lit,
      label: s.light.lit
        ? format("MFA.Inventory.PutOut", {item: item.name, time: formatMinutes(s.light.remaining)})
        : format("MFA.Inventory.Light", {item: item.name})
    } : null;
    return {
      id: item.id,
      name: item.name,
      quantity: s.quantity,
      equipped: s.equipped,
      // In a container: indented, and not equipped (Inventory Block 9, 13).
      contained: depth > 0,
      depth: Math.min(depth, 3),
      container: isContainer(item),
      // A container weighs itself and its contents (Inventory Block 14).
      weight: formatPounds(weight),
      light,
      equippedLabel: format("MFA.Inventory.Equipped", {item: item.name}),
      quantityLabel: format("MFA.Inventory.Quantity", {item: item.name}),
      showLabel: format("MFA.Inventory.Show", {item: item.name})
    };
  });

  const load = system.encumbrance;
  const level = rules.encumbrance.levels.find(l => l.name === load.level);
  const effects = [];
  if ( level?.speed ) effects.push(format("MFA.Inventory.Slower", {feet: -level.speed}));
  if ( level?.disadvantage?.length ) {
    effects.push(format("MFA.Inventory.Disadvantage", {abilities: level.disadvantage.map(a => localize(rules.abilities[a].abbreviation)).join(", ")}));
  }
  return {
    lines,
    empty: !lines.length,
    weight: formatPounds(system.weight) || "0",
    capacity: load.capacity,
    status: load.overCapacity ? localize("MFA.Inventory.OverCapacity") : (load.level ?? localize("MFA.Inventory.Unencumbered")),
    effects: effects.join("; "),
    encumbered: Boolean(load.level) || load.overCapacity
  };
}
