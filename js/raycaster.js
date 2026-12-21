// Retro 1996 Daggerfall-style HTML5 Canvas software raycaster with z-buffered sprites,
// torchlight distance shading, hitbox picking, and animated first-person hands.
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var DEFAULT_W = 288;
  var DEFAULT_H = 180;
  var FOV_SCALE = 0.66;

  // 4x4 Bayer ordered dithering matrix (values -0.5 .. +0.5) for gritty 90s DOS darkness
  var BAYER4 = [
    -0.46875,  0.03125, -0.34375,  0.15625,
     0.28125, -0.21875,  0.40625, -0.09375,
    -0.28125,  0.21875, -0.40625,  0.09375,
     0.46875, -0.03125,  0.34375, -0.15625
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // Shortest signed angular difference in (-PI, PI]
  function angleDelta(from, to) {
    var d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function getDirInfo(dir) {
    var dirs = DF.DIRS || [
      { dx: 0, dy: -1, angle: -Math.PI / 2, name: 'Pohjoinen' },
      { dx: 1, dy: 0, angle: 0, name: 'Itä' },
      { dx: 0, dy: 1, angle: Math.PI / 2, name: 'Etelä' },
      { dx: -1, dy: 0, angle: Math.PI, name: 'Länsi' }
    ];
    var idx = ((dir | 0) % dirs.length + dirs.length) % dirs.length;
    return dirs[idx];
  }

  function getItemDefId(item) {
    if (!item) return null;
    if (typeof item === 'string') return item;
    return item.defId || item.itemId || item.id || null;
  }

  function getItemDef(item) {
    if (!item) return null;
    var defId = getItemDefId(item);
    if (defId && DF.ITEMS && DF.ITEMS[defId]) return DF.ITEMS[defId];
    return typeof item === 'object' ? item : null;
  }

  function isLitTorch(item) {
    if (!item) return false;
    var defId = getItemDefId(item);
    var def = getItemDef(item);
    var isTorch = defId === 'torch' || (def && def.icon === 'torch');
    if (!isTorch) return false;
    if (typeof item === 'object' && item.durability !== undefined && item.durability <= 0) {
      return false;
    }
    return true;
  }

  // Recursively check inventory containers for a relic id (cycle-safe)
  function inventoryHasItem(root, targetDefId, targetRelicId) {
    if (!root || typeof root !== 'object') return false;
    var seen = [];
    var stack = [root];
    while (stack.length > 0) {
      var node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (seen.indexOf(node) !== -1) continue;
      seen.push(node);

      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          var el = node[i];
          if (typeof el === 'string') {
            if (el === targetDefId || el === targetRelicId) return true;
          } else if (el && typeof el === 'object') {
            stack.push(el);
          }
        }
        continue;
      }

      var id = node.defId || node.itemId || node.id;
      if (id === targetDefId || node.relicId === targetRelicId) return true;

      var keys = Object.keys(node);
      for (var k = 0; k < keys.length; k++) {
        var val = node[keys[k]];
        if (val && typeof val === 'object') {
          stack.push(val);
        } else if (typeof val === 'string' && (val === targetDefId || val === targetRelicId)) {
          return true;
        }
      }
    }
    return false;
  }

  function computeLighting(state, time) {
    var inv = (state && state.inventory) || {};
    var player = (state && state.player) || {};
    var hasTorch = isLitTorch(inv.leftHand) || isLitTorch(inv.rightHand);

    var hasEmberEye = false;
    if (state) {
      if (state.relicCounts && state.relicCounts.ember_eye > 0) hasEmberEye = true;
      else if (player.relicCounts && player.relicCounts.ember_eye > 0) hasEmberEye = true;
      else if (state.relics && (state.relics.ember_eye > 0 || state.relics.relic_ember_eye > 0)) hasEmberEye = true;
      else if (inv && inventoryHasItem(inv, 'relic_ember_eye', 'ember_eye')) hasEmberEye = true;
    }

    var hasLightBuff =
      (player.lightBuffTurns && player.lightBuffTurns > 0) ||
      (state && state.lightBuffTurns && state.lightBuffTurns > 0);

    var radius = 2.35;
    if (hasTorch) radius = 5.6;
    else if (hasEmberEye || hasLightBuff) radius = 4.9;

    // Subtle organic fire flicker
    var flicker = 1.0;
    if (hasTorch) {
      flicker =
        1.0 +
        Math.sin(time * 7.4) * 0.045 +
        Math.sin(time * 16.9) * 0.028 +
        Math.sin(time * 31.3) * 0.016;
    } else if (hasEmberEye) {
      flicker = 1.0 + Math.sin(time * 5.2) * 0.035 + Math.sin(time * 13.7) * 0.02;
    } else if (hasLightBuff) {
      flicker = 1.0 + Math.sin(time * 3.8) * 0.025;
    }

    // Grim dark-fantasy light color tint (R, G, B multipliers)
    var lr = 0.58;
    var lg = 0.62;
    var lb = 0.74;
    if (hasTorch) {
      lr = 1.08;
      lg = 0.74;
      lb = 0.42;
    } else if (hasEmberEye) {
      lr = 1.06;
      lg = 0.64;
      lb = 0.36;
    } else if (hasLightBuff) {
      lr = 0.86;
      lg = 0.90;
      lb = 1.04;
    }

    return {
      radius: radius * flicker,
      baseRadius: radius,
      hasTorch: hasTorch,
      hasEmberEye: hasEmberEye,
      hasLightBuff: hasLightBuff,
      flicker: flicker,
      r: lr,
      g: lg,
      b: lb
    };
  }

  // Steep oppressive horror falloff fading sharply into pitch-black abyss
  function computeShade(dist, radius) {
    if (dist >= radius) return 0;
    var t = 1 - dist / radius;
    return t * t * (0.24 + 0.72 * t) * 0.84;
  }

  function extractWounds(wounds) {
    var list = [];
    if (!wounds) return list;
    if (Array.isArray(wounds)) {
      for (var i = 0; i < wounds.length; i++) {
        if (wounds[i]) list.push(String(wounds[i]));
      }
    } else if (typeof wounds === 'object') {
      var keys = Object.keys(wounds);
      for (var k = 0; k < keys.length; k++) {
        var val = wounds[keys[k]];
        if (val && val !== 0) list.push(keys[k]);
      }
    }
    return list;
  }

  function woundColor(woundId) {
    switch (woundId) {
      case 'stunned': return '#ffe04a';
      case 'bleeding': return '#e62626';
      case 'crippled_arms': return '#ff9428';
      case 'crippled_legs': return '#54c8ff';
      case 'burning': return '#ff521c';
      default: return '#d4a6ff';
    }
  }

  function createVignetteCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var vctx = c.getContext('2d');
    var img = vctx.createImageData(w, h);
    var d = img.data;
    var bayer4 = [
      [ 0,  8,  2, 10],
      [12,  4, 14,  6],
      [ 3, 11,  1,  9],
      [15,  7, 13,  5]
    ];
    for (var y = 0; y < h; y++) {
      var ny = (y - h * 0.48) / (h * 0.56);
      var brow = bayer4[y & 3];
      for (var x = 0; x < w; x++) {
        var nx = (x - w * 0.5) / (w * 0.56);
        var dist = Math.hypot(nx, ny);
        var t = Math.max(0, Math.min(1, (dist - 0.52) / 0.72));
        var b = (brow[x & 3] + 0.5) / 16;
        var a = 0;
        if (t > 0.04) {
          // Stepped Bayer-dithered dark vignette (pure crisp pixels!)
          var level = Math.floor(t * 4 + (b - 0.5));
          if (level >= 3) a = 225;
          else if (level === 2) a = 155;
          else if (level === 1) a = 80;
        }
        var idx = (y * w + x) * 4;
        d[idx] = 0;
        d[idx + 1] = 0;
        d[idx + 2] = 0;
        d[idx + 3] = a;
      }
    }
    vctx.putImageData(img, 0, 0);
    return c;
  }

  // =========================================================================
  // RAYCASTER INSTANCE CONSTRUCTOR
  // =========================================================================

  function createRaycaster(canvas, options) {
    if (!canvas) throw new Error('DF.Raycaster.create requires a canvas element');
    if (DF.Textures && !DF.Textures.initialized) {
      DF.Textures.init();
    }

    var opts = options || {};
    var width = opts.width || DEFAULT_W;
    var height = opts.height || DEFAULT_H;

    canvas.width = width;
    canvas.height = height;
    canvas.style.imageRendering = 'pixelated';

    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    var frameImg = ctx.createImageData(width, height);
    var frameData = frameImg.data;
    var zBuffer = new Float32Array(width);
    var vignetteCanvas = createVignetteCanvas(width, height);

    var rc = {
      canvas: canvas,
      ctx: ctx,
      width: width,
      height: height,

      // Smooth camera & animation state
      visX: 1.5,
      visY: 1.5,
      visAngle: -Math.PI / 2,
      bobPhase: 0,
      bobAmount: 0,
      leftSwing: 0,
      rightSwing: 0,
      flashColor: '#ff2222',
      flashAlpha: 0,
      shakeTime: 0,
      shakeIntensity: 0,
      time: 0,

      // Picking & hover state
      hitboxes: [],
      hoveredTarget: null,
      hoverMeta: null,

      _cameraInitialized: false,
      _enemyVisPos: {},
      _lastDungeonRef: null
    };

    rc.snapCamera = function (player) {
      if (!player) return;
      var dirInfo = getDirInfo(player.dir);
      rc.visX = (player.x || 0) + 0.5;
      rc.visY = (player.y || 0) + 0.5;
      rc.visAngle = dirInfo.angle;
      rc.bobPhase = 0;
      rc.bobAmount = 0;
      rc._cameraInitialized = true;
    };

    rc.triggerSwing = function (hand) {
      if (hand === 'left') {
        rc.leftSwing = 1.0;
      } else if (hand === 'both') {
        rc.leftSwing = 1.0;
        rc.rightSwing = 1.0;
      } else {
        rc.rightSwing = 1.0;
      }
    };

    rc.triggerFlash = function (color, alpha) {
      rc.flashColor = color || '#cc1c1c';
      rc.flashAlpha = alpha !== undefined ? clamp(alpha, 0, 0.9) : 0.45;
      rc.shakeTime = 0.22;
      rc.shakeIntensity = 5.0;
    };

    rc.setHoveredTarget = function (target, meta) {
      rc.hoveredTarget = target || null;
      rc.hoverMeta = meta || null;
    };

    // Hit-test using CSS canvas-relative coordinates (e.g. e.clientX - rect.left, e.clientY - rect.top)
    rc.pickAt = function (canvasX, canvasY) {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      var scaleX = rect && rect.width > 0 ? width / rect.width : 1;
      var scaleY = rect && rect.height > 0 ? height / rect.height : 1;
      var ix = canvasX * scaleX;
      var iy = canvasY * scaleY;
      return rc.pickAtInternal(ix, iy);
    };

    function detectBodyPart(hb, ix, iy) {
      var relX = clamp((ix - hb.screenX) / Math.max(1, hb.width), 0, 1);
      var relY = clamp((iy - hb.screenY) / Math.max(1, hb.height), 0, 1);
      if (relY < 0.28) return 'head';
      if (relY >= 0.66) return 'legs';
      if (relX < 0.28 || relX > 0.72) return 'arms';
      return 'torso';
    }

    // Hit-test directly in internal canvas pixel space
    rc.pickAtInternal = function (ix, iy) {
      var best = null;
      for (var i = 0; i < rc.hitboxes.length; i++) {
        var hb = rc.hitboxes[i];
        // Tiny forgiveness padding for small/distant sprites
        var pad = hb.width < 26 ? 4 : 2;
        if (
          ix >= hb.screenX - pad &&
          ix <= hb.screenX + hb.width + pad &&
          iy >= hb.screenY - pad &&
          iy <= hb.screenY + hb.height + pad
        ) {
          if (!best || hb.dist < best.dist) {
            best = hb;
          }
        }
      }
      if (!best) return null;
      if (best.type === 'enemy') {
        return {
          type: best.type,
          id: best.id,
          ref: best.ref,
          dist: best.dist,
          screenX: best.screenX,
          screenY: best.screenY,
          width: best.width,
          height: best.height,
          bodyPart: detectBodyPart(best, ix, iy)
        };
      }
      return best;
    };

    // Draw animated flickering flame over held torch
    function drawTorchFlame(cx, cy, time, scale) {
      var s = scale || 1;
      var flick = Math.sin(time * 18.5) * 2.2 + Math.cos(time * 29.1) * 1.4;
      var stretch = 1.0 + Math.sin(time * 14.3) * 0.16;

      // Stepped pixel-art warm glow halo (zero smooth gradient!)
      ctx.save();
      var hx = Math.round(cx);
      var hy = Math.round(cy - 6 * s);
      ctx.fillStyle = 'rgba(255, 95, 16, 0.14)';
      ctx.fillRect(Math.round(hx - 28 * s), Math.round(hy - 26 * s), Math.round(56 * s), Math.round(52 * s));
      ctx.fillStyle = 'rgba(255, 135, 32, 0.20)';
      ctx.fillRect(Math.round(hx - 18 * s), Math.round(hy - 18 * s), Math.round(36 * s), Math.round(34 * s));
      ctx.fillStyle = 'rgba(255, 200, 88, 0.28)';
      ctx.fillRect(Math.round(hx - 10 * s), Math.round(hy - 10 * s), Math.round(20 * s), Math.round(18 * s));

      // Pixel-stepped outer crimson-orange flame tongue
      ctx.fillStyle = '#e03e0d';
      ctx.fillRect(Math.round(cx - 8 * s), Math.round(cy - 8 * s * stretch), Math.round(16 * s), Math.round(12 * s * stretch));
      ctx.fillRect(Math.round(cx - 5 * s + flick * 0.4), Math.round(cy - 17 * s * stretch), Math.round(10 * s), Math.round(10 * s * stretch));
      ctx.fillRect(Math.round(cx - 2 * s + flick * 0.9), Math.round(cy - 24 * s * stretch), Math.round(5 * s), Math.round(8 * s * stretch));

      // Mid golden-amber core
      ctx.fillStyle = '#ffa21c';
      ctx.fillRect(Math.round(cx - 5 * s), Math.round(cy - 6 * s * stretch), Math.round(10 * s), Math.round(9 * s * stretch));
      ctx.fillRect(Math.round(cx - 3 * s + flick * 0.5), Math.round(cy - 14 * s * stretch), Math.round(6 * s), Math.round(9 * s * stretch));

      // Bright white-yellow heart
      ctx.fillStyle = '#fff2a6';
      ctx.fillRect(Math.round(cx - 3 * s), Math.round(cy - 4 * s), Math.round(6 * s), Math.round(5 * s));
      ctx.fillRect(Math.round(cx - 1.5 * s + flick * 0.3), Math.round(cy - 9 * s * stretch), Math.round(3 * s), Math.round(6 * s));

      // Rising pixel embers
      for (var e = 0; e < 4; e++) {
        var phase = (time * 1.9 + e * 0.27) % 1;
        var ex = cx + Math.sin(time * 5 + e * 2.1) * 9 * s;
        var ey = cy - (12 + phase * 34) * s;
        var ea = 1 - phase;
        ctx.fillStyle = e % 2 === 0 ? 'rgba(255,210,80,' + ea.toFixed(2) + ')' : 'rgba(255,115,30,' + ea.toFixed(2) + ')';
        ctx.fillRect(Math.round(ex), Math.round(ey), 2, 2);
      }
      ctx.restore();
    }

    // Draw subtle arcane sparks for mage bare hand or staff crystal
    function drawArcaneSparks(cx, cy, time, isFire) {
      ctx.save();
      var r = isFire ? 255 : 90;
      var g = isFire ? 130 : 210;
      var b = isFire ? 40 : 255;
      var pulse = 0.55 + 0.35 * Math.sin(time * 6.2);
      var ax = Math.round(cx);
      var ay = Math.round(cy);
      ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.16 * pulse).toFixed(2) + ')';
      ctx.fillRect(ax - 16, ay - 16, 32, 32);
      ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.30 * pulse).toFixed(2) + ')';
      ctx.fillRect(ax - 9, ay - 9, 18, 18);

      for (var i = 0; i < 5; i++) {
        var ang = time * 3.4 + i * 1.256;
        var rad = 7 + Math.sin(time * 5 + i) * 4;
        var sx = cx + Math.cos(ang) * rad;
        var sy = cy + Math.sin(ang) * rad * 0.7;
        ctx.fillStyle = i % 2 === 0 ? '#dff6ff' : 'rgb(' + r + ',' + g + ',' + b + ')';
        ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      }
      ctx.restore();
    }

    function drawFirstPersonHand(side, item, swingVal, bobX, bobY, light, state) {
      // side: 'left' | 'right'
      var isLeft = side === 'left';
      var def = getItemDef(item);
      var icon = def && def.icon ? def.icon : null;
      var vmKey = icon && DF.Textures.viewmodels[icon] ? icon : 'bare';
      var vm = DF.Textures.viewmodels[vmKey] || DF.Textures.viewmodels.bare;
      if (!vm) return;

      // Swing arc (punchy thrust/slash), scaled cleanly to internal resolution
      var resScale = height / 300;
      var sEase = Math.sin(swingVal * Math.PI);
      var swingX = (isLeft ? 1 : -1) * sEase * 36 * resScale;
      var swingY = (-sEase * 24 + (swingVal > 0 ? Math.sin(swingVal * Math.PI * 2) * 8 : 0)) * resScale;
      var swingRot = (isLeft ? 1 : -1) * sEase * 0.38;

      var isShield = vmKey === 'shield_wood' || vmKey === 'shield_iron';
      var isTorch = vmKey === 'torch';
      var isTwoHanded = def && def.hands === 2;
      var scale = (isTwoHanded ? 1.52 : isShield ? 1.38 : 1.32) * resScale;
      var drawW = Math.round(vm.width * scale);
      var drawH = Math.round(vm.height * scale);

      var baseX = isLeft
        ? Math.round(width * 0.16 - drawW * 0.45)
        : Math.round(width * 0.84 - drawW * 0.55);
      var baseY = Math.round(height - drawH + (isShield ? 18 : 14) * resScale);

      // Subtle idle breathing + walk bob
      var idleY = Math.sin(rc.time * 2.2 + (isLeft ? 0 : 1.1)) * 2.0 * resScale;
      var x = baseX + bobX * resScale * (isLeft ? -1 : 1) + swingX;
      var y = baseY + Math.abs(bobY * resScale) + idleY + swingY;

      // Mirror logic: shields are drawn for left hand; weapons/bare are drawn for right hand
      var flipX = isShield ? !isLeft : isLeft;

      ctx.save();
      var pivX = x + drawW * 0.5;
      var pivY = y + drawH * 0.78;
      ctx.translate(pivX, pivY);
      ctx.rotate(swingRot);
      if (flipX) ctx.scale(-1, 1);

      // Grim ambient dim when in pitch darkness without torch
      if (!light.hasTorch && !light.hasEmberEye && !light.hasLightBuff) {
        ctx.filter = 'brightness(0.42) contrast(1.18)';
      } else if (light.hasTorch) {
        ctx.filter = 'brightness(0.88) sepia(0.24) contrast(1.14)';
      } else {
        ctx.filter = 'brightness(0.75) contrast(1.12)';
      }

      ctx.drawImage(vm, -drawW * 0.5, -drawH * 0.78, drawW, drawH);
      ctx.filter = 'none';
      ctx.restore();

      // Dynamic overlays on top of hand
      if (isTorch && isLitTorch(item)) {
        // Torch head position in screen coords
        var tx = x + drawW * (flipX ? 0.54 : 0.46);
        var ty = y + drawH * 0.25;
        drawTorchFlame(tx, ty, rc.time, scale * 0.78);
      } else if (vmKey === 'staff') {
        var stx = x + drawW * (flipX ? 0.75 : 0.25);
        var sty = y + drawH * 0.16;
        drawArcaneSparks(stx, sty, rc.time, false);
      } else if (vmKey === 'bare' && state && state.player && state.player.classId === 'maagi') {
        var mx = x + drawW * 0.5;
        var my = y + drawH * 0.56;
        drawArcaneSparks(mx, my, rc.time, state.activeSpell === 'fireball');
      }
    }

    function drawHoverBrackets(hb) {
      if (!hb) return;
      var x = Math.max(2, Math.floor(hb.screenX - 4));
      var y = Math.max(2, Math.floor(hb.screenY - 4));
      var w = Math.min(width - x - 2, Math.ceil(hb.width + 8));
      var h = Math.min(height - y - 2, Math.ceil(hb.height + 8));
      var corner = Math.max(6, Math.min(14, Math.floor(Math.min(w, h) * 0.25)));

      var color = hb.type === 'enemy' ? '#ff6242' : hb.type === 'stairs' ? '#70d0ff' : '#ffd25a';
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 3;
      drawCornerLines(x, y, w, h, corner);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      drawCornerLines(x, y, w, h, corner);

      // Crisp small hover label above box (Slay-the-Spire style, no body-part aiming)
      var meta = rc.hoverMeta;
      var label = '';
      if (hb.type === 'enemy' && hb.ref) {
        var blkTxt = hb.ref.block > 0 ? (' 🛡' + hb.ref.block) : '';
        label = (meta && meta.label)
          ? meta.label
          : ((hb.ref.name || 'Örkki') + ' [' + Math.max(0, hb.ref.hp | 0) + '/' + (hb.ref.maxHp | 0) + blkTxt + ']');
      } else if (hb.type === 'chest') {
        label = hb.ref && hb.ref.opened ? 'Avattu arkku' : 'Arkku';
      } else if (hb.type === 'loot') {
        label = 'Saalis (' + (hb.ref && hb.ref.items ? hb.ref.items.length : 0) + ')';
      } else if (hb.type === 'stairs') {
        label = 'Portaat alas';
      }

      if (label) {
        ctx.font = '9px "MedievalSharp", monospace';
        var tw = Math.ceil(ctx.measureText(label).width);
        var lx = clamp(Math.floor(x + w * 0.5 - tw * 0.5 - 3), 2, width - tw - 10);
        var ly = y > 15 ? y - 14 : y + h + 3;
        ctx.fillStyle = 'rgba(8, 6, 6, 0.88)';
        ctx.fillRect(lx, ly, tw + 6, 12);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, ly + 0.5, tw + 5, 11);
        ctx.fillStyle = '#f5ecd8';
        ctx.fillText(label, lx + 3, ly + 9);
      }
      ctx.restore();
    }

    function drawCornerLines(x, y, w, h, c) {
      ctx.beginPath();
      // Top-left
      ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
      // Top-right
      ctx.moveTo(x + w - c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + c);
      // Bottom-left
      ctx.moveTo(x, y + h - c); ctx.lineTo(x, y + h); ctx.lineTo(x + c, y + h);
      // Bottom-right
      ctx.moveTo(x + w - c, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - c);
      ctx.stroke();
    }

    function drawEnemyOverheadHUD(info) {
      var enemy = info.ref;
      if (!enemy) return;
      var maxHp = Math.max(1, enemy.maxHp || 1);
      var hp = clamp(enemy.hp || 0, 0, maxHp);
      var wounds = extractWounds(enemy.wounds);

      // Show intent & HP bar whenever enemy is visible within 6 tiles, damaged, or hovered
      if (hp >= maxHp && wounds.length === 0 && info.dist > 5.8 && !info.isHovered && !enemy.alerted) {
        return;
      }

      var barW = clamp(Math.round(info.spriteWidth * 0.62), 28, 66);
      var barH = 5;
      var bx = clamp(Math.round(info.centerX - barW * 0.5), 4, width - barW - 4);
      var by = clamp(Math.round(info.topY - 9), 15, height - 20);

      // Telegraphed Slay-the-Spire Intent badge directly above HP bar!
      if (enemy.intent && enemy.intent.label && info.dist <= 6.2) {
        var intentTxt = enemy.intent.label + (enemy.block > 0 ? (' [🛡' + enemy.block + ']') : '');
        ctx.font = '9px "MedievalSharp", monospace';
        var itw = Math.ceil(ctx.measureText(intentTxt).width);
        var ix = clamp(Math.round(info.centerX - itw * 0.5 - 3), 2, width - itw - 8);
        var iy = Math.max(2, by - 13);
        var iCol = enemy.intent.type === 'defend' ? '#5ea4e6'
          : (enemy.intent.type === 'stunned' ? '#f2d65c'
            : (enemy.intent.type === 'heavy' ? '#ff4433' : '#eb8634'));
        ctx.fillStyle = 'rgba(6, 5, 5, 0.88)';
        ctx.fillRect(ix, iy, itw + 6, 11);
        ctx.strokeStyle = iCol;
        ctx.lineWidth = 1;
        ctx.strokeRect(ix + 0.5, iy + 0.5, itw + 5, 10);
        ctx.fillStyle = iCol;
        ctx.fillText(intentTxt, ix + 3, iy + 8.5);
      }

      // Dark backing & border
      ctx.fillStyle = 'rgba(8, 6, 6, 0.85)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = '#3a1414';
      ctx.fillRect(bx, by, barW, barH);

      var fillW = Math.round((hp / maxHp) * barW);
      ctx.fillStyle = hp / maxHp > 0.4 ? '#c92626' : '#ff4422';
      ctx.fillRect(bx, by, fillW, barH);
      ctx.fillStyle = 'rgba(255, 200, 180, 0.32)';
      ctx.fillRect(bx, by, fillW, 1);

      // Wound pips directly below bar
      if (wounds.length > 0) {
        var pipSize = 4;
        var gap = 2;
        var totalW = wounds.length * (pipSize + gap) - gap;
        var pxStart = Math.round(info.centerX - totalW * 0.5);
        var py = by + barH + 2;
        for (var w = 0; w < wounds.length; w++) {
          var pxx = pxStart + w * (pipSize + gap);
          ctx.fillStyle = '#080606';
          ctx.fillRect(pxx - 1, py - 1, pipSize + 2, pipSize + 2);
          ctx.fillStyle = woundColor(wounds[w]);
          ctx.fillRect(pxx, py, pipSize, pipSize);
        }
      }
    }

    // =========================================================================
    // MAIN RENDER LOOP
    // =========================================================================

    rc.render = function (state, dt) {
      if (!DF.Textures.initialized) DF.Textures.init();

      var delta = typeof dt === 'number' && isFinite(dt) ? clamp(dt, 0, 0.1) : 0.016;
      rc.time += delta;

      if (!state || !state.player || !state.dungeon || !state.dungeon.grid) {
        ctx.fillStyle = '#070608';
        ctx.fillRect(0, 0, width, height);
        rc.hitboxes = [];
        return;
      }

      var player = state.player;
      var dungeon = state.dungeon;
      var grid = dungeon.grid;
      var mapH = grid.length;
      var mapW = mapH > 0 ? grid[0].length : 0;

      // Reset enemy interpolation map if dungeon floor changed
      if (rc._lastDungeonRef !== dungeon) {
        rc._enemyVisPos = {};
        rc._lastDungeonRef = dungeon;
      }

      // Smooth camera interpolation
      var targetX = (player.x || 0) + 0.5;
      var targetY = (player.y || 0) + 0.5;
      var targetAngle = getDirInfo(player.dir).angle;

      var distMove = Math.hypot(targetX - rc.visX, targetY - rc.visY);
      if (!rc._cameraInitialized || distMove > 2.6) {
        rc.snapCamera(player);
        distMove = 0;
      } else {
        var moveFactor = 1 - Math.exp(-15 * delta);
        var rotFactor = 1 - Math.exp(-17 * delta);
        rc.visX += (targetX - rc.visX) * moveFactor;
        rc.visY += (targetY - rc.visY) * moveFactor;
        var aDiff = angleDelta(rc.visAngle, targetAngle);
        rc.visAngle += aDiff * rotFactor;

        if (Math.abs(targetX - rc.visX) < 0.002) rc.visX = targetX;
        if (Math.abs(targetY - rc.visY) < 0.002) rc.visY = targetY;
        if (Math.abs(aDiff) < 0.002) rc.visAngle = targetAngle;

        if (distMove > 0.025) {
          rc.bobPhase += delta * 14.5;
          rc.bobAmount = Math.min(1, rc.bobAmount + delta * 9);
        } else {
          rc.bobAmount = Math.max(0, rc.bobAmount - delta * 8);
        }
      }

      // Update animation timers
      if (rc.leftSwing > 0) rc.leftSwing = Math.max(0, rc.leftSwing - delta / 0.27);
      if (rc.rightSwing > 0) rc.rightSwing = Math.max(0, rc.rightSwing - delta / 0.27);
      if (rc.flashAlpha > 0) rc.flashAlpha = Math.max(0, rc.flashAlpha - delta * 1.75);
      if (rc.shakeTime > 0) rc.shakeTime = Math.max(0, rc.shakeTime - delta);

      // Camera shake & walk bob offsets
      var shakeX = 0;
      var shakeY = 0;
      if (rc.shakeTime > 0) {
        var mag = (rc.shakeTime / 0.22) * (rc.shakeIntensity || 4);
        shakeX = Math.sin(rc.time * 73) * mag;
        shakeY = Math.cos(rc.time * 91) * mag;
      }
      var camBobY = Math.sin(rc.bobPhase * 2) * 3.2 * rc.bobAmount;
      var handBobX = Math.cos(rc.bobPhase) * 6.0 * rc.bobAmount;
      var handBobY = Math.sin(rc.bobPhase * 2) * 5.0 * rc.bobAmount;

      var horizon = Math.floor(height * 0.5 + camBobY + shakeY);

      // Camera basis vectors (screen-Y-down: North=(0,-1), Right=East=(1,0))
      var dirX = Math.cos(rc.visAngle);
      var dirY = Math.sin(rc.visAngle);
      var planeX = -dirY * FOV_SCALE;
      var planeY = dirX * FOV_SCALE;

      // Compute dynamic torch / relic / spell lighting
      var light = computeLighting(state, rc.time);
      var lightR = light.r;
      var lightG = light.g;
      var lightB = light.b;
      var lightRad = light.radius;

      // Cached texture pixel buffers
      var walls = DF.Textures.walls;
      var wallPix = [];
      for (var wi = 0; wi < walls.length; wi++) {
        wallPix.push(DF.Textures.getPixels(walls[wi]));
      }
      var floorPix = DF.Textures.getPixels(DF.Textures.floor);
      var ceilPix = DF.Textures.getPixels(DF.Textures.ceiling);

      // Precompute active wall torch light pools for this frame
      var rawWallTorches = dungeon.wallTorches || [];
      var activeTorches = [];
      for (var wt0 = 0; wt0 < rawWallTorches.length; wt0++) {
        var wtObj = rawWallTorches[wt0];
        var dpx = wtObj.x - rc.visX;
        var dpy = wtObj.y - rc.visY;
        // Skip torches far beyond render horizon
        if (dpx * dpx + dpy * dpy > 169) continue;
        var ph = wtObj.phase || 0;
        var tf = 1.0 + Math.sin(rc.time * 8.2 + ph) * 0.06 + Math.cos(rc.time * 19.3 + ph * 1.7) * 0.035;
        var tr = 3.6 * tf;
        activeTorches.push({
          x: wtObj.x,
          y: wtObj.y,
          rad: tr,
          radSq: tr * tr,
          invRad: 1 / tr,
          flicker: tf
        });
      }
      var numActiveTorches = activeTorches.length;

      function sampleWallTorchLight(wx, wy) {
        var boost = 0;
        for (var ti = 0; ti < numActiveTorches; ti++) {
          var at = activeTorches[ti];
          var dtx = wx - at.x;
          var dty = wy - at.y;
          var dSq = dtx * dtx + dty * dty;
          if (dSq < at.radSq) {
            var nt = 1 - Math.sqrt(dSq) * at.invRad;
            boost += nt * nt * 0.78 * at.flicker;
          }
        }
        return boost > 1.05 ? 1.05 : boost;
      }

      // =====================================================================
      // 1. FLOOR & CEILING TEXTURED CASTING WITH TORCHLIGHT POOL
      // =====================================================================
      var rayDirX0 = dirX - planeX;
      var rayDirY0 = dirY - planeY;
      var rayDirX1 = dirX + planeX;
      var rayDirY1 = dirY + planeY;
      var halfH = height * 0.5;
      var invW = 1 / width;

      for (var y = 0; y < height; y++) {
        var rowOffset = y * width * 4;
        var p = y - horizon;
        if (p === 0) {
          for (var x0 = 0; x0 < width; x0++) {
            var idx0 = rowOffset + x0 * 4;
            frameData[idx0] = 3;
            frameData[idx0 + 1] = 3;
            frameData[idx0 + 2] = 4;
            frameData[idx0 + 3] = 255;
          }
          continue;
        }

        var isFloor = p > 0;
        var absP = isFloor ? p : -p;
        var rowDist = halfH / absP;
        var shade = computeShade(rowDist, lightRad);

        if (shade <= 0.004 && (numActiveTorches === 0 || rowDist > 11.5)) {
          // Pitch black abyss in distance
          for (var xb = 0; xb < width; xb++) {
            var idxb = rowOffset + xb * 4;
            frameData[idxb] = 3;
            frameData[idxb + 1] = 3;
            frameData[idxb + 2] = 4;
            frameData[idxb + 3] = 255;
          }
          continue;
        }

        // Slightly darker ceiling than floor for natural dungeon mood
        var surfMult = isFloor ? 0.96 : 0.72;
        var baseShade = shade * surfMult;

        var floorStepX = (rowDist * (rayDirX1 - rayDirX0)) * invW;
        var floorStepY = (rowDist * (rayDirY1 - rayDirY0)) * invW;
        var fx = rc.visX + rowDist * rayDirX0;
        var fy = rc.visY + rowDist * rayDirY0;

        var srcPix = isFloor ? floorPix : ceilPix;
        var srcData = srcPix.data;
        var sw = srcPix.width;
        var sh = srcPix.height;

        // Subtle warm bottom-center torchlight pool near player feet
        var poolBoost = (isFloor && (light.hasTorch || light.hasEmberEye) && rowDist < 2.6)
          ? (1 - rowDist / 2.6) * 0.32 * light.flicker
          : 0;

        for (var x = 0; x < width; x++) {
          var wtBoost = numActiveTorches > 0 ? sampleWallTorchLight(fx, fy) * surfMult : 0;
          var localShade = baseShade;
          if (poolBoost > 0) {
            var cxNorm = (x * invW - 0.5) * 2; // -1..1
            var centerFalloff = Math.max(0, 1 - cxNorm * cxNorm * 1.15);
            localShade += poolBoost * centerFalloff;
          }

          var dIdx = rowOffset + x * 4;
          if (localShade <= 0.004 && wtBoost <= 0.004) {
            frameData[dIdx] = 3;
            frameData[dIdx + 1] = 3;
            frameData[dIdx + 2] = 4;
            frameData[dIdx + 3] = 255;
          } else {
            var tx = ((fx * sw) | 0) & (sw - 1);
            var ty = ((fy * sh) | 0) & (sh - 1);
            var sIdx = (ty * sw + tx) * 4;
            var cr = srcData[sIdx] * (localShade * lightR + wtBoost * 1.15);
            var cg = srcData[sIdx + 1] * (localShade * lightG + wtBoost * 0.72);
            var cb = srcData[sIdx + 2] * (localShade * lightB + wtBoost * 0.34);
            frameData[dIdx] = cr > 255 ? 255 : cr;
            frameData[dIdx + 1] = cg > 255 ? 255 : cg;
            frameData[dIdx + 2] = cb > 255 ? 255 : cb;
            frameData[dIdx + 3] = 255;
          }

          fx += floorStepX;
          fy += floorStepY;
        }
      }

      // =====================================================================
      // 2. DDA TEXTURED WALL RAYCASTING
      // =====================================================================
      var wallTile = DF.TILE ? DF.TILE.WALL : 1;
      var numWalls = wallPix.length;

      for (var col = 0; col < width; col++) {
        var cameraX = (2 * col) * invW - 1;
        var rdx = dirX + planeX * cameraX;
        var rdy = dirY + planeY * cameraX;

        var mapX = Math.floor(rc.visX);
        var mapY = Math.floor(rc.visY);

        var deltaDistX = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
        var deltaDistY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);

        var stepX, stepY, sideDistX, sideDistY;
        if (rdx < 0) {
          stepX = -1;
          sideDistX = (rc.visX - mapX) * deltaDistX;
        } else {
          stepX = 1;
          sideDistX = (mapX + 1.0 - rc.visX) * deltaDistX;
        }
        if (rdy < 0) {
          stepY = -1;
          sideDistY = (rc.visY - mapY) * deltaDistY;
        } else {
          stepY = 1;
          sideDistY = (mapY + 1.0 - rc.visY) * deltaDistY;
        }

        var hit = false;
        var side = 0;
        var maxSteps = 28;
        while (!hit && maxSteps-- > 0) {
          if (sideDistX < sideDistY) {
            sideDistX += deltaDistX;
            mapX += stepX;
            side = 0;
          } else {
            sideDistY += deltaDistY;
            mapY += stepY;
            side = 1;
          }
          if (mapY < 0 || mapY >= mapH || mapX < 0 || mapX >= mapW) {
            hit = true;
          } else if (grid[mapY][mapX] === wallTile) {
            hit = true;
          }
        }

        var perpDist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
        if (perpDist < 0.05) perpDist = 0.05;
        zBuffer[col] = perpDist;

        var lineH = Math.floor(height / perpDist);
        var drawStart = Math.floor(horizon - lineH * 0.5);
        var drawEnd = drawStart + lineH;
        var yStart = drawStart < 0 ? 0 : drawStart;
        var yEnd = drawEnd >= height ? height - 1 : drawEnd;

        var sideShade = side === 1 ? 0.76 : 1.0;
        var wallShade = computeShade(perpDist, lightRad) * sideShade;
        var hitWorldX = rc.visX + perpDist * rdx;
        var hitWorldY = rc.visY + perpDist * rdy;
        var wallTorchBoost = numActiveTorches > 0 ? sampleWallTorchLight(hitWorldX, hitWorldY) * (side === 1 ? 0.88 : 1.0) : 0;

        if (wallShade <= 0.004 && wallTorchBoost <= 0.004) {
          for (var wy0 = yStart; wy0 <= yEnd; wy0++) {
            var wIdx0 = (wy0 * width + col) * 4;
            frameData[wIdx0] = 3;
            frameData[wIdx0 + 1] = 3;
            frameData[wIdx0 + 2] = 4;
            frameData[wIdx0 + 3] = 255;
          }
          continue;
        }

        // Deterministic wall variant per tile coordinate
        var wallIdx = (((mapX * 7 + mapY * 13) % numWalls) + numWalls) % numWalls;
        var wTex = wallPix[wallIdx];
        var wData = wTex.data;
        var texW = wTex.width;
        var texH = wTex.height;

        var wallX = side === 0 ? rc.visY + perpDist * rdy : rc.visX + perpDist * rdx;
        wallX -= Math.floor(wallX);

        var texX = Math.floor(wallX * texW);
        if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) {
          texX = texW - texX - 1;
        }
        texX = clamp(texX, 0, texW - 1);

        var texStep = texH / lineH;
        var texPos = (yStart - drawStart) * texStep;

        var rMult = wallShade * lightR + wallTorchBoost * 1.18;
        var gMult = wallShade * lightG + wallTorchBoost * 0.74;
        var bMult = wallShade * lightB + wallTorchBoost * 0.35;

        for (var wy = yStart; wy <= yEnd; wy++) {
          var texY = clamp(texPos | 0, 0, texH - 1);
          texPos += texStep;
          var tIdx = (texY * texW + texX) * 4;
          var fIdx = (wy * width + col) * 4;

          var wr = wData[tIdx] * rMult;
          var wg = wData[tIdx + 1] * gMult;
          var wb = wData[tIdx + 2] * bMult;
          frameData[fIdx] = wr > 255 ? 255 : wr;
          frameData[fIdx + 1] = wg > 255 ? 255 : wg;
          frameData[fIdx + 2] = wb > 255 ? 255 : wb;
          frameData[fIdx + 3] = 255;
        }
      }

      // =====================================================================
      // 3. Z-BUFFERED, DISTANCE-SORTED BILLBOARD SPRITES + HITBOXES
      // =====================================================================
      var spriteList = [];

      // Alive enemies
      var enemies = dungeon.enemies || [];
      for (var ei = 0; ei < enemies.length; ei++) {
        var en = enemies[ei];
        if (!en || en.dead || en.hp <= 0) continue;
        var eKey = en.id !== undefined ? String(en.id) : 'e_' + ei;
        var etx = (en.x || 0) + 0.5;
        var ety = (en.y || 0) + 0.5;
        var ePos = rc._enemyVisPos[eKey];
        if (!ePos || Math.hypot(etx - ePos.x, ety - ePos.y) > 2.2) {
          ePos = { x: etx, y: ety };
          rc._enemyVisPos[eKey] = ePos;
        } else {
          var eLerp = 1 - Math.exp(-12 * delta);
          ePos.x += (etx - ePos.x) * eLerp;
          ePos.y += (ety - ePos.y) * eLerp;
        }

        // Invisible enemies (e.g. Ghost) only materialize when within invisibleBeyond tiles!
        if (en.invisibleBeyond > 0 && DF.Dungeon && DF.Dungeon.tileDist) {
          var gDist = DF.Dungeon.tileDist(state.player.x, state.player.y, en.x, en.y);
          if (gDist > en.invisibleBeyond) continue;
        }

        var baseKey = en.templateId === 'skeleton' ? 'skeleton'
          : (en.templateId === 'spider' ? 'spider'
            : (en.templateId === 'mini_spider' ? 'mini_spider'
              : (en.templateId === 'ghost' ? 'ghost'
                : (en.templateId === 'boss_minotaur' ? 'boss_minotaur' : 'orc'))));
        var spriteKey = baseKey;
        if (en.hurtTimer && en.hurtTimer > 0) spriteKey = baseKey + '_hurt';
        else if (en.attackTimer && en.attackTimer > 0) spriteKey = baseKey + '_attack';

        // Subtle idle menace bob (floating hover for ghost, skitter for spiders, heavy stomp for minotaur)
        var isGhost = baseKey === 'ghost';
        var isMinotaur = baseKey === 'boss_minotaur';
        var bobSpeed = isGhost ? 2.4 : (isMinotaur ? (en.bossPhase >= 2 ? 3.8 : 2.5) : ((baseKey === 'spider' || baseKey === 'mini_spider') ? 5.6 : 3.4));
        var bobAmp = isGhost ? 0.042 : (isMinotaur ? 0.014 : 0.015);
        var enBob = Math.sin(rc.time * bobSpeed + ei * 1.7) * bobAmp;
        var eScaleW = baseKey === 'skeleton' ? 0.80 : (baseKey === 'spider' ? 0.92 : (baseKey === 'mini_spider' ? 0.48 : (isGhost ? 0.84 : (isMinotaur ? 1.06 : 0.78))));
        var eScaleH = baseKey === 'skeleton' ? 0.96 : (baseKey === 'spider' ? 0.78 : (baseKey === 'mini_spider' ? 0.44 : (isGhost ? 0.96 : (isMinotaur ? 1.12 : 0.94))));
        var eVMove  = baseKey === 'spider' ? 0.14 : (baseKey === 'mini_spider' ? 0.30 : (isGhost ? -0.02 : (isMinotaur ? -0.03 : 0.04)));
        spriteList.push({
          type: 'enemy',
          id: en.id !== undefined ? en.id : eKey,
          ref: en,
          x: ePos.x,
          y: ePos.y,
          sprite: DF.Textures.sprites[spriteKey] || DF.Textures.sprites.orc,
          scaleW: eScaleW,
          scaleH: eScaleH,
          vMove: eVMove + enBob,
          isHurt: spriteKey === baseKey + '_hurt',
          isGhost: isGhost,
          isMinotaur: isMinotaur
        });
      }

      // Chests
      var chests = dungeon.chests || [];
      for (var ci = 0; ci < chests.length; ci++) {
        var ch = chests[ci];
        if (!ch) continue;
        spriteList.push({
          type: 'chest',
          id: ch.id !== undefined ? ch.id : 'chest_' + ci,
          ref: ch,
          x: (ch.x || 0) + 0.5,
          y: (ch.y || 0) + 0.5,
          sprite: ch.opened ? DF.Textures.sprites.chest_open : DF.Textures.sprites.chest_closed,
          scaleW: 0.56,
          scaleH: 0.56,
          vMove: 0.24
        });
      }

      // Loot piles
      var lootPiles = dungeon.lootPiles || [];
      for (var li = 0; li < lootPiles.length; li++) {
        var lp = lootPiles[li];
        if (!lp || !lp.items || lp.items.length === 0) continue;
        spriteList.push({
          type: 'loot',
          id: lp.id !== undefined ? lp.id : 'loot_' + li,
          ref: lp,
          x: (lp.x || 0) + 0.5,
          y: (lp.y || 0) + 0.5,
          sprite: DF.Textures.sprites.loot_bag,
          scaleW: 0.44,
          scaleH: 0.44,
          vMove: 0.30 + Math.sin(rc.time * 4.2 + li) * 0.012
        });
      }

      // Wall torches mounted flush on dungeon walls
      for (var wti = 0; wti < rawWallTorches.length; wti++) {
        var wtRef = rawWallTorches[wti];
        var fIdxT = Math.floor(rc.time * 8 + (wtRef.phase || 0)) % 3;
        spriteList.push({
          type: 'wall_torch',
          id: wtRef.id,
          ref: wtRef,
          x: wtRef.x,
          y: wtRef.y,
          sprite: DF.Textures.sprites['wall_torch_' + fIdxT] || DF.Textures.sprites.wall_torch_0,
          scaleW: 0.30,
          scaleH: 0.56,
          vMove: -0.10
        });
      }

      // Stairs
      if (dungeon.stairs && dungeon.stairs.x !== undefined && dungeon.stairs.y !== undefined) {
        spriteList.push({
          type: 'stairs',
          id: 'stairs',
          ref: dungeon.stairs,
          x: dungeon.stairs.x + 0.5,
          y: dungeon.stairs.y + 0.5,
          sprite: DF.Textures.sprites.stairs,
          scaleW: 0.86,
          scaleH: 0.96,
          vMove: 0.02
        });
      }

      // Distance sort: far-to-near
      for (var si = 0; si < spriteList.length; si++) {
        var sp0 = spriteList[si];
        var ddx = sp0.x - rc.visX;
        var ddy = sp0.y - rc.visY;
        sp0.distSq = ddx * ddx + ddy * ddy;
      }
      spriteList.sort(function (a, b) {
        return b.distSq - a.distSq;
      });

      var invDet = 1.0 / (planeX * dirY - dirX * planeY);
      var hitboxes = [];
      var enemyHudList = [];
      var activeHover = state.hoveredTarget || rc.hoveredTarget || null;

      for (var sIdx = 0; sIdx < spriteList.length; sIdx++) {
        var sp = spriteList[sIdx];
        if (!sp.sprite) continue;
        var spPix = DF.Textures.getPixels(sp.sprite);
        if (!spPix) continue;

        var relX = sp.x - rc.visX;
        var relY = sp.y - rc.visY;

        var transformX = invDet * (dirY * relX - dirX * relY);
        var transformY = invDet * (-planeY * relX + planeX * relY);

        if (transformY <= 0.18) continue; // behind camera
        var spTorchBoost = numActiveTorches > 0 ? sampleWallTorchLight(sp.x, sp.y) : 0;
        if (transformY > lightRad + 1.8 && spTorchBoost <= 0.02 && sp.type !== 'wall_torch') continue;
        if (transformY > 12.0) continue;

        var spriteScreenX = Math.floor((width * 0.5) * (1 + transformX / transformY));
        var vMoveScreen = Math.floor((sp.vMove * height) / transformY);

        var spriteH = Math.abs(Math.floor((height / transformY) * sp.scaleH));
        var spriteW = Math.abs(Math.floor((height / transformY) * sp.scaleW));
        if (spriteH < 2 || spriteW < 2) continue;

        var drawStartY = Math.floor(horizon - spriteH * 0.5 + vMoveScreen);
        var drawEndY = drawStartY + spriteH;
        var drawStartX = Math.floor(spriteScreenX - spriteW * 0.5);
        var drawEndX = drawStartX + spriteW;

        var clipStartX = drawStartX < 0 ? 0 : drawStartX;
        var clipEndX = drawEndX >= width ? width - 1 : drawEndX;
        var clipStartY = drawStartY < 0 ? 0 : drawStartY;
        var clipEndY = drawEndY >= height ? height - 1 : drawEndY;

        if (clipStartX > clipEndX || clipStartY > clipEndY) continue;

        var spShade = computeShade(transformY, lightRad);
        // Subtle minimum silhouette visibility when very close in the dark
        if (spShade < 0.06 && transformY < 2.2) spShade = 0.06;
        if (spShade <= 0.005 && spTorchBoost <= 0.01 && sp.type !== 'wall_torch') continue;

        var spData = spPix.data;
        var spTexW = spPix.width;
        var spTexH = spPix.height;

        var srMult = (spShade * lightR + spTorchBoost * 1.15) * (sp.isHurt ? 1.35 : 1.0);
        var sgMult = (spShade * lightG + spTorchBoost * 0.72) * (sp.isHurt ? 0.62 : 1.0);
        var sbMult = (spShade * lightB + spTorchBoost * 0.34) * (sp.isHurt ? 0.62 : 1.0);
        if (sp.type === 'wall_torch') {
          var wtVis = Math.max(0.28, 1 - transformY / 13.0);
          srMult = Math.max(srMult, wtVis * 1.1);
          sgMult = Math.max(sgMult, wtVis * 0.85);
          sbMult = Math.max(sbMult, wtVis * 0.65);
        }

        var visCols = 0;
        var visMinX = width;
        var visMaxX = -1;
        var visMinY = height;
        var visMaxY = -1;

        for (var stripe = clipStartX; stripe <= clipEndX; stripe++) {
          if (transformY >= zBuffer[stripe]) continue;

          var stx = Math.floor(((stripe - drawStartX) * spTexW) / spriteW);
          if (stx < 0 || stx >= spTexW) continue;

          var colOpaque = false;
          for (var sy = clipStartY; sy <= clipEndY; sy++) {
            var sty = Math.floor(((sy - drawStartY) * spTexH) / spriteH);
            if (sty < 0 || sty >= spTexH) continue;

            var pOff = (sty * spTexW + stx) * 4;
            var alpha = spData[pOff + 3];
            if (alpha < 40) continue;

            colOpaque = true;
            if (sy < visMinY) visMinY = sy;
            if (sy > visMaxY) visMaxY = sy;

            var pr = spData[pOff];
            var pg = spData[pOff + 1];
            var pb = spData[pOff + 2];

            // Keep glowing eyes (orc/skeleton red-gold, spider toxic-green, ghost ethereal glow), wall torch flames & bright rune glints self-luminous in darkness!
            var isGlowPixel =
              (sp.type === 'wall_torch' && sty < spTexH * 0.44 && pr > 170) ||
              (sp.type === 'enemy' && pr > 205 && pg < 235 && pb < 105 && sty < spTexH * 0.28) ||
              (sp.type === 'enemy' && pg > 195 && pr < 165 && pb < 110 && sty > spTexH * 0.48) ||
              (sp.isGhost && pb > 155) ||
              (sp.isMinotaur && pr > 200 && pg < 95 && pb < 80 && sty < spTexH * 0.32) ||
              (sp.type === 'stairs' && pb > 200 && sty < spTexH * 0.22);

            var outR, outG, outB;
            if (isGlowPixel) {
              var glowBoost = sp.type === 'wall_torch'
                ? Math.max(0.55, 1.15 - transformY * 0.06)
                : (sp.isGhost ? Math.max(spShade, 0.68) : Math.max(spShade, 0.58));
              outR = pr * glowBoost;
              outG = pg * glowBoost;
              outB = pb * glowBoost;
            } else {
              outR = pr * srMult;
              outG = pg * sgMult;
              outB = pb * sbMult;
            }

            // Ghostly shimmering translucency pulse!
            var effAlpha = sp.isGhost
              ? Math.round(alpha * (0.72 + 0.14 * Math.sin(rc.time * 4.2 + sy * 0.08)))
              : alpha;

            var dstOff = (sy * width + stripe) * 4;
            if (effAlpha >= 230) {
              frameData[dstOff] = outR > 255 ? 255 : outR;
              frameData[dstOff + 1] = outG > 255 ? 255 : outG;
              frameData[dstOff + 2] = outB > 255 ? 255 : outB;
              frameData[dstOff + 3] = 255;
            } else {
              var aN = effAlpha / 255;
              var invA = 1 - aN;
              frameData[dstOff] = clamp(outR * aN + frameData[dstOff] * invA, 0, 255);
              frameData[dstOff + 1] = clamp(outG * aN + frameData[dstOff + 1] * invA, 0, 255);
              frameData[dstOff + 2] = clamp(outB * aN + frameData[dstOff + 2] * invA, 0, 255);
              frameData[dstOff + 3] = 255;
            }
          }

          if (colOpaque) {
            visCols++;
            if (stripe < visMinX) visMinX = stripe;
            if (stripe > visMaxX) visMaxX = stripe;
          }
        }

        // Register unoccluded hitbox for interaction (wall torches are decorative light sources)
        if (sp.type !== 'wall_torch' && visCols >= 2 && visMaxX >= visMinX && visMaxY >= visMinY) {
          var hb = {
            type: sp.type,
            id: sp.id,
            ref: sp.ref,
            dist: transformY,
            screenX: visMinX,
            screenY: visMinY,
            width: visMaxX - visMinX + 1,
            height: visMaxY - visMinY + 1
          };
          hitboxes.push(hb);

          if (sp.type === 'enemy') {
            var isHov =
              activeHover &&
              ((activeHover.type === 'enemy' && activeHover.id === sp.id) ||
                activeHover.ref === sp.ref ||
                activeHover === sp.ref);
            enemyHudList.push({
              ref: sp.ref,
              dist: transformY,
              centerX: (visMinX + visMaxX) * 0.5,
              topY: visMinY,
              spriteWidth: visMaxX - visMinX + 1,
              isHovered: !!isHov
            });
          }
        }
      }

      // Store hitboxes sorted near-to-far for quick inspection
      hitboxes.sort(function (a, b) {
        return a.dist - b.dist;
      });
      rc.hitboxes = hitboxes;

      // Crunchy 1995 DOS 4x4 ordered dithering & color quantization pass
      var qStep = 10;
      for (var dy = 0; dy < height; dy++) {
        var bRow = (dy & 3) << 2;
        var rowOff = dy * width * 4;
        for (var dx = 0; dx < width; dx++) {
          var pIdx = rowOff + (dx << 2);
          var bBias = BAYER4[bRow + (dx & 3)] * qStep;
          var r0 = frameData[pIdx];
          var g0 = frameData[pIdx + 1];
          var b0 = frameData[pIdx + 2];
          var rq = Math.round((r0 + bBias) / qStep) * qStep;
          var gq = Math.round((g0 + bBias) / qStep) * qStep;
          var bq = Math.round((b0 + bBias) / qStep) * qStep;
          frameData[pIdx] = rq < 0 ? 0 : rq > 255 ? 255 : rq;
          frameData[pIdx + 1] = gq < 0 ? 0 : gq > 255 ? 255 : gq;
          frameData[pIdx + 2] = bq < 0 ? 0 : bq > 255 ? 255 : bq;
        }
      }

      // Flush pixel buffer to canvas
      ctx.putImageData(frameImg, 0, 0);

      // =====================================================================
      // 4. OVERHEAD ENEMY HP BARS & WOUND PIPS
      // =====================================================================
      for (var eh = 0; eh < enemyHudList.length; eh++) {
        drawEnemyOverheadHUD(enemyHudList[eh]);
      }

      // =====================================================================
      // 5. HOVER HIGHLIGHT BRACKETS
      // =====================================================================
      var matchedHoverHb = null;
      if (activeHover) {
        for (var hi = 0; hi < hitboxes.length; hi++) {
          var candidate = hitboxes[hi];
          if (
            (activeHover.type === candidate.type && activeHover.id === candidate.id) ||
            (activeHover.ref && activeHover.ref === candidate.ref) ||
            activeHover === candidate.ref
          ) {
            matchedHoverHb = candidate;
            break;
          }
        }
        if (matchedHoverHb) {
          drawHoverBrackets(matchedHoverHb);
        }
      }

      // =====================================================================
      // 6. FIRST-PERSON HANDS OVERLAY (LEFT & RIGHT)
      // =====================================================================
      var inv = state.inventory || {};
      var leftItem = inv.leftHand || null;
      var rightItem = inv.rightHand || null;
      var rightDef = getItemDef(rightItem);
      var leftDef = getItemDef(leftItem);
      var rightIsTwoHanded = rightDef && rightDef.hands === 2;
      var leftIsTwoHanded = leftDef && leftDef.hands === 2;

      // Avoid drawing duplicate weapon if 2H item occupies both hand references
      var skipLeft = rightIsTwoHanded && (!leftItem || leftItem === rightItem || leftItem === 'occupied');
      var skipRight = leftIsTwoHanded && (!rightItem || rightItem === leftItem || rightItem === 'occupied');

      if (!skipLeft) {
        drawFirstPersonHand('left', leftItem, rc.leftSwing, handBobX, handBobY, light, state);
      }
      if (!skipRight) {
        drawFirstPersonHand('right', rightItem, rc.rightSwing, handBobX, handBobY, light, state);
      }

      // =====================================================================
      // 7. VIGNETTE, SUBTLE CROSSHAIR & DAMAGE/SPELL FLASH
      // =====================================================================
      ctx.drawImage(vignetteCanvas, 0, 0);

      // Subtle center reticle
      var cx = Math.floor(width * 0.5);
      var cy = Math.floor(height * 0.5);
      ctx.fillStyle = matchedHoverHb ? 'rgba(255, 210, 90, 0.85)' : 'rgba(215, 200, 175, 0.35)';
      ctx.fillRect(cx - 5, cy, 3, 1);
      ctx.fillRect(cx + 3, cy, 3, 1);
      ctx.fillRect(cx, cy - 5, 1, 3);
      ctx.fillRect(cx, cy + 3, 1, 3);

      // Brief screen flash overlay
      if (rc.flashAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = clamp(rc.flashAlpha, 0, 0.85);
        ctx.fillStyle = rc.flashColor || '#cc1c1c';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    };

    return rc;
  }

  DF.Raycaster = {
    create: createRaycaster
  };
})(window.DF);
