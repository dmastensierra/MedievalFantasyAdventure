# Medieval Fantasy Adventure

Medieval Fantasy Adventure is a low to medium magic, high fantasy table-top role-playing game. MFA provides an old-school feel while using the best modern mechanics.

## Directory Outline
`./MedievalFantasyAdventure/`</br>
  |</br>
  |--`FoundryCharSheet/`</br>
  |</br>
  |--`FoundryScripts/`</br>
  |</br>
  |--`FoundrySystem/`</br>
  |</br>
  |--`Rules/`</br>

  `FoundryCharSheet` is the design of the MFA character sheet for Foundry VTT: mockup and requirements.</br>
  `FoundryScripts` is the design of the tools to run MFA in Foundry VTT.</br>
  `FoundrySystem` is the MFA game system for Foundry VTT: the code for the sheet and the tools. See [FoundrySystem/README.md](FoundrySystem/README.md).</br>
  `Rules` is the folder where the MFA rules live.</br>

## Tasks
### Rules
1. ~~Create a git compatible document writing and publishing workflow~~ — done, see [Rules/README.md](Rules/README.md)
    1. ~~determine best file format for the basic writing - friendly to writer while writing and while reviewing diffs.~~ — Markdown, one sentence per line, one file per chapter; repeating records (spells, monsters) as YAML
    2. ~~determine best tool to layout the base file into a PDF~~ — Typst, with pandoc converting the Markdown
    3. ~~make a script to make it easy to do~~ — [Rules/build.ps1](Rules/build.ps1)
    4. ~~convert the MS Word doc into the text file~~ — [Rules/src/](Rules/src/); `Brandon 5e.docx` is now a frozen reference
2. ~~migrate spells from `SRD5.1-CCBY4.0License.pdf` into the base rules~~
    ~~1. spell level in the SRD is the same as spell tier in MFA~~
    ~~2. when a spell's casting time is listed as '1 action' or '1 bonus action' change to integer of 2 + the spell level~~
    ~~3. Make a note of spells with casting time of 'reaction', I need to make significant changes to these spells~~ 
3. ~~migrate monsters from `SRD5.1-CCBY4.0License.pdf` into the base rules~~ — 311 migrated to [Rules/data/monsters/](Rules/data/monsters/)
    1. ~~At the beginning of the monster section, add a table with the MFA attribute modifiers from 1 to 25~~ — done
    2. ~~Change the abiity modifiers to match MFA rules i.e. STR 17 (+3) becomes STR 17 (+2)~~ — done — looked up at render time from `ability-modifiers.yaml`
    3. ~~Change 'Hit Points' value to Xd8 where X is twice their Challenge rating. (Example: Orc with Challenge 1/2 becomes Hit Points 1d8). For lower challenge ratings - challenge ratings 0 and 1/8 become 1d4, 1/4 becomes 1d6.~~ — done
    4. ~~Remove the 'Challenge' line from each creature~~ — done — `srd-cr` kept in the data but not printed
    5. ~~Add a `Morale:` field to each monster.~~ — seeded; see Rules/data/README.md for how. Original brief: Feel free to choose values based on training and knowledge, a creature that is fearful and never fights unless cornered might be as low as -10, average morale is 0, and the most fanatical might be as high as +10. A well-trained, elite human soldier would be +4 or +5. We should have an indicator for those creatures that do not know pain or death and will therefore never check morale, such as skeletons and some constructs.
    6. Human review of all the monsters and modification of morale scores.
4. Review rules for consistency
5. Adjustment to 00-Frontmatter layout 
    1. Single-column instead of double column.
    2. Add author attribution and credits list
    3. Add community commons license (i.e. granting license to use to others)
    4. Adjust page location, make sure it appears on a left-hand page before the ToC.
6. Adjust title page to not split words.

### Foundry VTT
One Foundry game system, `mfa`, in [FoundrySystem/](FoundrySystem/). The character sheet is one part of it, and so are the rules-driven tools described in [FoundryScripts/](FoundryScripts/README.md).
Each phase ends with something to try in Foundry.

0. Development setup — see [FoundrySystem/README.md](FoundrySystem/README.md)
    1. ~~set up Foundry VTT Game System to support MFA~~ — done: manifest, entry point, and a character sheet with Core, Spells, Possessions and Bio tabs
    2. ~~link the system into Foundry's `Data/systems/mfa`~~ — done, `npm run link`
    3. ~~turn on hot reload~~ — done; takes effect when Foundry restarts
    4. ~~tests that run without Foundry~~ — done, `npm test`; also checks `system.json` and the data models against Foundry v14's own schemas
    5. ~~set up Foundry VTT character sheet sandbox to test the new sheet (is this necessary, desirable, or possible in Foundry?)~~ — not needed: the link plus a development world is the sandbox
    6. Restart Foundry, create a world with the MFA system, and open a character: the placeholder MFA sheet should appear
1. ~~Rules data the software needs~~ — done, see [Rules/data/README.md](Rules/data/README.md)
    1. ~~`skills.yaml`, `proficiency.yaml`, `classes.yaml`, `races.yaml`~~ — `npm test` checks each against its chapter
    2. ~~`gear.yaml` from the SRD gear table, with light sources, containers and bundles~~ — mounts, vehicles, food and services are still only in `adventuring_gear_SRD_Table`
    3. ~~cost and weight as numbers~~ — parsed at build time from the display strings
    4. ~~`encumbrance.yaml`~~ — the SRD 5.1 rule for now
2. ~~Data model and calculations~~ — done, see [character.mjs](FoundrySystem/system/module/rules/character.mjs)
    1. ~~character data: race, alignment, experience, three class slots, ability scores and save proficiency, 12 core and 4 ancillary skill rows, hit points, armor class, initiative and speed bonuses, exhaustion, the Public/To Judge and Advantage/Normal/Disadvantage selections~~
    2. ~~calculated: total level and proficiency, ability modifiers, saves, each skill's total for each of its attributes, initiative, combat speed and movement speed, and for each casting class its highest tier, spells and cantrips prepared, and casting bonus~~
    3. ~~Black Dougal from the mockup as a test character~~ — [black-dougal.json](FoundrySystem/test/fixtures/black-dougal.json); load it into Foundry with a character's *Import Data*
    4. Check in Foundry: import Black Dougal and compare the placeholder Core tab with the mockup
3. ~~Core tab layout to match [the mockup](FoundryCharSheet/MFACharSheetCoreTab.png), in light and dark themes~~ — done
    1. ~~Human task - initial layout of sheet elements~~ (done enough)
    2. ~~Create basic sheet (CSS, HTML elements)~~ — identity, selection, attributes, saves and skills, combat, and coins; templates in [core/](FoundrySystem/system/templates/actor/character/core/)
    3. ~~fonts: labels 12px, values 16px and shrinking to fit, never below 12px~~ — [fit-text.mjs](FoundrySystem/system/module/sheets/fit-text.mjs)
    4. ~~light and dark themes, following each user's Foundry setting or a per-sheet choice in Sheet Configuration~~ — `npm test` checks contrast in both
    5. ~~alignment list~~ — [alignments.yaml](Rules/data/alignments.yaml)
    6. Not in the mockup but needed: a row in the combat block for initiative bonus, speed bonus and exhaustion, and a + under each skill list to add rows
    7. Check in Foundry: press F5, re-import Black Dougal (the fixture now has his coins), and compare with the mockup
4. ~~Create code to roll when clicking on elements that have rolls associated (Proficiencies, saves, ability check, etc.), plus initiative, death saves and good rest checks~~ — done, see [checks.mjs](FoundrySystem/system/module/dice/checks.mjs)
    1. ~~click an attribute's modifier for an ability check, a save's total for a saving throw, a skill's box for that skill with that attribute, initiative for initiative~~
    2. ~~every roll follows the sheet's Advantage / Normal / Disadvantage (2d20 keep highest, 1d20, 2d20 keep lowest) and Public / To Judge toggles; chat says what was rolled, natural 20s and 1s, and success or failure against a known DC~~
    3. ~~Death save button, enabled at 0 hit points or fewer: DC 10, Constitution modifier only; a failure takes off 3 hit points and calls death at -10~~
    4. ~~Good rest button: asks where the character slept and what disturbed the rest, then rolls the Constitution check against the DC from [rest.yaml](Rules/data/rest.yaml), including the exposure DC for a wet bedroll~~
    5. ~~macros: `actor.rollSave("dex")`, `actor.rollSkill("lock-picking", "int")`, `actor.rollAbilityCheck("str")`, `actor.rollDeathSave()`~~
    6. Check in Foundry: press F5 and click around Black Dougal's Core tab
5. ~~Create code to add and roll attacks: setup dialog, global modifiers, damage, critical hits~~ — done, see [attacks.mjs](FoundrySystem/system/module/rules/attacks.mjs) and [the roller](FoundrySystem/system/module/dice/attacks.mjs)
    1. ~~attack lines on the combat block: name (click to roll), the attack's own bonus, damage and type (global modifiers are added when rolled, not shown here), and a gear that opens the setup window~~
    2. ~~setup window with every field in requirement 6: attack roll (ability, proficiency, other modifier, range), damage, a second damage (a magic weapon's extra damage type, such as a flame tongue's fire), saving throw (ability, where the DC comes from, effect) and description; plus "critical on" for Improved Critical, and filling an attack in from any weapon in the equipment data~~
    3. ~~global modifiers: active, attack / damage / AC, an amount that may be dice (+1d4), name, and damage type; AC modifiers add to the armor class on the shield, whose base is now edited under it. Damage modifiers (sneak attack, a spell that adds damage) are added once per attack, on top of all its damage, and show by name in the roll: 1d8 + 3 + 3d6[Sneak attack]~~
    4. ~~attack card in chat: the attack roll (natural 20 a critical, natural 1 a miss), each damage roll with every die doubled on a critical, the saving throw, and Apply / Half / Double buttons that take the damage off the selected tokens~~
    5. ~~damage types list from the combat chapter, as [damage-types.yaml](Rules/data/damage-types.yaml)~~
    6. Check in Foundry: press F5, re-import Black Dougal (the fixture now has a rapier and a shortbow, and Sneak attack +3d6 as a global damage modifier to switch on), and roll them
6. ~~Compendiums built from Rules/data: spells, armor, weapons, gear~~ — done, `npm run packs`; see [packs.mjs](FoundrySystem/tools/lib/packs.mjs)
    1. ~~item types: weapon, armor, gear (tools included) and spell, each with its own sheet~~
    2. ~~Spells (307, in a folder per tier), Weapons (36), Armor (13) and Gear and Tools (134), in a "Medieval Fantasy Adventure" compendium folder~~
    3. ~~spell descriptions converted from the Typst in `Rules/data/spells`; gear descriptions taken from the equipment chapter's "Adventuring Gear" section~~
    4. ~~gear priced and weighed one at a time: Arrows come as 20 arrows at 5 cp and 0.05 lb. each; light sources carry their radius, burn time and fuel; containers what they hold; armor its AC as numbers (base, Dex, Dex cap, shield bonus)~~
    5. Check in Foundry: quit and restart Foundry (system.json changed), then open the compendiums
    6. Rules data noticed along the way: Plant Growth's casting time is still the SRD's "1 action or 8 hours"; Enthrall, Compulsion and Glibness have no spell list
7. ~~Spells tab: casting checks, prepared counts, spellbooks~~ — done, see [spells.mjs](FoundrySystem/system/module/rules/spells.mjs) and [the caster](FoundrySystem/system/module/dice/spells.mjs)
    1. ~~Link spell use from attacks to spell prep. (i.e. on a roll that causes the spell to become unprepped, unprep the spell in the sheet. Also check that the spell is prepped before rolling, alerting the user that it is unprepped instead of rolling)~~ — an attack line can name one of the character's spells; rolling it casts the spell first (after the same dialog), refuses with a warning if the spell is not prepared, takes off a lost preparation, and rolls the attack only if the cast succeeds
    2. ~~for each casting class: spellcasting ability, spell save DC and casting bonus for each of its lists; highest tier; spells and cantrips prepared against the class's limits (over the limit is flagged, not refused); a Prepare spells button; a button to the Spells compendium for classes that prepare from the whole list~~
    3. ~~the character's spells by tier in three columns: times prepared (typed straight into the row), name (click to cast), R for a ritual (highlighted when it can be read from one of the character's books), C for concentration, components, and buttons to post the spell to chat or open it. Spells that cannot be cast now are dimmed~~
    4. ~~casting dialog: the tier to cast at (with each tier's DC and penalty), as a ritual, after taking damage, engaged in melee (rituals only), and in armor (arcane casters only). A ritual interrupted by damage or melee fails without a roll. Shift-click casts at the spell's own tier without asking. The spell card shows the casting check, the result, and the spell's particulars, with its text folded underneath~~
    5. ~~spellbooks and prayer books: a gear item marked as one (the Spellbook in the Gear compendium is); each spell on a character lists the books it is written in, and which of the character's classes casts it. A spell dropped on a wizard with one spellbook is written in it~~
    6. ~~preparations lost: all of them when hit points fall to 0 or below, and a wizard's when Intelligence falls below 13~~
    7. ~~macro: `actor.castSpell("Fireball", {tier: 4})`; `actor.rollAttack("Burning Hands", {cast: {tier: 2}})`; `actor.prepareSpells()` opens the preparation window, `actor.prepareSpells({"Magic Missile": 2})` prepares at once~~
    8. ~~Izin, a 5th level wizard with a spellbook, 14 spells, and attack lines for Magic Missile and Burning Hands, as a second test character~~ — [izin.json](FoundrySystem/test/fixtures/izin.json)
    9. Check in Foundry: press F5, create a character and import Izin, then cast from the Spells tab and roll his Magic Missile line. Roll a good rest from the Core tab: when it succeeds the preparation window opens; swap a spell or two and Prepare. Optionally quit Foundry and run `npm run packs` so the Gear compendium's Spellbook is marked as one; until then, tick "Spellbook or prayer book" on it by hand
    10. ~~Rules data noticed along the way: Read Magic, which wizards start with, is not in the spell data~~ — added. Having no arcane attack cantrips (Fire Bolt, Ray of Frost and the like) is intentional
    11. ~~spell preparation window, after a good rest (it opens by itself when the rest succeeds) or from the Spells tab: + and − on each spell, each class's spells and cantrips against its limits as planned, what each change takes and the total time. + stops at a class's limit, and Prepare is off while a class is over one. A wizard can add only spells written in one of their books, and none with Intelligence below 13. Prepare sets the counts and posts what changed and how long it took. Replaces the Spells tab's "Time to prepare", which counted every prepared spell~~ — [spell-preparation.mjs](FoundrySystem/system/module/apps/spell-preparation.mjs)
8. ~~Possessions, inventory and Bio tabs: containers, storage locations, coins, ammunition, light sources, encumbrance~~ — done, see [inventory.mjs](FoundrySystem/system/module/rules/inventory.mjs)
    1. ~~Link actions that use limited resources to appropriate resource tracker.~~ — an attack uses up its ammunition, and lighting a light source burns its fuel. Gear with uses (a healer's kit) keeps its count on the item's sheet; nothing uses it up yet
    2. ~~Inventory block on the Core tab: equipped, quantity, name, weight and a details button for everything carried, each container's contents indented under it and the container weighing its contents too; a flame to light or put out a light source; the weight carried, coins included, against carrying capacity, and what encumbrance does~~
    3. ~~item details on a character: equipped, the container it is in, where it is kept, the attack that uses it up, and for a light source whether it is lit and the minutes left. Putting an item in a container, or leaving it in storage, unequips it~~
    4. ~~Possessions tab: storage locations (description, settlement, kingdom, owned or leased, lease paid through, owner or liege, notes); everything owned, grouped by where it is, with a quantity, weight and where-to dropdown each; a + for a new item; spellbooks and prayer books with the spells written in each~~
    5. ~~Bio tab: age, size, height, weight, eye, skin and hair color; titles granted, with who granted them; description, family allies and organizations, and backstory in Foundry's text editor~~
    6. ~~ammunition: an attack line uses up one of the items linked to it, and is not rolled when none are left. With more than one kind left (arrows, and arrows +1), clicking the attack asks which; Shift-click takes the first. The card says how many are left~~
    7. ~~light sources: lighting one with no time left burns one of itself (a torch) or a flask of its fuel (a lantern's oil), and starts its full burning time; relighting uses the time left. The character's tokens give off the light of the farthest-reaching lit source they carry~~
    8. ~~encumbrance: the weight carried slows the character, and heavily encumbered gives disadvantage on Strength, Dexterity and Constitution checks, saves and attack rolls~~
    9. ~~only spellbooks the character carries can be cast or prepared from (Requirements: Spells Page 3 and 5)~~
    10. ~~Black Dougal and Izin have gear, a storage location and a bio: Dougal's quiver holds arrows and arrows +1 for his shortbow, and his lantern is in his rented room; Izin's spellbook is in his pack, and an old one is at his tower room with Alarm written in it~~
    11. ~~from the rules changes: exhaustion comes off attack rolls; the bullseye lantern's cone has the chapter's width; a Prayerbook in the Gear compendium~~
    12. Check in Foundry: press F5, then re-import Black Dougal and Izin. Light Dougal's torch from the Core tab, roll his shortbow (it asks which arrows), move his lantern and oil to Carried on the Possessions tab and light the lantern, and add a storage location
9. ~~Combat and monsters: initiative every round with casting time, morale checks, monster sheet, monster compendium~~ — done, see [combat.mjs](FoundrySystem/system/module/rules/combat.mjs) and [monster.mjs](FoundrySystem/system/module/rules/monster.mjs)
    1. ~~monster sheet: the stat block, every number editable, whose values roll: abilities and saves with MFA's modifiers, skills, initiative, attack lines (with the character sheet's setup window), morale, hit dice, death saves; traits, actions, reactions, legendary actions and notes in Foundry's editor~~
    2. ~~Monsters compendium: all 311 monsters in Rules/data/monsters, a folder per creature type. Attack lines are read from the actions' text, saving throws included, and worked out again with MFA's modifiers. Tokens are sized by the creature, hostile, and not linked, so each has hit points of its own~~
    3. ~~a monster's token rolls its hit points from its hit dice when placed (a world setting, on by default); the sheet's dice button rolls them again~~
    4. ~~initiative every round: starting the combat rolls for anyone who has not rolled, and each new round everyone rolls again, the round starting with the highest. One card shows the round's order; hidden combatants are on a card for the Judge (FoundryScripts, Initiative Roller)~~
    5. ~~group initiative: right-click a combatant in the tracker, Initiative group, to put it, and if wanted every one like it on its side, in a group that rolls one die~~
    6. ~~casting time: in combat, casting from the Spells tab, or an attack line that casts a spell, begins the spell (Shift-click too). It takes effect its casting time in counts later (below 0, in the next round from 20); then a card offers the casting check, at disadvantage if the caster was hurt meanwhile. The cast dialog does not ask about damage for a spell being begun: any drop in the caster's hit points until it takes effect is noted, the tracker shows "hurt", and the Judge can correct it from the tracker's right-click menu. The tracker shows each spell being cast and its count. A monster's spell is begun from the tracker's right-click menu, by name and casting time~~
    7. ~~morale: at the end of each round, a side a quarter down (DC 10), half down (DC 12), or whose leader has fallen (DC 15) gets a card for the Judge, with a button that rolls for everyone on that side who checks morale. Right-click a combatant to make it its side's leader. A monster's sheet rolls morale too~~
    8. ~~from the rules changes: exhaustion comes off monsters' checks, saves, attacks and speed as it does characters'~~
    9. Check in Foundry: quit Foundry, run `npm run packs` in FoundrySystem (the Monsters compendium is new), and start Foundry again (system.json changed). Open the Monsters compendium and an Orc's sheet. Put Izin and three Orcs on a scene, group the Orcs (right-click one, Initiative group), and start the combat. On Izin's turn cast Sleep from the Spells tab, and watch it take effect; damage an Orc or two to 0 and end the round for a morale check
10. Table tools from [FoundryScripts/](FoundryScripts/README.md): TimeTracker on Foundry's built-in world calendar, with light sources burning down; then WeatherApp and EncounterGenerator. Look for an existing module before building MapLightingTool.

#### Rules decisions for the Foundry work
Settled:
- **Casting time:** the caster starts casting on their initiative count and the spell takes effect casting-time counts later: start at 17, casting time 5, the spell goes off at 12. Below 0 it carries into the next round. The Cast a Spell example in chapter 12 now matches.
- **Saving throw proficiency** uses total level; **spellcasting proficiency** uses class level.
- **Prepared spells** are a count, since the same spell can be prepared more than once. Requirements updated.
- **Skills:** "Land Vehicles" is Driving. Herbalism is a core skill. Riding and the ancillary crafts have attributes now; review them in [06-skills.md](Rules/src/06-skills.md).
- **Monster attack bonuses** are recomputed from MFA modifiers rather than taken from the SRD text. The printed stat blocks still show the SRD numbers.
- **A cast keeps its preparation** unless it fails by more than 4: a success does not use the spell up. The same spell can be prepared more than once, so a lost preparation takes the count down by one.
- **Critical success** on a casting check is a natural 20 that meets the DC.
- **Rituals** can be cast from a spellbook or prayer book the character has, without being prepared, by any class; a ritual read from the book has no preparation to lose. A ritual fails if the caster takes damage or is engaged in melee during it (14-magic.md).
- **An attack that casts a spell** rolls its own damage, not the higher-tier damage: cast above the spell's tier, the card shows the spell's "At higher tiers" text and the attack can be edited to match.
- **Losing preparations** happens to every prepared spell when hit points fall to 0 or below, and to a wizard's spells when Intelligence falls below 13. It is not undone when they come back up.

How the calculations read the rules (say if any is wrong):
- **Exhaustion** is already taken off the skill, save, initiative and attack totals the sheet shows, 2 per level, so the number shown is the number rolled. Damage is not affected. It also comes off plain ability checks (clicking an attribute), including the good rest check. Death saves are not affected.
- **Jack of All Trades** (bard) adds half the proficiency bonus, rounded down, to ability checks and to skills the bard does not have on the sheet.
- **Skills not on the sheet** are a straight attribute roll: the ability's modifier (plus Jack of All Trades for a bard). From a macro, `actor.rollSkill("athletics")` rolls one.
- **Advantage and disadvantage cancel out**, as in 5e: the sheet set to Advantage plus a disturbed rest rolls one d20.
- **Initiative in a combat** goes to Foundry's combat tracker, as a d20 plus the sheet's initiative, rolled again every round (below).
- **Attack proficiency:** "proficient" adds proficiency for total level. "Expert" (weapon specialization) adds the expertise column for the highest class level, never less than proficient. An attack that casts a spell uses the level of the class that casts it instead, as spellcasting proficiency does.
- **Casting a spell:** a d20 plus the casting bonus (spellcasting modifier and the class's proficiency) against 14 + the tier cast at, -2 per tier above the caster's highest. A natural 1, or a total of 1 or less, is a mishap and the spell fails; the card says so and leaves the mishap to the Judge.
- **Advantage and disadvantage on casting:** a ritual has advantage; taking damage while casting a spell the usual way gives disadvantage. Arcane magic in armor is -3 and cannot be a critical success.
- **An interrupted ritual** fails without a casting check, so it cannot fail by more than 4 and loses no preparation.
- **Preparing spells** after a good rest starts from what is still prepared: preparations last until lost, so the window adds and takes away, and only what is added takes time. Clerics and druids can prepare any spell they have on the sheet; wizards (and bards) only spells written in one of their books.
- **Critical hits** double every damage die, including dice from global modifiers (12-encounters-and-combat.md: "If the attack involves other damage dice ... you roll those dice twice as well"). A lowered critical range (Improved Critical) doubles the dice and says "a critical hit, if it hits"; a natural 20 always hits.
- **Applying damage:** Half rounds down, as in 5e; damage is never below 0. Resistances by damage type are left to the player choosing Half or Double.
- **Save DCs** for attacks can come from a casting class's spell save DC (provisional, below), from an ability (8 + proficiency + that modifier, for class features), or be a fixed number.
- **Open: which class a class skill came from, for multiclass characters.** A skill should be marked Class only if the character got it from one of their classes; which class that was, and so which level sets it, is not settled yet. Until it is, a skill marked Class that none of the character's classes lists uses the highest class level.
- **Expertise** uses the level of the highest class that lists the skill.
- **Class skills for multiclass characters** use class level, as written, even when that is lower than the total-level proficiency the same skill would get as a general skill. A fighter 1 / thief 9 with Athletics as a fighter class skill gets +2, but +4 with the Class box unchecked.
- **Speed** comes from the race; a new character has 0' until a race is chosen.
- **Spellcasting ability** follows the spell list: Int for arcane, Wis for divine and primal. A bard gets a casting bonus for each.
- **Carried** means in no storage location, or in a container that is carried. Only what is carried counts toward weight and encumbrance, can be used as ammunition or fuel, or (for spellbooks) be cast or prepared from.
- **Prayerbook:** not in the gear table, so it costs and weighs what a spellbook does, 50 gp and 3 lb. Spells can be written in it, as in a spellbook.
- **Coins weigh** 1 lb. per 200 copper or silver pieces and per 100 gold pieces (09-equipment.md), and count toward the weight carried.
- **Equipped** is not set on anything in a container or in storage. It does not change armor class yet: the AC on the Core tab is still typed.
- **Ammunition** is used up when the attack is rolled, hit or miss. Recovering arrows after a fight is done by hand.
- **Light:** a torch or candle uses one from its stack when lit with no time left, a lantern or lamp a flask of the oil the character carries. Time left does not burn down until the time tracker (Phase 10); it can be changed on the item. A bullseye lantern lights a 28° cone, 60 feet wide at the 120 feet its dim light reaches; Foundry gives bright and dim light one angle, so the bright part is a little wider than the chapter's 20 feet.
- **Heavily encumbered** disadvantage applies to Strength, Dexterity and Constitution checks, saves, skills and attack rolls, not to the good rest check (the character has put their pack down) or initiative.
- **Monster numbers** are the SRD's, worked out again with MFA's modifiers. A monster's proficiency comes from its SRD challenge rating (+2 up to 4, one more each four after; MFA's table by level gives the same for 1-20). An attack keeps whatever its printed bonus has beyond the SRD's modifier and proficiency (a magic weapon's +1) and takes MFA's modifier for the ability the SRD's number was worked out from: Strength for melee, Dexterity for ranged, the best of Int, Wis and Cha for spell attacks, or whichever of those comes closest. 29 attacks have a printed bonus that is not modifier plus proficiency (the Purple Worm's bite is +9 in the data, +14 in the SRD); they keep the difference. A save DC in an action follows MFA's modifiers too where an ability gives the printed DC (Constitution first, for breath weapons); otherwise it stays as printed. A skill keeps what the SRD adds to the ability's modifier.
- **Ability scores above 25** (23 monsters, up to 30) use the modifier table's top row, +8, as the proficiency table does past its last level.
- **Reach** is half the SRD's, as a 2.5-foot square is MFA's 5-foot square: most creatures reach 2.5 feet (12-encounters-and-combat.md). Ranges and speeds stay in feet. Tokens cover as many squares as in the SRD: Tiny half a square, Small and Medium one, Large 2 by 2, Huge 3, Gargantuan 4.
- **Monster hit points:** a compendium monster has its hit dice's average, rounded down, as the SRD prints it; each token placed rolls its own.
- **Initiative is rolled again at the start of every round**, by the system, when the Judge (or the player whose turn is last) ends the round. The sheet's Advantage toggle does not apply to initiative.
- **Group initiative:** one d20 for the group, plus the lowest Dexterity modifier if every member's is above 0, and nothing otherwise; no other modifiers, exhaustion included. A creature joining a group that has rolled takes its count.
- **Casting time:** a spell begins at the caster's count, or later if they wait, and takes effect just after its count, so those on that count act first. The casting check is made when it takes effect; damage taken after the spell was begun, meaning any drop in hit points until it takes effect, gives disadvantage; damage before it does not. A ritual, or a spell whose casting time is not in counts (1 minute, a reaction), is cast at once, as before. A combatant casts one spell at a time.
- **Morale:** casualties are those at 0 hit points or fewer, marked defeated, or unconscious, asleep, stunned, paralyzed or petrified; restrained is left to the Judge. Sides are the tokens' dispositions: friendly, neutral, hostile. Two checks due at once are one check at the higher DC. Each creature on the side rolls for itself; player characters never do, and nor do NPCs made as characters, which have no morale yet. Monsters' rolls go to the Judge unless their sheet says Public.
- **Data fix:** the Archmage's damage resistances were in its skills line; they are now in its damage-resistances.
- **Requirements, Inventory Block:** "turns remaining of light" is minutes, since the rules give burning times in hours and do not define a turn's length. The checkbox and dropdown for an item used up by an attack are one dropdown, None meaning unchecked. A spellbook is the item itself, so it needs no dropdown to pick it.

Provisional until the rules settle them (`npm run build` lists every one):
- **Spell save DC:** 8 + the casting class's proficiency + the spellcasting modifier, as in 5e. The SRD spells refer to a spell save DC, but the magic chapter does not define one.
- **Encumbrance:** the SRD 5.1 rule: carrying capacity 15 x Strength; over 5 x Strength 10 feet slower, over 10 x Strength 20 feet slower and at disadvantage.
- **Levels 13–20:** proficiency and expertise extrapolated from the table. Lower levels come first.
- **Bard spellcasting:** how many spells and cantrips a bard prepares, and the highest tier.
- **Knight hit die:** d10 and +3 hp after 9th, as for the fighter.