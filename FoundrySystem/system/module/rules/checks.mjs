/**
 * d20 checks: dice formulas, advantage, who sees the roll, and the outcome
 * of death saves and the good rest check. Plain functions, no Foundry.
 */

/** The d20 each advantage setting rolls. */
export const D20 = Object.freeze({
  advantage: "2d20kh",
  normal: "1d20",
  disadvantage: "2d20kl"
});

/**
 * Foundry's chat message mode for each choice in the sheet's Public / To
 * Judge toggle. "gm" shows the roll to the judge and the player who rolled.
 */
export const MESSAGE_MODES = Object.freeze({
  public: "public",
  judge: "gm"
});

/** 12-encounters-and-combat.md, "Zero and Negative Hit Points". */
export const DEATH_SAVE = Object.freeze({dc: 10, hpLostOnFailure: 3, deadAt: -10});

/**
 * The formula for a d20 check: "1d20 + 6", "2d20kh - 1", "1d20".
 * @param {"advantage"|"normal"|"disadvantage"} advantage
 * @param {number} bonus
 */
export function checkFormula(advantage, bonus) {
  const d20 = D20[advantage] ?? D20.normal;
  if ( !bonus ) return d20;
  return `${d20} ${bonus < 0 ? "-" : "+"} ${Math.abs(bonus)}`;
}

/**
 * Combine advantage settings from several sources, such as the sheet's toggle
 * and a circumstance that imposes disadvantage. Advantage and disadvantage
 * cancel out, however many of each there are.
 * @param {...string} settings
 * @returns {"advantage"|"normal"|"disadvantage"}
 */
export function combineAdvantage(...settings) {
  const advantage = settings.includes("advantage");
  const disadvantage = settings.includes("disadvantage");
  if ( advantage === disadvantage ) return "normal";
  return advantage ? "advantage" : "disadvantage";
}

/**
 * What a death save does to a character's hit points.
 * Each failure costs 3 hit points; at -10 or fewer the character is dead.
 * @param {number} hp       hit points before the save
 * @param {boolean} success
 * @returns {{hp: number, lost: number, dead: boolean}}
 */
export function deathSaveResult(hp, success) {
  const lost = success ? 0 : DEATH_SAVE.hpLostOnFailure;
  const after = hp - lost;
  return {hp: after, lost, dead: after <= DEATH_SAVE.deadAt};
}

/**
 * What a good rest check achieved.
 * @param {number} total  the check's total
 * @param {{dc: number, exposureDc: number|null}} arrangement
 * @returns {{goodRest: boolean, exposure: boolean|null}}
 *   goodRest: wounds heal and spells can be prepared. exposure: whether
 *   exhaustion was staved off, or null where exposure is not an issue.
 */
export function goodRestResult(total, arrangement) {
  return {
    goodRest: total >= arrangement.dc,
    exposure: arrangement.exposureDc === null ? null : total >= arrangement.exposureDc
  };
}
