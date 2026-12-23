// Fallout-style body-part targeting tactical combat, dual-hand actions & turn engine
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var nextLootPileId = 1;

  function randInt(min, max) {
    if (max <= min) return min;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function addLog(state, text, type) {
    if (!state) return;
    if (!state.log) state.log = [];
    state.log.push({
      text: text,
      type: type || 'info',
      turn: state.player ? state.player.turns : 0
    });
    if (state.log.length > 60) {
      state.log.splice(0, state.log.length - 60);
    }
  }

  function addLootPile(dungeon, x, y, items) {
    if (!dungeon || !items || items.length === 0) return null;
    var existing = DF.Dungeon.getLootAt(dungeon, x, y);
    if (existing) {
      for (var i = 0; i < items.length; i++) {
        existing.items.push(items[i]);
      }
      return existing;
    }
    var pile = {
      id: 'loot_' + (nextLootPileId++),
      x: x,
      y: y,
      items: items.slice()
    };
    dungeon.lootPiles.push(pile);
    return pile;
  }

  function dropItemsAtPlayer(state, items) {
    if (!state || !state.dungeon || !state.player || !items || items.length === 0) return null;
    return addLootPile(state.dungeon, state.player.x, state.player.y, items);
  }

  function getCoatManaBonus(inv) {
    if (!inv || !inv.worn || !inv.worn.coat) return 0;
    var tpl = DF.Inventory.getTemplate(inv.worn.coat);
    return (tpl && tpl.manaBonus) ? tpl.manaBonus : 0;
  }

  function syncDerivedStats(state) {
    if (!state || !state.player || !state.inventory) return;
    var newBonus = getCoatManaBonus(state.inventory);
    var prevBonus = state.player.coatManaBonus || 0;
    if (newBonus !== prevBonus) {
      var diff = newBonus - prevBonus;
      state.player.maxMana = Math.max(5, state.player.maxMana + diff);
      if (diff > 0) {
        state.player.mana = Math.min(state.player.maxMana, state.player.mana + diff);
      } else {
        state.player.mana = Math.min(state.player.maxMana, state.player.mana);
      }
      state.player.coatManaBonus = newBonus;
    }
    var newCurse = (state.player.buffs && state.player.buffs.manaCurseTurns > 0)
      ? (state.player.buffs.manaCurseAmount || 3)
      : 0;
    var prevCurse = state.player.activeManaCurse || 0;
    if (newCurse !== prevCurse) {
      var cDiff = prevCurse - newCurse;
      state.player.maxMana = Math.max(5, state.player.maxMana + cDiff);
      if (cDiff > 0) {
        state.player.mana = Math.min(state.player.maxMana, state.player.mana + cDiff);
      } else {
        state.player.mana = Math.min(state.player.maxMana, state.player.mana);
      }
      state.player.activeManaCurse = newCurse;
    }
    state.player.lightBuffTurns = state.player.buffs ? (state.player.buffs.lightTurns || 0) : 0;
    getAllowedWeaponCategories(state);
  }

  function getWeaponCategoryForTemplateId(templateId) {
    var tpl = (templateId && DF.ITEMS) ? DF.ITEMS[templateId] : null;
    return (tpl && tpl.weaponCategory) ? tpl.weaponCategory : null;
  }

  function computeAllowedWeaponCategories(rightId, leftId) {
    var cats = [];
    var ids = [rightId, leftId];
    for (var i = 0; i < ids.length; i++) {
      var cat = getWeaponCategoryForTemplateId(ids[i]);
      if (cat && cats.indexOf(cat) === -1) {
        cats.push(cat);
      }
    }
    return cats;
  }

  function getAllowedWeaponCategories(state) {
    if (!state || !state.player) return null;
    if (Array.isArray(state.player.allowedWeaponCategories) && state.player.allowedWeaponCategories.length > 0) {
      return state.player.allowedWeaponCategories;
    }
    var cats = [];
    if (state.inventory) {
      var hands = [state.inventory.rightHand, state.inventory.leftHand];
      for (var h = 0; h < hands.length; h++) {
        var hCat = hands[h] ? getWeaponCategoryForTemplateId(hands[h].templateId) : null;
        if (hCat && cats.indexOf(hCat) === -1) cats.push(hCat);
      }
    }
    if (cats.length < 2 && state.deck && state.deck.master) {
      for (var c = 0; c < state.deck.master.length; c++) {
        var cTpl = DF.CARDS && DF.CARDS[state.deck.master[c].cardId];
        if (cTpl && cTpl.requires && cats.indexOf(cTpl.requires) === -1) {
          cats.push(cTpl.requires);
        }
      }
    }
    if (cats.length > 0) {
      state.player.allowedWeaponCategories = cats;
      return cats;
    }
    return null;
  }

  function createGameState(raceId, classId, loadout) {
    var race = DF.RACES[raceId] || DF.RACES.ihminen;
    var cls = DF.CLASSES[classId] || DF.CLASSES.soturi;
    var mods = cls.statMods || {};
    var sg = cls.startingGear || {};

    var rHandId = (loadout && loadout.rightHand) ? loadout.rightHand : sg.rightHand;
    var lHandId = (loadout && loadout.leftHand) ? loadout.leftHand : sg.leftHand;
    var allowedWeaponCategories = computeAllowedWeaponCategories(rHandId, lHandId);

    var invLoadout = loadout ? Object.assign({}, loadout, { allowedWeaponCategories: allowedWeaponCategories }) : { allowedWeaponCategories: allowedWeaponCategories };
    var inventory = DF.Inventory.createInitial(cls.id, invLoadout);
    var coatManaBonus = getCoatManaBonus(inventory);

    var maxHp = Math.max(30, race.stats.maxHp + (mods.maxHp || 0));
    var maxMana = Math.max(10, race.stats.maxMana + (mods.maxMana || 0) + coatManaBonus);

    var dungeon = DF.Dungeon.generate(1, allowedWeaponCategories);

    var startingTalents = {};
    var rankKeys = Object.keys(cls.startingRanks || {});
    for (var i = 0; i < rankKeys.length; i++) {
      startingTalents[rankKeys[i]] = cls.startingRanks[rankKeys[i]];
    }

    var state = {
      player: {
        raceId: race.id,
        classId: cls.id,
        raceName: race.name,
        className: cls.name,
        allowedWeaponCategories: allowedWeaponCategories,
        hp: maxHp,
        maxHp: maxHp,
        mana: maxMana,
        maxMana: maxMana,
        str: Math.max(1, race.stats.str + (mods.str || 0)),
        dex: Math.max(1, race.stats.dex + (mods.dex || 0)),
        int: Math.max(1, race.stats.int + (mods.int || 0)),
        baseArmor: Math.max(0, race.stats.armor + (mods.armor || 0)),
        coatManaBonus: coatManaBonus,
        activeManaCurse: 0,
        hunger: 100,
        thirst: 100,
        talentPoints: race.bonusTalentPoints || 0,
        talents: startingTalents,
        cooldowns: {},
        buffs: {
          shieldWallTurns: 0,
          powerStrikeReady: false,
          lightTurns: 0,
          blocking: 0,
          blockBoost: false,
          thorns: 0,
          spellBoost: false,
          battleCry: false,
          poisonTurns: 0,
          poisonDmg: 3,
          manaCurseTurns: 0,
          manaCurseAmount: 0
        },
        block: 0,
        playedCardThisTurn: false,
        lightBuffTurns: 0,
        attackCounter: 0,
        x: dungeon.startPos.x,
        y: dungeon.startPos.y,
        dir: dungeon.startDir,
        peekDir: 0,
        kills: 0,
        turns: 0,
        dead: false,
        deathReason: ''
      },
      inventory: inventory,
      deck: DF.Deck ? DF.Deck.createInitial(cls.id, loadout && loadout.starterDeck) : null,
      dungeon: dungeon,
      log: []
    };

    // Roll initial Slay-the-Spire intents for every Orc on floor 1
    if (DF.Deck && dungeon && dungeon.enemies) {
      for (var ei = 0; ei < dungeon.enemies.length; ei++) {
        dungeon.enemies[ei].block = 0;
        DF.Deck.rollEnemyIntent(dungeon.enemies[ei]);
      }
    }

    addLog(
      state,
      'Heräät kylmältä kiveltä (' + race.name + ' ' + cls.name + ', Kerros 1). Kuolema ei tuonut rauhaa – pelaa loitsukortteja manalla ja selviä!',
      'system'
    );
    return state;
  }

  function getPlayerArmor(state) {
    if (!state || !state.player || !state.inventory) return 0;
    var p = state.player;
    var inv = state.inventory;
    var total = p.baseArmor || 0;

    // Worn coat armor (halved if broken)
    if (inv.worn && inv.worn.coat) {
      var coatTpl = DF.Inventory.getTemplate(inv.worn.coat);
      if (coatTpl && coatTpl.armorBonus) {
        total += DF.Inventory.isBroken(inv.worn.coat)
          ? Math.floor(coatTpl.armorBonus * 0.5)
          : coatTpl.armorBonus;
      }
    }

    // Held shields / items with armorBonus (halved if broken)
    var hands = [inv.rightHand, inv.leftHand];
    for (var i = 0; i < hands.length; i++) {
      var hItem = hands[i];
      if (!hItem) continue;
      var hTpl = DF.Inventory.getTemplate(hItem);
      if (hTpl && hTpl.armorBonus) {
        total += DF.Inventory.isBroken(hItem)
          ? Math.floor(hTpl.armorBonus * 0.5)
          : hTpl.armorBonus;
      }
    }

    // Active buffs
    if (p.buffs.shieldWallTurns > 0) {
      var swRank = Math.max(1, p.talents.shield_wall || 1);
      total += 6 + 3 * (swRank - 1);
    }

    return total;
  }

  function previewEnemyIncomingDamage(state, rawDmg) {
    if (!state || !state.player || !rawDmg || rawDmg <= 0) {
      return { raw: 0, armorMit: 0, actualArmorMit: 0, afterArmor: 0, blockAbsorb: 0, finalDmg: 0 };
    }
    var p = state.player;
    var armor = getPlayerArmor(state);
    var armorMit = Math.floor(armor * 0.45);
    var afterArmor = Math.max(1, rawDmg - armorMit);
    var actualArmorMit = rawDmg - afterArmor;
    var curBlock = (p.block || 0) + (p.buffs && p.buffs.blocking ? p.buffs.blocking : 0);
    var blockAbsorb = Math.min(curBlock, afterArmor);
    var finalDmg = p.godMode ? 0 : Math.max(0, afterArmor - blockAbsorb);
    return {
      raw: rawDmg,
      armorMit: armorMit,
      actualArmorMit: actualArmorMit,
      afterArmor: afterArmor,
      blockAbsorb: blockAbsorb,
      finalDmg: finalDmg
    };
  }

  function formatEnemyIntentDisplay(state, enemy, verbose) {
    if (!enemy || !enemy.intent) return null;
    var intent = enemy.intent;
    var kind = intent.type || 'attack';
    var isRanged = (enemy.attackRange || 1) > 1;

    var action = 'HYÖKKÄÄ';
    if (kind === 'attack') action = enemy.isWizard ? 'LOITSU' : (isRanged ? 'AMPUU' : 'HYÖKKÄÄ');
    else if (kind === 'heavy') action = enemy.isWizard ? 'PIMEÄ SALAMA!' : 'RAJU ISKU!';
    else if (kind === 'rend') action = 'ISKU + SUOJA';
    else if (kind === 'defend') action = 'PUOLUSTAA';
    else if (kind === 'stunned') action = 'TAINNOKSISSA';
    else if (kind === 'spawn') action = 'SYNNYTTÄÄ!';
    else if (kind === 'wizard_push') action = 'TYÖNTÖ';
    else if (kind === 'mana_curse') action = 'MANAKIROUS';
    else if (kind === 'bull_charge') {
      action = (intent.chargeTotal > 1 && intent.chargeStep)
        ? ('LATAA RYNNÄKKÖÄ (' + intent.chargeStep + '/' + intent.chargeTotal + ')')
        : 'LATAA RYNNÄKKÖÄ';
    }
    else if (kind === 'bull_rush') action = 'RYNNÄKKÖ!!';

    if (!intent.dmg || intent.dmg <= 0) {
      var detail = '';
      if (kind === 'defend' || kind === 'bull_charge') {
        detail = '+' + (intent.block || 0) + ' suojaa';
      } else if (kind === 'stunned') {
        var stunTurns = (enemy.wounds && enemy.wounds.stunned > 0) ? enemy.wounds.stunned : 0;
        detail = stunTurns > 0 ? ('Menettää vuoron (' + stunTurns + 'v)') : 'Menettää vuoron';
      } else if (kind === 'spawn') {
        detail = 'Uusi minihämähäkki';
      } else if (kind === 'wizard_push') {
        detail = 'Lennättää 2 ruudun päähän';
      } else if (kind === 'mana_curse') {
        detail = '-' + (intent.curseAmount || 3) + ' Max Manaa (' + (intent.curseTurns || 3) + 'v)';
      }
      var nonDmgFull = detail ? (action + ': ' + detail) : action;
      return {
        kind: kind,
        action: action,
        hasDamage: false,
        detailPrefix: detail,
        resultText: '',
        detailSuffix: '',
        fullText: nonDmgFull,
        finalDmg: 0
      };
    }

    var prev = previewEnemyIncomingDamage(state, intent.dmg);
    var detailSuffix = (kind === 'rend' && intent.block > 0) ? (' (+' + intent.block + ' suojaa)') : '';

    var calcStr = String(prev.raw);
    var hasSub = false;
    if (prev.actualArmorMit > 0) {
      calcStr += verbose ? (' - ' + prev.actualArmorMit + ' panssari') : (' - ' + prev.actualArmorMit);
      hasSub = true;
    }
    if (prev.blockAbsorb > 0) {
      calcStr += verbose ? (' - ' + prev.blockAbsorb + ' torjunta') : (' - ' + prev.blockAbsorb);
      hasSub = true;
    }

    var godMode = !!(state && state.player && state.player.godMode);
    var detailPrefix = (hasSub || godMode) ? (calcStr + ' = ') : '';
    var resultText = String(prev.finalDmg);
    var fullText = action + ': ' + detailPrefix + resultText + detailSuffix;

    return {
      kind: kind,
      action: action,
      hasDamage: true,
      detailPrefix: detailPrefix,
      resultText: resultText,
      detailSuffix: detailSuffix,
      fullText: fullText,
      finalDmg: prev.finalDmg
    };
  }

  function getMaxRangeForHand(state, handKey) {
    if (!state || !state.inventory) return 0;
    var item = state.inventory[handKey];
    if (!item) return 1; // Unarmed punch range = 1
    var tpl = DF.Inventory.getTemplate(item);
    if (!tpl) return 1;
    if (tpl.category === 'weapon') return tpl.range || 1;
    if (tpl.category === 'light') return 1;
    if (tpl.category === 'shield') return 1; // Shield bash = 1
    return 0;
  }

  function getPlayerLightRadius(state) {
    if (!state || !state.player || !state.inventory) return 2.5;
    var radius = 2.6;
    var inv = state.inventory;
    var hands = [inv.rightHand, inv.leftHand];

    for (var i = 0; i < hands.length; i++) {
      var item = hands[i];
      if (!item || DF.Inventory.isBroken(item)) continue;
      var tpl = DF.Inventory.getTemplate(item);
      if (tpl && tpl.lightRadius && tpl.lightRadius > radius) {
        radius = tpl.lightRadius;
      }
    }

    var magic = DF.Inventory.getMagicSummary(inv);
    if (magic.lightFromEmber && radius < 6.0) {
      radius = 6.0;
    }

    if (state.player.buffs.lightTurns > 0 && radius < 7.0) {
      radius = 7.0;
    }

    return radius;
  }

  function isTwoHandedHeld(inv) {
    if (!inv) return false;
    var rTpl = inv.rightHand ? DF.Inventory.getTemplate(inv.rightHand) : null;
    if (rTpl && rTpl.hands === 2) return true;
    var lTpl = inv.leftHand ? DF.Inventory.getTemplate(inv.leftHand) : null;
    if (lTpl && lTpl.hands === 2) return true;
    return false;
  }

  function getSpellPowerMult(inv) {
    if (!inv) return 1.0;
    var bonus = 0;
    var hands = [inv.rightHand, inv.leftHand];
    for (var i = 0; i < hands.length; i++) {
      var it = hands[i];
      if (!it) continue;
      var tpl = DF.Inventory.getTemplate(it);
      if (tpl && tpl.spellPowerBonus) {
        bonus += DF.Inventory.isBroken(it) ? tpl.spellPowerBonus * 0.5 : tpl.spellPowerBonus;
      }
    }
    return 1 + bonus;
  }

  function applyProbabilisticWear(item, baseWear, wearMultiplier) {
    if (!item || item.durability == null || baseWear <= 0 || wearMultiplier <= 0) return 0;
    var scaled = baseWear * wearMultiplier;
    var whole = Math.floor(scaled);
    var frac = scaled - whole;
    var finalWear = whole + (Math.random() < frac ? 1 : 0);
    if (finalWear <= 0) return 0;
    return DF.Inventory.damageDurability(item, finalWear);
  }

  function calculateHitChance(state, enemy, bodyPartId, attackTypeId, handKey) {
    handKey = handKey || 'rightHand';
    var p = state.player;
    var inv = state.inventory;
    var bp = DF.BODY_PARTS[bodyPartId] || DF.BODY_PARTS.torso;
    var atk = DF.ATTACK_TYPES[attackTypeId] || DF.ATTACK_TYPES.slash;
    var item = inv[handKey];
    var tpl = item ? DF.Inventory.getTemplate(item) : null;
    var magic = DF.Inventory.getMagicSummary(inv);

    var dist = enemy ? DF.Dungeon.tileDist(p.x, p.y, enemy.x, enemy.y) : 999;
    var isOrthogonal = !!enemy && (p.x === enemy.x || p.y === enemy.y);
    var range = getMaxRangeForHand(state, handKey);
    var los = enemy ? DF.Dungeon.hasLineOfSight(state.dungeon, p.x, p.y, enemy.x, enemy.y) : false;
    var canReach = !!enemy && enemy.hp > 0 && isOrthogonal && dist >= 1 && dist <= range && los;

    var reason = '';
    if (!enemy || enemy.hp <= 0) {
      reason = 'Ei kohdetta';
    } else if (!isOrthogonal) {
      reason = 'Kohteen on oltava suorassa linjassa';
    } else if (!los) {
      reason = 'Ei näköyhteyttä';
    } else if (dist > range) {
      reason = 'Liian kaukana (kantama ' + range + ')';
    } else if (dist < 1) {
      reason = 'Liian lähellä';
    }

    // Accuracy calculation
    var chance = 68 + (p.dex - 10) * 3;
    if (tpl && tpl.hitBonus) chance += tpl.hitBonus;
    chance += bp.hitMod;
    chance += atk.hitMod;

    // Slight offhand penalty for 1H dual wielding
    if (handKey === 'leftHand' && !isTwoHandedHeld(inv)) {
      chance -= 8;
    }

    // Anatomist talent bonus
    var anatomistRank = p.talents.anatomist || 0;
    if (anatomistRank > 0) {
      chance += 8 + 5 * (anatomistRank - 1);
    }

    // Bone Dice relic on head / arms
    if (bodyPartId === 'head' || bodyPartId === 'arms') {
      chance += magic.headArmAccBonus;
    }

    // Stunned enemy is easier to hit
    if (enemy && enemy.wounds && enemy.wounds.stunned > 0) {
      chance += 15;
    }

    chance = clamp(Math.round(chance), 5, 98);

    // Damage calculation
    var baseMin, baseMax;
    if (tpl && tpl.minDmg != null) {
      baseMin = tpl.minDmg;
      baseMax = tpl.maxDmg;
    } else if (tpl && tpl.category === 'shield') {
      baseMin = 4;
      baseMax = 7;
    } else {
      baseMin = 3;
      baseMax = 6;
    }

    // Broken weapon deals 50% damage
    if (item && DF.Inventory.isBroken(item)) {
      baseMin = Math.max(1, Math.floor(baseMin * 0.5));
      baseMax = Math.max(1, Math.floor(baseMax * 0.5));
    }

    var strBonus = Math.max(-2, Math.floor((p.str - 10) * 0.7));
    var dmgMult = bp.dmgMult * atk.dmgMult * magic.damageMult;

    if (p.buffs.powerStrikeReady) {
      var psRank = Math.max(1, p.talents.power_strike || 1);
      dmgMult *= 1 + 0.45 + 0.15 * (psRank - 1);
    }

    var enemyArmor = enemy ? enemy.armor : 0;
    var effArmor = Math.max(0, Math.round(enemyArmor * (1 - atk.armorPen)));

    var minDmg = Math.max(1, Math.round((baseMin + strBonus) * dmgMult) - effArmor);
    var maxDmg = Math.max(minDmg, Math.round((baseMax + strBonus) * dmgMult) - effArmor);

    // Wound & crit chances (0..1)
    var woundChance = p.buffs.powerStrikeReady
      ? 1.0
      : clamp(bp.woundChance + (atk.woundBonus || 0), 0, 0.95);

    var critChance = 0.08 + Math.max(0, (p.dex - 10) * 0.015);
    critChance += magic.critBonus;
    critChance = clamp(critChance, 0.05, 0.95);

    return {
      chance: chance,
      minDmg: minDmg,
      maxDmg: maxDmg,
      canReach: canReach,
      reason: reason,
      woundChance: woundChance,
      critChance: critChance
    };
  }

  function calculateSpellPreview(state, enemy, spellId) {
    var p = state.player;
    var inv = state.inventory;
    var spell = DF.TALENTS[spellId];

    if (!spell || spell.type !== 'spell_attack') {
      return { canCast: false, reason: 'Tuntematon loitsu', manaCost: 0, minDmg: 0, maxDmg: 0, range: 0, critChance: 0 };
    }

    var rank = p.talents[spellId] || 0;
    var cd = p.cooldowns[spellId] || 0;
    var dist = enemy ? DF.Dungeon.tileDist(p.x, p.y, enemy.x, enemy.y) : 999;
    var isOrthogonal = !!enemy && (p.x === enemy.x || p.y === enemy.y);
    var range = spell.range || 5;
    var los = enemy ? DF.Dungeon.hasLineOfSight(state.dungeon, p.x, p.y, enemy.x, enemy.y) : false;

    var magic = DF.Inventory.getMagicSummary(inv);
    var staffMult = getSpellPowerMult(inv);
    var intBonus = Math.max(0, Math.floor((p.int - 10) * 0.9));

    var baseMin, baseMax;
    if (spellId === 'fireball') {
      baseMin = 16 + 7 * Math.max(0, rank - 1);
      baseMax = 24 + 7 * Math.max(0, rank - 1);
    } else {
      // frost_shard
      baseMin = 12 + 5 * Math.max(0, rank - 1);
      baseMax = 18 + 5 * Math.max(0, rank - 1);
    }

    var mult = staffMult * magic.damageMult;
    var minDmg = Math.max(1, Math.round((baseMin + intBonus) * mult));
    var maxDmg = Math.max(minDmg, Math.round((baseMax + intBonus) * mult));

    var critChance = clamp(0.08 + Math.max(0, (p.int - 10) * 0.012) + magic.critBonus, 0.05, 0.95);

    var canCast = true;
    var reason = '';
    if (rank <= 0) {
      canCast = false;
      reason = 'Loitsua ei ole opittu';
    } else if (cd > 0) {
      canCast = false;
      reason = 'Palautumassa (' + cd + ' v)';
    } else if (!enemy || enemy.hp <= 0) {
      canCast = false;
      reason = 'Ei kohdetta';
    } else if (!isOrthogonal) {
      canCast = false;
      reason = 'Kohteen on oltava suorassa linjassa';
    } else if (!los) {
      canCast = false;
      reason = 'Ei näköyhteyttä';
    } else if (dist > range) {
      canCast = false;
      reason = 'Liian kaukana (kantama ' + range + ')';
    } else if (p.mana < spell.manaCost) {
      canCast = false;
      reason = 'Ei tarpeeksi manaa (' + spell.manaCost + ')';
    }

    return {
      canCast: canCast,
      reason: reason,
      manaCost: spell.manaCost,
      minDmg: minDmg,
      maxDmg: maxDmg,
      range: range,
      critChance: critChance
    };
  }

  function checkBossPhaseTransition(state, enemy, events) {
    if (!enemy || !enemy.isBoss || enemy.hp <= 0) return false;
    if ((enemy.bossPhase || 1) >= 2) return false;
    if (enemy.hp > enemy.maxHp * 0.5) return false;

    enemy.bossPhase = 2;
    enemy.block = (enemy.block || 0) + 14;
    enemy.attackTimer = 0.85;
    addLog(
      state,
      'VAIHE II — VERIRAIVO! ' + enemy.name + ' karjuu raivosta (+14 Torjunta, +30% vahinko, tiheämpi rynnäkkö)!',
      'danger'
    );
    if (events) events.push({ type: 'boss_phase2', enemyId: enemy.id });
    return true;
  }

  function handleEnemyDeath(state, enemy, events) {
    if (!enemy || enemy._deathHandled) return;
    enemy._deathHandled = true;
    enemy.hp = 0;

    var p = state.player;
    p.kills += 1;

    addLog(state, enemy.name + ' kaatuu maahan!', 'combat');
    if (events) events.push({ type: 'enemy_died', enemyId: enemy.id });

    if (enemy.isBoss) {
      var prevBossHp = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      p.mana = p.maxMana;
      addLog(
        state,
        'VOITTO! ' + enemy.name + ' on kukistettu! Portaat syvyyksiin avautuvat (+' + (p.hp - prevBossHp) + ' HP & täysi Mana)!',
        'system'
      );
      if (events) events.push({ type: 'boss_died', enemyId: enemy.id });
    }

    // Drop loot into floor loot pile at enemy's position
    var dropped = DF.Dungeon.rollLoot(state.dungeon.depth, enemy.templateId || 'orc', getAllowedWeaponCategories(state));
    if (dropped.length > 0) {
      addLootPile(state.dungeon, enemy.x, enemy.y, dropped);
      var names = [];
      for (var i = 0; i < dropped.length; i++) names.push(dropped[i].name);
      addLog(state, enemy.name + ' pudotti: ' + names.join(', ') + '.', 'loot');
    }

    // Queue Slay-the-Spire 1-of-3 card reward draft (skip for summoned mini spiders to prevent infinite farming!)
    if (DF.Deck && state.deck && !enemy.isSummon) {
      state.deck.pendingDraft = DF.Deck.rollDraftChoices(state);
      addLog(state, 'Kaatuneen sielun muisto: voit valita uuden kortin pakkaasi!', 'magic');
      if (events) events.push({ type: 'card_draft' });
    }
  }

  function triggerBloodChalice(state, magic, events) {
    if (!magic || (magic.bloodHealHp <= 0 && magic.bloodHealThirst <= 0)) return;
    var p = state.player;
    var prevHp = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + magic.bloodHealHp);
    p.thirst = Math.min(100, p.thirst + magic.bloodHealThirst);
    addLog(
      state,
      'Verimalja imee elinvoimaa haavasta (+' + (p.hp - prevHp) + ' HP, +' + magic.bloodHealThirst + ' jano)!',
      'magic'
    );
    if (events) events.push({ type: 'blood_chalice', hp: p.hp - prevHp, thirst: magic.bloodHealThirst });
  }

  function triggerBoneDice(state, magic, events) {
    if (!magic || magic.diceMana <= 0) return;
    var p = state.player;
    p.mana = Math.min(p.maxMana, p.mana + magic.diceMana);
    addLog(
      state,
      'Luunopat suosivat kriittistä! (+' + magic.diceMana + ' Mana)',
      'magic'
    );
    if (events) events.push({ type: 'bone_dice', mana: magic.diceMana });
  }

  function triggerEmberEye(state, enemy, magic, events) {
    if (!magic || magic.emberBurstDmg <= 0) return;
    if (state.player.attackCounter % 3 !== 0) return;
    if (!enemy || enemy.hp <= 0) return;

    enemy.hp = Math.max(0, enemy.hp - magic.emberBurstDmg);
    enemy.hurtTimer = 1.0;
    addLog(
      state,
      'Hiilensilmä räjähtää 3. iskulla! (+' + magic.emberBurstDmg + ' tulivahinkoa)',
      'magic'
    );
    if (events) events.push({ type: 'ember_burst', enemyId: enemy.id, dmg: magic.emberBurstDmg });
  }

  function resolveMeleeStrike(state, enemy, handKey, bodyPartId, attackTypeId, events) {
    if (!enemy || enemy.hp <= 0) return false;
    var p = state.player;
    var inv = state.inventory;
    var bp = DF.BODY_PARTS[bodyPartId] || DF.BODY_PARTS.torso;
    var atk = DF.ATTACK_TYPES[attackTypeId] || DF.ATTACK_TYPES.slash;
    var item = inv[handKey];
    var tpl = item ? DF.Inventory.getTemplate(item) : null;
    var magic = DF.Inventory.getMagicSummary(inv);

    var preview = calculateHitChance(state, enemy, bodyPartId, attackTypeId, handKey);
    if (!preview.canReach) {
      addLog(state, preview.reason || 'Kohde ei ole ulottuvilla.', 'info');
      return false;
    }

    var wasPowerStrike = !!p.buffs.powerStrikeReady;
    p.buffs.powerStrikeReady = false;
    p.attackCounter += 1;
    enemy.alerted = true;

    var weaponLabel = item ? item.name : 'Paljas nyrkki';
    var roll = Math.random() * 100;

    if (roll > preview.chance) {
      addLog(
        state,
        weaponLabel + ' (' + atk.name + ' → ' + bp.name + ') menee ohi! (' + preview.chance + '%)',
        'combat'
      );
      events.push({ type: 'player_miss', hand: handKey, enemyId: enemy.id });
      return true;
    }

    // HIT!
    var dmg = randInt(preview.minDmg, preview.maxDmg);
    var isCrit = Math.random() < preview.critChance;
    if (isCrit) {
      dmg = Math.max(1, Math.round(dmg * 1.5));
    }

    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hurtTimer = 1.0;

    var hitText = (isCrit ? 'KRIITTINEN! ' : '') +
      (wasPowerStrike ? 'Murskaava Isku! ' : '') +
      weaponLabel + ' (' + atk.name + ' → ' + bp.name + ') osuu kohteeseen ' + enemy.name +
      ': ' + dmg + ' vahinkoa!';
    addLog(state, hitText, 'combat');
    events.push({ type: 'player_hit', hand: handKey, enemyId: enemy.id, dmg: dmg, crit: isCrit, bodyPart: bp.id });

    // Bone dice crit restore
    if (isCrit) {
      triggerBoneDice(state, magic, events);
    }

    // Wound check
    if (enemy.hp > 0 && Math.random() < preview.woundChance) {
      var woundId = bp.woundId;
      if (woundId === 'stunned') {
        enemy.wounds.stunned = Math.max(enemy.wounds.stunned, 1);
      } else if (woundId === 'bleeding') {
        enemy.wounds.bleeding = Math.max(enemy.wounds.bleeding, 3);
      } else if (woundId === 'crippled_arms') {
        enemy.wounds.crippled_arms = Math.max(enemy.wounds.crippled_arms, 3);
      } else if (woundId === 'crippled_legs') {
        enemy.wounds.crippled_legs = Math.max(enemy.wounds.crippled_legs, 3);
      }

      var woundMsg = enemy.name + ' saa haavan: ' + bp.woundLabel + '!';

      // Anatomist bonus wound damage (+15%)
      if ((p.talents.anatomist || 0) > 0) {
        var extraWoundDmg = Math.max(1, Math.round(dmg * 0.15));
        enemy.hp = Math.max(0, enemy.hp - extraWoundDmg);
        woundMsg += ' (Teurastajan Silmä +' + extraWoundDmg + ')';
      }

      addLog(state, woundMsg, 'combat');
      events.push({ type: 'wound', enemyId: enemy.id, woundId: woundId });

      // Blood Chalice heal on wound
      triggerBloodChalice(state, magic, events);
    }

    // Torch attack burn chance (35% for +5 burn damage)
    if (enemy.hp > 0 && tpl && tpl.category === 'light' && !DF.Inventory.isBroken(item)) {
      if (Math.random() < 0.35) {
        enemy.hp = Math.max(0, enemy.hp - 5);
        addLog(state, 'Soihtu kärventää kohdetta ' + enemy.name + ' (+5 tulivahinkoa)!', 'magic');
        events.push({ type: 'torch_burn', enemyId: enemy.id, dmg: 5 });
      }
    }

    // Ember Eye every 3rd attack burst
    if (enemy.hp > 0) {
      triggerEmberEye(state, enemy, magic, events);
    }

    // Weapon durability wear (reduced by Mirror Shard)
    if (item && item.durability != null) {
      var baseWear = (atk.id === 'crush' || wasPowerStrike) ? 2 : 1;
      var wasIntact = item.durability > 0;
      applyProbabilisticWear(item, baseWear, magic.wearReduction);
      if (wasIntact && item.durability <= 0) {
        addLog(state, 'VAROITUS: ' + item.name + ' rikkoutui! (Vahinko puolittuu kunnes korjaat sen)', 'danger');
      }
    }

    if (enemy.hp <= 0) {
      handleEnemyDeath(state, enemy, events);
    }

    return true;
  }

  function resolveSpellCast(state, enemy, spellId, events) {
    if (!enemy || enemy.hp <= 0) return false;
    var p = state.player;
    var spell = DF.TALENTS[spellId];
    var preview = calculateSpellPreview(state, enemy, spellId);

    if (!preview.canCast) {
      addLog(state, (spell ? spell.name : 'Loitsu') + ': ' + preview.reason, 'info');
      return false;
    }

    var magic = DF.Inventory.getMagicSummary(state.inventory);
    p.mana = Math.max(0, p.mana - preview.manaCost);
    p.cooldowns[spellId] = (spell.cooldown || 0) + 1;
    p.attackCounter += 1;
    enemy.alerted = true;

    var dmg = randInt(preview.minDmg, preview.maxDmg);
    var isCrit = Math.random() < preview.critChance;
    if (isCrit) {
      dmg = Math.max(1, Math.round(dmg * 1.5));
    }

    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hurtTimer = 1.0;

    addLog(
      state,
      (isCrit ? 'KRIITTINEN LOITSU! ' : '') + spell.name + ' osuu kohteeseen ' + enemy.name + ': ' + dmg + ' vahinkoa!',
      'magic'
    );
    events.push({ type: 'spell_hit', spellId: spellId, enemyId: enemy.id, dmg: dmg, crit: isCrit });

    if (isCrit) {
      triggerBoneDice(state, magic, events);
    }

    if (enemy.hp > 0) {
      if (spellId === 'fireball' && Math.random() < 0.50) {
        enemy.wounds.bleeding = Math.max(enemy.wounds.bleeding, 2);
        addLog(state, enemy.name + ' syttyy tuleen (polttavaa vahinkoa 2 vuoroa)!', 'magic');
        triggerBloodChalice(state, magic, events);
      } else if (spellId === 'frost_shard') {
        enemy.wounds.crippled_legs = Math.max(enemy.wounds.crippled_legs, 2);
        addLog(state, 'Jääpiikki jäädyttää kohteen ' + enemy.name + ' jalat 2 vuoroksi!', 'magic');
        triggerBloodChalice(state, magic, events);
      }
    }

    if (enemy.hp > 0) {
      triggerEmberEye(state, enemy, magic, events);
    }

    if (enemy.hp <= 0) {
      handleEnemyDeath(state, enemy, events);
    }

    return true;
  }

  function performTurnAttack(state, enemy, plan) {
    if (!state || !state.player || state.player.dead) {
      return { ok: false, msg: 'Hahmosi on kuollut.', events: [] };
    }
    if (!enemy || enemy.hp <= 0) {
      return { ok: false, msg: 'Ei elävää kohdetta.', events: [] };
    }

    plan = plan || {};
    var bodyPart = plan.bodyPart || 'torso';
    var rightAction = plan.rightAction || 'none';
    var rightAttackType = plan.rightAttackType || 'slash';
    var rightSpellId = plan.rightSpellId || null;
    var leftAction = plan.leftAction || 'none';
    var leftAttackType = plan.leftAttackType || 'slash';
    var leftSpellId = plan.leftSpellId || null;

    var p = state.player;
    var inv = state.inventory;
    var events = [];

    // If holding a 2H weapon in rightHand, merge/ignore leftAction
    var twoHanded = isTwoHandedHeld(inv);
    if (twoHanded) {
      if (rightAction === 'none' && leftAction === 'spell') {
        rightAction = 'spell';
        rightSpellId = leftSpellId;
      }
      leftAction = 'none';
    }

    var acted = false;

    // Resolve left-hand shield block first so defense is up for the turn
    if (leftAction === 'block') {
      var lItem = inv.leftHand;
      var lTpl = lItem ? DF.Inventory.getTemplate(lItem) : null;
      if (lTpl && lTpl.blockPower) {
        var power = DF.Inventory.isBroken(lItem) ? Math.floor(lTpl.blockPower * 0.5) : lTpl.blockPower;
        if (p.buffs.shieldWallTurns > 0) {
          power = Math.round(power * 1.2);
        }
        p.buffs.blocking = power;
        addLog(state, 'Nostat kilven (' + lItem.name + ') torjuntaan (+' + power + ' torjunta).', 'combat');
        events.push({ type: 'block', power: power });
        acted = true;
      }
    }

    // Right hand action
    if (rightAction === 'attack') {
      if (resolveMeleeStrike(state, enemy, 'rightHand', bodyPart, rightAttackType, events)) {
        acted = true;
      }
    } else if (rightAction === 'spell' && rightSpellId) {
      if (resolveSpellCast(state, enemy, rightSpellId, events)) {
        acted = true;
      }
    }

    // Left hand offensive action (only if enemy still alive)
    if (enemy.hp > 0) {
      if (leftAction === 'attack') {
        if (resolveMeleeStrike(state, enemy, 'leftHand', bodyPart, leftAttackType, events)) {
          acted = true;
        }
      } else if (leftAction === 'spell' && leftSpellId) {
        if (resolveSpellCast(state, enemy, leftSpellId, events)) {
          acted = true;
        }
      }
    }

    if (!acted) {
      return { ok: false, msg: 'Yhtään toimintoa ei voitu suorittaa.', events: events };
    }

    var turnResult = advanceTurn(state);
    return {
      ok: true,
      enemyDied: enemy.hp <= 0,
      events: events,
      turnResult: turnResult
    };
  }

  function useTalentOrRacial(state, skillId) {
    if (!state || !state.player || state.player.dead) {
      return { ok: false, msg: 'Hahmosi on kuollut.' };
    }
    var p = state.player;
    var cd = p.cooldowns[skillId] || 0;
    if (cd > 0) {
      return { ok: false, msg: 'Kyky on palautumassa (' + cd + ' vuoroa).' };
    }

    // Class talents
    var talent = DF.TALENTS[skillId];
    if (!talent) return { ok: false, msg: 'Tuntematon kyky.' };
    var rank = p.talents[skillId] || 0;
    if (rank <= 0) return { ok: false, msg: 'Et ole vielä oppinut kykyä ' + talent.name + '.' };
    if (p.mana < (talent.manaCost || 0)) return { ok: false, msg: 'Ei tarpeeksi manaa.' };

    if (skillId === 'power_strike') {
      p.buffs.powerStrikeReady = true;
      p.cooldowns[skillId] = talent.cooldown + 1;
      addLog(state, 'Valmistelet Murskaavan Iskun! Seuraava lähitaisteluisku murskaa ja haavoittaa varmasti.', 'combat');
      return { ok: true, turnResult: advanceTurn(state) };
    }

    if (skillId === 'shield_wall') {
      p.buffs.shieldWallTurns = 3;
      p.cooldowns[skillId] = talent.cooldown + 1;
      var bonusArmor = 6 + 3 * (rank - 1);
      addLog(state, 'Kilpimuuri! (+' + bonusArmor + ' panssaria ja +20% torjunta 3 vuoroksi)', 'combat');
      return { ok: true, turnResult: advanceTurn(state) };
    }

    if (skillId === 'arcane_mend') {
      p.mana -= talent.manaCost;
      var healAmt = 24 + 10 * (rank - 1);
      var before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      p.buffs.lightTurns = Math.max(p.buffs.lightTurns, 5);
      p.lightBuffTurns = p.buffs.lightTurns;
      p.cooldowns[skillId] = talent.cooldown + 1;
      addLog(
        state,
        'Parantava Valo! Parannut +' + (p.hp - before) + ' HP ja valo karkottaa pimeyden 4 vuoroksi.',
        'magic'
      );
      return { ok: true, turnResult: advanceTurn(state) };
    }

    return { ok: false, msg: 'Kykyä ' + talent.name + ' ei voi aktivoida suoraan.' };
  }

  function upgradeTalent(state, talentId) {
    if (!state || !state.player) return { ok: false, msg: 'Ei pelitilaa.' };
    var p = state.player;
    var talent = DF.TALENTS[talentId];
    if (!talent) return { ok: false, msg: 'Tuntematon taito.' };
    if (talent.classId !== p.classId) return { ok: false, msg: 'Tämä taito kuuluu toiselle luokalle.' };
    if (p.talentPoints <= 0) return { ok: false, msg: 'Ei käytettävissä olevia taitopisteitä.' };

    var cur = p.talents[talentId] || 0;
    if (cur >= talent.maxRank) return { ok: false, msg: talent.name + ' on jo maksimitasolla.' };

    p.talents[talentId] = cur + 1;
    p.talentPoints -= 1;
    addLog(state, 'Paransit taidon: ' + talent.name + ' (Taso ' + p.talents[talentId] + '/' + talent.maxRank + ').', 'system');
    return { ok: true, newRank: p.talents[talentId] };
  }

  function isInCombat(state) {
    if (!state || !state.dungeon || !state.dungeon.enemies) return false;
    var enemies = state.dungeon.enemies;
    for (var i = 0; i < enemies.length; i++) {
      if (enemies[i] && enemies[i].hp > 0 && enemies[i].alerted) {
        return true;
      }
    }
    return false;
  }

  function tryMove(state, dx, dy) {
    if (!state || !state.player || state.player.dead) {
      return { ok: false, moved: false, onStairs: false };
    }

    var p = state.player;
    // Prevent card-then-walk exploit in combat: after playing cards, player must end turn [Space]
    if (p.playedCardThisTurn && isInCombat(state)) {
      addLog(state, 'Et voi liikkua pelattuasi kortteja taistelussa! Lopeta vuoro [Space].', 'info');
      return { ok: false, moved: false, onStairs: false, blockedBy: 'played_card' };
    }

    var nx = p.x + dx;
    var ny = p.y + dy;

    var blockedDoor = DF.Dungeon.getClosedDoorAt && DF.Dungeon.getClosedDoorAt(state.dungeon, nx, ny);
    if (blockedDoor) {
      var doorLabel = blockedDoor.kind === 'wood' ? 'Ovi' : 'Aarrekammion ovi';
      addLog(state, doorLabel + ' on kiinni — avaa se [F]:llä tai klikkaamalla!', 'info');
      return { ok: false, moved: false, onStairs: false, blockedBy: 'door', door: blockedDoor };
    }

    if (!DF.Dungeon.isWalkable(state.dungeon, nx, ny)) {
      return { ok: false, moved: false, onStairs: false, blockedBy: 'wall' };
    }

    var enemy = DF.Dungeon.getEnemyAt(state.dungeon, nx, ny);
    if (enemy) {
      return { ok: false, moved: false, onStairs: false, blockedBy: 'enemy', enemy: enemy };
    }

    var prevX = p.x;
    var prevY = p.y;
    p.x = nx;
    p.y = ny;

    if (!state.dungeon.visited) state.dungeon.visited = {};
    state.dungeon.visited[nx + ',' + ny] = true;

    var onStairs = state.dungeon.grid[ny][nx] === DF.TILE.STAIRS;
    if (onStairs) {
      addLog(state, 'Seisot alaspäin vievien portaiden äärellä. Laskeutuminen on yksisuuntainen!', 'system');
    }

    var turnResult = advanceTurn(state, { prevX: prevX, prevY: prevY, isMove: true });
    return {
      ok: true,
      moved: true,
      onStairs: onStairs,
      turnResult: turnResult
    };
  }

  function descendStairs(state) {
    if (!state || !state.player || state.player.dead) {
      return { ok: false, msg: 'Hahmosi on kuollut.' };
    }
    var p = state.player;
    var d = state.dungeon;
    var dist = DF.Dungeon.tileDist(p.x, p.y, d.stairs.x, d.stairs.y);
    if (dist > 1) {
      return { ok: false, msg: 'Mene portaiden luo laskeutuaksesi.' };
    }

    // Seal stairs while a Boss is still alive on this floor!
    if (d.enemies) {
      for (var bi = 0; bi < d.enemies.length; bi++) {
        if (d.enemies[bi] && d.enemies[bi].isBoss && d.enemies[bi].hp > 0) {
          var sealMsg = d.enemies[bi].name + ' sinetöi portaat — kukista pomo ensin!';
          addLog(state, sealMsg, 'danger');
          return { ok: false, msg: sealMsg };
        }
      }
    }

    var nextDepth = d.depth + 1;
    state.dungeon = DF.Dungeon.generate(nextDepth, getAllowedWeaponCategories(state));
    p.x = state.dungeon.startPos.x;
    p.y = state.dungeon.startPos.y;
    p.dir = state.dungeon.startDir;
    p.peekDir = 0;
    p.block = 0;
    p.playedCardThisTurn = false;
    p.mana = p.maxMana;

    if (DF.Deck && state.dungeon.enemies) {
      for (var ei = 0; ei < state.dungeon.enemies.length; ei++) {
        state.dungeon.enemies[ei].block = 0;
        DF.Deck.rollEnemyIntent(state.dungeon.enemies[ei]);
      }
      if (state.deck) {
        DF.Deck.endTurnCycle(state.deck);
      }
    }

    var descendMsg = state.dungeon.isBossFloor
      ? ('Laskeudut kerrokseen ' + nextDepth + '. Kaukaa käytävistä kaikuu syvä härän karjahdus — Kryptan Minotauri vaeltaa tässä kerroksessa!')
      : (state.dungeon.theme === 'academy'
        ? ('Astut kerrokseen ' + nextDepth + ' — Pimeä Akatemia! Korkeat kirjahyllyt, tumma marmori ja kyntteliköt kohoavat edessäsi.')
        : ('Laskeudut kivisiä portaita syvemmälle kerrokseen ' + nextDepth + '. Kiviovi sulkeutuu takanasi – paluuta ylös ei ole!'));
    addLog(
      state,
      descendMsg,
      state.dungeon.isBossFloor ? 'danger' : (state.dungeon.theme === 'academy' ? 'magic' : 'system')
    );

    return { ok: true, depth: nextDepth };
  }

  // ===================== SLAY-THE-SPIRE DECKBUILDING CARD PLAY =====================
  function findBestEnemyInRange(state, range) {
    if (!state || !state.dungeon || !state.player || range <= 0) return null;
    var p = state.player;
    var d = state.dungeon;
    var look = DF.getPlayerLookInfo ? DF.getPlayerLookInfo(p) : DF.DIRS[p.dir];
    var lookFx = Math.cos(look.angle);
    var lookFy = Math.sin(look.angle);
    var best = null;
    var bestScore = 9999;

    for (var i = 0; i < d.enemies.length; i++) {
      var e = d.enemies[i];
      if (!e || e.hp <= 0) continue;
      // Strictly 4-way orthogonal combat
      if (e.x !== p.x && e.y !== p.y) continue;
      var dist = DF.Dungeon.tileDist(p.x, p.y, e.x, e.y);
      if (dist > range) continue;
      if (e.invisibleBeyond > 0 && dist > e.invisibleBeyond) continue;
      if (!DF.Dungeon.hasLineOfSight(d, p.x, p.y, e.x, e.y)) continue;

      // Strongly prefer an enemy in the direction the player is looking
      var dx = (e.x - p.x) / Math.max(1, dist);
      var dy = (e.y - p.y) / Math.max(1, dist);
      var dot = dx * lookFx + dy * lookFy;
      var score = dist * 10 - dot * 6;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  function countEnemyWounds(enemy) {
    if (!enemy || !enemy.wounds) return 0;
    var count = 0;
    if (enemy.wounds.bleeding > 0) count++;
    if (enemy.wounds.stunned > 0) count++;
    if (enemy.wounds.crippled_legs > 0) count++;
    if (enemy.wounds.crippled_arms > 0) count++;
    return count;
  }

  function playCard(state, cardUid, explicitTarget) {
    if (!state || !state.player || state.player.dead || !state.deck || !DF.Deck) {
      return { ok: false, msg: 'Korttia ei voi pelata.', events: [] };
    }

    var p = state.player;
    var inv = state.inventory;
    var deck = state.deck;
    var handIdx = -1;
    for (var i = 0; i < deck.hand.length; i++) {
      if (deck.hand[i].uid === cardUid) {
        handIdx = i;
        break;
      }
    }
    if (handIdx === -1) {
      return { ok: false, msg: 'Kortti ei ole kädessäsi.', events: [] };
    }

    var cardInst = deck.hand[handIdx];
    var cs = DF.Deck.getCardStats(state, cardInst);
    if (!cs) return { ok: false, msg: 'Tuntematon kortti.', events: [] };

    // 1. Check equipment requirement
    if (!cs.reqStatus.ok) {
      var reqMsg = cs.reqStatus.broken
        ? ('Kortti "' + cs.name + '" vaatii ehjän varusteen (' + cs.reqStatus.label + ') – nykyinen on rikki!')
        : ('Kortti "' + cs.name + '" vaatii käteen: ' + cs.reqStatus.label + '!');
      addLog(state, reqMsg, 'info');
      return { ok: false, msg: reqMsg, events: [] };
    }

    // 2. Check Mana cost (bypassed in Dev God Mode)
    if (!p.godMode && p.mana < cs.manaCost) {
      var mMsg = 'Liian vähän manaa korttiin "' + cs.name + '" (vaatii ' + cs.manaCost + ', sinulla ' + Math.floor(p.mana) + ').';
      addLog(state, mMsg, 'info');
      return { ok: false, msg: mMsg, events: [] };
    }

    // 3. Resolve target if offensive card
    var target = null;
    if (cs.range > 0) {
      if (explicitTarget && explicitTarget.hp > 0) {
        var eDist = DF.Dungeon.tileDist(p.x, p.y, explicitTarget.x, explicitTarget.y);
        var eOrtho = (p.x === explicitTarget.x || p.y === explicitTarget.y);
        var eLos = DF.Dungeon.hasLineOfSight(state.dungeon, p.x, p.y, explicitTarget.x, explicitTarget.y);
        var isHiddenGhost = explicitTarget.invisibleBeyond > 0 && eDist > explicitTarget.invisibleBeyond;
        if (!isHiddenGhost && eOrtho && eDist <= cs.range && eLos) {
          target = explicitTarget;
        } else {
          var tMsg = isHiddenGhost
            ? (explicitTarget.name + ' on näkymätön yli ' + explicitTarget.invisibleBeyond + ' ruudun päässä!')
            : (!eOrtho
              ? (explicitTarget.name + ' on vinottain – hyökätä voi vain suorassa linjassa!')
              : (eDist > cs.range
                ? (explicitTarget.name + ' on liian kaukana (etäisyys ' + eDist + ', kortin kantama ' + cs.range + ').')
                : 'Ei näköyhteyttä kohteeseen!'));
          addLog(state, tMsg, 'info');
          return { ok: false, msg: tMsg, events: [] };
        }
      } else {
        target = findBestEnemyInRange(state, cs.range);
        if (!target) {
          var nMsg = 'Ei vihollista kantaman (' + cs.range + ' ruutua) sisällä kortille "' + cs.name + '"!';
          addLog(state, nMsg, 'info');
          return { ok: false, msg: nMsg, events: [] };
        }
      }
    }

    // --- EXECUTE CARD! ---
    var events = [];
    var magic = DF.Inventory.getMagicSummary(inv);
    var playerBlockAtStart = (p.block || 0) + (p.buffs.blocking || 0);
    var playerHadBlock = playerBlockAtStart > 0;
    var targetDistAtStart = target ? DF.Dungeon.tileDist(p.x, p.y, target.x, target.y) : 0;
    var isLit = getPlayerLightRadius(state) >= 5.5;
    var targetWoundsBefore = (target && target.wounds) ? {
      bleeding: target.wounds.bleeding || 0,
      stunned: target.wounds.stunned || 0,
      crippled_legs: target.wounds.crippled_legs || 0,
      crippled_arms: target.wounds.crippled_arms || 0
    } : {};
    var targetWoundMatched = !!(cs.ifTargetWound && target && targetWoundsBefore[cs.ifTargetWound.wound] > 0);

    if (!p.godMode) {
      p.mana = Math.max(0, p.mana - cs.manaCost);
    }
    if (cs.selfDmg > 0 && !p.godMode) {
      p.hp = Math.max(1, p.hp - cs.selfDmg);
      addLog(state, cs.name + ' repii elinvoimaasi (-' + cs.selfDmg + ' HP).', 'danger');
    }

    // Remove played card from hand -> discardPile (hand refills back to 5 at end of turn!)
    deck.hand.splice(handIdx, 1);
    deck.discardPile.push(cardInst);
    p.playedCardThisTurn = true;

    if (cs.gainMana > 0) {
      p.mana = Math.min(p.maxMana, p.mana + cs.gainMana);
      addLog(state, cs.name + ': +' + cs.gainMana + ' Manaa!', 'magic');
    }

    if (cs.block > 0) {
      if (p.buffs.blockBoost) p.buffs.blockBoost = false;
      p.block = (p.block || 0) + cs.block;
      addLog(state, cs.name + ': +' + cs.block + ' Torjuntaa (yht. ' + p.block + ').', 'combat');
      events.push({ type: 'block', amount: cs.block });
    }

    if (cs.nextBlockBoost) {
      p.buffs.blockBoost = true;
      addLog(state, cs.name + ': seuraava Torjunta-korttisi antaa +50% Torjuntaa!', 'combat');
    }

    if (cs.manaPerBlock && cs.manaPerBlock.per > 0) {
      var blkMana = Math.floor(playerBlockAtStart / cs.manaPerBlock.per);
      if (cs.manaPerBlock.max > 0) blkMana = Math.min(cs.manaPerBlock.max, blkMana);
      if (blkMana > 0) {
        p.mana = Math.min(p.maxMana, p.mana + blkMana);
        addLog(state, cs.name + ': ' + playerBlockAtStart + ' Torjuntaa → +' + blkMana + ' Manaa!', 'magic');
      } else {
        addLog(state, cs.name + ': ei tarpeeksi Torjuntaa manabonukseen.', 'info');
      }
    }

    if (cs.ifHasBlock && playerHadBlock && cs.ifHasBlock.gainMana > 0) {
      p.mana = Math.min(p.maxMana, p.mana + cs.ifHasBlock.gainMana);
      addLog(state, cs.name + ': Torjunta aktivoi +' + cs.ifHasBlock.gainMana + ' Manaa!', 'magic');
    }

    if (cs.ifMinDist && target && targetDistAtStart >= cs.ifMinDist.dist && cs.ifMinDist.gainMana > 0) {
      target.alerted = true;
      p.mana = Math.min(p.maxMana, p.mana + cs.ifMinDist.gainMana);
      addLog(state, cs.name + ': etäisyys ' + targetDistAtStart + ' → +' + cs.ifMinDist.gainMana + ' Manaa!', 'magic');
    }

    if (targetWoundMatched && cs.ifTargetWound.block > 0) {
      p.block = (p.block || 0) + cs.ifTargetWound.block;
      addLog(state, cs.name + ': haava-ehto antaa +' + cs.ifTargetWound.block + ' Torjuntaa!', 'combat');
      events.push({ type: 'block', amount: cs.ifTargetWound.block });
    }

    if (cs.thorns > 0) {
      p.buffs.thorns = (p.buffs.thorns || 0) + cs.thorns;
      addLog(state, cs.name + ': Vastaisku aktivoitu (' + cs.thorns + ' vahinkoa hyökkääjälle).', 'combat');
    }

    if (cs.heal > 0) {
      var prevHp = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + cs.heal);
      addLog(state, cs.name + ': Parannut +' + (p.hp - prevHp) + ' HP!', 'magic');
      events.push({ type: 'heal', amount: p.hp - prevHp });
    }

    if (cs.lightTurns > 0) {
      p.buffs.lightTurns = Math.max(p.buffs.lightTurns || 0, cs.lightTurns + 1);
      p.lightBuffTurns = p.buffs.lightTurns;
      addLog(state, 'Taikavalo karkottaa pimeyden ' + cs.lightTurns + ' vuoroksi!', 'magic');
    }

    if (cs.spellBoost) {
      p.buffs.spellBoost = true;
      addLog(state, 'Seuraava loitsukorttisi tekee +50% vahinkoa!', 'magic');
    }

    if (cs.nextDmgBoost) {
      p.buffs.battleCry = true;
      addLog(state, cs.name + ': seuraava hyökkäys tai loitsu tekee +50% vahinkoa!', 'combat');
      events.push({ type: 'battle_cry' });
    }

    if (cs.repairAll > 0) {
      var repCnt = DF.Inventory.repairAllGear(inv, cs.repairAll);
      addLog(state, cs.name + ': korjasit ' + repCnt + ' varustetta (+' + cs.repairAll + ' kuntoa).', 'loot');
      events.push({ type: 'repair', count: repCnt });
    }

    // Dash forward toward enemy before melee strike (e.g., Syöksy)
    if (cs.dashToEnemy && target && target.hp > 0) {
      var curDist = DF.Dungeon.tileDist(p.x, p.y, target.x, target.y);
      if (curDist > 1) {
        var ddx = target.x > p.x ? 1 : (target.x < p.x ? -1 : 0);
        var ddy = target.y > p.y ? 1 : (target.y < p.y ? -1 : 0);
        var dashCandidates = [];
        if (ddx !== 0 && ddy !== 0) {
          dashCandidates.push([p.x + ddx, p.y + ddy]);
          dashCandidates.push([p.x + ddx, p.y]);
          dashCandidates.push([p.x, p.y + ddy]);
        } else {
          dashCandidates.push([p.x + ddx, p.y + ddy]);
        }
        var dashed = false;
        for (var dc = 0; dc < dashCandidates.length; dc++) {
          var cx = dashCandidates[dc][0];
          var cy = dashCandidates[dc][1];
          if (cx === target.x && cy === target.y) continue;
          if (!DF.Dungeon.isWalkable(state.dungeon, cx, cy)) continue;
          if (DF.Dungeon.getEnemyAt(state.dungeon, cx, cy)) continue;
          p.x = cx;
          p.y = cy;
          if (!state.dungeon.visited) state.dungeon.visited = {};
          state.dungeon.visited[cx + ',' + cy] = true;
          dashed = true;
          break;
        }
        if (dashed) {
          addLog(state, cs.name + ': syöksyt kiinni kohteeseen ' + target.name + '!', 'combat');
          events.push({ type: 'player_dash', toX: p.x, toY: p.y });
        }
      }
    }

    // Offensive hits
    var targetWoundCount = countEnemyWounds(target);
    var targetHadDebuff = targetWoundCount > 0;

    if (cs.manaPerWound > 0 && target) {
      target.alerted = true;
      var woundMana = targetWoundCount * cs.manaPerWound;
      if (woundMana > 0) {
        p.mana = Math.min(p.maxMana, p.mana + woundMana);
        addLog(state, cs.name + ': ' + targetWoundCount + ' haavaa → +' + woundMana + ' Manaa!', 'magic');
      } else {
        addLog(state, cs.name + ': kohteella ei ole haavoja (+0 Manaa).', 'info');
      }
    }

    if (cs.dmgFromBlock && cs.dmg <= 0 && target) {
      target.alerted = true;
      addLog(state, cs.name + ' → ' + target.name + ': 0 vahinkoa (sinulla ei ole Torjuntaa)!', 'info');
    } else if (cs.dmg > 0 && target) {
      target.alerted = true;
      if (cs.type === 'spell') p.buffs.spellBoost = false;
      if (cs.type === 'attack') p.buffs.powerStrikeReady = false;
      if (cs.type === 'attack' || cs.type === 'spell') p.buffs.battleCry = false;

      var baseCrit = 0.08 + (magic.critBonus || 0) + ((magic.counts.bone_dice || 0) * 0.15);
      var critChance = Math.min(0.95, baseCrit * (cs.critMult || 1.0));
      var totalHits = cs.hits + (cs.bonusHitsPerWound > 0 ? targetWoundCount * cs.bonusHitsPerWound : 0);

      for (var h = 0; h < totalHits; h++) {
        if (target.hp <= 0) break;
        p.attackCounter += 1;

        var raw = cs.dmg;
        if (cs.bleedBonus > 0 && target.wounds.bleeding > 0) {
          raw += cs.bleedBonus;
        }
        if (cs.debuffBonus > 0 && targetHadDebuff) {
          raw += cs.debuffBonus;
        }
        if (cs.dmgPerWound > 0 && targetWoundCount > 0) {
          raw += targetWoundCount * cs.dmgPerWound;
        }
        if (cs.ifLitBonusDmg > 0 && isLit) {
          raw += cs.ifLitBonusDmg;
        }
        if (cs.thornsDmgMult > 0 && (p.buffs.thorns || 0) > 0) {
          raw += (p.buffs.thorns || 0) * cs.thornsDmgMult;
        }
        if (cs.ifHasBlock && playerHadBlock && cs.ifHasBlock.bonusDmg > 0) {
          raw += cs.ifHasBlock.bonusDmg;
        }
        if (cs.ifMinDist && targetDistAtStart >= cs.ifMinDist.dist && cs.ifMinDist.bonusDmg > 0) {
          raw += cs.ifMinDist.bonusDmg;
        }
        if (targetWoundMatched && cs.ifTargetWound.bonusDmg > 0) {
          raw += cs.ifTargetWound.bonusDmg;
        }
        if (cs.lowHpBonus > 0 && p.hp <= p.maxHp * 0.5) {
          raw += cs.lowHpBonus;
        }
        var isCrit = Math.random() < critChance;
        if (isCrit) raw = Math.round(raw * 1.5);

        // Ethereal Ghost halves non-piercing physical attacks (spells & pierceArmor deal full damage!)
        var ghostResisted = false;
        if (target.physicalResist > 0 && cs.type !== 'spell' && !cs.pierceArmor) {
          raw = Math.max(1, Math.round(raw * (1 - target.physicalResist)));
          ghostResisted = true;
        }

        // Armor reduction (ignored by spells and pierceArmor)
        var armorMit = (cs.type === 'spell' || cs.pierceArmor) ? 0 : Math.floor((target.armor || 0) * 0.5);
        var dmgAfterArmor = Math.max(1, raw - armorMit);

        // Enemy block absorption
        var absorbed = 0;
        if (target.block > 0) {
          absorbed = Math.min(target.block, dmgAfterArmor);
          target.block -= absorbed;
          dmgAfterArmor -= absorbed;
        }

        target.hp = Math.max(0, target.hp - dmgAfterArmor);
        target.hurtTimer = 1.0;

        var msg = (isCrit ? 'KRIITTINEN! ' : '') + cs.name + ' → ' + target.name + ': ' + dmgAfterArmor + ' vahinkoa' +
          (ghostResisted ? ' (aavemainen ½)' : '') +
          (absorbed > 0 ? ' (' + absorbed + ' torjuttu)' : '') + '!';
        addLog(state, msg, cs.type === 'spell' ? 'magic' : 'combat');
        events.push({ type: 'card_hit', cardId: cs.cardId, damageType: cs.damageType, dmg: dmgAfterArmor, crit: isCrit });

        // Luunopat relic: crit restores +5 Mana per relic (keeps hand strictly at 5 cards!)
        if (isCrit && (magic.counts.bone_dice || 0) > 0) {
          var diceN = magic.counts.bone_dice;
          p.mana = Math.min(p.maxMana, p.mana + 5 * diceN);
          addLog(state, 'Luunopat! Kriittinen palauttaa +' + (5 * diceN) + ' Manaa!', 'magic');
        }

        // Ember Eye relic: every 3rd attack/spell explodes in fire!
        triggerEmberEye(state, target, magic, events);
      }

      // Equipment durability wear on used weapon/torch
      if (cs.weaponItem && cs.weaponItem.maxDurability) {
        var wasOk = cs.weaponItem.durability > 0;
        applyProbabilisticWear(cs.weaponItem, 1, magic.wearReduction);
        if (wasOk && cs.weaponItem.durability <= 0) {
          addLog(state, 'VAROITUS: ' + cs.weaponItem.name + ' hajosi! Sen erikoiskortit ovat lukossa kunnes korjaat sen.', 'danger');
        }
      }

      if (target.hp <= 0) {
        handleEnemyDeath(state, target, events);
      } else {
        checkBossPhaseTransition(state, target, events);
      }
    }

    // Apply card status / wounds (works for both damage cards, 0-damage debuff cards, and conditional ifHasBlock inflict!)
    var mergedInflict = null;
    if (cs.inflict) {
      mergedInflict = {};
      var baseWKeys = Object.keys(cs.inflict);
      for (var bwk = 0; bwk < baseWKeys.length; bwk++) {
        mergedInflict[baseWKeys[bwk]] = cs.inflict[baseWKeys[bwk]];
      }
    }
    if (cs.ifHasBlock && playerHadBlock && cs.ifHasBlock.inflict) {
      if (!mergedInflict) mergedInflict = {};
      var condWKeys = Object.keys(cs.ifHasBlock.inflict);
      for (var cwk = 0; cwk < condWKeys.length; cwk++) {
        var cwId = condWKeys[cwk];
        mergedInflict[cwId] = Math.max(mergedInflict[cwId] || 0, cs.ifHasBlock.inflict[cwId]);
      }
    }
    if (cs.ifMinBlock && playerBlockAtStart >= cs.ifMinBlock.min && cs.ifMinBlock.inflict) {
      if (!mergedInflict) mergedInflict = {};
      var mbKeys = Object.keys(cs.ifMinBlock.inflict);
      for (var mbk = 0; mbk < mbKeys.length; mbk++) {
        var mbId = mbKeys[mbk];
        mergedInflict[mbId] = Math.max(mergedInflict[mbId] || 0, cs.ifMinBlock.inflict[mbId]);
      }
    }
    if (targetWoundMatched && cs.ifTargetWound.inflict) {
      if (!mergedInflict) mergedInflict = {};
      var twKeys = Object.keys(cs.ifTargetWound.inflict);
      for (var twk = 0; twk < twKeys.length; twk++) {
        var twId = twKeys[twk];
        mergedInflict[twId] = Math.max(mergedInflict[twId] || 0, cs.ifTargetWound.inflict[twId]);
      }
    }

    if (target && target.hp > 0 && mergedInflict) {
      target.alerted = true;
      var hadCrippledArms = !!(target.wounds && target.wounds.crippled_arms > 0);
      var appliedAny = false;
      var wKeys = Object.keys(mergedInflict);
      for (var wk = 0; wk < wKeys.length; wk++) {
        var wId = wKeys[wk];
        var dur = mergedInflict[wId];
        target.wounds[wId] = Math.max(target.wounds[wId] || 0, dur);
        appliedAny = true;
      }
      if (appliedAny) {
        if (cs.dmg <= 0) target.hurtTimer = 0.45;
        if (mergedInflict.stunned) {
          var brokeCharge = !!(target.charged || (target.chargeProgress || 0) > 0);
          target.charged = false;
          target.chargeProgress = 0;
          target.chargeDirX = 0;
          target.chargeDirY = 0;
          if (target.bullChargeInterval > 0) target.chargeCounter = 0;
          target.intent = { type: 'stunned', dmg: 0, block: 0, label: 'TAINNOKSISSA' };
          addLog(
            state,
            brokeCharge
              ? (target.name + ' on TAINNOKSISSA — rynnäkkö/lataus katkesi!')
              : (target.name + ' on TAINNOKSISSA!'),
            'combat'
          );
        }
        if (mergedInflict.bleeding) addLog(state, target.name + ' vuotaa verta / palaa!', 'combat');
        if (mergedInflict.crippled_legs) addLog(state, target.name + ' on RAMPA (liikkuu hitaammin)!', 'combat');
        if (mergedInflict.crippled_arms) {
          addLog(state, target.name + ' on heikentynyt (-40% iskuvahinko)!', 'combat');
          if (!hadCrippledArms && target.intent && target.intent.dmg > 0) {
            target.intent.dmg = Math.max(1, Math.round(target.intent.dmg * 0.6));
            var atkWord = (target.attackRange || 1) > 1 ? 'AMPUU ' : 'HYÖKKÄÄ ';
            if (target.intent.type === 'bull_rush') {
              target.intent.label = 'RYNNÄKKÖ ' + target.intent.dmg + '!!';
            } else if (target.intent.type === 'heavy') {
              target.intent.label = 'RAJU ISKU ' + target.intent.dmg + '!';
            } else if (target.intent.type === 'rend') {
              target.intent.label = 'ISKU ' + target.intent.dmg + ' + SUOJA ' + (target.intent.block || 4);
            } else {
              target.intent.label = atkWord + target.intent.dmg;
            }
          }
        }
        triggerBloodChalice(state, magic, events);
      }
    }

    // Player step-back effect (strictly 4-way orthogonal!)
    if (cs.stepBack > 0 && target) {
      var bdx = p.x > target.x ? 1 : (p.x < target.x ? -1 : 0);
      var bdy = p.y > target.y ? 1 : (p.y < target.y ? -1 : 0);
      var backDir = DF.DIRS[(p.dir + 2) % 4];
      var backCandidates = [];
      if (bdx !== 0 && bdy !== 0) {
        backCandidates.push([p.x + bdx, p.y]);
        backCandidates.push([p.x, p.y + bdy]);
      } else if (bdx !== 0 || bdy !== 0) {
        backCandidates.push([p.x + bdx, p.y + bdy]);
      }
      if (backDir) {
        backCandidates.push([p.x + backDir.dx, p.y + backDir.dy]);
      }

      var stepped = false;
      var origDist = DF.Dungeon.tileDist(p.x, p.y, target.x, target.y);
      for (var bc = 0; bc < backCandidates.length; bc++) {
        var bx = backCandidates[bc][0];
        var by = backCandidates[bc][1];
        if (!DF.Dungeon.isWalkable(state.dungeon, bx, by)) continue;
        if (DF.Dungeon.getEnemyAt(state.dungeon, bx, by)) continue;
        if (DF.Dungeon.tileDist(bx, by, target.x, target.y) < origDist) continue;
        p.x = bx;
        p.y = by;
        if (!state.dungeon.visited) state.dungeon.visited = {};
        state.dungeon.visited[bx + ',' + by] = true;
        stepped = true;
        break;
      }
      if (stepped) {
        addLog(state, cs.name + ': hyppäät 1 ruudun taaksepäin!', 'combat');
        events.push({ type: 'player_step_back', toX: p.x, toY: p.y });
      } else {
        addLog(state, cs.name + ': seinä estää perääntymisen!', 'info');
      }
    }

    // Pushback effect (pushToDist or pushSteps + optional wallSlam damage/inflict!)
    if ((cs.pushToDist > 0 || cs.pushSteps > 0) && target && target.hp > 0) {
      target.alerted = true;
      var diffX = target.x - p.x;
      var diffY = target.y - p.y;
      var pdx = 0;
      var pdy = 0;
      if (Math.abs(diffX) >= Math.abs(diffY) && diffX !== 0) {
        pdx = diffX > 0 ? 1 : -1;
      } else if (diffY !== 0) {
        pdy = diffY > 0 ? 1 : -1;
      }

      var pushedSteps = 0;
      var hitWall = false;
      var maxSteps = cs.pushSteps > 0 ? cs.pushSteps : 6;
      while (pushedSteps < maxSteps) {
        if (cs.pushToDist > 0 && cs.pushSteps <= 0 && DF.Dungeon.tileDist(p.x, p.y, target.x, target.y) >= cs.pushToDist) {
          break;
        }
        var nx = target.x + pdx;
        var ny = target.y + pdy;
        if (!DF.Dungeon.isWalkable(state.dungeon, nx, ny) || DF.Dungeon.getEnemyAt(state.dungeon, nx, ny)) {
          hitWall = true;
          break;
        }
        target.x = nx;
        target.y = ny;
        pushedSteps++;
      }

      target.hurtTimer = 0.55;
      if (pushedSteps > 0) {
        var newDist = DF.Dungeon.tileDist(p.x, p.y, target.x, target.y);
        addLog(state, cs.name + ' sysää kohteen ' + target.name + ' ' + newDist + ' ruudun päähän!', 'combat');
        events.push({ type: 'push', enemyId: target.id, steps: pushedSteps });
      }
      if (hitWall && cs.wallSlam && target.hp > 0) {
        var slamDmg = cs.wallSlam.dmg || 0;
        if (slamDmg > 0) {
          var slamAbs = 0;
          if (target.block > 0) {
            slamAbs = Math.min(target.block, slamDmg);
            target.block -= slamAbs;
            slamDmg -= slamAbs;
          }
          target.hp = Math.max(0, target.hp - slamDmg);
          target.hurtTimer = 1.0;
          addLog(state, 'SEINÄTÖRMÄYS! ' + target.name + ' iskeytyy seinään: ' + slamDmg + ' vahinkoa!', 'combat');
          events.push({ type: 'card_hit', cardId: cs.cardId, damageType: 'physical', dmg: slamDmg, crit: false });
          if (target.hp <= 0) {
            handleEnemyDeath(state, target, events);
          } else {
            checkBossPhaseTransition(state, target, events);
          }
        }
        if (target.hp > 0 && cs.wallSlam.inflict) {
          var wsKeys = Object.keys(cs.wallSlam.inflict);
          for (var wsk = 0; wsk < wsKeys.length; wsk++) {
            var wsId = wsKeys[wsk];
            target.wounds[wsId] = Math.max(target.wounds[wsId] || 0, cs.wallSlam.inflict[wsId]);
          }
          if (cs.wallSlam.inflict.stunned) {
            var brokeWsCharge = !!(target.charged || (target.chargeProgress || 0) > 0);
            target.charged = false;
            target.chargeProgress = 0;
            target.chargeDirX = 0;
            target.chargeDirY = 0;
            if (target.bullChargeInterval > 0) target.chargeCounter = 0;
            target.intent = { type: 'stunned', dmg: 0, block: 0, label: 'TAINNOKSISSA' };
            addLog(
              state,
              brokeWsCharge
                ? (target.name + ' on TAINNOKSISSA seinätörmäyksestä — rynnäkkö/lataus katkesi!')
                : (target.name + ' on TAINNOKSISSA seinätörmäyksestä!'),
              'combat'
            );
          }
          triggerBloodChalice(state, magic, events);
        }
      } else if (pushedSteps === 0) {
        addLog(state, cs.name + ': seinä estää kohdetta ' + target.name + ' liikkumasta taaksepäin!', 'info');
      }
    }

    // Bonus draw when hitting a debuffed/wounded target (e.g., Armoton Isku!)
    if (cs.debuffDraw > 0 && targetHadDebuff) {
      var dBonus = DF.Deck.drawCards(deck, cs.debuffDraw);
      if (dBonus > 0) {
        addLog(state, cs.name + ': haavoittunut kohde → nostat +' + dBonus + ' kortin!', 'magic');
        events.push({ type: 'bonus_draw', count: dBonus });
      }
    }

    // Draw extra cards if card has draw
    if (cs.draw > 0) {
      var dCnt = DF.Deck.drawCards(deck, cs.draw);
      if (dCnt > 0) {
        addLog(state, 'Nostat +' + dCnt + ' korttia.', 'info');
      }
    }

    return {
      ok: true,
      card: cs,
      target: target,
      enemyDied: !!(target && target.hp <= 0),
      events: events
    };
  }

  function pickDraftCard(state, cardId) {
    if (!state || !state.deck || !state.deck.pendingDraft || !DF.Deck) return false;
    if (state.deck.pendingDraft.indexOf(cardId) === -1) return false;
    DF.Deck.addCardToMaster(state.deck, cardId);
    state.deck.pendingDraft = null;
    addLog(state, 'Lisäsit uuden kortin pakkaasi: ' + DF.CARDS[cardId].name + '!', 'loot');
    return true;
  }

  function skipDraft(state) {
    if (!state || !state.deck) return;
    state.deck.pendingDraft = null;
    addLog(state, 'Ohitit korttivalinnan pitääksesi pakkasi tiukkana.', 'info');
  }

  function upgradeDeckCard(state, uid) {
    if (!state || !state.player || !state.deck || state.player.talentPoints <= 0) return false;
    if (isInCombat(state)) {
      addLog(state, 'Pakkaa ei voi muokata taistelun aikana!', 'info');
      return false;
    }
    if (DF.Deck.upgradeCard(state.deck, uid)) {
      state.player.talentPoints -= 1;
      addLog(state, 'Päivitit kortin (+) pakassasi!', 'magic');
      return true;
    }
    return false;
  }

  function removeDeckCard(state, uid) {
    if (!state || !state.player || !state.deck || state.player.talentPoints <= 0) return false;
    if (isInCombat(state)) {
      addLog(state, 'Pakkaa ei voi muokata taistelun aikana!', 'info');
      return false;
    }
    if (DF.Deck.removeCard(state.deck, uid)) {
      state.player.talentPoints -= 1;
      addLog(state, 'Poistit kortin pysyvästi pakastasi!', 'system');
      return true;
    }
    return false;
  }

  // Short BFS step so enemies navigate around corners cleanly
  function findNextEnemyStep(dungeon, enemy, targetX, targetY) {
    var w = dungeon.width;
    var h = dungeon.height;
    var startKey = enemy.x + ',' + enemy.y;
    var visited = {};
    visited[startKey] = true;

    var queue = [];
    for (var d = 0; d < DF.DIRS.length; d++) {
      var nx = enemy.x + DF.DIRS[d].dx;
      var ny = enemy.y + DF.DIRS[d].dy;
      if (!DF.Dungeon.isWalkable(dungeon, nx, ny)) continue;
      if (nx === targetX && ny === targetY) return null; // already adjacent
      if (DF.Dungeon.getEnemyAt(dungeon, nx, ny)) continue;

      var k = nx + ',' + ny;
      visited[k] = true;
      queue.push({ x: nx, y: ny, firstX: nx, firstY: ny, steps: 1 });
    }

    var head = 0;
    var bestFallback = null;
    var bestDist = DF.Dungeon.manhattan(enemy.x, enemy.y, targetX, targetY);

    while (head < queue.length) {
      var cur = queue[head++];
      var md = DF.Dungeon.manhattan(cur.x, cur.y, targetX, targetY);
      if (md === 1) {
        return { x: cur.firstX, y: cur.firstY };
      }
      if (cur.steps === 1 && md < bestDist) {
        bestDist = md;
        bestFallback = { x: cur.firstX, y: cur.firstY };
      }
      if (cur.steps >= 14) continue;

      for (var i = 0; i < DF.DIRS.length; i++) {
        var tx = cur.x + DF.DIRS[i].dx;
        var ty = cur.y + DF.DIRS[i].dy;
        var tk = tx + ',' + ty;
        if (visited[tk]) continue;
        if (!DF.Dungeon.isWalkable(dungeon, tx, ty)) continue;
        if (tx === targetX && ty === targetY) {
          return { x: cur.firstX, y: cur.firstY };
        }
        if (DF.Dungeon.getEnemyAt(dungeon, tx, ty)) continue;
        visited[tk] = true;
        queue.push({ x: tx, y: ty, firstX: cur.firstX, firstY: cur.firstY, steps: cur.steps + 1 });
      }
    }

    return bestFallback;
  }

  function advanceTurn(state, opts) {
    if (!state || !state.player || state.player.dead) {
      return { playerDamaged: 0, enemyAttacked: false, events: [] };
    }

    syncDerivedStats(state);

    var p = state.player;
    var inv = state.inventory;
    var dungeon = state.dungeon;
    var race = DF.RACES[p.raceId] || DF.RACES.ihminen;
    var magic = DF.Inventory.getMagicSummary(inv);

    var events = [];
    var playerDamaged = 0;
    var enemyAttacked = false;

    p.turns += 1;

    // 1. Burn held torches (-1 durability per turn when held)
    var handKeys = ['rightHand', 'leftHand'];
    for (var hk = 0; hk < handKeys.length; hk++) {
      var hItem = inv[handKeys[hk]];
      if (!hItem) continue;
      var hTpl = DF.Inventory.getTemplate(hItem);
      if (hTpl && hTpl.category === 'light' && hItem.durability > 0) {
        DF.Inventory.damageDurability(hItem, 1);
        if (hItem.durability === 0) {
          addLog(state, 'Soihtusi sammui! Pimeys laskeutuu ympärillesi.', 'danger');
          events.push({ type: 'torch_out', hand: handKeys[hk] });
        } else if (hItem.durability === 15) {
          addLog(state, 'Soihtusi liekki hiipuu pian (15 vuoroa jäljellä).', 'info');
        }
      }
    }

    // 2. Survival hunger & thirst tick
    var prevHunger = p.hunger;
    var prevThirst = p.thirst;
    p.hunger = Math.max(0, Math.round((p.hunger - 0.55 * race.hungerRate) * 100) / 100);
    p.thirst = Math.max(0, Math.round((p.thirst - 0.75 * race.thirstRate) * 100) / 100);

    if (prevHunger > 25 && p.hunger <= 25) {
      addLog(state, 'Vatsasi kurnii – sinulla on kova nälkä.', 'danger');
    } else if (prevHunger > 10 && p.hunger <= 10) {
      addLog(state, 'Olet nääntymäisilläsi nälkään! Syö heti!', 'danger');
    }
    if (prevThirst > 25 && p.thirst <= 25) {
      addLog(state, 'Kurkkusi on rutikuiva – tarvitset vettä.', 'danger');
    } else if (prevThirst > 10 && p.thirst <= 10) {
      addLog(state, 'Nestehukka uhkaa! Juo vettä välittömästi!', 'danger');
    }

    var starving = p.hunger <= 0;
    var dehydrated = p.thirst <= 0;

    // 2a. Tick down active Mana Curse BEFORE mana refills for the upcoming turn
    // so a 3-turn curse grants exactly 3 player turns at reduced maxMana!
    if ((p.buffs.manaCurseTurns || 0) > 0) {
      p.buffs.manaCurseTurns -= 1;
      if (p.buffs.manaCurseTurns <= 0) {
        p.buffs.manaCurseTurns = 0;
        p.buffs.manaCurseAmount = 0;
        syncDerivedStats(state);
        addLog(state, 'Manakirous hälvenee — maksimimanasi palautuu normaaliksi!', 'magic');
      } else {
        syncDerivedStats(state);
      }
    }

    if (starving || dehydrated) {
      var survivalDmg = (starving ? 2 : 0) + (dehydrated ? 2 : 0);
      p.hp = Math.max(0, p.hp - survivalDmg);
      playerDamaged += survivalDmg;
      var causeText = starving && dehydrated ? 'Nälkä ja jano' : (starving ? 'Nälkä' : 'Jano');
      addLog(state, causeText + ' heikentää sinua (-' + survivalDmg + ' HP)!', 'danger');
      events.push({ type: 'survival_dmg', dmg: survivalDmg });

      if (p.hp <= 0) {
        p.dead = true;
        p.deathReason = causeText + ' koitui kohtaloksesi kerroksessa ' + dungeon.depth + '.';
        addLog(state, 'KUOLIT! ' + p.deathReason, 'danger');
        return { playerDamaged: playerDamaged, enemyAttacked: false, events: events };
      }
      // Reduced mana regen when starving/dehydrated (still allows 1 card/turn)
      p.mana = Math.min(p.maxMana, p.mana + 5);
    } else {
      // Full turn Mana refill (matches 15 starting mana pool!)
      p.mana = p.maxMana;
    }

    // 2b. Player poison tick (from spider bites)
    if ((p.buffs.poisonTurns || 0) > 0) {
      var poisonDmg = p.godMode ? 0 : Math.max(1, p.buffs.poisonDmg || 3);
      p.hp = Math.max(p.godMode ? 1 : 0, p.hp - poisonDmg);
      playerDamaged += poisonDmg;
      p.buffs.poisonTurns -= 1;
      addLog(
        state,
        'Myrkky polttaa suonissasi (-' + poisonDmg + ' HP' +
          (p.buffs.poisonTurns > 0 ? ', ' + p.buffs.poisonTurns + ' v jäljellä' : ', myrkky hälvenee') + ')!',
        'danger'
      );
      events.push({ type: 'poison_dmg', dmg: poisonDmg, remaining: p.buffs.poisonTurns });

      if (p.hp <= 0) {
        p.dead = true;
        p.deathReason = 'Hämähäkin myrkky koitui kohtaloksesi kerroksessa ' + dungeon.depth + '.';
        addLog(state, 'KUOLIT! ' + p.deathReason, 'danger');
        events.push({ type: 'player_died', killer: 'Myrkky' });
        return { playerDamaged: playerDamaged, enemyAttacked: false, events: events };
      }
    }

    // 3. Enemy turns (execute telegraphed Slay-the-Spire intents!)
    var initialEnemyCount = dungeon.enemies.length;
    for (var i = 0; i < initialEnemyCount; i++) {
      var enemy = dungeon.enemies[i];
      if (!enemy || enemy.hp <= 0) continue;

      // Reset enemy block from previous turn before its new action
      enemy.block = 0;

      // Bleeding tick
      if (enemy.wounds.bleeding > 0) {
        var bleedDmg = 4;
        enemy.hp = Math.max(0, enemy.hp - bleedDmg);
        enemy.wounds.bleeding -= 1;
        addLog(state, enemy.name + ' vuotaa verta (-' + bleedDmg + ' HP).', 'combat');
        events.push({ type: 'bleed', enemyId: enemy.id, dmg: bleedDmg });
        if (enemy.hp <= 0) {
          handleEnemyDeath(state, enemy, events);
          continue;
        } else {
          checkBossPhaseTransition(state, enemy, events);
        }
      }

      // Stunned enemy skips turn (also interrupts any charged smash!)
      if (enemy.wounds.stunned > 0) {
        enemy.wounds.stunned -= 1;
        enemy.charged = false;
        enemy.chargeProgress = 0;
        enemy.chargeDirX = 0;
        enemy.chargeDirY = 0;
        if (enemy.wounds.crippled_arms > 0) enemy.wounds.crippled_arms -= 1;
        if (enemy.wounds.crippled_legs > 0) enemy.wounds.crippled_legs -= 1;
        addLog(state, enemy.name + ' horjuu tainnoksissa ja menettää vuoronsa!', 'combat');
        events.push({ type: 'enemy_stunned', enemyId: enemy.id });
        if (DF.Deck) DF.Deck.rollEnemyIntent(enemy);
        continue;
      }

      // Check sight & alert
      var dist = DF.Dungeon.tileDist(enemy.x, enemy.y, p.x, p.y);
      var mTpl = DF.MONSTERS[enemy.templateId] || DF.MONSTERS.orc;
      var sightRange = mTpl.sightRange || 7;

      if (!enemy.alerted && dist <= sightRange && DF.Dungeon.hasLineOfSight(dungeon, enemy.x, enemy.y, p.x, p.y)) {
        enemy.alerted = true;
        if (enemy.invisibleBeyond > 0 && dist > enemy.invisibleBeyond) {
          addLog(state, 'Tunnet hyytävän kylmyyden pimeydessä...', 'magic');
        } else {
          addLog(state, enemy.name + ' havaitsee sinut pimeydessä!', 'danger');
        }
        events.push({ type: 'enemy_alerted', enemyId: enemy.id });
      }

      if (enemy.alerted) {
        var intent = enemy.intent || (DF.Deck ? DF.Deck.rollEnemyIntent(enemy) : { type: 'attack', dmg: enemy.dmgMin, block: 0 });
        var atkRange = enemy.attackRange || 1;
        var didSpawnThisTurn = false;

        // Every 3rd alerted turn, Spider spawns a weaker Mini Spider on an adjacent empty tile!
        if (enemy.spawnInterval > 0) {
          enemy.spawnCounter = (enemy.spawnCounter || 0) + 1;
          if (enemy.spawnCounter >= enemy.spawnInterval) {
            enemy.spawnCounter = 0;

            var aliveSummons = 0;
            for (var sc = 0; sc < dungeon.enemies.length; sc++) {
              if (dungeon.enemies[sc] && dungeon.enemies[sc].hp > 0 && dungeon.enemies[sc].isSummon) {
                aliveSummons++;
              }
            }

            if (aliveSummons < 5 && DF.Dungeon.createEnemy) {
              var spawnTile = null;
              var bestSpawnDist = 999;
              for (var sd = 0; sd < DF.DIRS.length; sd++) {
                var sx = enemy.x + DF.DIRS[sd].dx;
                var sy = enemy.y + DF.DIRS[sd].dy;
                if (sx === p.x && sy === p.y) continue;
                if (!DF.Dungeon.isWalkable(dungeon, sx, sy)) continue;
                if (DF.Dungeon.getEnemyAt(dungeon, sx, sy)) continue;
                var dToP = DF.Dungeon.tileDist(sx, sy, p.x, p.y);
                if (dToP < bestSpawnDist) {
                  bestSpawnDist = dToP;
                  spawnTile = { x: sx, y: sy };
                }
              }

              if (spawnTile) {
                var mini = DF.Dungeon.createEnemy(enemy.spawnTemplateId || 'mini_spider', dungeon.depth, spawnTile.x, spawnTile.y);
                mini.alerted = true;
                if (DF.Deck) DF.Deck.rollEnemyIntent(mini);
                dungeon.enemies.push(mini);
                enemy.attackTimer = 0.85;
                didSpawnThisTurn = true;
                addLog(state, enemy.name + ' synnyttää uuden Minihämähäkin pimeydestä!', 'danger');
                events.push({ type: 'spider_spawn', enemyId: enemy.id, childId: mini.id });
              }
            }
          }
        }

        // Opportunity attack (Vapaalyönti): walking away from an adjacent melee enemy lets them strike you!
        var isOpportunity = !!(opts && opts.prevX != null &&
          DF.Dungeon.tileDist(enemy.x, enemy.y, opts.prevX, opts.prevY) === 1 &&
          dist > 1 &&
          intent.type !== 'defend' && intent.type !== 'spawn' && intent.type !== 'charge' && intent.type !== 'bull_charge' && intent.type !== 'bull_rush' && intent.type !== 'wizard_push' && intent.type !== 'mana_curse');

        var isOrthogonal = (enemy.x === p.x || enemy.y === p.y);
        var inAttackRange = isOrthogonal && dist <= atkRange &&
          (dist === 1 || DF.Dungeon.hasLineOfSight(dungeon, enemy.x, enemy.y, p.x, p.y));

        var canAttackNow = !didSpawnThisTurn && (
          isOpportunity ||
          inAttackRange
        );

        var didChargeThisTurn = false;
        var didBullRushThisTurn = false;

        // Minotaur Boss Bull Charge windup (2-turn windup; locks cardinal line toward player on turn 1!)
        var isMidBullCharge = (enemy.chargeProgress || 0) > 0;
        if (!didSpawnThisTurn && intent.type === 'bull_charge' &&
            (isMidBullCharge || (dist <= (enemy.chargeRange || 4) && DF.Dungeon.hasLineOfSight(dungeon, enemy.x, enemy.y, p.x, p.y)))) {
          var windupTurns = enemy.chargeWindupTurns || (mTpl && mTpl.chargeWindupTurns) || 2;
          if (!isMidBullCharge || (enemy.chargeDirX === 0 && enemy.chargeDirY === 0)) {
            var bdx = p.x - enemy.x;
            var bdy = p.y - enemy.y;
            if (Math.abs(bdx) >= Math.abs(bdy)) {
              enemy.chargeDirX = bdx >= 0 ? 1 : -1;
              enemy.chargeDirY = 0;
            } else {
              enemy.chargeDirX = 0;
              enemy.chargeDirY = bdy >= 0 ? 1 : -1;
            }
          }
          enemy.block = intent.block || enemy.chargeBlock || 10;
          enemy.chargeProgress = (enemy.chargeProgress || 0) + 1;
          enemy.chargeCounter = 0;
          enemy.attackTimer = 0.7;
          didChargeThisTurn = true;
          var cDirName = enemy.chargeDirX > 0 ? 'itään' : (enemy.chargeDirX < 0 ? 'länteen' : (enemy.chargeDirY > 0 ? 'etelään' : 'pohjoiseen'));
          if (enemy.chargeProgress >= windupTurns) {
            enemy.charged = true;
            enemy.chargeProgress = 0;
            addLog(
              state,
              enemy.name + ' lataa rynnäkön täyteen ' + cDirName +
                (windupTurns > 1 ? (' (' + windupTurns + '/' + windupTurns + ')') : '') +
                ' (+' + enemy.block + ' Torjunta) — VÄISTÄ SIVUUN!',
              'danger'
            );
          } else {
            addLog(
              state,
              enemy.name + ' kuopii kiveä ja aloittaa rynnäkön lataamisen ' + cDirName +
                ' (' + enemy.chargeProgress + '/' + windupTurns + ', +' + enemy.block + ' Torjunta)!',
              'danger'
            );
          }
          events.push({ type: 'minotaur_charge', enemyId: enemy.id });
        }

        // Minotaur Boss Bull Rush execution (charges straight along locked line; crashes into walls if sidestepped!)
        if (!didSpawnThisTurn && !didChargeThisTurn && intent.type === 'bull_rush') {
          didBullRushThisTurn = true;
          enemy.charged = false;
          enemy.chargeProgress = 0;
          enemy.chargeCounter = 0;
          var rdx = enemy.chargeDirX || 0;
          var rdy = enemy.chargeDirY || 0;
          if (rdx === 0 && rdy === 0) {
            var fdx = p.x - enemy.x;
            var fdy = p.y - enemy.y;
            if (Math.abs(fdx) >= Math.abs(fdy)) { rdx = fdx >= 0 ? 1 : -1; rdy = 0; }
            else { rdx = 0; rdy = fdy >= 0 ? 1 : -1; }
          }
          enemy.chargeDirX = 0;
          enemy.chargeDirY = 0;

          var rushLimit = enemy.chargeRange || 4;
          var hitPlayer = false;
          var crashedWall = false;
          for (var rs = 0; rs < rushLimit; rs++) {
            var rx = enemy.x + rdx;
            var ry = enemy.y + rdy;
            if (rx === p.x && ry === p.y) {
              hitPlayer = true;
              break;
            }
            if (!DF.Dungeon.isWalkable(dungeon, rx, ry) || DF.Dungeon.getEnemyAt(dungeon, rx, ry)) {
              crashedWall = true;
              break;
            }
            enemy.x = rx;
            enemy.y = ry;
          }

          if (hitPlayer) {
            enemyAttacked = true;
            enemy.attackTimer = 1.0;
            var rushRaw = intent.dmg || Math.round(enemy.dmgMax * (enemy.chargeMult || 1.9));
            var rushCalc = previewEnemyIncomingDamage(state, rushRaw);
            var rBlocked = rushCalc.blockAbsorb;
            p.block = Math.max(0, (p.block || 0) - rBlocked);
            var rFinal = rushCalc.finalDmg;
            p.hp = Math.max(p.godMode ? 1 : 0, p.hp - rFinal);
            playerDamaged += rFinal;

            addLog(
              state,
              enemy.name + ' RYNNÄKÖI PÄÄLLESI: ' + rFinal + ' vahinkoa' +
                (rBlocked > 0 ? ' (' + rBlocked + ' torjuttu!)' : '') + '!',
              rFinal > 0 ? 'danger' : 'combat'
            );
            events.push({ type: 'enemy_attack', enemyId: enemy.id, dmg: rFinal, blocked: rBlocked > 0 });

            // Knock player 1 tile backward if open!
            var knX = p.x + rdx;
            var knY = p.y + rdy;
            if (p.hp > 0 && DF.Dungeon.isWalkable(dungeon, knX, knY) && !DF.Dungeon.getEnemyAt(dungeon, knX, knY)) {
              p.x = knX;
              p.y = knY;
              if (!dungeon.visited) dungeon.visited = {};
              dungeon.visited[knX + ',' + knY] = true;
              addLog(state, 'Rynnäkön voima lennättää sinut taaksepäin!', 'danger');
            }

            if ((p.buffs.thorns || 0) > 0 && enemy.hp > 0) {
              enemy.hp = Math.max(0, enemy.hp - p.buffs.thorns);
              enemy.hurtTimer = 1.0;
              addLog(state, 'Vastaisku iskee takaisin: ' + p.buffs.thorns + ' vahinkoa!', 'combat');
              if (enemy.hp <= 0) handleEnemyDeath(state, enemy, events);
              else checkBossPhaseTransition(state, enemy, events);
            }
            if (magic.reflectRatio > 0 && rushRaw > 0 && enemy.hp > 0) {
              var rRefl = Math.max(1, Math.round(rushRaw * magic.reflectRatio));
              enemy.hp = Math.max(0, enemy.hp - rRefl);
              enemy.hurtTimer = 1.0;
              addLog(state, 'Peilikiven Siru heijastaa ' + rRefl + ' vahinkoa takaisin kohteeseen ' + enemy.name + '!', 'magic');
              events.push({ type: 'reflect', enemyId: enemy.id, dmg: rRefl });
              if (enemy.hp <= 0) handleEnemyDeath(state, enemy, events);
              else checkBossPhaseTransition(state, enemy, events);
            }
            if (p.hp <= 0) {
              p.dead = true;
              p.deathReason = enemy.name + ' murskasi sinut rynnäköllään kerroksessa ' + dungeon.depth + '.';
              addLog(state, 'KUOLIT! ' + p.deathReason, 'danger');
              events.push({ type: 'player_died', killer: enemy.name });
              break;
            }
          } else if (crashedWall) {
            var crashDmg = enemy.wallCrashDmg || 12;
            enemy.hp = Math.max(0, enemy.hp - crashDmg);
            enemy.hurtTimer = 1.0;
            enemy.wounds.stunned = Math.max(enemy.wounds.stunned || 0, 1);
            addLog(state, 'KOLAUS! Väistit rynnäkön — ' + enemy.name + ' törmää kiviseinään (-' + crashDmg + ' HP & TAINNOKSISSA)!', 'combat');
            events.push({ type: 'minotaur_crash', enemyId: enemy.id, dmg: crashDmg });
            if (enemy.hp <= 0) {
              handleEnemyDeath(state, enemy, events);
            } else {
              checkBossPhaseTransition(state, enemy, events);
            }
          } else {
            addLog(state, 'Väistit kohteen ' + enemy.name + ' rynnäkön!', 'combat');
          }
        }

        if (didSpawnThisTurn || didChargeThisTurn || didBullRushThisTurn) {
          // Spawn, charge, or bull rush consumed this turn's action
        } else if (intent.type === 'defend') {
          if (enemy.bullChargeInterval > 0) {
            enemy.chargeCounter = (enemy.chargeCounter || 0) + 1;
          }
          enemy.block = intent.block || 7;
          addLog(state, enemy.name + ' nostaa suojauksen (+' + enemy.block + ' Torjunta)!', 'combat');
          events.push({ type: 'enemy_defend', enemyId: enemy.id, block: enemy.block });

          // If out of orthogonal attack range/LOS, advance 1 tile with guard raised (respecting crippled_legs)
          if (!inAttackRange) {
            var canMoveDef = true;
            if (enemy.wounds.crippled_legs > 0) {
              enemy.moveToggle = !enemy.moveToggle;
              if (!enemy.moveToggle) canMoveDef = false;
            }
            if (canMoveDef) {
              var nextDefStep = findNextEnemyStep(dungeon, enemy, p.x, p.y);
              if (nextDefStep) {
                enemy.x = nextDefStep.x;
                enemy.y = nextDefStep.y;
              }
            }
          }
        } else if (canAttackNow && intent.type === 'wizard_push') {
          // Dark Wizard Spell 1: Työntö — knocks player back to distance 2 (or 1 tile back if already at 2+)
          enemy.attackTimer = 1.0;
          var wDiffX = p.x - enemy.x;
          var wDiffY = p.y - enemy.y;
          var wPdx = 0;
          var wPdy = 0;
          if (Math.abs(wDiffX) >= Math.abs(wDiffY) && wDiffX !== 0) {
            wPdx = wDiffX > 0 ? 1 : -1;
          } else if (wDiffY !== 0) {
            wPdy = wDiffY > 0 ? 1 : -1;
          }
          var targetPushDist = intent.pushToDist || 2;
          var startPlayerDist = DF.Dungeon.tileDist(enemy.x, enemy.y, p.x, p.y);
          var maxPushSteps = startPlayerDist < targetPushDist ? (targetPushDist - startPlayerDist) : 1;
          var pushedPlayerSteps = 0;
          var hitWallPush = false;
          for (var wps = 0; wps < maxPushSteps; wps++) {
            var pnx = p.x + wPdx;
            var pny = p.y + wPdy;
            if (!DF.Dungeon.isWalkable(dungeon, pnx, pny) || DF.Dungeon.getEnemyAt(dungeon, pnx, pny)) {
              hitWallPush = true;
              break;
            }
            p.x = pnx;
            p.y = pny;
            if (!dungeon.visited) dungeon.visited = {};
            dungeon.visited[pnx + ',' + pny] = true;
            pushedPlayerSteps++;
          }
          var afterPushDist = DF.Dungeon.tileDist(enemy.x, enemy.y, p.x, p.y);
          if (pushedPlayerSteps > 0) {
            addLog(state, enemy.name + ' loitsii Työnnön — lennät ' + afterPushDist + ' ruudun päähän!', 'magic');
          } else if (hitWallPush) {
            addLog(state, enemy.name + ' loitsii Työnnön, mutta seinä pysäyttää sinut!', 'magic');
          }
          events.push({ type: 'wizard_push', enemyId: enemy.id, steps: pushedPlayerSteps });
        } else if (canAttackNow && intent.type === 'mana_curse') {
          // Dark Wizard Spell 2: Manakirous — -3 Max Mana for 3 turns!
          enemy.attackTimer = 1.0;
          var cAmt2 = intent.curseAmount || enemy.manaCurseAmount || 3;
          var cTurns2 = intent.curseTurns || enemy.manaCurseTurns || 3;
          if (!p.godMode) {
            p.buffs.manaCurseTurns = cTurns2;
            p.buffs.manaCurseAmount = cAmt2;
            syncDerivedStats(state);
          }
          addLog(
            state,
            enemy.name + ' langettaa Manakirouksen! Maksimimana -' + cAmt2 + ' (' + cTurns2 + ' vuoroksi, nyt max ' + p.maxMana + ').',
            'danger'
          );
          events.push({ type: 'mana_curse', enemyId: enemy.id, amount: cAmt2, turns: cTurns2 });
        } else if (canAttackNow) {
          // Enemy executes its telegraphed attack (melee, venom bite, arcane bolt, or ranged bow!)
          if (enemy.bullChargeInterval > 0) {
            enemy.chargeCounter = (enemy.chargeCounter || 0) + 1;
          }
          enemyAttacked = true;
          enemy.attackTimer = 1.0;

          if (intent.block > 0) {
            enemy.block = intent.block;
          }

          var rawDmg = intent.dmg || randInt(enemy.dmgMin, enemy.dmgMax);
          var dmgCalc = previewEnemyIncomingDamage(state, rawDmg);
          var blockedAmt = dmgCalc.blockAbsorb;
          p.block = Math.max(0, (p.block || 0) - blockedAmt);
          var finalDmg = dmgCalc.finalDmg;

          p.hp = Math.max(p.godMode ? 1 : 0, p.hp - finalDmg);
          playerDamaged += finalDmg;

          var atkVerb = isOpportunity
            ? ' iskee perääntyessäsi (vapaalyönti): '
            : (enemy.isWizard
              ? (' loitsii pimeän iskun (' + dist + ' r): ')
              : ((atkRange > 1 && dist > 1)
                ? (' ampuu nuolen (' + dist + ' r): ')
                : ((enemy.poisonTurns || 0) > 0 ? ' puree: ' : ' iskee: ')));
          var atkMsg = enemy.name + atkVerb + finalDmg + ' vahinkoa' +
            (blockedAmt > 0 ? ' (' + blockedAmt + ' torjuttu!)' : '') + '.';
          addLog(state, atkMsg, finalDmg > 0 ? 'danger' : 'combat');
          events.push({ type: 'enemy_attack', enemyId: enemy.id, dmg: finalDmg, blocked: blockedAmt > 0 });

          // Spider venom poisons the player when the bite pierces through Block!
          if (finalDmg > 0 && p.hp > 0 && (enemy.poisonTurns || 0) > 0) {
            p.buffs.poisonTurns = Math.min(6, (p.buffs.poisonTurns || 0) + enemy.poisonTurns);
            p.buffs.poisonDmg = Math.max(p.buffs.poisonDmg || 0, enemy.poisonDmg || 3);
            addLog(state, enemy.name + ' myrkyttää sinut! (' + p.buffs.poisonTurns + ' vuoroa)', 'danger');
            events.push({ type: 'player_poisoned', enemyId: enemy.id, turns: p.buffs.poisonTurns });
          }

          // Ghost touch drains Mana from the player's upcoming turn when piercing Block!
          if (finalDmg > 0 && p.hp > 0 && (enemy.manaDrain || 0) > 0 && !p.godMode) {
            var drained = Math.min(p.mana, enemy.manaDrain);
            p.mana = Math.max(0, p.mana - drained);
            addLog(state, enemy.name + ' imee manaasi (-' + enemy.manaDrain + ' Manaa)!', 'magic');
            events.push({ type: 'mana_drain', enemyId: enemy.id, amount: drained });
          }

          // Thorns (from Rautamuuri / Vastaterä)
          if ((p.buffs.thorns || 0) > 0 && enemy.hp > 0) {
            enemy.hp = Math.max(0, enemy.hp - p.buffs.thorns);
            enemy.hurtTimer = 1.0;
            addLog(state, 'Vastaisku iskee takaisin: ' + p.buffs.thorns + ' vahinkoa!', 'combat');
            if (enemy.hp <= 0) handleEnemyDeath(state, enemy, events);
            else checkBossPhaseTransition(state, enemy, events);
          }

          // Mirror Shard reflection back to attacker
          if (magic.reflectRatio > 0 && rawDmg > 0 && enemy.hp > 0) {
            var reflected = Math.max(1, Math.round(rawDmg * magic.reflectRatio));
            enemy.hp = Math.max(0, enemy.hp - reflected);
            enemy.hurtTimer = 1.0;
            addLog(state, 'Peilikiven Siru heijastaa ' + reflected + ' vahinkoa takaisin kohteeseen ' + enemy.name + '!', 'magic');
            events.push({ type: 'reflect', enemyId: enemy.id, dmg: reflected });
            if (enemy.hp <= 0) {
              handleEnemyDeath(state, enemy, events);
            } else {
              checkBossPhaseTransition(state, enemy, events);
            }
          }

          // Durability wear on worn coat & held shield
          if (inv.worn && inv.worn.coat) {
            var coatWasIntact = inv.worn.coat.durability > 0;
            applyProbabilisticWear(inv.worn.coat, 1, magic.wearReduction);
            if (coatWasIntact && inv.worn.coat.durability <= 0) {
              addLog(state, 'VAROITUS: ' + inv.worn.coat.name + ' repesi! (Panssari puolittui)', 'danger');
            }
          }
          for (var sh = 0; sh < handKeys.length; sh++) {
            var shItem = inv[handKeys[sh]];
            if (!shItem) continue;
            var shTpl = DF.Inventory.getTemplate(shItem);
            if (shTpl && shTpl.category === 'shield') {
              var shWasIntact = shItem.durability > 0;
              applyProbabilisticWear(shItem, blockedAmt > 0 ? 2 : 1, magic.wearReduction);
              if (shWasIntact && shItem.durability <= 0) {
                addLog(state, 'VAROITUS: ' + shItem.name + ' halkesi! Kilpikortit ovat lukossa kunnes korjaat sen.', 'danger');
              }
            }
          }

          // Check player death
          if (p.hp <= 0) {
            p.dead = true;
            p.deathReason = enemy.name + ' mursi ruumiisi kerroksessa ' + dungeon.depth + '. Heräät taas alusta...';
            addLog(state, 'KUOLIT! ' + p.deathReason, 'danger');
            events.push({ type: 'player_died', killer: enemy.name });
            break;
          }
        } else {
          if (enemy.bullChargeInterval > 0 && intent.type !== 'bull_charge') {
            enemy.chargeCounter = (enemy.chargeCounter || 0) + 1;
          }
          // Move 1 tile closer (skipping every other turn if crippled_legs > 0)
          var canMove = true;
          if (enemy.wounds.crippled_legs > 0) {
            enemy.moveToggle = !enemy.moveToggle;
            if (!enemy.moveToggle) canMove = false;
          }
          if (canMove) {
            var nextStep = findNextEnemyStep(dungeon, enemy, p.x, p.y);
            if (nextStep) {
              enemy.x = nextStep.x;
              enemy.y = nextStep.y;
            }
          }
        }
      }

      // Decrement remaining enemy wound timers & roll next turn's telegraphed Intent!
      if (enemy.wounds.crippled_arms > 0) enemy.wounds.crippled_arms -= 1;
      if (enemy.wounds.crippled_legs > 0) enemy.wounds.crippled_legs -= 1;
      if (enemy.hp > 0 && DF.Deck) {
        DF.Deck.rollEnemyIntent(enemy);
      }
    }

    // 4. Reset per-turn Block/Thorns/move-lock, decrement buffs & cooldowns, cycle card hand!
    p.block = 0;
    p.playedCardThisTurn = false;
    p.buffs.blocking = 0;
    p.buffs.thorns = 0;
    if (p.buffs.shieldWallTurns > 0) p.buffs.shieldWallTurns -= 1;
    if (p.buffs.lightTurns > 0) p.buffs.lightTurns -= 1;
    p.lightBuffTurns = p.buffs.lightTurns;

    var cdKeys = Object.keys(p.cooldowns);
    for (var c = 0; c < cdKeys.length; c++) {
      var ck = cdKeys[c];
      if (p.cooldowns[ck] > 0) {
        p.cooldowns[ck] -= 1;
      }
    }

    // End of turn: discard old hand and deal 5 new cards (movement never swaps cards, even in combat!)
    if (!p.dead && DF.Deck && state.deck && !(opts && opts.isMove)) {
      DF.Deck.endTurnCycle(state.deck);
    }

    return {
      playerDamaged: playerDamaged,
      enemyAttacked: enemyAttacked,
      events: events
    };
  }

  DF.Combat = {
    createGameState: createGameState,
    getAllowedWeaponCategories: getAllowedWeaponCategories,
    addLog: addLog,
    syncDerivedStats: syncDerivedStats,
    getPlayerArmor: getPlayerArmor,
    previewEnemyIncomingDamage: previewEnemyIncomingDamage,
    formatEnemyIntentDisplay: formatEnemyIntentDisplay,
    getMaxRangeForHand: getMaxRangeForHand,
    getPlayerLightRadius: getPlayerLightRadius,
    calculateHitChance: calculateHitChance,
    calculateSpellPreview: calculateSpellPreview,
    performTurnAttack: performTurnAttack,
    findBestEnemyInRange: findBestEnemyInRange,
    playCard: playCard,
    pickDraftCard: pickDraftCard,
    skipDraft: skipDraft,
    upgradeDeckCard: upgradeDeckCard,
    removeDeckCard: removeDeckCard,
    useTalentOrRacial: useTalentOrRacial,
    upgradeTalent: upgradeTalent,
    tryMove: tryMove,
    isInCombat: isInCombat,
    descendStairs: descendStairs,
    dropItemsAtPlayer: dropItemsAtPlayer,
    advanceTurn: advanceTurn
  };
})(window.DF);
