// Procedural dungeon generator & spatial helpers
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var ODD_SIZES = [13, 15, 17, 19, 21, 23];
  var ACADEMY_ODD_SIZES = [15, 17, 19, 21, 23];

  // Every 3 floors changes biome: 1-3 Crypt, 4-6 Dark Academy (cycles every 3 floors)
  function getThemeForDepth(depth) {
    var d = Math.max(1, depth || 1);
    var actIndex = Math.floor((d - 1) / 3);
    return (actIndex % 2 === 1) ? 'academy' : 'crypt';
  }

  var CHEST_SURVIVAL_POOL = [
    'dried_meat',
    'dried_meat',
    'waterskin',
    'health_potion',
    'mana_potion',
    'whetstone',
    'torch'
  ];

  var CHEST_GEAR_POOL = [
    'iron_sword',
    'rusty_dagger',
    'orc_cleaver',
    'wood_shield',
    'iron_shield',
    'oak_staff',
    'birch_staff',
    'short_bow',
    'long_bow',
    'chain_tunic',
    'mage_robe',
    'leather_coat',
    'expedition_pack'
  ];

  var ORC_SURVIVAL_POOL = [
    'dried_meat',
    'dried_meat',
    'waterskin',
    'health_potion',
    'mana_potion',
    'whetstone',
    'torch'
  ];

  var ORC_GEAR_POOL = [
    'orc_cleaver',
    'orc_cleaver',
    'rusty_dagger',
    'iron_sword',
    'short_bow',
    'wood_shield',
    'iron_shield'
  ];

  var SKELETON_GEAR_POOL = [
    'short_bow',
    'short_bow',
    'long_bow',
    'rusty_dagger',
    'oak_staff',
    'leather_coat',
    'torch'
  ];

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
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

  function manhattan(x0, y0, x1, y1) {
    return Math.abs(x1 - x0) + Math.abs(y1 - y0);
  }

  // Manhattan distance for grid tactical combat (1 = orthogonal adjacent, 2 = 2 tiles straight for spear)
  function tileDist(x0, y0, x1, y1) {
    return Math.abs(x1 - x0) + Math.abs(y1 - y0);
  }

  function distance(x0, y0, x1, y1) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function inBounds(dungeon, x, y) {
    return !!dungeon && x >= 0 && y >= 0 && x < dungeon.width && y < dungeon.height;
  }

  function isWalkable(dungeon, x, y) {
    if (!inBounds(dungeon, x, y)) return false;
    if (dungeon.grid[y][x] === DF.TILE.WALL) return false;
    if (getClosedDoorAt(dungeon, x, y)) return false;
    return true;
  }

  function getDoorAt(dungeon, x, y) {
    if (!dungeon || !dungeon.doors) return null;
    for (var i = 0; i < dungeon.doors.length; i++) {
      var dr = dungeon.doors[i];
      if (dr.x === x && dr.y === y) return dr;
    }
    return null;
  }

  function getClosedDoorAt(dungeon, x, y) {
    var dr = getDoorAt(dungeon, x, y);
    return (dr && !dr.opened) ? dr : null;
  }

  function getEnemyAt(dungeon, x, y) {
    if (!dungeon || !dungeon.enemies) return null;
    for (var i = 0; i < dungeon.enemies.length; i++) {
      var e = dungeon.enemies[i];
      if (e.hp > 0 && e.x === x && e.y === y) return e;
    }
    return null;
  }

  function getChestAt(dungeon, x, y) {
    if (!dungeon || !dungeon.chests) return null;
    for (var i = 0; i < dungeon.chests.length; i++) {
      var c = dungeon.chests[i];
      if (c.x === x && c.y === y) return c;
    }
    return null;
  }

  function getLootAt(dungeon, x, y) {
    if (!dungeon || !dungeon.lootPiles) return null;
    for (var i = 0; i < dungeon.lootPiles.length; i++) {
      var p = dungeon.lootPiles[i];
      if (p.x === x && p.y === y && p.items && p.items.length > 0) return p;
    }
    return null;
  }

  function getPedestalAt(dungeon, x, y) {
    if (!dungeon || !dungeon.pedestal) return null;
    var ped = dungeon.pedestal;
    if (ped.x === x && ped.y === y) return ped;
    return null;
  }

  function isRelicRoomTile(dungeon, x, y) {
    if (!dungeon || !dungeon.relicRoom) return false;
    var rr = dungeon.relicRoom;
    return x >= rr.x && x < rr.x + rr.w && y >= rr.y && y < rr.y + rr.h;
  }

  function isRelicWall(dungeon, wx, wy) {
    if (!dungeon || !dungeon.relicRoom) return false;
    var rr = dungeon.relicRoom;
    if (wx < rr.x - 1 || wx > rr.x + rr.w || wy < rr.y - 1 || wy > rr.y + rr.h) {
      return false;
    }
    // Wall tile is gilded if it directly borders a Relic Room floor tile or a Relic Door frame
    var dirs = DF.DIRS;
    for (var i = 0; i < dirs.length; i++) {
      var nx = wx + dirs[i].dx;
      var ny = wy + dirs[i].dy;
      if (nx >= rr.x && nx < rr.x + rr.w && ny >= rr.y && ny < rr.y + rr.h) {
        if (dungeon.grid[ny] && dungeon.grid[ny][nx] !== DF.TILE.WALL) {
          return true;
        }
      }
    }
    if (dungeon.doors) {
      for (var dIdx = 0; dIdx < dungeon.doors.length; dIdx++) {
        var dr = dungeon.doors[dIdx];
        if (dr.kind && dr.kind !== 'relic') continue;
        if (Math.abs(wx - dr.x) + Math.abs(wy - dr.y) === 1) {
          return true;
        }
      }
    }
    return false;
  }

  // Bresenham grid line-of-sight
  function hasLineOfSight(dungeon, x0, y0, x1, y1) {
    if (!inBounds(dungeon, x0, y0) || !inBounds(dungeon, x1, y1)) return false;
    if (x0 === x1 && y0 === y1) return true;

    var dx = Math.abs(x1 - x0);
    var dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1;
    var sy = y0 < y1 ? 1 : -1;
    var err = dx - dy;

    var cx = x0;
    var cy = y0;

    while (cx !== x1 || cy !== y1) {
      var prevX = cx;
      var prevY = cy;
      var e2 = 2 * err;
      var stepX = false;
      var stepY = false;

      if (e2 > -dy) {
        err -= dy;
        cx += sx;
        stepX = true;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
        stepY = true;
      }

      // Prevent seeing diagonally through two corner-touching solid walls
      if (stepX && stepY) {
        if (
          dungeon.grid[prevY][cx] === DF.TILE.WALL &&
          dungeon.grid[cy][prevX] === DF.TILE.WALL
        ) {
          return false;
        }
      }

      if (cx === x1 && cy === y1) {
        return true;
      }

      if (dungeon.grid[cy][cx] === DF.TILE.WALL || getClosedDoorAt(dungeon, cx, cy)) {
        return false;
      }
    }

    return true;
  }

  function isItemAllowed(templateId, allowedCats) {
    if (!allowedCats || allowedCats.length === 0) return true;
    var tpl = (DF.ITEMS && templateId) ? DF.ITEMS[templateId] : null;
    if (!tpl || !tpl.weaponCategory) return true;
    return allowedCats.indexOf(tpl.weaponCategory) !== -1;
  }

  function filterItemPool(pool, allowedCats) {
    if (!pool || pool.length === 0) return [];
    if (!allowedCats || allowedCats.length === 0) return pool.slice();
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      if (isItemAllowed(pool[i], allowedCats)) {
        out.push(pool[i]);
      }
    }
    return out;
  }

  function pickAllowedItemId(pool, allowedCats, fallbackPool) {
    var filtered = filterItemPool(pool, allowedCats);
    if (filtered.length > 0) return pick(filtered);
    if (fallbackPool) {
      var fb = filterItemPool(fallbackPool, allowedCats);
      if (fb.length > 0) return pick(fb);
    }
    return null;
  }

  function pushAllowedLoot(items, pool, allowedCats, fallbackPool) {
    var id = pickAllowedItemId(pool, allowedCats, fallbackPool);
    if (id) {
      items.push(DF.Inventory.createItem(id));
    }
  }

  function rollLoot(depth, source, allowedWeaponCategories) {
    depth = Math.max(1, depth || 1);
    var items = [];

    if (source === 'chest') {
      // 1-2 survival items
      var survivalCount = Math.random() < 0.65 ? 2 : 1;
      for (var i = 0; i < survivalCount; i++) {
        items.push(DF.Inventory.createItem(pick(CHEST_SURVIVAL_POOL)));
      }

      // Gear / weapon / bigger pack / coat (Magic relics are now exclusive to Relic Rooms!)
      var gearChance = Math.min(0.82, 0.58 + (depth - 1) * 0.05);
      if (Math.random() < gearChance) {
        pushAllowedLoot(items, CHEST_GEAR_POOL, allowedWeaponCategories);
      }
    } else if (source === 'skeleton') {
      if (Math.random() < 0.72) {
        items.push(DF.Inventory.createItem(pick(ORC_SURVIVAL_POOL)));
      }
      var skGearChance = Math.min(0.55, 0.35 + (depth - 1) * 0.04);
      if (Math.random() < skGearChance) {
        pushAllowedLoot(items, SKELETON_GEAR_POOL, allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (items.length === 0) {
        pushAllowedLoot(items, ['short_bow', 'mana_potion', 'waterskin'], allowedWeaponCategories);
      }
    } else if (source === 'spider') {
      if (Math.random() < 0.78) {
        items.push(DF.Inventory.createItem(pick(['health_potion', 'mana_potion', 'waterskin', 'dried_meat', 'whetstone'])));
      }
      if (Math.random() < 0.40) {
        pushAllowedLoot(items, ['rusty_dagger', 'short_bow', 'oak_staff', 'leather_belt', 'torch'], allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (items.length === 0) {
        items.push(DF.Inventory.createItem(pick(['health_potion', 'mana_potion', 'waterskin'])));
      }
    } else if (source === 'mini_spider') {
      if (Math.random() < 0.25) {
        items.push(DF.Inventory.createItem(pick(['health_potion', 'mana_potion'])));
      }
    } else if (source === 'ghost') {
      // Magical / arcane drops — prime source of staffs, robes & mana potions!
      if (Math.random() < 0.80) {
        items.push(DF.Inventory.createItem(pick(['mana_potion', 'mana_potion', 'health_potion', 'whetstone'])));
      }
      if (Math.random() < 0.58) {
        pushAllowedLoot(items, ['oak_staff', 'birch_staff', 'mage_robe', 'rusty_dagger', 'short_bow'], allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (items.length === 0) {
        pushAllowedLoot(items, ['oak_staff', 'mana_potion'], allowedWeaponCategories);
      }
    } else if (source === 'dark_wizard') {
      // Dark Academy wizard drops (existing items only for prototype)
      if (Math.random() < 0.80) {
        items.push(DF.Inventory.createItem(pick(['mana_potion', 'mana_potion', 'health_potion', 'whetstone'])));
      }
      if (Math.random() < 0.50) {
        pushAllowedLoot(items, ['oak_staff', 'birch_staff', 'mage_robe', 'rusty_dagger', 'short_bow', 'long_bow'], allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (items.length === 0) {
        items.push(DF.Inventory.createItem('mana_potion'));
      }
    } else if (source === 'boss_minotaur') {
      // Boss hoard: guaranteed top-tier gear + armor/pack + survival supplies!
      pushAllowedLoot(items, ['orc_cleaver', 'iron_shield', 'long_bow', 'birch_staff'], allowedWeaponCategories, CHEST_GEAR_POOL);
      pushAllowedLoot(items, ['chain_tunic', 'expedition_pack', 'mage_robe', 'iron_shield'], allowedWeaponCategories, CHEST_GEAR_POOL);
      items.push(DF.Inventory.createItem('health_potion'));
      items.push(DF.Inventory.createItem(pick(['whetstone', 'mana_potion', 'dried_meat'])));
    } else {
      // 'orc' drop
      if (Math.random() < 0.78) {
        items.push(DF.Inventory.createItem(pick(ORC_SURVIVAL_POOL)));
      }
      var orcGearChance = Math.min(0.45, 0.25 + (depth - 1) * 0.04);
      if (Math.random() < orcGearChance) {
        pushAllowedLoot(items, ORC_GEAR_POOL, allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      // Guarantee at least 1 drop so killing an orc is rewarding
      if (items.length === 0) {
        items.push(DF.Inventory.createItem(pick(['dried_meat', 'health_potion', 'whetstone'])));
      }
    }

    return items;
  }

  function carveCorridor(grid, x0, y0, x1, y1, width, height, straighter) {
    var cx = x0;
    var cy = y0;
    var horizFirst = Math.random() < 0.5;

    function clampCarve(x, y) {
      if (x >= 1 && x <= width - 2 && y >= 1 && y <= height - 2) {
        grid[y][x] = DF.TILE.FLOOR;
      }
    }

    // Winding corridor: occasionally insert an intermediate bend (less zigzag in Academy for long library aisles)
    var bendChance = straighter ? 0.16 : 0.55;
    if (Math.abs(x1 - x0) >= 4 && Math.abs(y1 - y0) >= 4 && Math.random() < bendChance) {
      var midX = Math.max(1, Math.min(width - 2, Math.floor((x0 + x1) / 2) + randInt(-1, 1)));
      var midY = Math.max(1, Math.min(height - 2, Math.floor((y0 + y1) / 2) + randInt(-1, 1)));
      carveCorridor(grid, x0, y0, midX, midY, width, height, straighter);
      carveCorridor(grid, midX, midY, x1, y1, width, height, straighter);
      return;
    }

    if (horizFirst) {
      while (cx !== x1) {
        clampCarve(cx, cy);
        cx += cx < x1 ? 1 : -1;
      }
      while (cy !== y1) {
        clampCarve(cx, cy);
        cy += cy < y1 ? 1 : -1;
      }
    } else {
      while (cy !== y1) {
        clampCarve(cx, cy);
        cy += cy < y1 ? 1 : -1;
      }
      while (cx !== x1) {
        clampCarve(cx, cy);
        cx += cx < x1 ? 1 : -1;
      }
    }
    clampCarve(x1, y1);
  }

  function bfsDistances(grid, width, height, startPos) {
    var dist = [];
    for (var y = 0; y < height; y++) {
      var row = [];
      for (var x = 0; x < width; x++) row.push(-1);
      dist.push(row);
    }

    var queue = [{ x: startPos.x, y: startPos.y }];
    dist[startPos.y][startPos.x] = 0;
    var head = 0;

    while (head < queue.length) {
      var cur = queue[head++];
      var d = dist[cur.y][cur.x];
      for (var i = 0; i < DF.DIRS.length; i++) {
        var nx = cur.x + DF.DIRS[i].dx;
        var ny = cur.y + DF.DIRS[i].dy;
        if (nx > 0 && ny > 0 && nx < width - 1 && ny < height - 1) {
          if (grid[ny][nx] !== DF.TILE.WALL && dist[ny][nx] === -1) {
            dist[ny][nx] = d + 1;
            queue.push({ x: nx, y: ny });
          }
        }
      }
    }
    return dist;
  }

  function pickSafeStartDir(grid, width, height, startPos) {
    var bestDir = 0;
    var bestOpen = -1;

    for (var d = 0; d < DF.DIRS.length; d++) {
      var dir = DF.DIRS[d];
      var openSteps = 0;
      var cx = startPos.x + dir.dx;
      var cy = startPos.y + dir.dy;
      while (
        cx >= 0 && cy >= 0 && cx < width && cy < height &&
        grid[cy][cx] !== DF.TILE.WALL &&
        openSteps < 8
      ) {
        openSteps++;
        cx += dir.dx;
        cy += dir.dy;
      }
      if (openSteps > bestOpen) {
        bestOpen = openSteps;
        bestDir = d;
      }
    }
    return bestDir;
  }

  var nextDynamicEnemyId = 1;

  function createEnemy(templateId, depth, x, y, idSuffix) {
    depth = Math.max(1, depth || 1);
    var tpl = (DF.MONSTERS && DF.MONSTERS[templateId]) || DF.MONSTERS.orc;
    var hpJitter = tpl.isSummon ? randInt(-1, 2) : randInt(-3, 4);
    var maxHp = Math.max(tpl.isSummon ? 8 : 18, tpl.baseHp + (depth - 1) * tpl.hpPerFloor + hpJitter);
    var dmgMin = tpl.baseDmgMin + (depth - 1) * tpl.dmgPerFloor;
    var dmgMax = tpl.baseDmgMax + (depth - 1) * tpl.dmgPerFloor;
    var armor = tpl.baseArmor + (depth - 1) * tpl.armorPerFloor;
    var name = tpl.name;
    if (tpl.id === 'orc' && (depth >= 3 || (depth === 2 && Math.random() < 0.35))) {
      name = 'Syväörkki';
    } else if (tpl.id === 'skeleton' && (depth >= 3 || (depth === 2 && Math.random() < 0.35))) {
      name = 'Kalmaluuranko';
    } else if (tpl.id === 'spider' && (depth >= 3 || (depth === 2 && Math.random() < 0.35))) {
      name = 'Myrkkyhämähäkki';
    } else if (tpl.id === 'ghost' && (depth >= 3 || (depth === 2 && Math.random() < 0.35))) {
      name = 'Kalmahaamu';
    } else if (tpl.id === 'boss_minotaur' && depth >= 6) {
      name = 'Veriminotauri';
    }

    return {
      id: tpl.id + '_' + depth + '_' + (idSuffix != null ? idSuffix : ('dyn_' + (nextDynamicEnemyId++))),
      templateId: tpl.id,
      name: name,
      isBoss: !!tpl.isBoss,
      bossPhase: 1,
      x: x,
      y: y,
      hp: maxHp,
      maxHp: maxHp,
      dmgMin: dmgMin,
      dmgMax: dmgMax,
      armor: armor,
      attackRange: tpl.attackRange || 1,
      poisonTurns: tpl.poisonTurns || 0,
      poisonDmg: tpl.poisonDmg || 0,
      spawnInterval: tpl.spawnInterval || 0,
      spawnTemplateId: tpl.spawnTemplateId || null,
      spawnCounter: 0,
      bullChargeInterval: tpl.bullChargeInterval || 0,
      chargeWindupTurns: tpl.chargeWindupTurns || (tpl.bullChargeInterval ? 2 : 0),
      chargeBlock: tpl.chargeBlock || 0,
      chargeMult: tpl.chargeMult || 2.0,
      chargeRange: tpl.chargeRange || 4,
      wallCrashDmg: tpl.wallCrashDmg || 12,
      chargeCounter: 0,
      chargeProgress: 0,
      charged: false,
      chargeDirX: 0,
      chargeDirY: 0,
      invisibleBeyond: tpl.invisibleBeyond || 0,
      physicalResist: tpl.physicalResist || 0,
      manaDrain: tpl.manaDrain || 0,
      isWizard: !!tpl.isWizard,
      manaCurseAmount: tpl.manaCurseAmount || 0,
      manaCurseTurns: tpl.manaCurseTurns || 0,
      isSummon: !!tpl.isSummon,
      block: 0,
      wounds: {
        stunned: 0,
        bleeding: 0,
        crippled_arms: 0,
        crippled_legs: 0
      },
      moveToggle: false,
      alerted: false,
      hurtTimer: 0,
      attackTimer: 0
    };
  }

  function generate(depth, allowedWeaponCategories) {
    depth = Math.max(1, depth || 1);
    var theme = getThemeForDepth(depth);
    var isAcademy = theme === 'academy';
    var biomeMeta = (DF.BIOMES && DF.BIOMES[theme]) || { name: isAcademy ? 'Pimeä Akatemia' : 'Krypta' };

    var width = pick(isAcademy ? ACADEMY_ODD_SIZES : ODD_SIZES);
    var height = pick(isAcademy ? ACADEMY_ODD_SIZES : ODD_SIZES);

    // Initialize solid wall grid
    var grid = [];
    for (var y = 0; y < height; y++) {
      var row = [];
      for (var x = 0; x < width; x++) {
        row.push(DF.TILE.WALL);
      }
      grid.push(row);
    }

    // Place rooms (Academy includes grander study halls on larger maps while keeping 1-tile wall spacing)
    var area = width * height;
    var targetRooms = isAcademy
      ? Math.max(4, Math.min(8, Math.round(area / 50)))
      : Math.max(4, Math.min(10, Math.round(area / 45)));
    var rooms = [];
    var attempts = targetRooms * 18;

    for (var a = 0; a < attempts && rooms.length < targetRooms; a++) {
      var allowGrandHall = isAcademy && rooms.length < 2 && width >= 17 && height >= 17;
      var minRoomDim = allowGrandHall ? 4 : 3;
      var maxRoomDim = allowGrandHall ? Math.min(6, width - 6) : Math.min(5, width - 4);
      var rw = randInt(minRoomDim, Math.max(minRoomDim, maxRoomDim));
      var rh = randInt(minRoomDim, Math.max(minRoomDim, Math.min(allowGrandHall ? 6 : 5, height - 4)));
      var rx = randInt(1, width - rw - 1);
      var ry = randInt(1, height - rh - 1);

      var overlaps = false;
      for (var r = 0; r < rooms.length; r++) {
        var o = rooms[r];
        if (rx <= o.x + o.w && rx + rw >= o.x && ry <= o.y + o.h && ry + rh >= o.y) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        rooms.push({
          x: rx,
          y: ry,
          w: rw,
          h: rh,
          cx: Math.floor(rx + rw / 2),
          cy: Math.floor(ry + rh / 2)
        });
      }
    }

    // Fallback: guarantee at least 2 rooms
    if (rooms.length < 2) {
      rooms = [
        { x: 1, y: 1, w: 3, h: 3, cx: 2, cy: 2 },
        { x: width - 4, y: height - 4, w: 3, h: 3, cx: width - 3, cy: height - 3 }
      ];
    }

    // Carve rooms
    for (var i = 0; i < rooms.length; i++) {
      var rm = rooms[i];
      for (var yy = rm.y; yy < rm.y + rm.h; yy++) {
        for (var xx = rm.x; xx < rm.x + rm.w; xx++) {
          grid[yy][xx] = DF.TILE.FLOOR;
        }
      }
    }

    // Connect all rooms via minimum-spanning-like chain + extra loops for interesting routes
    var connected = [rooms[0]];
    var remaining = rooms.slice(1);
    while (remaining.length > 0) {
      var bestIdx = 0;
      var bestConn = connected[0];
      var bestDist = Infinity;

      for (var ri = 0; ri < remaining.length; ri++) {
        for (var ci = 0; ci < connected.length; ci++) {
          var d = manhattan(remaining[ri].cx, remaining[ri].cy, connected[ci].cx, connected[ci].cy);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = ri;
            bestConn = connected[ci];
          }
        }
      }

      var nextRoom = remaining.splice(bestIdx, 1)[0];
      carveCorridor(grid, bestConn.cx, bestConn.cy, nextRoom.cx, nextRoom.cy, width, height, isAcademy);
      connected.push(nextRoom);
    }

    // Add 1-3 extra loop corridors so dungeon has flanking routes
    var extraLoops = Math.min(3, Math.max(1, Math.floor(rooms.length / 2)));
    for (var l = 0; l < extraLoops; l++) {
      var rA = pick(rooms);
      var rB = pick(rooms);
      if (rA !== rB) {
        carveCorridor(grid, rA.cx, rA.cy, rB.cx, rB.cy, width, height, isAcademy);
      }
    }

    // Enforce solid outer boundary
    for (var bx = 0; bx < width; bx++) {
      grid[0][bx] = DF.TILE.WALL;
      grid[height - 1][bx] = DF.TILE.WALL;
    }
    for (var by = 0; by < height; by++) {
      grid[by][0] = DF.TILE.WALL;
      grid[by][width - 1] = DF.TILE.WALL;
    }

    var startRoom = rooms[0];
    var startPos = { x: startRoom.cx, y: startRoom.cy };
    grid[startPos.y][startPos.x] = DF.TILE.FLOOR;

    // Verify 100% reachability via BFS
    var distMap = bfsDistances(grid, width, height, startPos);
    var reachableTiles = [];
    for (var fy = 1; fy < height - 1; fy++) {
      for (var fx = 1; fx < width - 1; fx++) {
        if (grid[fy][fx] !== DF.TILE.WALL) {
          if (distMap[fy][fx] === -1) {
            // Seal any unreachable floor pocket back into wall
            grid[fy][fx] = DF.TILE.WALL;
          } else {
            reachableTiles.push({ x: fx, y: fy, dist: distMap[fy][fx] });
          }
        }
      }
    }

    // Place stairs in the farthest reachable tile that backs onto a solid wall (mounted in the wall like a door!)
    reachableTiles.sort(function (a, b) {
      return b.dist - a.dist;
    });
    function pickStairsWall(tx, ty) {
      var best = null;
      var bestScore = -999;
      for (var d = 0; d < 4; d++) {
        var wx = tx + DF.DIRS[d].dx;
        var wy = ty + DF.DIRS[d].dy;
        if (!inBounds(wx, wy, width, height) || grid[wy][wx] !== DF.TILE.WALL) continue;
        // Prefer a wall that faces open floor directly in front of the stairs so it's clearly visible!
        var faceDx = -DF.DIRS[d].dx;
        var faceDy = -DF.DIRS[d].dy;
        var score = 0;
        for (var step = 1; step <= 4; step++) {
          var cx = tx + faceDx * step;
          var cy = ty + faceDy * step;
          if (inBounds(cx, cy, width, height) && grid[cy][cx] !== DF.TILE.WALL) {
            score += (step === 1 ? 10 : 3);
          } else {
            break;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          best = { wallX: wx, wallY: wy, faceDx: faceDx, faceDy: faceDy };
        }
      }
      return best;
    }

    var stairsTile = null;
    var stairsMount = null;
    for (var stc = 0; stc < reachableTiles.length; stc++) {
      var candS = reachableTiles[stc];
      var mnt = pickStairsWall(candS.x, candS.y);
      if (mnt) {
        stairsTile = candS;
        stairsMount = mnt;
        break;
      }
    }
    if (!stairsTile) {
      stairsTile = reachableTiles[0] || { x: startPos.x, y: startPos.y };
      stairsMount = pickStairsWall(stairsTile.x, stairsTile.y);
    }
    var stairs = {
      x: stairsTile.x,
      y: stairsTile.y,
      wallX: stairsMount ? stairsMount.wallX : undefined,
      wallY: stairsMount ? stairsMount.wallY : undefined,
      faceDx: stairsMount ? stairsMount.faceDx : 0,
      faceDy: stairsMount ? stairsMount.faceDy : 0
    };
    grid[stairs.y][stairs.x] = DF.TILE.STAIRS;

    var startDir = pickSafeStartDir(grid, width, height, startPos);

    // Track occupied special tiles
    var occupied = {};
    occupied[startPos.x + ',' + startPos.y] = true;
    occupied[stairs.x + ',' + stairs.y] = true;

    // =========================================================================
    // ISAAC-STYLE RELIC ROOM (Aarrekammio): 1 dedicated sanctuary per floor!
    // Exclusive home of Magic Relics (1 floating relic on central stone pedestal)
    // =========================================================================
    function countRoomExits(rm) {
      var exits = 0;
      for (var rx0 = rm.x; rx0 < rm.x + rm.w; rx0++) {
        if (rm.y - 1 >= 1 && grid[rm.y - 1][rx0] !== DF.TILE.WALL) exits++;
        if (rm.y + rm.h < height - 1 && grid[rm.y + rm.h][rx0] !== DF.TILE.WALL) exits++;
      }
      for (var ry0 = rm.y; ry0 < rm.y + rm.h; ry0++) {
        if (rm.x - 1 >= 1 && grid[ry0][rm.x - 1] !== DF.TILE.WALL) exits++;
        if (rm.x + rm.w < width - 1 && grid[ry0][rm.x + rm.w] !== DF.TILE.WALL) exits++;
      }
      return exits;
    }

    var relicRoom = null;
    var bestRelicScore = -99999;
    for (var rrIdx = 1; rrIdx < rooms.length; rrIdx++) {
      var candR = rooms[rrIdx];
      // Skip if stairs are inside this room
      if (
        stairs.x >= candR.x && stairs.x < candR.x + candR.w &&
        stairs.y >= candR.y && stairs.y < candR.y + candR.h
      ) {
        continue;
      }
      var rDist = distMap[candR.cy][candR.cx];
      if (rDist < 2) continue;
      var rExits = countRoomExits(candR);
      // Strongly prefer dead-end / 1-entrance branch rooms (classic Isaac Treasure Room feel!)
      var score = (rExits === 1 ? 60 : rExits === 2 ? 25 : 0) + Math.min(rDist, 12) * 2 + (candR.w * candR.h <= 16 ? 8 : 0);
      if (score > bestRelicScore) {
        bestRelicScore = score;
        relicRoom = {
          x: candR.x,
          y: candR.y,
          w: candR.w,
          h: candR.h,
          cx: candR.cx,
          cy: candR.cy
        };
      }
    }

    // Fallback on very small floors if every other room had stairs
    if (!relicRoom) {
      var fbTile = null;
      for (var rt = 0; rt < reachableTiles.length; rt++) {
        var rCand = reachableTiles[rt];
        if (!occupied[rCand.x + ',' + rCand.y] && rCand.dist >= 2) {
          fbTile = rCand;
          break;
        }
      }
      if (fbTile) {
        relicRoom = { x: fbTile.x, y: fbTile.y, w: 1, h: 1, cx: fbTile.x, cy: fbTile.y };
      }
    }

    function inRelicRoomBounds(tx, ty) {
      return !!(relicRoom && tx >= relicRoom.x && tx < relicRoom.x + relicRoom.w && ty >= relicRoom.y && ty < relicRoom.y + relicRoom.h);
    }

    var pedestal = null;
    var doors = [];
    var doorSeen = {};
    if (relicRoom && DF.RELIC_IDS && DF.RELIC_IDS.length > 0) {
      occupied[relicRoom.cx + ',' + relicRoom.cy] = true;
      pedestal = {
        id: 'pedestal_' + depth,
        x: relicRoom.cx,
        y: relicRoom.cy,
        items: [DF.Inventory.createItem(pick(DF.RELIC_IDS))],
        discovered: false
      };

      // Place closed ornate golden Treasure Door(s) in every corridor entrance bordering the Relic Room!
      function tryAddRelicDoor(dx, dy, axis) {
        if (dx <= 0 || dy <= 0 || dx >= width - 1 || dy >= height - 1) return;
        if (grid[dy][dx] === DF.TILE.WALL) return;
        var dk = dx + ',' + dy;
        if (doorSeen[dk]) return;
        if ((dx === startPos.x && dy === startPos.y) || (dx === stairs.x && dy === stairs.y)) return;
        doorSeen[dk] = true;
        occupied[dk] = true;
        doors.push({
          id: 'door_relic_' + depth + '_' + (doors.length + 1),
          x: dx,
          y: dy,
          axis: axis, // 'ew' blocks North-South passage; 'ns' blocks East-West passage
          kind: 'relic',
          opened: false,
          openProgress: 0
        });
      }

      for (var drx = relicRoom.x; drx < relicRoom.x + relicRoom.w; drx++) {
        tryAddRelicDoor(drx, relicRoom.y - 1, 'ew');
        tryAddRelicDoor(drx, relicRoom.y + relicRoom.h, 'ew');
      }
      for (var dry = relicRoom.y; dry < relicRoom.y + relicRoom.h; dry++) {
        tryAddRelicDoor(relicRoom.x - 1, dry, 'ns');
        tryAddRelicDoor(relicRoom.x + relicRoom.w, dry, 'ns');
      }
    }

    // =========================================================================
    // ROOM & CORRIDOR WOODEN DOORS: Divide rooms with framed wooden doors and
    // place random doorway chokepoints so part of the floor lies behind doors!
    // =========================================================================
    var woodDoorCount = 0;
    var maxWoodDoors = Math.max(4, Math.min(11, Math.round(rooms.length * 1.45)));

    function hasOrthogonalDoor(tx, ty) {
      return !!(
        doorSeen[(tx + 1) + ',' + ty] ||
        doorSeen[(tx - 1) + ',' + ty] ||
        doorSeen[tx + ',' + (ty + 1)] ||
        doorSeen[tx + ',' + (ty - 1)]
      );
    }

    function getFramedDoorAxis(tx, ty) {
      if (tx <= 0 || ty <= 0 || tx >= width - 1 || ty >= height - 1) return null;
      if (grid[ty][tx] !== DF.TILE.FLOOR) return null;
      if ((tx === startPos.x && ty === startPos.y) || (tx === stairs.x && ty === stairs.y)) return null;
      if (inRelicRoomBounds(tx, ty)) return null;
      var k = tx + ',' + ty;
      if (doorSeen[k] || hasOrthogonalDoor(tx, ty)) return null;

      var ewFrame =
        grid[ty][tx - 1] === DF.TILE.WALL &&
        grid[ty][tx + 1] === DF.TILE.WALL &&
        grid[ty - 1][tx] !== DF.TILE.WALL &&
        grid[ty + 1][tx] !== DF.TILE.WALL;
      if (ewFrame) return 'ew';

      var nsFrame =
        grid[ty - 1][tx] === DF.TILE.WALL &&
        grid[ty + 1][tx] === DF.TILE.WALL &&
        grid[ty][tx - 1] !== DF.TILE.WALL &&
        grid[ty][tx + 1] !== DF.TILE.WALL;
      if (nsFrame) return 'ns';

      return null;
    }

    function addWoodDoor(tx, ty, axis) {
      var dk = tx + ',' + ty;
      if (doorSeen[dk]) return false;
      doorSeen[dk] = true;
      occupied[dk] = true;
      woodDoorCount++;
      doors.push({
        id: 'door_wood_' + depth + '_' + woodDoorCount,
        x: tx,
        y: ty,
        axis: axis,
        kind: 'wood',
        opened: false,
        openProgress: 0
      });
      return true;
    }

    function getOpenReachableSet(extraBlockA, extraBlockB) {
      var seen = {};
      var q = [{ x: startPos.x, y: startPos.y }];
      var startK = startPos.x + ',' + startPos.y;
      seen[startK] = true;
      var head = 0;
      var count = 1;

      while (head < q.length) {
        var cur = q[head++];
        for (var di = 0; di < DF.DIRS.length; di++) {
          var nx = cur.x + DF.DIRS[di].dx;
          var ny = cur.y + DF.DIRS[di].dy;
          if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
          if (grid[ny][nx] === DF.TILE.WALL) continue;
          var nk = nx + ',' + ny;
          if (seen[nk] || doorSeen[nk] || nk === extraBlockA || nk === extraBlockB) continue;
          seen[nk] = true;
          count++;
          q.push({ x: nx, y: ny });
        }
      }
      return { seen: seen, count: count };
    }

    function collectRoomExits(rm) {
      var exits = [];
      var exitMap = {};
      function pushExit(ex, ey, expectedAxis) {
        if (ex <= 0 || ey <= 0 || ex >= width - 1 || ey >= height - 1) return;
        if (grid[ey][ex] === DF.TILE.WALL) return;
        var ek = ex + ',' + ey;
        if (exitMap[ek]) return;
        exitMap[ek] = true;
        exits.push({ x: ex, y: ey, axis: expectedAxis, key: ek });
      }
      for (var rx1 = rm.x; rx1 < rm.x + rm.w; rx1++) {
        pushExit(rx1, rm.y - 1, 'ew');
        pushExit(rx1, rm.y + rm.h, 'ew');
      }
      for (var ry1 = rm.y; ry1 < rm.y + rm.h; ry1++) {
        pushExit(rm.x - 1, ry1, 'ns');
        pushExit(rm.x + rm.w, ry1, 'ns');
      }
      return exits;
    }

    function isSameRoom(rA, rB) {
      return !!(rA && rB && rA.x === rB.x && rA.y === rB.y && rA.w === rB.w && rA.h === rB.h);
    }

    function canSealRoomCleanly(rm) {
      var exits = collectRoomExits(rm);
      if (exits.length === 0) return null;
      var toPlace = [];
      for (var ei = 0; ei < exits.length; ei++) {
        var ex = exits[ei];
        if (doorSeen[ex.key]) continue;
        var axis = getFramedDoorAxis(ex.x, ex.y);
        if (!axis || axis !== ex.axis) return null;
        // Make sure two exits we'd place on this room don't touch orthogonally
        for (var pi = 0; pi < toPlace.length; pi++) {
          if (manhattan(ex.x, ex.y, toPlace[pi].x, toPlace[pi].y) <= 1) return null;
        }
        toPlace.push({ x: ex.x, y: ex.y, axis: axis });
      }
      return toPlace.length > 0 ? toPlace : null;
    }

    // Pass 1: Randomly seal ~50-75% of cleanly sealable non-start, non-relic rooms
    var sealableRooms = [];
    for (var sri = 1; sri < rooms.length; sri++) {
      var sRm = rooms[sri];
      if (isSameRoom(sRm, relicRoom)) continue;
      if (canSealRoomCleanly(sRm)) {
        sealableRooms.push(sRm);
      }
    }
    shuffle(sealableRooms);

    var targetSealedRooms = sealableRooms.length > 0
      ? Math.max(1, Math.min(sealableRooms.length, Math.round(sealableRooms.length * (0.5 + Math.random() * 0.25))))
      : 0;
    var sealedRoomCount = 0;

    for (var sr = 0; sr < sealableRooms.length && sealedRoomCount < targetSealedRooms; sr++) {
      var placements = canSealRoomCleanly(sealableRooms[sr]);
      if (!placements) continue;
      if (sealedRoomCount >= 1 && woodDoorCount + placements.length > maxWoodDoors) continue;
      for (var pl = 0; pl < placements.length; pl++) {
        addWoodDoor(placements[pl].x, placements[pl].y, placements[pl].axis);
      }
      sealedRoomCount++;
    }

    // Pass 2: Partition floor so a substantial portion (38% - 62%) lies behind closed doors
    var totalFloorCount = Math.max(1, reachableTiles.length);
    var targetBehindRatio = 0.38 + Math.random() * 0.24;
    var openInfo = getOpenReachableSet(null, null);
    var behindRatio = 1 - (openInfo.count / totalFloorCount);

    function collectOpenDoorCandidates(openSeen) {
      var list = [];
      for (var cy0 = 1; cy0 < height - 1; cy0++) {
        for (var cx0 = 1; cx0 < width - 1; cx0++) {
          var ck = cx0 + ',' + cy0;
          if (!openSeen[ck]) continue;
          var ax = getFramedDoorAxis(cx0, cy0);
          if (!ax) continue;
          list.push({ x: cx0, y: cy0, axis: ax, key: ck });
        }
      }
      return list;
    }

    var guardIter = 0;
    while (behindRatio < targetBehindRatio && woodDoorCount < maxWoodDoors && guardIter++ < 8) {
      var cands = collectOpenDoorCandidates(openInfo.seen);
      if (cands.length === 0) break;

      var scored = [];
      for (var ci0 = 0; ci0 < cands.length; ci0++) {
        var c0 = cands[ci0];
        var afterOne = getOpenReachableSet(c0.key, null);
        var gain = openInfo.count - afterOne.count;
        // Keep at least a comfortable starting pocket (~6 tiles) unless almost nothing else is possible
        if (gain >= 3 && afterOne.count >= 6) {
          scored.push({ cand: c0, gain: gain });
        }
      }

      if (scored.length > 0) {
        scored.sort(function (a, b) { return b.gain - a.gain; });
        var topPool = scored.slice(0, Math.min(3, scored.length));
        var chosenSingle = pick(topPool).cand;
        addWoodDoor(chosenSingle.x, chosenSingle.y, chosenSingle.axis);
        openInfo = getOpenReachableSet(null, null);
        behindRatio = 1 - (openInfo.count / totalFloorCount);
        continue;
      }

      // If loop corridors prevent any single-door cut, look for a 2-door wing cut!
      if (woodDoorCount + 2 <= maxWoodDoors) {
        shuffle(cands);
        var sub = cands.slice(0, Math.min(20, cands.length));
        var bestPair = null;
        var bestPairGain = 0;
        for (var pa = 0; pa < sub.length; pa++) {
          for (var pb = pa + 1; pb < sub.length; pb++) {
            if (manhattan(sub[pa].x, sub[pa].y, sub[pb].x, sub[pb].y) <= 1) continue;
            var afterPair = getOpenReachableSet(sub[pa].key, sub[pb].key);
            var pGain = openInfo.count - afterPair.count;
            if (pGain >= 8 && afterPair.count >= 6 && pGain > bestPairGain) {
              bestPairGain = pGain;
              bestPair = [sub[pa], sub[pb]];
            }
          }
        }
        if (bestPair) {
          addWoodDoor(bestPair[0].x, bestPair[0].y, bestPair[0].axis);
          addWoodDoor(bestPair[1].x, bestPair[1].y, bestPair[1].axis);
          openInfo = getOpenReachableSet(null, null);
          behindRatio = 1 - (openInfo.count / totalFloorCount);
          continue;
        }
      }

      // Fallback: if still very little of the floor is behind doors, seal the start room's exits
      if (behindRatio < 0.25) {
        var startPlacements = canSealRoomCleanly(startRoom);
        if (startPlacements && woodDoorCount + startPlacements.length <= maxWoodDoors + 2) {
          for (var sp0 = 0; sp0 < startPlacements.length; sp0++) {
            addWoodDoor(startPlacements[sp0].x, startPlacements[sp0].y, startPlacements[sp0].axis);
          }
          openInfo = getOpenReachableSet(null, null);
          behindRatio = 1 - (openInfo.count / totalFloorCount);
        }
      }
      break;
    }

    // Pass 3: Sprinkle 1-2 extra random room-entrance (or corridor) doors on sparse floors for Daggerfall feel
    var minWoodDoors = Math.min(maxWoodDoors, Math.max(2, Math.floor(rooms.length * 0.6)));
    if (woodDoorCount < minWoodDoors) {
      var extraRoomEntrances = [];
      for (var eri = 0; eri < rooms.length; eri++) {
        if (isSameRoom(rooms[eri], relicRoom)) continue;
        var rEx = collectRoomExits(rooms[eri]);
        for (var rej = 0; rej < rEx.length; rej++) {
          var axE = getFramedDoorAxis(rEx[rej].x, rEx[rej].y);
          if (axE && axE === rEx[rej].axis) {
            extraRoomEntrances.push({ x: rEx[rej].x, y: rEx[rej].y, axis: axE });
          }
        }
      }
      shuffle(extraRoomEntrances);
      for (var eIdx = 0; eIdx < extraRoomEntrances.length && woodDoorCount < minWoodDoors; eIdx++) {
        var ec = extraRoomEntrances[eIdx];
        if (getFramedDoorAxis(ec.x, ec.y) === ec.axis) {
          addWoodDoor(ec.x, ec.y, ec.axis);
        }
      }

      if (woodDoorCount < minWoodDoors) {
        var fallbackDoors = [];
        for (var fdy = 1; fdy < height - 1; fdy++) {
          for (var fdx = 1; fdx < width - 1; fdx++) {
            var fAx = getFramedDoorAxis(fdx, fdy);
            if (fAx) fallbackDoors.push({ x: fdx, y: fdy, axis: fAx });
          }
        }
        shuffle(fallbackDoors);
        for (var fdi = 0; fdi < fallbackDoors.length && woodDoorCount < minWoodDoors; fdi++) {
          var fc = fallbackDoors[fdi];
          if (getFramedDoorAxis(fc.x, fc.y) === fc.axis) {
            addWoodDoor(fc.x, fc.y, fc.axis);
          }
        }
      }
    }

    // Spawn 1-2 chests depending on floor size (gear & survival only; no chests inside Relic Room)
    var chestCount = area >= 340 ? 2 : (Math.random() < 0.35 ? 2 : 1);

    var chestCandidates = [];
    for (var tc = 0; tc < reachableTiles.length; tc++) {
      var t = reachableTiles[tc];
      var key = t.x + ',' + t.y;
      if (!occupied[key] && !inRelicRoomBounds(t.x, t.y) && t.dist >= 2) {
        chestCandidates.push(t);
      }
    }
    shuffle(chestCandidates);

    var chests = [];
    for (var ch = 0; ch < chestCandidates.length && chests.length < chestCount; ch++) {
      var ct = chestCandidates[ch];
      // Spread chests out slightly when possible
      var tooClose = false;
      for (var ex = 0; ex < chests.length; ex++) {
        if (manhattan(ct.x, ct.y, chests[ex].x, chests[ex].y) < 3) {
          tooClose = true;
          break;
        }
      }
      if (tooClose && ch < chestCandidates.length - chestCount) continue;

      occupied[ct.x + ',' + ct.y] = true;
      chests.push({
        id: 'chest_' + depth + '_' + (chests.length + 1),
        x: ct.x,
        y: ct.y,
        opened: false,
        items: rollLoot(depth, 'chest', allowedWeaponCategories)
      });
    }

    // Spawn fewer (2-5) but stronger enemies scaled by depth & floor size, at least 3-4 tiles away from startPos
    // Prototype: Crypt boss spawns on Crypt 3rd floors; Academy floors spawn 2-3 well-spaced Pimeävelho enemies
    var isBossFloor = (!isAcademy && depth % 3 === 0);
    var enemyCount;
    if (isAcademy) {
      enemyCount = area >= 360 ? 3 : 2;
    } else {
      enemyCount = 2 + Math.floor(depth * 0.5) + Math.floor((area - 169) / 220) + (Math.random() < 0.45 ? 1 : 0);
      if (isBossFloor) enemyCount -= 1;
      enemyCount = Math.max(2, Math.min(5, enemyCount));
    }

    var minStartDist = isAcademy ? 4 : 3;
    var minEnemySpacing = isAcademy ? 5 : 3;

    var enemyCandidates = [];
    for (var te = 0; te < reachableTiles.length; te++) {
      var et = reachableTiles[te];
      var eKey = et.x + ',' + et.y;
      if (!occupied[eKey] && !inRelicRoomBounds(et.x, et.y) && manhattan(et.x, et.y, startPos.x, startPos.y) >= minStartDist && et.dist >= minStartDist) {
        enemyCandidates.push(et);
      }
    }
    shuffle(enemyCandidates);

    // Shuffle base enemy roster per floor so smaller 2-3 enemy floors still get full variety
    var varietyOrder = shuffle(['orc', 'skeleton', 'spider', 'ghost']);
    var enemies = [];
    for (var en = 0; en < enemyCandidates.length && enemies.length < enemyCount; en++) {
      var pos = enemyCandidates[en];
      // Spread enemies across separate rooms/wings so ranged casters don't swarm in one spot
      var tooCloseToEnemy = false;
      for (var existingEn = 0; existingEn < enemies.length; existingEn++) {
        if (manhattan(pos.x, pos.y, enemies[existingEn].x, enemies[existingEn].y) < minEnemySpacing) {
          tooCloseToEnemy = true;
          break;
        }
      }
      if (tooCloseToEnemy) continue;

      occupied[pos.x + ',' + pos.y] = true;

      var pickTplId;
      if (isAcademy) {
        pickTplId = 'dark_wizard';
      } else if (enemies.length < varietyOrder.length) {
        pickTplId = varietyOrder[enemies.length];
      } else {
        var rType = Math.random();
        pickTplId = rType < 0.27 ? 'orc' : (rType < 0.52 ? 'skeleton' : (rType < 0.76 ? 'spider' : 'ghost'));
      }

      enemies.push(createEnemy(pickTplId, depth, pos.x, pos.y, enemies.length + 1));
    }

    // Spawn the Minotaur Boss inside the normal procedural dungeon on every 3rd floor (3, 6, 9...) near the stairs!
    if (isBossFloor) {
      var bestBossTile = null;
      var bestBossScore = 99999;
      for (var bt = 0; bt < reachableTiles.length; bt++) {
        var candB = reachableTiles[bt];
        var bKey = candB.x + ',' + candB.y;
        if (occupied[bKey] || inRelicRoomBounds(candB.x, candB.y)) continue;
        if (candB.dist < 4) continue;
        var dToStairs = manhattan(candB.x, candB.y, stairs.x, stairs.y);
        if (dToStairs < 1) continue;
        if (dToStairs < bestBossScore) {
          bestBossScore = dToStairs;
          bestBossTile = candB;
        }
      }
      if (bestBossTile) {
        occupied[bestBossTile.x + ',' + bestBossTile.y] = true;
        enemies.push(createEnemy('boss_minotaur', depth, bestBossTile.x, bestBossTile.y, 'boss'));
      }
    }

    // Spawn random atmospheric wall torches mounted on dungeon walls
    var torchCandidates = [];
    for (var ty = 1; ty < height - 1; ty++) {
      for (var tx = 1; tx < width - 1; tx++) {
        if (grid[ty][tx] !== DF.TILE.FLOOR) continue;
        // Skip stairs and doorway tiles so torches never clip inside doors or staircases
        if (tx === stairs.x && ty === stairs.y) continue;
        var isDoorTile = false;
        for (var dt0 = 0; dt0 < doors.length; dt0++) {
          if (doors[dt0].x === tx && doors[dt0].y === ty) { isDoorTile = true; break; }
        }
        if (isDoorTile) continue;
        for (var td = 0; td < DF.DIRS.length; td++) {
          var wx = tx + DF.DIRS[td].dx;
          var wy = ty + DF.DIRS[td].dy;
          if (wx >= 0 && wy >= 0 && wx < width && wy < height && grid[wy][wx] === DF.TILE.WALL) {
            torchCandidates.push({
              tileX: tx,
              tileY: ty,
              wallX: wx,
              wallY: wy,
              x: tx + 0.5 + DF.DIRS[td].dx * 0.42,
              y: ty + 0.5 + DF.DIRS[td].dy * 0.42
            });
          }
        }
      }
    }
    shuffle(torchCandidates);

    var targetTorches = Math.max(12, Math.min(28, Math.floor(area / 16)));
    var wallTorches = [];

    // Guarantee 1 subtle wall torch inside the Relic Room (keeps lighting moody & atmospheric)
    if (relicRoom) {
      var relicTorchCands = [];
      for (var rtc = 0; rtc < torchCandidates.length; rtc++) {
        var rcand = torchCandidates[rtc];
        if (inRelicRoomBounds(rcand.tileX, rcand.tileY) && !(rcand.tileX === relicRoom.cx && rcand.tileY === relicRoom.cy)) {
          relicTorchCands.push(rcand);
        }
      }
      for (var rti = 0; rti < relicTorchCands.length && wallTorches.length < 1; rti++) {
        var rct = relicTorchCands[rti];
        var tooCloseR = false;
        for (var rwt = 0; rwt < wallTorches.length; rwt++) {
          if (manhattan(rct.tileX, rct.tileY, wallTorches[rwt].tileX, wallTorches[rwt].tileY) < 2) {
            tooCloseR = true;
            break;
          }
        }
        if (tooCloseR) continue;
        wallTorches.push({
          id: 'wt_' + depth + '_relic_' + (wallTorches.length + 1),
          x: rct.x,
          y: rct.y,
          tileX: rct.tileX,
          tileY: rct.tileY,
          wallX: rct.wallX,
          wallY: rct.wallY,
          phase: Math.random() * 12
        });
      }
    }

    for (var tc = 0; tc < torchCandidates.length && wallTorches.length < targetTorches; tc++) {
      var cand = torchCandidates[tc];
      var tooClose = false;
      for (var wt = 0; wt < wallTorches.length; wt++) {
        if (manhattan(cand.tileX, cand.tileY, wallTorches[wt].tileX, wallTorches[wt].tileY) < 2) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      wallTorches.push({
        id: 'wt_' + depth + '_' + (wallTorches.length + 1),
        x: cand.x,
        y: cand.y,
        tileX: cand.tileX,
        tileY: cand.tileY,
        wallX: cand.wallX,
        wallY: cand.wallY,
        phase: Math.random() * 12
      });
    }

    var visited = {};
    visited[startPos.x + ',' + startPos.y] = true;

    return {
      depth: depth,
      theme: theme,
      themeName: biomeMeta.name,
      isBossFloor: isBossFloor,
      width: width,
      height: height,
      grid: grid,
      visited: visited,
      startPos: startPos,
      startDir: startDir,
      stairs: stairs,
      relicRoom: relicRoom,
      pedestal: pedestal,
      doors: doors,
      chests: chests,
      enemies: enemies,
      wallTorches: wallTorches,
      lootPiles: []
    };
  }

  DF.Dungeon = {
    generate: generate,
    getThemeForDepth: getThemeForDepth,
    createEnemy: createEnemy,
    inBounds: inBounds,
    isWalkable: isWalkable,
    getEnemyAt: getEnemyAt,
    getChestAt: getChestAt,
    getLootAt: getLootAt,
    getPedestalAt: getPedestalAt,
    getDoorAt: getDoorAt,
    getClosedDoorAt: getClosedDoorAt,
    isRelicRoomTile: isRelicRoomTile,
    isRelicWall: isRelicWall,
    hasLineOfSight: hasLineOfSight,
    manhattan: manhattan,
    tileDist: tileDist,
    distance: distance,
    rollLoot: rollLoot
  };
})(window.DF);
