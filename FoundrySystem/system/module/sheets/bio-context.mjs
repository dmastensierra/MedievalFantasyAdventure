/**
 * What the Bio tab renders (Requirements: Bio Page): the character's looks,
 * titles granted, and three pieces of writing. Kept apart from the sheet
 * class so the tests can build it without a browser.
 */

/** The row of short fields at the top (Bio Page 2). */
export const BIO_FIELDS = Object.freeze(["age", "size", "height", "weight", "eyes", "skin", "hair"]);

/** The longer writing (Bio Page 3-5). */
export const BIO_TEXTS = Object.freeze(["description", "connections", "backstory"]);

/**
 * @param {{uuid?: string, system: object}} actor
 * @param {{localize: Function, format: Function}} i18n
 * @param {object} options
 * @param {Record<string, string>} options.enriched  each writing's HTML, enriched for display
 * @param {boolean} options.editable                 whether the writing can be edited
 */
export function prepareBioContext(actor, i18n, {enriched, editable}) {
  const localize = key => i18n.localize(key);
  const {bio} = actor.system;
  return {
    fields: BIO_FIELDS.map(key => ({name: `system.bio.${key}`, label: localize(`MFA.Bio.${key}`), value: bio[key]})),
    titles: bio.titles.map((title, i) => ({
      ...title,
      prefix: `system.bio.titles.${i}`,
      index: i,
      deleteLabel: i18n.format("MFA.Bio.DeleteTitle", {title: title.title || localize("MFA.Bio.Title")})
    })),
    texts: BIO_TEXTS.map(key => ({
      name: `system.bio.${key}`, label: localize(`MFA.Bio.${key}`), value: bio[key], html: enriched[key] ?? bio[key]
    })),
    editable,
    uuid: actor.uuid ?? ""
  };
}
