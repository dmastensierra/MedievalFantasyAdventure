/**
 * What the Spells tab renders (Requirements: Spells Page), prepared from a
 * character and their spell items. Kept apart from the sheet class so the
 * tests can build it without a browser.
 */
import {formatModifier} from "../rules/abilities.mjs";
import {castable, preparedByClass, spellbookIds} from "../rules/spells.mjs";

/**
 * @param {{system: object, items: Iterable<object>}} actor  with derived data prepared
 * @param {object} rules  CONFIG.MFA
 * @param {{localize: Function, format: Function}} i18n
 */
export function prepareSpellsContext(actor, rules, i18n) {
  const localize = key => i18n.localize(key);
  const format = (key, data) => i18n.format(key, data);
  const items = [...actor.items];
  const spells = items.filter(i => i.type === "spell");
  const bookIds = spellbookIds(items);
  const {spellcasting} = actor.system;
  const counts = preparedByClass(spells, spellcasting);

  // One row per casting class: its ability, save DC and bonus for each of its lists, and its limits.
  const classes = spellcasting.map(entry => {
    const count = counts[entry.class];
    const data = rules.classes[entry.class];
    return {
      name: data.name,
      level: entry.level,
      lists: entry.lists.map(l => ({
        list: l.list,
        showList: entry.lists.length > 1,
        ability: localize(rules.abilities[l.ability].abbreviation),
        bonus: formatModifier(l.bonus),
        saveDc: l.saveDc
      })),
      maxTier: entry.maxTier ?? "—",
      prepared: count.spells,
      preparedLimit: entry.prepared ?? "—",
      overPrepared: (entry.prepared !== null) && (count.spells > entry.prepared),
      cantrips: count.cantrips,
      cantripLimit: entry.cantrips ?? "—",
      overCantrips: (entry.cantrips !== null) && (count.cantrips > entry.cantrips),
      fromList: data.spellcasting?.preparesFrom === "list"
    };
  });

  // The spells, by tier, alphabetically.
  const tiers = Array.from({length: 10}, (_, tier) => ({
    tier,
    label: tier === 0 ? localize("MFA.Spell.Cantrips") : format("MFA.Item.TierN", {tier}),
    spells: spells.filter(s => s.system.tier === tier).sort((a, b) => a.name.localeCompare(b.name)).map(spell => {
      const s = spell.system;
      const can = castable(s, bookIds);
      const {verbal, somatic, material} = s.components;
      return {
        id: spell.id,
        name: spell.name,
        prepared: s.prepared,
        castable: can.any,
        fromBook: !can.prepared && can.fromBook,
        ritual: s.ritual,
        concentration: s.concentration,
        components: [verbal && "V", somatic && "S", material && "M"].filter(Boolean).join(" "),
        castLabel: format("MFA.Spell.CastLabel", {spell: spell.name}),
        preparedLabel: format("MFA.Spell.PreparedLabel", {spell: spell.name})
      };
    })
  })).filter(t => t.spells.length);

  return {classes, tiers, hasSpells: spells.length > 0};
}
