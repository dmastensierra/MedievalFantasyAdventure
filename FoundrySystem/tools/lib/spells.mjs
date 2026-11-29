/**
 * Load the spells in Rules/data/spells/*.yaml for the spell compendium.
 *
 * Kept out of the runtime rules data: the compendium is where Foundry looks
 * spells up, and the descriptions would add half a megabyte to every page.
 */
import {readFile, readdir} from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import {typstToHtml} from "./markup.mjs";
import {DATA_DIR, slugify} from "./rules-data.mjs";

export const SPELL_LISTS = Object.freeze(["Arcane", "Divine", "Primal"]);
const COMPONENT_LETTERS = ["V", "S", "M"];

/**
 * @param {string} [dir]  the Rules/data/spells directory
 * @returns {Promise<object[]>}  spells in tier order, then file order
 * @throws {Error} listing every problem found
 */
export async function loadSpells(dir=path.join(DATA_DIR, "spells")) {
  const files = (await readdir(dir)).filter(f => f.endsWith(".yaml"))
    .sort((a, b) => (a === "cantrips.yaml" ? -1 : b === "cantrips.yaml" ? 1 : a.localeCompare(b, undefined, {numeric: true})));
  const problems = [];
  const spells = [];
  const seen = new Set();

  for ( const file of files ) {
    const doc = YAML.parse(await readFile(path.join(dir, file), "utf8"));
    const fileTier = file === "cantrips.yaml" ? 0 : Number(file.match(/tier-(\d+)/)?.[1]);
    for ( const s of doc?.spells ?? [] ) {
      const where = `${file} > ${s.name ?? "(unnamed)"}`;
      const problem = message => problems.push(`${where}: ${message}`);
      if ( !s.name ) { problem("no name"); continue; }
      const key = slugify(s.name);
      if ( seen.has(key) ) problem("listed twice");
      seen.add(key);
      if ( s.tier !== fileTier ) problem(`tier ${s.tier} in the file for tier ${fileTier}`);
      for ( const list of s.lists ?? [] ) if ( !SPELL_LISTS.includes(list) ) problem(`unknown spell list "${list}"`);
      const letters = s.components?.letters ?? [];
      for ( const l of letters ) if ( !COMPONENT_LETTERS.includes(l) ) problem(`unknown component "${l}"`);
      if ( !s.text ) problem("no text");
      const castingTime = s["casting-time"];

      spells.push({
        key,
        name: s.name,
        tier: s.tier,
        school: s.school ?? "",
        lists: s.lists ?? [],
        castingTime: castingTime === undefined ? "" : String(castingTime),
        segments: Number.isInteger(castingTime) ? castingTime : null,
        range: s.range ?? "",
        components: {
          verbal: letters.includes("V"),
          somatic: letters.includes("S"),
          material: letters.includes("M"),
          materials: s.components?.material ?? ""
        },
        duration: s.duration ?? "",
        concentration: Boolean(s.concentration),
        ritual: Boolean(s.ritual),
        description: typstToHtml(s.text),
        higherTiers: typstToHtml(s["higher-tiers"])
      });
    }
  }
  if ( problems.length ) throw new Error(`Spell data has ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  return spells;
}
