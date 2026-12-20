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
    activeModal: null, // 'inventory' | 'talents' | 'death' | null
    rafId: null,
    lastTs: 0,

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
  }

  function openModal(name) {
    closeAllModals(true);
    app.activeModal = name;
    var el = $('modal-' + name);
    if (el) el.classList.remove('hidden');
  }

  function closeAllModals(silent) {
    // If dragging an item in DayZ inventory when closing, return it cleanly!
    if (app.drag) {
      cancelDrag(true);
    }
    app.activeModal = null;
    var modals = document.querySelectorAll('.modal');
    for (var i = 0; i < modals.length; i++) {
      modals[i].classList.add('hidden');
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

  function renderCharacterCreation() {
    if (!UNLOCKED_RACES[app.selectedRace]) app.selectedRace = 'ihminen';
    if (!UNLOCKED_CLASSES[app.selectedClass]) app.selectedClass = 'soturi';

    var raceList = $('race-list');
    var classList = $('class-list');
    raceList.innerHTML = '';
    classList.innerHTML = '';

    var raceIds = Object.keys(DF.RACES);
    for (var i = 0; i < raceIds.length; i++) {
      (function (r) {
        var locked = !UNLOCKED_RACES[r.id];
        var btn = document.createElement('button');
        btn.className = 'choice-card' +
          (app.selectedRace === r.id ? ' selected' : '') +
          (locked ? ' locked-choice' : '');
        btn.disabled = locked;
        btn.innerHTML =
          '<div class="choice-head">' +
            '<div class="choice-name">' + escapeHtml(r.name) + '</div>' +
            (locked ? '<span class="lock-tag">LUKITTU</span>' : '') +
          '</div>' +
          (locked ? '' : ('<div class="choice-desc">' + escapeHtml(r.desc) + '</div>')) +
          (locked ? '' : ('<div class="choice-meta">HP ' + r.stats.maxHp + ' • Mana ' + r.stats.maxMana + ' • ' + escapeHtml(r.racialSkill.name) + '</div>'));
        if (!locked) {
          btn.onclick = function () {
            app.selectedRace = r.id;
            renderCharacterCreation();
          };
        }
        raceList.appendChild(btn);
      })(DF.RACES[raceIds[i]]);
    }

    var classIds = Object.keys(DF.CLASSES);
    for (var j = 0; j < classIds.length; j++) {
      (function (c) {
        var locked = !UNLOCKED_CLASSES[c.id];
        var btn = document.createElement('button');
        btn.className = 'choice-card' +
          (app.selectedClass === c.id ? ' selected' : '') +
          (locked ? ' locked-choice' : '');
        btn.disabled = locked;
        btn.innerHTML =
          '<div class="choice-head">' +
            '<div class="choice-name">' + escapeHtml(c.name) + '</div>' +
            (locked ? '<span class="lock-tag">LUKITTU</span>' : '') +
          '</div>' +
          (locked ? '' : ('<div class="choice-desc">' + escapeHtml(c.desc) + '</div>')) +
          (locked ? '' : ('<div class="choice-meta">Pakka: ' + escapeHtml(formatDeckSummary(c.starterDeck)) + '</div>'));
        if (!locked) {
          btn.onclick = function () {
            app.selectedClass = c.id;
            renderCharacterCreation();
          };
        }
        classList.appendChild(btn);
      })(DF.CLASSES[classIds[j]]);
    }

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

    var gearNames = [];
    if (cls.startingGear.rightHand) gearNames.push(DF.ITEMS[cls.startingGear.rightHand].name);
    if (cls.startingGear.leftHand) gearNames.push(DF.ITEMS[cls.startingGear.leftHand].name);
    if (cls.startingGear.coat) gearNames.push(DF.ITEMS[cls.startingGear.coat].name);
    if (cls.startingGear.backpack) gearNames.push(DF.ITEMS[cls.startingGear.backpack].name);

    $('create-summary').innerHTML =
      '<div class="gold-text" style="font-family:Georgia,serif;font-size:17px;">' +
        escapeHtml(race.name + ' ' + cls.name) +
      '</div>' +
      '<div class="summary-stats">' +
        '<div>HP: <strong>' + maxHp + '</strong></div>' +
        '<div>Mana: <strong>' + maxMana + '</strong></div>' +
        '<div>Stamina: <strong>' + maxStamina + '</strong></div>' +
        '<div>VOI: <strong>' + str + '</strong></div>' +
        '<div>KET: <strong>' + dex + '</strong></div>' +
        '<div>ÄLY: <strong>' + intel + '</strong></div>' +
      '</div>' +
      '<div><strong>Kyky:</strong> ' + escapeHtml(race.racialSkill.name) + '</div>' +
      '<div><strong>Varusteet:</strong> ' + escapeHtml(gearNames.join(', ')) + '</div>' +
      '<div><strong>Pakka:</strong> ' + escapeHtml(formatDeckSummary(cls.starterDeck)) + '</div>';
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
    app.state = DF.Combat.createGameState(app.selectedRace, app.selectedClass);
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
    if (p.hunger <= 20) bHtml += '<span class="buff-tag warn">NÄLKÄ!</span>';
    if (p.thirst <= 20) bHtml += '<span class="buff-tag warn">JANO!</span>';
    if (p.buffs.powerStrikeReady) bHtml += '<span class="buff-tag">Murskaava Isku valmis</span>';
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

    // Contextual prompt (stairs / chest / loot in front or under feet)
    updateContextualPrompt();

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

  function buildPlayingCardInnerHtml(cs, hotkeyNum, showDraftHint) {
    var enoughMana = app.state ? (app.state.player.mana >= cs.manaCost) : true;
    var reqOk = cs.reqStatus.ok;
    var manaCls = cs.manaCost === 0 ? 'free' : (!enoughMana && !showDraftHint ? 'no-mana' : '');
    var artUrl = DF.Textures.getCardArtDataUrl(cs.cardId);

    var reqHtml = '';
    if (cs.requires) {
      reqHtml = reqOk
        ? '<div class="sc-req ok">✓ ' + escapeHtml(cs.reqStatus.label) + '</div>'
        : '<div class="sc-req missing">✕ ' + escapeHtml(cs.reqStatus.label) + (cs.reqStatus.broken ? ' (RIKKI)' : '') + '</div>';
    } else {
      reqHtml = '<div class="sc-req any">YLEINEN</div>';
    }

    return (
      '<div class="sc-mana ' + manaCls + '" title="Manahinta">' + cs.manaCost + '</div>' +
      '<div class="sc-header">' +
        '<div class="sc-title">' + escapeHtml(cs.name) + '</div>' +
      '</div>' +
      '<div class="sc-art-frame">' +
        '<img class="sc-art" src="' + artUrl + '" alt="" />' +
        reqHtml +
      '</div>' +
      '<div class="sc-parchment">' +
        '<div class="sc-desc">' + escapeHtml(cs.desc) + '</div>' +
      '</div>' +
      '<div class="sc-footer">' +
        '<span class="sc-type">ETÄISYYS: ' + (cs.range || 0) + '</span>' +
        (showDraftHint
          ? '<span class="sc-key gold-text">VALITSE</span>'
          : '<span class="sc-key">[' + hotkeyNum + ']</span>') +
      '</div>'
    );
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
    handEl.innerHTML = '';

    if (deck.hand.length === 0) {
      handEl.innerHTML = '<div class="muted" style="padding:14px;font-size:11.5px;">Ei kortteja kädessä.</div>';
      return;
    }

    for (var i = 0; i < deck.hand.length; i++) {
      (function (cardInst, idx) {
        var cs = DF.Deck.getCardStats(st, cardInst);
        if (!cs) return;

        var enoughMana = p.mana >= cs.manaCost;
        var reqOk = cs.reqStatus.ok;
        var inRangeTarget = cs.range > 0 ? DF.Combat.findBestEnemyInRange(st, cs.range) : true;
        var playable = enoughMana && reqOk && !!inRangeTarget;

        var card = document.createElement('button');
        card.className = 'spell-card type-' + cs.type +
          (cs.upgraded ? ' upgraded' : '') +
          (!playable ? ' locked' : '');

        card.innerHTML = buildPlayingCardInnerHtml(cs, idx + 1, false);

        card.title = !reqOk
          ? ('Vaatii ehjän varusteen käteen: ' + cs.reqStatus.label + ' (avaa [I] Reppu vaihtaaksesi)')
          : (!enoughMana ? ('Ei tarpeeksi manaa (' + cs.manaCost + ')')
            : (!inRangeTarget ? ('Ei vihollista ' + cs.range + ' ruudun sisällä') : cs.desc));

        card.onclick = function () {
          tryPlayCard(cardInst.uid, null);
        };
        handEl.appendChild(card);
      })(deck.hand[i], i);
    }
  }

  function tryPlayCard(cardUid, explicitEnemy) {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var res = DF.Combat.playCard(app.state, cardUid, explicitEnemy);
    if (!res.ok) {
      refreshHud();
      return;
    }

    if (app.raycaster) {
      if (res.card.dmg > 0) {
        app.raycaster.triggerSwing('right');
        if (res.card.damageType === 'fire') {
          app.raycaster.triggerFlash('rgba(255, 110, 20, 1)', 0.28);
        } else if (res.card.damageType === 'frost') {
          app.raycaster.triggerFlash('rgba(80, 170, 255, 1)', 0.24);
        }
        for (var i = 0; i < res.events.length; i++) {
          if (res.events[i].type === 'ember_burst') {
            app.raycaster.triggerFlash('rgba(255, 110, 20, 1)', 0.34);
          }
        }
      } else if (res.card.pushToDist > 0) {
        app.raycaster.triggerSwing('both');
        app.raycaster.triggerFlash('rgba(230, 215, 170, 1)', 0.16);
      } else if (res.card.block > 0) {
        app.raycaster.triggerSwing('left');
      } else if (res.card.heal > 0) {
        app.raycaster.triggerFlash('rgba(235, 205, 110, 1)', 0.22);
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

  function applyTurnVisualFeedback(turnResult) {
    if (!turnResult || !app.raycaster) return;
    if (turnResult.playerDamaged > 0) {
      app.raycaster.triggerFlash('rgba(190, 20, 20, 1)', 0.45);
    }
  }

  // ===================== MOVEMENT & INTERACTION =====================
  function doMove(mode) {
    if (!app.state || app.state.player.dead || app.activeModal) return;
    var p = app.state.player;
    var dir = DF.DIRS[p.dir];

    if (mode === 'turnL') {
      p.dir = (p.dir + 3) % 4;
      refreshHud();
      return;
    }
    if (mode === 'turnR') {
      p.dir = (p.dir + 1) % 4;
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
    if (res.blockedBy === 'enemy' && res.enemy) {
      return;
    }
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
      DF.Combat.addLog(app.state, res.msg, 'info');
    } else {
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
      DF.Combat.addLog(st, 'Mene lähemmäs portaita laskeutuaksesi!', 'info');
      refreshHud();
      return;
    }
    var res = DF.Combat.descendStairs(st);
    if (res.ok && app.raycaster) {
      app.raycaster.snapCamera(st.player);
      app.raycaster.triggerFlash('rgba(0, 0, 0, 1)', 0.72);
    }
    refreshHud();
  }

  function openChestLoot(chest) {
    var st = app.state;
    var dist = DF.Dungeon.tileDist(st.player.x, st.player.y, chest.x, chest.y);
    if (dist > 2) {
      DF.Combat.addLog(st, 'Arkku on liian kaukana. Kävele lähemmäs!', 'info');
      refreshHud();
      return;
    }
    if (!chest.opened) {
      chest.opened = true;
      DF.Combat.addLog(st, 'Avaat raskaan arkun (' + chest.items.length + ' esinettä sisällä).', 'loot');
    }
    openInventoryModal({ type: 'chest', ref: chest });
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
  function openInventoryModal(lootSource) {
    if (!app.state || app.state.player.dead) return;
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
        }
      }
    } else {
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
                DF.Inventory.useConsumable(app.state, it.uid);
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
            DF.Combat.addLog(app.state, 'Repussa ei ole tilaa esineelle ' + it.name + '!', 'danger');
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
            DF.Combat.addLog(app.state, 'Poimit mukaan: ' + it.name + '.', 'loot');
            refreshHud();
            renderInventoryModal();
          } else {
            DF.Combat.addLog(app.state, 'Ei mahdu! Järjestä DayZ-reppuasi tai pudota jotain (' + it.w + '×' + it.h + ').', 'danger');
            refreshHud();
          }
        }, true);

        listEl.appendChild(card);
      })(src.ref.items[i], i);
    }
  }

  // ===================== DECK VIEWER MODAL =====================
  function openTalentsModal() {
    if (!app.state || app.state.player.dead) return;
    renderTalentsModal();
    openModal('talents');
  }

  function renderTalentsModal() {
    var st = app.state;
    var deck = st.deck;

    $('talents-points').textContent = (deck && deck.master) ? deck.master.length : 0;
    var body = $('talents-body');
    body.innerHTML = '';

    if (!deck || !deck.master) return;

    for (var i = 0; i < deck.master.length; i++) {
      (function (cardInst, idx) {
        var cs = DF.Deck.getCardStats(st, cardInst);
        if (!cs) return;
        var box = document.createElement('div');
        box.className = 'deck-card-box';

        var cardEl = document.createElement('div');
        cardEl.className = 'spell-card viewer-card type-' + cs.type;
        cardEl.innerHTML = buildPlayingCardInnerHtml(cs, idx + 1, false);
        box.appendChild(cardEl);

        body.appendChild(box);
      })(deck.master[i], i);
    }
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
          DF.Combat.pickDraftCard(st, cardId);
          closeAllModals();
        };
        row.appendChild(card);
      })(picks[i]);
    }

    openModal('draft');
  }

  // ===================== DEATH MODAL =====================
  function showDeathModal() {
    var st = app.state;
    var p = st.player;
    var magic = DF.Inventory.getMagicSummary(st.inventory);
    $('death-reason').textContent = p.deathReason || 'Pimeys nielaisi sinut.';
    $('death-stats').innerHTML =
      '<div>Hahmo: <strong>' + escapeHtml(p.raceName + ' ' + p.className) + '</strong></div>' +
      '<div>Kerros: <strong>' + st.dungeon.depth + '</strong></div>' +
      '<div>Taso: <strong>' + p.level + '</strong></div>' +
      '<div>Kaadetut örkit: <strong>' + p.kills + '</strong></div>' +
      '<div>Selvityt vuorot: <strong>' + p.turns + '</strong></div>' +
      '<div>Taikaesineitä: <strong>' + magic.totalRelics + '</strong></div>';
    openModal('death');
  }

  // ===================== EVENT BINDING =====================
  function bindEvents() {
    $('btn-start-game').onclick = startNewRun;
    $('btn-open-inv').onclick = function () { openInventoryModal(); };
    $('btn-open-talents').onclick = openTalentsModal;
    $('btn-racial').onclick = triggerRacialSkill;
    $('btn-end-turn').onclick = doEndTurn;
    $('btn-draft-skip').onclick = function () {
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
      closeAllModals(true);
      app.state = null;
      showScreen('screen-create');
      renderCharacterCreation();
    };

    // Keyboard controls
    window.addEventListener('keydown', function (e) {
      if (!app.state) return;
      var k = e.key.toLowerCase();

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
      else if (k >= '1' && k <= '8') {
        var idx = parseInt(k, 10) - 1;
        if (app.state.deck && app.state.deck.hand[idx]) {
          e.preventDefault();
          tryPlayCard(app.state.deck.hand[idx].uid, null);
        }
      }
    });
  }

  // Boot
  window.addEventListener('resize', fitCanvas);
  window.addEventListener('DOMContentLoaded', function () {
    DF.Textures.init();
    bindEvents();
    renderCharacterCreation();
  });

})(window.DF);
