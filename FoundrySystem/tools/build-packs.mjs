/**
 * Build the system's compendium packs from Rules/data.
 *
 *   npm run packs
 *
 * Writes each pack's documents as JSON under build/packs/ (handy for reading
 * what went in), then compiles them into system/packs/<name>.
 *
 * Foundry keeps a pack's database open while a world using the system is
 * running, so quit Foundry (or at least return to Setup) before running this.
 */
import {mkdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {compilePack} from "@foundryvtt/foundryvtt-cli";
import {buildPackDocuments, loadGearDescriptions, PACKS} from "./lib/packs.mjs";
import {loadRulesData} from "./lib/rules-data.mjs";
import {loadSpells} from "./lib/spells.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE_DIR = path.join(ROOT, "build", "packs");
const PACKS_DIR = path.join(ROOT, "system", "packs");

try {
  const manifest = JSON.parse(await readFile(path.join(ROOT, "system", "system.json"), "utf8"));
  const documents = buildPackDocuments({
    data: await loadRulesData(),
    spells: await loadSpells(),
    gearDescriptions: await loadGearDescriptions(),
    versions: {coreVersion: manifest.compatibility.verified, systemVersion: manifest.version}
  });

  for ( const {name, label} of PACKS ) {
    const source = path.join(SOURCE_DIR, name);
    await rm(source, {recursive: true, force: true});
    await mkdir(source, {recursive: true});
    for ( const doc of documents[name] ) {
      await writeFile(path.join(source, `${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
    }

    // Compile beside the pack, then swap it in, so a failed build leaves the old pack alone.
    const dest = path.join(PACKS_DIR, name);
    const fresh = `${dest}.new`;
    await rm(fresh, {recursive: true, force: true});
    await compilePack(source, fresh);
    try {
      await rm(dest, {recursive: true, force: true});
    }
    catch(err) {
      await rm(fresh, {recursive: true, force: true});
      if ( ["EBUSY", "EPERM", "EACCES"].includes(err.code) ) {
        throw new Error(`Foundry has the ${label} pack open. Quit Foundry (or return to Setup), then run this again.`);
      }
      throw err;
    }
    await rename(fresh, dest);
    const items = documents[name].filter(d => d._key.startsWith("!items!")).length;
    console.log(`  ${label.padEnd(15)} ${items} items`);
  }
  console.log(`Built ${PACKS.length} packs in ${path.relative(process.cwd(), PACKS_DIR)}`);
}
catch(err) {
  console.error(err.message);
  process.exitCode = 1;
}
