/**
 * Checks against Foundry v14 itself, without launching it.
 *
 * Foundry ships its shared data layer (common/) as ES modules that run under
 * Node, so these tests validate system.json and the data models with
 * Foundry's own schemas. Set FOUNDRY_APP to the install's resources/app
 * folder if Foundry is not in the default location; without it these tests
 * are skipped.
 */
import {before, describe, test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {loadRulesData, renderModule} from "../tools/lib/rules-data.mjs";

const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const COMMON = path.join(FOUNDRY_APP, "common", "server.mjs");
const SYSTEM_DIR = fileURLToPath(new URL("../system/", import.meta.url));
const manifest = JSON.parse(await readFile(path.join(SYSTEM_DIR, "system.json"), "utf8"));

const skip = existsSync(COMMON) ? false : `Foundry not found at ${FOUNDRY_APP}; set FOUNDRY_APP to its resources/app folder`;

describe("against Foundry's own schemas", {skip}, () => {
  before(async () => {
    await import(pathToFileURL(COMMON).href);
    // The Foundry server provides these globals; manifest validation needs them.
    globalThis.getDocumentClass ??= name => foundry.documents[`Base${name}`];
    const {release} = JSON.parse(await readFile(path.join(FOUNDRY_APP, "package.json"), "utf8"));
    globalThis.release ??= {
      ...release,
      version: `${release.generation}.${release.build}`,
      maxGeneration: release.generation,
      maxStableGeneration: release.generation
    };
  });

  test("system.json is a valid system manifest for the installed Foundry", () => {
    // Validation normalizes its input in place, so give it a copy.
    const system = new foundry.packages.BaseSystem(structuredClone(manifest), {strict: true});
    assert.equal(system.id, "mfa");
    const codes = foundry.CONST.PACKAGE_AVAILABILITY_CODES;
    const name = Object.keys(codes).find(k => codes[k] === system.availability);
    assert.ok([codes.VERIFIED, codes.AVAILABLE].includes(system.availability),
      `Foundry ${globalThis.release.version} reports this system as ${name}`);
  });

  test("every declared document type has a data model, and each one builds", async () => {
    const {ACTOR_MODELS, ITEM_MODELS} = await import(pathToFileURL(path.join(SYSTEM_DIR, "module/data/_module.mjs")).href);
    const declared = manifest.documentTypes;
    assert.deepEqual(Object.keys(ACTOR_MODELS).sort(), Object.keys(declared.Actor ?? {}).sort(), "Actor types");
    assert.deepEqual(Object.keys(ITEM_MODELS).sort(), Object.keys(declared.Item ?? {}).sort(), "Item types");
    for ( const [type, Model] of Object.entries({...ACTOR_MODELS, ...ITEM_MODELS}) ) {
      assert.ok(Model.prototype instanceof foundry.abstract.TypeDataModel, `${type} extends TypeDataModel`);
      assert.doesNotThrow(() => new Model({}), `${type} builds from empty data`);
    }
  });
});

describe("system files", () => {
  test("everything system.json loads exists", () => {
    const paths = [
      ...manifest.esmodules ?? [],
      ...manifest.styles ?? [],
      ...(manifest.languages ?? []).map(l => l.path)
    ];
    const missing = paths.filter(p => !existsSync(path.join(SYSTEM_DIR, p)));
    assert.deepEqual(missing, []);
  });

  test("the generated rules data is up to date with Rules/data", async () => {
    const file = path.join(SYSTEM_DIR, "generated", "rules-data.mjs");
    assert.ok(existsSync(file), "system/generated/rules-data.mjs is missing: run `npm run build`");
    const current = await readFile(file, "utf8");
    assert.ok(current === renderModule(await loadRulesData()), "system/generated/rules-data.mjs is stale: run `npm run build`");
  });
});
