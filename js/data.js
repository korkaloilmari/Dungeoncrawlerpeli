// Shared game data & definitions for Daggerfall-style Roguelike Prototype
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  DF.TILE = {
    WALL: 1,
    FLOOR: 0,
    STAIRS: 2
  };

  // Floor Biomes / Zones (changes every 3 floors: 1-3 Crypt, 4-6 Dark Academy)
  DF.BIOMES = {
    crypt: {
      id: 'crypt',
      name: 'Krypta',
      shortName: 'Krypta'
    },
    academy: {
      id: 'academy',
      name: 'Pimeä Akatemia',
      shortName: 'Akatemia'
    }
  };

  // Cardinal directions (strictly 4-way for grid movement, combat & dungeon logic): 0=N, 1=E, 2=S, 3=W
  DF.DIRS = [
    { dx: 0, dy: -1, angle: -Math.PI / 2, name: 'Pohjoinen' },
    { dx: 1, dy: 0, angle: 0, name: 'Itä' },
    { dx: 0, dy: 1, angle: Math.PI / 2, name: 'Etelä' },
    { dx: -1, dy: 0, angle: Math.PI, name: 'Länsi' }
  ];

  // 8-way camera look directions (45° turning steps): 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW
  DF.LOOK_DIRS = [
    { dx: 0,  dy: -1, angle: -Math.PI / 2,     name: 'Pohjoinen' },
    { dx: 1,  dy: -1, angle: -Math.PI / 4,     name: 'Koillinen' },
    { dx: 1,  dy: 0,  angle: 0,                name: 'Itä' },
    { dx: 1,  dy: 1,  angle: Math.PI / 4,      name: 'Kaakko' },
    { dx: 0,  dy: 1,  angle: Math.PI / 2,      name: 'Etelä' },
    { dx: -1, dy: 1,  angle: 3 * Math.PI / 4,  name: 'Lounas' },
    { dx: -1, dy: 0,  angle: Math.PI,          name: 'Länsi' },
    { dx: -1, dy: -1, angle: -3 * Math.PI / 4, name: 'Luode' }
  ];

  DF.getPlayerLookDir = function (player) {
    if (!player) return 0;
    var base = ((player.dir || 0) | 0) * 2;
    var peek = (player.peekDir === -1 || player.peekDir === 1) ? player.peekDir : 0;
    return ((base + peek) % 8 + 8) % 8;
  };

  DF.getPlayerLookInfo = function (player) {
    return DF.LOOK_DIRS[DF.getPlayerLookDir(player)] || DF.LOOK_DIRS[0];
  };

  // Playable Race
  DF.RACES = {
    ihminen: {
      id: 'ihminen',
      name: 'Ihminen',
      desc: 'Mukautuva ja sitkeä seikkailija. Tuo mukanaan 5 taktista ihmiskorttia heti alussa.',
      stats: { maxHp: 100, maxMana: 15, str: 10, dex: 10, int: 10, armor: 0 },
      hungerRate: 1.0,
      thirstRate: 1.0,
      bonusTalentPoints: 1,
      starterCards: [
        'sinnikkyys',
        'taktinen_veto',
        'taisteluhuuto',
        'epaatoivoinen_isku',
        'kenttapaikkaus'
      ]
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
      statMods: { maxHp: 25, maxMana: 0, str: 4, dex: 1, int: 0, armor: 2 },
      talents: ['power_strike', 'shield_wall', 'anatomist'],
      startingRanks: { power_strike: 1, shield_wall: 1, anatomist: 0 },
      starterDeck: [
        'viilto', 'viilto', 'viilto', 'viilto', 'viilto',
        'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen'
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
      statMods: { maxHp: -10, maxMana: 0, str: -2, dex: 1, int: 5, armor: 0 },
      talents: ['fireball', 'frost_shard', 'arcane_mend'],
      startingRanks: { fireball: 1, frost_shard: 1, arcane_mend: 1 },
      starterDeck: [
        'viilto', 'viilto', 'viilto', 'viilto', 'viilto',
        'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen'
      ],
      startingGear: {
        rightHand: 'rusty_dagger',
        leftHand: 'torch',
        coat: 'mage_robe',
        belt: 'leather_belt',
        backpack: 'cloth_pack',
        packItems: ['wood_staff', 'dried_meat', 'waterskin', 'mana_potion', 'health_potion']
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
      woundBonus: 0.12,
      desc: 'Korkea vahinko ja hyvä haavoittamaan, mutta pysähtyy panssariin.'
    },
    thrust: {
      id: 'thrust',
      name: 'Pisto',
      hitMod: 12,
      dmgMult: 0.95,
      armorPen: 0.35,
      woundBonus: 0.05,
      desc: 'Tarkka isku (+12% osuma), joka läpäisee panssaria.'
    },
    crush: {
      id: 'crush',
      name: 'Murska',
      hitMod: -6,
      dmgMult: 1.2,
      armorPen: 0.65,
      woundBonus: 0.2,
      desc: 'Raskas isku, joka murskaa panssarin ja luut.'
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
    wood_staff: {
      id: 'wood_staff',
      name: 'Puusauva',
      category: 'weapon',
      weaponCategory: 'staff',
      w: 1, h: 4,
      hands: 1,
      multipliers: { spellDmgMult: 1.0 },
      maxDurability: 45,
      icon: 'staff_wood',
      desc: 'Kategoria: Sauva. Yksinkertainen puusauva (loitsuvahinko ×1.0).'
    },
    oak_staff: {
      id: 'oak_staff',
      name: 'Tammisauva',
      category: 'weapon',
      weaponCategory: 'staff',
      w: 1, h: 4,
      hands: 1,
      multipliers: { spellDmgMult: 1.25 },
      maxDurability: 50,
      icon: 'staff',
      desc: 'Kategoria: Sauva. Vahvistaa loitsukorttien vahinkoa ×1.25!'
    },
    birch_staff: {
      id: 'birch_staff',
      name: 'Koivusauva',
      category: 'weapon',
      weaponCategory: 'staff',
      w: 1, h: 4,
      hands: 1,
      multipliers: { spellDmgMult: 1.5 },
      maxDurability: 55,
      icon: 'staff_birch',
      desc: 'Kategoria: Sauva. Vaalea koivusauva: vahvistaa loitsukorttien vahinkoa ×1.5!'
    },

    // --- JOUSI (BOW CATEGORY) ---
    short_bow: {
      id: 'short_bow',
      name: 'Lyhytjousi',
      category: 'weapon',
      weaponCategory: 'bow',
      w: 2, h: 3,
      hands: 1,
      multipliers: { dmgMult: 1.0 },
      maxDurability: 55,
      icon: 'bow',
      desc: 'Kategoria: Jousi. Avaa Jousi-kortit (vahinko ×1.0).'
    },
    long_bow: {
      id: 'long_bow',
      name: 'Pitkäjousi',
      category: 'weapon',
      weaponCategory: 'bow',
      w: 1, h: 4,
      hands: 1,
      multipliers: { dmgMult: 1.3 },
      maxDurability: 60,
      icon: 'bow_long',
      desc: 'Kategoria: Jousi. Raskas pitkäjousi: Jousi-korttien vahinko ×1.3!'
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
      mana: 5,
      thirst: 8,
      maxUses: 1,
      icon: 'potion_mana',
      desc: 'Sininen eliksiiri: palauttaa +5 Manaa ja +8 janoa.'
    },
    whetstone: {
      id: 'whetstone',
      name: 'Korjaussarja',
      category: 'consumable',
      w: 1, h: 1,
      repairOne: 35,
      maxUses: 1,
      icon: 'whetstone',
      desc: 'Hiomakivi, neula ja lankaa: korjaa +35 kestävyyttä yhdestä valitsemastasi varusteesta.'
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

  // Hand-drawn pixel-art keyword symbols & clear glossary explanations
  DF.KEYWORD_META = {
    dmg:          { label: 'Vahinko',          tip: 'Fyysinen vahinko (vähenee vihollisen panssarilla).' },
    fire:         { label: 'Tulivahinko',      tip: 'Ohittaa vihollisen panssarin ja Haamujen fyysisen vastuksen.' },
    frost:        { label: 'Jäävahinko',       tip: 'Ohittaa vihollisen panssarin ja Haamujen fyysisen vastuksen.' },
    arcane:       { label: 'Taikavahinko',     tip: 'Ohittaa vihollisen panssarin ja Haamujen fyysisen vastuksen.' },
    pierce:       { label: 'Ohittaa panssarin', tip: 'Läpäisee panssarin ja Haamujen 50% fyysisen vastuksen.' },
    block:        { label: 'Torjunta',         tip: 'Vähentää sinuun saapuvaa vahinkoa tämän vuoron ajan.' },
    thorns:       { label: 'Vastaisku',        tip: 'Kun vihollinen iskee sinuun, se ottaa saman verran vahinkoa takaisin.' },
    bleed:        { label: 'Verenvuoto / Palo', tip: 'Tekee 4 vahinkoa vihollisen jokaisen vuoron alussa.' },
    wound:        { label: 'Haava',            tip: 'Mikä tahansa haavatila kohteella: Verenvuoto, Palo, Rampa, Heikennys tai Tainnutus.' },
    cripple_legs: { label: 'Rampa',            tip: 'Hidastaa liikettä: vihollinen voi liikkua vain joka toinen vuoro.' },
    cripple_arms: { label: 'Heikennys',        tip: 'Heikentää vihollisen hyökkäysvoimaa -40%.' },
    stun:         { label: 'Tainnutus',        tip: 'Vihollinen menettää seuraavan vuoronsa ja rynnäkkölataus katkeaa.' },
    mana:         { label: 'Mana',             tip: 'Korttien pelaamiseen käytettävä resurssi (täyttyy joka vuorolla).' },
    hp:           { label: 'HP',               tip: 'Elinvoima / Parannus.' },
    draw:         { label: 'Nosto',            tip: 'Nostaa lisäkortteja pakasta heti käteen (max 8 korttia).' },
    light:        { label: 'Valo',             tip: 'Karkottaa pimeyden. Valo on päällä kun käytät Soihtua, Taikavaloa tai Hiilensilmää.' },
    push:         { label: 'Työntö',           tip: 'Työntää vihollista kauemmaksi sinusta.' },
    dash:         { label: 'Syöksy',           tip: 'Hyppää suoraan vihollisen viereen ennen iskua.' },
    back:         { label: 'Perääntyminen',    tip: 'Hyppää 1 ruudun taaksepäin poispäin vihollisesta.' },
    wall:         { label: 'Seinätörmäys',     tip: 'Laukeaa jos työnnetty vihollinen törmää seinään tai toiseen viholliseen.' },
    dist:         { label: 'Etäisyys',         tip: 'Ruutujen määrä sinun ja vihollisen välillä.' },
    repair:       { label: 'Varustekorjaus',   tip: 'Palauttaa kaikkien käsissä ja päällä olevien varusteiden kestävyyttä.' },
    boost:        { label: '+50% teho',        tip: 'Seuraava vastaava korttisi tekee +50% enemmän.' }
  };

  // Canonical metadata for enemy status effects (wounds/debuffs) displayed in 3D HUD & tooltips
  DF.ENEMY_EFFECT_ORDER = ['stunned', 'bleeding', 'crippled_legs', 'crippled_arms'];
  DF.ENEMY_EFFECT_META = {
    bleeding: {
      id: 'bleeding',
      name: 'VERENVUOTO',
      shortName: 'Verenvuoto',
      shortEffect: '-4 HP / vuoro',
      tip: 'Tekee 4 vahinkoa vihollisen jokaisen vuoron alussa. Lasketaan haavaksi korttisynergioissa.',
      iconKey: 'bleed'
    },
    crippled_legs: {
      id: 'crippled_legs',
      name: 'RAMPA',
      shortName: 'Rampa',
      shortEffect: 'Liikkuu joka 2. vuoro',
      tip: 'Hidastaa liikettä: vihollinen voi liikkua vain joka toinen vuoro. Lasketaan haavaksi korttisynergioissa.',
      iconKey: 'cripple_legs'
    },
    crippled_arms: {
      id: 'crippled_arms',
      name: 'HEIKENTYNYT',
      shortName: 'Heikentynyt',
      shortEffect: '-40% vahinko',
      tip: 'Heikentää vihollisen hyökkäysvoimaa -40%. Lasketaan haavaksi korttisynergioissa.',
      iconKey: 'cripple_arms'
    },
    stunned: {
      id: 'stunned',
      name: 'TAINNOKSISSA',
      shortName: 'Tainnoksissa',
      shortEffect: 'Menettää vuoron',
      tip: 'Vihollinen menettää seuraavan vuoronsa ja rynnäkkölataus katkeaa. Lasketaan haavaksi korttisynergioissa.',
      iconKey: 'stun'
    }
  };

  // All Cards (Miekka, Kilpi, Sauva, Jousi, Yleinen, Rotukortit)
  DF.CARDS = {
    // --- MIEKKA (SWORD) ---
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
      desc: '{dmg} vahinkoa'
    },
    pisto: {
      id: 'pisto',
      name: 'Pisto',
      type: 'attack',
      manaCost: 4,
      range: 1,
      requires: 'sword',
      dmg: 7,
      upDmg: 3,
      pierceArmor: true,
      inflict: { bleeding: 3 },
      desc: '{dmg} vahinkoa\nOhittaa panssarin\nVerenvuoto 3v (4/v)'
    },
    kaksoisviilto: {
      id: 'kaksoisviilto',
      name: 'Kaksoisviilto',
      type: 'attack',
      manaCost: 7,
      range: 1,
      requires: 'sword',
      dmg: 6,
      upDmg: 2,
      hits: 2,
      desc: '2× {dmg} vahinkoa'
    },
    teloitus: {
      id: 'teloitus',
      name: 'Teloitus',
      type: 'attack',
      manaCost: 8,
      range: 1,
      requires: 'sword',
      dmg: 11,
      upDmg: 4,
      bleedBonus: 10,
      desc: '{dmg} vahinkoa\nJos kohde vuotaa/palaa: +10 vah.'
    },
    armoton_isku: {
      id: 'armoton_isku',
      name: 'Armoton Isku',
      type: 'attack',
      manaCost: 5,
      range: 1,
      requires: 'sword',
      dmg: 7,
      upDmg: 3,
      debuffBonus: 6,
      debuffDraw: 1,
      desc: '{dmg} vahinkoa\nJos haava: +6 vah. & nosta 1'
    },
    janneviilto: {
      id: 'janneviilto',
      name: 'Jänneviilto',
      type: 'attack',
      manaCost: 4,
      range: 1,
      requires: 'sword',
      dmg: 5,
      inflict: { bleeding: 2, crippled_legs: 2 },
      desc: '{dmg} vahinkoa\nVerenvuoto 2v (4/v)\nRampa 2v (hidas)'
    },
    veriloyly: {
      id: 'veriloyly',
      name: 'Verilöyly',
      type: 'attack',
      manaCost: 6,
      range: 1,
      requires: 'sword',
      dmg: 5,
      hits: 1,
      bonusHitsPerWound: 1,
      desc: '{dmg} vahinkoa\n+1 lisäisku / kohteen haava'
    },
    vastatera: {
      id: 'vastatera',
      name: 'Vastaterä',
      type: 'attack',
      manaCost: 5,
      range: 1,
      requires: 'sword',
      dmg: 6,
      thorns: 4,
      ifHasBlock: {
        bonusDmg: 6,
        inflict: { bleeding: 2 }
      },
      desc: '{dmg} vahinkoa, +4 Vastaisku\nJos torjuntaa: +6 vah. & Vuoto 2v'
    },
    verenjano: {
      id: 'verenjano',
      name: 'Verenjano',
      type: 'skill',
      manaCost: 2,
      range: 1,
      requires: 'sword',
      draw: 1,
      manaPerWound: 3,
      desc: 'Nosta {draw} kortti\n+3 manaa / kohteen haava'
    },

    // --- KILPI (SHIELD) ---
    torjuminen: {
      id: 'torjuminen',
      name: 'Torjuminen',
      type: 'defense',
      manaCost: 5,
      range: 0,
      requires: 'shield',
      block: 5,
      upBlock: 4,
      usesShield: false,
      desc: '+{block} torjuntaa'
    },
    kilpi_isku: {
      id: 'kilpi_isku',
      name: 'Kilpi-isku',
      type: 'attack',
      manaCost: 6,
      range: 1,
      requires: 'shield',
      dmg: 6,
      upDmg: 3,
      inflict: { stunned: 1 },
      desc: '{dmg} vahinkoa\nTainnutus 1v (menettää vuoron)'
    },
    rautamuuri: {
      id: 'rautamuuri',
      name: 'Rautamuuri',
      type: 'defense',
      manaCost: 7,
      range: 0,
      requires: 'shield',
      block: 9,
      upBlock: 4,
      thorns: 6,
      desc: '+{block} torjuntaa\n+6 Vastaisku (lyö takaisin)'
    },
    kilpipuskuri: {
      id: 'kilpipuskuri',
      name: 'Kilpipuskuri',
      type: 'defense',
      manaCost: 5,
      range: 1,
      requires: 'shield',
      block: 6,
      upBlock: 3,
      dmg: 5,
      upDmg: 2,
      inflict: { crippled_arms: 2 },
      desc: '+{block} torjuntaa, {dmg} vah.\nHeikennys 2v (-40% isku)'
    },
    kilpisyoksy: {
      id: 'kilpisyoksy',
      name: 'Kilpisyöksy',
      type: 'attack',
      manaCost: 4,
      range: 1,
      requires: 'shield',
      dmgFromBlock: true,
      upDmg: 4,
      desc: '{dmg} vahinkoa\n(nykyisen torjuntasi verran)'
    },
    suoja_asento: {
      id: 'suoja_asento',
      name: 'Suoja-asento',
      type: 'defense',
      manaCost: 3,
      range: 0,
      requires: 'shield',
      block: 5,
      nextBlockBoost: true,
      desc: '+{block} torjuntaa\nSeuraava torjunta +50%'
    },
    piikkimurska: {
      id: 'piikkimurska',
      name: 'Piikkimurska',
      type: 'attack',
      manaCost: 6,
      range: 1,
      requires: 'shield',
      dmg: 8,
      thornsDmgMult: 2,
      ifMinBlock: {
        min: 10,
        inflict: { stunned: 1 }
      },
      desc: '{dmg} vah. + 2× Vastaisku\nJos 10+ torjuntaa: Tainnutus 1v'
    },
    kilpityonto: {
      id: 'kilpityonto',
      name: 'Kilpityöntö',
      type: 'defense',
      manaCost: 5,
      range: 1,
      requires: 'shield',
      block: 6,
      pushToDist: 2,
      wallSlam: { dmg: 8 },
      desc: '+{block} torjuntaa\nTyönnä 2 ruudun päähän\nJos seinään: 8 vahinkoa'
    },
    suojavirta: {
      id: 'suojavirta',
      name: 'Suojavirta',
      type: 'skill',
      manaCost: 2,
      range: 0,
      requires: 'shield',
      draw: 1,
      manaPerBlock: { per: 3, max: 6 },
      desc: 'Nosta {draw} kortti\n+1 mana / 3 torjuntaa (max 6)'
    },

    // --- SAUVA (STAFF) ---
    tulipallo: {
      id: 'tulipallo',
      name: 'Tulipallo',
      type: 'spell',
      manaCost: 7,
      range: 2,
      requires: 'staff',
      dmg: 10,
      upDmg: 4,
      damageType: 'fire',
      inflict: { bleeding: 2 },
      desc: '{dmg} tulivahinkoa\nPalo 2v (4 vah./v)'
    },
    jaapiikki: {
      id: 'jaapiikki',
      name: 'Jääpiikki',
      type: 'spell',
      manaCost: 6,
      range: 3,
      requires: 'staff',
      dmg: 8,
      upDmg: 3,
      damageType: 'frost',
      inflict: { crippled_legs: 2 },
      desc: '{dmg} jäävahinkoa\nRampa 2v (hidas liike)'
    },
    valon_kosketus: {
      id: 'valon_kosketus',
      name: 'Valon Kosketus',
      type: 'spell',
      manaCost: 5,
      range: 0,
      requires: 'staff',
      heal: 10,
      upHeal: 5,
      lightTurns: 5,
      desc: 'Paranna +{heal} HP\nTaikavalo 5 vuoroa'
    },
    sielun_virta: {
      id: 'sielun_virta',
      name: 'Sielun Virta',
      type: 'skill',
      manaCost: 3,
      range: 0,
      requires: 'staff',
      gainMana: 7,
      spellBoost: true,
      desc: '+{gainMana} manaa\nSeuraava loitsu +50% vah.'
    },
    taikakilpi: {
      id: 'taikakilpi',
      name: 'Taikakilpi',
      type: 'defense',
      manaCost: 5,
      range: 0,
      requires: 'staff',
      block: 5,
      desc: '+{block} torjuntaa'
    },
    taikavasama: {
      id: 'taikavasama',
      name: 'Taikavasama',
      type: 'spell',
      manaCost: 4,
      range: 3,
      requires: 'staff',
      dmg: 8,
      damageType: 'arcane',
      desc: '{dmg} taikavahinkoa\n(ohittaa panssarin)'
    },
    valonleimahdus: {
      id: 'valonleimahdus',
      name: 'Valonleimahdus',
      type: 'spell',
      manaCost: 4,
      range: 3,
      requires: 'staff',
      dmg: 5,
      damageType: 'arcane',
      lightTurns: 3,
      inflict: { crippled_arms: 2 },
      desc: '{dmg} taikavahinkoa\nValo 3v\nHeikennys 2v (-40% isku)'
    },
    riimupurkaus: {
      id: 'riimupurkaus',
      name: 'Riimupurkaus',
      type: 'spell',
      manaCost: 7,
      range: 3,
      requires: 'staff',
      dmg: 8,
      damageType: 'arcane',
      dmgPerWound: 5,
      ifLitBonusDmg: 5,
      desc: '{dmg} taikavahinkoa\n+5 vah. / kohteen haava\nJos valo päällä: +5 vah.'
    },
    huurreloukku: {
      id: 'huurreloukku',
      name: 'Huurreloukku',
      type: 'spell',
      manaCost: 5,
      range: 3,
      requires: 'staff',
      dmg: 7,
      damageType: 'frost',
      ifTargetWound: {
        wound: 'crippled_legs',
        inflict: { stunned: 1 },
        block: 5
      },
      desc: '{dmg} jäävahinkoa\nJos Rampa: Tainnutus 1v & +5 torj.'
    },
    taikavirtaus: {
      id: 'taikavirtaus',
      name: 'Taikavirtaus',
      type: 'skill',
      manaCost: 3,
      range: 0,
      requires: 'staff',
      draw: 2,
      ifHasBlock: { gainMana: 3 },
      desc: 'Nosta {draw} korttia\nJos torjuntaa: +3 manaa'
    },

    // --- JOUSI (BOW) ---
    nuoli: {
      id: 'nuoli',
      name: 'Nuoli',
      type: 'attack',
      manaCost: 3,
      range: 3,
      requires: 'bow',
      dmg: 7,
      desc: '{dmg} vahinkoa'
    },
    tarkkalaukaus: {
      id: 'tarkkalaukaus',
      name: 'Tarkkalaukaus',
      type: 'attack',
      manaCost: 5,
      range: 3,
      requires: 'bow',
      dmg: 10,
      upDmg: 4,
      pierceArmor: true,
      desc: '{dmg} vahinkoa\nOhittaa panssarin'
    },
    polvilaukaus: {
      id: 'polvilaukaus',
      name: 'Polvilaukaus',
      type: 'attack',
      manaCost: 6,
      range: 3,
      requires: 'bow',
      dmg: 8,
      upDmg: 3,
      inflict: { crippled_legs: 2 },
      desc: '{dmg} vahinkoa\nRampa 2v (hidas liike)'
    },
    pikasarja: {
      id: 'pikasarja',
      name: 'Pikasarja',
      type: 'attack',
      manaCost: 8,
      range: 2,
      requires: 'bow',
      dmg: 4,
      upDmg: 2,
      hits: 3,
      desc: '3× {dmg} vahinkoa'
    },
    vetaytymislaukaus: {
      id: 'vetaytymislaukaus',
      name: 'Vetäytymislaukaus',
      type: 'attack',
      manaCost: 6,
      range: 2,
      requires: 'bow',
      dmg: 7,
      upDmg: 3,
      stepBack: 1,
      desc: '{dmg} vahinkoa\nHyppää 1 ruutu taaksepäin'
    },
    vakanuoli: {
      id: 'vakanuoli',
      name: 'Väkänuoli',
      type: 'attack',
      manaCost: 4,
      range: 3,
      requires: 'bow',
      dmg: 3,
      hits: 2,
      inflict: { bleeding: 3 },
      desc: '2× {dmg} vahinkoa\nVerenvuoto 3v (4/v)'
    },
    metsastajan_laukaus: {
      id: 'metsastajan_laukaus',
      name: 'Metsästäjän Laukaus',
      type: 'attack',
      manaCost: 7,
      range: 3,
      requires: 'bow',
      dmg: 10,
      pierceArmor: true,
      ifMinDist: { dist: 2, bonusDmg: 6 },
      ifTargetWound: { wound: 'crippled_legs', bonusDmg: 6 },
      desc: '{dmg} vah. (ohittaa panssarin)\nJos 2+ ruudun päässä: +6\nJos Rampa: +6 vah.'
    },
    seinaannaulaus: {
      id: 'seinaannaulaus',
      name: 'Seinäännaulaus',
      type: 'attack',
      manaCost: 5,
      range: 3,
      requires: 'bow',
      dmg: 7,
      pushSteps: 1,
      wallSlam: { dmg: 7, inflict: { stunned: 1 } },
      desc: '{dmg} vah., työnnä 1 ruutu\nJos seinään: +7 vah. & Tainnutus'
    },
    nopea_veto: {
      id: 'nopea_veto',
      name: 'Nopea Veto',
      type: 'skill',
      manaCost: 3,
      range: 3,
      requires: 'bow',
      draw: 2,
      ifMinDist: { dist: 2, gainMana: 4 },
      desc: 'Nosta {draw} korttia\nJos 2+ ruudun päässä: +4 manaa'
    },

    // --- YLEINEN (GENERAL) ---
    tyonto: {
      id: 'tyonto',
      name: 'Työntö',
      type: 'skill',
      manaCost: 6,
      range: 1,
      requires: null,
      pushToDist: 2,
      desc: 'Työnnä vihollinen\n2 ruudun päähän'
    },
    syoksy: {
      id: 'syoksy',
      name: 'Syöksy',
      type: 'attack',
      manaCost: 5,
      range: 2,
      requires: null,
      dmg: 6,
      upDmg: 3,
      dashToEnemy: true,
      desc: 'Hyppää vihollisen viereen\n{dmg} vahinkoa'
    },
    veriuhri: {
      id: 'veriuhri',
      name: 'Veriuhri',
      type: 'skill',
      manaCost: 0,
      range: 0,
      requires: null,
      selfDmg: 6,
      gainMana: 8,
      upMana: 2,
      desc: 'Menetä 6 HP\n+{gainMana} manaa'
    },
    hiekan_heitto: {
      id: 'hiekan_heitto',
      name: 'Hiekan Heitto',
      type: 'skill',
      manaCost: 3,
      range: 1,
      requires: null,
      block: 4,
      upBlock: 2,
      inflict: { crippled_arms: 2 },
      desc: '+{block} torjuntaa\nHeikennys 2v (-40% isku)'
    },
    keskittyminen: {
      id: 'keskittyminen',
      name: 'Keskittyminen',
      type: 'skill',
      manaCost: 3,
      range: 0,
      requires: null,
      draw: 2,
      upDraw: 1,
      desc: 'Nosta {draw} korttia'
    },

    // --- ROTUKORTIT: IHMINEN (5 omaa aloituskorttia) ---
    sinnikkyys: {
      id: 'sinnikkyys',
      name: 'Sinnikkyys',
      type: 'defense',
      manaCost: 4,
      range: 0,
      requires: null,
      raceOnly: 'ihminen',
      heal: 6,
      block: 6,
      desc: 'Paranna +{heal} HP\n+{block} torjuntaa'
    },
    taktinen_veto: {
      id: 'taktinen_veto',
      name: 'Taktinen Veto',
      type: 'skill',
      manaCost: 2,
      range: 0,
      requires: null,
      raceOnly: 'ihminen',
      gainMana: 4,
      draw: 1,
      desc: '+{gainMana} manaa\nNosta {draw} kortti'
    },
    taisteluhuuto: {
      id: 'taisteluhuuto',
      name: 'Taisteluhuuto',
      type: 'skill',
      manaCost: 4,
      range: 0,
      requires: null,
      raceOnly: 'ihminen',
      nextDmgBoost: true,
      desc: 'Seuraava hyökkäys tai loitsu\ntekee +50% vahinkoa'
    },
    epaatoivoinen_isku: {
      id: 'epaatoivoinen_isku',
      name: 'Epätoivoinen Isku',
      type: 'attack',
      manaCost: 5,
      range: 1,
      requires: null,
      raceOnly: 'ihminen',
      dmg: 8,
      lowHpBonus: 8,
      desc: '{dmg} vahinkoa\nJos HP ≤ 50%: +8 vahinkoa'
    },
    kenttapaikkaus: {
      id: 'kenttapaikkaus',
      name: 'Kenttäpaikkaus',
      type: 'defense',
      manaCost: 3,
      range: 0,
      requires: null,
      raceOnly: 'ihminen',
      block: 5,
      repairAll: 8,
      desc: '+{block} torjuntaa\nKorjaa varusteita +8 kuntoa'
    }
  };

  DF.DRAFT_POOL = [
    // Miekka
    'viilto', 'pisto', 'kaksoisviilto', 'teloitus', 'armoton_isku',
    'janneviilto', 'veriloyly', 'vastatera', 'verenjano',
    // Kilpi
    'torjuminen', 'kilpi_isku', 'rautamuuri', 'kilpipuskuri', 'kilpisyoksy',
    'suoja_asento', 'piikkimurska', 'kilpityonto', 'suojavirta',
    // Sauva
    'tulipallo', 'jaapiikki', 'valon_kosketus', 'sielun_virta', 'taikakilpi', 'taikavasama',
    'valonleimahdus', 'riimupurkaus', 'huurreloukku', 'taikavirtaus',
    // Jousi
    'nuoli', 'tarkkalaukaus', 'polvilaukaus', 'pikasarja', 'vetaytymislaukaus',
    'vakanuoli', 'metsastajan_laukaus', 'seinaannaulaus', 'nopea_veto',
    // Yleinen
    'tyonto', 'syoksy', 'veriuhri', 'hiekan_heitto', 'keskittyminen'
  ];

  DF.RELIC_IDS = [
    'relic_blood_chalice',
    'relic_ember_eye',
    'relic_mirror_shard',
    'relic_void_idol',
    'relic_bone_dice'
  ];

  // 4 Starter Weapons selectable during Character Creation (pick 2 -> 5 basic cards each = 10-card starter deck!)
  DF.STARTER_WEAPONS = [
    {
      itemId: 'iron_sword',
      cardId: 'viilto',
      cardCount: 5,
      role: 'Miekka • Lähitaistelu'
    },
    {
      itemId: 'wood_shield',
      cardId: 'torjuminen',
      cardCount: 5,
      role: 'Kilpi • +4 panssari & torjunta'
    },
    {
      itemId: 'wood_staff',
      cardId: 'taikavasama',
      cardCount: 5,
      role: 'Sauva • Loitsuvahinko ×1.0'
    },
    {
      itemId: 'short_bow',
      cardId: 'nuoli',
      cardCount: 5,
      role: 'Jousi • Kantama 3'
    }
  ];

  // Monsters (scale with floor depth)
  DF.MONSTERS = {
    orc: {
      id: 'orc',
      name: 'Örkki',
      baseHp: 54,
      hpPerFloor: 14,
      baseDmgMin: 10,
      baseDmgMax: 16,
      dmgPerFloor: 3,
      baseArmor: 3,
      armorPerFloor: 1,
      attackRange: 1,
      sightRange: 7,
      desc: 'Synkän luolaston raaka soturi. Kantaa raskasta lihakirvestä.'
    },
    skeleton: {
      id: 'skeleton',
      name: 'Luuranko',
      baseHp: 40,
      hpPerFloor: 10,
      baseDmgMin: 9,
      baseDmgMax: 14,
      dmgPerFloor: 3,
      baseArmor: 2,
      armorPerFloor: 1,
      attackRange: 2,
      sightRange: 8,
      desc: 'Koliseva jousimiehen luuranko. Ampuu nuolia 2 ruudun päästä!'
    },
    spider: {
      id: 'spider',
      name: 'Hämähäkki',
      baseHp: 48,
      hpPerFloor: 13,
      baseDmgMin: 8,
      baseDmgMax: 13,
      dmgPerFloor: 3,
      baseArmor: 2,
      armorPerFloor: 1,
      attackRange: 1,
      sightRange: 8,
      poisonTurns: 3,
      poisonDmg: 4,
      spawnInterval: 3,
      spawnTemplateId: 'mini_spider',
      desc: 'Myrkyllinen luolahämähäkki. Myrkyttää uhrinsa ja synnyttää joka 3. vuoro minihämähäkin!'
    },
    mini_spider: {
      id: 'mini_spider',
      name: 'Minihämähäkki',
      baseHp: 18,
      hpPerFloor: 6,
      baseDmgMin: 5,
      baseDmgMax: 8,
      dmgPerFloor: 2,
      baseArmor: 1,
      armorPerFloor: 0,
      attackRange: 1,
      sightRange: 8,
      poisonTurns: 2,
      poisonDmg: 3,
      isSummon: true,
      desc: 'Nopea ja sitkeä hämähäkin poikanen. Purema voi silti myrkyttää!'
    },
    ghost: {
      id: 'ghost',
      name: 'Haamu',
      baseHp: 38,
      hpPerFloor: 10,
      baseDmgMin: 9,
      baseDmgMax: 14,
      dmgPerFloor: 3,
      baseArmor: 1,
      armorPerFloor: 0,
      attackRange: 1,
      sightRange: 7,
      invisibleBeyond: 2,
      physicalResist: 0.5,
      manaDrain: 6,
      desc: 'Aavemainen henkiolento. Näkymätön yli 2 ruudun päässä! Puolittaa tavallisen fyysisen vahingon (loitsut ja panssarin läpäisy tehoavat täysin) ja imee osumalla -6 Manaa.'
    },
    boss_minotaur: {
      id: 'boss_minotaur',
      name: 'Kryptan Minotauri',
      isBoss: true,
      baseHp: 160,
      hpPerFloor: 38,
      baseDmgMin: 15,
      baseDmgMax: 21,
      dmgPerFloor: 3,
      baseArmor: 6,
      armorPerFloor: 1,
      attackRange: 1,
      sightRange: 8,
      bullChargeInterval: 3,
      chargeWindupTurns: 2,
      chargeBlock: 14,
      chargeMult: 2.0,
      chargeRange: 4,
      wallCrashDmg: 12,
      desc: 'Labyrintin valtava sarvipäinen pomo! Kuopii maata ja syöksyy suoraan rynnäkköön — väistä sivuun tai kulman taakse, niin se törmää seinään ja tainnuttuu! Alle 50% HP:ssa raivostuu (Vaihe II).'
    },
    dark_wizard: {
      id: 'dark_wizard',
      name: 'Pimeävelho',
      baseHp: 34,
      hpPerFloor: 8,
      baseDmgMin: 12,
      baseDmgMax: 18,
      dmgPerFloor: 3,
      baseArmor: 1,
      armorPerFloor: 0,
      attackRange: 3,
      sightRange: 8,
      isWizard: true,
      manaCurseAmount: 3,
      manaCurseTurns: 3,
      desc: 'Pimeän Akatemian kirottu velho. Heikko mutta vaarallinen — iskee kaukaa (3 ruutua), lennättää pelaajan Työnnöllä 2 ruudun päähän ja kiroaa max manaa (-3 max manaa 3 vuoroksi)!'
    }
  };

})(window.DF);
