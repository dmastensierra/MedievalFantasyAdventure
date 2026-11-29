# Monsters

## Ability Score Modifiers

Monster ability modifiers throughout this chapter use the MFA progression below, not the one from other games.
The table is generated from `Rules/data/ability-modifiers.yaml`, which is also what every stat block on the following pages is computed from.

```{=typst}
#render-ability-modifiers()
```

## Dungeon Monster Lists

### Fungi, Oozes, Slimes, Molds

1.  Violet Fungi (Lvl 3)

2.  Shrieker (Lvl 2+)

3.  Black Pudding (Lvl 5+)

4.  Gelatinous Cube (Lvl 4+)

5.  Gray Ooze (Lvl 3)

6.  Green Slime (Lvl 2)

7.  Brown Mold (-)

8.  Yellow Mold (Lvl 5)

9.  Ochre Jelly (Lvl 6)

10. Gas Spore (Lvl 5+)

### Trapping and Ambushing Dungeon Monsters

1.  Mimic (Lvl 7-10)

2.  Trapper (Lvl 12)

3.  Rust Monster (Lvl 5)

4.  Rot Grub (Lvl 1+)

5.  Piercer (Lvl 1-5)

6.  Carrion Crawler (Lvl 4)

7.  Ear Seekers (Lvl 5+)

8.  Lurker Above (Lvl 10)

9.  Otyugh (Lvl 6-8)

10. Neo-otyugh (Lvl 9-12)

11. Slithering Tracker (Lvl 5)

12. Stirge (Lvl 1)

13. Roper (Lvl 10-12)

14. Shambling Mound (Lvl 8-11)

### Other Animalia

1.  Ant, Giant

2.  Badger

3.  Beetle, Fire

4.  Beetle, Boring

5.  Rat, Giant

6.  Centipede, Giant

7.  Toad, Giant

8.  Lizard, Giant

9.  Spider, Giant Weaver

10. Spider, Giant Hunter

11. Weasel, Giant

12. Tick, Giant

13. Toad, Ice

14. Toad, Poisonous

15. Lizard, Subterranean

16. Bear, Cave

17. Snake, Giant

18. Slug, Giant

19. Bats

20. Wolves

### Undead

1.  Death Knight (leveling)

2.  Draugr (has variants)

3.  Ghost

4.  Ghouls

5.  Lich (has variants) (leveling)

6.  Mummy

7.  Shadow

8.  Skeleton (has variants)

9.  Specter

10. Vampire (leveling)

11. Wight

12. Wraith (leveling)

13. Zombie (has variants)

14. 

Big list of all monsters:

1.  Aboleth

2.  Angels

3.  Animated Objects

4.  Ankheg

5.  Ants

6.  Ape

7.  Baboon

8.  Badger

9.  Barracuda

10. Basilisk

11. Bears

12. Beatles

13. Buffalo

14. Bulette

15. Bull

16. Camel

17. Cattle, Wild

18. Centaur

19. Centipedes

20. Chimera

21. Cloaker

22. Cockatrice

23. Couatl

24. Crab, Giant

25. Crocodile

26. Demons

27. Devils

28. Dinosaurs

29. Dogs

30. Dolphins

31. Doppelganger

32. Dragons

33. Dragon Turtle

34. Dryad

35. Eagle, Giant

36. Eel

37. Elementals

38. Elephant

39. Ettercap

40. Ettin

41. Flightless Bird

42. Frog, Giant

43. Fungi

44. Gar, Giant

45. Gargoyle

46. Genies

47. Ghost

48. Ghouls

49. Giants

50. Gibbering Mouther

51. Gnoll

52. Gnomes

53. Goat, Giant??

54. Goblin

55. Golems

56. Gorgon

57. Griffon

58. Hags

59. Harpy

60. Hell Hound

61. Hippogriff

62. Hobgoblin

63. Homunculus

64. Hydra

65. Invisible Stalker

66. Kobold

67. Lamia

68. Lich

69. Lizardfolk

70. Lycanthropes

71. Manticore

72. Medusa

73. Mephits

74. Merfolk

75. Mimic

76. Minotaur

77. Mummies

78. Nagas

79. Nightmare

80. Nymphs

81. Ogre

82. Oni (Ogre Mage)

83. Oozes

84. Orc

85. Otyughs (normal and neo)

86. Owlbear

87. Pegasus

88. Pixie

89. Pseudodragon

90. Purple Worm

91. Rakshasa

92. Remorhaz

93. Roc

94. Roper

95. Rust Monster

96. Sahaugin

97. Salamander

98. Shadow

99. Shambling Mound

100. Skeletons

101. Specter

102. Sphinxes

103. Sprite

104. Stirge

105. Treant

106. Troll

107. Unicorn

108. Vampire

109. Wight

110. Will-o'-wisp

111. Wraith

112. Wyvern

113. Xorn

114. Yeti

115. Zombies

Monsters we want but need to be re-named and/or re-styled:

- Beholder

- Carrion Crawler

- Displacer Beast

- Ear Seeker

- Intellect Devourer

- Mind Flayer

- Rot Grub

- Thought Eater

- Water Weird

## Monster Descriptions

Stat blocks come from the YAML files in `Rules/data/monsters/`, one per creature type.
Add or edit a creature there rather than writing the block out by hand: ability modifiers are looked up from the table above, so a change to the progression updates every monster at once.

*Morale* is MFA's own field and is not in the SRD.
A creature marked with a dash never checks morale at all.

### Aberrations

```{=typst}
#render-monsters("/data/monsters/aberrations.yaml")
```

### Beasts

```{=typst}
#render-monsters("/data/monsters/beasts.yaml")
```

### Celestials

```{=typst}
#render-monsters("/data/monsters/celestials.yaml")
```

### Constructs

```{=typst}
#render-monsters("/data/monsters/constructs.yaml")
```

### Dragons
When and where Dragons first came into being is a subject of much speculation among sages, though little evidence exists.
What is known is that even the oldest folklore mentions dragons.

Dragons are massive, scaled creatures with both forearms and wings.
They are carnivorous, hunting like raptors except that they hunt for medium and large fauna including herd animals and people.
Some dragons find princesses and young noble ladies especially delectable.
Dragons also have a love of precious metals and gemstones surpassing that of dwarves.

Dragons are highly intelligent, having their own language (draconic) and often speaking many other languages as well.
Some dragons study arcane, divine, and/or primal magic, becoming powerful wizards, clerics, and druids.

Because dragons are so powerful, the gods have given most creatures an innate fear of dragons, often creatures will sense this fear before they consciously sense the dragon's approach.

There are several types of dragons that can be divided into two groups, the metallic dragons and the chromatic dragons.
Metallic dragons do not normally hunt people or their herds, viewing humanoids as a curiosity and their herds as being too easy.
Some metallic dragons serve neutral or good gods and will help people if they believe it is in their deity's interest.
Chromatic dragons on the other hand, usually prefer hunting humanoids and their herds.
Moreover, most chromatic dragons serve evil gods or ally themselves with fiends. 


```{=typst}
#render-monsters("/data/monsters/dragons.yaml")
```

### Elementals

```{=typst}
#render-monsters("/data/monsters/elementals.yaml")
```

### Fey

```{=typst}
#render-monsters("/data/monsters/fey.yaml")
```

### Fiends

```{=typst}
#render-monsters("/data/monsters/fiends.yaml")
```

### Giants

```{=typst}
#render-monsters("/data/monsters/giants.yaml")
```

### Humanoids

```{=typst}
#render-monsters("/data/monsters/humanoids.yaml")
```

### Monstrosities

```{=typst}
#render-monsters("/data/monsters/monstrosities.yaml")
```

### Oozes

```{=typst}
#render-monsters("/data/monsters/oozes.yaml")
```

### Plants

```{=typst}
#render-monsters("/data/monsters/plants.yaml")
```

### Undead

```{=typst}
#render-monsters("/data/monsters/undead.yaml")
```
