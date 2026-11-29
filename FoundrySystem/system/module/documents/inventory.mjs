/**
 * What using a character's things does to their items and tokens: lighting
 * and putting out light sources (Requirements: Inventory Block 11; top level
 * 3: "Lighting a lantern uses oil, lighting a torch uses torches").
 *
 * Burning down over time comes with the time tracker (Phase 10); until then
 * the time left is set when lit and can be changed on the item.
 */
import {lighting, tokenLight} from "../rules/inventory.mjs";

/** Flame light for tokens: every MFA light source is a flame. */
const FLAME = {color: "#ffad58", alpha: 0.3, animation: {type: "torch", speed: 2, intensity: 2}};

/** No light. */
const DARK = {bright: 0, dim: 0, angle: 360, animation: {type: null}};

/**
 * The token light for a character's lit light sources, as token data.
 * @param {Iterable<object>} items
 */
export function tokenLightData(items) {
  const light = tokenLight(items);
  return {light: light ? {...FLAME, ...light} : DARK};
}

/**
 * Give the character's tokens, and their prototype token, the light of what
 * they carry lit.
 * @param {Actor} actor
 */
export async function syncTokenLight(actor) {
  const data = tokenLightData(actor.items);
  await actor.update({prototypeToken: data});
  const tokens = actor.getActiveTokens?.(false, true) ?? [];
  await Promise.all(tokens.map(token => token.update(data)));
}

/**
 * Light a light source, or put it out. Lighting one with no time left burns a
 * flask of its fuel, or takes one from its own stack (a torch).
 * @param {Actor} actor
 * @param {Item} item  a light source the character has
 * @returns {Promise<boolean>}  false if it could not be lit: nothing to burn
 */
export async function toggleLight(actor, item) {
  if ( item.system.light.lit ) {
    await item.update({"system.light.lit": false});
  }
  else {
    const how = lighting(item, actor.items);
    if ( how.missing ) {
      ui.notifications.warn(game.i18n.format("MFA.Inventory.NothingToBurn", {item: item.name, fuel: how.missing}));
      return false;
    }
    const changes = {_id: item.id, "system.light.lit": true, "system.light.remaining": how.minutes};
    if ( how.use?.id === item.id ) changes["system.quantity"] = item.system.quantity - 1;
    const updates = [changes];
    if ( how.use && (how.use.id !== item.id) ) updates.push({_id: how.use.id, "system.quantity": how.use.system.quantity - 1});
    await actor.updateEmbeddedDocuments("Item", updates);
  }
  await syncTokenLight(actor);
  return true;
}
