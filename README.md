# Medieval Fantasy Adventure

Medieval Fantasy Adventure is a low to medium magic, high fantasy table-top role-playing game. MFA provides an old-school feel while using the best modern mechanics.

## Directory Outline
`./MedievalFantasyAdventure/`</br>
  |</br>
  |--`FoundryCharSheet/`</br>
  |</br>
  |--`FoundryScripts/`</br>
  |</br>
  |--`Rules/`</br>

  `FoundryCharSheet` is for the development of the MFA Character sheet for the Foundry VTT.</br>
  `FoundryScripts` is the folder for development of all the tools to run MFA in Foundry VTT.</br>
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

### Foundry Character Sheet
1. ~~Human task - initial layout of sheet elements~~ (done enough)
2. set up Foundry VTT Game System and Add-on Modules to support MFA
3. set up Foundry VTT character sheet sandbox to test the new sheet (is this necessary, desirable, or possible in Foundry? I know it is necessary in Roll20)
4. Create basic sheet (CSS, HTML elements)
5. Create code to roll when clicking on elements that have rolls associated (Proficiencies, saves, ability check, etc.)
6. Create code to add and roll attacks
7. Link spell use from attacks to spell prep. (i.e. on a roll that causes the spell to become unprepped, unprep the spell in the sheet. Also check that the spell is prepped before rolling, alerting the user that it is unprepped instead of rolling)
8. Link actions that use limited resources to appropriate resource tracker.

### Foundry VTT Tools