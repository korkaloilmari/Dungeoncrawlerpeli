// Shared game data & definitions for Daggerfall-style Roguelike Prototype
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  DF.TILE = {
    WALL: 1,
    FLOOR: 0,
    STAIRS: 2
  };

  // Cardinal directions: 0=N, 1=E, 2=S, 3=W
  DF.DIRS = [
    { dx: 0, dy: -1, angle: -Math.PI / 2, name: 'Pohjoinen' },
    { dx: 1, dy: 0, angle: 0, name: 'Itä' },
    { dx: 0, dy: 1, angle: Math.PI / 2, name: 'Etelä' },
    { dx: -1, dy: 0, angle: Math.PI, name: 'Länsi' }
  ];

  // 3 Classic Races (Tales of Maj'Eyal inspired racial stats + racial talent)
  DF.RACES = {
    ihminen: {
      id: 'ihminen',
      name: 'Ihminen',
      desc: 'Mukautuva ja sitkeä seikkailija. Aloittaa ylimääräisellä taitopisteellä ja palauttaa staminaa taistelussa.',
      stats: { maxHp: 100, maxMana: 15, maxStamina: 100, str: 10, dex: 10, int: 10, armor: 0 },
      hungerRate: 1.0,
      thirstRate: 1.0,
      bonusTalentPoints: 1,
      racialSkill: {
        id: 'racial_grit',
        name: 'Sinnikkyys',
        desc: 'Palauttaa välittömästi +35 Staminaa ja +10 HP. (Cooldown: 6 vuoroa)',
        manaCost: 0,
        staminaCost: 0,
        cooldown: 6
      }
    },
    haltia: {
      id: 'haltia',
      name: 'Haltia',
      desc: 'Tarkkasilmäinen ja maagisesti lahjakas. Korkea mana ja osumatarkkuus, mutta hauraampi keho.',
      stats: { maxHp: 82, maxMana: 15, maxStamina: 95, str: 8, dex: 14, int: 14, armor: 0 },
      hungerRate: 0.9,
      thirstRate: 1.05,
      bonusTalentPoints: 0,
      racialSkill: {
        id: 'racial_focus',
        name: 'Ikiaikainen Näky',
        desc: 'Antaa 3 vuoroksi +20% osumatarkkuutta ja +25% kriittisen osuman mahdollisuutta. (Cooldown: 7 vuoroa)',
        manaCost: 10,
        staminaCost: 0,
        cooldown: 7
      }
    },
    kaapio: {
      id: 'kaapio',
      name: 'Kääpiö',
      desc: 'Kivikova syvyyksien selviytyjä. Korkea terveys ja panssari; kestää nälkää ja janoa muita paremmin.',
      stats: { maxHp: 125, maxMana: 15, maxStamina: 115, str: 13, dex: 8, int: 8, armor: 3 },
      hungerRate: 0.78,
      thirstRate: 0.82,
      bonusTalentPoints: 0,
      racialSkill: {
        id: 'racial_stone',
        name: 'Kivennahka',
        desc: 'Kovettaa ihon 3 vuoroksi (+8 panssaria ja estää varusteiden kulumista). (Cooldown: 8 vuoroa)',
        manaCost: 0,
        staminaCost: 15,
        cooldown: 8
      }
    }
  };

  // Talents / Spells (ToME-style skill trees + Daggerfall fantasy spells)
  DF.TALENTS = {
    // Soturi
    power_strike: {
      id: 'power_strike',
      name: 'Murskaava Isku',
      tree: 'Asemestaruus',
      type: 'active_attack',
      classId: 'soturi',
      maxRank: 3,
      staminaCost: 18,
      manaCost: 0,
      cooldown: 3,
      range: 1,
      desc: 'Seuraava lähitaisteluisku tekee +45% (+15%/taso) vahinkoa ja aiheuttaa varman haavan.'
    },
    shield_wall: {
      id: 'shield_wall',
      name: 'Kilpimuuri',
      tree: 'Puolustus',
      type: 'buff',
      classId: 'soturi',
      maxRank: 3,
      staminaCost: 14,
      manaCost: 0,
      cooldown: 5,
      desc: 'Nostaa puolustusasennon 3 vuoroksi: +6 (+3/taso) panssaria ja +20% torjuntakykyä.'
    },
    anatomist: {
      id: 'anatomist',
      name: 'Teurastajan Silmä',
      tree: 'Asemestaruus',
      type: 'passive',
      classId: 'soturi',
      maxRank: 3,
      staminaCost: 0,
      manaCost: 0,
      cooldown: 0,
      desc: 'Passiivinen: +8% (+5%/taso) osumatarkkuus ja +15% haavavahinko kehonosiin.'
    },

    // Maagi (Daggerfall fantasy spells)
    fireball: {
      id: 'fireball',
      name: 'Tulipallo',
      tree: 'Tuhotaikuus',
      type: 'spell_attack',
      classId: 'maagi',
      maxRank: 3,
      manaCost: 16,
      staminaCost: 4,
      cooldown: 1,
      range: 5,
      damageType: 'fire',
      desc: 'Heittää palavan tulipallon (etäisyys 5 ruutua). Tekee 16–24 (+7/taso) tulivahinkoa ja voi sytyttää kohteen.'
    },
    frost_shard: {
      id: 'frost_shard',
      name: 'Jääpiikki',
      tree: 'Tuhotaikuus',
      type: 'spell_attack',
      classId: 'maagi',
      maxRank: 3,
      manaCost: 12,
      staminaCost: 3,
      cooldown: 1,
      range: 5,
      damageType: 'frost',
      desc: 'Lävistävä jääkeihäs (etäisyys 5). Tekee 12–18 (+5/taso) vahinkoa ja rampauttaa vihollisen jalat 2 vuoroksi.'
    },
    arcane_mend: {
      id: 'arcane_mend',
      name: 'Parantava Valo',
      tree: 'Muutostaikuus',
      type: 'heal',
      classId: 'maagi',
      maxRank: 3,
      manaCost: 18,
      staminaCost: 0,
      cooldown: 4,
      desc: 'Daggerfall-parannusloitsu: palauttaa 24 (+10/taso) HP ja valaisee luolastoa 4 vuoroksi.'
    }
  };

  // 2 Classes
  DF.CLASSES = {
    soturi: {
      id: 'soturi',
      name: 'Soturi',
      desc: 'Teräksen ja kilven mestari. Pakka nojaa miekka-, kilpi- ja murskakortteihin – varusteiden valinta ratkaisee.',
      statMods: { maxHp: 25, maxMana: 0, maxStamina: 20, str: 4, dex: 1, int: 0, armor: 2 },
      talents: ['power_strike', 'shield_wall', 'anatomist'],
      startingRanks: { power_strike: 1, shield_wall: 1, anatomist: 0 },
      starterDeck: [
        'viilto', 'viilto', 'viilto',
        'torjuminen', 'torjuminen', 'torjuminen'
      ],
      startingGear: {
        rightHand: 'iron_sword',
        leftHand: 'wood_shield',
        coat: 'leather_coat',
        belt: 'leather_belt',
        backpack: 'cloth_pack',
        packItems: ['torch', 'dried_meat', 'waterskin', 'whetstone', 'health_potion', 'mana_potion']
      }
    },
    maagi: {
      id: 'maagi',
      name: 'Maagi',
      desc: 'Daggerfall-perinteen velho. Syöksee tulta ja jäätä pimeyteen, ja hallitsee tikari-, soihtu- sekä sauvakortit.',
      statMods: { maxHp: -10, maxMana: 0, maxStamina: -10, str: -2, dex: 1, int: 5, armor: 0 },
      talents: ['fireball', 'frost_shard', 'arcane_mend'],
      startingRanks: { fireball: 1, frost_shard: 1, arcane_mend: 1 },
      starterDeck: [
        'viilto', 'viilto', 'viilto',
        'torjuminen', 'torjuminen', 'torjuminen'
      ],
      startingGear: {
        rightHand: 'rusty_dagger',
        leftHand: 'torch',
        coat: 'mage_robe',
        belt: 'leather_belt',
        backpack: 'cloth_pack',
        packItems: ['oak_staff', 'stale_bread', 'waterskin', 'mana_potion', 'health_potion']
      }
    }
  };

  // Fallout-style body parts
  DF.BODY_PARTS = {
    head: {
      id: 'head',
      name: 'Pää',
      hitMod: -20,
      dmgMult: 1.6,
      woundId: 'stunned',
      woundChance: 0.55,
      woundLabel: 'Tainnutus (menettää vuoron)',
      desc: 'Vaikea osuma, valtava vahinko ja mahdollisuus tainnuttaa.'
    },
    torso: {
      id: 'torso',
      name: 'Vartalo',
      hitMod: 10,
      dmgMult: 1.0,
      woundId: 'bleeding',
      woundChance: 0.45,
      woundLabel: 'Verenvuoto (lisävahinkoa)',
      desc: 'Varmin osuma. Aiheuttaa verenvuotoa.'
    },
    arms: {
      id: 'arms',
      name: 'Kädet',
      hitMod: -10,
      dmgMult: 0.85,
      woundId: 'crippled_arms',
      woundChance: 0.65,
      woundLabel: 'Murtuneet kädet (-40% vihollisen vahinko)',
      desc: 'Heikentää vihollisen hyökkäysvoimaa rajusti.'
    },
    legs: {
      id: 'legs',
      name: 'Jalat',
      hitMod: -10,
      dmgMult: 0.85,
      woundId: 'crippled_legs',
      woundChance: 0.70,
      woundLabel: 'Rampa (liikkuu joka 2. vuoro)',
      desc: 'Hidastaa vihollista – loistava keihään ja loitsujen kanssa.'
    }
  };

  // Attack types
  DF.ATTACK_TYPES = {
    slash: {
      id: 'slash',
      name: 'Viilto',
      hitMod: 0,
      dmgMult: 1.1,
      armorPen: 0.0,
      staminaCost: 10,
      woundBonus: 0.12,
      desc: 'Korkea vahinko ja hyvä haavoittamaan, mutta pysähtyy panssariin.'
    },
    thrust: {
      id: 'thrust',
      name: 'Pisto',
      hitMod: 12,
      dmgMult: 0.95,
      armorPen: 0.35,
      staminaCost: 9,
      woundBonus: 0.05,
      desc: 'Tarkka isku (+12% osuma), joka läpäisee panssaria.'
    },
    crush: {
      id: 'crush',
      name: 'Murska',
      hitMod: -6,
      dmgMult: 1.2,
      armorPen: 0.65,
      staminaCost: 15,
      woundBonus: 0.2,
      desc: 'Raskas isku, joka murskaa panssarin ja luut. Kuluttaa paljon staminaa.'
    }
  };

  // 4 Core Weapon / Gear Categories (determine which cards can be played + multipliers)
  DF.WEAPON_CATEGORIES = {
    sword: { id: 'sword', name: 'Miekka' },
    shield: { id: 'shield', name: 'Kilpi' },
    staff: { id: 'staff', name: 'Sauva' },
    bow: { id: 'bow', name: 'Jousi' }
  };

  // Items (Weapons in 4 categories, Light, DayZ Container Clothing/Packs, Consumables, and 5 Isaac-style Magic Relics)
  DF.ITEMS = {
    // --- MIEKKA (SWORD CATEGORY) ---
    iron_sword: {
      id: 'iron_sword',
      name: 'Rautamiekka',
      category: 'weapon',
      weaponCategory: 'sword',
      w: 1, h: 3,
      hands: 1,
      multipliers: { dmgMult: 1.0 },
      maxDurability: 60,
      icon: 'sword',
      desc: 'Kategoria: Miekka. Luotettava perusterä (Miekka-korttien vahinko ×1.0).'
    },
    rusty_dagger: {
      id: 'rusty_dagger',
      name: 'Tikari',
      category: 'weapon',
      weaponCategory: 'sword',
      w: 1, h: 2,
      hands: 1,
      multipliers: { dmgMult: 0.8, critMult: 1.8 },
      maxDurability: 45,
      icon: 'dagger',
      desc: 'Kategoria: Miekka. Pieni (1×2) ja tappavan tarkka: vahinko ×0.8, kriittinen ×1.8.'
    },
    orc_cleaver: {
      id: 'orc_cleaver',
      name: 'Örkin Terä',
      category: 'weapon',
      weaponCategory: 'sword',
      w: 2, h: 3,
      hands: 1,
      multipliers: { dmgMult: 1.3 },
      maxDurability: 50,
      icon: 'cleaver',
      desc: 'Kategoria: Miekka. Raskas ja tilaa vievä (2×3) örkkiterä: Miekka-korttien vahinko ×1.3!'
    },

    // --- KILPI (SHIELD CATEGORY) ---
    wood_shield: {
      id: 'wood_shield',
      name: 'Puukilpi',
      category: 'shield',
      weaponCategory: 'shield',
      w: 2, h: 2,
      hands: 1,
      armorBonus: 4,
      multipliers: { blockMult: 1.0 },
      maxDurability: 45,
      icon: 'shield_wood',
      desc: 'Kategoria: Kilpi (+4 panssaria). Kilpi-korttien torjunta ×1.0.'
    },
    iron_shield: {
      id: 'iron_shield',
      name: 'Rautakilpi',
      category: 'shield',
      weaponCategory: 'shield',
      w: 2, h: 2,
      hands: 1,
      armorBonus: 7,
      multipliers: { blockMult: 1.3 },
      maxDurability: 75,
      icon: 'shield_iron',
      desc: 'Kategoria: Kilpi (+7 panssaria). Raskas rautakilpi: Kilpi-korttien torjunta ×1.3!'
    },

    // --- SAUVA (STAFF CATEGORY) ---
    oak_staff: {
      id: 'oak_staff',
      name: 'Tammisauva',
      category: 'weapon',
      weaponCategory: 'staff',
      w: 1, h: 4,
      hands: 2,
      multipliers: { dmgMult: 1.25, spellDmgMult: 1.25 },
      maxDurability: 50,
      icon: 'staff',
      desc: 'Kategoria: Sauva (2H). Vahvistaa Sauva- ja loitsukorttien vahinkoa ×1.25!'
    },

    // --- JOUSI (BOW CATEGORY) ---
    short_bow: {
      id: 'short_bow',
      name: 'Lyhytjousi',
      category: 'weapon',
      weaponCategory: 'bow',
      w: 2, h: 3,
      hands: 2,
      multipliers: { dmgMult: 1.0 },
      maxDurability: 55,
      icon: 'bow',
      desc: 'Kategoria: Jousi (2H). Avaa Jousi-kortit (vahinko ×1.0).'
    },
    long_bow: {
      id: 'long_bow',
      name: 'Pitkäjousi',
      category: 'weapon',
      weaponCategory: 'bow',
      w: 1, h: 4,
      hands: 2,
      multipliers: { dmgMult: 1.3 },
      maxDurability: 60,
      icon: 'bow_long',
      desc: 'Kategoria: Jousi (2H). Raskas pitkäjousi: Jousi-korttien vahinko ×1.3!'
    },

    // --- LIGHT ---
    torch: {
      id: 'torch',
      name: 'Soihtu',
      category: 'light',
      w: 1, h: 2,
      hands: 1,
      lightRadius: 6.5,
      minDmg: 4, maxDmg: 7,
      attackTypes: ['crush'],
      maxDurability: 140, // burns 1 per turn when held
      icon: 'torch',
      desc: 'Valaisee synkkää luolastoa kädessä pidettäessä. Kuluu vuorojen myötä. Voi myös polttaa vihollista!'
    },

    // --- DAYZ CONTAINER GARMENTS & PACKS ---
    leather_coat: {
      id: 'leather_coat',
      name: 'Nahkatakki',
      category: 'container_coat',
      equipSlot: 'coat',
      w: 2, h: 3,
      gridW: 4, gridH: 2,
      armorBonus: 2,
      maxDurability: 65,
      icon: 'coat',
      desc: 'Kestävä takki. Antaa 4×2 taskutilaa ja +2 panssaria.'
    },
    mage_robe: {
      id: 'mage_robe',
      name: 'Maagin Kaapu',
      category: 'container_coat',
      equipSlot: 'coat',
      w: 2, h: 3,
      gridW: 4, gridH: 2,
      armorBonus: 1,
      manaBonus: 0,
      maxDurability: 50,
      icon: 'robe',
      desc: 'Salatieteellinen kaapu. Antaa 4×2 taskutilaa ja +1 panssaria.'
    },
    chain_tunic: {
      id: 'chain_tunic',
      name: 'Rengastakki',
      category: 'container_coat',
      equipSlot: 'coat',
      w: 2, h: 3,
      gridW: 3, gridH: 2,
      armorBonus: 6,
      maxDurability: 90,
      icon: 'chainmail',
      desc: 'Vahva rengashaarniska (+6 panssaria), mutta pienemmät 3×2 taskut.'
    },
    leather_belt: {
      id: 'leather_belt',
      name: 'Nahkavyö',
      category: 'container_belt',
      equipSlot: 'belt',
      w: 2, h: 1,
      gridW: 4, gridH: 1,
      armorBonus: 0,
      maxDurability: 80,
      icon: 'belt',
      desc: 'Antaa 4×1 pikapaikkoja juomille, tikareille ja pienille reliikeille.'
    },
    cloth_pack: {
      id: 'cloth_pack',
      name: 'Kangasreppu',
      category: 'container_backpack',
      equipSlot: 'backpack',
      w: 3, h: 3,
      gridW: 4, gridH: 4,
      maxDurability: 70,
      icon: 'backpack',
      desc: 'Perusreppu luolastoon. Tarjoaa 4×4 ruudukon fyysistä tilaa.'
    },
    expedition_pack: {
      id: 'expedition_pack',
      name: 'Retkireppu',
      category: 'container_backpack',
      equipSlot: 'backpack',
      w: 3, h: 4,
      gridW: 6, gridH: 4,
      maxDurability: 100,
      icon: 'backpack_big',
      desc: 'Valtava 6×4 tutkimusreppu! Mahtuu enemmän ruokaa ja taikaesineitä.'
    },

    // --- SURVIVAL & CONSUMABLES ---
    dried_meat: {
      id: 'dried_meat',
      name: 'Kuivaliha',
      category: 'consumable',
      w: 1, h: 2,
      hunger: 40,
      hp: 6,
      maxUses: 1,
      icon: 'meat',
      desc: 'Täyttää nälkää (+40) ja palauttaa hieman voimia (+6 HP).'
    },
    stale_bread: {
      id: 'stale_bread',
      name: 'Kuiva Leipä',
      category: 'consumable',
      w: 2, h: 1,
      hunger: 28,
      thirst: -4,
      maxUses: 1,
      icon: 'bread',
      desc: 'Täyttää nälkää (+28), mutta kuivattaa hieman suuta (-4 jano).'
    },
    orc_ration: {
      id: 'orc_ration',
      name: 'Örkin Muona',
      category: 'consumable',
      w: 1, h: 1,
      hunger: 22,
      thirst: 10,
      maxUses: 1,
      icon: 'ration',
      desc: 'Epäilyttävän näköinen lihamytty, mutta pitää hengissä (+22 nälkä, +10 jano).'
    },
    waterskin: {
      id: 'waterskin',
      name: 'Vesileili',
      category: 'consumable',
      w: 1, h: 2,
      thirst: 42,
      maxUses: 3,
      icon: 'waterskin',
      desc: 'Sammuttaa janoa (+42 per kulaus). Riittää 3 käyttökertaan.'
    },
    health_potion: {
      id: 'health_potion',
      name: 'Parannusjuoma',
      category: 'consumable',
      w: 1, h: 1,
      hp: 38,
      thirst: 8,
      maxUses: 1,
      icon: 'potion_hp',
      desc: 'Punainen eliksiiri: palauttaa +38 HP ja +8 janoa.'
    },
    mana_potion: {
      id: 'mana_potion',
      name: 'Manajuoma',
      category: 'consumable',
      w: 1, h: 1,
      mana: 15,
      thirst: 8,
      maxUses: 1,
      icon: 'potion_mana',
      desc: 'Sininen eliksiiri: palauttaa +15 Manaa ja +8 janoa.'
    },
    whetstone: {
      id: 'whetstone',
      name: 'Korjaussarja',
      category: 'consumable',
      w: 1, h: 1,
      repairAll: 35,
      maxUses: 1,
      icon: 'whetstone',
      desc: 'Hiomakivi, neula ja lankaa: korjaa +35 kestävyyttä kaikista varusteistasi.'
    },

    // --- 5 ISAAC-STYLE PASSIVE STACKING MAGIC RELICS (take real DayZ grid space!) ---
    relic_blood_chalice: {
      id: 'relic_blood_chalice',
      name: 'Verimalja',
      category: 'relic',
      w: 2, h: 2,
      icon: 'relic_chalice',
      relicId: 'blood_chalice',
      desc: 'TAIKAESINE (2×2): Jokainen viholliselle aiheutettu haava parantaa +6 HP ja +5 janoa. Pinoutuu rajattomasti!'
    },
    relic_ember_eye: {
      id: 'relic_ember_eye',
      name: 'Hiilensilmä',
      category: 'relic',
      w: 1, h: 1,
      icon: 'relic_eye',
      relicId: 'ember_eye',
      desc: 'TAIKAESINE (1×1): Joka 3. hyökkäyksesi räjähtää tulena (+12 tulivahinkoa) ja valaisee luolastoa kuin soihtu! Pinoutuu!'
    },
    relic_mirror_shard: {
      id: 'relic_mirror_shard',
      name: 'Peilikiven Siru',
      category: 'relic',
      w: 1, h: 2,
      icon: 'relic_mirror',
      relicId: 'mirror_shard',
      desc: 'TAIKAESINE (1×2): Kun vihollinen osuu sinuun, 40% vahingosta heijastuu takaisin ja varusteesi kuluvat 50% hitaammin. Pinoutuu!'
    },
    relic_void_idol: {
      id: 'relic_void_idol',
      name: 'Tyhjyyden Epäjumala',
      category: 'relic',
      w: 2, h: 3,
      icon: 'relic_idol',
      relicId: 'void_idol',
      desc: 'TAIKAESINE (2×3): Valtava ja raskas, mutta antaa +18% vahinkoa ja +10% kriittistä jokaisesta kantamastasi taikaesineestä!'
    },
    relic_bone_dice: {
      id: 'relic_bone_dice',
      name: 'Luunopat',
      category: 'relic',
      w: 1, h: 1,
      icon: 'relic_dice',
      relicId: 'bone_dice',
      desc: 'TAIKAESINE (1×1): +15% kriittisen osuman mahdollisuus korteille, ja kriittinen osuma palauttaa +5 Manaa! Pinoutuu!'
    }
  };

  // 4 Equipment Category Requirements for Cards
  DF.CARD_REQUIREMENTS = {
    sword: {
      id: 'sword',
      label: 'MIEKKA',
      weaponCategory: 'sword'
    },
    shield: {
      id: 'shield',
      label: 'KILPI',
      weaponCategory: 'shield'
    },
    staff: {
      id: 'staff',
      label: 'SAUVA',
      weaponCategory: 'staff'
    },
    bow: {
      id: 'bow',
      label: 'JOUSI',
      weaponCategory: 'bow'
    }
  };

  // User-designed Cards
  DF.CARDS = {
    viilto: {
      id: 'viilto',
      name: 'Viilto',
      type: 'attack',
      manaCost: 5,
      range: 1,
      requires: 'sword',
      dmg: 10,
      upDmg: 4,
      usesWeapon: false,
      desc: '{dmg} vahinkoa.'
    },
    torjuminen: {
      id: 'torjuminen',
      name: 'Torjuminen',
      type: 'defense',
      manaCost: 5,
      range: 0,
      requires: 'shield',
      block: 10,
      upBlock: 4,
      usesShield: false,
      desc: '+{block} torjuntaa.'
    },
    tulipallo: {
      id: 'tulipallo',
      name: 'Tulipallo',
      type: 'spell',
      manaCost: 7,
      range: 2,
      requires: 'staff',
      dmg: 10,
      damageType: 'fire',
      desc: '{dmg} tulivahinkoa.'
    },
    tyonto: {
      id: 'tyonto',
      name: 'Työntö',
      type: 'skill',
      manaCost: 6,
      range: 1,
      requires: null,
      pushToDist: 2,
      desc: 'Työntää vihollisen 2 ruudun päähän.'
    }
  };

  DF.DRAFT_POOL = [
    'viilto',
    'torjuminen',
    'tulipallo',
    'tyonto'
  ];

  DF.RELIC_IDS = [
    'relic_blood_chalice',
    'relic_ember_eye',
    'relic_mirror_shard',
    'relic_void_idol',
    'relic_bone_dice'
  ];

  // Monsters (scale with floor depth)
  DF.MONSTERS = {
    orc: {
      id: 'orc',
      name: 'Örkki',
      baseHp: 38,
      hpPerFloor: 10,
      baseDmgMin: 7,
      baseDmgMax: 12,
      dmgPerFloor: 2,
      baseArmor: 2,
      armorPerFloor: 1,
      attackRange: 1,
      xp: 35,
      sightRange: 7,
      desc: 'Synkän luolaston raaka soturi. Kantaa raskasta lihakirvestä.'
    },
    skeleton: {
      id: 'skeleton',
      name: 'Luuranko',
      baseHp: 28,
      hpPerFloor: 7,
      baseDmgMin: 6,
      baseDmgMax: 10,
      dmgPerFloor: 2,
      baseArmor: 1,
      armorPerFloor: 1,
      attackRange: 2,
      xp: 35,
      sightRange: 8,
      desc: 'Koliseva jousimiehen luuranko. Ampuu nuolia 2 ruudun päästä!'
    }
  };

})(window.DF);
