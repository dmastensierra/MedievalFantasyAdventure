/**
 * Build system/generated/rules-data.mjs from Rules/data/*.yaml.
 *
 *   npm run build    once
 *   npm run watch    again whenever Rules/data changes
 */
import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {listGuesses, loadRulesData, renderModule} from "./lib/rules-data.mjs";

const OUT = fileURLToPath(new URL("../system/generated/rules-data.mjs", import.meta.url));

try {
  const data = await loadRulesData();
  await mkdir(path.dirname(OUT), {recursive: true});
  await writeFile(OUT, renderModule(data));

  const {armor, weapons, gear} = data.equipment;
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}:`);
  console.log(`  ${Object.keys(data.skills).length} skills, ${Object.keys(data.classes).length} classes, `
    + `${Object.keys(data.races).length} races, ${data.proficiency.length} proficiency levels`);
  console.log(`  ${armor.length} armor, ${weapons.length} weapons, ${gear.length} gear and tools`);

  const guesses = listGuesses(data);
  if ( guesses.length ) {
    console.log(`\n${guesses.length} value(s) are guesses until the rules settle them (\`guess:\` in Rules/data):`);
    for ( const g of guesses ) console.log(`  ${g.file.padEnd(17)} ${g.name}: ${g.guess}`);
  }
}
catch(err) {
  console.error(err.message);
  process.exitCode = 1;
}
