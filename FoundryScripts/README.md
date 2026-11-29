# Foundry MFA Tools

This directory contains several tools to aid in playing MFA. Since MFA intends to require players to use resources wisely, developing strategies and tactics to best use resources, and since accounting is for most players rather boring, most of these tools help players (including the Judge) to keep track of resources and things going on in the game.

## Tools
Many of the concepts presented here are from the Roll20 VTT, however we are using and developing for the Foundry VTT so some things below may not apply or will need some level of translation from Roll20 concept to Foundry concept.
### Initiative Roller
Judge selects all tokens of creatures that may participate in combat, then clicks the `Roll Initiative` button. First turn initiative is rolled. Once the initiative tracker has gone through a full round, the initiative roller rolls initiative for the next round using the existing tokens in the tracker.
### TimeTracker
A tool that tracks and displays the current date and time to everyone. Has four modes: cross-country fast travel, wilderness exploration, dungeon/settlement exploration, and combat rounds. In each mode it shows the 'turn' checklist. It is connected to each character's sheet and token - in dungeon exploration mode it will extinguish light sources (turn off character/token lighting) when appropriate.
### WeatherApp
Connected to the time-tracker, local weather is randomly determined at the appropriate times each day. For the Judge it also provides tools to create and edit random weather generators.
### MapLightingTool
Tool to automatically find walls and other light/line of sight blockers in maps and add the appropriate lines in the `light` layer. 
### EncounterGenerator
This tool can roll random encounters and automatically create an encounter map including placing tokens of PCs and encountered creatures.
### Spell and Item Drag-n-Drop Database
This is a tool to drag-n-drop spells and items from the Journal area of a Roll20 game to a character sheet, making all the correct entries for the spell or item in the character sheet. There is also a tool for creating spells and items with the right format and attributes to upload into the Journal area for drag-n-drop. (This basiclly duplicates Compendium functions since we don't have Compendium creation access.)