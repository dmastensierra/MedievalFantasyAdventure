/**
 * Money, weight and time, parsed from the display strings in Rules/data.
 *
 * The YAML keeps "5 gp" and "1/4 lb." because that is how the book prints
 * them. These turn them into numbers the sheet can add up.
 */

const COIN_VALUE_CP = Object.freeze({cp: 1, sp: 10, gp: 100});

/** Coins per pound, from src/09-equipment.md ("Coins"). */
export const COINS_PER_POUND = Object.freeze({cp: 200, sp: 200, gp: 100});

const FRACTIONS = Object.freeze({"½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4});

/** True for an absent value or a printed dash. */
function isBlank(text) {
  return (text == null) || /^\s*[—–-]*\s*$/.test(String(text));
}

/**
 * A price in copper pieces: "5 gp" -> 500, "1,000 gp" -> 100000.
 * @param {string|null|undefined} text
 * @returns {number}  0 for a blank or dashed price
 * @throws {Error} on anything else it cannot read
 */
export function parseCost(text) {
  if ( isBlank(text) ) return 0;
  const match = String(text).trim().match(/^([\d,]+)\s*(cp|sp|gp)$/i);
  if ( !match ) throw new Error(`Cannot read the cost "${text}"; expected e.g. "5 gp"`);
  return Number(match[1].replaceAll(",", "")) * COIN_VALUE_CP[match[2].toLowerCase()];
}

/**
 * A weight in pounds: "2 lb." -> 2, "1/4 lb." -> 0.25, "1½ lb." -> 1.5,
 * "5 lb. (full)" -> 5.
 * @param {string|null|undefined} text
 * @returns {number}  0 for a blank or dashed weight
 * @throws {Error} on anything else it cannot read
 */
export function parseWeight(text) {
  if ( isBlank(text) ) return 0;
  const match = String(text).trim().match(/^(\d+(?:\.\d+)?)?\s*(?:([½¼¾])|(\d+)\/(\d+))?\s*lbs?\.?(?:\s|$)/i);
  if ( !match || (match[1] === undefined && match[2] === undefined && match[3] === undefined) ) {
    throw new Error(`Cannot read the weight "${text}"; expected e.g. "2 lb." or "1/4 lb."`);
  }
  const whole = match[1] ? Number(match[1]) : 0;
  const fraction = match[2] ? FRACTIONS[match[2]] : (match[3] ? Number(match[3]) / Number(match[4]) : 0);
  return whole + fraction;
}

/**
 * A duration in minutes: "1 hour" -> 60, "10 minutes" -> 10.
 * @param {string} text
 * @returns {number}
 * @throws {Error} on anything it cannot read
 */
export function parseDuration(text) {
  const match = String(text ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*(minute|hour|day)s?$/i);
  if ( !match ) throw new Error(`Cannot read the duration "${text}"; expected e.g. "1 hour"`);
  const minutes = {minute: 1, hour: 60, day: 1440}[match[2].toLowerCase()];
  return Number(match[1]) * minutes;
}

/**
 * A cost in copper pieces as coins: 250 -> "2 gp 5 sp", 0.2 -> "0.2 cp", 0 -> "—".
 * @param {number} cp
 */
export function formatCost(cp) {
  if ( !cp ) return "—";
  if ( !Number.isInteger(cp) ) return `${Number(cp.toFixed(2))} cp`;
  const parts = [];
  const gp = Math.floor(cp / COIN_VALUE_CP.gp);
  const sp = Math.floor((cp % COIN_VALUE_CP.gp) / COIN_VALUE_CP.sp);
  const copper = cp % COIN_VALUE_CP.sp;
  if ( gp ) parts.push(`${gp.toLocaleString("en")} gp`);
  if ( sp ) parts.push(`${sp} sp`);
  if ( copper ) parts.push(`${copper} cp`);
  return parts.join(" ");
}

/** A weight in pounds for display: 0.05 -> "0.05 lb.", 0 -> "—". */
export function formatWeight(lb) {
  return lb ? `${Number(lb.toFixed(3))} lb.` : "—";
}

/**
 * The weight of a purse, in pounds.
 * @param {{cp?: number, sp?: number, gp?: number}} coins
 * @returns {number}
 */
export function coinWeight({cp=0, sp=0, gp=0}={}) {
  return (cp / COINS_PER_POUND.cp) + (sp / COINS_PER_POUND.sp) + (gp / COINS_PER_POUND.gp);
}

/** A time for display: 90 -> "1 h 30 min", 20 -> "20 min", 0 -> "0 min". */
export function formatMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if ( !hours ) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
