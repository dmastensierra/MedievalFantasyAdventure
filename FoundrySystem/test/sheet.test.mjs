/**
 * The sheet's templates and labels exist.
 *
 * Sheets run only in the browser, so their Foundry base classes are replaced
 * with empty stand-ins here. That is enough to read the static PARTS and TABS
 * and catch a misspelled template path or a missing translation before
 * Foundry does.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));

globalThis.foundry = {
  applications: {
    api: {HandlebarsApplicationMixin: Base => class extends Base {}},
    sheets: {ActorSheetV2: class {}}
  }
};
const {CharacterSheet} = await import("../system/module/sheets/_module.mjs");
const {MFA} = await import("../system/module/config.mjs");
const lang = JSON.parse(await readFile(path.join(SYSTEM_DIR, "lang", "en.json"), "utf8"));

/** Look up a dotted key in the nested language file. */
const translate = key => key.split(".").reduce((node, part) => node?.[part], lang);

test("every template part exists", () => {
  const missing = Object.entries(CharacterSheet.PARTS)
    .map(([id, part]) => [id, part.template])
    .filter(([, template]) => template.startsWith("systems/mfa/"))
    .filter(([, template]) => !existsSync(path.join(SYSTEM_DIR, template.slice("systems/mfa/".length))));
  assert.deepEqual(missing, []);
});

test("every tab has a template part and a translated label", () => {
  for ( const [group, {tabs, labelPrefix}] of Object.entries(CharacterSheet.TABS) ) {
    for ( const {id} of tabs ) {
      assert.ok(CharacterSheet.PARTS[id], `${group}.${id} has no template part`);
      assert.equal(typeof translate(`${labelPrefix}.${id}`), "string", `${labelPrefix}.${id} is missing from en.json`);
    }
  }
});

test("labels used in code are translated", async () => {
  const keys = Object.values(MFA.abilities).flatMap(a => [a.label, a.abbreviation]);
  const entry = await readFile(path.join(SYSTEM_DIR, "mfa.mjs"), "utf8");
  keys.push(...[...entry.matchAll(/"(MFA\.[\w.]+)"/g)].map(m => m[1]));
  assert.deepEqual(keys.filter(k => typeof translate(k) !== "string"), []);
});
