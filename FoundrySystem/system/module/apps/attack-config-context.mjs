/**
 * What the attack setup window renders (Requirements: Combat Block 6).
 * Kept apart from the window class so the tests can build it without a browser.
 */
import {ABILITY_KEYS} from "../rules/abilities.mjs";
import {ATTACK_PROFICIENCY} from "../rules/attacks.mjs";
import {dropdown} from "../sheets/core-context.mjs";

/**
 * A label for a save DC source key: "spell:wizard:Arcane" -> "Wizard spells",
 * "ability:str" -> "Strength".
 */
function dcSourceLabel(key, rules, localize) {
  const [kind, which, list] = key.split(":");
  if ( kind === "spell" ) {
    const name = rules.classes[which]?.name ?? which;
    const lists = rules.classes[which]?.spellcasting?.lists ?? [];
    return lists.length > 1 ? `${name} spells, ${list}` : `${name} spells`;
  }
  if ( kind === "ability" ) return localize(rules.abilities[which].label);
  return key;
}

/**
 * @param {{system: object}} actor  with derived data prepared
 * @param {string} attackId
 * @param {object} rules            CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 * @returns {object|null}  null if the actor has no such attack
 */
export function prepareAttackConfigContext(actor, attackId, rules, i18n) {
  const attack = actor.system.attacks.find(a => a.id === attackId);
  if ( !attack ) return null;
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const abilityChoices = ABILITY_KEYS.map(key => ({value: key, label: localize(rules.abilities[key].label)}));
  const none = localize("MFA.Attack.None");

  const dcChoices = [
    {value: "fixed", label: localize("MFA.Attack.FixedDC")},
    ...Object.entries(actor.system.saveDcs).map(([key, dc]) => ({
      value: key, label: `${dcSourceLabel(key, rules, localize)} (DC ${dc})`
    }))
  ];

  const weaponGroups = Object.entries(Object.groupBy(rules.equipment.weapons, w => w.category))
    .map(([label, weapons]) => ({label, weapons: weapons.map(w => ({value: w.key, label: w.name}))}));

  const {toHit, damage, save} = attack.derived;
  // Derived damage lists only the sets in use; match each back to its own fieldset.
  const inUse = d => d.enabled && d.formula.trim();
  const damagePreview = d => (d ? {text: [d.label, d.type].filter(Boolean).join(" "), valid: d.valid} : null);
  const first = inUse(attack.damage) ? damage[0] : null;
  const second = inUse(attack.damage2) ? damage[first ? 1 : 0] : null;

  // The attack's own numbers show above; global modifiers are added when it is rolled.
  const globals = actor.system.modifiers
    .filter(m => m.active && !m.invalid && m.value.trim() && (m.target !== "ac"))
    .map(m => `${m.name.trim() || m.type.trim() || localize(`MFA.Modifier.${m.target}`)} ${m.value.trim()}`);
  const spells = [...(actor.items ?? [])].filter(i => i.type === "spell").sort((a, b) => a.name.localeCompare(b.name));

  return {
    attack,
    spell: dropdown("spellId", attack.spellId, spells.map(s => ({value: s.id, label: s.name})), {blank: none}),
    toHitAbility: dropdown("toHit.ability", attack.toHit.ability, abilityChoices, {blank: none}),
    proficiency: dropdown("toHit.proficiency", attack.toHit.proficiency,
      ATTACK_PROFICIENCY.map(p => ({value: p, label: localize(`MFA.Attack.Proficiency.${p}`)})), {blank: null}),
    damageAbility: dropdown("damage.ability", attack.damage.ability, abilityChoices, {blank: none}),
    damage2Ability: dropdown("damage2.ability", attack.damage2.ability, abilityChoices, {blank: none}),
    saveAbility: dropdown("save.ability", attack.save.ability, abilityChoices, {blank: null}),
    dcSource: dropdown("save.dcSource", attack.save.dcSource, dcChoices, {blank: null}),
    damageTypes: rules.damageTypes,
    weaponGroups,
    preview: {
      toHit: toHit ? format("MFA.Attack.PreviewToHit", {
        bonus: toHit.label,
        critical: toHit.critical === 20 ? "20" : `${toHit.critical}–20`
      }) : "",
      damage: damagePreview(first),
      damage2: damagePreview(second),
      globals: globals.length ? format("MFA.Attack.RolledWith", {list: globals.join(", ")}) : "",
      save: save ? format("MFA.Attack.SaveLine", {
        dc: save.dc ?? "?", ability: localize(rules.abilities[save.ability]?.label ?? save.ability)
      }) : ""
    }
  };
}
