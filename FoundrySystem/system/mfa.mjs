/**
 * Medieval Fantasy Adventure: Foundry VTT game system entry point.
 */
import {MFA} from "./module/config.mjs";
import {ACTOR_MODELS, ITEM_MODELS} from "./module/data/_module.mjs";
import {activateAttackCard} from "./module/dice/attacks.mjs";
import MFAActor from "./module/documents/actor.mjs";
import {CharacterSheet, ItemSheet} from "./module/sheets/_module.mjs";

Hooks.once("init", () => {
  CONFIG.MFA = MFA;
  CONFIG.Actor.documentClass = MFAActor;
  Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
  Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

  // 12-encounters-and-combat.md: a d20 plus the Dexterity modifier and any other modifiers.
  // Phase 9 adds re-rolling every round and spell casting times.
  CONFIG.Combat.initiative = {formula: "1d20 + @initiative.total", decimals: 0};

  const {DocumentSheetConfig} = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, "mfa", CharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "MFA.Sheet.Character"
  });
  DocumentSheetConfig.registerSheet(foundry.documents.Item, "mfa", ItemSheet, {
    types: Object.keys(ITEM_MODELS),
    makeDefault: true,
    label: "MFA.Sheet.Item"
  });

  console.log("MFA | Initialized");
});

// Attack cards' apply-damage buttons.
Hooks.on("renderChatMessageHTML", activateAttackCard);
