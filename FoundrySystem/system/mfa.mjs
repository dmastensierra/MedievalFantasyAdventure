/**
 * Medieval Fantasy Adventure: Foundry VTT game system entry point.
 */
import {MFA} from "./module/config.mjs";
import {ACTOR_MODELS, ITEM_MODELS} from "./module/data/_module.mjs";
import {CharacterSheet} from "./module/sheets/_module.mjs";

Hooks.once("init", () => {
  CONFIG.MFA = MFA;
  Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
  Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

  const {DocumentSheetConfig} = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, "mfa", CharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "MFA.Sheet.Character"
  });

  console.log("MFA | Initialized");
});
