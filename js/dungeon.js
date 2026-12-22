// Procedural dungeon generator & spatial helpers
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var ODD_SIZES = [13, 15, 17, 19, 21, 23];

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
    return dungeon.grid[y][x] !== DF.TILE.WALL;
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

      if (dungeon.grid[cy][cx] === DF.TILE.WALL) {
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

      // Occasional gear / weapon / bigger pack / coat
      var gearChance = Math.min(0.70, 0.45 + (depth - 1) * 0.05);
      if (Math.random() < gearChance) {
        pushAllowedLoot(items, CHEST_GEAR_POOL, allowedWeaponCategories);
      }

      // 52% chance per chest to contain one of the 5 Isaac-style magic relics
      if (Math.random() < 0.52) {
        items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      }
    } else if (source === 'skeleton') {
      if (Math.random() < 0.72) {
        items.push(DF.Inventory.createItem(pick(ORC_SURVIVAL_POOL)));
      }
      var skGearChance = Math.min(0.55, 0.35 + (depth - 1) * 0.04);
      if (Math.random() < skGearChance) {
        pushAllowedLoot(items, SKELETON_GEAR_POOL, allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (Math.random() < 0.24) {
        items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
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
      if (Math.random() < 0.28) {
        items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      }
      if (items.length === 0) {
        items.push(DF.Inventory.createItem(pick(['health_potion', 'mana_potion', 'waterskin'])));
      }
    } else if (source === 'mini_spider') {
      if (Math.random() < 0.25) {
        items.push(DF.Inventory.createItem(pick(['health_potion', 'mana_potion'])));
      }
    } else if (source === 'ghost') {
      // Magical / arcane drops — prime source of staffs, robes, mana potions & relics!
      if (Math.random() < 0.80) {
        items.push(DF.Inventory.createItem(pick(['mana_potion', 'mana_potion', 'health_potion', 'whetstone'])));
      }
      if (Math.random() < 0.55) {
        pushAllowedLoot(items, ['oak_staff', 'birch_staff', 'mage_robe', 'rusty_dagger', 'short_bow'], allowedWeaponCategories, CHEST_GEAR_POOL);
      }
      if (Math.random() < 0.36) {
        items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      }
      if (items.length === 0) {
        pushAllowedLoot(items, ['oak_staff', 'mana_potion'], allowedWeaponCategories);
      }
    } else if (source === 'boss_minotaur') {
      // Boss hoard: guaranteed Magic Relic + top-tier gear + survival supplies!
      items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      pushAllowedLoot(items, ['orc_cleaver', 'iron_shield', 'long_bow', 'birch_staff', 'chain_tunic', 'expedition_pack'], allowedWeaponCategories, CHEST_GEAR_POOL);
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
      if (Math.random() < 0.22) {
        items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      }
      // Guarantee at least 1 drop so killing an orc is rewarding
      if (items.length === 0) {
        items.push(DF.Inventory.createItem(pick(['dried_meat', 'health_potion', 'whetstone'])));
      }
    }

    return items;
  }

  function carveCorridor(grid, x0, y0, x1, y1, width, height) {
    var cx = x0;
    var cy = y0;
    var horizFirst = Math.random() < 0.5;

    function clampCarve(x, y) {
      if (x >= 1 && x <= width - 2 && y >= 1 && y <= height - 2) {
        grid[y][x] = DF.TILE.FLOOR;
      }
    }

    // Winding corridor: occasionally insert an intermediate bend
    if (Math.abs(x1 - x0) >= 4 && Math.abs(y1 - y0) >= 4 && Math.random() < 0.55) {
      var midX = Math.max(1, Math.min(width - 2, Math.floor((x0 + x1) / 2) + randInt(-1, 1)));
      var midY = Math.max(1, Math.min(height - 2, Math.floor((y0 + y1) / 2) + randInt(-1, 1)));
      carveCorridor(grid, x0, y0, midX, midY, width, height);
      carveCorridor(grid, midX, midY, x1, y1, width, height);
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
      chargeBlock: tpl.chargeBlock || 0,
      chargeMult: tpl.chargeMult || 2.0,
      chargeRange: tpl.chargeRange || 4,
      wallCrashDmg: tpl.wallCrashDmg || 12,
      chargeCounter: 0,
      charged: false,
      chargeDirX: 0,
      chargeDirY: 0,
      invisibleBeyond: tpl.invisibleBeyond || 0,
      physicalResist: tpl.physicalResist || 0,
      manaDrain: tpl.manaDrain || 0,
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

    var width = pick(ODD_SIZES);
    var height = pick(ODD_SIZES);

    // Initialize solid wall grid
    var grid = [];
    for (var y = 0; y < height; y++) {
      var row = [];
      for (var x = 0; x < width; x++) {
        row.push(DF.TILE.WALL);
      }
      grid.push(row);
    }

    // Place rooms
    var area = width * height;
    var targetRooms = Math.max(4, Math.min(10, Math.round(area / 45)));
    var rooms = [];
    var attempts = targetRooms * 14;

    for (var a = 0; a < attempts && rooms.length < targetRooms; a++) {
      var rw = randInt(3, Math.min(5, width - 4));
      var rh = randInt(3, Math.min(5, height - 4));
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
      carveCorridor(grid, bestConn.cx, bestConn.cy, nextRoom.cx, nextRoom.cy, width, height);
      connected.push(nextRoom);
    }

    // Add 1-3 extra loop corridors so dungeon has flanking routes
    var extraLoops = Math.min(3, Math.max(1, Math.floor(rooms.length / 2)));
    for (var l = 0; l < extraLoops; l++) {
      var rA = pick(rooms);
      var rB = pick(rooms);
      if (rA !== rB) {
        carveCorridor(grid, rA.cx, rA.cy, rB.cx, rB.cy, width, height);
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

    // Place stairs in the farthest reachable tile (prefer room tiles if tied/close)
    reachableTiles.sort(function (a, b) {
      return b.dist - a.dist;
    });
    var stairsTile = reachableTiles[0] || { x: startPos.x, y: startPos.y };
    var stairs = { x: stairsTile.x, y: stairsTile.y };
    grid[stairs.y][stairs.x] = DF.TILE.STAIRS;

    var startDir = pickSafeStartDir(grid, width, height, startPos);

    // Track occupied special tiles
    var occupied = {};
    occupied[startPos.x + ',' + startPos.y] = true;
    occupied[stairs.x + ',' + stairs.y] = true;

    // Spawn 1-2 chests depending on floor size (rarer, more rewarding finds)
    var chestCount = area >= 340 ? 2 : (Math.random() < 0.35 ? 2 : 1);

    var chestCandidates = [];
    for (var tc = 0; tc < reachableTiles.length; tc++) {
      var t = reachableTiles[tc];
      var key = t.x + ',' + t.y;
      if (!occupied[key] && t.dist >= 2) {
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

    // Guarantee at least 1 Isaac-style relic per floor across chests!
    if (chests.length > 0) {
      var hasRelic = false;
      for (var ci2 = 0; ci2 < chests.length && !hasRelic; ci2++) {
        for (var ii = 0; ii < chests[ci2].items.length; ii++) {
          if (chests[ci2].items[ii].category === 'relic') {
            hasRelic = true;
            break;
          }
        }
      }
      if (!hasRelic) {
        pick(chests).items.push(DF.Inventory.createItem(pick(DF.RELIC_IDS)));
      }
    }

    // Spawn fewer (2-5) but stronger enemies scaled by depth & floor size, at least 3 tiles away from startPos
    var isBossFloor = (depth % 3 === 0);
    var enemyCount = 2 + Math.floor(depth * 0.5) + Math.floor((area - 169) / 220) + (Math.random() < 0.45 ? 1 : 0);
    if (isBossFloor) enemyCount -= 1;
    enemyCount = Math.max(2, Math.min(5, enemyCount));

    var enemyCandidates = [];
    for (var te = 0; te < reachableTiles.length; te++) {
      var et = reachableTiles[te];
      var eKey = et.x + ',' + et.y;
      if (!occupied[eKey] && manhattan(et.x, et.y, startPos.x, startPos.y) >= 3 && et.dist >= 3) {
        enemyCandidates.push(et);
      }
    }
    shuffle(enemyCandidates);

    // Shuffle base enemy roster per floor so smaller 2-3 enemy floors still get full variety
    var varietyOrder = shuffle(['orc', 'skeleton', 'spider', 'ghost']);
    var enemies = [];
    for (var en = 0; en < enemyCandidates.length && enemies.length < enemyCount; en++) {
      var pos = enemyCandidates[en];
      occupied[pos.x + ',' + pos.y] = true;

      var pickTplId;
      if (enemies.length < varietyOrder.length) {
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
        if (occupied[bKey]) continue;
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
        // Skip stairs tile so torch doesn't overlap staircase
        if (tx === stairs.x && ty === stairs.y) continue;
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
      isBossFloor: isBossFloor,
      width: width,
      height: height,
      grid: grid,
      visited: visited,
      startPos: startPos,
      startDir: startDir,
      stairs: stairs,
      chests: chests,
      enemies: enemies,
      wallTorches: wallTorches,
      lootPiles: []
    };
  }

  DF.Dungeon = {
    generate: generate,
    createEnemy: createEnemy,
    inBounds: inBounds,
    isWalkable: isWalkable,
    getEnemyAt: getEnemyAt,
    getChestAt: getChestAt,
    getLootAt: getLootAt,
    hasLineOfSight: hasLineOfSight,
    manhattan: manhattan,
    tileDist: tileDist,
    distance: distance,
    rollLoot: rollLoot
  };
})(window.DF);
