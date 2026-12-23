// Slay-the-Spire-style Deckbuilding Engine with Mana Costs & Equipment-Gated Cards
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var nextCardUid = 1;
  var HAND_SIZE = 5;
  var MAX_HAND = 8;
  var MIN_DECK_SIZE = 15;

  function makeCardInstance(cardId, upgraded) {
    return {
      uid: 'c_' + (nextCardUid++),
      cardId: cardId,
      upgraded: !!upgraded
    };
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function createInitial(classId, customStarterIds) {
    var cls = DF.CLASSES[classId] || DF.CLASSES.soturi;
    var starterIds = (customStarterIds && customStarterIds.length > 0)
      ? customStarterIds
      : (cls.starterDeck || ['viilto', 'viilto', 'viilto', 'viilto', 'viilto', 'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen', 'torjuminen']);
    var master = [];
    for (var i = 0; i < starterIds.length; i++) {
      master.push(makeCardInstance(starterIds[i], false));
    }

    var deck = {
      master: master,
      reserve: [],
      drawPile: master.slice(),
      hand: [],
      discardPile: [],
      pendingDraft: null,
      cycleSeq: 0
    };

    shuffle(deck.drawPile);
    drawCards(deck, HAND_SIZE);
    return deck;
  }

  function drawCards(deck, count) {
    if (!deck || count <= 0) return 0;
    var drawn = 0;
    for (var i = 0; i < count; i++) {
      if (deck.hand.length >= MAX_HAND) break;
      if (deck.drawPile.length === 0) {
        if (deck.discardPile.length === 0) break;
        deck.drawPile = deck.discardPile.slice();
        deck.discardPile = [];
        shuffle(deck.drawPile);
      }
      var card = deck.drawPile.pop();
      if (card) {
        deck.hand.push(card);
        drawn++;
      }
    }
    return drawn;
  }

  function drawCardIntoSlot(deck, slotIdx) {
    if (!deck) return 0;
    if (deck.hand.length >= MAX_HAND) return 0;
    if (deck.drawPile.length === 0) {
      if (deck.discardPile.length === 0) return 0;
      deck.drawPile = deck.discardPile.slice();
      deck.discardPile = [];
      shuffle(deck.drawPile);
    }
    var card = deck.drawPile.pop();
    if (!card) return 0;
    if (slotIdx >= 0 && slotIdx <= deck.hand.length) {
      deck.hand.splice(slotIdx, 0, card);
    } else {
      deck.hand.push(card);
    }
    return 1;
  }

  function refillHand(deck) {
    if (!deck) return;
    while (deck.hand.length < HAND_SIZE) {
      if (drawCards(deck, 1) === 0) break;
    }
  }

  function endTurnCycle(deck) {
    if (!deck) return;
    // Discard all remaining cards in hand and deal a fresh hand for the new turn
    while (deck.hand.length > 0) {
      deck.discardPile.push(deck.hand.pop());
    }
    deck.cycleSeq = (deck.cycleSeq || 0) + 1;
    drawCards(deck, HAND_SIZE);
  }

  function addCardToMaster(deck, cardId) {
    if (!deck || !DF.CARDS[cardId]) return null;
    var inst = makeCardInstance(cardId, false);
    deck.master.push(inst);
    deck.discardPile.push(inst);
    return inst;
  }

  function upgradeCard(deck, uid) {
    if (!deck) return false;
    for (var i = 0; i < deck.master.length; i++) {
      if (deck.master[i].uid === uid && !deck.master[i].upgraded) {
        deck.master[i].upgraded = true;
        return true;
      }
    }
    return false;
  }

  function removeCard(deck, uid) {
    if (!deck || deck.master.length <= MIN_DECK_SIZE) return false;
    var lists = [deck.master, deck.drawPile, deck.hand, deck.discardPile];
    var removed = false;
    var removedFromHand = false;
    for (var l = 0; l < lists.length; l++) {
      var arr = lists[l];
      for (var i = arr.length - 1; i >= 0; i--) {
        if (arr[i].uid === uid) {
          arr.splice(i, 1);
          removed = true;
          if (arr === deck.hand) removedFromHand = true;
        }
      }
    }
    if (removedFromHand && deck.hand.length < HAND_SIZE) {
      drawCards(deck, HAND_SIZE - deck.hand.length);
    }
    return removed;
  }

  function moveToReserve(deck, uid) {
    if (!deck || !deck.master || deck.master.length <= MIN_DECK_SIZE) return false;
    if (!deck.reserve) deck.reserve = [];

    var cardInst = null;
    for (var i = 0; i < deck.master.length; i++) {
      if (deck.master[i].uid === uid) {
        cardInst = deck.master[i];
        break;
      }
    }
    if (!cardInst) return false;

    var lists = [deck.master, deck.drawPile, deck.hand, deck.discardPile];
    var removedFromHand = false;
    for (var l = 0; l < lists.length; l++) {
      var arr = lists[l];
      for (var j = arr.length - 1; j >= 0; j--) {
        if (arr[j].uid === uid) {
          arr.splice(j, 1);
          if (arr === deck.hand) removedFromHand = true;
        }
      }
    }

    deck.reserve.push(cardInst);
    if (removedFromHand && deck.hand.length < HAND_SIZE) {
      drawCards(deck, HAND_SIZE - deck.hand.length);
    }
    return true;
  }

  function moveToActive(deck, uid) {
    if (!deck || !deck.reserve) return false;
    var idx = -1;
    for (var i = 0; i < deck.reserve.length; i++) {
      if (deck.reserve[i].uid === uid) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return false;

    var cardInst = deck.reserve.splice(idx, 1)[0];
    deck.master.push(cardInst);
    deck.drawPile.push(cardInst);
    shuffle(deck.drawPile);
    if (deck.hand.length < HAND_SIZE) {
      drawCards(deck, HAND_SIZE - deck.hand.length);
    }
    return true;
  }

  function deleteFromReserve(deck, uid) {
    if (!deck || !deck.reserve) return false;
    for (var i = 0; i < deck.reserve.length; i++) {
      if (deck.reserve[i].uid === uid) {
        deck.reserve.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  // Check if player has an intact item in either hand matching the required weaponCategory
  function checkRequirement(inv, reqId) {
    if (!reqId) {
      return { ok: true, label: null, item: null, broken: false };
    }
    var req = DF.CARD_REQUIREMENTS[reqId];
    if (!req) return { ok: true, label: null, item: null, broken: false };

    var hands = [inv.rightHand, inv.leftHand];
    var foundBroken = false;
    var bestItem = null;
    var bestScore = -1;

    for (var i = 0; i < hands.length; i++) {
      var it = hands[i];
      if (!it) continue;
      var tpl = DF.Inventory.getTemplate(it);
      if (!tpl) continue;
      var matches = req.weaponCategory
        ? (tpl.weaponCategory === req.weaponCategory)
        : (req.itemIds && req.itemIds.indexOf(it.templateId) !== -1);
      if (!matches) continue;

      if (DF.Inventory.isBroken(it)) {
        foundBroken = true;
      } else {
        var mults = tpl.multipliers || {};
        var score = (mults.dmgMult || 1) + (mults.blockMult || 1) + (mults.spellDmgMult || 1);
        if (score > bestScore) {
          bestScore = score;
          bestItem = it;
        }
      }
    }

    if (bestItem) {
      return { ok: true, label: req.label, item: bestItem, broken: false };
    }
    return {
      ok: false,
      label: req.label,
      item: null,
      broken: foundBroken
    };
  }

  function getBestWeaponBonus(inv, reqId) {
    var hands = [inv.rightHand, inv.leftHand];
    var best = 0;
    var bestItem = null;
    for (var i = 0; i < hands.length; i++) {
      var it = hands[i];
      if (!it) continue;
      var tpl = DF.Inventory.getTemplate(it);
      if (!tpl || tpl.minDmg == null) continue;
      if (reqId && DF.CARD_REQUIREMENTS[reqId] && DF.CARD_REQUIREMENTS[reqId].itemIds.indexOf(it.templateId) === -1) {
        continue;
      }
      var avg = Math.round((tpl.minDmg + tpl.maxDmg) * 0.35);
      if (DF.Inventory.isBroken(it)) avg = Math.floor(avg * 0.4);
      if (avg > best) {
        best = avg;
        bestItem = it;
      }
    }
    return { bonus: best, item: bestItem };
  }

  function getBestShieldBonus(inv) {
    var hands = [inv.rightHand, inv.leftHand];
    var best = 0;
    var bestItem = null;
    for (var i = 0; i < hands.length; i++) {
      var it = hands[i];
      if (!it) continue;
      var tpl = DF.Inventory.getTemplate(it);
      if (!tpl || !tpl.blockPower) continue;
      var val = DF.Inventory.isBroken(it) ? Math.floor(tpl.blockPower * 0.5) : tpl.blockPower;
      if (val > best) {
        best = val;
        bestItem = it;
      }
    }
    return { bonus: best, item: bestItem };
  }

  function getCardStats(state, cardInst) {
    var tpl = DF.CARDS[cardInst.cardId];
    if (!tpl) return null;
    var up = !!cardInst.upgraded;
    var inv = state.inventory;
    var p = state.player;
    var magic = DF.Inventory.getMagicSummary(inv);

    var reqStatus = checkRequirement(inv, tpl.requires);
    var reqTpl = reqStatus.item ? DF.Inventory.getTemplate(reqStatus.item) : null;
    var reqMults = (reqTpl && reqTpl.multipliers) ? reqTpl.multipliers : {};

    // Damage calculation (card base dmg × equipped category weapon multiplier × relics)
    var dmg = tpl.dmgFromBlock
      ? ((p.block || 0) + (up ? (tpl.upDmg || 4) : 0))
      : (tpl.dmg ? (tpl.dmg + (up ? (tpl.upDmg || 0) : 0)) : 0);
    if (dmg > 0) {
      if (tpl.type === 'spell') {
        var spMult = reqMults.spellDmgMult || 0;
        if (!spMult) {
          // Also apply best Staff spellDmgMult if holding a staff in either hand
          var handsS = [inv.rightHand, inv.leftHand];
          for (var hs = 0; hs < handsS.length; hs++) {
            var sIt = handsS[hs];
            if (!sIt || DF.Inventory.isBroken(sIt)) continue;
            var sTpl = DF.Inventory.getTemplate(sIt);
            if (sTpl && sTpl.multipliers && sTpl.multipliers.spellDmgMult) {
              spMult = Math.max(spMult, sTpl.multipliers.spellDmgMult);
            }
          }
        }
        if (spMult) {
          dmg = Math.round(dmg * spMult);
        }
        if (p.buffs.spellBoost) {
          dmg = Math.round(dmg * 1.5);
        }
      } else if (!tpl.dmgFromBlock && reqMults.dmgMult) {
        dmg = Math.round(dmg * reqMults.dmgMult);
      }
      if (p.buffs.powerStrikeReady && tpl.type === 'attack') {
        dmg = Math.round(dmg * 1.45);
      }
      if (p.buffs.battleCry && (tpl.type === 'attack' || tpl.type === 'spell')) {
        dmg = Math.round(dmg * 1.5);
      }
      if (magic.damageMult > 1) {
        dmg = Math.round(dmg * magic.damageMult);
      }
      dmg = Math.max(1, dmg);
    }

    // Block calculation (card base block × equipped category shield multiplier)
    var block = tpl.block ? (tpl.block + (up ? (tpl.upBlock || 0) : 0)) : 0;
    if (block > 0) {
      if (reqMults.blockMult) {
        block = Math.round(block * reqMults.blockMult);
      }
      if (p.buffs.blockBoost) {
        block = Math.round(block * 1.5);
      }
      if (p.buffs.shieldWallTurns > 0) {
        block = Math.round(block * 1.25);
      }
    }

    var heal = tpl.heal ? (tpl.heal + (up ? (tpl.upHeal || 0) : 0)) : 0;
    var gainMana = tpl.gainMana ? (tpl.gainMana + (up ? (tpl.upMana || 0) : 0)) : 0;
    var draw = tpl.draw ? (tpl.draw + (up ? (tpl.upDraw || 0) : 0)) : 0;

    var desc = (tpl.desc || '')
      .replace(/\{dmg\}/g, String(dmg))
      .replace(/\{block\}/g, String(block))
      .replace(/\{heal\}/g, String(heal))
      .replace(/\{gainMana\}/g, String(gainMana))
      .replace(/\{draw\}/g, String(draw));

    return {
      uid: cardInst.uid,
      cardId: tpl.id,
      name: tpl.name + (up ? '+' : ''),
      upgraded: up,
      type: tpl.type,
      manaCost: tpl.manaCost || 0,
      range: tpl.range || 0,
      requires: tpl.requires || null,
      raceOnly: tpl.raceOnly || null,
      reqStatus: reqStatus,
      dmg: dmg,
      hits: tpl.hits || 1,
      bonusHitsPerWound: tpl.bonusHitsPerWound || 0,
      dmgPerWound: tpl.dmgPerWound || 0,
      ifLitBonusDmg: tpl.ifLitBonusDmg || 0,
      thornsDmgMult: tpl.thornsDmgMult || 0,
      block: block,
      nextBlockBoost: !!tpl.nextBlockBoost,
      heal: heal,
      gainMana: gainMana,
      manaPerWound: tpl.manaPerWound || 0,
      manaPerBlock: tpl.manaPerBlock || null,
      draw: draw,
      selfDmg: tpl.selfDmg || 0,
      thorns: tpl.thorns || 0,
      lightTurns: tpl.lightTurns || 0,
      spellBoost: !!tpl.spellBoost,
      nextDmgBoost: !!tpl.nextDmgBoost,
      repairAll: tpl.repairAll || 0,
      lowHpBonus: tpl.lowHpBonus || 0,
      pierceArmor: !!tpl.pierceArmor,
      bleedBonus: tpl.bleedBonus || 0,
      debuffBonus: tpl.debuffBonus || 0,
      debuffDraw: tpl.debuffDraw || 0,
      ifHasBlock: tpl.ifHasBlock || null,
      ifMinBlock: tpl.ifMinBlock || null,
      ifTargetWound: tpl.ifTargetWound || null,
      ifMinDist: tpl.ifMinDist || null,
      dmgFromBlock: !!tpl.dmgFromBlock,
      damageType: tpl.damageType || 'physical',
      inflict: tpl.inflict || null,
      pushToDist: tpl.pushToDist || 0,
      pushSteps: tpl.pushSteps || 0,
      wallSlam: tpl.wallSlam || null,
      stepBack: tpl.stepBack || 0,
      dashToEnemy: !!tpl.dashToEnemy,
      critMult: reqMults.critMult || 1.0,
      weaponItem: reqStatus.item || null,
      shieldItem: reqStatus.item || null,
      desc: desc
    };
  }

  function getTemplateCardStats(cardId) {
    var tpl = DF.CARDS[cardId];
    if (!tpl) return null;
    var req = tpl.requires ? DF.CARD_REQUIREMENTS[tpl.requires] : null;
    var dmg = tpl.dmgFromBlock ? 'X' : (tpl.dmg || 0);
    var block = tpl.block || 0;
    var heal = tpl.heal || 0;
    var gainMana = tpl.gainMana || 0;
    var draw = tpl.draw || 0;
    var desc = (tpl.desc || '')
      .replace(/\{dmg\}/g, String(dmg))
      .replace(/\{block\}/g, String(block))
      .replace(/\{heal\}/g, String(heal))
      .replace(/\{gainMana\}/g, String(gainMana))
      .replace(/\{draw\}/g, String(draw));
    return {
      uid: 'tpl_' + tpl.id,
      cardId: tpl.id,
      name: tpl.name,
      upgraded: false,
      type: tpl.type,
      manaCost: tpl.manaCost || 0,
      range: tpl.range || 0,
      requires: tpl.requires || null,
      raceOnly: tpl.raceOnly || null,
      reqStatus: {
        ok: true,
        label: req ? req.label : null,
        item: null,
        broken: false
      },
      desc: desc
    };
  }

  function rollDraftChoices(state) {
    var allowedCats = (DF.Combat && typeof DF.Combat.getAllowedWeaponCategories === 'function')
      ? DF.Combat.getAllowedWeaponCategories(state)
      : (state && state.player && Array.isArray(state.player.allowedWeaponCategories) ? state.player.allowedWeaponCategories : null);

    var pool = [];
    for (var p = 0; p < DF.DRAFT_POOL.length; p++) {
      var id = DF.DRAFT_POOL[p];
      var tpl = DF.CARDS[id];
      if (!tpl) continue;
      if (tpl.requires && allowedCats && allowedCats.length > 0 && allowedCats.indexOf(tpl.requires) === -1) {
        continue;
      }
      pool.push(id);
    }
    if (pool.length === 0) pool = DF.DRAFT_POOL.slice();
    shuffle(pool);
    var maxChoices = Math.min(3, pool.length);
    var picks = [];
    for (var i = 0; i < pool.length && picks.length < maxChoices; i++) {
      var cid = pool[i];
      if (DF.CARDS[cid] && picks.indexOf(cid) === -1) {
        picks.push(cid);
      }
    }
    return picks;
  }

  function rollEnemyIntent(enemy) {
    if (!enemy) return null;
    if (enemy.wounds && enemy.wounds.stunned > 0) {
      enemy.charged = false;
      enemy.chargeProgress = 0;
      enemy.chargeDirX = 0;
      enemy.chargeDirY = 0;
      enemy.intent = { type: 'stunned', dmg: 0, block: 0, label: 'TAINNOKSISSA' };
      return enemy.intent;
    }

    var armMult = (enemy.wounds && enemy.wounds.crippled_arms > 0) ? 0.6 : 1.0;
    var phaseMult = (enemy.isBoss && enemy.bossPhase >= 2) ? 1.3 : 1.0;

    // Minotaur Boss Bull Rush (straight-line charge with 2-turn windup!)
    if (enemy.bullChargeInterval > 0) {
      var windupTurns = enemy.chargeWindupTurns || 2;
      if (enemy.charged) {
        var rushDmg = Math.max(5, Math.round(enemy.dmgMax * (enemy.chargeMult || 1.9) * phaseMult * armMult));
        enemy.intent = { type: 'bull_rush', dmg: rushDmg, block: 0, label: 'RYNNÄKKÖ ' + rushDmg + '!!' };
        return enemy.intent;
      }
      var effInterval = (enemy.bossPhase >= 2) ? Math.max(2, enemy.bullChargeInterval - 1) : enemy.bullChargeInterval;
      var curProg = enemy.chargeProgress || 0;
      if (curProg > 0 || (enemy.chargeCounter || 0) >= effInterval - 1) {
        var bBlk = (enemy.chargeBlock || 10) + (enemy.bossPhase >= 2 ? 4 : 0);
        var nextStep = Math.min(windupTurns, curProg + 1);
        enemy.intent = {
          type: 'bull_charge',
          dmg: 0,
          block: bBlk,
          chargeStep: nextStep,
          chargeTotal: windupTurns,
          label: 'LATAA RYNNÄKKÖÄ (' + nextStep + '/' + windupTurns + ') +' + bBlk + ' suojaa'
        };
        return enemy.intent;
      }
    }

    // Telegraph spider spawning a mini spider every 3rd turn!
    if (enemy.spawnInterval > 0 && (enemy.spawnCounter || 0) >= enemy.spawnInterval - 1) {
      enemy.intent = { type: 'spawn', dmg: 0, block: 0, label: 'SYNNYTTÄÄ!' };
      return enemy.intent;
    }

    // Dark Academy Pimeävelho (Dark Wizard): high-dmg ranged bolts + Työntö + Manakirous
    if (enemy.isWizard) {
      var rw = Math.random();
      if (rw < 0.44) {
        var wd1 = Math.max(1, Math.round((enemy.dmgMin + Math.random() * (enemy.dmgMax - enemy.dmgMin)) * phaseMult * armMult));
        enemy.intent = { type: 'attack', dmg: wd1, block: 0, label: 'LOITSU ' + wd1 };
      } else if (rw < 0.60) {
        var wd2 = Math.max(2, Math.round(enemy.dmgMax * 1.32 * phaseMult * armMult));
        enemy.intent = { type: 'heavy', dmg: wd2, block: 0, label: 'PIMEÄ SALAMA ' + wd2 + '!' };
      } else if (rw < 0.80) {
        enemy.intent = { type: 'wizard_push', dmg: 0, block: 0, pushToDist: 2, label: 'TYÖNTÖ (2r)' };
      } else {
        var cAmt = enemy.manaCurseAmount || 3;
        var cTurns = enemy.manaCurseTurns || 3;
        enemy.intent = {
          type: 'mana_curse',
          dmg: 0,
          block: 0,
          curseAmount: cAmt,
          curseTurns: cTurns,
          label: 'MANAKIROUS (-' + cAmt + ' MAX)'
        };
      }
      return enemy.intent;
    }

    var r = Math.random();
    var isRanged = (enemy.attackRange || 1) > 1;
    var atkWord = isRanged ? 'AMPUU ' : 'HYÖKKÄÄ ';

    if (r < 0.50) {
      var d1 = Math.max(1, Math.round((enemy.dmgMin + Math.random() * (enemy.dmgMax - enemy.dmgMin)) * phaseMult * armMult));
      enemy.intent = { type: 'attack', dmg: d1, block: 0, label: atkWord + d1 };
    } else if (r < 0.76) {
      var d2 = Math.max(2, Math.round(enemy.dmgMax * 1.42 * phaseMult * armMult));
      enemy.intent = { type: 'heavy', dmg: d2, block: 0, label: 'RAJU ISKU ' + d2 + '!' };
    } else if (r < 0.90) {
      var blk = 6 + Math.floor(enemy.armor * 1.5);
      enemy.intent = { type: 'defend', dmg: 0, block: blk, label: 'PUOLUSTAA +' + blk };
    } else {
      var d3 = Math.max(2, Math.round(enemy.dmgMin * 0.95 * phaseMult * armMult));
      enemy.intent = { type: 'rend', dmg: d3, block: 4, label: 'ISKU ' + d3 + ' + SUOJA 4' };
    }
    return enemy.intent;
  }

  DF.Deck = {
    HAND_SIZE: HAND_SIZE,
    MIN_DECK_SIZE: MIN_DECK_SIZE,
    createInitial: createInitial,
    drawCards: drawCards,
    drawCardIntoSlot: drawCardIntoSlot,
    refillHand: refillHand,
    endTurnCycle: endTurnCycle,
    addCardToMaster: addCardToMaster,
    upgradeCard: upgradeCard,
    removeCard: removeCard,
    moveToReserve: moveToReserve,
    moveToActive: moveToActive,
    deleteFromReserve: deleteFromReserve,
    checkRequirement: checkRequirement,
    getCardStats: getCardStats,
    getTemplateCardStats: getTemplateCardStats,
    rollDraftChoices: rollDraftChoices,
    rollEnemyIntent: rollEnemyIntent
  };

})(window.DF);
