import CharacterData from "./character.mjs";
import {ArmorData, GearData, SpellData, WeaponData} from "./items.mjs";
import MonsterData from "./monster.mjs";

export {ArmorData, CharacterData, GearData, MonsterData, SpellData, WeaponData};

/** The data model for each Actor sub-type declared in system.json. */
export const ACTOR_MODELS = {
  character: CharacterData,
  monster: MonsterData
};

/** The data model for each Item sub-type declared in system.json. */
export const ITEM_MODELS = {
  weapon: WeaponData,
  armor: ArmorData,
  gear: GearData,
  spell: SpellData
};
