// DayZ-style multi-container grid inventory & Isaac-style stacking magic relics
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var nextUid = 1;

  function getTemplate(item) {
    if (!item || !item.templateId) return null;
    return DF.ITEMS[item.templateId] || null;
  }

  function createItem(templateId) {
    var tpl = DF.ITEMS[templateId];
    if (!tpl) {
      throw new Error('Unknown item templateId: ' + templateId);
    }
    return {
      uid: 'item_' + (nextUid++),
      id: tpl.id,
      templateId: tpl.id,
      name: tpl.name,
      category: tpl.category,
      icon: tpl.icon || null,
      w: tpl.w,
      h: tpl.h,
      rotated: false,
      x: -1,
      y: -1,
      durability: tpl.maxDurability != null ? tpl.maxDurability : null,
      maxDurability: tpl.maxDurability != null ? tpl.maxDurability : null,
      uses: tpl.maxUses != null ? tpl.maxUses : null,
      maxUses: tpl.maxUses != null ? tpl.maxUses : null
    };
  }

  function getItemSize(item) {
    if (!item) return { w: 0, h: 0 };
    return {
      w: item.rotated ? item.h : item.w,
      h: item.rotated ? item.w : item.h
    };
  }

  function isBroken(item) {
    return !!(item && item.maxDurability != null && item.durability <= 0);
  }

  function canPlace(container, item, x, y, rotated, ignoreUid) {
    if (!container || !item || container.w <= 0 || container.h <= 0) return false;
    var rot = rotated !== undefined ? !!rotated : !!item.rotated;
    var w = rot ? item.h : item.w;
    var h = rot ? item.w : item.h;

    if (x < 0 || y < 0 || x + w > container.w || y + h > container.h) {
      return false;
    }

    var items = container.items;
    for (var i = 0; i < items.length; i++) {
      var other = items[i];
      if (other.uid === item.uid || (ignoreUid && other.uid === ignoreUid)) {
        continue;
      }
      var os = getItemSize(other);
      if (x < other.x + os.w && x + w > other.x && y < other.y + os.h && y + h > other.y) {
        return false;
      }
    }
    return true;
  }

  function placeItem(container, item, x, y, rotated) {
    if (!container || !item) return false;
    var rot = rotated !== undefined ? !!rotated : !!item.rotated;
    if (!canPlace(container, item, x, y, rot, item.uid)) {
      return false;
    }

    // Remove existing reference if moving/rotating within same container
    var items = container.items;
    for (var i = items.length - 1; i >= 0; i--) {
      if (items[i].uid === item.uid) {
        items.splice(i, 1);
      }
    }

    item.x = x;
    item.y = y;
    item.rotated = rot;
    items.push(item);
    return true;
  }

  function findItem(inv, uid) {
    if (!inv || !uid) return null;

    if (inv.rightHand && inv.rightHand.uid === uid) {
      return { item: inv.rightHand, location: 'hand', containerKey: 'rightHand' };
    }
    if (inv.leftHand && inv.leftHand.uid === uid) {
      return { item: inv.leftHand, location: 'hand', containerKey: 'leftHand' };
    }

    var wornKeys = ['coat', 'belt', 'backpack'];
    for (var w = 0; w < wornKeys.length; w++) {
      var wk = wornKeys[w];
      if (inv.worn[wk] && inv.worn[wk].uid === uid) {
        return { item: inv.worn[wk], location: 'worn', containerKey: wk };
      }
    }

    var cKeys = ['belt', 'coat', 'backpack'];
    for (var c = 0; c < cKeys.length; c++) {
      var ck = cKeys[c];
      var cont = inv.containers[ck];
      if (!cont) continue;
      for (var i = 0; i < cont.items.length; i++) {
        if (cont.items[i].uid === uid) {
          return { item: cont.items[i], location: 'container', containerKey: ck, index: i };
        }
      }
    }

    return null;
  }

  function removeItem(inv, uid) {
    var found = findItem(inv, uid);
    if (!found) return null;

    var item = found.item;
    if (found.location === 'hand') {
      inv[found.containerKey] = null;
    } else if (found.location === 'worn') {
      inv.worn[found.containerKey] = null;
    } else if (found.location === 'container') {
      inv.containers[found.containerKey].items.splice(found.index, 1);
    }

    item.x = -1;
    item.y = -1;
    return {
      item: item,
      from: {
        location: found.location,
        containerKey: found.containerKey
      }
    };
  }

  function autoPlaceInOrder(inv, item, order) {
    if (!inv || !item) return { success: false, containerKey: null };

    for (var i = 0; i < order.length; i++) {
      var key = order[i];
      var cont = inv.containers[key];
      if (!cont || cont.w <= 0 || cont.h <= 0) continue;

      var orientations = item.w === item.h ? [false] : [false, true];
      for (var o = 0; o < orientations.length; o++) {
        var rot = orientations[o];
        for (var y = 0; y < cont.h; y++) {
          for (var x = 0; x < cont.w; x++) {
            if (canPlace(cont, item, x, y, rot, item.uid)) {
              placeItem(cont, item, x, y, rot);
              return { success: true, containerKey: key, x: x, y: y, rotated: rot };
            }
          }
        }
      }
    }

    return { success: false, containerKey: null };
  }

  function autoPlace(inv, item) {
    return autoPlaceInOrder(inv, item, ['belt', 'coat', 'backpack']);
  }

  function makeContainerFromGarment(garment) {
    var tpl = getTemplate(garment);
    if (!tpl) return { w: 0, h: 0, items: [] };
    return {
      w: tpl.gridW || 0,
      h: tpl.gridH || 0,
      items: []
    };
  }

  function createInitial(classId, loadout) {
    var cls = DF.CLASSES[classId] || DF.CLASSES.soturi;
    var sg = cls.startingGear;
    var rHandId = (loadout && loadout.rightHand) ? loadout.rightHand : sg.rightHand;
    var lHandId = (loadout && loadout.leftHand) ? loadout.leftHand : sg.leftHand;
    var allowedCats = (loadout && Array.isArray(loadout.allowedWeaponCategories) && loadout.allowedWeaponCategories.length > 0)
      ? loadout.allowedWeaponCategories
      : null;

    var coat = sg.coat ? createItem(sg.coat) : null;
    var belt = sg.belt ? createItem(sg.belt) : null;
    var backpack = sg.backpack ? createItem(sg.backpack) : null;

    var inv = {
      rightHand: rHandId ? createItem(rHandId) : null,
      leftHand: lHandId ? createItem(lHandId) : null,
      worn: {
        coat: coat,
        belt: belt,
        backpack: backpack
      },
      containers: {
        coat: makeContainerFromGarment(coat),
        belt: makeContainerFromGarment(belt),
        backpack: makeContainerFromGarment(backpack)
      }
    };

    var packItems = sg.packItems || [];
    for (var i = 0; i < packItems.length; i++) {
      var pTpl = DF.ITEMS[packItems[i]];
      if (allowedCats && pTpl && pTpl.weaponCategory && allowedCats.indexOf(pTpl.weaponCategory) === -1) {
        continue;
      }
      var item = createItem(packItems[i]);
      // Put small 1x1 items into belt first, larger gear/provisions into backpack/coat first
      if (item.w === 1 && item.h === 1) {
        autoPlaceInOrder(inv, item, ['belt', 'coat', 'backpack']);
      } else {
        autoPlaceInOrder(inv, item, ['backpack', 'coat', 'belt']);
      }
    }

    return inv;
  }

  function equipHand(inv, handKey, item) {
    if (handKey !== 'leftHand' && handKey !== 'rightHand') {
      return { ok: false, msg: 'Virheellinen kätipaikka.', displaced: [] };
    }

    var otherKey = handKey === 'rightHand' ? 'leftHand' : 'rightHand';
    var displaced = [];

    // Unequipping hand (item === null)
    if (!item) {
      var cur = inv[handKey];
      if (!cur) return { ok: true, msg: 'Käsi on jo tyhjä.', displaced: [] };
      inv[handKey] = null;
      var placedEmpty = autoPlace(inv, cur);
      if (!placedEmpty.success) {
        displaced.push(cur);
      }
      return {
        ok: true,
        msg: placedEmpty.success
          ? cur.name + ' siirretty laukkuun.'
          : cur.name + ' ei mahtunut laukkuun ja putosi maahan.',
        displaced: displaced
      };
    }

    var tpl = getTemplate(item);
    if (!tpl || !tpl.hands) {
      return { ok: false, msg: item.name + ' ei ole käteen otettava varuste.', displaced: [] };
    }

    // Remove item from wherever it currently resides in inventory
    removeItem(inv, item.uid);

    var isTwoHanded = tpl.hands === 2;
    var toStore = [];

    if (isTwoHanded) {
      // Canonically place 2H weapons in rightHand and clear leftHand
      if (inv.rightHand) {
        toStore.push(inv.rightHand);
        inv.rightHand = null;
      }
      if (inv.leftHand) {
        toStore.push(inv.leftHand);
        inv.leftHand = null;
      }
      inv.rightHand = item;
    } else {
      // If other hand currently holds a 2H weapon, unequip that 2H weapon
      if (inv[otherKey]) {
        var otherTpl = getTemplate(inv[otherKey]);
        if (otherTpl && otherTpl.hands === 2) {
          toStore.push(inv[otherKey]);
          inv[otherKey] = null;
        }
      }
      // Unequip current item in target hand
      if (inv[handKey]) {
        toStore.push(inv[handKey]);
        inv[handKey] = null;
      }
      inv[handKey] = item;
    }

    item.x = -1;
    item.y = -1;
    item.rotated = false;

    for (var i = 0; i < toStore.length; i++) {
      var oldItem = toStore[i];
      var res = autoPlace(inv, oldItem);
      if (!res.success) {
        displaced.push(oldItem);
      }
    }

    var handLabel = isTwoHanded ? 'molempiin käsiin' : (handKey === 'rightHand' ? 'oikeaan käteen' : 'vasempaan käteen');
    var msg = item.name + ' otettu ' + handLabel + '.';
    if (displaced.length > 0) {
      msg += ' ' + displaced.length + ' esine(ttä) ei mahtunut reppuun.';
    }
    return { ok: true, msg: msg, displaced: displaced };
  }

  function equipContainerGarment(inv, slotKey, newGarment) {
    if (slotKey !== 'coat' && slotKey !== 'belt' && slotKey !== 'backpack') {
      return { ok: false, oldGarment: null, overflow: [], msg: 'Virheellinen varustepaikka.' };
    }
    if (!newGarment) {
      return { ok: false, oldGarment: null, overflow: [], msg: 'Ei varustetta puettavaksi.' };
    }

    var newTpl = getTemplate(newGarment);
    if (!newTpl || newTpl.equipSlot !== slotKey) {
      return { ok: false, oldGarment: null, overflow: [], msg: newGarment.name + ' ei sovi tähän paikkaan.' };
    }

    // Remove newGarment from its previous spot in inventory so its space is freed
    removeItem(inv, newGarment.uid);

    var oldGarment = inv.worn[slotKey];
    var oldItems = inv.containers[slotKey] ? inv.containers[slotKey].items.slice() : [];

    inv.worn[slotKey] = newGarment;
    newGarment.x = -1;
    newGarment.y = -1;
    newGarment.rotated = false;

    inv.containers[slotKey] = {
      w: newTpl.gridW || 0,
      h: newTpl.gridH || 0,
      items: []
    };

    var overflow = [];
    var fallbackOrder = [slotKey];
    var allSlots = ['belt', 'coat', 'backpack'];
    for (var s = 0; s < allSlots.length; s++) {
      if (allSlots[s] !== slotKey) fallbackOrder.push(allSlots[s]);
    }

    // Re-fit old contents: try exact previous coords first, then anywhere in new/other containers
    for (var i = 0; i < oldItems.length; i++) {
      var it = oldItems[i];
      if (it.x >= 0 && it.y >= 0 && canPlace(inv.containers[slotKey], it, it.x, it.y, it.rotated, it.uid)) {
        placeItem(inv.containers[slotKey], it, it.x, it.y, it.rotated);
      } else {
        var placed = autoPlaceInOrder(inv, it, fallbackOrder);
        if (!placed.success) {
          it.x = -1;
          it.y = -1;
          overflow.push(it);
        }
      }
    }

    // Try to store the replaced garment into containers
    if (oldGarment) {
      oldGarment.x = -1;
      oldGarment.y = -1;
      oldGarment.rotated = false;
      var placedOld = autoPlaceInOrder(inv, oldGarment, ['backpack', 'coat', 'belt']);
      if (!placedOld.success) {
        overflow.push(oldGarment);
      }
    }

    var msg = 'Puit yllesi: ' + newGarment.name + ' (' + newTpl.gridW + '×' + newTpl.gridH + ').';
    if (overflow.length > 0) {
      msg += ' ' + overflow.length + ' esine(ttä) ei mahtunut mukaan ja jäi maahan!';
    }

    return {
      ok: true,
      oldGarment: oldGarment,
      overflow: overflow,
      msg: msg
    };
  }

  function damageDurability(item, amount) {
    if (!item || item.durability == null || amount <= 0) return 0;
    var prev = item.durability;
    item.durability = Math.max(0, item.durability - amount);
    return prev - item.durability;
  }

  function getAllItems(inv) {
    if (!inv) return [];
    var list = [];
    if (inv.rightHand) list.push(inv.rightHand);
    if (inv.leftHand) list.push(inv.leftHand);

    var wornKeys = ['coat', 'belt', 'backpack'];
    for (var w = 0; w < wornKeys.length; w++) {
      if (inv.worn[wornKeys[w]]) list.push(inv.worn[wornKeys[w]]);
    }

    var cKeys = ['coat', 'belt', 'backpack'];
    for (var c = 0; c < cKeys.length; c++) {
      var cont = inv.containers[cKeys[c]];
      if (cont && cont.items) {
        for (var i = 0; i < cont.items.length; i++) {
          list.push(cont.items[i]);
        }
      }
    }
    return list;
  }

  function repairAllGear(inv, amount) {
    if (!inv || amount <= 0) return 0;
    var all = getAllItems(inv);
    var count = 0;
    for (var i = 0; i < all.length; i++) {
      var it = all[i];
      if (it.maxDurability != null && it.durability < it.maxDurability) {
        it.durability = Math.min(it.maxDurability, it.durability + amount);
        count++;
      }
    }
    return count;
  }

  function getMagicSummary(inv) {
    var counts = {
      blood_chalice: 0,
      ember_eye: 0,
      mirror_shard: 0,
      void_idol: 0,
      bone_dice: 0
    };
    var totalRelics = 0;

    if (inv) {
      var carried = [];
      if (inv.rightHand) carried.push(inv.rightHand);
      if (inv.leftHand) carried.push(inv.leftHand);

      var cKeys = ['coat', 'belt', 'backpack'];
      for (var c = 0; c < cKeys.length; c++) {
        var cont = inv.containers[cKeys[c]];
        if (cont && cont.items) {
          for (var i = 0; i < cont.items.length; i++) {
            carried.push(cont.items[i]);
          }
        }
      }

      for (var j = 0; j < carried.length; j++) {
        var it = carried[j];
        if (it && it.category === 'relic') {
          totalRelics++;
          var tpl = getTemplate(it);
          if (tpl && tpl.relicId && counts.hasOwnProperty(tpl.relicId)) {
            counts[tpl.relicId]++;
          }
        }
      }
    }

    var damageMult = 1 + 0.18 * counts.void_idol * totalRelics;
    var critBonus = 0.10 * counts.void_idol * totalRelics;
    var headArmAccBonus = 22 * counts.bone_dice;
    var reflectRatio = Math.min(0.95, 0.40 * counts.mirror_shard);
    var wearReduction = Math.pow(0.5, counts.mirror_shard);
    var lightFromEmber = counts.ember_eye > 0;
    var emberBurstDmg = 12 * counts.ember_eye;
    var bloodHealHp = 6 * counts.blood_chalice;
    var bloodHealThirst = 5 * counts.blood_chalice;
    var diceStamina = 15 * counts.bone_dice;
    var diceMana = 12 * counts.bone_dice;

    return {
      totalRelics: totalRelics,
      counts: counts,
      damageMult: damageMult,
      critBonus: critBonus,
      headArmAccBonus: headArmAccBonus,
      reflectRatio: reflectRatio,
      wearReduction: wearReduction,
      lightFromEmber: lightFromEmber,
      emberBurstDmg: emberBurstDmg,
      bloodHealHp: bloodHealHp,
      bloodHealThirst: bloodHealThirst,
      diceStamina: diceStamina,
      diceMana: diceMana
    };
  }

  function useConsumable(state, uid, targetUid) {
    if (!state || !state.player || state.player.dead) {
      return { ok: false, log: 'Et voi käyttää esinettä nyt.' };
    }
    var found = findItem(state.inventory, uid);
    if (!found) {
      return { ok: false, log: 'Esinettä ei löytynyt.' };
    }

    var item = found.item;
    var tpl = getTemplate(item);
    if (!tpl || tpl.category !== 'consumable') {
      return { ok: false, log: item.name + ' ei ole käytettävä esine.' };
    }

    var p = state.player;
    var effects = [];

    if (tpl.repairOne) {
      if (!targetUid) {
        return { ok: false, needsTarget: true, log: 'Valitse yksi korjattava varuste.' };
      }
      var targetFound = findItem(state.inventory, targetUid);
      if (!targetFound || !targetFound.item || targetFound.item.maxDurability == null) {
        return { ok: false, log: 'Valittua esinettä ei voi korjata.' };
      }
      var tItem = targetFound.item;
      if (tItem.durability >= tItem.maxDurability) {
        return { ok: false, log: tItem.name + ' on jo täydessä kunnossa.' };
      }
      var prevDur = tItem.durability;
      tItem.durability = Math.min(tItem.maxDurability, tItem.durability + tpl.repairOne);
      var gainedDur = tItem.durability - prevDur;
      effects.push('korjasi ' + tItem.name + ' (+' + gainedDur + ' → ' + tItem.durability + '/' + tItem.maxDurability + ')');
    }

    if (tpl.hunger) {
      p.hunger = Math.max(0, Math.min(100, p.hunger + tpl.hunger));
      effects.push((tpl.hunger > 0 ? '+' : '') + tpl.hunger + ' nälkä');
    }
    if (tpl.thirst) {
      p.thirst = Math.max(0, Math.min(100, p.thirst + tpl.thirst));
      effects.push((tpl.thirst > 0 ? '+' : '') + tpl.thirst + ' jano');
    }
    if (tpl.hp) {
      var prevHp = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + tpl.hp);
      effects.push('+' + (p.hp - prevHp) + ' HP');
    }
    if (tpl.mana) {
      var prevMana = p.mana;
      p.mana = Math.min(p.maxMana, p.mana + tpl.mana);
      effects.push('+' + (p.mana - prevMana) + ' Mana');
    }
    if (tpl.repairAll) {
      var repaired = repairAllGear(state.inventory, tpl.repairAll);
      effects.push('korjasi ' + repaired + ' varustetta (+' + tpl.repairAll + ')');
    }

    if (item.uses == null) item.uses = 1;
    item.uses -= 1;

    var removed = false;
    if (item.uses <= 0) {
      removeItem(state.inventory, uid);
      removed = true;
    }

    var msg = 'Käytit: ' + item.name + (effects.length ? ' (' + effects.join(', ') + ')' : '') + '.';
    if (!removed && item.maxUses > 1) {
      msg += ' Jäljellä ' + item.uses + '/' + item.maxUses + '.';
    }

    if (DF.Combat && typeof DF.Combat.addLog === 'function') {
      DF.Combat.addLog(state, msg, 'loot');
    }

    return { ok: true, log: msg, consumed: removed };
  }

  DF.Inventory = {
    getTemplate: getTemplate,
    createItem: createItem,
    getItemSize: getItemSize,
    isBroken: isBroken,
    createInitial: createInitial,
    canPlace: canPlace,
    placeItem: placeItem,
    removeItem: removeItem,
    findItem: findItem,
    autoPlace: autoPlace,
    equipHand: equipHand,
    equipContainerGarment: equipContainerGarment,
    damageDurability: damageDurability,
    repairAllGear: repairAllGear,
    getAllItems: getAllItems,
    getMagicSummary: getMagicSummary,
    useConsumable: useConsumable
  };
})(window.DF);
