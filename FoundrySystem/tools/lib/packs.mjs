/**
 * The documents in the system's compendium packs, built from Rules/data.
 *
 * Every document gets an id derived from its pack and key, so rebuilding a
 * pack gives the same ids and worlds keep their links to compendium entries.
 */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {TOKEN_SIZES} from "../../system/module/rules/monster.mjs";
import {markdownToHtml} from "./markup.mjs";
import {monsterSystem} from "./monsters.mjs";
import {RULES_DIR} from "./rules-data.mjs";

/** The packs, as system.json declares them. */
export const PACKS = Object.freeze([
  {name: "spells", label: "Spells", type: "Item"},
  {name: "weapons", label: "Weapons", type: "Item"},
  {name: "armor", label: "Armor", type: "Item"},
  {name: "gear", label: "Gear and Tools", type: "Item"},
  {name: "monsters", label: "Monsters", type: "Actor"}
]);

const ICONS = Object.freeze({
  spell: "icons/svg/book.svg",
  weapon: "icons/svg/sword.svg",
  armor: "icons/svg/shield.svg",
  gear: "icons/svg/item-bag.svg",
  light: "icons/svg/light.svg",
  container: "icons/svg/chest.svg",
  monster: "icons/svg/mystery-man.svg"
});

const ID_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A 16-character document id that is always the same for the same text. */
export function stableId(text) {
  const hash = createHash("sha256").update(text).digest();
  return Array.from(hash.subarray(0, 16), byte => ID_CHARACTERS[byte % ID_CHARACTERS.length]).join("");
}

/**
 * Armor class from the armor table's text: "13 + Dex Mod (max +2)" or, for a
 * shield, "+2 to 3 opponents".
 * @returns {{base: number|null, dex: boolean, maxDex: number|null, shield: number, opponents: number|null}}
 */
export function parseArmorClass(text) {
  const value = String(text ?? "");
  const shield = value.match(/^\+(\d+)\s+to\s+(\d+)\s+opponents?/i);
  if ( shield ) return {base: null, dex: false, maxDex: null, shield: Number(shield[1]), opponents: Number(shield[2])};
  const armor = value.match(/^(\d+)(\s*\+\s*Dex Mod(?:\s*\(max\s*\+(\d+)\))?)?/i);
  if ( !armor ) throw new Error(`Cannot read the armor class "${text}"`);
  return {base: Number(armor[1]), dex: Boolean(armor[2]), maxDex: armor[3] ? Number(armor[3]) : null, shield: 0, opponents: null};
}

/** A name reduced for matching: "Lantern, Hooded." and "Lantern, hooded" match. */
const normalize = name => String(name ?? "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/['’]/g, "")
  .replace(/[^a-z]+/g, " ").trim();

/**
 * The descriptions in the equipment chapter's "Adventuring Gear" section,
 * which start "**Name.** ...", by heading.
 * @returns {Promise<{heading: string, html: string}[]>}
 */
export async function loadGearDescriptions() {
  const chapter = await readFile(path.join(RULES_DIR, "src", "09-equipment.md"), "utf8");
  const section = chapter.replace(/\r\n/g, "\n").split(/^## /m).find(s => s.startsWith("Adventuring Gear")) ?? "";
  const entries = [];
  for ( const line of section.split("\n").slice(1) ) {
    const heading = line.match(/^\*{2,4}([^*]+?)\.\*\*\s*(.*)$/);
    if ( heading ) entries.push({heading: heading[1], lines: [heading[2]]});
    else if ( entries.length ) entries.at(-1).lines.push(line);
  }
  // The chapter's "---‑" is a conversion leftover for a hyphen ("5---‑foot"),
  // and newer text copies it as "----".
  return entries.map(e => ({heading: e.heading, html: markdownToHtml(e.lines.join("\n").replace(/-{2,4}‑?/g, "-"))}));
}

/**
 * Which chapter descriptions belong to a gear item: the same name, the item's
 * group ("Arcane Focus." describes every arcane focus), or a name that one
 * extends ("Rope." describes both ropes; "Oil, Lamp." the oil flask).
 */
export function descriptionsFor(item, descriptions) {
  const name = normalize(item.name);
  const group = normalize(item.group);
  return descriptions.filter(({heading}) => {
    const h = normalize(heading);
    return (h === name) || (group && h === group) || name.startsWith(`${h} `) || h.startsWith(`${name} `);
  });
}

/**
 * Build every pack's documents.
 * @param {object} options
 * @param {object} options.data          from loadRulesData()
 * @param {object[]} options.spells      from loadSpells()
 * @param {object[]} [options.monsters]  from loadMonsters()
 * @param {{heading: string, html: string}[]} options.gearDescriptions  from loadGearDescriptions()
 * @param {{coreVersion: string, systemVersion: string}} options.versions
 * @returns {Record<string, object[]>}  documents by pack name, folders first
 */
export function buildPackDocuments({data, spells, gearDescriptions, versions, monsters=[]}) {
  const stats = {coreVersion: versions.coreVersion, systemId: "mfa", systemVersion: versions.systemVersion};

  const folder = (pack, name, sort) => {
    const _id = stableId(`${pack}/folder/${name}`);
    const type = PACKS.find(p => p.name === pack)?.type ?? "Item";
    return {_id, _key: `!folders!${_id}`, name, type, folder: null, sorting: "a", sort, color: null,
      description: "", flags: {}, _stats: stats};
  };
  const item = (pack, key, {name, type, img, folder, system}) => {
    const _id = stableId(`${pack}/${key}`);
    return {_id, _key: `!items!${_id}`, name, type, img, folder, system, effects: [], flags: {}, sort: 0,
      ownership: {default: 0}, _stats: stats};
  };

  /** Folders for each distinct value of a field, in the order first seen. */
  const foldersBy = (pack, entries, field) => {
    const names = [...new Set(entries.map(e => e[field]))];
    return Object.fromEntries(names.map((name, i) => [name, folder(pack, name, (i + 1) * 100000)]));
  };

  // Spells, in a folder per tier.
  const tierName = tier => (tier === 0 ? "Cantrips" : `Tier ${tier}`);
  const spellFolders = foldersBy("spells", spells.map(s => ({tier: tierName(s.tier)})), "tier");
  const spellDocs = spells.map(s => item("spells", s.key, {
    name: s.name, type: "spell", img: ICONS.spell, folder: spellFolders[tierName(s.tier)]._id,
    system: {
      description: s.description, tier: s.tier, school: s.school, lists: s.lists,
      castingTime: s.castingTime, segments: s.segments, range: s.range, components: s.components,
      duration: s.duration, concentration: s.concentration, ritual: s.ritual, higherTiers: s.higherTiers,
      // Set once the spell is on a character.
      prepared: 0, castingClass: "", spellbooks: []
    }
  }));

  // Set once the item is on a character: equipped, where it is kept, its container, the attack that uses it up.
  const onCharacter = {equipped: false, location: "", containerId: "", attackId: ""};

  // Weapons and armor, in a folder per category.
  const {weapons, armor, gear} = data.equipment;
  const weaponFolders = foldersBy("weapons", weapons, "category");
  const weaponDocs = weapons.map(w => {
    const range = (w.properties ?? []).map(p => String(p).match(/range\s+([\d/]+)/i)).find(Boolean);
    return item("weapons", w.key, {
      name: w.name, type: "weapon", img: ICONS.weapon, folder: weaponFolders[w.category]._id,
      system: {
        description: "", quantity: 1, cost: w.costCp, weight: w.weightLb, category: w.category,
        damage: {formula: w.damage ?? "", type: w.damageType ?? ""},
        properties: (w.properties ?? []).map(String),
        range: range ? `${range[1]} ft.` : "",
        ...onCharacter
      }
    });
  });

  const armorFolders = foldersBy("armor", armor, "category");
  const armorDocs = armor.map(a => item("armor", a.key, {
    name: a.name, type: "armor", img: ICONS.armor, folder: armorFolders[a.category]._id,
    system: {
      description: "", quantity: 1, cost: a.costCp, weight: a.weightLb, category: a.category,
      ac: parseArmorClass(a.ac), acText: String(a.ac ?? ""),
      stealth: a.stealth ?? "", rest: a.rest ?? "", arcane: a.arcane ?? "",
      ...onCharacter
    }
  }));

  // Gear: cost and weight per item, so a bundle of 20 arrows is 20 arrows.
  const gearNames = new Map(gear.map(g => [g.key, g.name]));
  const gearFolders = foldersBy("gear", gear, "category");
  const gearDocs = gear.map(g => {
    const bundle = g.bundle ?? 1;
    const img = g.spellbook ? ICONS.spell : (g.light ? ICONS.light : (g.container ? ICONS.container : ICONS.gear));
    return item("gear", g.key, {
      name: g.name, type: "gear", img, folder: gearFolders[g.category]._id,
      system: {
        description: descriptionsFor(g, gearDescriptions).map(d => d.html).join("\n"),
        quantity: bundle, cost: g.costCp / bundle, weight: g.weightLb / bundle, category: g.category,
        group: g.group ?? "", bundle, spellbook: Boolean(g.spellbook),
        uses: {value: g.uses ?? 0, max: g.uses ?? 0},
        light: {
          source: Boolean(g.light), bright: g.light?.bright ?? 0, dim: g.light?.dim ?? 0,
          shape: g.light?.shape ?? "radius", minutes: g.light?.burnsMinutes ?? 0,
          fuel: g.light?.fuel ? gearNames.get(g.light.fuel) : "",
          lit: false, remaining: 0
        },
        container: {enabled: Boolean(g.container), capacity: g.container ?? ""},
        ...onCharacter
      }
    });
  });

  // Monsters, in a folder per creature type. Tokens are not linked to the
  // monster, so each placed token has hit points of its own, and are hostile.
  const monsterFolders = foldersBy("monsters", monsters, "group");
  const monsterDocs = monsters.map(m => {
    const _id = stableId(`monsters/${m.key}`);
    const {system} = monsterSystem(m, data, i => stableId(`monsters/${m.key}/attack/${i}`));
    const size = TOKEN_SIZES[system.size] ?? 1;
    return {
      _id, _key: `!actors!${_id}`, name: m.name, type: "monster", img: ICONS.monster, folder: monsterFolders[m.group]._id,
      system, items: [], effects: [], flags: {}, sort: 0, ownership: {default: 0}, _stats: stats,
      prototypeToken: {
        name: m.name, width: size, height: size, actorLink: false, appendNumber: true,
        disposition: -1, displayName: 20, displayBars: 20, bar1: {attribute: "hp"}, texture: {src: ICONS.monster}
      }
    };
  });

  return {
    monsters: [...Object.values(monsterFolders), ...monsterDocs],
    spells: [...Object.values(spellFolders), ...spellDocs],
    weapons: [...Object.values(weaponFolders), ...weaponDocs],
    armor: [...Object.values(armorFolders), ...armorDocs],
    gear: [...Object.values(gearFolders), ...gearDocs]
  };
}
