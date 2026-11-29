/**
 * What the spell preparation window shows, from a character and the counts
 * planned so far. Kept apart from the window so the tests can build it
 * without a browser.
 */
import {characterPreparationPlan, formatMinutes} from "../rules/spells.mjs";

/** "3 / 6", or "3 / —" for a class with no limit. */
const against = (count, limit) => `${count} / ${limit ?? "—"}`;

/**
 * @param {{name: string, system: object, items: Iterable<object>}} actor  with derived data prepared
 * @param {Record<string, number>} planned  the planned count, by spell id
 * @param {object} rules  CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 */
export function preparePreparationContext(actor, planned, rules, i18n) {
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const plan = characterPreparationPlan(actor, planned, rules);
  const {spellcasting} = actor.system;
  const names = new Map([...actor.items].map(i => [i.id, i.name]));

  // Each casting class's spells and cantrips, as planned, against its limits.
  const classes = spellcasting.map(entry => {
    const c = plan.classes[entry.class];
    return {
      name: rules.classes[entry.class].name,
      level: entry.level,
      spells: against(c.spells, c.spellLimit),
      overSpells: c.overSpells,
      cantrips: against(c.cantrips, c.cantripLimit),
      overCantrips: c.overCantrips
    };
  });

  const several = spellcasting.length > 1;
  const rows = plan.spells.map(row => {
    const name = names.get(row.id);
    const change = row.to - row.from;
    return {
      id: row.id,
      name,
      tier: row.tier,
      count: row.to,
      added: change > 0,
      removed: change < 0,
      // "+1 · 30 min", "−1"; or why it cannot be prepared.
      change: [change > 0 ? `+${change}` : (change < 0 ? `−${-change}` : ""), row.minutes ? formatMinutes(row.minutes) : ""]
        .filter(Boolean).join(" · "),
      cannot: row.cannot ? localize(`MFA.Prepare.Cannot.${row.cannot}`) : "",
      className: several ? rules.classes[row.classKey].name : "",
      canAdd: row.canAdd,
      canRemove: row.canRemove,
      addLabel: format("MFA.Prepare.Add", {spell: name}),
      removeLabel: format("MFA.Prepare.Remove", {spell: name}),
      countLabel: format("MFA.Prepare.Count", {spell: name})
    };
  });

  // By tier, alphabetically, as on the Spells tab.
  const tiers = Array.from({length: 10}, (_, tier) => ({
    label: tier === 0 ? localize("MFA.Spell.Cantrips") : format("MFA.Item.TierN", {tier}),
    spells: rows.filter(r => r.tier === tier).sort((a, b) => a.name.localeCompare(b.name))
  })).filter(t => t.spells.length);

  return {
    classes,
    tiers,
    empty: !rows.length,
    time: formatMinutes(plan.minutes),
    over: plan.over,
    changed: plan.changed
  };
}
