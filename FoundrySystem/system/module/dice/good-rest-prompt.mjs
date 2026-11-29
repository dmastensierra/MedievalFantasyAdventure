/**
 * Ask where the character slept and what disturbed the rest, before the good
 * rest check.
 */
import {MFA} from "../config.mjs";

export const GOOD_REST_TEMPLATE = "systems/mfa/templates/dialogs/good-rest.hbs";

/** What the dialog's template renders. */
export function goodRestContext(rest) {
  return {
    arrangements: Object.values(rest.arrangements).map(a => ({
      value: a.key,
      label: a.exposureDc === null ? `${a.name} (DC ${a.dc})` : `${a.name} (DC ${a.dc}, exposure ${a.exposureDc})`
    })),
    conditions: rest.disadvantage.map((label, i) => ({name: `condition${i}`, label}))
  };
}

/** Turn the dialog's form data into rollGoodRest() options. */
export function goodRestChoice(formData, rest) {
  return {
    arrangement: formData.arrangement,
    disadvantage: rest.disadvantage.filter((_, i) => formData[`condition${i}`])
  };
}

/**
 * Show the dialog.
 * @returns {Promise<{arrangement: string, disadvantage: string[]}|null>}  null if dismissed
 */
export async function promptGoodRest() {
  const content = await foundry.applications.handlebars.renderTemplate(GOOD_REST_TEMPLATE, goodRestContext(MFA.rest));
  const formData = await foundry.applications.api.DialogV2.input({
    window: {title: game.i18n.localize("MFA.Rest.Title")},
    content,
    ok: {label: game.i18n.localize("MFA.Rest.Roll"), icon: "fa-solid fa-dice-d20"}
  });
  return formData ? goodRestChoice(formData, MFA.rest) : null;
}
