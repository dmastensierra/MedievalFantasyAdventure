/**
 * CONFIG.MFA: the rules data from Rules/data, plus labels the system defines.
 */
import RULES from "../generated/rules-data.mjs";
import {ABILITY_KEYS} from "./rules/abilities.mjs";

export const MFA = {
  ...RULES,

  /** Localization keys for each ability's full name and abbreviation. */
  abilities: Object.fromEntries(ABILITY_KEYS.map(key => [key, {
    label: `MFA.Ability.${key}.long`,
    abbreviation: `MFA.Ability.${key}.abbr`
  }]))
};
