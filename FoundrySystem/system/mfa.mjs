/**
 * Medieval Fantasy Adventure: Foundry VTT game system entry point.
 */
import {MFA} from "./module/config.mjs";
import {ACTOR_MODELS, ITEM_MODELS} from "./module/data/_module.mjs";
import {activateAttackCard} from "./module/dice/attacks.mjs";
import {activateCombatCard} from "./module/dice/combat.mjs";
import MFAActor from "./module/documents/actor.mjs";
import MFACombat from "./module/documents/combat.mjs";
import {CharacterSheet, ItemSheet, MonsterSheet} from "./module/sheets/_module.mjs";
import MFACombatTracker from "./module/sheets/combat-tracker.mjs";

Hooks.once("init", () => {
  CONFIG.MFA = MFA;
  CONFIG.Actor.documentClass = MFAActor;
  CONFIG.Combat.documentClass = MFACombat;
  CONFIG.ui.combat = MFACombatTracker;
  Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
  Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

  // 12-encounters-and-combat.md: a d20 plus the Dexterity modifier and any
  // other modifiers, rolled again every round (see documents/combat.mjs).
  CONFIG.Combat.initiative = {formula: "1d20 + @initiative.total", decimals: 0};

  game.settings.register("mfa", "rollMonsterHitPoints", {
    name: "MFA.Settings.RollMonsterHitPoints",
    hint: "MFA.Settings.RollMonsterHitPointsHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  const {DocumentSheetConfig} = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, "mfa", CharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "MFA.Sheet.Character"
  });
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, "mfa", MonsterSheet, {
    types: ["monster"],
    makeDefault: true,
    label: "MFA.Sheet.Monster"
  });
  DocumentSheetConfig.registerSheet(foundry.documents.Item, "mfa", ItemSheet, {
    types: Object.keys(ITEM_MODELS),
    makeDefault: true,
    label: "MFA.Sheet.Item"
  });

  console.log("MFA | Initialized");
});

// Attack cards' apply-damage buttons; the casting check and morale buttons on combat cards.
Hooks.on("renderChatMessageHTML", activateAttackCard);
Hooks.on("renderChatMessageHTML", activateCombatCard);

// A monster's token gets hit points of its own, rolled from its hit dice (18-monsters.md).
Hooks.on("createToken", (token, options, userId) => {
  if ( (userId !== game.user.id) || token.actorLink || (token.actor?.type !== "monster") ) return;
  if ( game.settings.get("mfa", "rollMonsterHitPoints") ) token.actor.rollHitPoints({post: false});
});
