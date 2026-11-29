import * as checks from "../dice/checks.mjs";

/**
 * MFA actors. The roll methods follow the sheet's Advantage and Public / To
 * Judge toggles, and work from macros too: `actor.rollSkill("stealth")`.
 */
export default class MFAActor extends foundry.documents.Actor {
  /** @param {string} ability  str, dex, con, int, wis or cha */
  rollAbilityCheck(ability) {
    return checks.rollAbilityCheck(this, ability);
  }

  /** @param {string} ability */
  rollSave(ability) {
    return checks.rollSave(this, ability);
  }

  /**
   * @param {string} skill      a skill key, e.g. "lock-picking"
   * @param {string} [ability]  which of its attributes; the first if omitted
   */
  rollSkill(skill, ability) {
    return checks.rollSkill(this, skill, ability);
  }

  rollDeathSave() {
    return checks.rollDeathSave(this);
  }

  /** @param {{arrangement: string, disadvantage?: string[]}} options */
  rollGoodRest(options) {
    return checks.rollGoodRest(this, options);
  }
}
