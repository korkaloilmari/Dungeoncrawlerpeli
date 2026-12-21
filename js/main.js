// Main controller: UI, Character Creation, Fallout VATS Modal, DayZ Grid Inventory & Game Loop
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var CELL_PX = 58;

  var app = {
    state: null,
    raycaster: null,
    selectedRace: 'ihminen',
    selectedClass: 'soturi',
    selectedRightWeapon: 'iron_sword',
    selectedLeftWeapon: 'wood_shield',
    activeModal: null, // 'inventory' | 'talents' | 'death' | null
    rafId: null,
    lastTs: 0,
    titleAnim: null,
    deathAnim: null,
    deathSkullBase: null,

    // Inline dual-hand & body-part combat plan (no blocking modal!)
    combatPlan: {
      bodyPart: 'torso',
      rightAction: 'attack',
      rightAttackType: 'slash',
      rightSpellId: null,
      leftAction: 'block',
      leftAttackType: 'slash',
      leftSpellId: null
    },

    // DayZ inventory modal & Drag-and-Drop state
    invUi: {
      selectedUid: null,
      activeLootSource: null // { type: 'chest'|'loot', ref }
    },
    drag: null // { item, fromType:'grid'|'hand'|'worn'|'loot', fromKey, origX, origY, origRot, lootSource, startX, startY, curX, curY, active, dropTarget }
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

  function getIconUrl(item) {
    if (!item) return '';
    var tpl = DF.Inventory.getTemplate(item);
    var iconName = item.icon || (tpl && tpl.icon) || 'sword';
    return DF.Textures.getIconDataUrl(iconName);
  }

  function showScreen(screenId) {
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) {
      screens[i].classList.remove('active');
    }
    $(screenId).classList.add('active');
    if (screenId === 'screen-title') {
      refreshTitleContinueButton();
      startTitleScreenAnimation();
    } else {
      stopTitleScreenAnimation();
    }
  }

  function openModal(name) {
    closeAllModals(true);
    app.activeModal = name;
    var el = $('modal-' + name);
    if (el) el.classList.remove('hidden');
  }

  function closeAllModals(silent) {
    var prevModal = app.activeModal;
    // If dragging an item in DayZ inventory when closing, return it cleanly!
    if (app.drag) {
      cancelDrag(true);
    }
    if (prevModal === 'death' || app.deathAnim) {
      stopDeathAnimation();
    }
    app.activeModal = null;
    var modals = document.querySelectorAll('.modal');
    for (var i = 0; i < modals.length; i++) {
      modals[i].classList.add('hidden');
    }
    if (!silent && prevModal && (prevModal === 'inventory' || prevModal === 'talents') && DF.Audio) {
      DF.Audio.play('invClose');
    }
    if (!silent && app.state) {
      refreshHud();
    }
  }

  // ===================== CHARACTER CREATION =====================
  var UNLOCKED_RACES = { ihminen: true };
  var UNLOCKED_CLASSES = { soturi: true };

  function formatDeckSummary(deckIds) {
    if (!deckIds || deckIds.length === 0) return 'Ei kortteja';
    var counts = {};
    var order = [];
    for (var i = 0; i < deckIds.length; i++) {
      var id = deckIds[i];
      if (!counts[id]) {
        counts[id] = 0;
        order.push(id);
      }
      counts[id] += 1;
    }
    return order.map(function (id) {
      var nm = DF.CARDS[id] ? DF.CARDS[id].name : id;
      return counts[id] + '× ' + nm;
    }).join(', ');
  }

  function findStarterWeaponEntry(itemId) {
    var list = DF.STARTER_WEAPONS || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].itemId === itemId) return list[i];
    }
    return list[0] || { itemId: 'iron_sword', cardId: 'viilto', cardCount: 5, role: 'Miekka' };
  }

  function getSelectedStarterDeck() {
    var w1 = findStarterWeaponEntry(app.selectedRightWeapon);
    var w2 = findStarterWeaponEntry(app.selectedLeftWeapon);
    var race = DF.RACES[app.selectedRace] || DF.RACES.ihminen;
    var deckIds = [];
    for (var i = 0; i < (w1.cardCount || 5); i++) deckIds.push(w1.cardId);
    for (var j = 0; j < (w2.cardCount || 5); j++) deckIds.push(w2.cardId);
    if (race && race.starterCards && race.starterCards.length > 0) {
      for (var r = 0; r < race.starterCards.length; r++) {
        deckIds.push(race.starterCards[r]);
      }
    }
    return deckIds;
  }

  function renderWeaponPickerGrid(parentEl, labelText, selectedId, onPick) {
    var lbl = document.createElement('div');
    lbl.className = 'weapon-hand-label';
    lbl.textContent = labelText;
    parentEl.appendChild(lbl);

    var grid = document.createElement('div');
    grid.className = 'weapon-mini-grid';

    var list = DF.STARTER_WEAPONS || [];
    for (var i = 0; i < list.length; i++) {
      (function (w) {
        var tpl = DF.ITEMS[w.itemId];
        var cardTpl = DF.CARDS[w.cardId];
        if (!tpl) return;
        var iconUrl = DF.Textures ? DF.Textures.getIconDataUrl(tpl.icon || 'sword') : '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-card weapon-mini-card' + (selectedId === w.itemId ? ' selected' : '');
        btn.innerHTML =
          '<div class="weapon-choice-row">' +
            '<img class="weapon-choice-icon mini" src="' + iconUrl + '" alt="" />' +
            '<div class="weapon-choice-info">' +
              '<div class="choice-name mini">' + escapeHtml(tpl.name) + '</div>' +
              '<div class="choice-meta">+' + (w.cardCount || 5) + '× ' + escapeHtml(cardTpl ? cardTpl.name : w.cardId) + '</div>' +
            '</div>' +
          '</div>';
        btn.onclick = function () {
          if (DF.Audio) DF.Audio.play('uiClick');
          onPick(w.itemId);
          renderCharacterCreation();
        };
        grid.appendChild(btn);
      })(list[i]);
    }
    parentEl.appendChild(grid);
  }

  function renderCharacterCreation() {
    if (!UNLOCKED_RACES[app.selectedRace]) app.selectedRace = 'ihminen';
    if (!UNLOCKED_CLASSES[app.selectedClass]) app.selectedClass = 'soturi';

    // Column 1: Race selector (with 5 signature racial cards!)
    var raceList = $('race-list');
    raceList.innerHTML = '';
    var raceIds = Object.keys(DF.RACES);
    for (var i = 0; i < raceIds.length; i++) {
      (function (r) {
        var locked = !UNLOCKED_RACES[r.id];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-card' +
          (app.selectedRace === r.id ? ' selected' : '') +
          (locked ? ' locked-choice' : '');
        btn.disabled = locked;
        var rCardsText = (r.starterCards && r.starterCards.length > 0)
          ? r.starterCards.map(function (cid) { return DF.CARDS[cid] ? DF.CARDS[cid].name : cid; }).join(', ')
          : '';
        btn.innerHTML =
          '<div class="choice-head">' +
            '<div class="choice-name">' + escapeHtml(r.name) + '</div>' +
            (locked ? '<span class="lock-tag">LUKITTU</span>' : '<span class="race-tag">+5 KORTTIA</span>') +
          '</div>' +
          (locked ? '' : ('<div class="choice-desc">' + escapeHtml(r.desc) + '</div>')) +
          (locked ? '' : ('<div class="choice-meta">HP ' + r.stats.maxHp + ' • Mana ' + r.stats.maxMana + ' • ' + escapeHtml(r.racialSkill.name) + '</div>')) +
          (!locked && rCardsText ? ('<div class="choice-meta" style="color:#dec07c;">Kortit: ' + escapeHtml(rCardsText) + '</div>') : '');
        if (!locked) {
          btn.onclick = function () {
            if (DF.Audio) DF.Audio.play('uiClick');
            app.selectedRace = r.id;
            renderCharacterCreation();
          };
        }
        raceList.appendChild(btn);
      })(DF.RACES[raceIds[i]]);
    }

    // Column 2: Two-weapon selector (Right hand + Left hand, 5 basic cards each)
    var weaponsCol = $('class-list');
    weaponsCol.innerHTML = '';
    renderWeaponPickerGrid(weaponsCol, 'Oikea käsi (+5 peruskorttia)', app.selectedRightWeapon, function (id) {
      app.selectedRightWeapon = id;
    });
    renderWeaponPickerGrid(weaponsCol, 'Vasen käsi (+5 peruskorttia)', app.selectedLeftWeapon, function (id) {
      app.selectedLeftWeapon = id;
    });

    var race = DF.RACES[app.selectedRace];
    var cls = DF.CLASSES[app.selectedClass];
    var mods = cls.statMods;
    var coatTpl = DF.ITEMS[cls.startingGear.coat];
    var coatMana = (coatTpl && coatTpl.manaBonus) ? coatTpl.manaBonus : 0;
    var maxHp = race.stats.maxHp + (mods.maxHp || 0);
    var maxMana = race.stats.maxMana + (mods.maxMana || 0) + coatMana;
    var maxStamina = race.stats.maxStamina + (mods.maxStamina || 0);
    var str = race.stats.str + (mods.str || 0);
    var dex = race.stats.dex + (mods.dex || 0);
    var intel = race.stats.int + (mods.int || 0);

    var rItem = DF.ITEMS[app.selectedRightWeapon];
    var lItem = DF.ITEMS[app.selectedLeftWeapon];
    var starterDeck = getSelectedStarterDeck();

    var gearNames = [];
    if (rItem) gearNames.push(rItem.name);
    if (lItem) gearNames.push(lItem.name);
    if (cls.startingGear.coat) gearNames.push(DF.ITEMS[cls.startingGear.coat].name);
    if (cls.startingGear.backpack) gearNames.push(DF.ITEMS[cls.startingGear.backpack].name);

    $('create-summary').innerHTML =
      '<div class="gold-text" style="font-family:var(--font-pixel-ui);font-size:13px;">' +
        escapeHtml(race.name + ' • ' + (rItem ? rItem.name : '') + ' & ' + (lItem ? lItem.name : '')) +
      '</div>' +
      '<div class="summary-stats">' +
        '<div>HP: <strong>' + maxHp + '</strong></div>' +
        '<div>Mana: <strong>' + maxMana + '</strong></div>' +
        '<div>Stamina: <strong>' + maxStamina + '</strong></div>' +
        '<div>VOI: <strong>' + str + '</strong></div>' +
        '<div>KET: <strong>' + dex + '</strong></div>' +
        '<div>ÄLY: <strong>' + intel + '</strong></div>' +
      '</div>' +
      '<div><strong>Rotukyky:</strong> ' + escapeHtml(race.racialSkill.name) + '</div>' +
      '<div><strong>Kädet:</strong> ' + escapeHtml((rItem ? rItem.name : '—') + ' + ' + (lItem ? lItem.name : '—')) + '</div>' +
      '<div><strong>Aloituspakka (' + starterDeck.length + '):</strong> ' + escapeHtml(formatDeckSummary(starterDeck)) + '</div>';
  }

  function fitCanvas() {
    var canvas = $('game-canvas');
    if (!canvas || !canvas.parentElement) return;
    var rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    var scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
    canvas.style.width = Math.max(240, Math.floor(canvas.width * scale)) + 'px';
    canvas.style.height = Math.max(150, Math.floor(canvas.height * scale)) + 'px';
  }

  function startNewRun() {
    DF.Textures.init();
    var loadout = {
      rightHand: app.selectedRightWeapon,
      leftHand: app.selectedLeftWeapon,
      starterDeck: getSelectedStarterDeck()
    };
    app.state = DF.Combat.createGameState(app.selectedRace, app.selectedClass, loadout);
    app.invUi.selectedUid = null;
    app.invUi.activeLootSource = null;
    app.drag = null;

    if (app.selectedClass === 'maagi') {
      app.combatPlan = {
        bodyPart: 'torso',
        rightAction: 'spell',
        rightAttackType: 'thrust',
        rightSpellId: 'fireball',
        leftAction: 'none',
        leftAttackType: 'crush',
        leftSpellId: null
      };
    } else {
      app.combatPlan = {
        bodyPart: 'torso',
        rightAction: 'attack',
        rightAttackType: 'slash',
        rightSpellId: null,
        leftAction: 'block',
        leftAttackType: 'crush',
        leftSpellId: null
      };
    }

    var canvas = $('game-canvas');
    if (!app.raycaster) {
      app.raycaster = DF.Raycaster.create(canvas);
    }
    app.raycaster.snapCamera(app.state.player);

    closeAllModals(true);
    showScreen('screen-game');
    if (DF.Audio) {
      DF.Audio.unlock();
      DF.Audio.play('stairs');
      DF.Audio.syncGameState(app.state);
    }
    refreshHud();
    fitCanvas();

    if (!app.rafId) {
      app.lastTs = performance.now();
      app.rafId = requestAnimationFrame(gameLoop);
    }
  }

  // ===================== MAIN RENDER LOOP =====================
  function gameLoop(ts) {
    var dt = Math.min(0.1, Math.max(0.001, (ts - app.lastTs) / 1000));
    app.lastTs = ts;

    if (app.state && app.raycaster) {
      // Decay visual timers on enemies
      var enemies = app.state.dungeon.enemies;
      for (var i = 0; i < enemies.length; i++) {
        if (enemies[i].hurtTimer > 0) enemies[i].hurtTimer = Math.max(0, enemies[i].hurtTimer - dt * 2.5);
        if (enemies[i].attackTimer > 0) enemies[i].attackTimer = Math.max(0, enemies[i].attackTimer - dt * 2.2);
      }
      app.raycaster.render(app.state, dt);
    }

    app.rafId = requestAnimationFrame(gameLoop);
  }

  // ===================== HUD REFRESH =====================
  function refreshHud() {
    var st = app.state;
    if (!st) return;
    DF.Combat.syncDerivedStats(st);
    var p = st.player;
    var inv = st.inventory;
    var magic = DF.Inventory.getMagicSummary(inv);

    $('hud-char-title').textContent = p.raceName + ' ' + p.className;
    $('hud-level').textContent = p.level;
    $('hud-xp').textContent = p.xp + '/' + p.xpToNext;
    $('hud-depth').textContent = st.dungeon.depth;
    $('hud-turns').textContent = p.turns;
    $('hud-kills').textContent = p.kills;
    $('hud-relic-badge').textContent = '★ ' + magic.totalRelics;

    var tpBadge = $('hud-tp-badge');
    if (tpBadge) {
      tpBadge.classList.add('hidden');
    }

    // Bars
    setBar('hp', p.hp, p.maxHp);
    setBar('mana', p.mana, p.maxMana);
    setBar('stamina', p.stamina, p.maxStamina);
    setBar('hunger', Math.round(p.hunger), 100);
    setBar('thirst', Math.round(p.thirst), 100);

    $('stat-armor').textContent = DF.Combat.getPlayerArmor(st);
    $('stat-str').textContent = p.str;
    $('stat-dex').textContent = p.dex;
    $('stat-int').textContent = p.int;

    // Compass & Fog-of-War Minimap
    $('viewport-compass').textContent = DF.DIRS[p.dir].name + ' • Kerros ' + st.dungeon.depth;
    renderMinimap();

    // Buffs & survival warnings
    var buffsEl = $('active-buffs');
    var bHtml = '';
    if (p.buffs.poisonTurns > 0) bHtml += '<span class="buff-tag poison">☠ MYRKYTETTY (' + p.buffs.poisonTurns + 'v)</span>';
    if (p.hunger <= 20) bHtml += '<span class="buff-tag warn">NÄLKÄ!</span>';
    if (p.thirst <= 20) bHtml += '<span class="buff-tag warn">JANO!</span>';
    if (p.buffs.powerStrikeReady) bHtml += '<span class="buff-tag">Murskaava Isku valmis</span>';
    if (p.buffs.battleCry) bHtml += '<span class="buff-tag">Taisteluhuuto (+50%)</span>';
    if (p.buffs.spellBoost) bHtml += '<span class="buff-tag">Loitsuboosti (+50%)</span>';
    if (p.buffs.blockBoost) bHtml += '<span class="buff-tag">Suoja-asento (+50%)</span>';
    if (p.buffs.shieldWallTurns > 0) bHtml += '<span class="buff-tag">Kilpimuuri (' + p.buffs.shieldWallTurns + ')</span>';
    if (p.buffs.focusTurns > 0) bHtml += '<span class="buff-tag">Ikiaikainen Näky (' + p.buffs.focusTurns + ')</span>';
    if (p.buffs.stoneTurns > 0) bHtml += '<span class="buff-tag">Kivennahka (' + p.buffs.stoneTurns + ')</span>';
    if (p.buffs.lightTurns > 0) bHtml += '<span class="buff-tag">Taikavalo (' + p.buffs.lightTurns + ')</span>';
    buffsEl.innerHTML = bHtml;

    // Hands display
    renderHandCard('hud-left-hand', 'Vasen käsi', inv.leftHand, inv.rightHand && isTwoHanded(inv.rightHand));
    renderHandCard('hud-right-hand', 'Oikea käsi', inv.rightHand, false);

    // Relics summary
    var relicsEl = $('hud-relics-list');
    if (magic.totalRelics === 0) {
      relicsEl.innerHTML = '<span class="muted">—</span>';
    } else {
      var rHtml = '';
      var mapNames = {
        blood_chalice: 'Verimalja',
        ember_eye: 'Hiilensilmä',
        mirror_shard: 'Peilikivi',
        void_idol: 'Tyhjyyden Epäjumala',
        bone_dice: 'Luunopat'
      };
      var rKeys = Object.keys(mapNames);
      for (var i = 0; i < rKeys.length; i++) {
        var cnt = magic.counts[rKeys[i]] || 0;
        if (cnt > 0) {
          rHtml += '<span class="relic-chip">' + mapNames[rKeys[i]] + (cnt > 1 ? ' ×' + cnt : '') + '</span>';
        }
      }
      relicsEl.innerHTML = rHtml;
    }

    // Slay-the-Spire Card Hand & Racial Button
    renderCardHand();
    updateRacialButton();

    // Lock movement buttons visually after playing cards in combat
    var moveLocked = !!(p.playedCardThisTurn && DF.Combat.isInCombat && DF.Combat.isInCombat(st));
    var moveActs = { forward: true, backward: true, strafeL: true, strafeR: true };
    var navBtnsHud = document.querySelectorAll('.nav-btn');
    for (var nb = 0; nb < navBtnsHud.length; nb++) {
      var act = navBtnsHud[nb].getAttribute('data-act');
      if (moveActs[act]) {
        navBtnsHud[nb].disabled = moveLocked;
        navBtnsHud[nb].title = moveLocked ? 'Pelasit jo kortin taistelussa — paina [Space] lopettaaksesi vuoron!' : '';
      }
    }

    // Contextual prompt (stairs / chest / loot in front or under feet)
    updateContextualPrompt();
    updateBossHudBar();

    // Open Draft Reward modal if Orc just died and dropped a card pick!
    if (!p.dead && st.deck && st.deck.pendingDraft && app.activeModal !== 'draft' && app.activeModal !== 'death') {
      openDraftModal();
    }

    // Combat log
    var logEl = $('combat-log');
    var logHtml = '';
    for (var l = st.log.length - 1; l >= Math.max(0, st.log.length - 30); l--) {
      var entry = st.log[l];
      logHtml += '<div class="log-entry log-' + escapeHtml(entry.type) + '">' + escapeHtml(entry.text) + '</div>';
    }
    logEl.innerHTML = logHtml;

    // Auto-save active living run, or clear auto-save on permadeath
    if (p.dead) {
      clearAutoSave();
    } else {
      autoSaveCurrentRun();
    }

    // Check permadeath
    if (p.dead && app.activeModal !== 'death') {
      showDeathModal();
    }
  }

  function renderMinimap() {
    var st = app.state;
    var canvas = $('minimap-canvas');
    if (!st || !st.dungeon || !canvas) return;

    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    var d = st.dungeon;
    var p = st.player;
    var visited = d.visited || {};

    // Pitch-black fog of war background
    ctx.fillStyle = '#060504';
    ctx.fillRect(0, 0, W, H);

    var tileSz = Math.max(3, Math.floor(Math.min((W - 4) / d.width, (H - 4) / d.height)));
    var offX = Math.floor((W - d.width * tileSz) * 0.5);
    var offY = Math.floor((H - d.height * tileSz) * 0.5);

    // Draw ONLY tiles the player has actually visited!
    for (var y = 0; y < d.height; y++) {
      for (var x = 0; x < d.width; x++) {
        if (!visited[x + ',' + y]) continue;
        var px = offX + x * tileSz;
        var py = offY + y * tileSz;

        // Visited stone floor
        ctx.fillStyle = '#6b5a42';
        ctx.fillRect(px, py, tileSz, tileSz);

        // Subtle dark border on wall-adjacent edges of visited tiles for clean corridor readability
        ctx.fillStyle = '#292017';
        if (y > 0 && d.grid[y - 1][x] === DF.TILE.WALL) ctx.fillRect(px, py, tileSz, 1);
        if (y < d.height - 1 && d.grid[y + 1][x] === DF.TILE.WALL) ctx.fillRect(px, py + tileSz - 1, tileSz, 1);
        if (x > 0 && d.grid[y][x - 1] === DF.TILE.WALL) ctx.fillRect(px, py, 1, tileSz);
        if (x < d.width - 1 && d.grid[y][x + 1] === DF.TILE.WALL) ctx.fillRect(px + tileSz - 1, py, 1, tileSz);
      }
    }

    // Draw player position & facing direction arrow
    var ppx = offX + p.x * tileSz;
    var ppy = offY + p.y * tileSz;
    var cx = ppx + tileSz * 0.5;
    var cy = ppy + tileSz * 0.5;
    var dir = DF.DIRS[p.dir] || DF.DIRS[0];

    ctx.fillStyle = '#ffd966';
    ctx.fillRect(ppx, ppy, tileSz, tileSz);
    // Facing indicator pixel on the front edge
    ctx.fillStyle = '#ff3b24';
    var dotSz = Math.max(2, Math.floor(tileSz * 0.42));
    var fx = Math.round(cx + dir.dx * (tileSz * 0.42) - dotSz * 0.5);
    var fy = Math.round(cy + dir.dy * (tileSz * 0.42) - dotSz * 0.5);
    ctx.fillRect(fx, fy, dotSz, dotSz);
  }

  function setBar(name, val, max) {
    var pct = max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 0;
    $('bar-' + name).style.width = pct + '%';
    $('val-' + name).textContent = Math.max(0, Math.round(val)) + ' / ' + Math.round(max);
  }

  function isTwoHanded(item) {
    if (!item) return false;
    var tpl = DF.Inventory.getTemplate(item);
    return !!(tpl && tpl.hands === 2);
  }

  function renderHandCard(elId, label, item, occupiedBy2H) {
    var el = $(elId);
    if (occupiedBy2H) {
      el.innerHTML = '<div class="hand-meta"><div class="hand-slot-lbl">' + label + '</div><div class="muted">(2-käden ase)</div></div>';
      return;
    }
    if (!item) {
      el.innerHTML = '<div class="hand-meta"><div class="hand-slot-lbl">' + label + '</div><div class="muted">Paljas käsi</div></div>';
      return;
    }
    var durHtml = '';
    if (item.maxDurability) {
      var pct = Math.round((item.durability / item.maxDurability) * 100);
      var col = pct <= 25 ? '#d64141' : (pct <= 55 ? '#d49a38' : '#7db84f');
      durHtml = '<div class="dur-mini"><div style="width:' + pct + '%;background:' + col + ';"></div></div>';
    }
    el.innerHTML =
      '<img src="' + getIconUrl(item) + '" alt="" />' +
      '<div class="hand-meta">' +
        '<div class="hand-slot-lbl">' + label + '</div>' +
        '<div class="hand-item-name" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</div>' +
        durHtml +
      '</div>';
  }

  function updateRacialButton() {
    var st = app.state;
    if (!st) return;
    var p = st.player;
    var race = DF.RACES[p.raceId];
    var btn = $('btn-racial');
    if (!btn || !race) return;
    var cd = p.cooldowns[race.racialSkill.id] || 0;
    btn.disabled = cd > 0;
    btn.title = race.racialSkill.desc;
    btn.textContent = '[G] ' + race.racialSkill.name + (cd > 0 ? ' (' + cd + 'v)' : '');
  }

  var CARD_TYPE_LABELS = {
    attack: 'Hyökkäys',
    defense: 'Puolustus',
    spell: 'Loitsu',
    skill: 'Taito'
  };

  // ===================== PROCEDURAL TATTERED ANTIQUE SCROLL TEXTURE =====================
  var SCROLL_TEX_CACHE = {};
  var SCROLL_TYPE_PAL = {
    attack:  { ink: [118, 26, 20],  ribbon: [138, 32, 24], ribbonHi: [184, 58, 44],  stain: [120, 22, 18] },
    defense: { ink: [28, 66, 108],  ribbon: [34, 74, 118], ribbonHi: [74, 128, 178], stain: [40, 62, 86] },
    spell:   { ink: [78, 36, 124],  ribbon: [88, 40, 138], ribbonHi: [146, 86, 206], stain: [74, 34, 108] },
    skill:   { ink: [108, 78, 22],  ribbon: [118, 86, 26], ribbonHi: [186, 144, 58], stain: [92, 66, 24] }
  };

  function hashScrollSeed(str) {
    var h = 2166136261;
    var s = String(str || 'scroll');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 9973 + 11;
  }

  function scrollHash2(x, y, seed) {
    var h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) & 0xffff) / 65535;
  }

  function scrollVNoise(x, y, seed) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var u = fx * fx * (3 - 2 * fx);
    var v = fy * fy * (3 - 2 * fy);
    var a = scrollHash2(ix, iy, seed);
    var b = scrollHash2(ix + 1, iy, seed);
    var c = scrollHash2(ix, iy + 1, seed);
    var d = scrollHash2(ix + 1, iy + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function scrollFbm(x, y, seed) {
    return (
      scrollVNoise(x, y, seed) * 0.55 +
      scrollVNoise(x * 2.1 + 7.3, y * 2.1 + 3.1, seed + 17) * 0.30 +
      scrollVNoise(x * 4.3 + 1.9, y * 4.3 + 11.4, seed + 53) * 0.15
    );
  }

  function getScrollBackdropUrl(cardType, cardId) {
    var key = (cardType || 'skill') + '_' + (cardId || 'default');
    if (SCROLL_TEX_CACHE[key]) return SCROLL_TEX_CACHE[key];

    var W = 96;
    var H = 140;
    var seed = hashScrollSeed(key);
    var tp = SCROLL_TYPE_PAL[cardType] || SCROLL_TYPE_PAL.skill;
    var bayerMat = (typeof DEATH_BAYER4 !== 'undefined' && DEATH_BAYER4)
      ? DEATH_BAYER4
      : [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(W, H);
    var out = img.data;

    function putPx(x, y, r, g, b, a) {
      var o = (y * W + x) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
    function clampN(v, lo, hi) {
      return v < lo ? lo : (v > hi ? hi : v);
    }

    // Deeper characterful rips in upper zone (beside art/header), tiny gentle nicks in text zone (y=64..118)
    var ripsL = [
      [22 + Math.floor(scrollHash2(1, 0, seed) * 18), 3.2 + scrollHash2(2, 0, seed) * 2.2, 2.2 + scrollHash2(3, 0, seed) * 1.8],
      [46 + Math.floor(scrollHash2(4, 0, seed) * 14), 2.8 + scrollHash2(5, 0, seed) * 2.0, 2.0 + scrollHash2(6, 0, seed) * 1.8],
      [74 + Math.floor(scrollHash2(7, 0, seed) * 18), 1.3 + scrollHash2(8, 0, seed) * 0.9, 1.5 + scrollHash2(9, 0, seed) * 1.2],
      [100 + Math.floor(scrollHash2(19, 0, seed) * 14), 1.2 + scrollHash2(20, 0, seed) * 0.9, 1.4 + scrollHash2(21, 0, seed) * 1.2]
    ];
    var ripsR = [
      [24 + Math.floor(scrollHash2(10, 0, seed) * 18), 3.2 + scrollHash2(11, 0, seed) * 2.2, 2.2 + scrollHash2(12, 0, seed) * 1.8],
      [48 + Math.floor(scrollHash2(13, 0, seed) * 14), 2.8 + scrollHash2(14, 0, seed) * 2.0, 2.0 + scrollHash2(15, 0, seed) * 1.8],
      [76 + Math.floor(scrollHash2(16, 0, seed) * 18), 1.3 + scrollHash2(17, 0, seed) * 0.9, 1.5 + scrollHash2(18, 0, seed) * 1.2],
      [102 + Math.floor(scrollHash2(22, 0, seed) * 14), 1.2 + scrollHash2(23, 0, seed) * 0.9, 1.4 + scrollHash2(24, 0, seed) * 1.2]
    ];

    var leftEdge = new Int16Array(H);
    var rightEdge = new Int16Array(H);
    for (var y0 = 0; y0 < H; y0++) {
      var inText0 = (y0 >= 64 && y0 <= 118);
      var wobble = inText0 ? 1.6 : 2.6;
      var jitter = inText0 ? 0.9 : 1.2;
      var jl = (scrollVNoise(0.5, y0 * 0.24, seed + 101) - 0.5) * wobble + (scrollHash2(y0, 1, seed) - 0.5) * jitter;
      var jr = (scrollVNoise(1.5, y0 * 0.24, seed + 202) - 0.5) * wobble + (scrollHash2(y0, 2, seed) - 0.5) * jitter;
      for (var ri = 0; ri < ripsL.length; ri++) {
        var dl = Math.abs(y0 - ripsL[ri][0]);
        if (dl < ripsL[ri][2]) jl += (1 - dl / ripsL[ri][2]) * ripsL[ri][1];
      }
      for (var rj = 0; rj < ripsR.length; rj++) {
        var dr = Math.abs(y0 - ripsR[rj][0]);
        if (dr < ripsR[rj][2]) jr += (1 - dr / ripsR[rj][2]) * ripsR[rj][1];
      }
      if (y0 < 16) {
        var tt = Math.max(0, (y0 - 11) / 5);
        jl *= tt; jr *= tt;
      } else if (y0 > H - 17) {
        var tb = Math.max(0, (H - 12 - y0) / 5);
        jl *= tb; jr *= tb;
      }
      var maxIn = inText0 ? 9 : 11;
      leftEdge[y0] = Math.round(clampN(6.8 + jl, 5, maxIn));
      rightEdge[y0] = Math.round(clampN(W - 7.8 - jr, W - 1 - maxIn, W - 6));
    }

    // Organic damp stains (warped with noise so they look like real aged water blotches)
    var stains = [
      [18 + scrollHash2(21, 1, seed) * 18, 26 + scrollHash2(22, 1, seed) * 26, 8 + scrollHash2(23, 1, seed) * 6],
      [W - 20 - scrollHash2(24, 1, seed) * 18, 86 + scrollHash2(25, 1, seed) * 28, 8 + scrollHash2(26, 1, seed) * 7]
    ];

    // Two aged fold creases
    var crease1Y = 44 + Math.floor(scrollHash2(30, 1, seed) * 14);
    var crease1S = (scrollHash2(31, 1, seed) - 0.5) * 0.14;
    var crease2Y = 92 + Math.floor(scrollHash2(32, 1, seed) * 18);
    var crease2S = (scrollHash2(33, 1, seed) - 0.5) * 0.16;

    // Tiny wormholes kept strictly in upper margins away from text
    var holes = [
      [9 + Math.floor(scrollHash2(40, 1, seed) * 2), 26 + Math.floor(scrollHash2(41, 1, seed) * 16)],
      [W - 10 - Math.floor(scrollHash2(42, 1, seed) * 2), 40 + Math.floor(scrollHash2(43, 1, seed) * 18)]
    ];

    // Foxing / dried ink / blood specks
    var specks = [];
    for (var si = 0; si < 8; si++) {
      specks.push([
        12 + Math.floor(scrollHash2(50 + si, 2, seed) * (W - 24)),
        16 + Math.floor(scrollHash2(50 + si, 3, seed) * (H - 32)),
        0.7 + scrollHash2(50 + si, 4, seed) * 1.1,
        (si % 3 === 0)
      ]);
    }

    // ---- 1. WEATHERED PARCHMENT SHEET ----
    var bx0 = 11, bx1 = W - 12, by0 = 16, by1 = H - 17;
    for (var y = 11; y < H - 11; y++) {
      var le = leftEdge[y];
      var re = rightEdge[y];
      var bRow = bayerMat[y & 3];
      var inTextZone = (y >= 64 && y <= 118);
      for (var x = le; x <= re; x++) {
        var isHole = false;
        var holeRim = false;
        for (var hi = 0; hi < holes.length; hi++) {
          var hd = Math.hypot(x - holes[hi][0], y - holes[hi][1]);
          if (hd < 1.1) isHole = true;
          else if (hd < 2.0) holeRim = true;
        }
        if (isHole) continue;

        var distL = x - le;
        var distR = re - x;
        var distEdge = distL < distR ? distL : distR;
        if (distEdge === 0) {
          putPx(x, y, 22, 13, 6, 255);
          continue;
        }

        var n = scrollFbm(x * 0.085, y * 0.085, seed);
        var fine = scrollHash2(x, y, seed + 77) * 0.065;
        var fiber = (y % 3 === 0) ? 0.026 : -0.013;

        var edgeSpan = inTextZone ? 6.5 : 8.5;
        var notchBurn = (distL < 5 ? Math.max(0, (le - 7) * 0.05) : 0) +
                        (distR < 5 ? Math.max(0, ((W - 8) - re) * 0.05) : 0);
        var edgeAge = Math.max(0, 1 - distEdge / edgeSpan) * (0.28 + notchBurn);

        var rollShadow = 0;
        if (y < 19) rollShadow = (1 - (y - 11) / 8) * 0.44;
        else if (y > H - 20) rollShadow = (1 - (H - 12 - y) / 8) * 0.46;

        // Organic noise-warped water stains (lighter over text for crisp legibility)
        var stainDark = 0;
        for (var sti = 0; sti < stains.length; sti++) {
          var stp = stains[sti];
          var warp = (scrollVNoise(x * 0.16, y * 0.16, seed + 600 + sti * 31) - 0.5) * 4.2;
          var sd = Math.hypot(x - stp[0], y - stp[1]) + warp;
          if (sd < stp[2] + 1.4) {
            var stMult = inTextZone ? 0.65 : 1.0;
            stainDark += (Math.abs(sd - stp[2]) < 1.5 ? 0.14 : 0.055) * stMult;
          }
        }

        // Paper fold creases
        var creaseMod = 0;
        var cy1 = crease1Y + (x - W * 0.5) * crease1S;
        var cy2 = crease2Y + (x - W * 0.5) * crease2S;
        if (Math.abs(y - cy1) < 0.7) creaseMod -= 0.14;
        else if (Math.abs(y - (cy1 + 1.1)) < 0.7) creaseMod += 0.09;
        if (Math.abs(y - cy2) < 0.7) creaseMod -= 0.10;
        else if (Math.abs(y - (cy2 + 1.1)) < 0.7) creaseMod += 0.07;

        // Hairline micro-tears only on upper rips (never cutting across text!)
        var tearCrack = 0;
        if (!inTextZone) {
          for (var tl = 0; tl < 2; tl++) {
            if (Math.abs(y - ripsL[tl][0]) < 0.7 && distL < ripsL[tl][1] + 2.5) {
              tearCrack = Math.max(tearCrack, (1 - distL / (ripsL[tl][1] + 2.5)) * 0.34);
            }
          }
          for (var tr = 0; tr < 2; tr++) {
            if (Math.abs(y - ripsR[tr][0]) < 0.7 && distR < ripsR[tr][1] + 2.5) {
              tearCrack = Math.max(tearCrack, (1 - distR / (ripsR[tr][1] + 2.5)) * 0.34);
            }
          }
        }

        var frayHi = (distEdge === 1 && scrollHash2(x, y, seed + 33) > 0.35) ? 0.09 : 0;
        var val = 0.74 + (n - 0.5) * 0.28 + fine + fiber + creaseMod + frayHi - edgeAge - rollShadow - stainDark - tearCrack;
        if (holeRim) val -= 0.25;

        var bBias = ((bRow[x & 3] / 16) - 0.5) * 0.08;
        var v = clampN(val + bBias, 0, 1);

        var r, g, b;
        if (v > 0.80)      { r = 224; g = 202; b = 154; }
        else if (v > 0.68) { r = 208; g = 182; b = 132; }
        else if (v > 0.55) { r = 188; g = 158; b = 108; }
        else if (v > 0.42) { r = 158; g = 126; b = 80; }
        else if (v > 0.28) { r = 122; g = 91;  b = 53; }
        else if (v > 0.16) { r = 86;  g = 60;  b = 34; }
        else               { r = 52;  g = 34;  b = 18; }

        for (var pk = 0; pk < specks.length; pk++) {
          var sp = specks[pk];
          if (Math.hypot(x - sp[0], y - sp[1]) <= sp[2]) {
            var sc = sp[3] ? tp.stain : [78, 52, 26];
            var wSp = inTextZone ? 0.26 : 0.42;
            r = (r * (1 - wSp) + sc[0] * wSp) | 0;
            g = (g * (1 - wSp) + sc[1] * wSp) | 0;
            b = (b * (1 - wSp) + sc[2] * wSp) | 0;
          }
        }

        // Worn illuminated manuscript double-border & corner filigree diamonds
        var inOuter = ((x === bx0 || x === bx1) && y >= by0 && y <= by1) || ((y === by0 || y === by1) && x >= bx0 && x <= bx1);
        var inInner = ((x === bx0 + 2 || x === bx1 - 2) && y >= by0 + 2 && y <= by1 - 2) || ((y === by0 + 2 || y === by1 - 2) && x >= bx0 + 2 && x <= bx1 - 2);
        var inCorner =
          (Math.abs(x - (bx0 + 3)) + Math.abs(y - (by0 + 3)) === 2) ||
          (Math.abs(x - (bx1 - 3)) + Math.abs(y - (by0 + 3)) === 2) ||
          (Math.abs(x - (bx0 + 3)) + Math.abs(y - (by1 - 3)) === 2) ||
          (Math.abs(x - (bx1 - 3)) + Math.abs(y - (by1 - 3)) === 2);

        if ((inOuter || inInner || inCorner) && distEdge >= 1) {
          var wear = scrollHash2(x, y, seed + 909);
          if (inCorner || (inOuter && wear > 0.16) || (inInner && wear > 0.34)) {
            var aInk = inCorner ? 0.72 : (inOuter ? 0.56 : 0.32);
            r = (r * (1 - aInk) + tp.ink[0] * aInk) | 0;
            g = (g * (1 - aInk) + tp.ink[1] * aInk) | 0;
            b = (b * (1 - aInk) + tp.ink[2] * aInk) | 0;
          }
        }

        putPx(x, y, r, g, b, 255);
      }
    }

    // ---- 2. CARVED WOODEN ROLLERS & COILED PARCHMENT CYLINDERS (TOP & BOTTOM) ----
    function drawRoller(yTop, isBottom) {
      var barH = 11;
      for (var ry = 0; ry < barH; ry++) {
        var yy = yTop + ry;
        var ny = (ry / (barH - 1)) * 2 - 1;
        var cyl = Math.cos((ny + 0.18) * 1.25);
        var bRowR = bayerMat[yy & 3];
        for (var xx = 0; xx < W; xx++) {
          if (xx < 8 || xx >= W - 8) {
            var fx = xx < 8 ? xx : (W - 1 - xx);
            var halfH = fx >= 5 ? 2.6 : (fx >= 2 ? 4.2 : (fx === 1 ? 3.2 : 1.8));
            var dy = Math.abs(ry - (barH - 1) * 0.5);
            if (dy <= halfH) {
              if (dy > halfH - 1.0 || fx === 0) {
                putPx(xx, yy, 14, 8, 4, 255);
              } else if (fx === 5 || fx === 6) {
                var bc = 0.72 + (cyl - 0.5) * 0.55;
                putPx(xx, yy, clampN(198 * bc, 40, 235) | 0, clampN(156 * bc, 30, 195) | 0, clampN(74 * bc, 15, 110) | 0, 255);
              } else {
                var grain = (scrollHash2(xx, yy, seed + 404) - 0.5) * 0.18;
                var wc = clampN(0.45 + cyl * 0.52 + grain, 0.15, 1.0);
                putPx(xx, yy, (128 * wc) | 0, (80 * wc) | 0, (42 * wc) | 0, 255);
              }
            }
            continue;
          }

          if (ry === 0 || ry === barH - 1 || xx === 8 || xx === W - 9) {
            putPx(xx, yy, 20, 11, 5, 255);
            continue;
          }

          if (xx <= 11 || xx >= W - 12) {
            var sc = ((xx + ry) % 2 === 0) ? 0.42 : 0.72;
            putPx(xx, yy, (175 * sc) | 0, (142 * sc) | 0, (94 * sc) | 0, 255);
            continue;
          }

          if ((xx >= 14 && xx <= 17) || (xx >= W - 18 && xx <= W - 15)) {
            var rb = (cyl > 0.72 && (xx === 15 || xx === W - 16)) ? tp.ribbonHi : tp.ribbon;
            var rf = clampN(0.45 + cyl * 0.60, 0.25, 1.08);
            putPx(xx, yy, clampN(rb[0] * rf, 0, 255) | 0, clampN(rb[1] * rf, 0, 255) | 0, clampN(rb[2] * rf, 0, 255) | 0, 255);
            continue;
          }

          var wrinkle = (scrollVNoise(xx * 0.28, ry * 0.5, seed + (isBottom ? 800 : 700)) - 0.5) * 0.22;
          var rBias = ((bRowR[xx & 3] / 16) - 0.5) * 0.08;
          var rv = clampN(0.28 + cyl * 0.62 + wrinkle + rBias, 0.10, 1.0);
          if (rv > 0.78)      putPx(xx, yy, 232, 210, 162, 255);
          else if (rv > 0.62) putPx(xx, yy, 206, 178, 128, 255);
          else if (rv > 0.46) putPx(xx, yy, 172, 140, 92, 255);
          else if (rv > 0.30) putPx(xx, yy, 128, 98, 58, 255);
          else                putPx(xx, yy, 82, 58, 32, 255);
        }
      }
    }

    drawRoller(1, false);
    drawRoller(H - 12, true);

    ctx.putImageData(img, 0, 0);
    var url = canvas.toDataURL('image/png');
    SCROLL_TEX_CACHE[key] = url;
    return url;
  }

  function formatCardDescHtml(rawDesc) {
    var safe = escapeHtml(rawDesc || '');
    return safe.replace(/\[([a-z0-9_]+)\]/g, function (match, key) {
      var meta = (DF.KEYWORD_META && DF.KEYWORD_META[key]) ? DF.KEYWORD_META[key] : null;
      return meta ? escapeHtml(meta.label) : match;
    });
  }

  function formatCardDescPlain(rawDesc) {
    return String(rawDesc || '').replace(/\[([a-z0-9_]+)\]/g, function (match, key) {
      var meta = (DF.KEYWORD_META && DF.KEYWORD_META[key]) ? DF.KEYWORD_META[key] : null;
      return meta ? (' ' + meta.label) : match;
    }).replace(/\s+/g, ' ').trim();
  }

  function buildPlayingCardInnerHtml(cs, hotkeyNum, showDraftHint) {
    var enoughMana = app.state ? (app.state.player.mana >= cs.manaCost) : true;
    var reqOk = cs.reqStatus.ok;
    var manaCls = cs.manaCost === 0 ? 'free' : (!enoughMana && !showDraftHint ? 'no-mana' : '');
    var artUrl = DF.Textures.getCardArtDataUrl(cs.cardId);
    var scrollBgUrl = getScrollBackdropUrl(cs.type, cs.cardId);

    var reqHtml = '';
    if (cs.requires) {
      reqHtml = reqOk
        ? '<div class="sc-req ok">' + escapeHtml(cs.reqStatus.label) + '</div>'
        : '<div class="sc-req missing">' + escapeHtml(cs.reqStatus.label) + (cs.reqStatus.broken ? ' (RIKKI)' : '') + '</div>';
    } else if (cs.raceOnly && DF.RACES[cs.raceOnly]) {
      reqHtml = '<div class="sc-req racial">' + escapeHtml(DF.RACES[cs.raceOnly].name.toUpperCase()) + '</div>';
    } else {
      reqHtml = '<div class="sc-req any">YLEINEN</div>';
    }

    var typeLabels = { attack: 'HYÖKKÄYS', defense: 'TORJUNTA', spell: 'LOITSU', skill: 'TAITO' };
    var footerRightHtml = showDraftHint === 'codex'
      ? '<span class="sc-key">' + escapeHtml(typeLabels[cs.type] || 'KORTTI') + '</span>'
      : (showDraftHint
        ? '<span class="sc-key gold-text">VALITSE</span>'
        : '<span class="sc-key">[' + hotkeyNum + ']</span>');

    return (
      '<img class="sc-bg" src="' + scrollBgUrl + '" alt="" aria-hidden="true" />' +
      '<div class="sc-mana ' + manaCls + '" title="Manahinta">' + cs.manaCost + '</div>' +
      '<div class="sc-scroll-content">' +
        '<div class="sc-header">' +
          '<div class="sc-title">' + escapeHtml(cs.name) + '</div>' +
        '</div>' +
        '<div class="sc-art-frame">' +
          '<img class="sc-art" src="' + artUrl + '" alt="" />' +
          reqHtml +
        '</div>' +
        '<div class="sc-parchment">' +
          '<div class="sc-desc">' + formatCardDescHtml(cs.desc) + '</div>' +
        '</div>' +
        '<div class="sc-footer">' +
          '<span class="sc-type">ETÄ: ' + (cs.range || 0) + '</span>' +
          footerRightHtml +
        '</div>' +
      '</div>'
    );
  }

  var handAnimState = {
    deckRef: null,
    cycleSeq: -1,
    uids: {}
  };

  function spawnDiscardGhosts(handEl) {
    if (!handEl) return;
    var wrap = handEl.closest('.card-hand-wrap');
    if (!wrap) return;

    var oldCards = handEl.querySelectorAll('.spell-card');
    if (!oldCards || oldCards.length === 0) return;

    var wrapRect = wrap.getBoundingClientRect();
    var ghostLayer = document.createElement('div');
    ghostLayer.className = 'discard-ghost-layer';
    ghostLayer.setAttribute('aria-hidden', 'true');

    for (var g = 0; g < oldCards.length; g++) {
      var src = oldCards[g];
      var rect = src.getBoundingClientRect();
      var cx = rect.left + rect.width * 0.5 - wrapRect.left;
      var cy = rect.top + rect.height * 0.5 - wrapRect.top;
      var clone = src.cloneNode(true);
      clone.disabled = true;
      clone.classList.remove('is-drawing');
      clone.classList.add('is-discarding');
      clone.style.position = 'absolute';
      clone.style.left = (cx - src.offsetWidth * 0.5) + 'px';
      clone.style.top = (cy - src.offsetHeight * 0.5) + 'px';
      clone.style.transformOrigin = '50% 50%';
      clone.style.marginLeft = '0px';
      clone.style.setProperty('--discard-delay', (g * 26) + 'ms');
      ghostLayer.appendChild(clone);
    }

    wrap.appendChild(ghostLayer);
    setTimeout(function () {
      if (ghostLayer.parentNode) ghostLayer.parentNode.removeChild(ghostLayer);
    }, 380);
  }

  function renderCardHand() {
    var st = app.state;
    if (!st || !st.deck || !DF.Deck) return;
    var p = st.player;
    var deck = st.deck;

    $('hud-block').textContent = p.block || 0;
    $('hud-draw-cnt').textContent = deck.drawPile.length;
    $('hud-discard-cnt').textContent = deck.discardPile.length;

    var handEl = $('card-hand');
    var curCycleSeq = deck.cycleSeq || 0;
    var isNewDeck = (handAnimState.deckRef !== deck);
    var isFullCycle = (!isNewDeck && curCycleSeq !== handAnimState.cycleSeq);

    if (isFullCycle) {
      spawnDiscardGhosts(handEl);
    }

    handEl.innerHTML = '';

    var count = deck.hand.length;
    if (count === 0) {
      handAnimState.deckRef = deck;
      handAnimState.cycleSeq = curCycleSeq;
      handAnimState.uids = {};
      handEl.innerHTML = '<div class="muted hand-empty-msg">Ei kääröjä kädessä.</div>';
      return;
    }

    // Dynamic overlap so 1..8 tattered scrolls stay neatly fanned in hand without clipping
    var overlapPx = count <= 3 ? -10
      : (count === 4 ? -16
        : (count === 5 ? -24
          : (count === 6 ? -38
            : (count === 7 ? -50 : -60))));
    handEl.style.setProperty('--hand-overlap', overlapPx + 'px');

    var maxAngle = count <= 1 ? 0 : Math.min(15, 3.4 * (count - 1));
    var maxDrop = count <= 1 ? 0 : Math.min(22, 4.8 * (count - 1));
    var cardNodes = [];
    var drawOrder = 0;
    var baseDelayMs = isFullCycle ? 70 : 0;
    var nextUids = {};

    function applyHoverSpread(hoveredIdx) {
      for (var k = 0; k < cardNodes.length; k++) {
        var shift = 0;
        if (hoveredIdx >= 0 && k !== hoveredIdx) {
          var delta = k - hoveredIdx;
          if (Math.abs(delta) === 1) shift = delta < 0 ? -16 : 16;
          else shift = delta < 0 ? -8 : 8;
        }
        cardNodes[k].style.setProperty('--fan-shift', shift + 'px');
      }
    }

    for (var i = 0; i < count; i++) {
      (function (cardInst, idx) {
        var cs = DF.Deck.getCardStats(st, cardInst);
        if (!cs) return;

        nextUids[cardInst.uid] = true;
        var shouldAnimateDraw = isNewDeck || isFullCycle || !handAnimState.uids[cardInst.uid];

        var enoughMana = p.mana >= cs.manaCost;
        var reqOk = cs.reqStatus.ok;
        var inRangeTarget = cs.range > 0 ? DF.Combat.findBestEnemyInRange(st, cs.range) : true;
        var playable = enoughMana && reqOk && !!inRangeTarget;

        var t = count > 1 ? ((idx / (count - 1)) * 2 - 1) : 0; // -1 .. +1
        var rotDeg = (t * maxAngle).toFixed(2);
        var dropPx = (Math.pow(Math.abs(t), 1.8) * maxDrop).toFixed(1);

        var card = document.createElement('button');
        card.className = 'spell-card type-' + cs.type +
          (cs.upgraded ? ' upgraded' : '') +
          (!playable ? ' locked' : '') +
          (shouldAnimateDraw ? ' is-drawing' : '');
        card.style.setProperty('--fan-rot', rotDeg + 'deg');
        card.style.setProperty('--fan-y', dropPx + 'px');
        card.style.setProperty('--fan-z', String(5 + idx));
        card.style.setProperty('--fan-shift', '0px');

        if (shouldAnimateDraw) {
          card.style.setProperty('--draw-delay', (baseDelayMs + drawOrder * 58) + 'ms');
          drawOrder++;
          card.addEventListener('animationend', function () {
            card.classList.remove('is-drawing');
          }, { once: true });
        }

        card.innerHTML = buildPlayingCardInnerHtml(cs, idx + 1, false);

        card.title = !reqOk
          ? ('Vaatii ehjän varusteen käteen: ' + cs.reqStatus.label + ' (avaa [I] Reppu vaihtaaksesi)')
          : (!enoughMana ? ('Ei tarpeeksi manaa (' + cs.manaCost + ')')
            : (!inRangeTarget ? ('Ei vihollista ' + cs.range + ' ruudun sisällä') : formatCardDescPlain(cs.desc)));

        card.addEventListener('mouseenter', function () {
          applyHoverSpread(idx);
        });
        card.addEventListener('mouseleave', function () {
          applyHoverSpread(-1);
        });
        card.onclick = function () {
          tryPlayCard(cardInst.uid, null);
        };

        cardNodes.push(card);
        handEl.appendChild(card);
      })(deck.hand[i], i);
    }

    if (drawOrder > 0) {
      var pileEl = document.querySelector('.pile-badge');
      if (pileEl) {
        pileEl.classList.remove('is-pulsing');
        void pileEl.offsetWidth;
        pileEl.classList.add('is-pulsing');
      }
    }

    handAnimState.deckRef = deck;
    handAnimState.cycleSeq = curCycleSeq;
    handAnimState.uids = nextUids;
  }

  function tryPlayCard(cardUid, explicitEnemy) {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var res = DF.Combat.playCard(app.state, cardUid, explicitEnemy);
    if (DF.Audio) DF.Audio.handleCardResult(app.state, res);
    if (!res.ok) {
      refreshHud();
      return;
    }

    if (app.raycaster) {
      if (res.card.dmg > 0) {
        app.raycaster.triggerSwing(res.card.dmgFromBlock ? 'left' : (res.card.block > 0 ? 'both' : 'right'));
        if (res.card.dmgFromBlock) {
          app.raycaster.triggerFlash('rgba(245, 210, 120, 0.9)', 0.22);
        } else if (res.card.damageType === 'fire') {
          app.raycaster.triggerFlash('rgba(255, 110, 20, 1)', 0.28);
        } else if (res.card.damageType === 'frost') {
          app.raycaster.triggerFlash('rgba(80, 170, 255, 1)', 0.24);
        } else if (res.card.damageType === 'arcane') {
          app.raycaster.triggerFlash('rgba(120, 165, 255, 0.95)', 0.22);
        }
        for (var i = 0; i < res.events.length; i++) {
          if (res.events[i].type === 'ember_burst') {
            app.raycaster.triggerFlash('rgba(255, 110, 20, 1)', 0.34);
          }
        }
      } else if (res.card.pushToDist > 0 || res.card.pushSteps > 0) {
        app.raycaster.triggerSwing('both');
        app.raycaster.triggerFlash('rgba(230, 215, 170, 1)', 0.16);
      } else if (res.card.selfDmg > 0) {
        app.raycaster.triggerFlash('rgba(165, 22, 48, 1)', 0.28);
      } else if (res.card.gainMana > 0 || res.card.manaPerBlock || res.card.manaPerWound > 0 || res.card.spellBoost || res.card.draw > 0) {
        app.raycaster.triggerFlash('rgba(75, 150, 255, 1)', 0.22);
      } else if (res.card.nextDmgBoost || res.card.nextBlockBoost) {
        app.raycaster.triggerFlash('rgba(245, 175, 55, 0.95)', 0.24);
      } else if (res.card.inflict && res.card.range > 0) {
        app.raycaster.triggerSwing('right');
        app.raycaster.triggerFlash('rgba(215, 185, 120, 1)', 0.18);
      } else if (res.card.block > 0) {
        app.raycaster.triggerSwing('left');
      } else if (res.card.heal > 0) {
        app.raycaster.triggerFlash('rgba(235, 205, 110, 1)', 0.22);
      }
      for (var bi2 = 0; bi2 < res.events.length; bi2++) {
        if (res.events[bi2].type === 'boss_phase2') {
          app.raycaster.triggerFlash('rgba(235, 45, 20, 1)', 0.48);
        } else if (res.events[bi2].type === 'boss_died') {
          app.raycaster.triggerFlash('rgba(255, 220, 110, 0.95)', 0.55);
        }
      }
    }

    refreshHud();
  }

  function tryPlayFirstAttackCardOn(enemy) {
    if (!app.state || !app.state.deck || !enemy || enemy.hp <= 0) return;
    var st = app.state;
    var hand = st.deck.hand;
    var dist = DF.Dungeon.tileDist(st.player.x, st.player.y, enemy.x, enemy.y);

    for (var i = 0; i < hand.length; i++) {
      var cs = DF.Deck.getCardStats(st, hand[i]);
      if (!cs || cs.range <= 0) continue;
      if (cs.reqStatus.ok && st.player.mana >= cs.manaCost && dist <= cs.range) {
        tryPlayCard(hand[i].uid, enemy);
        return;
      }
    }
    if (DF.Audio) DF.Audio.play('uiError');
    DF.Combat.addLog(st, 'Ei pelattavaa hyökkäys-/loitsukorttia kädessä tälle etäisyydelle (' + dist + ' ruutua). Pelaa toinen kortti tai paina [Space]!', 'info');
    refreshHud();
  }

  function updateContextualPrompt() {
    var st = app.state;
    var p = st.player;
    var d = st.dungeon;
    var promptEl = $('viewport-prompt');

    var dir = DF.DIRS[p.dir];
    var fx = p.x + dir.dx;
    var fy = p.y + dir.dy;

    var msg = '';
    if (d.grid[p.y][p.x] === DF.TILE.STAIRS || (d.stairs.x === fx && d.stairs.y === fy)) {
      msg = '[F] Portaat alas (K' + (d.depth + 1) + ')';
    } else if (DF.Dungeon.getChestAt(d, fx, fy)) {
      msg = '[F] Arkku';
    } else if (DF.Dungeon.getLootAt(d, p.x, p.y) || DF.Dungeon.getLootAt(d, fx, fy)) {
      msg = '[F] Saalis';
    }

    if (msg) {
      promptEl.textContent = msg;
      promptEl.classList.remove('hidden');
    } else {
      promptEl.classList.add('hidden');
    }
  }

  function updateBossHudBar() {
    var barEl = $('boss-hud-bar');
    if (!barEl) return;
    if (!app.state || !app.state.dungeon || !app.state.dungeon.enemies || app.state.player.dead) {
      barEl.classList.add('hidden');
      return;
    }
    var p = app.state.player;
    var enemies = app.state.dungeon.enemies;
    var activeBoss = null;
    for (var i = 0; i < enemies.length; i++) {
      var en = enemies[i];
      if (!en || !en.isBoss || en.hp <= 0) continue;
      var d = DF.Dungeon.tileDist(p.x, p.y, en.x, en.y);
      if (en.alerted || d <= 6) {
        activeBoss = en;
        break;
      }
    }
    if (!activeBoss) {
      barEl.classList.add('hidden');
      return;
    }

    barEl.classList.remove('hidden');
    barEl.classList.toggle('phase-2', (activeBoss.bossPhase || 1) >= 2);
    $('boss-hud-name').textContent = activeBoss.name;
    $('boss-hud-phase').textContent = (activeBoss.bossPhase || 1) >= 2 ? 'VAIHE II: VERIRAIVO' : 'VAIHE I';
    var pct = Math.max(0, Math.min(100, Math.round((activeBoss.hp / activeBoss.maxHp) * 100)));
    $('boss-hp-fill').style.width = pct + '%';
    $('boss-hp-text').textContent = activeBoss.hp + ' / ' + activeBoss.maxHp + ' HP' +
      (activeBoss.block > 0 ? ('  |  Torjunta ' + activeBoss.block) : '');

    var metaParts = [];
    if (activeBoss.intent && activeBoss.intent.label) {
      metaParts.push('<span class="boss-meta-tag intent">Aie: ' + escapeHtml(activeBoss.intent.label) + '</span>');
    }
    if (activeBoss.armor > 0) metaParts.push('<span class="boss-meta-tag">Panssari ' + activeBoss.armor + '</span>');
    if (activeBoss.wounds) {
      if (activeBoss.wounds.stunned > 0) metaParts.push('<span class="boss-meta-tag">Tainnoksissa (' + activeBoss.wounds.stunned + 'v)</span>');
      if (activeBoss.wounds.bleeding > 0) metaParts.push('<span class="boss-meta-tag">Verenvuoto (' + activeBoss.wounds.bleeding + 'v)</span>');
      if (activeBoss.wounds.crippled_legs > 0) metaParts.push('<span class="boss-meta-tag">Rampa (' + activeBoss.wounds.crippled_legs + 'v)</span>');
      if (activeBoss.wounds.crippled_arms > 0) metaParts.push('<span class="boss-meta-tag">Heikentynyt (' + activeBoss.wounds.crippled_arms + 'v)</span>');
    }
    $('boss-hud-meta').innerHTML = metaParts.join('');
  }

  function applyTurnVisualFeedback(turnResult) {
    if (DF.Audio && app.state) {
      DF.Audio.handleTurnResult(app.state, turnResult);
    }
    if (!turnResult || !app.raycaster) return;
    var hadPoison = false;
    var hadManaDrain = false;
    var hadBossPhase2 = false;
    var hadMinotaurCrash = false;
    var hadBossDied = false;
    var evs = turnResult.events || [];
    for (var i = 0; i < evs.length; i++) {
      if (evs[i].type === 'poison_dmg' || evs[i].type === 'player_poisoned') {
        hadPoison = true;
      }
      if (evs[i].type === 'mana_drain') {
        hadManaDrain = true;
      }
      if (evs[i].type === 'boss_phase2') {
        hadBossPhase2 = true;
      }
      if (evs[i].type === 'minotaur_crash') {
        hadMinotaurCrash = true;
      }
      if (evs[i].type === 'boss_died') {
        hadBossDied = true;
      }
    }
    if (hadBossDied) {
      app.raycaster.triggerFlash('rgba(255, 220, 110, 0.95)', 0.55);
    } else if (hadBossPhase2) {
      app.raycaster.triggerFlash('rgba(235, 45, 20, 1)', 0.48);
    } else if (hadMinotaurCrash) {
      app.raycaster.triggerFlash('rgba(245, 200, 95, 0.85)', 0.32);
    } else if (hadPoison && !turnResult.enemyAttacked) {
      app.raycaster.triggerFlash('rgba(48, 195, 58, 0.92)', 0.36);
    } else if (hadManaDrain) {
      app.raycaster.triggerFlash('rgba(70, 210, 245, 0.92)', 0.42);
    } else if (turnResult.playerDamaged > 0) {
      app.raycaster.triggerFlash(hadPoison ? 'rgba(130, 175, 40, 1)' : 'rgba(190, 20, 20, 1)', 0.45);
    }
  }

  // ===================== MOVEMENT & INTERACTION =====================
  function doMove(mode) {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var p = app.state.player;
    var dir = DF.DIRS[p.dir];

    if (mode === 'turnL') {
      p.dir = (p.dir + 3) % 4;
      if (DF.Audio) DF.Audio.play('turn');
      refreshHud();
      return;
    }
    if (mode === 'turnR') {
      p.dir = (p.dir + 1) % 4;
      if (DF.Audio) DF.Audio.play('turn');
      refreshHud();
      return;
    }

    var dx = 0, dy = 0;
    if (mode === 'forward') { dx = dir.dx; dy = dir.dy; }
    else if (mode === 'backward') { dx = -dir.dx; dy = -dir.dy; }
    else if (mode === 'strafeL') {
      var leftDir = DF.DIRS[(p.dir + 3) % 4];
      dx = leftDir.dx; dy = leftDir.dy;
    } else if (mode === 'strafeR') {
      var rightDir = DF.DIRS[(p.dir + 1) % 4];
      dx = rightDir.dx; dy = rightDir.dy;
    }

    var res = DF.Combat.tryMove(app.state, dx, dy);
    if (!res.moved) {
      if (DF.Audio) DF.Audio.play(res.blockedBy === 'played_card' ? 'uiError' : 'bump');
      if (res.blockedBy === 'played_card') {
        refreshHud();
      }
      return;
    }
    if (DF.Audio) DF.Audio.play('footstep');
    if (res.moved && res.onStairs && !app.state.player.dead) {
      tryDescendStairs();
      return;
    }
    if (res.moved && res.turnResult) {
      applyTurnVisualFeedback(res.turnResult);
    }
    refreshHud();
  }

  function doEndTurn() {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    if (DF.Audio) DF.Audio.play('turnEnd');
    DF.Combat.addLog(app.state, '--- Uusi vuoro ---', 'system');
    var tr = DF.Combat.advanceTurn(app.state);
    applyTurnVisualFeedback(tr);
    refreshHud();
  }

  function triggerRacialSkill() {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var race = DF.RACES[app.state.player.raceId];
    if (!race) return;
    var res = DF.Combat.useTalentOrRacial(app.state, race.racialSkill.id);
    if (!res.ok) {
      if (DF.Audio) DF.Audio.play('uiError');
      DF.Combat.addLog(app.state, res.msg, 'info');
    } else {
      if (DF.Audio) DF.Audio.play(race.racialSkill.id === 'racial_grit' ? 'heal' : 'magicChime');
      applyTurnVisualFeedback(res.turnResult);
    }
    refreshHud();
  }

  function handleInteractKey() {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var st = app.state;
    var p = st.player;
    var d = st.dungeon;
    var dir = DF.DIRS[p.dir];
    var fx = p.x + dir.dx;
    var fy = p.y + dir.dy;

    // 1. Enemy directly ahead -> play first playable attack card!
    var enemy = DF.Dungeon.getEnemyAt(d, fx, fy);
    if (enemy) {
      tryPlayFirstAttackCardOn(enemy);
      return;
    }
    // 2. Stairs under feet or directly ahead?
    if ((d.stairs.x === p.x && d.stairs.y === p.y) || (d.stairs.x === fx && d.stairs.y === fy)) {
      tryDescendStairs();
      return;
    }
    // 3. Chest ahead or under feet?
    var chest = DF.Dungeon.getChestAt(d, fx, fy) || DF.Dungeon.getChestAt(d, p.x, p.y);
    if (chest) {
      openChestLoot(chest);
      return;
    }
    // 4. Loot pile under feet or ahead?
    var loot = DF.Dungeon.getLootAt(d, p.x, p.y) || DF.Dungeon.getLootAt(d, fx, fy);
    if (loot) {
      openInventoryModal({ type: 'loot', ref: loot });
      return;
    }
    DF.Combat.addLog(st, 'Edessäsi ei ole mitään tutkittavaa.', 'info');
    refreshHud();
  }

  function tryDescendStairs() {
    var st = app.state;
    var d = st.dungeon;
    var dist = DF.Dungeon.tileDist(st.player.x, st.player.y, d.stairs.x, d.stairs.y);
    if (dist > 1) {
      if (DF.Audio) DF.Audio.play('uiError');
      DF.Combat.addLog(st, 'Mene lähemmäs portaita laskeutuaksesi!', 'info');
      refreshHud();
      return;
    }
    var res = DF.Combat.descendStairs(st);
    if (res.ok) {
      if (DF.Audio) {
        DF.Audio.play('stairs');
        DF.Audio.syncGameState(st);
      }
      if (app.raycaster) {
        app.raycaster.snapCamera(st.player);
        app.raycaster.triggerFlash('rgba(0, 0, 0, 1)', 0.72);
      }
    }
    refreshHud();
  }

  function openChestLoot(chest) {
    var st = app.state;
    var dist = DF.Dungeon.tileDist(st.player.x, st.player.y, chest.x, chest.y);
    if (dist > 2) {
      if (DF.Audio) DF.Audio.play('uiError');
      DF.Combat.addLog(st, 'Arkku on liian kaukana. Kävele lähemmäs!', 'info');
      refreshHud();
      return;
    }
    var firstOpen = !chest.opened;
    if (!chest.opened) {
      chest.opened = true;
      DF.Combat.addLog(st, 'Avaat raskaan arkun (' + chest.items.length + ' esinettä sisällä).', 'loot');
    }
    openInventoryModal({ type: 'chest', ref: chest }, firstOpen ? 'chestOpen' : null);
  }

  // ===================== VIEWPORT MOUSE INTERACTION =====================
  function handleCanvasMouseMove(e) {
    if (!app.state || !app.raycaster || app.activeModal) return;
    var rect = e.target.getBoundingClientRect();
    var hit = app.raycaster.pickAt(e.clientX - rect.left, e.clientY - rect.top);
    if (hit && hit.type === 'enemy' && hit.ref) {
      var dist = DF.Dungeon.tileDist(app.state.player.x, app.state.player.y, hit.ref.x, hit.ref.y);
      var intentLbl = hit.ref.intent ? (' • Aikomus: ' + hit.ref.intent.label) : '';
      app.raycaster.setHoveredTarget(hit, {
        label: hit.ref.name + ' [' + hit.ref.hp + '/' + hit.ref.maxHp + '] (' + dist + ' r)' + intentLbl
      });
    } else {
      app.raycaster.setHoveredTarget(hit, null);
    }
  }

  function handleCanvasClick(e) {
    if (!app.state || !app.raycaster || app.activeModal || app.state.player.dead) return;
    var rect = e.target.getBoundingClientRect();
    var hit = app.raycaster.pickAt(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit) return;

    if (hit.type === 'enemy' && hit.ref && hit.ref.hp > 0) {
      tryPlayFirstAttackCardOn(hit.ref);
    } else if (hit.type === 'chest' && hit.ref) {
      openChestLoot(hit.ref);
    } else if (hit.type === 'loot' && hit.ref) {
      var dist = DF.Dungeon.tileDist(app.state.player.x, app.state.player.y, hit.ref.x, hit.ref.y);
      if (dist > 2) {
        DF.Combat.addLog(app.state, 'Saalis on liian kaukana. Kävele lähemmäs!', 'info');
        refreshHud();
      } else {
        openInventoryModal({ type: 'loot', ref: hit.ref });
      }
    } else if (hit.type === 'stairs') {
      tryDescendStairs();
    }
  }

  // ===================== DAYZ GRID INVENTORY & DRAG-AND-DROP =====================
  function openInventoryModal(lootSource, openSfx) {
    if (!app.state || app.state.player.dead) return;
    if (DF.Audio) DF.Audio.play(openSfx || 'invOpen');
    if (lootSource) {
      app.invUi.activeLootSource = lootSource;
    } else {
      var p = app.state.player;
      var d = app.state.dungeon;
      var pile = DF.Dungeon.getLootAt(d, p.x, p.y);
      if (pile && pile.items.length > 0) {
        app.invUi.activeLootSource = { type: 'loot', ref: pile };
      } else {
        app.invUi.activeLootSource = null;
      }
    }
    renderInventoryModal();
    openModal('inventory');
  }

  function cleanupEmptyLootPiles() {
    if (!app.state || !app.state.dungeon || !app.state.dungeon.lootPiles) return;
    var piles = app.state.dungeon.lootPiles;
    for (var i = piles.length - 1; i >= 0; i--) {
      if (!piles[i].items || piles[i].items.length === 0) {
        if (app.invUi.activeLootSource && app.invUi.activeLootSource.ref === piles[i]) {
          app.invUi.activeLootSource = null;
        }
        piles.splice(i, 1);
      }
    }
  }

  function clearDropHighlights() {
    var els = document.querySelectorAll('.valid-preview, .invalid-preview, .drop-valid, .drop-invalid');
    for (var i = 0; i < els.length; i++) {
      els[i].classList.remove('valid-preview', 'invalid-preview', 'drop-valid', 'drop-invalid');
    }
  }

  function updateDragGhostVisual() {
    var ghost = $('drag-ghost');
    var d = app.drag;
    if (!d || !d.active) {
      ghost.classList.add('hidden');
      return;
    }
    var it = d.item;
    var sz = DF.Inventory.getItemSize(it);
    var gw = sz.w * CELL_PX;
    var gh = sz.h * CELL_PX;
    ghost.className = 'drag-ghost' + (it.category === 'relic' ? ' is-relic' : '');
    ghost.style.width = gw + 'px';
    ghost.style.height = gh + 'px';
    ghost.style.left = Math.round(d.curX - gw * 0.5) + 'px';
    ghost.style.top = Math.round(d.curY - gh * 0.5) + 'px';
    ghost.innerHTML =
      '<img src="' + getIconUrl(it) + '" alt="" />' +
      '<div class="dg-lbl">' + escapeHtml(it.name) + '</div>' +
      '<div class="dg-hint">[SPACE] ' + sz.w + '×' + sz.h + '</div>';

    var cBadge = $('inv-carrying-badge');
    cBadge.textContent = 'Vedät: ' + it.name + ' (' + sz.w + '×' + sz.h + ') — [Space] käännä, pudota kohteeseen';
    cBadge.classList.remove('hidden');
  }

  function startPendingDrag(ev, item, fromType, fromKey, lootSource) {
    if (ev.button !== 0 || !item || !app.state) return;
    ev.preventDefault();
    ev.stopPropagation();
    app.drag = {
      item: item,
      fromType: fromType, // 'grid' | 'hand' | 'worn' | 'loot'
      fromKey: fromKey,
      origX: item.x,
      origY: item.y,
      origRot: !!item.rotated,
      lootSource: lootSource || null,
      startX: ev.clientX,
      startY: ev.clientY,
      curX: ev.clientX,
      curY: ev.clientY,
      active: false,
      dropTarget: null
    };
  }

  function activateDrag() {
    var d = app.drag;
    if (!d || d.active || !app.state) return;
    d.active = true;
    app.invUi.selectedUid = d.item.uid;
    if (DF.Audio) DF.Audio.play('itemPickup');

    // Detach item from source cleanly (worn stays visually dimmed until dropped so grids don't collapse mid-drag)
    if (d.fromType === 'grid') {
      DF.Inventory.removeItem(app.state.inventory, d.item.uid);
    } else if (d.fromType === 'hand') {
      app.state.inventory[d.fromKey] = null;
      d.item.x = -1;
      d.item.y = -1;
    } else if (d.fromType === 'loot' && d.lootSource && d.lootSource.ref) {
      var arr = d.lootSource.ref.items;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].uid === d.item.uid) {
          arr.splice(i, 1);
          break;
        }
      }
    }

    renderInventoryModal();
    updateDragGhostVisual();
    evaluateDragHover();
  }

  function restoreDraggedItem() {
    var d = app.drag;
    if (!d || !d.active || !app.state) return;
    var inv = app.state.inventory;
    d.item.rotated = d.origRot;

    if (d.fromType === 'grid' && inv.containers[d.fromKey]) {
      if (DF.Inventory.canPlace(inv.containers[d.fromKey], d.item, d.origX, d.origY, d.origRot, d.item.uid)) {
        DF.Inventory.placeItem(inv.containers[d.fromKey], d.item, d.origX, d.origY, d.origRot);
      } else if (!DF.Inventory.autoPlace(inv, d.item).success) {
        DF.Combat.dropItemsAtPlayer(app.state, [d.item]);
      }
    } else if (d.fromType === 'hand') {
      inv[d.fromKey] = d.item;
      d.item.x = -1;
      d.item.y = -1;
      d.item.rotated = false;
    } else if (d.fromType === 'worn') {
      // Never detached from inv.worn until drop; nothing to restore
    } else if (d.fromType === 'loot' && d.lootSource && d.lootSource.ref) {
      d.lootSource.ref.items.push(d.item);
    }
  }

  function cancelDrag(silent) {
    if (!app.drag) return;
    if (app.drag.active) {
      restoreDraggedItem();
    }
    app.drag = null;
    clearDropHighlights();
    $('drag-ghost').classList.add('hidden');
    $('inv-carrying-badge').classList.add('hidden');
    if (!silent && app.state) {
      renderInventoryModal();
    }
  }

  function rotateDraggedItem() {
    if (!app.drag || !app.drag.active) return;
    app.drag.item.rotated = !app.drag.item.rotated;
    if (DF.Audio) DF.Audio.play('itemRotate');
    updateDragGhostVisual();
    evaluateDragHover();
  }

  function unequipWornGarmentWithContents(slotKey) {
    var inv = app.state.inventory;
    var garment = inv.worn[slotKey];
    if (!garment) return [];
    var oldContents = inv.containers[slotKey] ? inv.containers[slotKey].items.slice() : [];
    inv.worn[slotKey] = null;
    inv.containers[slotKey] = { w: 0, h: 0, items: [] };
    garment.x = -1;
    garment.y = -1;
    return oldContents;
  }

  function refitOrDropItems(items) {
    if (!items || items.length === 0) return;
    var overflow = [];
    for (var i = 0; i < items.length; i++) {
      var placed = DF.Inventory.autoPlace(app.state.inventory, items[i]);
      if (!placed.success) overflow.push(items[i]);
    }
    if (overflow.length > 0) {
      var pile = DF.Combat.dropItemsAtPlayer(app.state, overflow);
      if (pile) app.invUi.activeLootSource = { type: 'loot', ref: pile };
      DF.Combat.addLog(app.state, overflow.length + ' esine(ttä) ei mahtunut muihin taskuihin ja putosi maahan.', 'info');
    }
  }

  function evaluateDragHover() {
    var d = app.drag;
    clearDropHighlights();
    if (!d || !d.active || !app.state) return;

    d.dropTarget = null;
    var mx = d.curX;
    var my = d.curY;
    var it = d.item;
    var tpl = DF.Inventory.getTemplate(it);
    var sz = DF.Inventory.getItemSize(it);
    var inv = app.state.inventory;

    // 1. Check DayZ grids
    var grids = document.querySelectorAll('.dayz-grid[data-container]');
    for (var g = 0; g < grids.length; g++) {
      var gridEl = grids[g];
      var rect = gridEl.getBoundingClientRect();
      if (mx >= rect.left && mx <= rect.right && my >= rect.top && my <= rect.bottom) {
        var cKey = gridEl.getAttribute('data-container');
        var cont = inv.containers[cKey];
        if (!cont) break;

        // Center item nicely around cursor
        var rawGx = Math.round(((mx - rect.left) / CELL_PX) - sz.w * 0.5);
        var rawGy = Math.round(((my - rect.top) / CELL_PX) - sz.h * 0.5);
        var gx = Math.max(0, Math.min(cont.w - sz.w, rawGx));
        var gy = Math.max(0, Math.min(cont.h - sz.h, rawGy));

        var selfContainer = (d.fromType === 'worn' && d.fromKey === cKey);
        var valid = !selfContainer && DF.Inventory.canPlace(cont, it, gx, gy, it.rotated, it.uid);

        // Highlight cells directly in DOM (60fps, zero re-render!)
        for (var py = gy; py < gy + sz.h; py++) {
          for (var px = gx; px < gx + sz.w; px++) {
            var cell = gridEl.querySelector('.dayz-cell[data-x="' + px + '"][data-y="' + py + '"]');
            if (cell) cell.classList.add(valid ? 'valid-preview' : 'invalid-preview');
          }
        }
        d.dropTarget = { type: 'grid', containerKey: cKey, x: gx, y: gy, valid: valid };
        return;
      }
    }

    // 2. Check Equipped slots (rightHand, leftHand, coat, belt, backpack)
    var eqRows = document.querySelectorAll('.equip-row[data-slot]');
    for (var e = 0; e < eqRows.length; e++) {
      var row = eqRows[e];
      var er = row.getBoundingClientRect();
      if (mx >= er.left && mx <= er.right && my >= er.top && my <= er.bottom) {
        var slotKey = row.getAttribute('data-slot');
        var canEquip = false;
        if (slotKey === 'rightHand' || slotKey === 'leftHand') {
          canEquip = !!(tpl && tpl.hands);
        } else {
          canEquip = !!(tpl && tpl.equipSlot === slotKey);
        }
        row.classList.add(canEquip ? 'drop-valid' : 'drop-invalid');
        d.dropTarget = { type: 'equip', slotKey: slotKey, valid: canEquip };
        return;
      }
    }

    // 3. Check Loot / Ground column (drop to floor)
    var lootCol = $('inv-loot-col');
    if (lootCol) {
      var lr = lootCol.getBoundingClientRect();
      if (mx >= lr.left && mx <= lr.right && my >= lr.top && my <= lr.bottom) {
        lootCol.classList.add('drop-valid');
        d.dropTarget = { type: 'drop_floor', valid: true };
        return;
      }
    }
  }

  function finishDrag() {
    var d = app.drag;
    if (!d) return;

    // Simple click without dragging -> select item in Inspector
    if (!d.active) {
      app.invUi.selectedUid = d.item.uid;
      app.drag = null;
      renderInventoryModal();
      return;
    }

    var st = app.state;
    var inv = st.inventory;
    var target = d.dropTarget;
    var it = d.item;

    if (target && target.valid) {
      if (target.type === 'grid') {
        var oldWornContents = null;
        if (d.fromType === 'worn') {
          oldWornContents = unequipWornGarmentWithContents(d.fromKey);
        }
        var cont = inv.containers[target.containerKey];
        DF.Inventory.placeItem(cont, it, target.x, target.y, it.rotated);
        if (DF.Audio) DF.Audio.playItemDrop(it);
        if (oldWornContents) {
          refitOrDropItems(oldWornContents);
          DF.Combat.addLog(st, 'Riisuit ja pakkasit: ' + it.name + '.', 'info');
        } else if (d.fromType === 'hand') {
          DF.Combat.addLog(st, 'Laitoit reppuun: ' + it.name + '.', 'info');
        } else if (d.fromType === 'loot') {
          DF.Combat.addLog(st, 'Poimit mukaan: ' + it.name + '.', 'loot');
        }
      } else if (target.type === 'equip') {
        var sk = target.slotKey;
        if (sk === 'rightHand' || sk === 'leftHand') {
          var otherHand = sk === 'rightHand' ? 'leftHand' : 'rightHand';
          var draggedTpl = DF.Inventory.getTemplate(it);
          var existingInTarget = inv[sk];
          var existingTpl = existingInTarget ? DF.Inventory.getTemplate(existingInTarget) : null;

          // Smooth swap when dragging a 1H item from one hand to the other
          if (d.fromType === 'hand' && d.fromKey === otherHand && draggedTpl.hands === 1 && existingInTarget && existingTpl && existingTpl.hands === 1) {
            inv[sk] = it;
            inv[otherHand] = existingInTarget;
            it.rotated = false;
            DF.Combat.addLog(st, 'Vaihdoit käsien varusteet päittäin.', 'info');
          } else {
            var resH = DF.Inventory.equipHand(inv, sk, it);
            if (resH.displaced && resH.displaced.length > 0) {
              var pileH = DF.Combat.dropItemsAtPlayer(st, resH.displaced);
              if (pileH) app.invUi.activeLootSource = { type: 'loot', ref: pileH };
            }
            DF.Combat.addLog(st, resH.msg, 'info');
          }
          if (DF.Audio) {
            DF.Audio.play('itemEquip');
            DF.Audio.syncGameState(st);
          }
        } else if (sk === 'coat' || sk === 'belt' || sk === 'backpack') {
          if (d.fromType === 'worn' && d.fromKey === sk) {
            // Dropped back onto its own slot
          } else {
            var resG = DF.Inventory.equipContainerGarment(inv, sk, it);
            if (resG.overflow && resG.overflow.length > 0) {
              var pileG = DF.Combat.dropItemsAtPlayer(st, resG.overflow);
              if (pileG) app.invUi.activeLootSource = { type: 'loot', ref: pileG };
            }
            DF.Combat.addLog(st, resG.msg, 'loot');
            if (DF.Audio) DF.Audio.play('itemEquip');
          }
        }
      } else if (target.type === 'drop_floor') {
        if (d.fromType === 'loot' && d.lootSource && d.lootSource.ref) {
          d.lootSource.ref.items.push(it);
        } else {
          var droppedItems = [it];
          if (d.fromType === 'worn') {
            var wornItems = unequipWornGarmentWithContents(d.fromKey);
            refitOrDropItems(wornItems);
          }
          it.rotated = false;
          var pileD = DF.Combat.dropItemsAtPlayer(st, droppedItems);
          if (pileD) app.invUi.activeLootSource = { type: 'loot', ref: pileD };
          DF.Combat.addLog(st, 'Pudotit esineen maahan: ' + it.name + '.', 'info');
          if (DF.Audio) {
            DF.Audio.playItemDrop(it);
            DF.Audio.syncGameState(st);
          }
        }
      }
    } else {
      if (DF.Audio) DF.Audio.play('uiError');
      restoreDraggedItem();
    }

    app.drag = null;
    clearDropHighlights();
    $('drag-ghost').classList.add('hidden');
    $('inv-carrying-badge').classList.add('hidden');
    cleanupEmptyLootPiles();
    DF.Combat.syncDerivedStats(st);
    refreshHud();
    renderInventoryModal();
  }

  function findSelectedItemObj() {
    var uid = app.invUi.selectedUid;
    if (!uid || !app.state) return null;
    if (app.drag && app.drag.active && app.drag.item.uid === uid) {
      return { item: app.drag.item, location: 'dragging', containerKey: null };
    }
    var found = DF.Inventory.findItem(app.state.inventory, uid);
    if (found) return found;
    if (app.invUi.activeLootSource && app.invUi.activeLootSource.ref) {
      var list = app.invUi.activeLootSource.ref.items;
      for (var i = 0; i < list.length; i++) {
        if (list[i].uid === uid) return { item: list[i], location: 'loot', containerKey: null };
      }
    }
    return null;
  }

  function renderInventoryModal() {
    var st = app.state;
    if (!st) return;
    var inv = st.inventory;

    // Column 1: Equipped slots (draggable BOTH ways!)
    var eqEl = $('inv-equip-slots');
    eqEl.innerHTML = '';
    var slotDefs = [
      { key: 'rightHand', fromType: 'hand', label: 'Oikea', item: inv.rightHand },
      { key: 'leftHand', fromType: 'hand', label: 'Vasen', item: inv.leftHand },
      { key: 'coat', fromType: 'worn', label: 'Takki', item: inv.worn.coat },
      { key: 'belt', fromType: 'worn', label: 'Vyö', item: inv.worn.belt },
      { key: 'backpack', fromType: 'worn', label: 'Reppu', item: inv.worn.backpack }
    ];

    for (var s = 0; s < slotDefs.length; s++) {
      (function (sd) {
        var isDragSrc = app.drag && app.drag.active && app.drag.fromType === sd.fromType && app.drag.fromKey === sd.key;
        var row = document.createElement('div');
        row.setAttribute('data-slot', sd.key);
        row.className = 'equip-row' +
          (sd.item && app.invUi.selectedUid === sd.item.uid ? ' selected' : '') +
          (isDragSrc ? ' dragging-source' : '');
        if (sd.item) {
          var durTxt = sd.item.maxDurability ? (' • ' + sd.item.durability + '/' + sd.item.maxDurability) : '';
          row.innerHTML =
            '<img src="' + getIconUrl(sd.item) + '" alt="" />' +
            '<div class="eq-info">' +
              '<div class="eq-slot">' + sd.label + '</div>' +
              '<div class="gold-text">' + escapeHtml(sd.item.name) + '</div>' +
              '<div class="muted" style="font-size:10.5px;">' + sd.item.w + '×' + sd.item.h + durTxt + '</div>' +
            '</div>';
          row.addEventListener('mousedown', function (ev) {
            startPendingDrag(ev, sd.item, sd.fromType, sd.key, null);
          });
        } else {
          var occ2H = sd.key === 'leftHand' && isTwoHanded(inv.rightHand);
          row.innerHTML =
            '<div class="eq-info"><div class="eq-slot">' + sd.label + '</div><div class="muted">' +
              (occ2H ? '2H' : '—') +
            '</div></div>';
        }
        eqEl.appendChild(row);
      })(slotDefs[s]);
    }

    // Inspector
    renderInspector();

    // Column 2: Physical DayZ Grids
    var gridsArea = $('inv-containers-area');
    gridsArea.innerHTML = '';
    var contDefs = [
      { key: 'belt', title: 'Vyö', garment: inv.worn.belt },
      { key: 'coat', title: 'Takin taskut', garment: inv.worn.coat },
      { key: 'backpack', title: 'Reppu', garment: inv.worn.backpack }
    ];

    var anyContainer = false;
    for (var c = 0; c < contDefs.length; c++) {
      (function (cd) {
        var cont = inv.containers[cd.key];
        if (!cont || cont.w <= 0 || cont.h <= 0) return;
        anyContainer = true;

        var block = document.createElement('div');
        block.className = 'container-block';

        var usedCells = 0;
        for (var u = 0; u < cont.items.length; u++) {
          var usz = DF.Inventory.getItemSize(cont.items[u]);
          usedCells += usz.w * usz.h;
        }
        var totalCells = cont.w * cont.h;

        var head = document.createElement('div');
        head.className = 'container-header';
        head.innerHTML =
          '<span><strong>' + cd.title + '</strong>' + (cd.garment ? ' (' + escapeHtml(cd.garment.name) + ')' : '') + '</span>' +
          '<span class="muted">' + cont.w + '×' + cont.h + ' • ' + usedCells + '/' + totalCells + ' ruutua</span>';
        block.appendChild(head);

        var gridEl = document.createElement('div');
        gridEl.className = 'dayz-grid';
        gridEl.setAttribute('data-container', cd.key);
        gridEl.style.gridTemplateColumns = 'repeat(' + cont.w + ', ' + CELL_PX + 'px)';
        gridEl.style.gridTemplateRows = 'repeat(' + cont.h + ', ' + CELL_PX + 'px)';

        // Cells
        for (var y = 0; y < cont.h; y++) {
          for (var x = 0; x < cont.w; x++) {
            var cell = document.createElement('div');
            cell.className = 'dayz-cell';
            cell.setAttribute('data-x', x);
            cell.setAttribute('data-y', y);
            gridEl.appendChild(cell);
          }
        }

        // Placed items inside this grid (draggable!)
        for (var k = 0; k < cont.items.length; k++) {
          (function (it) {
            var sz = DF.Inventory.getItemSize(it);
            var el = document.createElement('div');
            el.className = 'dayz-item' +
              (sz.h === 1 ? ' h1' : ' tall') +
              (it.category === 'relic' ? ' is-relic' : '') +
              (app.invUi.selectedUid === it.uid ? ' selected' : '');
            el.style.left = (it.x * CELL_PX + 1) + 'px';
            el.style.top = (it.y * CELL_PX + 1) + 'px';
            el.style.width = (sz.w * CELL_PX - 2) + 'px';
            el.style.height = (sz.h * CELL_PX - 2) + 'px';
            el.title = it.name + ' (' + sz.w + '×' + sz.h + ') — Vedä siirtääksesi, [Space] kääntää!';

            var badge = '';
            if (it.maxUses && it.maxUses > 1) badge = '<span class="it-badge">×' + it.uses + '</span>';
            else if (it.category === 'relic') badge = '<span class="it-badge">★</span>';

            el.innerHTML =
              badge +
              '<img src="' + getIconUrl(it) + '" alt="" />' +
              '<div class="it-lbl">' + escapeHtml(it.name) + '</div>';

            el.addEventListener('mousedown', function (ev) {
              startPendingDrag(ev, it, 'grid', cd.key, null);
            });
            el.addEventListener('dblclick', function (ev) {
              ev.stopPropagation();
              var tplDbl = DF.Inventory.getTemplate(it);
              if (tplDbl && tplDbl.category === 'consumable') {
                var rDbl = DF.Inventory.useConsumable(app.state, it.uid);
                if (rDbl.ok && DF.Audio) DF.Audio.playConsumable(it);
                app.invUi.selectedUid = null;
                refreshHud();
                renderInventoryModal();
              }
            });
            gridEl.appendChild(el);
          })(cont.items[k]);
        }

        block.appendChild(gridEl);
        gridsArea.appendChild(block);
      })(contDefs[c]);
    }

    if (!anyContainer) {
      gridsArea.innerHTML = '<p class="muted">Sinulla ei ole päällä yhtään säilytysvarustetta (takki, vyö tai reppu)!</p>';
    }

    // Column 3: Loot / Chest
    renderLootColumn();
  }

  function renderInspector() {
    var box = $('inv-inspector');
    var found = findSelectedItemObj();
    if (!found) {
      box.innerHTML = '<p class="muted">Klikkaa esinettä.</p>';
      return;
    }

    var it = found.item;
    var tpl = DF.Inventory.getTemplate(it);
    var sz = DF.Inventory.getItemSize(it);

    var metaLines = [];
    metaLines.push('Koko: <strong>' + sz.w + '×' + sz.h + '</strong> ruutua');
    if (tpl.weaponCategory && DF.WEAPON_CATEGORIES && DF.WEAPON_CATEGORIES[tpl.weaponCategory]) {
      metaLines.push('Kategoria: <strong class="gold-text">' + DF.WEAPON_CATEGORIES[tpl.weaponCategory].name + '</strong>');
    }
    if (tpl.hands) metaLines.push('Kädet: <strong>' + tpl.hands + 'H</strong>');
    if (tpl.multipliers) {
      var mParts = [];
      if (tpl.multipliers.dmgMult != null) mParts.push('Vahinko ×' + tpl.multipliers.dmgMult);
      if (tpl.multipliers.blockMult != null) mParts.push('Torjunta ×' + tpl.multipliers.blockMult);
      if (tpl.multipliers.spellDmgMult != null) mParts.push('Loitsut ×' + tpl.multipliers.spellDmgMult);
      if (tpl.multipliers.critMult != null) mParts.push('Kriittinen ×' + tpl.multipliers.critMult);
      if (mParts.length > 0) metaLines.push('Kertoimet: <strong style="color:#9ff08d;">' + mParts.join(', ') + '</strong>');
    }
    if (tpl.armorBonus) metaLines.push('Panssari: <strong>+' + tpl.armorBonus + '</strong>');
    if (it.maxDurability) metaLines.push('Kunto: <strong>' + it.durability + '/' + it.maxDurability + '</strong>' + (it.durability <= 0 ? ' <span style="color:#ff8888;">(RIKKI)</span>' : ''));
    if (it.maxUses && it.maxUses > 1) metaLines.push('Käyttökerrat: <strong>' + it.uses + '/' + it.maxUses + '</strong>');

    box.innerHTML =
      '<div class="inspector-title">' + escapeHtml(it.name) + '</div>' +
      '<div style="font-size:11.5px;margin-bottom:5px;">' + metaLines.join(' • ') + '</div>' +
      '<div style="color:#d6cab4;">' + escapeHtml(tpl.desc || '') + '</div>' +
      '<div id="inspector-actions" class="inspector-actions"></div>';

    var actEl = $('inspector-actions');
    if (found.location === 'dragging') return;

    // Consumable
    if (tpl.category === 'consumable' && found.location !== 'loot') {
      addBtn(actEl, 'Käytä / Syö / Juo', function () {
        var r = DF.Inventory.useConsumable(app.state, it.uid);
        if (r.ok) {
          if (DF.Audio) DF.Audio.playConsumable(it);
          app.invUi.selectedUid = null;
          refreshHud();
          renderInventoryModal();
        }
      }, true);
    }

    // Equip to hands (weapons, shields, light)
    if (tpl.hands && found.location !== 'loot') {
      var inRight = found.location === 'hand' && found.containerKey === 'rightHand';
      var inLeft = found.location === 'hand' && found.containerKey === 'leftHand';

      if (!inRight) {
        addBtn(actEl, tpl.hands === 2 ? 'Ota käsiin (2H)' : 'Oikeaan käteen', function () {
          var res = DF.Inventory.equipHand(app.state.inventory, 'rightHand', it);
          if (res.displaced && res.displaced.length > 0) {
            DF.Combat.dropItemsAtPlayer(app.state, res.displaced);
          }
          if (DF.Audio) {
            DF.Audio.play('itemEquip');
            DF.Audio.syncGameState(app.state);
          }
          DF.Combat.addLog(app.state, res.msg, 'info');
          DF.Combat.syncDerivedStats(app.state);
          refreshHud();
          renderInventoryModal();
        });
      }
      if (tpl.hands === 1 && !inLeft) {
        addBtn(actEl, 'Vasempaan käteen', function () {
          var res = DF.Inventory.equipHand(app.state.inventory, 'leftHand', it);
          if (res.displaced && res.displaced.length > 0) {
            DF.Combat.dropItemsAtPlayer(app.state, res.displaced);
          }
          if (DF.Audio) {
            DF.Audio.play('itemEquip');
            DF.Audio.syncGameState(app.state);
          }
          DF.Combat.addLog(app.state, res.msg, 'info');
          DF.Combat.syncDerivedStats(app.state);
          refreshHud();
          renderInventoryModal();
        });
      }
      if (inRight || inLeft) {
        addBtn(actEl, 'Laita reppuun', function () {
          DF.Inventory.removeItem(app.state.inventory, it.uid);
          var placed = DF.Inventory.autoPlace(app.state.inventory, it);
          if (!placed.success) {
            app.state.inventory[found.containerKey] = it;
            if (DF.Audio) DF.Audio.play('uiError');
            DF.Combat.addLog(app.state, 'Repussa ei ole tilaa esineelle ' + it.name + '!', 'danger');
          } else if (DF.Audio) {
            DF.Audio.playItemDrop(it);
            DF.Audio.syncGameState(app.state);
          }
          DF.Combat.syncDerivedStats(app.state);
          refreshHud();
          renderInventoryModal();
        });
      }
    }

    // Equip container garment (coat / belt / backpack)
    if (tpl.equipSlot && found.location === 'container') {
      addBtn(actEl, 'Pue päälle', function () {
        var res = DF.Inventory.equipContainerGarment(app.state.inventory, tpl.equipSlot, it);
        if (res.overflow && res.overflow.length > 0) {
          var pile = DF.Combat.dropItemsAtPlayer(app.state, res.overflow);
          if (pile) app.invUi.activeLootSource = { type: 'loot', ref: pile };
        }
        if (DF.Audio) DF.Audio.play('itemEquip');
        DF.Combat.addLog(app.state, res.msg, 'loot');
        DF.Combat.syncDerivedStats(app.state);
        refreshHud();
        renderInventoryModal();
      }, true);
    }

    // Drop on floor
    if (found.location === 'container' || found.location === 'hand') {
      addBtn(actEl, 'Pudota maahan', function () {
        DF.Inventory.removeItem(app.state.inventory, it.uid);
        var pile = DF.Combat.dropItemsAtPlayer(app.state, [it]);
        if (pile) app.invUi.activeLootSource = { type: 'loot', ref: pile };
        app.invUi.selectedUid = null;
        if (DF.Audio) {
          DF.Audio.playItemDrop(it);
          DF.Audio.syncGameState(app.state);
        }
        DF.Combat.addLog(app.state, 'Pudotit esineen maahan: ' + it.name + '.', 'info');
        DF.Combat.syncDerivedStats(app.state);
        refreshHud();
        renderInventoryModal();
      });
    }
  }

  function addBtn(parent, label, onClick, primary) {
    var b = document.createElement('button');
    if (primary) b.className = 'btn-primary';
    b.textContent = label;
    b.onclick = onClick;
    parent.appendChild(b);
  }

  function renderLootColumn() {
    var titleEl = $('inv-loot-title');
    var listEl = $('inv-loot-list');
    var src = app.invUi.activeLootSource;

    if (!src || !src.ref || !src.ref.items || src.ref.items.length === 0) {
      titleEl.textContent = 'Saalis / Pudota';
      listEl.innerHTML = '<p class="muted" style="font-size:11.5px;">—</p>';
      return;
    }

    titleEl.textContent = (src.type === 'chest' ? 'Arkku' : 'Maassa') + ' (' + src.ref.items.length + ')';
    listEl.innerHTML = '';

    for (var i = 0; i < src.ref.items.length; i++) {
      (function (it, idx) {
        var card = document.createElement('div');
        card.className = 'loot-card' + (it.category === 'relic' ? ' is-relic' : '');
        card.innerHTML =
          '<div class="loot-card-top">' +
            '<img src="' + getIconUrl(it) + '" alt="" />' +
            '<div style="min-width:0;flex:1;">' +
              '<div class="gold-text" style="font-weight:bold;font-size:12px;">' + escapeHtml(it.name) + '</div>' +
              '<div class="muted" style="font-size:10.5px;">' + it.w + '×' + it.h + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="loot-card-btns"></div>';

        card.addEventListener('mousedown', function (ev) {
          if (ev.target && ev.target.tagName === 'BUTTON') return;
          startPendingDrag(ev, it, 'loot', null, src);
        });

        var btns = card.querySelector('.loot-card-btns');
        addBtn(btns, 'Ota', function () {
          var placed = DF.Inventory.autoPlace(app.state.inventory, it);
          if (placed.success) {
            src.ref.items.splice(idx, 1);
            cleanupEmptyLootPiles();
            if (DF.Audio) DF.Audio.playItemDrop(it);
            DF.Combat.addLog(app.state, 'Poimit mukaan: ' + it.name + '.', 'loot');
            refreshHud();
            renderInventoryModal();
          } else {
            if (DF.Audio) DF.Audio.play('uiError');
            DF.Combat.addLog(app.state, 'Ei mahdu! Järjestä DayZ-reppuasi tai pudota jotain (' + it.w + '×' + it.h + ').', 'danger');
            refreshHud();
          }
        }, true);

        listEl.appendChild(card);
      })(src.ref.items[i], i);
    }
  }

  // ===================== DECK VIEWER MODAL =====================
  // ===================== CARD CODEX (ALL CARDS VIEWER) =====================
  var codexFilter = 'all';

  var CODEX_GROUPS = [
    { key: 'sword', label: 'Miekka', match: function (c) { return c.requires === 'sword'; } },
    { key: 'shield', label: 'Kilpi', match: function (c) { return c.requires === 'shield'; } },
    { key: 'staff', label: 'Sauva', match: function (c) { return c.requires === 'staff'; } },
    { key: 'bow', label: 'Jousi', match: function (c) { return c.requires === 'bow'; } },
    { key: 'general', label: 'Yleinen', match: function (c) { return !c.requires && !c.raceOnly; } },
    { key: 'racial', label: 'Rotukortit', match: function (c) { return !!c.raceOnly; } }
  ];

  function openCodexModal() {
    if (app.activeModal === 'codex') {
      closeAllModals(!app.state);
      return;
    }
    if (app.activeModal === 'death' || app.activeModal === 'draft') return;
    if (DF.Audio) DF.Audio.play('cardPlay');
    renderCodexModal(codexFilter);
    openModal('codex');
  }

  function renderCodexModal(activeKey) {
    codexFilter = activeKey || 'all';
    var allIds = Object.keys(DF.CARDS);
    var countEl = $('codex-count');
    if (countEl) countEl.textContent = allIds.length;

    var filtersEl = $('codex-filters');
    if (filtersEl) {
      filtersEl.innerHTML = '';
      var filterDefs = [{ key: 'all', label: 'Kaikki (' + allIds.length + ')' }];
      for (var fi = 0; fi < CODEX_GROUPS.length; fi++) {
        var g = CODEX_GROUPS[fi];
        var gCount = 0;
        for (var ci = 0; ci < allIds.length; ci++) {
          if (g.match(DF.CARDS[allIds[ci]])) gCount++;
        }
        filterDefs.push({ key: g.key, label: g.label + ' (' + gCount + ')' });
      }
      for (var j = 0; j < filterDefs.length; j++) {
        (function (fd) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'codex-filter-btn' + (codexFilter === fd.key ? ' active' : '');
          btn.textContent = fd.label;
          btn.onclick = function () {
            if (DF.Audio) DF.Audio.play('uiClick');
            renderCodexModal(fd.key);
          };
          filtersEl.appendChild(btn);
        })(filterDefs[j]);
      }
    }

    var legendEl = $('codex-legend');
    if (legendEl && DF.KEYWORD_META) {
      legendEl.innerHTML = '';
      var glossKeys = ['pierce', 'bleed', 'cripple_legs', 'cripple_arms', 'stun', 'thorns', 'light', 'wall'];
      for (var li = 0; li < glossKeys.length; li++) {
        var kw = glossKeys[li];
        var meta = DF.KEYWORD_META[kw];
        if (!meta) continue;
        var chip = document.createElement('span');
        chip.className = 'codex-legend-item';
        chip.title = meta.label + ': ' + meta.tip;
        chip.innerHTML = '<span>' + escapeHtml(meta.label) + '</span>';
        legendEl.appendChild(chip);
      }
    }

    var bodyEl = $('codex-body');
    if (!bodyEl) return;
    bodyEl.innerHTML = '';

    for (var gi = 0; gi < CODEX_GROUPS.length; gi++) {
      var grp = CODEX_GROUPS[gi];
      if (codexFilter !== 'all' && codexFilter !== grp.key) continue;

      var groupIds = [];
      for (var k = 0; k < allIds.length; k++) {
        if (grp.match(DF.CARDS[allIds[k]])) groupIds.push(allIds[k]);
      }
      if (groupIds.length === 0) continue;

      var sec = document.createElement('div');
      sec.className = 'codex-group';

      var head = document.createElement('div');
      head.className = 'codex-group-head';
      head.innerHTML = '<span>' + escapeHtml(grp.label) + '</span><span>' + groupIds.length + ' korttia</span>';
      sec.appendChild(head);

      var grid = document.createElement('div');
      grid.className = 'deck-viewer-grid';

      for (var m = 0; m < groupIds.length; m++) {
        var cs = DF.Deck.getTemplateCardStats(groupIds[m]);
        if (!cs) continue;
        var box = document.createElement('div');
        box.className = 'deck-card-box';

        var cardEl = document.createElement('div');
        cardEl.className = 'spell-card viewer-card type-' + cs.type;
        cardEl.innerHTML = buildPlayingCardInnerHtml(cs, m + 1, 'codex');
        box.appendChild(cardEl);
        grid.appendChild(box);
      }

      sec.appendChild(grid);
      bodyEl.appendChild(sec);
    }
  }

  function openTalentsModal() {
    if (!app.state || app.state.player.dead) return;
    if (DF.Audio) DF.Audio.play('cardPlay');
    renderTalentsModal();
    openModal('talents');
  }

  function renderTalentsModal() {
    var st = app.state;
    var deck = st.deck;
    var minSize = (DF.Deck && DF.Deck.MIN_DECK_SIZE) ? DF.Deck.MIN_DECK_SIZE : 15;
    var inCombat = !!(DF.Combat && DF.Combat.isInCombat && DF.Combat.isInCombat(st));

    $('talents-points').textContent = (deck && deck.master) ? deck.master.length : 0;
    var subEl = $('talents-subtitle');
    if (subEl) {
      subEl.innerHTML = inCombat
        ? '<span class="combat-lock-text">⚔ Taistelu käynnissä — pakan muokkaaminen on estetty!</span> • vähintään <strong>' + minSize + '</strong> korttia aktiivisessa pakassa'
        : 'Muokkaa pakkaa vapaasti • vähintään <strong>' + minSize + '</strong> korttia aktiivisessa pakassa';
    }
    var body = $('talents-body');
    body.innerHTML = '';

    if (!deck || !deck.master) return;
    if (!deck.reserve) deck.reserve = [];

    if (inCombat) {
      var lockBanner = document.createElement('div');
      lockBanner.className = 'deck-combat-lock-banner';
      lockBanner.textContent = '⚔ Taistelussa — pakan muokkaaminen ei ole mahdollista! Voit tarkastella korttejasi, mutta muutokset avautuvat taistelun päätyttyä.';
      body.appendChild(lockBanner);
    }

    var canRemove = !inCombat && deck.master.length > minSize;

    // --- SECTION 1: ACTIVE DECK ---
    var activeSec = document.createElement('div');
    activeSec.className = 'deck-section';

    var activeHead = document.createElement('div');
    activeHead.className = 'deck-section-header';
    activeHead.innerHTML =
      '<span><strong>Aktiivinen pakka</strong> (' + deck.master.length + ' korttia • vähintään ' + minSize + ')</span>' +
      '<span class="muted">' +
        (inCombat
          ? 'Pakan muokkaaminen on lukittu taistelun ajaksi.'
          : (canRemove
            ? 'Voit siirtää ylimääräisiä kortteja vapaasti sivupakkaan.'
            : 'Lisää kortti sivupakasta tai draftista voidaksesi siirtää kortteja sivuun.')) +
      '</span>';
    activeSec.appendChild(activeHead);

    var activeGrid = document.createElement('div');
    activeGrid.className = 'deck-viewer-grid';

    for (var i = 0; i < deck.master.length; i++) {
      (function (cardInst, idx) {
        var cs = DF.Deck.getCardStats(st, cardInst);
        if (!cs) return;
        var box = document.createElement('div');
        box.className = 'deck-card-box';

        var cardEl = document.createElement('div');
        cardEl.className = 'spell-card viewer-card type-' + cs.type + (cs.upgraded ? ' upgraded' : '');
        cardEl.innerHTML = buildPlayingCardInnerHtml(cs, idx + 1, false);
        box.appendChild(cardEl);

        var btns = document.createElement('div');
        btns.className = 'deck-card-btns';
        var btnBench = document.createElement('button');
        btnBench.type = 'button';
        btnBench.className = 'btn-secondary';
        btnBench.textContent = '↓ Sivuun';
        btnBench.disabled = !canRemove;
        btnBench.title = inCombat
          ? 'Pakkaa ei voi muokata taistelun aikana!'
          : (canRemove
            ? 'Siirrä kortti pois aktiivisesta pakasta sivupakkaan'
            : ('Aktiivisessa pakassa täytyy olla vähintään ' + minSize + ' korttia!'));
        btnBench.onclick = function () {
          if (DF.Combat && DF.Combat.isInCombat && DF.Combat.isInCombat(st)) {
            if (DF.Audio) DF.Audio.play('uiError');
            renderTalentsModal();
            return;
          }
          if (DF.Deck.moveToReserve(deck, cardInst.uid)) {
            if (DF.Audio) DF.Audio.play('cardPlay');
            refreshHud();
            renderTalentsModal();
          } else if (DF.Audio) {
            DF.Audio.play('uiError');
          }
        };
        btns.appendChild(btnBench);
        box.appendChild(btns);

        activeGrid.appendChild(box);
      })(deck.master[i], i);
    }

    activeSec.appendChild(activeGrid);
    body.appendChild(activeSec);

    // --- SECTION 2: RESERVE / SIDEBOARD ---
    var resSec = document.createElement('div');
    resSec.className = 'deck-section deck-reserve-section';

    var resHead = document.createElement('div');
    resHead.className = 'deck-section-header';
    resHead.innerHTML =
      '<span><strong>Sivupakka / Varasto</strong> (' + deck.reserve.length + ' korttia)</span>' +
      '<span class="muted">' +
        (inCombat
          ? 'Korttien siirtäminen ja poistaminen on estetty taistelun aikana.'
          : 'Kortit varastossa eivät tule käteen — voit palauttaa ne pakkaan taistelun ulkopuolella!') +
      '</span>';
    resSec.appendChild(resHead);

    if (deck.reserve.length === 0) {
      var emptyMsg = document.createElement('div');
      emptyMsg.className = 'muted deck-reserve-empty';
      emptyMsg.textContent = 'Sivupakassa ei ole vielä kortteja. Kerää uusia kortteja ja siirrä ylimääräisiä tänne varastoon!';
      resSec.appendChild(emptyMsg);
    } else {
      var resGrid = document.createElement('div');
      resGrid.className = 'deck-viewer-grid';

      for (var r = 0; r < deck.reserve.length; r++) {
        (function (cardInst, idx) {
          var cs = DF.Deck.getCardStats(st, cardInst);
          if (!cs) return;
          var box = document.createElement('div');
          box.className = 'deck-card-box is-reserve';

          var cardEl = document.createElement('div');
          cardEl.className = 'spell-card viewer-card type-' + cs.type + (cs.upgraded ? ' upgraded' : '');
          cardEl.innerHTML = buildPlayingCardInnerHtml(cs, idx + 1, false);
          box.appendChild(cardEl);

          var btns = document.createElement('div');
          btns.className = 'deck-card-btns';

          var btnAdd = document.createElement('button');
          btnAdd.type = 'button';
          btnAdd.className = 'btn-primary';
          btnAdd.textContent = '↑ Pakkaan';
          btnAdd.disabled = inCombat;
          btnAdd.title = inCombat
            ? 'Pakkaa ei voi muokata taistelun aikana!'
            : 'Lisää kortti takaisin aktiiviseen pakkaan';
          btnAdd.onclick = function () {
            if (DF.Combat && DF.Combat.isInCombat && DF.Combat.isInCombat(st)) {
              if (DF.Audio) DF.Audio.play('uiError');
              renderTalentsModal();
              return;
            }
            if (DF.Deck.moveToActive(deck, cardInst.uid)) {
              if (DF.Audio) DF.Audio.play('draftPick');
              refreshHud();
              renderTalentsModal();
            }
          };
          btns.appendChild(btnAdd);

          var btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'btn-close';
          btnDel.textContent = '✕';
          btnDel.disabled = inCombat;
          btnDel.title = inCombat
            ? 'Pakkaa ei voi muokata taistelun aikana!'
            : 'Poista kortti pysyvästi';
          btnDel.onclick = function () {
            if (DF.Combat && DF.Combat.isInCombat && DF.Combat.isInCombat(st)) {
              if (DF.Audio) DF.Audio.play('uiError');
              renderTalentsModal();
              return;
            }
            if (DF.Deck.deleteFromReserve(deck, cardInst.uid)) {
              if (DF.Audio) DF.Audio.play('uiClick');
              refreshHud();
              renderTalentsModal();
            }
          };
          btns.appendChild(btnDel);

          box.appendChild(btns);
          resGrid.appendChild(box);
        })(deck.reserve[r], r);
      }

      resSec.appendChild(resGrid);
    }

    body.appendChild(resSec);
  }

  // ===================== CARD DRAFT REWARD MODAL =====================
  function openDraftModal() {
    var st = app.state;
    if (!st || !st.deck || !st.deck.pendingDraft) return;
    var picks = st.deck.pendingDraft;
    var row = $('draft-cards');
    row.innerHTML = '';

    for (var i = 0; i < picks.length; i++) {
      (function (cardId) {
        var fakeInst = { uid: 'draft_' + cardId, cardId: cardId, upgraded: false };
        var cs = DF.Deck.getCardStats(st, fakeInst);
        if (!cs) return;
        var card = document.createElement('button');
        card.className = 'spell-card draft-card type-' + cs.type;
        card.innerHTML = buildPlayingCardInnerHtml(cs, i + 1, true);

        card.onclick = function () {
          if (DF.Audio) DF.Audio.play('draftPick');
          DF.Combat.pickDraftCard(st, cardId);
          closeAllModals();
        };
        row.appendChild(card);
      })(picks[i]);
    }

    if (DF.Audio) DF.Audio.play('draftAppear');
    openModal('draft');
  }

  // ===================== DEATH MODAL & BLOOD CASCADE =====================
  var DEATH_BAYER4 = [
    [ 0,  8,  2, 10],
    [12,  4, 14,  6],
    [ 3, 11,  1,  9],
    [15,  7, 13,  5]
  ];

  function buildDeathSkullBaseCanvas() {
    if (app.deathSkullBase) return app.deathSkullBase;
    var W = 96;
    var H = 108;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(W, H);
    var d = img.data;

    // 1 = bone, 2 = teeth, 3 = deep socket/cavity, 0 = transparent
    var mask = new Uint8Array(W * H);
    var shade = new Float32Array(W * H);

    var cx = 48;

    function setPixelMask(x, y, m, s) {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      var idx = y * W + x;
      mask[idx] = m;
      if (s !== undefined) shade[idx] = s;
    }

    // Step 1: Build bone silhouette & 3D shading heightmap
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var dx = x - cx;
        var adx = Math.abs(dx);

        // 1) Cranium dome (y: 6..58) with temporal narrowing near y=44..54
        var templePinch = (y > 39 && y < 56) ? (2.6 * Math.sin(((y - 39) / 17) * Math.PI)) : 0;
        var cranRx = 31.5 - templePinch;
        var cranY = (y - 32.5) / 25.5;
        var cranX = dx / cranRx;
        var inCranium = (cranX * cranX + cranY * cranY) <= 1.0 && y <= 57;

        // 2) Flared cheekbones / zygomatic arches (y: 46..67)
        var cheekDx = (adx - 21.5) / 10.2;
        var cheekDy = (y - 56.5) / 9.2;
        var inCheek = (cheekDx * cheekDx + cheekDy * cheekDy) <= 1.0 && y >= 46 && y <= 67;

        // 3) Upper maxilla / brow bridge (y: 50..76)
        var maxRx = (y < 66) ? (22.5 - (y - 50) * 0.35) : (16.5 - (y - 66) * 0.12);
        var inMaxilla = y >= 50 && y <= 75 && adx <= maxRx;

        // 4) Mandible (lower jaw + ascending side rami)
        var inJawRamus = false;
        if (y >= 62 && y <= 88) {
          var ramusOuter = 23.5 - (y - 62) * 0.22;
          var ramusInner = 14.5 - (y - 62) * 0.08;
          if (adx <= ramusOuter && adx >= ramusInner) {
            inJawRamus = true;
          }
        }
        var jawX = dx / 18.2;
        var jawY = (y - 87.5) / 14.5;
        var inLowerJaw = (jawX * jawX + jawY * jawY) <= 1.0 && y >= 78 && y <= 102;
        // Slightly squarer, heavier chin
        var inChin = y >= 90 && y <= 101 && adx <= (12.5 - (y - 90) * 0.25);

        if (inCranium || inCheek || inMaxilla || inJawRamus || inLowerJaw || inChin) {
          // Base directional lighting from upper-front-left
          var nx = (x - (cx - 4)) / 32;
          var ny = (y - 24) / 42;
          var s = 0.86 - (nx * nx * 0.36 + ny * ny * 0.28);

          // Pronounced brow ridge highlight (y: 36..42)
          if (y >= 35 && y <= 43 && adx < 25) {
            var browBoost = Math.cos(((y - 38.5) / 4.5) * Math.PI * 0.5);
            if (browBoost > 0) s += browBoost * 0.22;
          }

          // Cheekbone ridge highlight
          if (inCheek && y >= 52 && y <= 60 && adx >= 16 && adx <= 28) {
            s += 0.16;
          }

          // Sunken temple & lower cheek shadow
          if (y >= 41 && y <= 54 && adx >= 24) {
            s -= 0.26;
          }
          if (y >= 64 && y <= 78 && adx >= 15) {
            s -= 0.22;
          }

          // Chin highlight & underside shadow
          if (y >= 92 && y <= 98 && adx <= 9) {
            s += 0.15;
          }
          if (y >= 99) {
            s -= 0.30;
          }

          // Subtle bone grain noise
          var grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);
          grain = (grain - Math.floor(grain) - 0.5) * 0.08;
          s += grain;

          if (s < 0.08) s = 0.08;
          if (s > 1.0) s = 1.0;

          setPixelMask(x, y, 1, s);
        }
      }
    }

    // Step 2: Carve menacing eye sockets, nasal cavity, and grimacing mouth
    for (var cy2 = 0; cy2 < H; cy2++) {
      for (var cx2 = 0; cx2 < W; cx2++) {
        var idx2 = cy2 * W + cx2;
        if (mask[idx2] === 0) continue;

        var ddx = cx2 - cx;
        var addx = Math.abs(ddx);

        // Eye sockets (left & right, fierce downward-slanted gothic brow \ /)
        var eyeCx = ddx < 0 ? (cx - 13.5) : (cx + 13.5);
        var ex = (cx2 - eyeCx) * (ddx < 0 ? 1 : -1); // positive toward nose
        var ey = cy2 - 50.5;
        var tiltedEy = ey - ex * 0.16;
        var eyeDist = (ex * ex) / (9.4 * 9.4) + (tiltedEy * tiltedEy) / (8.2 * 8.2);
        // Angry overhanging brow slants down toward the nose bridge
        var browCut = cy2 < (42.8 + (ex + 9.4) * 0.20);
        if (eyeDist <= 1.0 && !browCut) {
          mask[idx2] = 3;
          shade[idx2] = 0;
          continue;
        }
        // Dark beveled socket rim AO
        if (eyeDist <= 1.42 && !browCut) {
          shade[idx2] *= 0.42 + 0.58 * ((eyeDist - 1.0) / 0.42);
        }

        // Nasal cavity (inverted spade at y: 56..69)
        if (cy2 >= 56 && cy2 <= 69 && addx <= 7) {
          var noseT = (cy2 - 56) / 13;
          var noseW = (noseT < 0.72) ? (1.2 + noseT * 7.4) : (6.5 - (noseT - 0.72) * 11.5);
          // Thin pale nasal septum right down the middle
          var isSeptum = addx <= 0.6 && cy2 >= 59 && cy2 <= 67;
          if (addx <= noseW && !isSeptum) {
            mask[idx2] = 3;
            shade[idx2] = 0;
            continue;
          }
          if (addx <= noseW + 2.2) {
            shade[idx2] *= 0.58;
          }
        }

        // Open mouth / clenched teeth cavity (y: 74..89)
        if (cy2 >= 74 && cy2 <= 89 && addx <= 15.5) {
          var mouthRx = 15.2 - Math.abs(cy2 - 81.5) * 0.28;
          if (addx <= mouthRx) {
            mask[idx2] = 3;
            shade[idx2] = 0;
            continue;
          }
        }
      }
    }

    // Step 3: Sculpt upper & lower jagged teeth inside the mouth cavity
    var toothCenters = [-11.5, -7, -2.5, 2.5, 7, 11.5];
    for (var ti = 0; ti < toothCenters.length; ti++) {
      var tcx = cx + toothCenters[ti];
      var tw = (Math.abs(toothCenters[ti]) < 4) ? 2.1 : 1.8;
      // Upper tooth (slightly uneven chipped lengths)
      var upperLen = 79 + ((ti === 1 || ti === 4) ? 1 : (ti === 2 ? -1 : 0));
      for (var ty = 73; ty <= upperLen; ty++) {
        for (var tx = Math.floor(tcx - tw); tx <= Math.ceil(tcx + tw); tx++) {
          if (Math.abs(tx - tcx) <= tw - (ty === upperLen ? 0.5 : 0)) {
            var ts = 0.88 - Math.abs(tx - tcx) * 0.16 - (ty === 73 ? 0.25 : 0);
            setPixelMask(tx, ty, 2, Math.max(0.2, ts));
          }
        }
      }
      // Lower tooth (with sinister dark snarl gap at y=81)
      var lowerTop = 83 + ((ti === 0 || ti === 5) ? 1 : 0);
      for (var ly = lowerTop; ly <= 89; ly++) {
        for (var lx = Math.floor(tcx - tw + 0.2); lx <= Math.ceil(tcx + tw - 0.2); lx++) {
          if (Math.abs(lx - tcx) <= (tw - 0.15) - (ly === lowerTop ? 0.5 : 0)) {
            var ls = 0.78 - Math.abs(lx - tcx) * 0.18 - (ly === 89 ? 0.25 : 0);
            setPixelMask(lx, ly, 2, Math.max(0.18, ls));
          }
        }
      }
    }

    // Step 4: Carve gothic skull cracks / sutures on forehead & temple
    var crackPaths = [
      [[44, 10], [45, 14], [43, 19], [46, 24], [44, 29], [47, 34]],
      [[45, 19], [49, 22], [52, 21]],
      [[66, 20], [63, 25], [65, 30], [61, 35]],
      [[27, 26], [31, 30], [29, 34]]
    ];
    for (var cp = 0; cp < crackPaths.length; cp++) {
      var pts = crackPaths[cp];
      for (var sIdx = 0; sIdx < pts.length - 1; sIdx++) {
        var x0 = pts[sIdx][0], y0 = pts[sIdx][1];
        var x1 = pts[sIdx + 1][0], y1 = pts[sIdx + 1][1];
        var steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (var stp = 0; stp <= steps; stp++) {
          var px = Math.round(x0 + (x1 - x0) * (stp / Math.max(1, steps)));
          var py = Math.round(y0 + (y1 - y0) * (stp / Math.max(1, steps)));
          if (px >= 0 && px < W && py >= 0 && py < H && mask[py * W + px] === 1) {
            shade[py * W + px] *= 0.18;
          }
        }
      }
    }

    // Step 5: Quantize bone palette with 4x4 Bayer dithering + crisp black outline + blood smears
    var bonePalette = [
      [28, 18, 14],   // 0: deep crevice
      [66, 48, 36],   // 1: dark bone shadow
      [112, 88, 66],  // 2: weathered mid-dark
      [158, 134, 102],// 3: mid aged bone
      [204, 184, 148],// 4: light ivory
      [240, 226, 196] // 5: highlight bone
    ];

    for (var py2 = 0; py2 < H; py2++) {
      for (var px2 = 0; px2 < W; px2++) {
        var pidx = py2 * W + px2;
        var out = pidx * 4;
        var m = mask[pidx];

        if (m === 0) {
          // Check 4-neighbor for crisp 1px dark outline
          var touchesSolid =
            (px2 > 0 && mask[pidx - 1] > 0) ||
            (px2 < W - 1 && mask[pidx + 1] > 0) ||
            (py2 > 0 && mask[pidx - W] > 0) ||
            (py2 < H - 1 && mask[pidx + W] > 0);
          if (touchesSolid) {
            d[out] = 8; d[out + 1] = 2; d[out + 2] = 2; d[out + 3] = 255;
          } else {
            d[out] = 0; d[out + 1] = 0; d[out + 2] = 0; d[out + 3] = 0;
          }
          continue;
        }

        if (m === 3) {
          // Deep pitch-black hollow socket / nasal / mouth void
          d[out] = 10; d[out + 1] = 2; d[out + 2] = 2; d[out + 3] = 255;
          continue;
        }

        var bayer = (DEATH_BAYER4[py2 & 3][px2 & 3] / 16) - 0.5;
        var val = shade[pidx] * (bonePalette.length - 1) + bayer * 0.85;
        var ci = Math.max(0, Math.min(bonePalette.length - 1, Math.round(val)));
        var col = bonePalette[ci];
        var r = col[0], g = col[1], b = col[2];

        // Dried blood splatter across upper-right brow & left cheek
        var splat1 = Math.hypot((px2 - 61) * 1.1, (py2 - 26) * 0.85);
        var splat2 = Math.hypot((px2 - 29) * 1.3, (py2 - 62) * 0.9);
        if (m === 1 && ((splat1 < 7.5 && ((px2 * 7 + py2 * 13) % 5 !== 0)) || (splat2 < 5.5 && ((px2 * 11 + py2 * 5) % 4 !== 0)))) {
          r = Math.min(255, Math.floor(r * 0.52 + 88));
          g = Math.floor(g * 0.14);
          b = Math.floor(b * 0.14);
        }

        d[out] = r;
        d[out + 1] = g;
        d[out + 2] = b;
        d[out + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    app.deathSkullBase = c;
    return c;
  }

  function renderAnimatedDeathSkull(canvas, tSec) {
    if (!canvas) return;
    var base = buildDeathSkullBaseCanvas();
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);

    // Pulsing eerie crimson embers deep inside the hollow eye sockets
    var pulse = 0.65 + 0.35 * Math.sin(tSec * 3.6);
    var flicker = 0.85 + 0.15 * Math.sin(tSec * 17.3);
    var glow = pulse * flicker;

    var eyeSpots = [[35, 51], [61, 51]];
    for (var i = 0; i < eyeSpots.length; i++) {
      var ex = eyeSpots[i][0];
      var ey = eyeSpots[i][1];
      // Outer crimson aura inside socket
      ctx.fillStyle = 'rgba(145, 10, 10, ' + (0.45 * glow).toFixed(2) + ')';
      ctx.fillRect(ex - 3, ey - 2, 6, 5);
      // Mid glowing ember
      ctx.fillStyle = 'rgba(220, 28, 22, ' + (0.85 * glow).toFixed(2) + ')';
      ctx.fillRect(ex - 2, ey - 1, 4, 3);
      // Bright hot core
      ctx.fillStyle = 'rgba(255, 140, 82, ' + (0.92 * glow).toFixed(2) + ')';
      ctx.fillRect(ex - 1, ey, 2, 1);
    }

    // Slow crimson blood trickles weeping down from both eye sockets
    var tears = [
      { x: 33, startY: 57, maxLen: 26, speed: 5.5, phase: 0.2 },
      { x: 62, startY: 57, maxLen: 22, speed: 4.7, phase: 1.4 }
    ];
    for (var k = 0; k < tears.length; k++) {
      var tr = tears[k];
      var len = Math.min(tr.maxLen, Math.max(0, (tSec - tr.phase) * tr.speed));
      if (len >= 1) {
        var ilen = Math.floor(len);
        ctx.fillStyle = '#7a0707';
        ctx.fillRect(tr.x, tr.startY, 2, ilen);
        ctx.fillStyle = '#c41616';
        ctx.fillRect(tr.x, tr.startY, 1, Math.max(1, ilen - 1));
        // Glistening teardrop tip
        var tipY = tr.startY + ilen;
        ctx.fillStyle = '#e02424';
        ctx.fillRect(tr.x, tipY, 2, 2);
        ctx.fillStyle = '#ff6b5c';
        ctx.fillRect(tr.x, tipY, 1, 1);
      }
    }
  }

  function stopDeathAnimation() {
    if (app.deathAnim && app.deathAnim.rafId) {
      cancelAnimationFrame(app.deathAnim.rafId);
    }
    app.deathAnim = null;
    var contentEl = $('death-content');
    if (contentEl) contentEl.classList.remove('revealed');
    var bloodCanvas = $('death-blood-canvas');
    if (bloodCanvas) {
      var bctx = bloodCanvas.getContext('2d');
      if (bctx) bctx.clearRect(0, 0, bloodCanvas.width, bloodCanvas.height);
    }
  }

  function startDeathSequence() {
    stopDeathAnimation();

    var bloodCanvas = $('death-blood-canvas');
    var skullCanvas = $('death-skull-canvas');
    var contentEl = $('death-content');
    if (!bloodCanvas) {
      if (contentEl) contentEl.classList.add('revealed');
      return;
    }

    var W = bloodCanvas.width;
    var H = bloodCanvas.height;
    var ctx = bloodCanvas.getContext('2d');
    var img = ctx.createImageData(W, H);
    var data = img.data;

    // Pre-build big pixel-art skull immediately so there's zero stutter on reveal
    renderAnimatedDeathSkull(skullCanvas, 0);

    // Generate organic blood curtain columns (macro lobes + long dripping tendrils)
    var frontY = new Float32Array(W);
    var velY = new Float32Array(W);
    var accelY = new Float32Array(W);
    var maxVel = new Float32Array(W);
    var streakShade = new Float32Array(W);

    var p1 = Math.random() * 6.28;
    var p2 = Math.random() * 6.28;
    var p3 = Math.random() * 6.28;

    // Random long dripping tendrils ahead of the main crimson curtain
    var tendrils = [];
    for (var ti = 0; ti < 30; ti++) {
      tendrils.push({
        x: Math.random() * W,
        w: 2.2 + Math.random() * 5.2,
        boost: 16 + Math.random() * 44,
        spdBoost: 14 + Math.random() * 34
      });
    }

    for (var x = 0; x < W; x++) {
      var wave =
        Math.sin(x * 0.045 + p1) * 14 +
        Math.sin(x * 0.115 + p2) * 8 +
        Math.sin(x * 0.26 + p3) * 4;

      var tendrilReach = 0;
      var tendrilSpd = 0;
      for (var k = 0; k < tendrils.length; k++) {
        var td = tendrils[k];
        var dist = Math.abs(x - td.x);
        if (dist < td.w * 2.4) {
          var falloff = Math.exp(-(dist * dist) / (2 * td.w * td.w));
          tendrilReach += td.boost * falloff;
          tendrilSpd += td.spdBoost * falloff;
        }
      }

      var jitter = (Math.random() - 0.5) * 3.5;
      // Start slightly staggered above top edge so blood visibly pours down from y=0
      frontY[x] = Math.min(-1, -26 + wave * 0.45 + tendrilReach * 0.42 + jitter);
      velY[x] = 28 + tendrilSpd * 0.5 + Math.random() * 14;
      accelY[x] = 68 + tendrilSpd * 1.15 + Math.random() * 26;
      maxVel[x] = 148 + tendrilSpd * 1.25 + Math.random() * 35;

      // Vertical viscous streak shading per column
      streakShade[x] = 0.5 + 0.32 * Math.sin(x * 0.21 + p2) + 0.18 * Math.sin(x * 0.67 + p1);
    }

    // Ongoing slow ambient blood rivulets after full coverage
    var ambientDrips = [];
    for (var ad = 0; ad < 22; ad++) {
      ambientDrips.push({
        x: Math.floor(Math.random() * (W - 2)) + 1,
        y: -Math.random() * H,
        len: 14 + Math.floor(Math.random() * 36),
        spd: 14 + Math.random() * 24,
        w: Math.random() < 0.35 ? 2 : 1
      });
    }

    var state = {
      rafId: null,
      startTs: performance.now(),
      lastTs: performance.now(),
      revealed: false,
      revealTs: 0
    };
    app.deathAnim = state;

    function tick(now) {
      if (app.deathAnim !== state || app.activeModal !== 'death') return;

      var dt = Math.min(0.05, Math.max(0.001, (now - state.lastTs) / 1000));
      state.lastTs = now;
      var elapsed = (now - state.startTs) / 1000;

      // Advance blood curtain columns
      var minFront = H + 50;
      for (var cx = 0; cx < W; cx++) {
        if (frontY[cx] < H + 48) {
          velY[cx] = Math.min(maxVel[cx], velY[cx] + accelY[cx] * dt);
          frontY[cx] += velY[cx] * dt;
        }
        if (frontY[cx] < minFront) minFront = frontY[cx];
      }

      // Trigger KUOLIT + big skull reveal once blood reaches all the way to the bottom!
      if (!state.revealed && (minFront >= H + 2 || elapsed >= 2.45)) {
        state.revealed = true;
        state.revealTs = now;
        if (contentEl) contentEl.classList.add('revealed');
      }

      // Smoothly darken the blood backdrop after reveal so KUOLIT + skull pop sharply
      var postRevealSec = state.revealed ? ((now - state.revealTs) / 1000) : 0;
      var darkFactor = state.revealed ? Math.min(0.62, postRevealSec * 0.78) : 0;
      var bgMult = 1 - darkFactor;

      // Render blood pixels into ImageData with 4x4 Bayer dithering
      for (var y = 0; y < H; y++) {
        var rowOff = y * W;
        var bayerRow = DEATH_BAYER4[y & 3];
        // Subtle vertical vignette darkening toward center after reveal
        var yNorm = (y / H) - 0.5;
        for (var x2 = 0; x2 < W; x2++) {
          var pIdx = (rowOff + x2) * 4;
          var fy = frontY[x2];

          if (y > fy) {
            // Game screen remains visible beneath the advancing blood curtain
            data[pIdx] = 0;
            data[pIdx + 1] = 0;
            data[pIdx + 2] = 0;
            data[pIdx + 3] = 0;
            continue;
          }

          var distFromTip = fy - y;
          var bayer = (bayerRow[x2 & 3] / 16) - 0.5;
          var stShade = streakShade[x2];

          var r, g, b;

          if (distFromTip < 1.2) {
            // Crisp dark rim at the very bottom pixel of each drip so it stands out
            r = 56; g = 4; b = 5;
          } else if (distFromTip < 4.5) {
            // Glossy wet leading blood droplet bulb
            var glint = (distFromTip > 1.8 && distFromTip < 3.2 && stShade > 0.68 && (bayer > 0.1));
            if (glint) {
              r = 235; g = 74; b = 62;
            } else {
              r = 182; g = 16; b = 18;
            }
          } else {
            // Main flowing arterial blood sheet transitioning into deep clotted crimson
            var depthT = Math.min(1, (distFromTip - 4.5) / 74);
            var shimmer = Math.sin(y * 0.08 - elapsed * 2.4 + x2 * 0.13) * 0.08;
            var intensity = (1 - depthT * 0.74) * (0.76 + stShade * 0.34 + shimmer) + bayer * 0.14;

            if (intensity > 0.86) {
              r = 152; g = 11; b = 13;
            } else if (intensity > 0.66) {
              r = 116; g = 8; b = 10;
            } else if (intensity > 0.44) {
              r = 82; g = 5; b = 7;
            } else if (intensity > 0.24) {
              r = 50; g = 3; b = 5;
            } else {
              r = 26; g = 2; b = 3;
            }
          }

          // After reveal, darken center slightly into ominous crimson-black abyss
          if (darkFactor > 0) {
            var xNorm = (x2 / W) - 0.5;
            var centerDark = Math.max(0.28, bgMult - (0.22 - (xNorm * xNorm + yNorm * yNorm) * 0.35) * darkFactor);
            r = Math.floor(r * centerDark);
            g = Math.floor(g * centerDark);
            b = Math.floor(b * centerDark);
          }

          data[pIdx] = r;
          data[pIdx + 1] = g;
          data[pIdx + 2] = b;
          data[pIdx + 3] = 255;
        }
      }

      // Ongoing slow ambient crimson drips trickling down over the darkened blood backdrop
      if (state.revealed) {
        for (var dIdx = 0; dIdx < ambientDrips.length; dIdx++) {
          var dr = ambientDrips[dIdx];
          dr.y += dr.spd * dt;
          if (dr.y - dr.len > H + 4) {
            dr.y = -4 - Math.random() * 40;
            dr.x = Math.floor(Math.random() * (W - 2)) + 1;
          }
          var yStart = Math.max(0, Math.floor(dr.y - dr.len));
          var yEnd = Math.min(H - 1, Math.floor(dr.y));
          for (var dy = yStart; dy <= yEnd; dy++) {
            var frac = (dy - (dr.y - dr.len)) / Math.max(1, dr.len);
            var isTip = (dy >= yEnd - 1);
            var drR = isTip ? 148 : Math.floor(42 + frac * 76);
            var drG = isTip ? 14 : 4;
            var drB = isTip ? 14 : 5;
            for (var dw = 0; dw < dr.w; dw++) {
              var dpx = dr.x + dw;
              if (dpx < 0 || dpx >= W) continue;
              var dpIdx = (dy * W + dpx) * 4;
              if (drR > data[dpIdx]) {
                data[dpIdx] = drR;
                data[dpIdx + 1] = drG;
                data[dpIdx + 2] = drB;
              }
            }
          }
        }
      }

      ctx.putImageData(img, 0, 0);

      // Animate the big pixel-art skull (glowing red eyes + weeping blood tears) once revealed
      if (state.revealed && skullCanvas) {
        renderAnimatedDeathSkull(skullCanvas, postRevealSec);
      }

      state.rafId = requestAnimationFrame(tick);
    }

    state.rafId = requestAnimationFrame(tick);
  }

  function showDeathModal() {
    var st = app.state;
    var p = st.player;
    var magic = DF.Inventory.getMagicSummary(st.inventory);
    $('death-reason').textContent = p.deathReason || 'Pimeys nielaisi sinut.';
    $('death-stats').innerHTML =
      '<div>Hahmo: <strong>' + escapeHtml(p.raceName + ' ' + p.className) + '</strong></div>' +
      '<div>Kerros: <strong>' + st.dungeon.depth + '</strong></div>' +
      '<div>Taso: <strong>' + p.level + '</strong></div>' +
      '<div>Kaadetut viholliset: <strong>' + p.kills + '</strong></div>' +
      '<div>Selvityt vuorot: <strong>' + p.turns + '</strong></div>' +
      '<div>Taikaesineitä: <strong>' + magic.totalRelics + '</strong></div>';
    var contentEl = $('death-content');
    if (contentEl) contentEl.classList.remove('revealed');
    openModal('death');
    startDeathSequence();
  }

  // ===================== PROCEDURAL JAGGED COBBLESTONE SLABS (TITLE BOXES) =====================
  function renderRoughCobbleSlab(canvas, seed) {
    if (!canvas || canvas._cobbleRendered) return;
    canvas._cobbleRendered = true;

    var W = canvas.width;
    var H = canvas.height;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(W, H);
    var d = img.data;

    // Seeded deterministic PRNG (mulberry32)
    var s = seed >>> 0;
    function rand() {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // Generate irregular Voronoi cobblestone centers (uneven, rocky, non-uniform sizes!)
    var cellW = 13;
    var cellH = 10;
    var cols = Math.ceil(W / cellW) + 2;
    var rows = Math.ceil(H / cellH) + 2;
    var stones = [];

    // Varied weathered medieval dungeon stone shades (slate, granite, mossy rock, ironstone)
    var stoneTones = [
      [58, 53, 49],
      [48, 44, 41],
      [68, 61, 55],
      [42, 40, 38],
      [54, 52, 46],
      [63, 56, 50],
      [46, 48, 40], // slight mossy damp stone
      [74, 67, 60]
    ];

    for (var gy = -1; gy <= rows; gy++) {
      for (var gx = -1; gx <= cols; gx++) {
        var sx = (gx + 0.1 + rand() * 0.8) * cellW;
        var sy = (gy + 0.1 + rand() * 0.8) * cellH;
        var tone = stoneTones[Math.floor(rand() * stoneTones.length)];
        // Mark whether this stone belongs to the jagged irregular slab interior
        // (irregular margin with chipped corners & uneven protruding stones!)
        var marginX = 6.5 + Math.sin(sy * 0.19 + seed) * 2.2 + (rand() - 0.5) * 3.8;
        var marginY = 5.5 + Math.cos(sx * 0.14 + seed * 1.7) * 1.8 + (rand() - 0.5) * 3.2;
        var cornerCut =
          ((sx < 14 && sy < 12) ||
           (sx > W - 14 && sy < 12) ||
           (sx < 14 && sy > H - 12) ||
           (sx > W - 14 && sy > H - 12)) && rand() < 0.65;
        var inside = !cornerCut && sx >= marginX && sx <= W - marginX - 3 && sy >= marginY && sy <= H - marginY - 3;

        stones.push({
          x: sx,
          y: sy,
          r: tone[0],
          g: tone[1],
          b: tone[2],
          inside: inside,
          mossy: rand() < 0.24,
          rough: 0.85 + rand() * 0.35
        });
      }
    }

    // Pass 1: Build irregular stone mask + per-pixel Voronoi stone ID & edge distance
    var mask = new Uint8Array(W * H); // 1 = stone, 2 = mortar fissure, 0 = air
    var stoneId = new Int16Array(W * H);
    var edgeDistArr = new Float32Array(W * H);

    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var idx = y * W + x;
        // Organic coordinate warp so every rock seam & outer edge wiggles jaggedly!
        var wx = x + Math.sin(y * 0.31 + seed) * 1.6 + Math.cos(x * 0.23 - y * 0.17) * 0.9;
        var wy = y + Math.cos(x * 0.27 + seed * 1.3) * 1.5 + Math.sin(y * 0.29 + x * 0.13) * 0.9;

        var d1 = 1e9, d2 = 1e9;
        var bestIdx = 0;
        for (var k = 0; k < stones.length; k++) {
          var st = stones[k];
          var dx = wx - st.x;
          var dy = wy - st.y;
          var dist = Math.hypot(dx, dy * 1.12);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestIdx = k;
          } else if (dist < d2) {
            d2 = dist;
          }
        }

        stoneId[idx] = bestIdx;
        var ed = d2 - d1;
        edgeDistArr[idx] = ed;

        var owner = stones[bestIdx];
        // Also clip strictly inside canvas with jagged rock margin
        if (owner.inside && x >= 2 && x <= W - 5 && y >= 2 && y <= H - 5) {
          // Chipped jagged notch bites along outer edges
          var nearBorder = (x < 9 || x > W - 12 || y < 8 || y > H - 11);
          if (nearBorder && ed < 1.35) {
            mask[idx] = 0; // Crumbled missing chip between edge stones!
          } else {
            mask[idx] = ed < 1.18 ? 2 : 1;
          }
        } else {
          mask[idx] = 0;
        }
      }
    }

    // Pass 2: Carve random jagged cracks across several cobblestones
    var crackMask = new Uint8Array(W * H);
    for (var c = 0; c < 11; c++) {
      var cx = Math.floor(10 + rand() * (W - 22));
      var cy = Math.floor(8 + rand() * (H - 18));
      var len = 7 + Math.floor(rand() * 14);
      var dirX = (rand() - 0.5) * 1.8;
      var dirY = (rand() - 0.5) * 1.8;
      for (var stp = 0; stp < len; stp++) {
        var px = Math.round(cx);
        var py = Math.round(cy);
        if (px >= 1 && px < W - 1 && py >= 1 && py < H - 1 && mask[py * W + px] === 1) {
          crackMask[py * W + px] = 1;
        }
        cx += dirX + (rand() - 0.5) * 1.1;
        cy += dirY + (rand() - 0.5) * 1.1;
      }
    }

    // Pass 3: Render rocky cobblestones, beveled lighting, cracks, moss, outline & hard shadow!
    for (var py2 = 0; py2 < H; py2++) {
      var bRow = DEATH_BAYER4[py2 & 3];
      for (var px2 = 0; px2 < W; px2++) {
        var pidx = py2 * W + px2;
        var out = pidx * 4;
        var m = mask[pidx];

        if (m === 0) {
          // Crisp 1px pitch-black pixel outline hugging every protruding cobblestone
          var touchesRock =
            (px2 > 0 && mask[pidx - 1] > 0) ||
            (px2 < W - 1 && mask[pidx + 1] > 0) ||
            (py2 > 0 && mask[pidx - W] > 0) ||
            (py2 < H - 1 && mask[pidx + W] > 0);
          if (touchesRock) {
            d[out] = 6; d[out + 1] = 5; d[out + 2] = 6; d[out + 3] = 255;
            continue;
          }
          // Hard offset 3px drop shadow behind the jagged rocky slab
          var shX = px2 - 3;
          var shY = py2 - 3;
          if (shX >= 0 && shY >= 0 && mask[shY * W + shX] > 0) {
            d[out] = 0; d[out + 1] = 0; d[out + 2] = 0; d[out + 3] = 215;
            continue;
          }
          d[out] = 0; d[out + 1] = 0; d[out + 2] = 0; d[out + 3] = 0;
          continue;
        }

        var st2 = stones[stoneId[pidx]];
        var bayer = (bRow[px2 & 3] / 16) - 0.5;
        var grain = Math.sin(px2 * 12.9898 + py2 * 78.233 + seed) * 43758.5453;
        grain = (grain - Math.floor(grain)) - 0.5;

        if (m === 2 || crackMask[pidx] === 1) {
          // Deep crooked mortar fissure or rock fracture crack (occasionally mossy!)
          if (m === 2 && st2.mossy && grain > 0.16) {
            d[out] = 36; d[out + 1] = 54; d[out + 2] = 26; d[out + 3] = 255;
          } else {
            d[out] = 11; d[out + 1] = 9; d[out + 2] = 10; d[out + 3] = 255;
          }
          continue;
        }

        // Individual cobblestone 3D chiseled relief shading (top-left bright, bottom-right shadowed)
        var ed2 = edgeDistArr[pidx];
        var relX = px2 - st2.x;
        var relY = py2 - st2.y;
        var bevel = 0;

        // Strong outer-edge highlight if top/left neighbor is air or mortar
        var topAir = (py2 > 0 && mask[pidx - W] !== 1);
        var leftAir = (px2 > 0 && mask[pidx - 1] !== 1);
        var botAir = (py2 < H - 1 && mask[pidx + W] !== 1);
        var rightAir = (px2 < W - 1 && mask[pidx + 1] !== 1);

        if (topAir || leftAir) bevel += 24;
        if (botAir || rightAir) bevel -= 26;
        if (ed2 < 2.4) {
          bevel += (relX + relY < 0) ? 14 : -16;
        }

        // Subtle damp grime darkening toward the bottom of the slab
        var damp = (py2 / H) * 14;
        var grit = grain * 20 * st2.rough + bayer * 14;

        var r = st2.r + bevel + grit - damp;
        var g = st2.g + bevel + grit - damp;
        var b = st2.b + bevel + grit - damp;

        // Occasional chipped pale flint speck or mossy corner on rough stones
        if (st2.mossy && (topAir || ed2 < 2.0) && grain > 0.28) {
          r = 46; g = 66; b = 32;
        }

        // Crisp stepped 16-bit pixel quantization
        d[out]     = Math.max(8, Math.min(130, Math.round(r / 12) * 12));
        d[out + 1] = Math.max(7, Math.min(122, Math.round(g / 12) * 12));
        d[out + 2] = Math.max(7, Math.min(115, Math.round(b / 12) * 12));
        d[out + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  function initTitleCobbleSlabs() {
    renderRoughCobbleSlab($('title-brand-stone'), 13379);
    renderRoughCobbleSlab($('title-menu-stone'), 42817);
  }

  // ===================== TITLE SCREEN: BALATRO SWIRL + DARK LAUGHING JESTER =====================
  function stopTitleScreenAnimation() {
    if (app.titleAnim && app.titleAnim.rafId) {
      cancelAnimationFrame(app.titleAnim.rafId);
    }
    app.titleAnim = null;
  }

  function startTitleScreenAnimation() {
    stopTitleScreenAnimation();
    initTitleCobbleSlabs();
    var bgCanvas = $('title-bg-canvas');
    var jesterCanvas = $('title-jester-canvas');
    if (!bgCanvas || !jesterCanvas) return;

    var W = bgCanvas.width;
    var H = bgCanvas.height;
    var bgCtx = bgCanvas.getContext('2d');
    var img = bgCtx.createImageData(W, H);
    var data = img.data;

    // Precompute polar & aspect-corrected normalized coords for fast 60fps Balatro swirl
    var totalPx = W * H;
    var radArr = new Float32Array(totalPx);
    var angArr = new Float32Array(totalPx);
    var vigArr = new Float32Array(totalPx);
    var aspect = W / H;

    for (var y = 0; y < H; y++) {
      var ny = (y / H - 0.5) * 2.0;
      for (var x = 0; x < W; x++) {
        var nx = (x / W - 0.5) * 2.0 * aspect;
        var idx = y * W + x;
        var r = Math.hypot(nx, ny);
        radArr[idx] = r;
        angArr[idx] = Math.atan2(ny, nx);
        // Stepped dark corner vignette baked into pixels (zero smooth CSS gradient)
        var edge = Math.max(0, (r - 0.42) * 0.62);
        vigArr[idx] = Math.max(0.14, 1.0 - edge);
      }
    }

    // Psychedelic dark Balatro crimson & royal-purple color ramp (quantized via 4x4 Bayer)
    var swirlPalette = [
      [10,   2,  14], // 0: pitch abyssal violet-black
      [34,   6,  54], // 1: deep midnight purple
      [76,  12, 122], // 2: royal psychedelic violet
      [126, 22, 178], // 3: vivid dark purple highlight
      [142, 14,  88], // 4: crimson-magenta twist bridge
      [148, 11,  30], // 5: deep arterial blood red
      [198, 20,  44], // 6: vivid Balatro crimson
      [234, 42,  66]  // 7: incandescent crimson swirl crest
    ];

    var jCtx = jesterCanvas.getContext('2d');
    jCtx.imageSmoothingEnabled = false;

    var animState = {
      rafId: null,
      startTs: performance.now()
    };
    app.titleAnim = animState;

    function drawBalatroSwirl(t) {
      var spin = t * 0.34;
      var t1 = t * 0.82;
      var t2 = t * 0.64;
      var t3 = t * 0.52;
      var twistMod = 2.75 + Math.sin(t * 0.42) * 0.55;

      for (var py = 0; py < H; py++) {
        var rowOff = py * W;
        var bayerRow = DEATH_BAYER4[py & 3];
        for (var px = 0; px < W; px++) {
          var idx = rowOff + px;
          var r = radArr[idx];
          var a = angArr[idx] + spin - r * twistMod;

          var ux = Math.cos(a) * r * 1.45;
          var uy = Math.sin(a) * r * 1.45;

          // Domain-warped Balatro liquid paint folding
          var wx = ux + Math.sin(uy * 2.15 + t1) * 0.72 + Math.cos(ux * 1.5 - t2) * 0.35;
          var wy = uy + Math.cos(ux * 2.15 - t2) * 0.72 - Math.sin(uy * 1.5 + t1) * 0.35;

          var fx = Math.sin(wy * 1.85 - t3) + Math.cos(wx * 1.65 + t2);
          var fy = Math.cos(wx * 1.85 + t3) - Math.sin(wy * 1.65 - t1);

          // Combine spiral bands & warped paint into [0..1]
          var v1 = 0.5 + 0.5 * Math.sin(fx * 1.55 + fy * 1.45 + r * 2.6 - t * 0.95);
          var v2 = 0.5 + 0.5 * Math.cos(fx * 2.05 - fy * 1.75 + a * 2.0 + t * 0.6);
          var field = v1 * 0.66 + v2 * 0.34;

          var bayer = (bayerRow[px & 3] / 16) - 0.5;
          var vig = vigArr[idx];
          var palPos = (field * vig) * (swirlPalette.length - 1) + bayer * 0.95;
          var ci = Math.max(0, Math.min(swirlPalette.length - 1, Math.round(palPos)));
          var col = swirlPalette[ci];

          var out = idx * 4;
          data[out]     = col[0];
          data[out + 1] = col[1];
          data[out + 2] = col[2];
          data[out + 3] = 255;
        }
      }
      bgCtx.putImageData(img, 0, 0);
    }

    // Helper: draw curved tapered jester horn + swinging tarnished gold bell
    function drawJesterHorn(ctx, pts, baseW, fillMain, fillHi, fillDark, bellX, bellY) {
      // Build left & right offset polygon edges along Bezier samples
      var samples = 14;
      var leftPts = [];
      var rightPts = [];
      var p0 = pts[0], p1 = pts[1], p2 = pts[2], p3 = pts[3];

      for (var s = 0; s <= samples; s++) {
        var u = s / samples;
        var inv = 1 - u;
        var bx = inv * inv * inv * p0[0] + 3 * inv * inv * u * p1[0] + 3 * inv * u * u * p2[0] + u * u * u * p3[0];
        var by = inv * inv * inv * p0[1] + 3 * inv * inv * u * p1[1] + 3 * inv * u * u * p2[1] + u * u * u * p3[1];

        var tx = 3 * inv * inv * (p1[0] - p0[0]) + 6 * inv * u * (p2[0] - p1[0]) + 3 * u * u * (p3[0] - p2[0]);
        var ty = 3 * inv * inv * (p1[1] - p0[1]) + 6 * inv * u * (p2[1] - p1[1]) + 3 * u * u * (p3[1] - p2[1]);
        var tLen = Math.hypot(tx, ty) || 1;
        var nx = -ty / tLen;
        var ny = tx / tLen;
        var halfW = baseW * Math.pow(1 - u * 0.88, 1.15);

        leftPts.push([Math.round(bx + nx * halfW), Math.round(by + ny * halfW)]);
        rightPts.push([Math.round(bx - nx * halfW), Math.round(by - ny * halfW)]);
      }

      // Main silhouette
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0], leftPts[0][1]);
      for (var i = 1; i <= samples; i++) ctx.lineTo(leftPts[i][0], leftPts[i][1]);
      for (var j = samples; j >= 0; j--) ctx.lineTo(rightPts[j][0], rightPts[j][1]);
      ctx.closePath();
      ctx.fillStyle = fillMain;
      ctx.fill();

      // Inner shadow stripe along bottom half of horn
      ctx.beginPath();
      ctx.moveTo(rightPts[0][0], rightPts[0][1]);
      for (var k = 1; k <= samples; k++) ctx.lineTo(rightPts[k][0], rightPts[k][1]);
      for (var m = samples; m >= 0; m--) {
        ctx.lineTo(Math.round((leftPts[m][0] + rightPts[m][0]) * 0.5), Math.round((leftPts[m][1] + rightPts[m][1]) * 0.5));
      }
      ctx.closePath();
      ctx.fillStyle = fillDark;
      ctx.fill();

      // Upper specular ridge highlight
      ctx.strokeStyle = fillHi;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (var h = 1; h < samples - 1; h++) {
        var hx = Math.round(leftPts[h][0] * 0.72 + rightPts[h][0] * 0.28);
        var hy = Math.round(leftPts[h][1] * 0.72 + rightPts[h][1] * 0.28);
        if (h === 1) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.stroke();

      // Crisp dark outline
      ctx.strokeStyle = '#08010c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0], leftPts[0][1]);
      for (var o1 = 1; o1 <= samples; o1++) ctx.lineTo(leftPts[o1][0], leftPts[o1][1]);
      for (var o2 = samples; o2 >= 0; o2--) ctx.lineTo(rightPts[o2][0], rightPts[o2][1]);
      ctx.closePath();
      ctx.stroke();

      // Tarnished antique gold jester bell at tip
      var bx2 = Math.round(bellX);
      var by2 = Math.round(bellY);
      ctx.fillStyle = '#08010c';
      ctx.beginPath();
      ctx.arc(bx2, by2, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#996c22';
      ctx.beginPath();
      ctx.arc(bx2, by2, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0b34c';
      ctx.fillRect(bx2 - 2, by2 - 2, 3, 2);
      ctx.fillStyle = '#fff0b8';
      ctx.fillRect(bx2 - 2, by2 - 2, 1, 1);
      // Dark bell slit
      ctx.fillStyle = '#1a0c04';
      ctx.fillRect(bx2 - 2, by2 + 1, 4, 1);
      ctx.fillRect(bx2, by2, 1, 3);
    }

    // Helper: draw one massive articulated clawed shadow-jester finger
    function drawShadowFinger(ctx, pts, baseW, rimColor, clawColor) {
      var segs = 10;
      var lPts = [];
      var rPts = [];
      var p0 = pts[0], p1 = pts[1], p2 = pts[2];
      for (var s = 0; s <= segs; s++) {
        var u = s / segs;
        var inv = 1 - u;
        var bx = inv * inv * p0[0] + 2 * inv * u * p1[0] + u * u * p2[0];
        var by = inv * inv * p0[1] + 2 * inv * u * p1[1] + u * u * p2[1];
        var tx = 2 * inv * (p1[0] - p0[0]) + 2 * u * (p2[0] - p1[0]);
        var ty = 2 * inv * (p1[1] - p0[1]) + 2 * u * (p2[1] - p1[1]);
        var tl = Math.hypot(tx, ty) || 1;
        var nx = -ty / tl;
        var ny = tx / tl;
        // Slight bony knuckle bulge around u=0.45, tapering to sharp claw tip
        var knuckle = Math.exp(-Math.pow((u - 0.45) / 0.14, 2)) * (baseW * 0.22);
        var hw = baseW * Math.pow(1 - u * 0.86, 0.9) + knuckle;
        lPts.push([bx + nx * hw, by + ny * hw]);
        rPts.push([bx - nx * hw, by - ny * hw]);
      }

      // Pitch-black shadowed finger mass
      ctx.beginPath();
      ctx.moveTo(lPts[0][0], lPts[0][1]);
      for (var i = 1; i <= segs; i++) ctx.lineTo(lPts[i][0], lPts[i][1]);
      for (var j = segs; j >= 0; j--) ctx.lineTo(rPts[j][0], rPts[j][1]);
      ctx.closePath();
      ctx.fillStyle = '#08010d';
      ctx.fill();

      // Subtle shadowed inner tone + sharp rim highlight along outer edge
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (var h = 1; h <= segs - 1; h++) {
        if (h === 1) ctx.moveTo(lPts[h][0], lPts[h][1]);
        else ctx.lineTo(lPts[h][0], lPts[h][1]);
      }
      ctx.stroke();

      // Sharp pale bone claw tip
      ctx.fillStyle = clawColor;
      ctx.fillRect(Math.round(p2[0] - 1), Math.round(p2[1] - 1), 3, 2);
    }

    // Draw large shadowed jester hand peeking out & curling around left/right side of "Kryptblight"
    function drawMassiveJesterHand(ctx, side, t, laughEnv, cackle) {
      // side: -1 = left hand peeking around left edge, +1 = right hand peeking around right edge
      var isLeft = side < 0;
      var rimCol = isLeft ? '#a81430' : '#7822c4';
      var cuffCol = isLeft ? '#3d0614' : '#24073d';
      var cuffHi = isLeft ? '#c41d3c' : '#8e32de';
      var clawCol = '#c4b4bc';

      var heaveY = Math.sin(t * 2.0 + (isLeft ? 0 : 1.1)) * 1.8 - laughEnv * (2.5 + cackle * 2.5);
      var reachOut = laughEnv * (2.0 + cackle * 1.8) + Math.sin(t * 1.5 + (isLeft ? 0 : 2.0)) * 1.2;

      ctx.save();
      if (!isLeft) {
        ctx.translate(240, 0);
        ctx.scale(-1, 1);
      }

      // Hand anchored right at the outer edge of the Kryptblight plaque (x ≈ 32, y ≈ 86)
      var baseY = Math.round(88 + heaveY);
      var palmX = Math.round(32 - reachOut * 0.4);

      // 1) Shadowed wrist & medieval spiked jester cuff emerging from behind plaque
      ctx.fillStyle = '#060109';
      ctx.beginPath();
      ctx.moveTo(palmX + 14, baseY - 12);
      ctx.lineTo(palmX + 14, baseY + 18);
      ctx.lineTo(palmX - 4, baseY + 14);
      ctx.lineTo(palmX - 6, baseY - 10);
      ctx.closePath();
      ctx.fill();

      var cuffSpikes = [
        [palmX + 12, baseY - 10, palmX + 20, baseY - 22],
        [palmX + 12, baseY + 14, palmX + 18, baseY + 26]
      ];
      for (var cs = 0; cs < cuffSpikes.length; cs++) {
        var sp = cuffSpikes[cs];
        var sw = Math.sin(t * 8 + cs + (isLeft ? 0 : 2)) * laughEnv * 2.0;
        ctx.fillStyle = cuffCol;
        ctx.beginPath();
        ctx.moveTo(sp[0] - 5, sp[1]);
        ctx.lineTo(sp[2] + sw, sp[3]);
        ctx.lineTo(sp[0] + 5, sp[1]);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = cuffHi;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      // 2) Shadowed palm curving out around the left side of Kryptblight
      ctx.fillStyle = '#07010c';
      ctx.beginPath();
      ctx.moveTo(palmX + 10, baseY - 14);
      ctx.lineTo(palmX - 10, baseY - 12);
      ctx.lineTo(palmX - 16, baseY + 2);
      ctx.lineTo(palmX - 8, baseY + 16);
      ctx.lineTo(palmX + 10, baseY + 14);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = rimCol;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(palmX + 8, baseY - 13);
      ctx.lineTo(palmX - 10, baseY - 11);
      ctx.lineTo(palmX - 15, baseY + 2);
      ctx.stroke();

      // 3) 5 long gnarled shadow fingers flaring & curling menacingly around the side of Kryptblight
      var spread = laughEnv * (2.6 + cackle * 2.2);
      var f1 = Math.sin(t * 2.6 + (isLeft ? 0.0 : 1.4)) * 2.2;
      var f2 = Math.sin(t * 2.6 + (isLeft ? 0.8 : 2.2)) * 2.6;
      var f3 = Math.sin(t * 2.6 + (isLeft ? 1.6 : 3.0)) * 2.4;
      var f4 = Math.sin(t * 2.6 + (isLeft ? 2.4 : 3.8)) * 2.0;
      var f5 = Math.sin(t * 2.4 + (isLeft ? 3.1 : 0.6)) * 1.8;

      // Upper index claw arching up & inward over top-left corner of Kryptblight
      drawShadowFinger(ctx, [
        [palmX - 6, baseY - 12],
        [palmX - 18, baseY - 26 - spread + f1 * 0.4],
        [palmX + 2, baseY - 30 - spread * 0.5 + f1]
      ], 3.3, rimCol, clawCol);

      // Longest middle claw arching outward & curving back in
      drawShadowFinger(ctx, [
        [palmX - 11, baseY - 6],
        [palmX - 27, baseY - 14 - spread * 0.4 + f2 * 0.5],
        [palmX - 16, baseY - 24 - spread * 0.3 + f2]
      ], 3.5, rimCol, clawCol);

      // Ring claw flaring out beside the plaque
      drawShadowFinger(ctx, [
        [palmX - 13, baseY + 2],
        [palmX - 28, baseY + 2 + f3 * 0.5],
        [palmX - 22, baseY - 9 + f3]
      ], 3.2, rimCol, clawCol);

      // Pinky claw lower side
      drawShadowFinger(ctx, [
        [palmX - 10, baseY + 10],
        [palmX - 24, baseY + 15 + spread * 0.4 + f4 * 0.5],
        [palmX - 18, baseY + 5 + f4]
      ], 2.8, rimCol, clawCol);

      // Lower gripping thumb curving toward bottom corner
      drawShadowFinger(ctx, [
        [palmX - 2, baseY + 13],
        [palmX - 12, baseY + 24 + spread * 0.3],
        [palmX + 4, baseY + 23 + f5]
      ], 3.4, rimCol, clawCol);

      ctx.restore();
    }

    function drawLaughingJester(t) {
      var JW = jesterCanvas.width;  // 240
      var JH = jesterCanvas.height; // 120
      jCtx.clearRect(0, 0, JW, JH);

      // Organic laughing cycle: ominous dark stare -> shuddering cackle -> eerie settle
      var cycle = t % 4.6;
      var laughEnv = 0;
      if (cycle > 1.0 && cycle < 3.6) {
        var u = (cycle - 1.0) / 2.6;
        laughEnv = Math.pow(Math.sin(u * Math.PI), 0.52);
      }
      var cackle = 0.5 + 0.5 * Math.sin(t * 21.5);
      var jawOpen = laughEnv * (0.38 + 0.62 * cackle);
      var headBob = Math.sin(t * 2.0) * 1.3 - laughEnv * (2.4 + cackle * 3.2);
      var headShakeX = laughEnv * Math.sin(t * 17.0) * 2.2;
      var headTilt = Math.sin(t * 1.3) * 0.03 + laughEnv * Math.sin(t * 10.5) * 0.085;

      var swingL = Math.sin(t * 2.3) * 4.0 + laughEnv * Math.sin(t * 15.5 - 0.9) * 9.5;
      var swingR = Math.sin(t * 2.3 + 1.1) * 4.0 + laughEnv * Math.sin(t * 15.5 + 0.7) * 9.5;
      var swingMid = Math.sin(t * 2.0 + 0.4) * 2.8 + laughEnv * Math.sin(t * 14.0) * 6.5;

      var cx = 120;

      // 1) NO BODY / NO SHOULDERS — ONLY the Jester's shadowed head & horns peeking right over Kryptblight!
      jCtx.save();
      // Clip cleanly along the top edge of the Kryptblight banner (y = 74) so nothing leaks beneath
      jCtx.beginPath();
      jCtx.rect(0, 0, JW, 76);
      jCtx.clip();

      jCtx.translate(Math.round(cx + headShakeX), Math.round(39 + headBob));
      jCtx.rotate(headTilt);

      // Crown back horn peeking up at top
      var midTipX = 2 + swingMid;
      var midTipY = -36 + laughEnv * 2;
      drawJesterHorn(
        jCtx,
        [[0, -12], [-5, -24], [midTipX * 0.6, -33], [midTipX, midTipY]],
        7.5, '#1b042e', '#691ca6', '#090212',
        midTipX, midTipY + 2
      );

      // Left crimson-in-shadow jester horn arching menacingly over the logo
      var leftTipX = -68 + swingL * 0.55;
      var leftTipY = 10 + Math.abs(swingL) * 0.3 - laughEnv * 6;
      drawJesterHorn(
        jCtx,
        [[-11, -12], [-35, -35], [-66, -20], [leftTipX, leftTipY]],
        10.8, '#380512', '#c41a38', '#120208',
        leftTipX, leftTipY + 3
      );

      // Right violet-in-shadow jester horn arching menacingly over the logo
      var rightTipX = 68 + swingR * 0.55;
      var rightTipY = 11 + Math.abs(swingR) * 0.3 - laughEnv * 6;
      drawJesterHorn(
        jCtx,
        [[11, -12], [35, -35], [66, -19], [rightTipX, rightTipY]],
        10.8, '#20053b', '#8326d4', '#0b0217',
        rightTipX, rightTipY + 3
      );

      // Narrow, sharply pointed pitch-black gothic hood cowl (suippo silhouette!)
      var jawDrop = Math.round(jawOpen * 9.5);
      jCtx.beginPath();
      jCtx.moveTo(0, -24);
      jCtx.bezierCurveTo(-20, -22, -23, -4, -18, 12 + jawDrop * 0.35);
      jCtx.lineTo(-9, 26 + jawDrop * 0.75);
      jCtx.lineTo(0, 35 + jawDrop);
      jCtx.lineTo(9, 26 + jawDrop * 0.75);
      jCtx.lineTo(18, 12 + jawDrop * 0.35);
      jCtx.bezierCurveTo(23, -4, 20, -22, 0, -24);
      jCtx.closePath();
      jCtx.fillStyle = '#050008';
      jCtx.fill();

      // Razor-sharp crimson (left) & violet (right) rim highlights tracing the pointed hood
      jCtx.strokeStyle = '#990d28';
      jCtx.lineWidth = 1.4;
      jCtx.beginPath();
      jCtx.moveTo(0, -23);
      jCtx.bezierCurveTo(-19, -21, -22, -4, -17, 12 + jawDrop * 0.35);
      jCtx.lineTo(0, 34 + jawDrop);
      jCtx.stroke();

      jCtx.strokeStyle = '#6818ad';
      jCtx.lineWidth = 1.4;
      jCtx.beginPath();
      jCtx.moveTo(0, -23);
      jCtx.bezierCurveTo(19, -21, 22, -4, 17, 12 + jawDrop * 0.35);
      jCtx.lineTo(0, 34 + jawDrop);
      jCtx.stroke();

      // GAUNT, RAZOR-POINTED CORPSE-PALE JESTER FACE (narrow angular cheekbones -> sharp needle chin!)
      jCtx.beginPath();
      jCtx.moveTo(0, -12);
      jCtx.lineTo(-16, -9);
      jCtx.lineTo(-18, 1);
      jCtx.lineTo(-12, 13 + jawDrop * 0.45);
      jCtx.lineTo(-5, 24 + jawDrop * 0.8);
      jCtx.lineTo(0, 31 + jawDrop);
      jCtx.lineTo(5, 24 + jawDrop * 0.8);
      jCtx.lineTo(12, 13 + jawDrop * 0.45);
      jCtx.lineTo(18, 1);
      jCtx.lineTo(16, -9);
      jCtx.closePath();
      jCtx.fillStyle = '#241822';
      jCtx.fill();

      // Stark corpse-pale angular cheekbones, bony nose & sharp pointed chin emerging from shadow
      jCtx.fillStyle = '#8c7e88';
      jCtx.beginPath();
      jCtx.moveTo(-16, -1);
      jCtx.lineTo(-7, -3);
      jCtx.lineTo(-9, 8);
      jCtx.lineTo(-14, 7);
      jCtx.closePath();
      jCtx.fill();
      jCtx.beginPath();
      jCtx.moveTo(16, -1);
      jCtx.lineTo(7, -3);
      jCtx.lineTo(9, 8);
      jCtx.lineTo(14, 7);
      jCtx.closePath();
      jCtx.fill();

      // Razor-bright gaunt cheekbone crests & pointed chin highlight
      jCtx.fillStyle = '#cfc3c0';
      jCtx.fillRect(-15, -1, 5, 3);
      jCtx.fillRect(10, -1, 5, 3);
      jCtx.fillRect(-2, 22 + jawDrop, 4, 6);
      jCtx.fillStyle = '#e6dad5';
      jCtx.fillRect(-1, 25 + jawDrop, 2, 4);

      // Deep gaunt hollow skull-cheek shadows beneath the sharp cheekbones
      jCtx.fillStyle = '#08010c';
      jCtx.fillRect(-13, 6, 4, 7);
      jCtx.fillRect(9, 6, 4, 7);

      // Sharp skeletal nose bridge & dark hollow slit nostrils
      jCtx.fillStyle = '#a3959c';
      jCtx.fillRect(-1, -6, 2, 7);
      jCtx.fillStyle = '#050008';
      jCtx.fillRect(-2, 0, 1, 3);
      jCtx.fillRect(1, 0, 1, 3);

      // Deep pitch-black demonic widow's peak hood shadow plunging sharply between the eyes!
      jCtx.fillStyle = '#050008';
      jCtx.beginPath();
      jCtx.moveTo(-20, -23);
      jCtx.lineTo(20, -23);
      jCtx.lineTo(18, -9);
      jCtx.lineTo(0, -2);
      jCtx.lineTo(-18, -9);
      jCtx.closePath();
      jCtx.fill();

      // Subtle dark porcelain crack on left temple
      jCtx.fillStyle = '#07010a';
      jCtx.fillRect(-11, -11, 1, 5);
      jCtx.fillRect(-12, -6, 1, 4);

      // CAVERNOUS, SLANTED SCREAMING-SKULL EYE PITS + TINY UNBLINKING PINPRICK HORROR EYES!
      var eyeXs = [-8, 8];
      for (var eIdx = 0; eIdx < 2; eIdx++) {
        var ex = eyeXs[eIdx];
        var dir = eIdx === 0 ? -1 : 1;

        // Huge slanted pitch-black abyssal socket
        jCtx.beginPath();
        jCtx.moveTo(ex + dir * 6, -11);
        jCtx.lineTo(ex - dir * 5, -5);
        jCtx.lineTo(ex - dir * 3, 2);
        jCtx.lineTo(ex + dir * 5, 0);
        jCtx.closePath();
        jCtx.fillStyle = '#030005';
        jCtx.fill();

        // Tiny manic twitching needle-pinprick glowing eye deep inside the black void (10x scarier!)
        var twitchX = laughEnv > 0.2 ? Math.round(Math.sin(t * 37 + eIdx * 3) * 1.1) : 0;
        var twitchY = laughEnv > 0.2 ? Math.round(Math.cos(t * 31 + eIdx * 2) * 0.9) : 0;
        var eyePulse = 0.78 + 0.22 * Math.sin(t * 13 + eIdx);

        if (laughEnv > 0.45) {
          // Wicked sharp demonic slit-crescent blazing blood-red while cackling
          jCtx.strokeStyle = 'rgba(255, 24, 62, ' + eyePulse.toFixed(2) + ')';
          jCtx.lineWidth = 1.4;
          jCtx.beginPath();
          jCtx.moveTo(ex - 3, -4);
          jCtx.lineTo(ex + twitchX, -7);
          jCtx.lineTo(ex + 3, -4);
          jCtx.stroke();
          jCtx.fillStyle = '#ffffff';
          jCtx.fillRect(ex + twitchX, -6, 1, 1);
        } else {
          // Unblinking tiny crimson-white pinprick staring straight into the player's soul
          jCtx.fillStyle = 'rgba(215, 12, 48, ' + eyePulse.toFixed(2) + ')';
          jCtx.fillRect(ex - 2 + twitchX, -6 + twitchY, 4, 3);
          jCtx.fillStyle = '#fff5f7';
          jCtx.fillRect(ex + twitchX, -5 + twitchY, 1, 1);
        }
      }

      // GROTESQUE EAR-TO-EAR SLASH GRIN -> UNHINGED NEEDLE-FANGED SCREAMING/LAUGHING MAW!
      var mouthTopY = 7;
      var mouthBotY = 12 + Math.round(jawOpen * 12);

      // Pitch-black unhinged gaping horror maw
      jCtx.beginPath();
      jCtx.moveTo(-15, -1);
      jCtx.quadraticCurveTo(0, mouthTopY + 2, 15, -1);
      jCtx.quadraticCurveTo(11, mouthBotY + 3, 0, mouthBotY + 5);
      jCtx.quadraticCurveTo(-11, mouthBotY + 3, -15, -1);
      jCtx.closePath();
      jCtx.fillStyle = '#030004';
      jCtx.fill();

      // Dark abyssal crimson rot deep inside open throat
      if (jawOpen > 0.22) {
        jCtx.fillStyle = 'rgba(115, 4, 32, ' + (jawOpen * 0.65).toFixed(2) + ')';
        jCtx.fillRect(-5, mouthTopY + 3, 10, Math.max(2, mouthBotY - mouthTopY - 2));
      }

      // LONG, RAZOR-SHARP, UNEVEN NEEDLE-FANGS lining the upper grin!
      var fangXs = [-12, -9, -6, -3, 0, 3, 6, 9, 12];
      for (var ut = 0; ut < fangXs.length; ut++) {
        var ux2 = fangXs[ut];
        var curveOff = Math.round((ux2 * ux2) * 0.036);
        var ty2 = mouthTopY + 1 - curveOff;
        var fangLen = (Math.abs(ux2) === 6 || Math.abs(ux2) === 3) ? 5 : 3;
        // Tapered sharp needle fang
        jCtx.fillStyle = '#ebe0d5';
        jCtx.fillRect(ux2 - 1, ty2, 2, fangLen - 1);
        jCtx.fillStyle = '#ffffff';
        jCtx.fillRect(ux2, ty2 + fangLen - 2, 1, 2);
      }

      // Sharp jagged lower needle-fangs rising from the unhinged pointed jaw!
      if (jawOpen > 0.12) {
        for (var lt = 0; lt < fangXs.length; lt++) {
          var lx2 = fangXs[lt];
          if (Math.abs(lx2) > 9) continue;
          var lCurve = Math.round((lx2 * lx2) * 0.032);
          var ly2 = mouthBotY + 2 - lCurve;
          var lLen = (Math.abs(lx2) === 3 || Math.abs(lx2) === 6) ? 4 : 3;
          jCtx.fillStyle = '#d4c6bc';
          jCtx.fillRect(lx2 - 1, ly2 - lLen + 2, 2, lLen - 1);
          jCtx.fillStyle = '#f2e8df';
          jCtx.fillRect(lx2, ly2 - lLen + 1, 1, 2);
        }
      }

      jCtx.restore();

      // 2) Shadowed clawed hands peeking around the left & right edges of the Kryptblight plaque
      drawMassiveJesterHand(jCtx, -1, t, laughEnv, cackle);
      drawMassiveJesterHand(jCtx, +1, t, laughEnv, cackle);

      // 3) Hard pixel-art quantization pass (zero anti-aliasing!)
      var jImg = jCtx.getImageData(0, 0, JW, JH);
      var jd = jImg.data;
      for (var jy = 0; jy < JH; jy++) {
        var jBayerRow = DEATH_BAYER4[jy & 3];
        var jRowOff = jy * JW;
        for (var jx = 0; jx < JW; jx++) {
          var jOut = (jRowOff + jx) * 4;
          var ja = jd[jOut + 3];
          if (ja < 130) {
            jd[jOut + 3] = 0;
            continue;
          }
          var jb = ((jBayerRow[jx & 3] / 16) - 0.5) * 22;
          jd[jOut]     = Math.max(0, Math.min(255, Math.round((jd[jOut]     + jb) / 24) * 24));
          jd[jOut + 1] = Math.max(0, Math.min(255, Math.round((jd[jOut + 1] + jb) / 24) * 24));
          jd[jOut + 2] = Math.max(0, Math.min(255, Math.round((jd[jOut + 2] + jb) / 24) * 24));
          jd[jOut + 3] = 255;
        }
      }
      jCtx.putImageData(jImg, 0, 0);
    }

    function frame(now) {
      if (app.titleAnim !== animState) return;
      var t = (now - animState.startTs) / 1000;
      drawBalatroSwirl(t);
      drawLaughingJester(t);
      animState.rafId = requestAnimationFrame(frame);
    }

    animState.rafId = requestAnimationFrame(frame);
  }

  // ===================== LOCAL STORAGE SAVE SYSTEM & SAVES MODAL =====================
  var SAVE_STORAGE_KEY = 'syvyyden_holvi_saves_v1';
  var MANUAL_SAVE_SLOTS = 3;

  function readSaveStore() {
    var empty = { autosave: null, slots: [null, null, null] };
    try {
      var raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return empty;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty;
      var slots = Array.isArray(parsed.slots) ? parsed.slots.slice(0, MANUAL_SAVE_SLOTS) : [];
      while (slots.length < MANUAL_SAVE_SLOTS) slots.push(null);
      return {
        autosave: parsed.autosave || null,
        slots: slots
      };
    } catch (err) {
      return empty;
    }
  }

  function writeSaveStore(store) {
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (err) {
      return false;
    }
  }

  function buildSaveRecord(st) {
    if (!st || !st.player || st.player.dead) return null;
    var p = st.player;
    var d = st.dungeon;
    return {
      savedAt: Date.now(),
      summary: {
        charTitle: (p.raceName || 'Ihminen') + ' ' + (p.className || 'Soturi'),
        depth: d ? d.depth : 1,
        level: p.level || 1,
        hp: Math.max(0, Math.round(p.hp || 0)),
        maxHp: Math.max(1, Math.round(p.maxHp || 1)),
        kills: p.kills || 0,
        turns: p.turns || 0
      },
      state: JSON.parse(JSON.stringify(st))
    };
  }

  function autoSaveCurrentRun() {
    if (!app.state || !app.state.player || app.state.player.dead) return;
    var rec = buildSaveRecord(app.state);
    if (!rec) return;
    var store = readSaveStore();
    store.autosave = rec;
    writeSaveStore(store);
  }

  function clearAutoSave() {
    var store = readSaveStore();
    if (store.autosave) {
      store.autosave = null;
      writeSaveStore(store);
    }
  }

  function saveToManualSlot(slotIdx) {
    if (!app.state || !app.state.player || app.state.player.dead) return false;
    var rec = buildSaveRecord(app.state);
    if (!rec) return false;
    var store = readSaveStore();
    store.slots[slotIdx] = rec;
    store.autosave = rec;
    return writeSaveStore(store);
  }

  function deleteSaveRecord(kind, slotIdx) {
    var store = readSaveStore();
    if (kind === 'autosave') {
      store.autosave = null;
    } else if (slotIdx >= 0 && slotIdx < MANUAL_SAVE_SLOTS) {
      store.slots[slotIdx] = null;
    }
    writeSaveStore(store);
    refreshTitleContinueButton();
  }

  function isValidLivingSave(rec) {
    return !!(rec && rec.state && rec.state.player && !rec.state.player.dead && rec.state.dungeon);
  }

  function getLatestSaveRecord() {
    var store = readSaveStore();
    var best = null;
    if (isValidLivingSave(store.autosave)) {
      best = store.autosave;
    }
    for (var i = 0; i < store.slots.length; i++) {
      var s = store.slots[i];
      if (isValidLivingSave(s)) {
        if (!best || (s.savedAt || 0) > (best.savedAt || 0)) {
          best = s;
        }
      }
    }
    return best;
  }

  function formatSaveTimestamp(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      var dd = String(d.getDate()).padStart(2, '0');
      var mm = String(d.getMonth() + 1).padStart(2, '0');
      var hh = String(d.getHours()).padStart(2, '0');
      var min = String(d.getMinutes()).padStart(2, '0');
      return dd + '.' + mm + '. ' + hh + ':' + min;
    } catch (err) {
      return '';
    }
  }

  function refreshTitleContinueButton() {
    var btn = $('btn-title-continue');
    var meta = $('title-continue-meta');
    if (!btn || !meta) return;
    var latest = getLatestSaveRecord();
    if (latest && latest.summary) {
      btn.disabled = false;
      meta.textContent = latest.summary.charTitle + ' • Kerros ' + latest.summary.depth + ' • HP ' + latest.summary.hp + '/' + latest.summary.maxHp;
    } else {
      btn.disabled = true;
      meta.textContent = 'Ei tallennusta';
    }
  }

  function loadSavedRun(rec) {
    if (!isValidLivingSave(rec)) return;
    DF.Textures.init();
    app.state = JSON.parse(JSON.stringify(rec.state));
    app.invUi.selectedUid = null;
    app.invUi.activeLootSource = null;
    app.drag = null;

    var canvas = $('game-canvas');
    if (!app.raycaster) {
      app.raycaster = DF.Raycaster.create(canvas);
    }
    app.raycaster.snapCamera(app.state.player);

    closeAllModals(true);
    showScreen('screen-game');
    if (DF.Combat && DF.Combat.syncDerivedStats) {
      DF.Combat.syncDerivedStats(app.state);
    }
    if (DF.Audio) {
      DF.Audio.unlock();
      DF.Audio.play('stairs');
      DF.Audio.syncGameState(app.state);
    }
    refreshHud();
    fitCanvas();

    if (!app.rafId) {
      app.lastTs = performance.now();
      app.rafId = requestAnimationFrame(gameLoop);
    }
  }

  function openSavesModal() {
    if (app.state && app.state.player && app.state.player.dead) return;
    if (DF.Audio) DF.Audio.play('uiClick');
    renderSavesModal();
    openModal('saves');
  }

  function renderSavesModal() {
    var listEl = $('saves-list');
    var subEl = $('saves-subtitle');
    var toTitleBtn = $('btn-saves-to-title');
    if (!listEl) return;

    var inGame = !!(app.state && app.state.player && !app.state.player.dead);
    if (toTitleBtn) {
      if (inGame) toTitleBtn.classList.remove('hidden');
      else toTitleBtn.classList.add('hidden');
    }
    if (subEl) {
      subEl.textContent = inGame
        ? 'Tallenna käynnissä oleva peli paikkaan tai lataa aiempi tallennus'
        : 'Valitse ladattava tallennus';
    }

    var store = readSaveStore();
    listEl.innerHTML = '';

    function appendSlotRow(label, rec, kind, slotIdx) {
      var valid = isValidLivingSave(rec);
      var card = document.createElement('div');
      card.className = 'save-slot-card' + (kind === 'autosave' ? ' is-auto' : '');

      var info = document.createElement('div');
      info.className = 'save-slot-info';

      var title = document.createElement('div');
      title.className = 'save-slot-title';
      title.textContent = label;
      info.appendChild(title);

      var meta = document.createElement('div');
      meta.className = 'save-slot-meta';
      if (valid && rec.summary) {
        meta.textContent =
          rec.summary.charTitle +
          ' • Kerros ' + rec.summary.depth +
          ' • Taso ' + rec.summary.level +
          ' • HP ' + rec.summary.hp + '/' + rec.summary.maxHp +
          ' • ☠ ' + rec.summary.kills;
      } else {
        meta.className = 'save-slot-meta muted';
        meta.textContent = 'Tyhjä paikka';
      }
      info.appendChild(meta);

      if (valid && rec.savedAt) {
        var tm = document.createElement('div');
        tm.className = 'save-slot-time';
        tm.textContent = 'Tallennettu ' + formatSaveTimestamp(rec.savedAt);
        info.appendChild(tm);
      }
      card.appendChild(info);

      var acts = document.createElement('div');
      acts.className = 'save-slot-actions';

      if (inGame && kind === 'slot') {
        var btnSave = document.createElement('button');
        btnSave.type = 'button';
        btnSave.className = 'btn-secondary';
        btnSave.textContent = valid ? 'Korvaa' : 'Tallenna';
        btnSave.onclick = function () {
          if (saveToManualSlot(slotIdx)) {
            if (DF.Audio) DF.Audio.play('draftPick');
            DF.Combat.addLog(app.state, 'Peli tallennettu (' + label + ').', 'system');
            refreshHud();
            renderSavesModal();
          }
        };
        acts.appendChild(btnSave);
      }

      if (valid) {
        var btnLoad = document.createElement('button');
        btnLoad.type = 'button';
        btnLoad.className = 'btn-primary';
        btnLoad.textContent = 'Lataa';
        btnLoad.onclick = function () {
          if (DF.Audio) DF.Audio.play('uiClick');
          loadSavedRun(rec);
        };
        acts.appendChild(btnLoad);

        var btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'btn-close';
        btnDel.textContent = '✕';
        btnDel.title = 'Poista tallennus';
        btnDel.onclick = function () {
          if (DF.Audio) DF.Audio.play('uiClick');
          deleteSaveRecord(kind, slotIdx);
          renderSavesModal();
        };
        acts.appendChild(btnDel);
      }

      card.appendChild(acts);
      listEl.appendChild(card);
    }

    appendSlotRow('Automaattinen tallennus', store.autosave, 'autosave', -1);
    for (var s = 0; s < MANUAL_SAVE_SLOTS; s++) {
      appendSlotRow('Tallennuspaikka ' + (s + 1), store.slots[s], 'slot', s);
    }
  }

  // ===================== EVENT BINDING =====================
  function bindEvents() {
    var btnTitlePlay = $('btn-title-play');
    if (btnTitlePlay) {
      btnTitlePlay.onclick = function () {
        if (DF.Audio) DF.Audio.play('uiClick');
        showScreen('screen-create');
        renderCharacterCreation();
      };
    }
    var btnTitleContinue = $('btn-title-continue');
    if (btnTitleContinue) {
      btnTitleContinue.onclick = function () {
        var latest = getLatestSaveRecord();
        if (!latest) return;
        if (DF.Audio) DF.Audio.play('uiClick');
        loadSavedRun(latest);
      };
    }
    var btnTitleSaves = $('btn-title-saves');
    if (btnTitleSaves) {
      btnTitleSaves.onclick = function () {
        openSavesModal();
      };
    }
    var btnBackTitle = $('btn-back-title');
    if (btnBackTitle) {
      btnBackTitle.onclick = function () {
        if (DF.Audio) DF.Audio.play('uiClick');
        showScreen('screen-title');
      };
    }

    var btnOpenSaves = $('btn-open-saves');
    if (btnOpenSaves) {
      btnOpenSaves.onclick = openSavesModal;
    }
    var btnSavesClose = $('btn-saves-close');
    if (btnSavesClose) {
      btnSavesClose.onclick = function () { closeAllModals(); };
    }
    var btnSavesToTitle = $('btn-saves-to-title');
    if (btnSavesToTitle) {
      btnSavesToTitle.onclick = function () {
        if (app.state && !app.state.player.dead) autoSaveCurrentRun();
        if (DF.Audio) {
          DF.Audio.play('uiClick');
          DF.Audio.setMusicMode('title');
        }
        closeAllModals(true);
        app.state = null;
        showScreen('screen-title');
      };
    }

    $('btn-start-game').onclick = startNewRun;
    $('btn-open-inv').onclick = function () { openInventoryModal(); };
    $('btn-open-talents').onclick = openTalentsModal;
    var codexBtns = document.querySelectorAll('.js-open-codex');
    for (var cb = 0; cb < codexBtns.length; cb++) {
      codexBtns[cb].onclick = function () { openCodexModal(); };
    }
    var btnCodexClose = $('btn-codex-close');
    if (btnCodexClose) {
      btnCodexClose.onclick = function () { closeAllModals(!app.state); };
    }
    var modalCodexEl = $('modal-codex');
    if (modalCodexEl) {
      modalCodexEl.addEventListener('click', function (e) {
        if (e.target === modalCodexEl) closeAllModals(!app.state);
      });
    }
    $('btn-racial').onclick = triggerRacialSkill;
    $('btn-end-turn').onclick = doEndTurn;
    $('btn-draft-skip').onclick = function () {
      if (DF.Audio) DF.Audio.play('uiClick');
      if (app.state) DF.Combat.skipDraft(app.state);
      closeAllModals();
    };

    // Nav pad buttons
    var navBtns = document.querySelectorAll('.nav-btn');
    for (var i = 0; i < navBtns.length; i++) {
      (function (b) {
        b.onclick = function () { doMove(b.getAttribute('data-act')); };
      })(navBtns[i]);
    }

    // Canvas mouse events
    var canvas = $('game-canvas');
    canvas.addEventListener('mousemove', handleCanvasMouseMove);
    canvas.addEventListener('mouseleave', function () {
      if (app.raycaster) app.raycaster.setHoveredTarget(null, null);
    });
    canvas.addEventListener('click', handleCanvasClick);

    // Inventory modal buttons & global Drag-and-Drop listeners
    $('btn-inv-close').onclick = function () { closeAllModals(); };
    $('btn-inv-rotate').onclick = rotateDraggedItem;

    window.addEventListener('mousemove', function (e) {
      if (!app.drag) return;
      app.drag.curX = e.clientX;
      app.drag.curY = e.clientY;
      if (!app.drag.active) {
        var dist = Math.hypot(e.clientX - app.drag.startX, e.clientY - app.drag.startY);
        if (dist >= 5) {
          activateDrag();
        }
      } else {
        updateDragGhostVisual();
        evaluateDragHover();
      }
    });

    window.addEventListener('mouseup', function () {
      if (!app.drag) return;
      finishDrag();
    });

    // Talents & Death modal buttons
    $('btn-talents-close').onclick = function () { closeAllModals(); };
    $('btn-restart').onclick = function () {
      if (DF.Audio) {
        DF.Audio.play('uiClick');
        DF.Audio.setMusicMode('title');
      }
      closeAllModals(true);
      app.state = null;
      showScreen('screen-create');
      renderCharacterCreation();
    };

    // Keyboard controls
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      var k = e.key.toLowerCase();

      // Title screen & pre-game modal shortcuts
      if (!app.state) {
        if (k === 'escape' && app.activeModal) {
          e.preventDefault();
          closeAllModals(true);
          return;
        }
        if (k === 'c') {
          e.preventDefault();
          openCodexModal();
          return;
        }
        if (app.activeModal) return;
        var titleScr = $('screen-title');
        if (titleScr && titleScr.classList.contains('active') && k === 'enter') {
          e.preventDefault();
          if (DF.Audio) DF.Audio.play('uiClick');
          showScreen('screen-create');
          renderCharacterCreation();
        }
        return;
      }

      if (k === 'escape') {
        if (app.drag && app.drag.active) {
          e.preventDefault();
          cancelDrag(false);
          return;
        }
        if (app.activeModal === 'draft') {
          e.preventDefault();
          if (app.state) DF.Combat.skipDraft(app.state);
          closeAllModals();
          return;
        }
        if (app.activeModal && app.activeModal !== 'death') {
          e.preventDefault();
          closeAllModals();
        }
        return;
      }

      if (app.activeModal === 'inventory') {
        if (k === 'i' || k === 'tab') {
          e.preventDefault();
          closeAllModals();
        } else if (k === ' ' || k === 'r') {
          e.preventDefault();
          rotateDraggedItem();
        }
        return;
      }

      if (app.activeModal === 'talents') {
        if (k === 'k') {
          e.preventDefault();
          closeAllModals();
        }
        return;
      }

      if (app.activeModal === 'codex') {
        if (k === 'c') {
          e.preventDefault();
          closeAllModals();
        }
        return;
      }

      if (app.activeModal === 'draft' || app.activeModal === 'death') return;

      // In-world controls
      if (k === 'w' || e.key === 'ArrowUp') { e.preventDefault(); doMove('forward'); }
      else if (k === 's' || e.key === 'ArrowDown') { e.preventDefault(); doMove('backward'); }
      else if (k === 'a' || e.key === 'ArrowLeft') { e.preventDefault(); doMove('turnL'); }
      else if (k === 'd' || e.key === 'ArrowRight') { e.preventDefault(); doMove('turnR'); }
      else if (k === 'q') { e.preventDefault(); doMove('strafeL'); }
      else if (k === 'e') { e.preventDefault(); doMove('strafeR'); }
      else if (k === 'f' || k === 'enter') { e.preventDefault(); handleInteractKey(); }
      else if (k === ' ') { e.preventDefault(); doEndTurn(); }
      else if (k === 'g') { e.preventDefault(); triggerRacialSkill(); }
      else if (k === 'i' || k === 'tab') { e.preventDefault(); openInventoryModal(); }
      else if (k === 'k') { e.preventDefault(); openTalentsModal(); }
      else if (k === 'c') { e.preventDefault(); openCodexModal(); }
      else if (k >= '1' && k <= '8') {
        var idx = parseInt(k, 10) - 1;
        if (app.state.deck && app.state.deck.hand[idx]) {
          e.preventDefault();
          tryPlayCard(app.state.deck.hand[idx].uid, null);
        }
      }
    });
  }

  // Expose clean hooks for DevMode / debugging tools
  DF.Main = {
    getState: function () { return app.state; },
    refreshHud: refreshHud,
    snapCamera: function () {
      if (app.raycaster && app.state) app.raycaster.snapCamera(app.state.player);
    },
    openDraftModal: openDraftModal,
    renderInventoryIfOpen: function () {
      if (app.activeModal === 'inventory') renderInventoryModal();
      if (app.activeModal === 'talents') renderTalentsModal();
    }
  };

  // Boot
  window.addEventListener('resize', fitCanvas);
  window.addEventListener('DOMContentLoaded', function () {
    DF.Textures.init();
    bindEvents();
    renderCharacterCreation();
    refreshTitleContinueButton();
    startTitleScreenAnimation();
  });

})(window.DF);
