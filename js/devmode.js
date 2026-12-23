// Dev Mode / Debug Testing Panel for Syvyyden Holvi
// Toggle with [F9], [§] / [`], or the top-bar [F9] DEV button.
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var dev = {
    open: false,
    tab: 'player', // 'player' | 'items' | 'cards' | 'enemies' | 'audio'
    itemFilter: 'all',
    cardFilter: 'all',
    nextCardUid: 1
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getState() {
    return (DF.Main && DF.Main.getState) ? DF.Main.getState() : null;
  }

  function syncUi() {
    if (DF.Main) {
      DF.Main.refreshHud();
      DF.Main.renderInventoryIfOpen();
    }
    var st = getState();
    if (DF.Audio && st) DF.Audio.syncGameState(st);
    if (dev.open) renderPanel();
  }

  function devLog(msg) {
    var st = getState();
    if (st && DF.Combat) {
      DF.Combat.addLog(st, '[DEV] ' + msg, 'system');
    }
  }

  function toggle(forceState) {
    var st = getState();
    if (!st && forceState !== false) {
      return; // Only opens once a run is active
    }
    dev.open = forceState !== undefined ? !!forceState : !dev.open;
    var panel = $('dev-panel');
    if (panel) {
      panel.classList.toggle('hidden', !dev.open);
    }
    var btn = $('btn-dev-toggle');
    if (btn) {
      btn.classList.toggle('dev-active', dev.open);
    }
    if (DF.Audio) DF.Audio.play('uiClick');
    if (dev.open) renderPanel();
  }

  // ===================== HELPER ACTIONS =====================
  function findSpawnTile(state, preferredDist) {
    var p = state.player;
    var d = state.dungeon;
    var dir = DF.DIRS[p.dir] || DF.DIRS[0];

    // 1. Exact tile in front at preferredDist
    var tx = p.x + dir.dx * preferredDist;
    var ty = p.y + dir.dy * preferredDist;
    if (DF.Dungeon.isWalkable(d, tx, ty) && !DF.Dungeon.getEnemyAt(d, tx, ty) && !(tx === p.x && ty === p.y)) {
      return { x: tx, y: ty };
    }

    // 2. Fallback: distance 1..3 in front
    for (var dist = 1; dist <= 3; dist++) {
      var fx = p.x + dir.dx * dist;
      var fy = p.y + dir.dy * dist;
      if (DF.Dungeon.isWalkable(d, fx, fy) && !DF.Dungeon.getEnemyAt(d, fx, fy) && !(fx === p.x && fy === p.y)) {
        return { x: fx, y: fy };
      }
    }

    // 3. Any adjacent walkable free tile
    for (var i = 0; i < DF.DIRS.length; i++) {
      var ax = p.x + DF.DIRS[i].dx;
      var ay = p.y + DF.DIRS[i].dy;
      if (DF.Dungeon.isWalkable(d, ax, ay) && !DF.Dungeon.getEnemyAt(d, ax, ay)) {
        return { x: ax, y: ay };
      }
    }
    return null;
  }

  function giveItem(itemId, mode) {
    var st = getState();
    if (!st || !DF.ITEMS[itemId]) return;
    var item = DF.Inventory.createItem(itemId);
    var tpl = DF.ITEMS[itemId];

    if (mode === 'rightHand' || mode === 'leftHand') {
      var res = DF.Inventory.equipHand(st.inventory, mode, item);
      if (res.displaced && res.displaced.length > 0) {
        DF.Combat.dropItemsAtPlayer(st, res.displaced);
      }
      devLog('Varustettu käteen: ' + item.name);
      if (DF.Audio) DF.Audio.play('itemEquip');
    } else if (mode === 'wear' && tpl.equipSlot) {
      var resG = DF.Inventory.equipContainerGarment(st.inventory, tpl.equipSlot, item);
      if (resG.overflow && resG.overflow.length > 0) {
        DF.Combat.dropItemsAtPlayer(st, resG.overflow);
      }
      devLog('Puettu: ' + item.name);
      if (DF.Audio) DF.Audio.play('itemEquip');
    } else {
      var placed = DF.Inventory.autoPlace(st.inventory, item);
      if (!placed.success) {
        DF.Combat.dropItemsAtPlayer(st, [item]);
        devLog('Reppu täynnä → pudotettu jalkoihin: ' + item.name);
      } else {
        devLog('Lisätty reppuun: ' + item.name);
      }
      if (DF.Audio) DF.Audio.playItemDrop(item);
    }

    DF.Combat.syncDerivedStats(st);
    syncUi();
  }

  function giveCard(cardId, toHand) {
    var st = getState();
    if (!st || !st.deck || !DF.CARDS[cardId]) return;
    if (toHand) {
      var inst = {
        uid: 'dev_c_' + (dev.nextCardUid++),
        cardId: cardId,
        upgraded: false
      };
      st.deck.master.push(inst);
      if (st.deck.hand.length >= 8) {
        var popped = st.deck.hand.pop();
        if (popped) st.deck.discardPile.push(popped);
      }
      st.deck.hand.push(inst);
      devLog('Lisätty käteen: ' + DF.CARDS[cardId].name);
    } else {
      DF.Deck.addCardToMaster(st.deck, cardId);
      devLog('Lisätty pakkaan: ' + DF.CARDS[cardId].name);
    }
    if (DF.Audio) DF.Audio.play('cardPlay');
    syncUi();
  }

  function spawnEnemy(templateId, dist) {
    var st = getState();
    if (!st || !DF.MONSTERS[templateId]) return;
    var tile = findSpawnTile(st, dist || 1);
    if (!tile) {
      devLog('Ei vapaata ruutua viholliselle!');
      if (DF.Audio) DF.Audio.play('uiError');
      syncUi();
      return;
    }
    var en = DF.Dungeon.createEnemy(templateId, st.dungeon.depth, tile.x, tile.y);
    en.alerted = true;
    if (DF.Deck) DF.Deck.rollEnemyIntent(en);
    st.dungeon.enemies.push(en);
    devLog('Luotu ' + en.name + ' (' + tile.x + ',' + tile.y + ', etäisyys ' + DF.Dungeon.tileDist(st.player.x, st.player.y, tile.x, tile.y) + ').');
    if (DF.Audio) {
      var sfx = templateId === 'skeleton' ? 'enemyAlertSkeleton'
        : ((templateId === 'spider' || templateId === 'mini_spider') ? 'enemyAlertSpider'
          : ((templateId === 'ghost' || templateId === 'dark_wizard') ? 'enemyAlertGhost'
            : (templateId === 'boss_minotaur' ? 'enemyAlertBoss' : 'enemyAlertOrc')));
      DF.Audio.play(sfx);
    }
    syncUi();
  }

  function warpToAcademyFloor() {
    var st = getState();
    if (!st) return;
    var targetDepth = 4;
    st.dungeon = DF.Dungeon.generate(targetDepth, DF.Combat.getAllowedWeaponCategories(st));
    st.player.x = st.dungeon.startPos.x;
    st.player.y = st.dungeon.startPos.y;
    st.player.dir = st.dungeon.startDir;
    st.player.peekDir = 0;
    st.player.block = 0;
    st.player.mana = st.player.maxMana;
    if (DF.Deck && st.dungeon.enemies) {
      for (var ei = 0; ei < st.dungeon.enemies.length; ei++) {
        st.dungeon.enemies[ei].block = 0;
        DF.Deck.rollEnemyIntent(st.dungeon.enemies[ei]);
      }
    }
    if (DF.Main && DF.Main.snapCamera) DF.Main.snapCamera();
    DF.Combat.addLog(st, 'DEV: Siirryttiin kerrokseen 4 — Pimeä Akatemia (prototyyppi: Pimeävelho)!', 'magic');
    if (DF.Audio) DF.Audio.play('magicChime');
    syncUi();
  }

  function warpToBossFloor() {
    var st = getState();
    if (!st) return;
    var targetDepth = Math.max(3, Math.ceil((st.dungeon.depth + 1) / 3) * 3);
    if (st.dungeon.depth < 3) targetDepth = 3;
    st.dungeon = DF.Dungeon.generate(targetDepth, DF.Combat.getAllowedWeaponCategories(st));
    st.player.x = st.dungeon.startPos.x;
    st.player.y = st.dungeon.startPos.y;
    st.player.dir = st.dungeon.startDir;
    st.player.peekDir = 0;
    st.player.block = 0;
    st.player.mana = st.player.maxMana;
    if (DF.Deck && st.dungeon.enemies) {
      for (var ei = 0; ei < st.dungeon.enemies.length; ei++) {
        st.dungeon.enemies[ei].block = 0;
        DF.Deck.rollEnemyIntent(st.dungeon.enemies[ei]);
      }
    }
    if (DF.Main && DF.Main.snapCamera) DF.Main.snapCamera();
    DF.Combat.addLog(st, 'DEV: Siirryttiin kerrokseen ' + targetDepth + ' — Kryptan Minotauri vaeltaa käytävissä!', 'danger');
    if (DF.Audio) DF.Audio.play('enemyAlertBoss');
    syncUi();
  }

  function spawnChestInFront() {
    var st = getState();
    if (!st) return;
    var tile = findSpawnTile(st, 1);
    if (!tile) {
      devLog('Ei vapaata ruutua arkulle!');
      syncUi();
      return;
    }
    st.dungeon.chests.push({
      id: 'dev_chest_' + Date.now(),
      x: tile.x,
      y: tile.y,
      opened: false,
      items: DF.Dungeon.rollLoot(st.dungeon.depth, 'chest', DF.Combat.getAllowedWeaponCategories(st))
    });
    devLog('Luo arkku eteen (' + tile.x + ',' + tile.y + ').');
    if (DF.Audio) DF.Audio.play('chestOpen');
    syncUi();
  }

  function killNearestEnemy() {
    var st = getState();
    if (!st) return;
    var p = st.player;
    var best = null;
    var bestD = 999;
    for (var i = 0; i < st.dungeon.enemies.length; i++) {
      var e = st.dungeon.enemies[i];
      if (!e || e.hp <= 0) continue;
      var d = DF.Dungeon.tileDist(p.x, p.y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) {
      devLog('Ei eläviä vihollisia kerroksessa.');
      syncUi();
      return;
    }
    best.hp = 0;
    best._deathHandled = true;
    p.kills += 1;
    var dropped = DF.Dungeon.rollLoot(st.dungeon.depth, best.templateId || 'orc', DF.Combat.getAllowedWeaponCategories(st));
    if (dropped.length > 0) {
      st.dungeon.lootPiles.push({ id: 'dev_loot_' + Date.now(), x: best.x, y: best.y, items: dropped });
    }
    if (!best.isSummon && st.deck && DF.Deck) {
      st.deck.pendingDraft = DF.Deck.rollDraftChoices(st);
    }
    devLog('Tapettu lähin vihollinen: ' + best.name);
    if (DF.Audio) DF.Audio.play('critHit');
    syncUi();
  }

  function killAllEnemies() {
    var st = getState();
    if (!st) return;
    var cnt = 0;
    for (var i = 0; i < st.dungeon.enemies.length; i++) {
      var e = st.dungeon.enemies[i];
      if (e && e.hp > 0) {
        e.hp = 0;
        e._deathHandled = true;
        cnt++;
      }
    }
    devLog('Poistettu ' + cnt + ' vihollista kerroksesta.');
    if (DF.Audio) DF.Audio.play('fireball');
    syncUi();
  }

  function jumpNextFloor() {
    var st = getState();
    if (!st) return;
    var p = st.player;
    // Place player at stairs so descendStairs succeeds cleanly
    p.x = st.dungeon.stairs.x;
    p.y = st.dungeon.stairs.y;
    var res = DF.Combat.descendStairs(st);
    if (res.ok) {
      if (DF.Main) DF.Main.snapCamera();
      if (DF.Audio) DF.Audio.play('stairs');
      devLog('Hypätty kerrokseen ' + st.dungeon.depth + '.');
    }
    syncUi();
  }

  function teleportToStairs() {
    var st = getState();
    if (!st) return;
    var p = st.player;
    var stairs = st.dungeon.stairs;
    // Place 1 tile next to stairs so player can see them and press [F]
    var placed = false;
    for (var i = 0; i < DF.DIRS.length; i++) {
      var nx = stairs.x + DF.DIRS[i].dx;
      var ny = stairs.y + DF.DIRS[i].dy;
      if (DF.Dungeon.isWalkable(st.dungeon, nx, ny) && !DF.Dungeon.getEnemyAt(st.dungeon, nx, ny)) {
        p.x = nx;
        p.y = ny;
        // Face directly toward stairs
        p.dir = (i + 2) % 4;
        p.peekDir = 0;
        placed = true;
        break;
      }
    }
    if (!placed) {
      p.x = stairs.x;
      p.y = stairs.y;
    }
    st.dungeon.visited[p.x + ',' + p.y] = true;
    if (DF.Main) DF.Main.snapCamera();
    devLog('Siirrytty portaiden luo (' + stairs.x + ',' + stairs.y + ').');
    if (DF.Audio) DF.Audio.play('magicChime');
    syncUi();
  }

  // ===================== RENDERING =====================
  function renderPanel() {
    var st = getState();
    var body = $('dev-panel-body');
    if (!body) return;
    if (!st) {
      body.innerHTML = '<p class="muted">Aloita peli avataksesi Dev Moden.</p>';
      return;
    }

    // Update active tab buttons
    var tabBtns = document.querySelectorAll('#dev-panel .dev-tab');
    for (var t = 0; t < tabBtns.length; t++) {
      tabBtns[t].classList.toggle('active', tabBtns[t].getAttribute('data-tab') === dev.tab);
    }

    var p = st.player;
    body.innerHTML = '';

    if (dev.tab === 'player') {
      renderPlayerTab(body, st, p);
    } else if (dev.tab === 'items') {
      renderItemsTab(body);
    } else if (dev.tab === 'cards') {
      renderCardsTab(body, st);
    } else if (dev.tab === 'enemies') {
      renderEnemiesTab(body, st);
    } else if (dev.tab === 'audio') {
      renderAudioTab(body);
    }
  }

  function makeBtn(label, onClick, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    if (cls) b.className = cls;
    b.textContent = label;
    b.onclick = onClick;
    return b;
  }

  function renderPlayerTab(body, st, p) {
    var status = document.createElement('div');
    status.className = 'dev-info-strip';
    status.innerHTML =
      'Sijainti: <strong>' + p.x + ',' + p.y + '</strong> • Kerros <strong>' + st.dungeon.depth + '</strong> • ' +
      'God: <strong class="' + (p.godMode ? 'dev-on' : 'muted') + '">' + (p.godMode ? 'PÄÄLLÄ' : 'POIS') + '</strong>';
    body.appendChild(status);

    var grid = document.createElement('div');
    grid.className = 'dev-btn-grid';

    grid.appendChild(makeBtn(p.godMode ? '⚡ God Mode: PÄÄLLÄ' : '⚡ God Mode: POIS', function () {
      p.godMode = !p.godMode;
      if (p.godMode) { p.hp = p.maxHp; p.mana = p.maxMana; }
      devLog('God Mode ' + (p.godMode ? 'PÄÄLLÄ (kuolematon + 0 mana)' : 'POIS'));
      syncUi();
    }, p.godMode ? 'btn-primary' : ''));

    grid.appendChild(makeBtn('♥ Täydet arvot', function () {
      p.buffs.poisonTurns = 0;
      p.buffs.manaCurseTurns = 0;
      p.buffs.manaCurseAmount = 0;
      DF.Combat.syncDerivedStats(st);
      p.hp = p.maxHp;
      p.mana = p.maxMana;
      p.hunger = 100;
      p.thirst = 100;
      devLog('Kaikki arvot palautettu 100% + myrkky & kirous poistettu.');
      if (DF.Audio) DF.Audio.play('heal');
      syncUi();
    }));

    grid.appendChild(makeBtn('💧 +50 Mana nyt', function () {
      p.mana = p.mana + 50;
      devLog('+50 Manaa (nyt ' + p.mana + ').');
      if (DF.Audio) DF.Audio.play('magicChime');
      syncUi();
    }));

    grid.appendChild(makeBtn('🛡 +25 Torjunta', function () {
      p.block = (p.block || 0) + 25;
      devLog('+25 Torjuntaa tälle vuorolle.');
      if (DF.Audio) DF.Audio.play('shieldBlock');
      syncUi();
    }));

    grid.appendChild(makeBtn('🗺 Paljasta kartta', function () {
      var d = st.dungeon;
      if (!d.visited) d.visited = {};
      for (var y = 0; y < d.height; y++) {
        for (var x = 0; x < d.width; x++) {
          if (d.grid[y][x] !== DF.TILE.WALL) d.visited[x + ',' + y] = true;
        }
      }
      devLog('Koko kerroksen kartta paljastettu.');
      if (DF.Audio) DF.Audio.play('magicChime');
      syncUi();
    }));

    grid.appendChild(makeBtn(p.buffs.lightTurns > 20 ? '☀ Taikavalo: POIS' : '☀ Ikuinen Valo', function () {
      p.buffs.lightTurns = p.buffs.lightTurns > 20 ? 0 : 999;
      p.lightBuffTurns = p.buffs.lightTurns;
      devLog('Taikavalo: ' + p.buffs.lightTurns + ' vuoroa.');
      syncUi();
    }));

    grid.appendChild(makeBtn('🔧 Korjaa varusteet', function () {
      var n = DF.Inventory.repairAllGear(st.inventory, 999);
      devLog('Korjattu ' + n + ' varustetta 100% kuntoon.');
      if (DF.Audio) DF.Audio.play('consumeRepair');
      syncUi();
    }));

    grid.appendChild(makeBtn('☠ Myrkytä (3 v)', function () {
      p.buffs.poisonTurns = 3;
      p.buffs.poisonDmg = 3;
      devLog('Pelaaja myrkytetty (3 vuoroa).');
      if (DF.Audio) DF.Audio.play('poisonTick');
      syncUi();
    }));

    grid.appendChild(makeBtn('🧪 Paranna myrkky', function () {
      p.buffs.poisonTurns = 0;
      devLog('Myrkky poistettu.');
      if (DF.Audio) DF.Audio.play('heal');
      syncUi();
    }));

    grid.appendChild(makeBtn('🪜 Portaille', teleportToStairs));
    grid.appendChild(makeBtn('⬇ Seuraava kerros', jumpNextFloor, 'btn-primary'));
    grid.appendChild(makeBtn('🏛 Kerros 4 (Akatemia)', warpToAcademyFloor, 'btn-primary'));

    body.appendChild(grid);
  }

  function renderItemsTab(body) {
    // Quick bundles
    var quick = document.createElement('div');
    quick.className = 'dev-btn-grid';
    quick.style.marginBottom = '8px';
    quick.appendChild(makeBtn('★ Kaikki 5 reliikkiä', function () {
      for (var i = 0; i < DF.RELIC_IDS.length; i++) giveItem(DF.RELIC_IDS[i], 'bag');
    }, 'btn-primary'));
    quick.appendChild(makeBtn('⚔ Sauva+Jousi+Miekka+Kilpi', function () {
      giveItem('birch_staff', 'bag');
      giveItem('long_bow', 'bag');
      giveItem('orc_cleaver', 'bag');
      giveItem('iron_shield', 'bag');
    }));
    body.appendChild(quick);

    // Filter row
    var filters = [
      { id: 'all', lbl: 'Kaikki' },
      { id: 'weapon', lbl: 'Aseet' },
      { id: 'shield', lbl: 'Kilvet' },
      { id: 'container', lbl: 'Vaatteet' },
      { id: 'consumable', lbl: 'Kulutus' },
      { id: 'relic', lbl: 'Reliikit' }
    ];
    var fRow = document.createElement('div');
    fRow.className = 'dev-filter-row';
    for (var f = 0; f < filters.length; f++) {
      (function (fl) {
        fRow.appendChild(makeBtn(fl.lbl, function () {
          dev.itemFilter = fl.id;
          renderPanel();
        }, dev.itemFilter === fl.id ? 'active' : ''));
      })(filters[f]);
    }
    body.appendChild(fRow);

    var list = document.createElement('div');
    list.className = 'dev-list';
    var ids = Object.keys(DF.ITEMS);
    for (var i = 0; i < ids.length; i++) {
      (function (tpl) {
        if (dev.itemFilter !== 'all') {
          if (dev.itemFilter === 'container' && tpl.category.indexOf('container_') !== 0) return;
          else if (dev.itemFilter === 'weapon' && tpl.category !== 'weapon' && tpl.category !== 'light') return;
          else if (dev.itemFilter !== 'container' && dev.itemFilter !== 'weapon' && tpl.category !== dev.itemFilter) return;
        }
        var row = document.createElement('div');
        row.className = 'dev-item-row';
        var iconUrl = DF.Textures ? DF.Textures.getIconDataUrl(tpl.icon || 'sword') : '';
        row.innerHTML =
          '<img src="' + iconUrl + '" alt="" />' +
          '<div class="dev-row-meta">' +
            '<div class="gold-text">' + escapeHtml(tpl.name) + '</div>' +
            '<div class="muted">' + tpl.w + '×' + tpl.h + (tpl.weaponCategory ? ' • ' + tpl.weaponCategory.toUpperCase() : '') + '</div>' +
          '</div>' +
          '<div class="dev-row-acts"></div>';

        var acts = row.querySelector('.dev-row-acts');
        acts.appendChild(makeBtn('+Reppu', function () { giveItem(tpl.id, 'bag'); }));
        if (tpl.hands) {
          acts.appendChild(makeBtn(tpl.hands === 2 ? '2H' : 'Oik', function () { giveItem(tpl.id, 'rightHand'); }));
          if (tpl.hands === 1) {
            acts.appendChild(makeBtn('Vas', function () { giveItem(tpl.id, 'leftHand'); }));
          }
        } else if (tpl.equipSlot) {
          acts.appendChild(makeBtn('Pue', function () { giveItem(tpl.id, 'wear'); }));
        }
        list.appendChild(row);
      })(DF.ITEMS[ids[i]]);
    }
    body.appendChild(list);
  }

  function renderCardsTab(body, st) {
    var quick = document.createElement('div');
    quick.className = 'dev-btn-grid';
    quick.style.marginBottom = '8px';

    quick.appendChild(makeBtn('🎴 Avaa Draft (1/3)', function () {
      if (st.deck && DF.Deck) {
        st.deck.pendingDraft = DF.Deck.rollDraftChoices(st);
        if (DF.Main) DF.Main.openDraftModal();
      }
    }, 'btn-primary'));

    quick.appendChild(makeBtn('🔄 Uusi 5 kortin käsi', function () {
      if (!st.deck) return;
      while (st.deck.hand.length > 0) st.deck.discardPile.push(st.deck.hand.pop());
      DF.Deck.drawCards(st.deck, 5);
      devLog('Nostettu uusi 5 kortin käsi.');
      if (DF.Audio) DF.Audio.play('cardPlay');
      syncUi();
    }));

    quick.appendChild(makeBtn('🗑 Tyhjennä käsi', function () {
      if (!st.deck) return;
      while (st.deck.hand.length > 0) st.deck.discardPile.push(st.deck.hand.pop());
      devLog('Käsi tyhjennetty poistopakkaan.');
      syncUi();
    }));

    body.appendChild(quick);

    var filters = [
      { id: 'all', lbl: 'Kaikki' },
      { id: 'sword', lbl: 'Miekka' },
      { id: 'shield', lbl: 'Kilpi' },
      { id: 'staff', lbl: 'Sauva' },
      { id: 'bow', lbl: 'Jousi' },
      { id: 'none', lbl: 'Yleinen' }
    ];
    var fRow = document.createElement('div');
    fRow.className = 'dev-filter-row';
    for (var f = 0; f < filters.length; f++) {
      (function (fl) {
        fRow.appendChild(makeBtn(fl.lbl, function () {
          dev.cardFilter = fl.id;
          renderPanel();
        }, dev.cardFilter === fl.id ? 'active' : ''));
      })(filters[f]);
    }
    body.appendChild(fRow);

    var list = document.createElement('div');
    list.className = 'dev-list';
    var cids = Object.keys(DF.CARDS);
    for (var i = 0; i < cids.length; i++) {
      (function (c) {
        var reqKey = c.requires || 'none';
        if (dev.cardFilter !== 'all' && dev.cardFilter !== reqKey) return;
        var row = document.createElement('div');
        row.className = 'dev-item-row';
        var reqLbl = c.requires && DF.CARD_REQUIREMENTS[c.requires] ? DF.CARD_REQUIREMENTS[c.requires].label : 'YLEINEN';
        row.innerHTML =
          '<div class="dev-mana-pill">' + (c.manaCost || 0) + '</div>' +
          '<div class="dev-row-meta">' +
            '<div class="gold-text">' + escapeHtml(c.name) + '</div>' +
            '<div class="muted">' + escapeHtml(reqLbl) + ' • Kantama ' + (c.range || 0) + '</div>' +
          '</div>' +
          '<div class="dev-row-acts"></div>';
        var acts = row.querySelector('.dev-row-acts');
        acts.appendChild(makeBtn('+Käteen', function () { giveCard(c.id, true); }, 'btn-primary'));
        acts.appendChild(makeBtn('+Pakka', function () { giveCard(c.id, false); }));
        list.appendChild(row);
      })(DF.CARDS[cids[i]]);
    }
    body.appendChild(list);
  }

  function renderEnemiesTab(body, st) {
    var alive = 0;
    for (var e = 0; e < st.dungeon.enemies.length; e++) {
      if (st.dungeon.enemies[e] && st.dungeon.enemies[e].hp > 0) alive++;
    }
    var info = document.createElement('div');
    info.className = 'dev-info-strip';
    info.innerHTML = 'Eläviä vihollisia kerroksessa: <strong>' + alive + '</strong>';
    body.appendChild(info);

    var list = document.createElement('div');
    list.className = 'dev-list';
    list.style.marginBottom = '8px';
    var mids = Object.keys(DF.MONSTERS);
    for (var i = 0; i < mids.length; i++) {
      (function (m) {
        var row = document.createElement('div');
        row.className = 'dev-item-row';
        row.innerHTML =
          '<div class="dev-row-meta">' +
            '<div class="gold-text">' + escapeHtml(m.name) + '</div>' +
            '<div class="muted">' + (m.isBoss ? 'POMO • ' : '') + 'HP ~' + m.baseHp + ' • Panssari ' + (m.baseArmor || 0) + ' • Kantama ' + (m.attackRange || 1) +
              (m.poisonTurns ? ' • Myrkky' : '') +
              (m.spawnInterval ? ' • Synnyttää /' + m.spawnInterval + 'v' : '') +
              (m.bullChargeInterval ? ' • Rynnäkkö /' + m.bullChargeInterval + 'v' : '') +
              (m.invisibleBeyond ? ' • Näkymätön >' + m.invisibleBeyond + 'r' : '') +
              (m.manaDrain ? ' • -' + m.manaDrain + ' Mana' : '') +
            '</div>' +
          '</div>' +
          '<div class="dev-row-acts"></div>';
        var acts = row.querySelector('.dev-row-acts');
        acts.appendChild(makeBtn('1r eteen', function () { spawnEnemy(m.id, 1); }, 'btn-primary'));
        acts.appendChild(makeBtn('2r eteen', function () { spawnEnemy(m.id, 2); }));
        list.appendChild(row);
      })(DF.MONSTERS[mids[i]]);
    }
    body.appendChild(list);

    var grid = document.createElement('div');
    grid.className = 'dev-btn-grid';
    grid.appendChild(makeBtn('Kerros 3 (Minotauri)', warpToBossFloor, 'btn-primary'));
    grid.appendChild(makeBtn('Kerros 4 (Akatemia)', warpToAcademyFloor, 'btn-primary'));
    grid.appendChild(makeBtn('Arkku eteen', spawnChestInFront));
    grid.appendChild(makeBtn('Tapa lähin', killNearestEnemy));
    grid.appendChild(makeBtn('Tapa kaikki', killAllEnemies, 'btn-close'));
    body.appendChild(grid);
  }

  function renderAudioTab(body) {
    var mode = DF.Audio ? DF.Audio.getMode() : '—';
    var info = document.createElement('div');
    info.className = 'dev-info-strip';
    info.innerHTML = 'Musiikkitila: <strong class="gold-text">' + escapeHtml(mode) + '</strong>';
    body.appendChild(info);

    var mGrid = document.createElement('div');
    mGrid.className = 'dev-btn-grid';
    mGrid.style.marginBottom = '8px';
    var modes = [
      ['title', '🎵 Valikko'],
      ['explore', '🎵 Luolasto'],
      ['combat', '🎵 Taistelu'],
      ['death', '🎵 Kuolema']
    ];
    for (var i = 0; i < modes.length; i++) {
      (function (md) {
        mGrid.appendChild(makeBtn(md[1], function () {
          if (DF.Audio) { DF.Audio.unlock(); DF.Audio.setMusicMode(md[0]); }
          renderPanel();
        }));
      })(modes[i]);
    }
    body.appendChild(mGrid);

    var sTitle = document.createElement('div');
    sTitle.className = 'section-label';
    sTitle.textContent = 'Testaa ääniefektejä';
    body.appendChild(sTitle);

    var sGrid = document.createElement('div');
    sGrid.className = 'dev-btn-grid';
    var sfxList = [
      ['swordSlash', 'Viilto'],
      ['critHit', 'Kriittinen'],
      ['shieldBlock', 'Kilpi'],
      ['fireball', 'Tulipallo'],
      ['frostSpell', 'Jääpiikki'],
      ['bowShot', 'Jousi'],
      ['enemyAlertSpider', 'Hämähäkki'],
      ['enemyAlertGhost', 'Haamu'],
      ['enemyAlertBoss', 'Minotauri'],
      ['minotaurCharge', 'Rynnäkkö'],
      ['minotaurCrash', 'Seinätörmäys'],
      ['bossPhase2', 'Veriraivo'],
      ['enemyDieBoss', 'Pomo kaatuu'],
      ['manaDrain', 'Manan imu'],
      ['spiderSpawn', 'Poikanen'],
      ['poisonTick', 'Myrkky'],
      ['levelUp', 'Tason nousu'],
      ['stairs', 'Portaat'],
      ['sandThrow', 'Hiekka']
    ];
    for (var s = 0; s < sfxList.length; s++) {
      (function (sf) {
        sGrid.appendChild(makeBtn(sf[1], function () {
          if (DF.Audio) DF.Audio.play(sf[0]);
        }));
      })(sfxList[s]);
    }
    body.appendChild(sGrid);
  }

  // ===================== INIT & EVENTS =====================
  function init() {
    var toggleBtn = $('btn-dev-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () { toggle(); });
    }
    var closeBtn = $('btn-dev-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () { toggle(false); });
    }
    var tabBtns = document.querySelectorAll('#dev-panel .dev-tab');
    for (var i = 0; i < tabBtns.length; i++) {
      (function (tb) {
        tb.addEventListener('click', function () {
          dev.tab = tb.getAttribute('data-tab');
          if (DF.Audio) DF.Audio.play('uiClick');
          renderPanel();
        });
      })(tabBtns[i]);
    }

    // Global shortcut: F9 or backtick/section key (§ / `)
    window.addEventListener('keydown', function (ev) {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
      if (ev.key === 'F9' || ev.key === '§' || ev.key === '`') {
        ev.preventDefault();
        toggle();
      }
    });
  }

  window.addEventListener('DOMContentLoaded', init);

  DF.DevMode = {
    toggle: toggle,
    giveItem: giveItem,
    giveCard: giveCard,
    spawnEnemy: spawnEnemy,
    isOpen: function () { return dev.open; }
  };

})(window.DF);
