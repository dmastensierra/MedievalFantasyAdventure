# MFA Foundry System

The Medieval Fantasy Adventure game system for Foundry VTT v14. The plan and
progress are in the [top-level README](../README.md#foundry-vtt); the sheet's
requirements are in [FoundryCharSheet/](../FoundryCharSheet/).

```
FoundrySystem/
  system/            the system Foundry loads, linked in as Data/systems/mfa
    system.json      manifest: id "mfa", document types, grid, hot reload
    mfa.mjs          entry point: registers data models, sheets, the combat classes and a setting
    module/
      rules/         rules math. Plain JavaScript with no Foundry globals,
                     so tools and tests run it under Node.
      data/          data models, one per Actor and Item type
      sheets/        character, monster and item sheets (ApplicationV2 + Handlebars),
                     and the combat tracker's notes and menu
      apps/          other windows: attack setup, spell preparation
      dice/          rolling checks, attacks, spells, initiative and morale, and
                     posting them to chat
      documents/     the Actor class: roll methods for macros, losing preparations;
                     lighting light sources and the token light; the Combat class:
                     initiative every round, spells taking effect, morale
      config.mjs     CONFIG.MFA: the rules data plus labels
    templates/  styles/  lang/
    generated/       built from Rules/data; not committed
  tools/             build-data.mjs, build-packs.mjs, link.ps1
  test/              tests, run with Node's built-in runner
```

## One-time setup

Needs Node 24 and Foundry v14.

1. `npm install` in this folder. It also builds `system/generated/`.
2. `npm run link` creates a folder link (a junction, no admin rights
   needed) from Foundry's `Data/systems/mfa` to `system/`. Foundry then
   loads the system straight from this repository. Re-running it is safe.
3. Turn on hot reload: `"hotReload": true` in
   `%LOCALAPPDATA%\FoundryVTT\Config\options.json`, then restart Foundry.
   With it on, saved changes to styles, templates and translations appear in
   Foundry without a refresh.
4. In Foundry's Setup screen, create a world (Game System: Medieval Fantasy
   Adventure). If MFA is not in the list, restart Foundry: it finds systems
   when it starts.
5. To see what a player sees, add a second user under Configure Players in
   the world, and log in as them in another browser window at
   `http://localhost:30000`.

> [!WARNING]
> Do not uninstall MFA from inside Foundry while the link is in place.
> Uninstalling deletes the system's folder, and with the link in place that
> may delete the files in this repository's `system/`. Remove the link instead:
> `Remove-Item $env:LOCALAPPDATA\FoundryVTT\Data\systems\mfa`

## Working on it

| You changed | Then |
| --- | --- |
| `styles/`, `templates/`, `lang/` | Nothing: hot reload shows it. |
| any `.mjs` file | Press F5 in Foundry (Ctrl+F5 if the browser cached the old file). Anything saved before the reload went through the old code, so redo it. |
| `system.json` | Restart Foundry: the server reads the manifest only when it starts. |
| `Rules/data/*.yaml` | `npm run build` (or leave `npm run watch` running), then F5. For spells, equipment and monsters in the compendiums, also `npm run packs`; see below. |

`npm run build` also lists every value in `Rules/data` that is still a
guess; see [Rules/data/README.md](../Rules/data/README.md#guesses).

## Compendiums

`npm run packs` builds the Spells, Weapons, Armor, Gear and Tools, and
Monsters compendiums from `Rules/data` into `system/packs/` (not committed;
run it after cloning). It writes each document as JSON under `build/packs/`
too, which is the easiest way to see what went in. The Monsters compendium
is for the Judge: players cannot open it.

Foundry holds a compendium's database open while a world with this system is
running, so **quit Foundry, or return to Setup, before `npm run packs`**; the
build says so if it finds a pack in use. Each document's id is derived from
its name, so rebuilding keeps every id and worlds keep their links to it.

## Tests

```powershell
npm test
```

| Suite | Checks |
| --- | --- |
| `rules-data` | `Rules/data` agrees with the chapters wherever both state a value: skills, proficiency table, ability modifiers, hit dice, saves, race speeds. |
| `rules` | The rules math against the real tables. |
| `character` | A character's calculated values: Black Dougal from the Core tab mockup, multiclass proficiency, exhaustion, speed, spellcasting. |
| `monsters` | Reading the monster stat blocks: armor class, saves, skills, attack lines from the actions' text (reach, damage, saving throws), hit points; every monster read with nothing left over; what a monster's sheet works out with MFA's modifiers; the Monsters compendium's folders, tokens and stable ids. |
| `combat` | Initiative alone and in groups, posted as one card; a new round rolled in one update; when a spell begun in combat takes effect, damage while casting, and the card it posts and its casting check; the cast dialog in combat, and Shift-click, beginning the spell; the Judge marking a caster hurt or not; when a side checks morale, and rolling it; what the combat tracker shows. Uses stand-ins for Foundry's Combat, dice and chat. |
| `foundry` | `system.json` and the data models validate with Foundry v14's own schemas, loaded from the install without starting Foundry. Also that the generated data is not stale. |
| `sheet` | Every template and translation the sheet and its windows use exists, and clicking a value, attack, spell or item calls what it should; Prepare spells, or a successful good rest, opens the preparation window; an attack with two kinds of ammunition asks which. |
| `sheet-render` | Each tab renders, with Foundry's copy of Handlebars in strict mode, from the context the sheet really prepares, and the Core tab shows Black Dougal as the mockup does. The Spells tab, the attack setup window, the spell preparation window, the cast dialog and the item sheet render for Izin and his spells too, the Inventory block, Possessions and Bio tabs for Black Dougal's gear, and the monster sheet for compendium monsters, with every field saving to a real place. Every compendium monster is valid for the monster data model. A misspelled property fails here rather than showing blank in Foundry, and a form field whose name is not in the character's data fails here rather than silently not saving. |
| `theme` | Every text and border color pairing in `mfa.css` meets WCAG AA contrast in both the light and dark themes. |
| `dice` | Each check and attack rolls the right formula for the sheet's toggles, posts for the right audience, and says what happened; criticals double the dice; death saves, good rests and applied damage change the character as the rules say. Casting checks: DCs, penalties, rituals (and rituals interrupted), lost preparations, and attacks that cast a spell. Preparing spells: the counts set and the card posted, and a plan over the limits refused. Ammunition used up, encumbrance disadvantage, and lighting a torch or a lantern. Monsters' skills, morale and hit points, and attacks with MFA's numbers. Uses stand-ins for Foundry's dice and chat, and renders attack cards from the real template. |
| `attacks` | Attack and global modifier rules: reading modifiers, attack bonuses, damage formulas, save DCs, and filling an attack in from a weapon. |
| `spells` | Casting and preparation rules, spell attacks' proficiency, what the Spells tab shows for Izin, and planning preparations: limits, time, spells a wizard cannot prepare, and what the preparation window shows. |
| `inventory` | Where things are, containers and their weight, carried weight and encumbrance, ammunition, lighting and token light, and what the Inventory block, Possessions tab, Bio tab and an item's sheet show for Black Dougal and Izin. |
| `packs` | The compendium documents (monsters are in `monsters`): text converted to HTML, stable unique ids, folders, armor class, per-item cost and weight, light sources, every chapter description used, every item valid for Foundry's schema with nothing dropped, and a compile and read-back with Foundry's CLI. |

The `foundry` suite looks for Foundry at
`C:\Program Files\Foundry Virtual Tabletop\resources\app`. Set `FOUNDRY_APP`
if it is somewhere else; without it, that suite is skipped.

## Rolling from a macro

Characters and monsters have roll methods that follow their sheet's Advantage and Public / To Judge toggles, and characters a method for preparing spells:

```js
actor.rollAbilityCheck("str");
actor.rollSave("dex");
actor.rollSkill("lock-picking", "int");   // the attribute is optional
actor.rollDeathSave();
actor.rollGoodRest({arrangement: "own-bed", disadvantage: ["Combat occurs during rest period"]});
actor.rollAttack("Rapier");               // an attack line, by name or id
actor.castSpell("Fireball", {tier: 4});   // also ritual, damaged, melee and armored: true or false
actor.rollAttack("Burning Hands", {cast: {tier: 2}});  // an attack line that casts a spell
actor.prepareSpells();                    // the preparation window, as after a good rest
actor.prepareSpells({"Magic Missile": 2, "Sleep": 0});  // prepare at once; spells left out stay as they are
actor.rollAttack("Shortbow", {ammo: actor.items.getName("Arrows +1").id});  // which arrows; the first kind left if omitted
actor.rollMorale({dc: 12});               // a monster's morale: DC 10, 12 or 15
actor.rollHitPoints();                    // a monster's hit points, from its hit dice
```

In a combat, the combat itself does the rest: `game.combat.nextRound()` rolls
everyone's initiative for the new round.

## Test characters

[`test/fixtures/black-dougal.json`](test/fixtures/black-dougal.json) is the
mockup's character, a 5th level thief, with his gear: two kinds of arrows in
his quiver for his shortbow, a pack with torches, and a lantern left in his
rented room. [`test/fixtures/izin.json`](test/fixtures/izin.json)
is a 5th level wizard with a spellbook in his pack, 14 spells, attack lines
that cast two of them, and an old spellbook left at his tower room. To load
one into Foundry, right-click a character in the Actors sidebar, choose
*Import Data*, and pick the file. Monsters for testing come from the
Monsters compendium.
