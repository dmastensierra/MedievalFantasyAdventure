# Foundry MFA Character Sheet Requirements and Specifications

## Top level Requirements
1. The character sheet provides a place to record character details as necessary for a player to keep track of a character's abilities, attacks, spells, proficiency, inventory and anything else required.
2. The character sheet enables the player to roll ability checks (proficiency, save, attack, spell-casting) with appropriate modifiers by clicking the appropriate entry in the sheet.
3. Character-owned resources including spells, inventory items, or limited use special abilities are decremented when used: an attack with a bow and arrow causes the arrow inventory item to decrease by an arrow. Lighting a lantern uses oil, lighting a torch uses torches.
4. If there is ambiguity as to which item should be decremented (for example, if the archer has both regular arrows and magic arrows +1) a small dialog shall open asking which item to use.
5. `MFACharSheet.drawio.svg` has most of the layout for the 'Core' page.
6. The Roll20 D&D 5e (2014) character sheet, that has recently been deprecated, is a useful source for layout of the attacks and spellcasting section.

## Appearance
1. The character sheet shall have selectable light and dark themes
2. The background and foreground colors shall use colors consistent with current best practices for contrast
3. Labels shall use 12px font
4. Values shall have a default 16px or larger font
5. Values shall scale the font to fit within the text box area
6. Values shall not use less than 12px font

## Layout
1. The character sheet shall be composed of 4 pages - 'Core', 'Spells', 'Possessions', 'Bio' - with each page selected by tabs at the top of the sheet.

### Core Page
1. The core page shall be divided into 4 rows.
2. The 4th row of the core page shall be divided into 3 columns.
3. The 1st row shall be the identity block.
4. The 2nd row shall be the selection block.
5. The 3rd row shall be the attributes block.
6. The first column of the 4th row shall be the saves & skills block.
7. The second column of the 4th row shall be the combat block.
8. The third column of the 4th row shall be the inventory block.

#### Identity Block
1. The identity block shall contain the following input fields:
   1. Portrait (picture)
   2. Character Name (text)
   3. Race (text dropdown)
   4. Class1 (text dropdown)
   5. Class1Level (integer)
   6. Class2 (text dropdown)
   7. Class2Level (integer)
   8. Class3 (text dropdown)
   9. Class3Level (integer)
   10. ExperiencePoints (integer)
   11. Alignment (text dropdown)

#### Selection Block
1. The selection block shall contain two sets of selectors.
2. The first set of selectors shall be between 'Public' and 'To Judge'.
3. The second set of selectors shall be between 'Advantage', 'Normal', and 'Disadvantage'.

#### Attribute Block
1. The attributes block shall contain 6 attribute blocks - Strength, Dexterity, Constitution, Intelligence, Wisdom, Charisma
2. Each attribute block shall contain a field for modifier and a field for attribute score.
3. The attribute score field shall only accept digits.
4. The modifier field shall display a plus sign for positive non-zero modifiers.
5. The modifier field is not directly editable by the user.
6. The modifier field is adjusted according to the MFA rules when the attribute score is entered or modified.

#### Saves and Skills Block
1. There shall be a sub-block for saving throws.
2. The saving throw sub-block shall contain saving throw information for each of the six attributes (Strength, Dexterity,...).
3. Each save attribute shall have a check box to indicate proficiency for the save.
4. Each save attribute shall display a number indicating the total of proficiency plus attribute bonus.
5. Each save attribute shall display the associated attribute (Strength, Dexterity,...)
6. There shall be at least 10 core_skill blocks
7. Each core_skill block shall be composed of the following elements:
   1. Class skill checkbox - when checked the proficiency bonus is determined by class level
   2. Expertise checkbox - when checked the bonus is determined by expertise class level
   3. skill dropdown - select from the full list of core skills in MFA rules
   4. attribute1 label - the first attribute listed in the MFA rules skill list
   5. attribute1 modifier field (integer) - the number is calculated from level and attribute modifier
   6. attribute2 label - the second attribute (if any) listed in the MFA rules skill list
   7. attribute2 modifier field (integer) - the number is calculated from level and attribute modifier
8. There shall be at least 4 ancillary skill blocks
9. Each ancillary_skill block shall be composed of the following elements:
   1. Skill dropdown
   2. attribute1 label
   3. attribute1 modifier field (integer)
   4. attribute2 label
   5. attribute2 modifier field (integer)

#### Combat Block
1. The combat block shall have entries for initiative, combat speed, movement speed, armor class, and hit points.
2. The hit points block shall contain both maximum and current hit points.
3. The combat block shall have a sub-block for attacks and spell casting.
4. The attacks and spell casting block shall have multiple lines with each line having fields for name, attack bonus, damage, and damage type.
5. Each line in the attacks and spell casting block shall also have an icon that when selected opens up a set of detailed fields for setting up the attack and spell casting block.
6. The attacks and spell casting setup fields shall include the following:
   1. a checkbox to indicate if there is an attack roll
   2. attribute selector for attack roll modifier
   3. proficiency level selector for attack roll (non-proficient, proficient, expert)
   4. a field for a number that indicates any other attack roll modifiers
   5. a field for range
   6. a checkbox to indicate using damage
   7. A field for base damage, may be a number or a dice indicator (such as 2d6).
   8. attribute selector for damage modifier
   9. a field for a number that indicates any other damage modifiers
   10. a field for damage type
   11. a second set of elements for damage (elements 6-10 above).
   12. a checkbox to indicate saving throw
   13. a dropdown to select attribute for the saving throw
   14. a dropdown to select the source of the save DC
   15. a field to put text for save effect
   16. A description field
7. The combat block shall have a sub-block with Global attack, damage, and AC modifiers
8. the global modifiers block shall consist of multiple lines with the following elements in each line:
   1. checkbox to indicate if the modifier is active
   2. dropdown to indicate attack, damage, or AC
   3. a field for modifier quantity which may include dice indicator (<X>d<Y>)
   4. a field for name
   5. a field for damage type (if it is a damage modifier)

#### Inventory Block
1. THe inventory block is for items actively being carried and are selected from the possessions page.
2. The inventory block shall have a row of fields for coins.
3. The row of coins shall include fields for copper pieces (CP), silver pieces (SP) and gold pieces (GP)
4. Each field for the coins shall be circular with a background color representative of the coin type.
5. The inventory block shall contain a block with item lines
6. Each item line shall consist of a checkbox indicating if it is equipped, a quantity field, an item name field, and a weight field.
7. Each item line shall have an icon that when selected will display details for the item.
8. The item details display shall include a checkbox to indicate it is a container or not.
9. The item details display shall include a checkbox to indicate if it is in a container (which then deselects the equipped checkbox)
10. The item details display shall include a checkbox to indicate if it is decremented with use in attacks and an associated dropdown to associate the item with an attack entry.
11. The item details display shall include a checkbox to indicate if it is a light source, a checkbox to indicate if it is lit, a field for range of light, and a field indicating turns remaining of light.
12. The item details display has a checkbox to indicate if the item is a spellbook, and a dropdown to select the spellbook from the possessions page.
13. Items that are indicated to be in a container have the item name field indented and directly below the container item.
14. Container items display the total weight of contained items plus the container's weight.
15. In the inventory block is a total weight and encumbrance display.

### Spells Page
1. The spells page shall have a top row with 3 fields - Spell casting ability, spell save DC, and spell casting bonus.
2. Below the top row shall be three columns for the list of spells castable by the character.
3. Spells castable by the character include prepared spells and those ritual spells contained in spell books or prayer books that are in the core inventory.
4. The spells list shall be organized by spell tier.
5. Spells prepared are selectable according to class:
   1. Clerics and Druids may select any spell from the list of spells in the rules
   2. Wizards select from spells in the spellbook(s) that are in the core inventory.
6. Each spell entry in the spell list shall include a count of how many times it is prepared (a caster may prepare the same spell more than once), the spell name, icons for Ritual and Concentration, letters indicating spell components (verbal, somatic, material), and icons for sending the spell description to Foundry, and displaying the spell description to the user.
7. Spell descriptions should come from the YAML files in the rules.

### Possessions Page
1. The possessions page is where the character lists all their possessions including things left behind while adventuring.
2. Wizards have a section for their spellbooks and what spells are contained in each spell book.
3. For each item entry on the possessions page there are fields for quantity, item name, weight, and a dropdown for location of the item.
4. Near the top of the page is a list of locations where the character may keep his possessions with some safety, this list of locations becomes the source for item location.
5. Each location in the list of locations should have fields for kingdom, settlement name, short description, whether owned or leased, lease paid through date, owner or liege, and notes.

### Bio Page
1. The bio page shall have a section for titles granted
2. The bio page shall have a row at the top with a block with the following fields:
   - age
   - size
   - height
   - weight
   - eye color
   - skin color
   - hair color
3. The bio page shall have a text field for character description.
4. The bio page shall have a text field for family, allies, and organizations.
5. The bio page shall have a text field for backstory.