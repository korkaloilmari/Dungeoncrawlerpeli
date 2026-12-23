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

  function getLookInfo(player) {
    if (DF.getPlayerLookInfo && player) {
      return DF.getPlayerLookInfo(player);
    }
    var dirs = DF.LOOK_DIRS || DF.DIRS || [
      { dx: 0, dy: -1, angle: -Math.PI / 2, name: 'Pohjoinen' },
      { dx: 1, dy: 0, angle: 0, name: 'Itä' },
      { dx: 0, dy: 1, angle: Math.PI / 2, name: 'Etelä' },
      { dx: -1, dy: 0, angle: Math.PI, name: 'Länsi' }
    ];
    var base = player ? ((player.dir || 0) * (dirs.length === 8 ? 2 : 1)) : 0;
    var peek = (player && dirs.length === 8 && (player.peekDir === -1 || player.peekDir === 1)) ? player.peekDir : 0;
    var idx = (((base + peek) | 0) % dirs.length + dirs.length) % dirs.length;
    return dirs[idx];
  }

  function getItemDefId(item) {
    if (!item) return null;
    if (typeof item === 'string') return item;
    return item.defId || item.itemId || item.templateId || item.id || null;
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
      turnSway: 0,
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
      var dirInfo = getLookInfo(player);
      rc.visX = (player.x || 0) + 0.5;
      rc.visY = (player.y || 0) + 0.5;
      rc.visAngle = dirInfo.angle;
      rc.bobPhase = 0;
      rc.bobAmount = 0;
      rc.turnSway = 0;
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

    rc.setHoveredTarget = function () {
      rc.hoveredTarget = null;
      rc.hoverMeta = null;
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

    // Default normalized overlay anchor positions (fallback if DF.Viewmodels.ANCHORS unavailable)
    var DEFAULT_VM_ANCHORS = {
      torch: { x: 0.46, y: 0.24 },
      staff: { x: 0.25, y: 0.16 },
      staff_birch: { x: 0.25, y: 0.16 },
      bare: { x: 0.50, y: 0.54 }
    };

    function getViewmodelAnchor(vmKey) {
      if (DF.Viewmodels && DF.Viewmodels.ANCHORS && DF.Viewmodels.ANCHORS[vmKey]) {
        return DF.Viewmodels.ANCHORS[vmKey];
      }
      return DEFAULT_VM_ANCHORS[vmKey] || { x: 0.5, y: 0.25 };
    }

    // Project a normalized 0..1 anchor on a viewmodel canvas into exact screen coordinates
    function projectViewmodelAnchor(anchor, dstX, dstY, drawW, drawH, rotRad, flipX) {
      var uDraw = flipX ? (1 - anchor.x) : anchor.x;
      var lx = (uDraw - 0.5) * drawW;
      var ly = (anchor.y - 0.78) * drawH;
      var cosR = Math.cos(rotRad);
      var sinR = Math.sin(rotRad);
      var pivX = dstX + drawW * 0.5;
      var pivY = dstY + drawH * 0.78;
      return {
        x: pivX + lx * cosR - ly * sinR,
        y: pivY + lx * sinR + ly * cosR
      };
    }

    // Weapon-specific swing arcs (progress p in 0..1 while swingVal decays 1..0)
    function computeWeaponSwing(vmKey, swingVal, isLeft, resScale) {
      if (!swingVal || swingVal <= 0) {
        return { x: 0, y: 0, rot: 0 };
      }
      var p = clamp(1 - swingVal, 0, 1);
      var inward = isLeft ? 1 : -1;
      var sx = 0;
      var sy = 0;
      var rot = 0;
      var t, ease;

      if (vmKey === 'sword' || vmKey === 'cleaver') {
        // Crisp wind-up + diagonal cleave slash across center + follow-through recoil
        if (p < 0.22) {
          t = p / 0.22;
          ease = t * (2 - t);
          sx = -inward * 10 * ease;
          sy = -8 * ease;
          rot = -inward * 0.26 * ease;
        } else if (p < 0.58) {
          t = (p - 0.22) / 0.36;
          ease = t * (2 - t);
          sx = inward * (-10 + 46 * ease);
          sy = -8 + 19 * ease - Math.sin(t * Math.PI) * 11;
          rot = inward * (-0.26 + 0.84 * ease);
        } else {
          t = (p - 0.58) / 0.42;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 36 * ease;
          sy = 11 * ease;
          rot = inward * 0.58 * ease;
        }
      } else if (vmKey === 'dagger' || vmKey === 'spear') {
        // Snappy forward lunge thrust inward/upward + fast recovery
        if (p < 0.16) {
          t = p / 0.16;
          sx = -inward * 5 * t;
          sy = 4 * t;
          rot = -inward * 0.08 * t;
        } else if (p < 0.44) {
          t = (p - 0.16) / 0.28;
          ease = t * (2 - t);
          sx = inward * (-5 + 31 * ease);
          sy = 4 - 22 * ease;
          rot = inward * (-0.08 + 0.26 * ease);
        } else {
          t = (p - 0.44) / 0.56;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 26 * ease;
          sy = -18 * ease;
          rot = inward * 0.18 * ease;
        }
      } else if (vmKey === 'mace') {
        // Weighty lift wind-up + heavy downward crushing smash
        if (p < 0.30) {
          t = p / 0.30;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = -inward * 6 * ease;
          sy = -16 * ease;
          rot = -inward * 0.34 * ease;
        } else if (p < 0.56) {
          t = (p - 0.30) / 0.26;
          ease = t * t;
          sx = inward * (-6 + 32 * t);
          sy = -16 + 30 * ease;
          rot = inward * (-0.34 + 0.86 * t);
        } else {
          t = (p - 0.56) / 0.44;
          ease = 1 - t * t * (3 - 2 * t);
          var rebound = Math.sin(t * Math.PI) * 3.5;
          sx = inward * 26 * ease;
          sy = 14 * ease - rebound;
          rot = inward * 0.52 * ease;
        }
      } else if (vmKey === 'shield_wood' || vmKey === 'shield_iron') {
        // Defensive raise-and-bash thrust inward toward center
        if (p < 0.32) {
          t = p / 0.32;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = inward * 26 * ease;
          sy = -12 * ease;
          rot = inward * 0.12 * ease;
        } else if (p < 0.55) {
          t = (p - 0.32) / 0.23;
          var jolt = Math.sin(t * Math.PI);
          sx = inward * (26 + 9 * jolt);
          sy = -12 - 4 * jolt;
          rot = inward * (0.12 + 0.11 * jolt);
        } else {
          t = (p - 0.55) / 0.45;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 26 * ease;
          sy = -12 * ease;
          rot = inward * 0.12 * ease;
        }
      } else if (vmKey === 'bow' || vmKey === 'bow_long') {
        // Draw-back pull tension + sharp release recoil kick
        if (p < 0.48) {
          t = p / 0.48;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = inward * 12 * ease + Math.sin(p * 86) * 1.1 * t;
          sy = -5 * ease + 2 * t * t;
          rot = -inward * 0.10 * ease;
        } else if (p < 0.65) {
          t = (p - 0.48) / 0.17;
          ease = t * (2 - t);
          sx = inward * (12 - 18 * ease);
          sy = -3 - 9 * ease;
          rot = inward * (-0.10 + 0.24 * ease);
        } else {
          t = (p - 0.65) / 0.35;
          ease = 1 - t * t * (3 - 2 * t);
          sx = -inward * 6 * ease;
          sy = -12 * ease;
          rot = inward * 0.14 * ease;
        }
      } else if (vmKey === 'staff_wood' || vmKey === 'staff' || vmKey === 'staff_birch') {
        // Mystical forward raise & arcane pulse thrust
        if (p < 0.36) {
          t = p / 0.36;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = inward * 18 * ease;
          sy = -14 * ease;
          rot = inward * 0.16 * ease;
        } else if (p < 0.62) {
          t = (p - 0.36) / 0.26;
          var pulse = Math.sin(t * Math.PI);
          sx = inward * (18 + 5 * pulse);
          sy = -14 - 4 * pulse;
          rot = inward * (0.16 + 0.12 * pulse);
        } else {
          t = (p - 0.62) / 0.38;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 18 * ease;
          sy = -14 * ease;
          rot = inward * 0.16 * ease;
        }
      } else if (vmKey === 'torch') {
        // Wide flaming sweep arc
        if (p < 0.20) {
          t = p / 0.20;
          sx = -inward * 8 * t;
          sy = -4 * t;
          rot = -inward * 0.20 * t;
        } else if (p < 0.60) {
          t = (p - 0.20) / 0.40;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = inward * (-8 + 44 * ease);
          sy = -4 - 11 * Math.sin(t * Math.PI);
          rot = inward * (-0.20 + 0.70 * ease);
        } else {
          t = (p - 0.60) / 0.40;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 36 * ease;
          sy = -4 * ease;
          rot = inward * 0.50 * ease;
        }
      } else {
        // Bare hand: quick punch / spell-cast forward thrust
        if (p < 0.34) {
          t = p / 0.34;
          ease = Math.sin(t * Math.PI * 0.5);
          sx = inward * 24 * ease;
          sy = -14 * ease;
          rot = inward * 0.22 * ease;
        } else {
          t = (p - 0.34) / 0.66;
          ease = 1 - t * t * (3 - 2 * t);
          sx = inward * 24 * ease;
          sy = -14 * ease;
          rot = inward * 0.22 * ease;
        }
      }

      return {
        x: sx * resScale,
        y: sy * resScale,
        rot: rot
      };
    }

    // Fast nearest-neighbor software blitter directly into frameData (pre-Bayer pass!)
    function blitViewmodelToFrame(vmPix, dstX, dstY, drawW, drawH, rotRad, flipX, lightParams, side) {
      if (!vmPix || !vmPix.data || drawW <= 0 || drawH <= 0) return;

      var srcData = vmPix.data;
      var srcW = vmPix.width;
      var srcH = vmPix.height;
      var invDrawW = 1 / drawW;
      var invDrawH = 1 / drawH;

      var pivX = dstX + drawW * 0.5;
      var pivY = dstY + drawH * 0.78;
      var cosR = Math.cos(rotRad);
      var sinR = Math.sin(rotRad);

      // Compute tight screen-space bounding box of the rotated viewmodel quad
      var c0x = -drawW * 0.5, c0y = -drawH * 0.78;
      var c1x =  drawW * 0.5, c1y = -drawH * 0.78;
      var c2x = -drawW * 0.5, c2y =  drawH * 0.22;
      var c3x =  drawW * 0.5, c3y =  drawH * 0.22;

      var x0 = pivX + c0x * cosR - c0y * sinR, y0 = pivY + c0x * sinR + c0y * cosR;
      var x1 = pivX + c1x * cosR - c1y * sinR, y1 = pivY + c1x * sinR + c1y * cosR;
      var x2 = pivX + c2x * cosR - c2y * sinR, y2 = pivY + c2x * sinR + c2y * cosR;
      var x3 = pivX + c3x * cosR - c3y * sinR, y3 = pivY + c3x * sinR + c3y * cosR;

      var minX = Math.floor(Math.min(x0, x1, x2, x3));
      var maxX = Math.ceil(Math.max(x0, x1, x2, x3));
      var minY = Math.floor(Math.min(y0, y1, y2, y3));
      var maxY = Math.ceil(Math.max(y0, y1, y2, y3));

      if (minX < 0) minX = 0;
      if (minY < 0) minY = 0;
      if (maxX >= width) maxX = width - 1;
      if (maxY >= height) maxY = height - 1;
      if (minX > maxX || minY > maxY) return;

      var baseR = lightParams.baseR;
      var baseG = lightParams.baseG;
      var baseB = lightParams.baseB;
      var crossTorchRim = lightParams.crossTorchRim || 0;
      var selfTorchGlow = lightParams.selfTorchGlow || 0;
      var isLeftSide = side === 'left';
      var isTorchEmberVm = lightParams.vmKey === 'torch' && lightParams.isLitTorch;
      var isArcaneStaffVm = lightParams.vmKey === 'staff' || lightParams.vmKey === 'staff_birch';
      var torchCutY = (srcH * 0.34) | 0;
      var staffCutY = (srcH * 0.28) | 0;

      for (var py = minY; py <= maxY; py++) {
        var dy = (py + 0.5) - pivY;
        var dxStart = (minX + 0.5) - pivX;
        var lx = dxStart * cosR + dy * sinR;
        var ly = -dxStart * sinR + dy * cosR;
        var rowOff = py * width * 4;

        for (var px = minX; px <= maxX; px++) {
          var screenU = lx * invDrawW + 0.5;
          var screenV = ly * invDrawH + 0.78;

          if (screenU >= 0 && screenU < 1 && screenV >= 0 && screenV < 1) {
            var u = flipX ? (1 - screenU) : screenU;
            var srcX = (u * srcW) | 0;
            var srcY = (screenV * srcH) | 0;
            if (srcX >= srcW) srcX = srcW - 1;
            if (srcY >= srcH) srcY = srcH - 1;

            var sIdx = (srcY * srcW + srcX) << 2;
            var pa = srcData[sIdx + 3];
            if (pa >= 24) {
              var pr = srcData[sIdx];
              var pg = srcData[sIdx + 1];
              var pb = srcData[sIdx + 2];

              var rM = baseR;
              var gM = baseG;
              var bM = baseB;

              // Cross-hand torch rim light (strongest on inner edge facing the torch)
              if (crossTorchRim > 0) {
                var innerEdge = isLeftSide ? screenU : (1 - screenU);
                var rim = innerEdge * innerEdge * (0.52 + 0.48 * (1 - screenV)) * crossTorchRim;
                // Catch flickering warm specular highlights on bright steel/iron pixels
                if (pr > 128 && pg > 124 && Math.abs(pr - pb) < 34) {
                  rim *= 1.28;
                }
                rM += rim * 1.38;
                gM += rim * 0.76;
                bM += rim * 0.24;
              }

              // Self-held torch top-down flickering warm flame illumination
              if (selfTorchGlow > 0) {
                var topFall = 1 - screenV;
                var topGlow = topFall * topFall * selfTorchGlow;
                rM += topGlow * 1.35;
                gM += topGlow * 0.78;
                bM += topGlow * 0.28;
              }

              // Preserve self-luminous pixels in pitch darkness (torch embers & arcane crystals)
              if (isTorchEmberVm && srcY < torchCutY && pr > 175 && pb < 110) {
                if (rM < 1.15) rM = 1.15;
                if (gM < 1.06) gM = 1.06;
                if (bM < 0.95) bM = 0.95;
              } else if (isArcaneStaffVm && srcY < staffCutY && (pb > 165 || (pg > 195 && pb > 165))) {
                if (rM < 0.96) rM = 0.96;
                if (gM < 1.08) gM = 1.08;
                if (bM < 1.18) bM = 1.18;
              }

              var rr = pr * rM;
              var gg = pg * gM;
              var bb = pb * bM;
              if (rr > 255) rr = 255;
              if (gg > 255) gg = 255;
              if (bb > 255) bb = 255;

              var dIdx = rowOff + (px << 2);
              if (pa >= 220) {
                frameData[dIdx] = rr;
                frameData[dIdx + 1] = gg;
                frameData[dIdx + 2] = bb;
                frameData[dIdx + 3] = 255;
              } else {
                var a = pa * (1 / 255);
                var ia = 1 - a;
                frameData[dIdx] = rr * a + frameData[dIdx] * ia;
                frameData[dIdx + 1] = gg * a + frameData[dIdx + 1] * ia;
                frameData[dIdx + 2] = bb * a + frameData[dIdx + 2] * ia;
                frameData[dIdx + 3] = 255;
              }
            }
          }

          lx += cosR;
          ly -= sinR;
        }
      }
    }

    // Draw crisp 4-tone flickering pixel-art flame over held torch
    function drawTorchFlame(cx, cy, time, scale) {
      var s = scale || 1;
      var f1 = Math.sin(time * 18.5) * 2.1 + Math.cos(time * 29.1) * 1.3;
      var f2 = Math.cos(time * 23.7) * 1.8 - Math.sin(time * 13.4) * 1.1;
      var stretch = 1.0 + Math.sin(time * 14.3) * 0.16;
      var hx = Math.round(cx);
      var hy = Math.round(cy);

      ctx.save();
      // Stepped pixel-art warm glow halo (zero smooth gradient!)
      ctx.fillStyle = 'rgba(255, 88, 14, 0.12)';
      ctx.fillRect(Math.round(hx - 24 * s), Math.round(hy - 28 * s), Math.round(48 * s), Math.round(44 * s));
      ctx.fillStyle = 'rgba(255, 132, 28, 0.18)';
      ctx.fillRect(Math.round(hx - 15 * s), Math.round(hy - 20 * s), Math.round(30 * s), Math.round(28 * s));
      ctx.fillStyle = 'rgba(255, 196, 80, 0.25)';
      ctx.fillRect(Math.round(hx - 9 * s), Math.round(hy - 13 * s), Math.round(18 * s), Math.round(16 * s));

      // Tone 1: Deep crimson-ember outer tongues
      ctx.fillStyle = '#b82408';
      ctx.fillRect(Math.round(hx - 8 * s), Math.round(hy - 6 * s * stretch), Math.round(16 * s), Math.round(9 * s));
      ctx.fillRect(Math.round(hx - 6 * s + f1 * 0.35), Math.round(hy - 15 * s * stretch), Math.round(12 * s), Math.round(10 * s * stretch));
      ctx.fillRect(Math.round(hx - 3 * s + f1 * 0.85), Math.round(hy - 23 * s * stretch), Math.round(5 * s), Math.round(9 * s * stretch));
      // Secondary flickering side tongue
      ctx.fillRect(Math.round(hx + (f2 > 0 ? 2 : -6) * s + f2 * 0.45), Math.round(hy - 18 * s * stretch), Math.round(4 * s), Math.round(7 * s));

      // Tone 2: Bright red-orange flame body
      ctx.fillStyle = '#e84810';
      ctx.fillRect(Math.round(hx - 6 * s), Math.round(hy - 6 * s * stretch), Math.round(12 * s), Math.round(8 * s));
      ctx.fillRect(Math.round(hx - 4 * s + f1 * 0.45), Math.round(hy - 14 * s * stretch), Math.round(8 * s), Math.round(9 * s * stretch));
      ctx.fillRect(Math.round(hx - 2 * s + f1 * 0.8), Math.round(hy - 20 * s * stretch), Math.round(4 * s), Math.round(7 * s * stretch));

      // Tone 3: Golden-amber core
      ctx.fillStyle = '#ffa41c';
      ctx.fillRect(Math.round(hx - 4 * s), Math.round(hy - 5 * s * stretch), Math.round(8 * s), Math.round(7 * s));
      ctx.fillRect(Math.round(hx - 3 * s + f1 * 0.4), Math.round(hy - 12 * s * stretch), Math.round(6 * s), Math.round(8 * s * stretch));
      ctx.fillRect(Math.round(hx - 1 * s + f1 * 0.65), Math.round(hy - 16 * s * stretch), Math.round(3 * s), Math.round(5 * s * stretch));

      // Tone 4: White-yellow incandescent heart
      ctx.fillStyle = '#fff6b0';
      ctx.fillRect(Math.round(hx - 3 * s), Math.round(hy - 3 * s), Math.round(6 * s), Math.round(4 * s));
      ctx.fillRect(Math.round(hx - 1.5 * s + f1 * 0.25), Math.round(hy - 8 * s * stretch), Math.round(3 * s), Math.round(6 * s * stretch));

      // Rising pixel embers (6 crisp integer sparks)
      for (var e = 0; e < 6; e++) {
        var phase = (time * (1.7 + (e % 3) * 0.28) + e * 0.19) % 1;
        var ex = Math.round(hx + Math.sin(time * 4.8 + e * 2.15) * (6 + e * 1.1) * s);
        var ey = Math.round(hy - (10 + phase * 32) * s);
        var ea = Math.max(0.15, 1 - phase);
        ctx.fillStyle = e % 3 === 0
          ? 'rgba(255,235,120,' + ea.toFixed(2) + ')'
          : (e % 3 === 1
            ? 'rgba(255,148,36,' + ea.toFixed(2) + ')'
            : 'rgba(224,62,18,' + ea.toFixed(2) + ')');
        var sz = (e % 2 === 0 && phase < 0.55) ? 2 : 1;
        ctx.fillRect(ex, ey, sz, sz);
      }
      ctx.restore();
    }

    // Draw subtle pixel-art arcane sparks for mage bare hand or staff crystal
    function drawArcaneSparks(cx, cy, time, theme) {
      ctx.save();
      var isFire = theme === 'fire' || theme === true;
      var isEmerald = theme === 'emerald';
      var r = isFire ? 255 : (isEmerald ? 64 : 90);
      var g = isFire ? 130 : (isEmerald ? 235 : 210);
      var b = isFire ? 40 : (isEmerald ? 205 : 255);
      var coreCol = isFire ? 'rgba(255,235,150,0.45)' : (isEmerald ? 'rgba(215,255,244,0.48)' : 'rgba(220,248,255,0.45)');
      var hiCol = isFire ? '#fff0b8' : (isEmerald ? '#d8fff4' : '#dff6ff');
      var pulse = 0.55 + 0.35 * Math.sin(time * 6.2);
      var ax = Math.round(cx);
      var ay = Math.round(cy);
      ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.14 * pulse).toFixed(2) + ')';
      ctx.fillRect(ax - 12, ay - 12, 24, 24);
      ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (0.28 * pulse).toFixed(2) + ')';
      ctx.fillRect(ax - 7, ay - 7, 14, 14);
      ctx.fillStyle = coreCol;
      ctx.fillRect(ax - 2, ay - 2, 4, 4);

      for (var i = 0; i < 6; i++) {
        var ang = time * 3.4 + i * 1.047;
        var rad = 6 + Math.sin(time * 5 + i) * 3.5;
        var sx = Math.round(ax + Math.cos(ang) * rad);
        var sy = Math.round(ay + Math.sin(ang) * rad * 0.72);
        ctx.fillStyle = i % 2 === 0 ? hiCol : 'rgb(' + r + ',' + g + ',' + b + ')';
        ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
      }
      ctx.restore();
    }

    // Blit a single first-person weapon directly into frameData and return any post-Bayer overlay descriptor
    function renderFirstPersonHandToFrame(side, item, otherItem, swingVal, bobX, bobY, light, camWallTorch, vmOpts, state) {
      if (!item) return null;
      var isLeft = side === 'left';
      var def = getItemDef(item);
      var icon = (def && def.icon) || (item && item.icon) || null;
      var hasVm = icon && ((DF.Viewmodels && DF.Viewmodels.KEYS && DF.Viewmodels.KEYS.indexOf(icon) !== -1) || (DF.Textures.viewmodels && DF.Textures.viewmodels[icon]));
      if (!hasVm || icon === 'bare') return null;
      var vmKey = icon;
      var vm = DF.Textures.getViewmodel
        ? DF.Textures.getViewmodel(vmKey, vmOpts)
        : (DF.Textures.viewmodels[vmKey] || null);
      if (!vm) return null;

      var vmPix = DF.Textures.getPixels(vm);
      if (!vmPix) return null;

      var resScale = height / 180;
      var isShield = vmKey === 'shield_wood' || vmKey === 'shield_iron';
      var isTorch = vmKey === 'torch';
      var isTwoHanded = !!(def && def.hands === 2);

      // Sizing on 288x180 (nearly 1:1 native 112x112 pixels!)
      var drawSize = isTwoHanded
        ? Math.round(114 * resScale)
        : isShield
          ? Math.round(108 * resScale)
          : Math.round(104 * resScale);
      var drawW = drawSize;
      var drawH = drawSize;

      // Placement anchored slightly below bottom screen border so forearms connect seamlessly
      var baseX = isLeft
        ? Math.round(width * 0.16 - drawW * 0.44)
        : Math.round(width * 0.84 - drawW * 0.56);
      var baseY = Math.round(height - drawH + 10 * resScale);

      // Classic Doom/Daggerfall figure-8 walk bob + breathing + camera turn sway
      var idleY = (Math.sin(rc.time * 2.1 + (isLeft ? 0 : 0.95)) * 0.5 + 0.5) * 2.1 * resScale;
      var idleX = Math.sin(rc.time * 1.1 + (isLeft ? 0.6 : 0)) * 0.8 * resScale;
      var swayX = rc.turnSway * resScale;
      var walkX = bobX * resScale * (isLeft ? 0.88 : 1.0);
      var walkY = Math.abs(bobY) * resScale;

      var swing = computeWeaponSwing(vmKey, swingVal, isLeft, resScale);

      var dstX = baseX + idleX + swayX + walkX + swing.x;
      var dstY = baseY + idleY + walkY + swing.y;
      var rotRad = swing.rot;

      // Mirroring: all non-shield weapons (including torch) are authored right-handed; shields left-handed
      var flipX = isShield ? !isLeft : isLeft;

      // Dynamic world + local torch lighting
      var thisLitTorch = isTorch && isLitTorch(item);
      var otherLitTorch = isLitTorch(otherItem);
      var ambientScale = light.hasTorch
        ? 0.88 * light.flicker
        : (light.hasEmberEye
          ? 0.82 * light.flicker
          : (light.hasLightBuff ? 0.80 * light.flicker : 0.54));

      var lightParams = {
        baseR: light.r * ambientScale + camWallTorch * 0.95,
        baseG: light.g * ambientScale + camWallTorch * 0.60,
        baseB: light.b * ambientScale + camWallTorch * 0.28,
        crossTorchRim: otherLitTorch ? 0.52 * light.flicker : 0,
        selfTorchGlow: thisLitTorch ? 0.44 * light.flicker : 0,
        vmKey: vmKey,
        isLitTorch: thisLitTorch
      };

      blitViewmodelToFrame(vmPix, dstX, dstY, drawW, drawH, rotRad, flipX, lightParams, side);

      // Return post-Bayer dynamic pixel-art overlay descriptor at exact projected anchor
      if (thisLitTorch) {
        var tAnchor = getViewmodelAnchor('torch');
        var tPt = projectViewmodelAnchor(tAnchor, dstX, dstY, drawW, drawH, rotRad, flipX);
        return {
          kind: 'torch',
          x: tPt.x,
          y: tPt.y,
          scale: (drawW / 112) * 0.74
        };
      } else if (vmKey === 'staff' || vmKey === 'staff_birch') {
        var sAnchor = getViewmodelAnchor(vmKey);
        var sPt = projectViewmodelAnchor(sAnchor, dstX, dstY, drawW, drawH, rotRad, flipX);
        return {
          kind: 'arcane',
          x: sPt.x,
          y: sPt.y,
          theme: vmKey === 'staff_birch' ? 'emerald' : 'arcane'
        };
      } else if (vmKey === 'bare' && state && state.player && state.player.classId === 'maagi') {
        var bAnchor = getViewmodelAnchor('bare');
        var bPt = projectViewmodelAnchor(bAnchor, dstX, dstY, drawW, drawH, rotRad, flipX);
        return {
          kind: 'arcane',
          x: bPt.x,
          y: bPt.y,
          theme: state.activeSpell === 'fireball' ? 'fire' : 'arcane'
        };
      }
      return null;
    }

    function drawHoverBrackets(hb) {
      if (!hb) return;
      var x = Math.max(2, Math.floor(hb.screenX - 4));
      var y = Math.max(2, Math.floor(hb.screenY - 4));
      var w = Math.min(width - x - 2, Math.ceil(hb.width + 8));
      var h = Math.min(height - y - 2, Math.ceil(hb.height + 8));
      var corner = Math.max(6, Math.min(14, Math.floor(Math.min(w, h) * 0.25)));

      var color = hb.type === 'enemy' ? '#ff6242' : hb.type === 'stairs' ? '#70d0ff' : (hb.type === 'door' && hb.ref && hb.ref.kind === 'wood') ? '#d8a66e' : '#ffd25a';
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 3;
      drawCornerLines(x, y, w, h, corner);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      drawCornerLines(x, y, w, h, corner);

      // Hover label only for non-enemy world objects (enemies already have the crisp overhead intent badge)
      var label = '';
      if (hb.type === 'chest') {
        label = hb.ref && hb.ref.opened ? 'Avattu arkku' : 'Arkku';
      } else if (hb.type === 'door') {
        label = (hb.ref && hb.ref.kind === 'wood') ? 'Puinen ovi' : 'Aarrekammion ovi';
      } else if (hb.type === 'pedestal') {
        var pedIt = hb.ref && hb.ref.items && hb.ref.items[0];
        label = pedIt ? ('Aarrejalusta: ' + pedIt.name) : 'Tyhjä jalusta';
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

    function hasClearCameraRay(grid, mapW, mapH, wallTile, x0, y0, x1, y1) {
      var dx = x1 - x0;
      var dy = y1 - y0;
      var dist = Math.hypot(dx, dy);
      if (dist <= 0.05) return true;
      var steps = Math.ceil(dist * 8);
      var inv = 1 / steps;
      var targetTx = Math.floor(x1);
      var targetTy = Math.floor(y1);
      for (var s = 1; s < steps; s++) {
        var t = s * inv;
        var tx = Math.floor(x0 + dx * t);
        var ty = Math.floor(y0 + dy * t);
        if (tx === targetTx && ty === targetTy) continue;
        if (ty < 0 || ty >= mapH || tx < 0 || tx >= mapW) return false;
        if (grid[ty][tx] === wallTile) return false;
      }
      return true;
    }

    var effectTooltipEl = null;
    var effectTooltipAnchor = null;
    var effectTooltipBound = false;

    function ensureEffectTooltipEl() {
      if (!effectTooltipEl) {
        effectTooltipEl = document.createElement('div');
        effectTooltipEl.id = 'enemy-effect-tooltip';
        effectTooltipEl.className = 'enemy-effect-tooltip hidden';
        effectTooltipEl.setAttribute('aria-hidden', 'true');
        document.body.appendChild(effectTooltipEl);
      }
      return effectTooltipEl;
    }

    function hideEffectTooltip() {
      effectTooltipAnchor = null;
      if (effectTooltipEl) {
        effectTooltipEl.classList.add('hidden');
      }
    }

    function positionEffectTooltip(anchorEl) {
      if (!effectTooltipEl || !anchorEl) return;
      var rect = anchorEl.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) {
        hideEffectTooltip();
        return;
      }
      var tipW = effectTooltipEl.offsetWidth || 240;
      var tipH = effectTooltipEl.offsetHeight || 96;
      var vw = window.innerWidth;
      var vh = window.innerHeight;
      var gap = 8;

      var left = rect.left + (rect.width - tipW) * 0.5;
      var top = rect.top - tipH - gap;
      if (top < 10) {
        top = rect.bottom + gap;
      }
      left = Math.max(8, Math.min(vw - tipW - 8, left));
      top = Math.max(8, Math.min(vh - tipH - 8, top));

      effectTooltipEl.style.left = Math.round(left) + 'px';
      effectTooltipEl.style.top = Math.round(top) + 'px';
    }

    function showEffectTooltip(anchorEl) {
      if (!anchorEl) return;
      var effId = anchorEl.getAttribute('data-effect-id');
      var metaMap = DF.ENEMY_EFFECT_META || {};
      var meta = effId ? metaMap[effId] : null;
      if (!meta) {
        hideEffectTooltip();
        return;
      }
      var turns = parseInt(anchorEl.getAttribute('data-turns') || '0', 10) || 0;
      var turnsText = turns > 0
        ? (turns === 1 ? '1 vuoro jäljellä' : (turns + ' vuoroa jäljellä'))
        : '';
      var iconUrl = (DF.Textures && DF.Textures.getKeywordIconDataUrl && meta.iconKey)
        ? DF.Textures.getKeywordIconDataUrl(meta.iconKey)
        : null;

      var el = ensureEffectTooltipEl();
      el.className = 'enemy-effect-tooltip effect-' + effId;
      el.innerHTML =
        '<div class="eet-head">' +
          (iconUrl ? '<img class="eet-icon" src="' + iconUrl + '" alt="" />' : '') +
          '<span class="eet-title">' + meta.name + '</span>' +
          (turnsText ? '<span class="eet-turns">' + turnsText + '</span>' : '') +
        '</div>' +
        '<div class="eet-short">' + meta.shortEffect + '</div>' +
        '<div class="eet-tip">' + meta.tip + '</div>';

      effectTooltipAnchor = anchorEl;
      positionEffectTooltip(anchorEl);
    }

    function bindEffectTooltipDelegation(layer) {
      if (effectTooltipBound) return;
      effectTooltipBound = true;

      function handleOver(e) {
        var target = e.target && e.target.closest ? e.target.closest('[data-effect-id]') : null;
        if (!target) return;
        showEffectTooltip(target);
      }

      function handleOut(e) {
        if (!effectTooltipAnchor) return;
        var fromTarget = e.target && e.target.closest ? e.target.closest('[data-effect-id]') : null;
        if (!fromTarget) return;
        var toTarget = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-effect-id]') : null;
        if (toTarget === fromTarget) return;
        if (toTarget) {
          showEffectTooltip(toTarget);
        } else {
          hideEffectTooltip();
        }
      }

      if (layer) {
        layer.addEventListener('mouseover', handleOver);
        layer.addEventListener('mouseout', handleOut);
        layer.addEventListener('mousedown', hideEffectTooltip);
      }
      var bossMeta = document.getElementById('boss-hud-meta');
      if (bossMeta) {
        bossMeta.addEventListener('mouseover', handleOver);
        bossMeta.addEventListener('mouseout', handleOut);
        bossMeta.addEventListener('mousedown', hideEffectTooltip);
      }
      window.addEventListener('blur', hideEffectTooltip);
      window.addEventListener('keydown', hideEffectTooltip);
    }

    function extractActiveEffects(enemy) {
      var list = [];
      if (!enemy || !enemy.wounds || typeof enemy.wounds !== 'object') return list;
      var order = DF.ENEMY_EFFECT_ORDER || ['stunned', 'bleeding', 'crippled_legs', 'crippled_arms'];
      var metaMap = DF.ENEMY_EFFECT_META || {};
      for (var i = 0; i < order.length; i++) {
        var id = order[i];
        var turns = enemy.wounds[id] || 0;
        if (turns > 0) {
          var meta = metaMap[id] || {
            id: id,
            name: id.toUpperCase(),
            shortName: id,
            shortEffect: '',
            tip: '',
            iconKey: null
          };
          list.push({ id: id, turns: turns, meta: meta });
        }
      }
      return list;
    }

    function syncEnemyIntentOverlay(hudList, state) {
      var layer = document.getElementById('enemy-intent-layer');
      if (!layer) return;
      bindEffectTooltipDelegation(layer);

      var cLeft = canvas.offsetLeft || 0;
      var cTop = canvas.offsetTop || 0;
      var cW = canvas.offsetWidth || 0;
      var cH = canvas.offsetHeight || 0;
      if (cW <= 0 || cH <= 0) {
        layer.innerHTML = '';
        hideEffectTooltip();
        return;
      }

      var entries = [];
      for (var i = 0; i < hudList.length; i++) {
        var info = hudList[i];
        var enemy = info.ref;
        if (!enemy || enemy.hp <= 0) continue;
        var activeEffects = extractActiveEffects(enemy);
        var maxDist = activeEffects.length > 0 ? 7.5 : 6.2;
        if ((!enemy.intent && activeEffects.length === 0) || info.dist > maxDist) continue;
        var maxHp = Math.max(1, enemy.maxHp || 1);
        var hp = clamp(enemy.hp || 0, 0, maxHp);
        if (hp >= maxHp && activeEffects.length === 0 && info.dist > 5.8 && !info.isHovered && !enemy.alerted) continue;

        var by = clamp(Math.round(info.topY - 9), 15, height - 20);
        var disp = null;
        if (enemy.intent) {
          disp = (DF.Combat && DF.Combat.formatEnemyIntentDisplay)
            ? DF.Combat.formatEnemyIntentDisplay(state, enemy, false)
            : { kind: enemy.intent.type || 'attack', action: enemy.intent.label || '', hasDamage: false, detailPrefix: '', resultText: '', detailSuffix: '', fullText: enemy.intent.label || '', finalDmg: 0 };
        }

        entries.push({
          enemy: enemy,
          info: info,
          by: by,
          disp: disp,
          effects: activeEffects
        });
      }

      // Reuse existing stack DOM nodes to avoid per-frame DOM churn
      while (layer.children.length > entries.length) {
        layer.removeChild(layer.lastChild);
      }
      while (layer.children.length < entries.length) {
        var stackEl = document.createElement('div');
        stackEl.className = 'enemy-hud-stack';
        stackEl.innerHTML =
          '<div class="enemy-intent-badge">' +
            '<div class="ei-head">' +
              '<span class="ei-action"></span>' +
              '<span class="ei-block hidden"></span>' +
            '</div>' +
            '<div class="ei-detail hidden"></div>' +
          '</div>' +
          '<div class="enemy-effects-row hidden"></div>';
        layer.appendChild(stackEl);
      }

      for (var j = 0; j < entries.length; j++) {
        var item = entries[j];
        var stack = layer.children[j];
        var badge = stack.firstChild;
        var effectsRow = stack.lastChild;
        var d = item.disp;
        var isFar = item.info.dist > 3.6;

        var stackCls = 'enemy-hud-stack' + (isFar ? ' is-far' : '');
        if (stack.className !== stackCls) stack.className = stackCls;

        var kind = d ? (d.kind || 'attack') : '';
        if (d) {
          var badgeCls = 'enemy-intent-badge kind-' + kind;
          if (badge.className !== badgeCls) badge.className = badgeCls;

          if (kind === 'stunned') {
            var stunTurns = (item.enemy.wounds && item.enemy.wounds.stunned > 0) ? item.enemy.wounds.stunned : 1;
            badge.setAttribute('data-effect-id', 'stunned');
            badge.setAttribute('data-turns', String(stunTurns));
          } else if (badge.hasAttribute('data-effect-id')) {
            badge.removeAttribute('data-effect-id');
            badge.removeAttribute('data-turns');
          }

          var actionEl = badge.firstChild.firstChild;
          var blockEl = badge.firstChild.lastChild;
          var detailEl = badge.lastChild;

          if (actionEl.textContent !== d.action) {
            actionEl.textContent = d.action;
          }

          if (item.enemy.block > 0) {
            var blkTxt = 'Suoja ' + item.enemy.block;
            if (blockEl.textContent !== blkTxt) blockEl.textContent = blkTxt;
            blockEl.classList.remove('hidden');
          } else {
            blockEl.classList.add('hidden');
          }

          var detailSig = d.hasDamage
            ? ('D|' + d.detailPrefix + '|' + d.resultText + '|' + d.detailSuffix + '|' + d.finalDmg)
            : ('T|' + (d.detailPrefix || ''));
          if (badge._detailSig !== detailSig) {
            badge._detailSig = detailSig;
            if (d.hasDamage) {
              detailEl.innerHTML = '';
              if (d.detailPrefix) {
                var preSpan = document.createElement('span');
                preSpan.className = 'ei-math';
                preSpan.textContent = d.detailPrefix;
                detailEl.appendChild(preSpan);
              }
              var resSpan = document.createElement('span');
              resSpan.className = 'ei-res' + (d.finalDmg === 0 ? ' is-zero' : '');
              resSpan.textContent = d.resultText;
              detailEl.appendChild(resSpan);
              if (d.detailSuffix) {
                var sufSpan = document.createElement('span');
                sufSpan.className = 'ei-suf';
                sufSpan.textContent = d.detailSuffix;
                detailEl.appendChild(sufSpan);
              }
              detailEl.classList.remove('hidden');
            } else if (d.detailPrefix) {
              detailEl.textContent = d.detailPrefix;
              detailEl.classList.remove('hidden');
            } else {
              detailEl.textContent = '';
              detailEl.classList.add('hidden');
            }
          }
        } else {
          if (!badge.classList.contains('hidden')) badge.classList.add('hidden');
          if (badge.hasAttribute('data-effect-id')) {
            badge.removeAttribute('data-effect-id');
            badge.removeAttribute('data-turns');
          }
        }

        // Render matching high-contrast enemy status effect badges (Verenvuoto, Rampa, Heikentynyt, Tainnoksissa)
        var visibleEffects = [];
        for (var efIdx = 0; efIdx < item.effects.length; efIdx++) {
          var ef = item.effects[efIdx];
          if (ef.id === 'stunned' && kind === 'stunned') continue;
          visibleEffects.push(ef);
        }

        var effSigParts = [];
        for (var es = 0; es < visibleEffects.length; es++) {
          effSigParts.push(visibleEffects[es].id + ':' + visibleEffects[es].turns);
        }
        var effSig = effSigParts.join('|');

        if (stack._effectsSig !== effSig) {
          stack._effectsSig = effSig;
          if (visibleEffects.length === 0) {
            effectsRow.innerHTML = '';
            effectsRow.classList.add('hidden');
          } else {
            effectsRow.innerHTML = '';
            for (var k = 0; k < visibleEffects.length; k++) {
              var eff = visibleEffects[k];
              var efBadge = document.createElement('div');
              efBadge.className = 'enemy-effect-badge effect-' + eff.id;
              efBadge.setAttribute('data-effect-id', eff.id);
              efBadge.setAttribute('data-turns', String(eff.turns));

              var head = document.createElement('div');
              head.className = 'ee-head';

              var iconUrl = (DF.Textures && DF.Textures.getKeywordIconDataUrl && eff.meta.iconKey)
                ? DF.Textures.getKeywordIconDataUrl(eff.meta.iconKey)
                : null;
              if (iconUrl) {
                var img = document.createElement('img');
                img.className = 'ee-icon';
                img.src = iconUrl;
                img.alt = '';
                head.appendChild(img);
              }

              var nameSpan = document.createElement('span');
              nameSpan.className = 'ee-name';
              nameSpan.textContent = eff.meta.name;
              head.appendChild(nameSpan);

              var turnSpan = document.createElement('span');
              turnSpan.className = 'ee-turns';
              turnSpan.textContent = eff.turns + 'v';
              head.appendChild(turnSpan);

              efBadge.appendChild(head);

              if (eff.meta.shortEffect) {
                var descDiv = document.createElement('div');
                descDiv.className = 'ee-desc';
                descDiv.textContent = eff.meta.shortEffect;
                efBadge.appendChild(descDiv);
              }

              effectsRow.appendChild(efBadge);
            }
            effectsRow.classList.remove('hidden');
          }
        }

        var sx = cLeft + (item.info.centerX / width) * cW;
        var sy = cTop + (item.by / height) * cH - 8;
        var halfW = Math.max(44, (stack.offsetWidth || 110) * 0.5);
        var minX = cLeft + halfW + 4;
        var maxX = cLeft + cW - halfW - 4;
        if (maxX < minX) sx = cLeft + cW * 0.5;
        else sx = clamp(sx, minX, maxX);
        sy = Math.max(cTop + (stack.offsetHeight || 38) + 26, sy);

        stack.style.left = Math.round(sx) + 'px';
        stack.style.top = Math.round(sy) + 'px';
      }

      // Keep floating effect tooltip synced or hide if its anchor disappeared
      if (effectTooltipAnchor) {
        if (!document.body.contains(effectTooltipAnchor) || !effectTooltipAnchor.getAttribute('data-effect-id')) {
          hideEffectTooltip();
        } else {
          positionEffectTooltip(effectTooltipAnchor);
        }
      }
    }

    function drawEnemyOverheadHUD(info) {
      var enemy = info.ref;
      if (!enemy) return;
      var maxHp = Math.max(1, enemy.maxHp || 1);
      var hp = clamp(enemy.hp || 0, 0, maxHp);
      var wounds = extractWounds(enemy.wounds);

      // Show HP bar whenever enemy is visible within 6 tiles, damaged, wounded, or hovered
      if (hp >= maxHp && wounds.length === 0 && info.dist > 5.8 && !info.isHovered && !enemy.alerted) {
        return;
      }

      var barW = clamp(Math.round(info.spriteWidth * 0.62), 28, 66);
      var barH = 5;
      var bx = clamp(Math.round(info.centerX - barW * 0.5), 4, width - barW - 4);
      var by = clamp(Math.round(info.topY - 9), 15, height - 20);

      // Dark backing & border (bright blue shield border when enemy has active block!)
      var hasBlk = (enemy.block || 0) > 0;
      ctx.fillStyle = hasBlk ? '#5cc6ff' : 'rgba(8, 6, 6, 0.85)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = hasBlk ? '#162d47' : '#3a1414';
      ctx.fillRect(bx, by, barW, barH);

      var fillW = Math.round((hp / maxHp) * barW);
      ctx.fillStyle = hp / maxHp > 0.4 ? '#c92626' : '#ff4422';
      ctx.fillRect(bx, by, fillW, barH);
      ctx.fillStyle = 'rgba(255, 200, 180, 0.32)';
      ctx.fillRect(bx, by, fillW, 1);

      // Visible blue shield strip across the bottom of the HP bar while block > 0
      if (hasBlk) {
        var blkW = Math.max(4, Math.min(barW, Math.round((enemy.block / maxHp) * barW * 2.2)));
        ctx.fillStyle = '#4fb8ff';
        ctx.fillRect(bx, by + barH - 2, blkW, 2);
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
        var emptyLayer = document.getElementById('enemy-intent-layer');
        if (emptyLayer && emptyLayer.children.length > 0) emptyLayer.innerHTML = '';
        hideEffectTooltip();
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
      var targetAngle = getLookInfo(player).angle;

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
        var turnStep = aDiff * rotFactor;
        rc.visAngle += turnStep;
        rc.turnSway = clamp(rc.turnSway * Math.exp(-9.5 * delta) - turnStep * 14.0, -6.0, 6.0);
        if (Math.abs(rc.turnSway) < 0.02) rc.turnSway = 0;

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
      var handBobX = Math.cos(rc.bobPhase) * 4.4 * rc.bobAmount;
      var handBobY = Math.sin(rc.bobPhase) * 4.2 * rc.bobAmount;

      var horizon = Math.floor(height * 0.5 + camBobY + shakeY);

      // Camera basis vectors (screen-Y-down: North=(0,-1), Right=East=(1,0))
      var dirX = Math.cos(rc.visAngle);
      var dirY = Math.sin(rc.visAngle);
      var planeX = -dirY * FOV_SCALE;
      var planeY = dirX * FOV_SCALE;

      // Compute dynamic torch / relic / spell lighting
      var isAcademy = dungeon.theme === 'academy';
      var light = computeLighting(state, rc.time);
      var lightR = light.r;
      var lightG = light.g;
      var lightB = light.b;
      var lightRad = light.radius;
      // Subtle arcane indigo-amber atmosphere in Dark Academy halls
      if (isAcademy && !light.hasTorch && !light.hasEmberEye && !light.hasLightBuff) {
        lightR *= 1.04;
        lightG *= 0.94;
        lightB *= 1.18;
      }
      var sconceLightR = isAcademy ? 1.12 : 1.15;
      var sconceLightG = isAcademy ? 0.78 : 0.72;
      var sconceLightB = isAcademy ? 0.56 : 0.34;
      var wallSconceLightR = isAcademy ? 1.14 : 1.18;
      var wallSconceLightG = isAcademy ? 0.80 : 0.74;
      var wallSconceLightB = isAcademy ? 0.58 : 0.35;

      // Cached texture pixel buffers (swapped cleanly per biome!)
      var walls = (isAcademy && DF.Textures.academyWalls && DF.Textures.academyWalls.length > 0)
        ? DF.Textures.academyWalls
        : DF.Textures.walls;
      var wallPix = [];
      for (var wi = 0; wi < walls.length; wi++) {
        wallPix.push(DF.Textures.getPixels(walls[wi]));
      }
      var relicWallCanvas = (isAcademy && DF.Textures.academyRelicWall) ? DF.Textures.academyRelicWall : DF.Textures.relicWall;
      var relicDoorCanvas = (isAcademy && DF.Textures.academyRelicDoor) ? DF.Textures.academyRelicDoor : DF.Textures.relicDoor;
      var woodDoorCanvas = (isAcademy && DF.Textures.academyWoodDoor) ? DF.Textures.academyWoodDoor : DF.Textures.woodDoor;
      var floorCanvas = (isAcademy && DF.Textures.academyFloor) ? DF.Textures.academyFloor : DF.Textures.floor;
      var ceilCanvas = (isAcademy && DF.Textures.academyCeiling) ? DF.Textures.academyCeiling : DF.Textures.ceiling;

      var relicWallPix = relicWallCanvas ? DF.Textures.getPixels(relicWallCanvas) : null;
      var relicDoorPix = relicDoorCanvas ? DF.Textures.getPixels(relicDoorCanvas) : null;
      var woodDoorPix = woodDoorCanvas ? DF.Textures.getPixels(woodDoorCanvas) : null;
      var stairsWallPix = DF.Textures.stairsWall ? DF.Textures.getPixels(DF.Textures.stairsWall) : null;
      var floorPix = DF.Textures.getPixels(floorCanvas);
      var ceilPix = DF.Textures.getPixels(ceilCanvas);

      var wallTile = DF.TILE ? DF.TILE.WALL : 1;

      // Resolve wall-mounted stairs anchor (backward-compatible with older saves lacking wallX/wallY!)
      var stairsObj = dungeon.stairs;
      if (stairsObj && stairsObj.x !== undefined && stairsObj.y !== undefined && stairsObj.wallX === undefined) {
        var bestSw = null;
        var bestSwScore = -999;
        for (var sd0 = 0; sd0 < 4; sd0++) {
          var swx0 = stairsObj.x + DF.DIRS[sd0].dx;
          var swy0 = stairsObj.y + DF.DIRS[sd0].dy;
          if (swy0 >= 0 && swy0 < mapH && swx0 >= 0 && swx0 < mapW && grid[swy0][swx0] === wallTile) {
            var fdx0 = -DF.DIRS[sd0].dx;
            var fdy0 = -DF.DIRS[sd0].dy;
            var sc0 = 0;
            for (var stp0 = 1; stp0 <= 4; stp0++) {
              var cx0 = stairsObj.x + fdx0 * stp0;
              var cy0 = stairsObj.y + fdy0 * stp0;
              if (cy0 >= 0 && cy0 < mapH && cx0 >= 0 && cx0 < mapW && grid[cy0][cx0] !== wallTile) {
                sc0 += (stp0 === 1 ? 10 : 3);
              } else {
                break;
              }
            }
            if (sc0 > bestSwScore) {
              bestSwScore = sc0;
              bestSw = { wallX: swx0, wallY: swy0, faceDx: fdx0, faceDy: fdy0 };
            }
          }
        }
        // Fallback for old saves where stairs spawned away from a wall: slide mount onto nearest room wall
        if (!bestSw) {
          for (var sd1 = 0; sd1 < 4 && !bestSw; sd1++) {
            for (var dist1 = 1; dist1 <= 6; dist1++) {
              var wx1 = stairsObj.x + DF.DIRS[sd1].dx * dist1;
              var wy1 = stairsObj.y + DF.DIRS[sd1].dy * dist1;
              if (wy1 < 0 || wy1 >= mapH || wx1 < 0 || wx1 >= mapW) break;
              if (grid[wy1][wx1] === wallTile) {
                var fx1 = wx1 - DF.DIRS[sd1].dx;
                var fy1 = wy1 - DF.DIRS[sd1].dy;
                if (grid[stairsObj.y] && grid[stairsObj.y][stairsObj.x] === DF.TILE.STAIRS) {
                  grid[stairsObj.y][stairsObj.x] = DF.TILE.FLOOR;
                }
                stairsObj.x = fx1;
                stairsObj.y = fy1;
                if (grid[fy1]) grid[fy1][fx1] = DF.TILE.STAIRS;
                bestSw = { wallX: wx1, wallY: wy1, faceDx: -DF.DIRS[sd1].dx, faceDy: -DF.DIRS[sd1].dy };
                break;
              }
            }
          }
        }
        if (bestSw) {
          stairsObj.wallX = bestSw.wallX;
          stairsObj.wallY = bestSw.wallY;
          stairsObj.faceDx = bestSw.faceDx;
          stairsObj.faceDy = bestSw.faceDy;
        }
      }
      var hasWallStairs = !!(stairsObj && stairsObj.wallX !== undefined && stairsWallPix);
      var stairsHitBounds = null;

      // Animate & index dungeon doors (double-leaf sliding golden Treasure Room doors)
      var rawDoors = dungeon.doors || [];
      var doorLookup = null;
      var hasActiveDoors = false;
      var doorHitBounds = {};
      if (rawDoors.length > 0) {
        doorLookup = {};
        for (var dr0 = 0; dr0 < rawDoors.length; dr0++) {
          var dObj = rawDoors[dr0];
          if (dObj.openProgress === undefined) dObj.openProgress = dObj.opened ? 1 : 0;
          if (dObj.opened && dObj.openProgress < 1) {
            dObj.openProgress = Math.min(1, dObj.openProgress + delta / 0.44);
          } else if (!dObj.opened && dObj.openProgress > 0) {
            dObj.openProgress = Math.max(0, dObj.openProgress - delta / 0.44);
          }
          if (dObj.openProgress < 0.99) {
            doorLookup[dObj.x + ',' + dObj.y] = dObj;
            hasActiveDoors = true;
          }
        }
      }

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

      // Subtle localized glow around the Relic Room pedestal (keeps room moody, not over-lit!)
      if (dungeon.pedestal && dungeon.pedestal.x !== undefined) {
        var pedLight = dungeon.pedestal;
        var pedLx = pedLight.x + 0.5;
        var pedLy = pedLight.y + 0.5;
        var pdx0 = pedLx - rc.visX;
        var pdy0 = pedLy - rc.visY;
        if (pdx0 * pdx0 + pdy0 * pdy0 <= 144) {
          var pedHasItem = !!(pedLight.items && pedLight.items.length > 0);
          if (pedHasItem) {
            var pf = 1.0 + Math.sin(rc.time * 2.8) * 0.05;
            var prad = 2.4 * pf;
            activeTorches.push({
              x: pedLx,
              y: pedLy,
              rad: prad,
              radSq: prad * prad,
              invRad: 1 / prad,
              flicker: 0.42 * pf
            });
          }
        }
      }

      // Faint subtle light near closed Relic Room door so its silhouette is legible in darkness
      for (var dl0 = 0; dl0 < rawDoors.length; dl0++) {
        var dlObj = rawDoors[dl0];
        if (dlObj.opened || (dlObj.kind && dlObj.kind !== 'relic')) continue;
        var dlx = dlObj.x + 0.5;
        var dly = dlObj.y + 0.5;
        var dldx = dlx - rc.visX;
        var dldy = dly - rc.visY;
        if (dldx * dldx + dldy * dldy <= 100) {
          var df = 1.0 + Math.sin(rc.time * 3.0 + dl0) * 0.04;
          var drad = 1.8 * df;
          activeTorches.push({
            x: dlx,
            y: dly,
            rad: drad,
            radSq: drad * drad,
            invRad: 1 / drad,
            flicker: 0.24 * df
          });
        }
      }

      // Faint subtle ambient glow at the wall-mounted stairs archway so its silhouette is legible in darkness
      if (hasWallStairs) {
        var stLx = stairsObj.x + 0.5;
        var stLy = stairsObj.y + 0.5;
        var stDx = stLx - rc.visX;
        var stDy = stLy - rc.visY;
        if (stDx * stDx + stDy * stDy <= 121) {
          var stf = 1.0 + Math.sin(rc.time * 2.6) * 0.04;
          var stRad = 2.0 * stf;
          activeTorches.push({
            x: stLx,
            y: stLy,
            rad: stRad,
            radSq: stRad * stRad,
            invRad: 1 / stRad,
            flicker: 0.26 * stf
          });
        }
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
            var cr = srcData[sIdx] * (localShade * lightR + wtBoost * sconceLightR);
            var cg = srcData[sIdx + 1] * (localShade * lightG + wtBoost * sconceLightG);
            var cb = srcData[sIdx + 2] * (localShade * lightB + wtBoost * sconceLightB);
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
        var hitDoor = null;
        var doorPerpDist = 0;
        var doorWallX = 0;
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
          } else if (hasActiveDoors) {
            var drHit = doorLookup[mapX + ',' + mapY];
            if (drHit) {
              var openP = drHit.openProgress || 0;
              var tDoor = -1;
              var uDoor = -1;
              var dSide = 0;
              if (drHit.axis === 'ew') {
                if (Math.abs(rdy) > 1e-6) {
                  tDoor = (mapY + 0.5 - rc.visY) / rdy;
                  var hxD = rc.visX + tDoor * rdx;
                  if (tDoor > 0.05 && hxD >= mapX && hxD < mapX + 1) {
                    uDoor = hxD - mapX;
                    dSide = 1;
                  }
                }
              } else {
                if (Math.abs(rdx) > 1e-6) {
                  tDoor = (mapX + 0.5 - rc.visX) / rdx;
                  var hyD = rc.visY + tDoor * rdy;
                  if (tDoor > 0.05 && hyD >= mapY && hyD < mapY + 1) {
                    uDoor = hyD - mapY;
                    dSide = 0;
                  }
                }
              }
              if (uDoor >= 0) {
                if (drHit.kind === 'wood') {
                  if (uDoor >= openP) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor - openP;
                    side = dSide;
                  }
                } else {
                  var halfOpen = openP * 0.5;
                  if (uDoor <= 0.5 - halfOpen) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor + halfOpen;
                    side = dSide;
                  } else if (uDoor >= 0.5 + halfOpen) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor - halfOpen;
                    side = dSide;
                  }
                }
              }
            }
          }
        }

        var perpDist = hitDoor ? doorPerpDist : (side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY);
        if (perpDist < 0.05) perpDist = 0.05;
        zBuffer[col] = perpDist;

        var lineH = Math.floor(height / perpDist);
        var drawStart = Math.floor(horizon - lineH * 0.5);
        var drawEnd = drawStart + lineH;
        var yStart = drawStart < 0 ? 0 : drawStart;
        var yEnd = drawEnd >= height ? height - 1 : drawEnd;

        // Track clickable screen bounds for closed doors
        if (hitDoor && !hitDoor.opened) {
          var db = doorHitBounds[hitDoor.id];
          if (!db) {
            doorHitBounds[hitDoor.id] = {
              ref: hitDoor,
              minX: col,
              maxX: col,
              minY: yStart,
              maxY: yEnd,
              minDist: perpDist
            };
          } else {
            if (col < db.minX) db.minX = col;
            if (col > db.maxX) db.maxX = col;
            if (yStart < db.minY) db.minY = yStart;
            if (yEnd > db.maxY) db.maxY = yEnd;
            if (perpDist < db.minDist) db.minDist = perpDist;
          }
        }

        // Check if this wall hit is the exact room-facing wall face where the stairs are mounted!
        var isStairsWallHit = false;
        if (!hitDoor && hasWallStairs && mapX === stairsObj.wallX && mapY === stairsObj.wallY) {
          if (
            (stairsObj.faceDx === 1 && side === 0 && rdx < 0) ||
            (stairsObj.faceDx === -1 && side === 0 && rdx > 0) ||
            (stairsObj.faceDy === 1 && side === 1 && rdy < 0) ||
            (stairsObj.faceDy === -1 && side === 1 && rdy > 0)
          ) {
            isStairsWallHit = true;
            if (!stairsHitBounds) {
              stairsHitBounds = {
                ref: stairsObj,
                minX: col,
                maxX: col,
                minY: yStart,
                maxY: yEnd,
                minDist: perpDist
              };
            } else {
              if (col < stairsHitBounds.minX) stairsHitBounds.minX = col;
              if (col > stairsHitBounds.maxX) stairsHitBounds.maxX = col;
              if (yStart < stairsHitBounds.minY) stairsHitBounds.minY = yStart;
              if (yEnd > stairsHitBounds.maxY) stairsHitBounds.maxY = yEnd;
              if (perpDist < stairsHitBounds.minDist) stairsHitBounds.minDist = perpDist;
            }
          }
        }

        var sideShade = (hitDoor || isStairsWallHit) ? 0.94 : (side === 1 ? 0.76 : 1.0);
        var wallShade = computeShade(perpDist, lightRad) * sideShade;
        var hitWorldX = rc.visX + perpDist * rdx;
        var hitWorldY = rc.visY + perpDist * rdy;
        var wallTorchBoost = numActiveTorches > 0 ? sampleWallTorchLight(hitWorldX, hitWorldY) * (side === 1 ? 0.88 : 1.0) : 0;

        if (!isStairsWallHit && wallShade <= 0.004 && wallTorchBoost <= 0.004) {
          for (var wy0 = yStart; wy0 <= yEnd; wy0++) {
            var wIdx0 = (wy0 * width + col) * 4;
            frameData[wIdx0] = 3;
            frameData[wIdx0 + 1] = 3;
            frameData[wIdx0 + 2] = 4;
            frameData[wIdx0 + 3] = 255;
          }
          continue;
        }

        // Deterministic wall variant per tile coordinate (or wooden/Relic door / wall-mounted stairs / gilded sanctuary stone!)
        var wallIdx = (((mapX * 7 + mapY * 13) % numWalls) + numWalls) % numWalls;
        var isRelicDoorHit = !!(hitDoor && (!hitDoor.kind || hitDoor.kind === 'relic'));
        var doorTex = isRelicDoorHit ? relicDoorPix : (woodDoorPix || relicDoorPix);
        var isGilded = !hitDoor && !isStairsWallHit && !!(relicWallPix && DF.Dungeon && DF.Dungeon.isRelicWall && DF.Dungeon.isRelicWall(dungeon, mapX, mapY));
        var wTex = (hitDoor && doorTex) ? doorTex : (isStairsWallHit ? stairsWallPix : (isGilded ? relicWallPix : wallPix[wallIdx]));
        var wData = wTex.data;
        var texW = wTex.width;
        var texH = wTex.height;

        var wallX;
        var texX;
        if (hitDoor) {
          wallX = clamp(doorWallX, 0, 0.999);
          texX = clamp(Math.floor(wallX * texW), 0, texW - 1);
        } else {
          wallX = side === 0 ? rc.visY + perpDist * rdy : rc.visX + perpDist * rdx;
          wallX -= Math.floor(wallX);
          texX = Math.floor(wallX * texW);
          if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) {
            texX = texW - texX - 1;
          }
          texX = clamp(texX, 0, texW - 1);
        }

        var texStep = texH / lineH;
        var texPos = (yStart - drawStart) * texStep;

        var rMult = wallShade * lightR + wallTorchBoost * wallSconceLightR;
        var gMult = wallShade * lightG + wallTorchBoost * wallSconceLightG;
        var bMult = wallShade * lightB + wallTorchBoost * wallSconceLightB;

        for (var wy = yStart; wy <= yEnd; wy++) {
          var texY = clamp(texPos | 0, 0, texH - 1);
          texPos += texStep;
          var tIdx = (texY * texW + texX) * 4;
          var fIdx = (wy * width + col) * 4;

          // Keep the cold-blue carved descent rune on the stairs keystone self-luminous in darkness!
          if (isStairsWallHit && texY < texH * 0.22 && wData[tIdx + 2] > 195 && wData[tIdx] < 165) {
            var runeGlow = Math.max(0.55, 1.05 - perpDist * 0.05);
            frameData[fIdx] = Math.min(255, wData[tIdx] * runeGlow);
            frameData[fIdx + 1] = Math.min(255, wData[tIdx + 1] * runeGlow);
            frameData[fIdx + 2] = Math.min(255, wData[tIdx + 2] * runeGlow);
            frameData[fIdx + 3] = 255;
            continue;
          }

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
                : (en.templateId === 'boss_minotaur' ? 'boss_minotaur'
                  : (en.templateId === 'dark_wizard' ? 'dark_wizard' : 'orc')))));
        var spriteKey = baseKey;
        if (en.hurtTimer && en.hurtTimer > 0) spriteKey = baseKey + '_hurt';
        else if (en.attackTimer && en.attackTimer > 0) spriteKey = baseKey + '_attack';

        // Subtle idle menace bob (floating hover for ghost, skitter for spiders, heavy stomp for minotaur)
        var isGhost = baseKey === 'ghost';
        var isMinotaur = baseKey === 'boss_minotaur';
        var isWizard = baseKey === 'dark_wizard';
        var bobSpeed = isGhost ? 2.4 : (isWizard ? 2.6 : (isMinotaur ? (en.bossPhase >= 2 ? 3.8 : 2.5) : ((baseKey === 'spider' || baseKey === 'mini_spider') ? 5.6 : 3.4)));
        var bobAmp = isGhost ? 0.042 : (isWizard ? 0.016 : (isMinotaur ? 0.014 : 0.015));
        var enBob = Math.sin(rc.time * bobSpeed + ei * 1.7) * bobAmp;
        var eScaleW = baseKey === 'skeleton' ? 0.80 : (baseKey === 'spider' ? 0.92 : (baseKey === 'mini_spider' ? 0.48 : (isGhost ? 0.84 : (isWizard ? 0.82 : (isMinotaur ? 1.06 : 0.78)))));
        var eScaleH = baseKey === 'skeleton' ? 0.96 : (baseKey === 'spider' ? 0.78 : (baseKey === 'mini_spider' ? 0.44 : (isGhost ? 0.96 : (isWizard ? 0.98 : (isMinotaur ? 1.12 : 0.94)))));
        var eVMove  = baseKey === 'spider' ? 0.14 : (baseKey === 'mini_spider' ? 0.30 : (isGhost ? -0.02 : (isWizard ? 0.02 : (isMinotaur ? -0.03 : 0.04))));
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
          isMinotaur: isMinotaur,
          isWizard: isWizard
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

      // Wall torches / Gothic candelabras mounted flush on walls
      var sconcePrefix = isAcademy ? 'wall_candelabra_' : 'wall_torch_';
      for (var wti = 0; wti < rawWallTorches.length; wti++) {
        var wtRef = rawWallTorches[wti];
        var fIdxT = Math.floor(rc.time * 8 + (wtRef.phase || 0)) % 3;
        spriteList.push({
          type: 'wall_torch',
          id: wtRef.id,
          ref: wtRef,
          x: wtRef.x,
          y: wtRef.y,
          sprite: DF.Textures.sprites[sconcePrefix + fIdxT] || DF.Textures.sprites.wall_torch_0,
          scaleW: isAcademy ? 0.42 : 0.34,
          scaleH: 0.56,
          vMove: -0.10
        });
      }

      // Isaac-style Relic Room Pedestal + Floating Glowing Magic Relic!
      if (dungeon.pedestal && dungeon.pedestal.x !== undefined && dungeon.pedestal.y !== undefined) {
        var ped = dungeon.pedestal;
        var pedX = ped.x + 0.5;
        var pedY = ped.y + 0.5;
        spriteList.push({
          type: 'pedestal',
          id: ped.id || 'pedestal',
          ref: ped,
          x: pedX,
          y: pedY,
          sprite: DF.Textures.sprites.pedestal,
          scaleW: 0.62,
          scaleH: 0.64,
          vMove: 0.21
        });
        if (ped.items && ped.items.length > 0) {
          var pedRelic = ped.items[0];
          var relicIcon = (pedRelic && pedRelic.icon && DF.Textures.icons[pedRelic.icon])
            ? DF.Textures.icons[pedRelic.icon]
            : null;
          if (relicIcon) {
            // Nudge floating relic 0.02 tiles toward camera so it always sorts cleanly in front of pedestal top
            var rdxC = rc.visX - pedX;
            var rdyC = rc.visY - pedY;
            var rLen = Math.hypot(rdxC, rdyC) || 1;
            spriteList.push({
              type: 'pedestal',
              id: (ped.id || 'pedestal') + '_relic',
              ref: ped,
              x: pedX + (rdxC / rLen) * 0.02,
              y: pedY + (rdyC / rLen) * 0.02,
              sprite: relicIcon,
              scaleW: 0.36,
              scaleH: 0.36,
              vMove: -0.14 + Math.sin(rc.time * 3.0) * 0.045,
              isRelicFloat: true
            });
          }
        }
      }

      // Stairs fallback billboard ONLY if no adjacent wall exists (normally mounted flat into the stone wall!)
      if (!hasWallStairs && dungeon.stairs && dungeon.stairs.x !== undefined && dungeon.stairs.y !== undefined) {
        spriteList.push({
          type: 'stairs',
          id: 'stairs',
          ref: dungeon.stairs,
          x: dungeon.stairs.x + 0.5,
          y: dungeon.stairs.y + 0.5,
          sprite: DF.Textures.sprites.stairs,
          scaleW: 0.88,
          scaleH: 0.98,
          vMove: 0.01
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
        if (transformY > lightRad + 1.8 && spTorchBoost <= 0.02 && sp.type !== 'wall_torch' && !sp.isRelicFloat) continue;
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
        if (spShade <= 0.005 && spTorchBoost <= 0.01 && sp.type !== 'wall_torch' && !sp.isRelicFloat) continue;

        var spData = spPix.data;
        var spTexW = spPix.width;
        var spTexH = spPix.height;

        var srMult = (spShade * lightR + spTorchBoost * sconceLightR) * (sp.isHurt ? 1.35 : 1.0);
        var sgMult = (spShade * lightG + spTorchBoost * sconceLightG) * (sp.isHurt ? 0.62 : 1.0);
        var sbMult = (spShade * lightB + spTorchBoost * sconceLightB) * (sp.isHurt ? 0.62 : 1.0);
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

            // Keep glowing eyes (orc/skeleton red-gold, spider toxic-green, ghost ethereal glow), wall torch flames, floating relics & bright rune glints self-luminous in darkness!
            var isGlowPixel =
              sp.isRelicFloat ||
              (sp.type === 'wall_torch' && sty < spTexH * 0.46 && pr > 145 && pr > pb * 1.35) ||
              (sp.type === 'wall_torch' && isAcademy && pb > 180 && pr > 110) ||
              (sp.type === 'enemy' && pr > 205 && pg < 235 && pb < 105 && sty < spTexH * 0.28) ||
              (sp.type === 'enemy' && pg > 195 && pr < 165 && pb < 110 && sty > spTexH * 0.48) ||
              (sp.isGhost && pb > 155) ||
              (sp.isWizard && pb > 185 && sty < spTexH * 0.36) ||
              (sp.isMinotaur && pr > 200 && pg < 95 && pb < 80 && sty < spTexH * 0.32) ||
              (sp.type === 'stairs' && pb > 200 && sty < spTexH * 0.22);

            var outR, outG, outB;
            if (isGlowPixel) {
              var glowBoost = sp.isRelicFloat
                ? Math.max(0.70, 1.18 - transformY * 0.045)
                : (sp.type === 'wall_torch'
                  ? Math.max(0.55, 1.15 - transformY * 0.06)
                  : (sp.isGhost ? Math.max(spShade, 0.68) : Math.max(spShade, 0.58)));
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
            var onScreenW = clipEndX - clipStartX + 1;
            var centerOk = spriteScreenX >= 0 && spriteScreenX < width && transformY < zBuffer[spriteScreenX];
            var hasGridLos = !(DF.Dungeon && DF.Dungeon.hasLineOfSight) ||
              DF.Dungeon.hasLineOfSight(dungeon, state.player.x, state.player.y, sp.ref.x, sp.ref.y);
            var hasCamLos = hasClearCameraRay(grid, mapW, mapH, wallTile, rc.visX, rc.visY, sp.x, sp.y);
            var enoughCols = visCols >= Math.max(4, Math.floor(onScreenW * 0.25));
            var litEnough = spShade > 0.08 || spTorchBoost > 0.06 || transformY <= 2.4;

            if (centerOk && hasGridLos && hasCamLos && enoughCols && litEnough) {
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
      }

      // Register clickable hitboxes for visible closed doors
      var doorHitKeys = Object.keys(doorHitBounds);
      for (var dhk = 0; dhk < doorHitKeys.length; dhk++) {
        var dhb = doorHitBounds[doorHitKeys[dhk]];
        if (dhb.maxX - dhb.minX >= 3 && dhb.maxY - dhb.minY >= 6) {
          hitboxes.push({
            type: 'door',
            id: dhb.ref.id,
            ref: dhb.ref,
            dist: dhb.minDist,
            screenX: dhb.minX,
            screenY: dhb.minY,
            width: dhb.maxX - dhb.minX + 1,
            height: dhb.maxY - dhb.minY + 1
          });
        }
      }

      // Register clickable hitbox for wall-mounted stairs archway
      if (stairsHitBounds && stairsHitBounds.maxX - stairsHitBounds.minX >= 3 && stairsHitBounds.maxY - stairsHitBounds.minY >= 6) {
        hitboxes.push({
          type: 'stairs',
          id: 'stairs',
          ref: stairsHitBounds.ref,
          dist: stairsHitBounds.minDist,
          screenX: stairsHitBounds.minX,
          screenY: stairsHitBounds.minY,
          width: stairsHitBounds.maxX - stairsHitBounds.minX + 1,
          height: stairsHitBounds.maxY - stairsHitBounds.minY + 1
        });
      }

      // Store hitboxes sorted near-to-far for quick inspection
      hitboxes.sort(function (a, b) {
        return a.dist - b.dist;
      });
      rc.hitboxes = hitboxes;

      // =====================================================================
      // 4. FIRST-PERSON HANDS & WEAPONS BLITTED DIRECTLY INTO frameData
      //    (BEFORE 4x4 BAYER DITHERING SO LIGHTING & PIXELS ARE 100% COHESIVE)
      // =====================================================================
      var inv = state.inventory || {};
      var leftItem = inv.leftHand || null;
      var rightItem = inv.rightHand || null;
      var rightDef = getItemDef(rightItem);
      var leftDef = getItemDef(leftItem);
      var rightIsTwoHanded = !!(rightDef && rightDef.hands === 2);
      var leftIsTwoHanded = !!(leftDef && leftDef.hands === 2);

      // Avoid drawing duplicate weapon if 2H item occupies both hand references
      var skipLeft = rightIsTwoHanded && (!leftItem || leftItem === rightItem || leftItem === 'occupied');
      var skipRight = leftIsTwoHanded && (!rightItem || rightItem === leftItem || rightItem === 'occupied');

      var raceId = (state.player && state.player.raceId) || 'ihminen';
      var classId = (state.player && state.player.classId) || 'soturi';
      var coatItem = inv.worn && inv.worn.coat;
      var coatDef = getItemDef(coatItem);
      var coatIcon = (coatDef && coatDef.icon) || (coatItem && coatItem.icon) || 'none';
      var vmOpts = { raceId: raceId, coat: coatIcon, classId: classId };
      var camWallTorch = numActiveTorches > 0 ? sampleWallTorchLight(rc.visX, rc.visY) : 0;

      var handOverlays = [];
      if (!skipLeft) {
        var leftOv = renderFirstPersonHandToFrame(
          'left', leftItem, skipRight ? null : rightItem,
          rc.leftSwing, handBobX, handBobY, light, camWallTorch, vmOpts, state
        );
        if (leftOv) handOverlays.push(leftOv);
      }
      if (!skipRight) {
        var rightOv = renderFirstPersonHandToFrame(
          'right', rightItem, skipLeft ? null : leftItem,
          rc.rightSwing, handBobX, handBobY, light, camWallTorch, vmOpts, state
        );
        if (rightOv) handOverlays.push(rightOv);
      }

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
      // 5. OVERHEAD ENEMY HP BARS & WOUND PIPS
      // =====================================================================
      for (var eh = 0; eh < enemyHudList.length; eh++) {
        drawEnemyOverheadHUD(enemyHudList[eh]);
      }
      syncEnemyIntentOverlay(enemyHudList, state);

      // =====================================================================
      // 6. PIXEL-EXACT DYNAMIC FLAME & ARCANE OVERLAYS ON HELD HANDS
      // =====================================================================
      for (var ho = 0; ho < handOverlays.length; ho++) {
        var ov = handOverlays[ho];
        if (ov.kind === 'torch') {
          drawTorchFlame(ov.x, ov.y, rc.time, ov.scale);
        } else if (ov.kind === 'arcane') {
          drawArcaneSparks(ov.x, ov.y, rc.time, ov.theme || (ov.isFire ? 'fire' : 'arcane'));
        }
      }

      // =====================================================================
      // 7. VIGNETTE, SUBTLE CROSSHAIR & DAMAGE/SPELL FLASH
      // =====================================================================
      ctx.drawImage(vignetteCanvas, 0, 0);

      // Subtle center reticle
      var cx = Math.floor(width * 0.5);
      var cy = Math.floor(height * 0.5);
      ctx.fillStyle = 'rgba(215, 200, 175, 0.35)';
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

  // =========================================================================
  // TITLE SCREEN: ENDLESS 3D DREAM-LABYRINTH RAYCASTER
  // =========================================================================
  function createTitleRenderer(canvas) {
    if (!canvas) return null;
    if (DF.Textures && !DF.Textures.initialized) {
      DF.Textures.init();
    }

    var W = canvas.width || 320;
    var H = canvas.height || 180;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    var frameImg = ctx.createImageData(W, H);
    var frameData = frameImg.data;
    var zBuffer = new Float32Array(W);

    // 19x19 endless mossy labyrinth with side alcoves, doorway niches, and dark branches
    var GRID = [
      [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
      [1,1,1,0,1,1,1,1,0,1,1,0,1,1,0,1,1,1,1],
      [1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1],
      [1,1,0,1,1,1,0,1,1,0,1,0,1,0,1,0,1,1,1],
      [1,0,0,1,1,1,0,1,1,1,1,0,1,1,1,0,0,1,1],
      [1,1,0,1,1,1,1,1,1,1,1,1,1,1,1,0,1,1,1],
      [1,1,0,0,0,0,0,0,0,1,1,0,0,0,0,0,1,1,1],
      [1,1,1,1,0,1,1,1,0,1,1,0,1,1,1,1,1,1,1],
      [1,1,1,1,1,1,0,0,0,1,1,0,0,0,1,1,1,1,1],
      [1,1,1,1,0,1,1,1,0,1,1,0,1,1,1,1,1,1,1],
      [1,1,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,1,1],
      [1,1,0,1,1,1,1,1,1,1,1,1,1,0,1,1,0,1,1],
      [1,0,0,1,1,0,1,1,1,1,1,1,0,1,1,1,0,0,1],
      [1,1,0,1,1,0,1,1,0,1,1,1,0,1,1,1,0,1,1],
      [1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1],
      [1,1,1,1,0,1,1,1,1,0,1,0,1,1,0,1,1,1,1],
      [1,1,1,1,0,1,1,1,1,0,1,1,1,1,1,1,1,1,1],
      [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
      [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
    ];
    var MAP_H = GRID.length;
    var MAP_W = GRID[0].length;

    // Closed 72-tile orthogonal waypoint loop (tile centers)
    var WAYPOINTS = [
      [2.5, 2.5], [15.5, 2.5], [15.5, 6.5], [11.5, 6.5],
      [11.5, 10.5], [16.5, 10.5], [16.5, 14.5], [2.5, 14.5],
      [2.5, 10.5], [8.5, 10.5], [8.5, 6.5], [2.5, 6.5]
    ];

    // Precompute segment cumulative arc lengths
    var segLens = [];
    var segCum = [0];
    var totalLoopLen = 0;
    for (var wi = 0; wi < WAYPOINTS.length; wi++) {
      var a = WAYPOINTS[wi];
      var b = WAYPOINTS[(wi + 1) % WAYPOINTS.length];
      var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segLens.push(len);
      totalLoopLen += len;
      segCum.push(totalLoopLen);
    }

    function sampleLoopRaw(s) {
      var u = ((s % totalLoopLen) + totalLoopLen) % totalLoopLen;
      for (var i = 0; i < segLens.length; i++) {
        if (u <= segCum[i + 1] || i === segLens.length - 1) {
          var t = segLens[i] > 0 ? (u - segCum[i]) / segLens[i] : 0;
          var p0 = WAYPOINTS[i];
          var p1 = WAYPOINTS[(i + 1) % WAYPOINTS.length];
          return {
            x: p0[0] + (p1[0] - p0[0]) * t,
            y: p0[1] + (p1[1] - p0[1]) * t
          };
        }
      }
      return { x: WAYPOINTS[0][0], y: WAYPOINTS[0][1] };
    }

    // Subtle 3-point smoothed position (max corner cut < 0.16 tiles -> safe from walls!)
    function sampleLoopSmooth(s) {
      var pPrev = sampleLoopRaw(s - 0.18);
      var pMid  = sampleLoopRaw(s);
      var pNext = sampleLoopRaw(s + 0.18);
      return {
        x: pPrev.x * 0.22 + pMid.x * 0.56 + pNext.x * 0.22,
        y: pPrev.y * 0.22 + pMid.y * 0.56 + pNext.y * 0.22
      };
    }

    // Atmospheric wall torches mounted strictly on solid corridor walls
    var WALL_TORCHES = [
      { x: 5.5,  y: 2.08, phase: 0.4 },
      { x: 7.5,  y: 2.92, phase: 1.8 },
      { x: 10.5, y: 2.92, phase: 3.1 },
      { x: 13.5, y: 2.08, phase: 4.3 },
      { x: 15.92, y: 5.5, phase: 1.5 },
      { x: 12.5, y: 6.08, phase: 3.7 },
      { x: 11.08, y: 8.5, phase: 5.2 },
      { x: 14.5, y: 10.08, phase: 0.9 },
      { x: 16.08, y: 13.5, phase: 2.8 },
      { x: 13.5, y: 14.92, phase: 4.6 },
      { x: 7.5,  y: 14.08, phase: 1.2 },
      { x: 3.5,  y: 14.92, phase: 3.3 },
      { x: 2.08, y: 11.5, phase: 5.8 },
      { x: 5.5,  y: 10.92, phase: 2.4 },
      { x: 8.92, y: 8.5,  phase: 4.1 },
      { x: 5.5,  y: 6.08, phase: 0.7 },
      { x: 2.92, y: 4.5,  phase: 3.9 }
    ];

    // Subtle background props tucked into side alcoves (stairs are now wall-mounted on alcove back walls!)
    var STATIC_PROPS = [
      { x: 6.5,  y: 4.5,  spriteKey: 'chest_closed', scaleW: 0.55, scaleH: 0.55, vMove: 0.28 },
      { x: 5.5,  y: 12.5, spriteKey: 'chest_closed', scaleW: 0.55, scaleH: 0.55, vMove: 0.28 }
    ];

    // Wall-mounted descending crypt stairs carved into alcove back walls (never billboard/follow the camera!)
    var TITLE_STAIRS_WALLS = {
      '11,5': { faceDx: 0, faceDy: -1 },
      '9,17': { faceDx: 0, faceDy: -1 }
    };

    // Side-wall dungeon doors recessed slightly into side doorways/alcoves (never blocking the camera path)
    var TITLE_DOORS = [
      // Opening top hall (y=2) — left (north) & right (south) sides
      { x: 3,  y: 1,  axis: 'ew', planeOffset: 0.82, kind: 'wood',  openProgress: 0 },
      { x: 8,  y: 1,  axis: 'ew', planeOffset: 0.82, kind: 'wood',  openProgress: 0 },
      { x: 11, y: 1,  axis: 'ew', planeOffset: 0.82, kind: 'wood',  openProgress: 0.10 },
      { x: 14, y: 1,  axis: 'ew', planeOffset: 0.82, kind: 'relic', openProgress: 0 },
      { x: 9,  y: 3,  axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 13, y: 3,  axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      // East & West vertical halls
      { x: 16, y: 4,  axis: 'ns', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 1,  y: 4,  axis: 'ns', planeOffset: 0.82, kind: 'relic', openProgress: 0 },
      { x: 12, y: 8,  axis: 'ns', planeOffset: 0.18, kind: 'wood',  openProgress: 0.12 },
      { x: 7,  y: 8,  axis: 'ns', planeOffset: 0.82, kind: 'wood',  openProgress: 0.15 },
      { x: 17, y: 12, axis: 'ns', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 1,  y: 12, axis: 'ns', planeOffset: 0.82, kind: 'wood',  openProgress: 0 },
      // Middle corridors (y=6 and y=10)
      { x: 4,  y: 7,  axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 4,  y: 9,  axis: 'ew', planeOffset: 0.82, kind: 'wood',  openProgress: 0 },
      { x: 13, y: 11, axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      // Bottom long hall (y=14) — north & south sides
      { x: 12, y: 13, axis: 'ew', planeOffset: 0.82, kind: 'wood',  openProgress: 0 },
      { x: 8,  y: 13, axis: 'ew', planeOffset: 0.82, kind: 'relic', openProgress: 0 },
      { x: 14, y: 15, axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 11, y: 15, axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0 },
      { x: 4,  y: 15, axis: 'ew', planeOffset: 0.18, kind: 'wood',  openProgress: 0.14 }
    ];
    var titleDoorLookup = {};
    for (var tdi = 0; tdi < TITLE_DOORS.length; tdi++) {
      titleDoorLookup[TITLE_DOORS[tdi].x + ',' + TITLE_DOORS[tdi].y] = TITLE_DOORS[tdi];
    }

    // State
    var state = {
      time: 0,
      progress: 1.4, // Starts looking straight down the long torchlit mossy hall!
      baseSpeed: 0.62,
      surgeActive: false,
      surgeTimer: 0,
      surgeDuration: 0.95
    };

    function render(dt) {
      if (!DF.Textures.initialized) DF.Textures.init();
      var delta = typeof dt === 'number' && isFinite(dt) ? clamp(dt, 0, 0.08) : 0.016;
      state.time += delta;

      var surgeT = 0;
      var speed = state.baseSpeed;
      if (state.surgeActive) {
        state.surgeTimer += delta;
        surgeT = clamp(state.surgeTimer / state.surgeDuration, 0, 1);
        speed = state.baseSpeed + surgeT * surgeT * 5.2;
      }

      state.progress = (state.progress + speed * delta) % totalLoopLen;

      var camPos = sampleLoopSmooth(state.progress);
      var lookPt = sampleLoopSmooth(state.progress + 1.45);
      var baseAngle = Math.atan2(lookPt.y - camPos.y, lookPt.x - camPos.x);

      // Gentle dreamlike head sway & hypnotic walking bob
      var sway = Math.sin(state.time * 0.41) * 0.055 * (1 - surgeT * 0.85);
      var camAngle = baseAngle + sway;
      var camBobY = Math.sin(state.time * 1.65) * 2.1 * (1 - surgeT * 0.5);
      var horizon = Math.floor(H * 0.5 + camBobY);

      // FOV rush during forward surge transition
      var fov = 0.66 - surgeT * 0.22;
      var dirX = Math.cos(camAngle);
      var dirY = Math.sin(camAngle);
      var planeX = -dirY * fov;
      var planeY = dirX * fov;

      // Shift vanishing point slightly right so corridor breathes beside the left-anchored UI!
      var centerShift = 0.56;
      var invW = 1 / W;
      var halfH = H * 0.5;

      // Dark oppressively dim camera sight (same as unlit dungeon in-game!) so wall torches truly illuminate the world
      var lightRad = 2.15;
      var lightR = 0.42;
      var lightG = 0.47;
      var lightB = 0.46;

      // Deep near-black abyss with a whisper of mossy-twilight mist
      var mistWave = 0.5 + 0.5 * Math.sin(state.time * 0.45);
      var mistR = 2 + mistWave * 4;
      var mistG = 4 - mistWave * 1;
      var mistB = 3 + mistWave * 5;

      var walls = DF.Textures.walls;
      var numWalls = walls.length;
      var wallPix = [];
      for (var wpi = 0; wpi < numWalls; wpi++) {
        wallPix.push(DF.Textures.getPixels(walls[wpi]));
      }
      var relicDoorPix = DF.Textures.relicDoor ? DF.Textures.getPixels(DF.Textures.relicDoor) : null;
      var woodDoorPix = DF.Textures.woodDoor ? DF.Textures.getPixels(DF.Textures.woodDoor) : null;
      var stairsWallPix = DF.Textures.stairsWall ? DF.Textures.getPixels(DF.Textures.stairsWall) : null;
      var floorPix = DF.Textures.getPixels(DF.Textures.floor);
      var ceilPix = DF.Textures.getPixels(DF.Textures.ceiling);

      // Active wall torch light pools (matching in-game torch illumination!)
      var activeTorches = [];
      for (var ti0 = 0; ti0 < WALL_TORCHES.length; ti0++) {
        var wt = WALL_TORCHES[ti0];
        var dtx0 = wt.x - camPos.x;
        var dty0 = wt.y - camPos.y;
        if (dtx0 * dtx0 + dty0 * dty0 > 144) continue;
        var ph = wt.phase;
        var tf = 1.0 + Math.sin(state.time * 8.2 + ph) * 0.065 + Math.cos(state.time * 19.1 + ph * 1.6) * 0.038;
        var tr = 3.85 * tf;
        activeTorches.push({
          x: wt.x, y: wt.y, rad: tr, radSq: tr * tr, invRad: 1 / tr, flicker: tf, phase: ph
        });
      }
      var numTorches = activeTorches.length;

      function sampleTorch(wx, wy) {
        var boost = 0;
        for (var i = 0; i < numTorches; i++) {
          var at = activeTorches[i];
          var dx = wx - at.x;
          var dy = wy - at.y;
          var dSq = dx * dx + dy * dy;
          if (dSq < at.radSq) {
            var nt = 1 - Math.sqrt(dSq) * at.invRad;
            boost += nt * nt * 0.94 * at.flicker;
          }
        }
        return boost > 1.22 ? 1.22 : boost;
      }

      // 1. FLOOR & CEILING WITH MOSSY MIST & BAYER DITHERING
      var camLeftX = (0 - centerShift) * 2;
      var camRightX = (1 - centerShift) * 2;
      var rayDirX0 = dirX + planeX * camLeftX;
      var rayDirY0 = dirY + planeY * camLeftX;
      var rayDirX1 = dirX + planeX * camRightX;
      var rayDirY1 = dirY + planeY * camRightX;

      var fData = floorPix.data;
      var fW = floorPix.width;
      var fH = floorPix.height;
      var cData = ceilPix.data;
      var cW = ceilPix.width;
      var cH = ceilPix.height;

      for (var y = 0; y < H; y++) {
        var rowOff = y * W * 4;
        var bRowOff = (y & 3) * 4;
        var scanDim = (y & 1) === 1 ? 0.88 : 1.0; // Subtle CRT scanline
        var p = y - horizon;
        if (p === 0) {
          for (var x0 = 0; x0 < W; x0++) {
            var i0 = rowOff + x0 * 4;
            frameData[i0] = mistR;
            frameData[i0 + 1] = mistG;
            frameData[i0 + 2] = mistB;
            frameData[i0 + 3] = 255;
          }
          continue;
        }

        var isFloor = p > 0;
        var absP = isFloor ? p : -p;
        var rowDist = halfH / absP;
        var baseShade = computeShade(rowDist, lightRad) * (isFloor ? 0.92 : 0.68);
        var farMist = clamp((rowDist - 2.4) / 5.5, 0, 1);

        if (baseShade <= 0.004 && (numTorches === 0 || rowDist > 10.5)) {
          for (var xb = 0; xb < W; xb++) {
            var ib = rowOff + xb * 4;
            frameData[ib] = mistR * scanDim;
            frameData[ib + 1] = mistG * scanDim;
            frameData[ib + 2] = mistB * scanDim;
            frameData[ib + 3] = 255;
          }
          continue;
        }

        var stepX = (rowDist * (rayDirX1 - rayDirX0)) * invW;
        var stepY = (rowDist * (rayDirY1 - rayDirY0)) * invW;
        var fx = camPos.x + rowDist * rayDirX0;
        var fy = camPos.y + rowDist * rayDirY0;
        var srcD = isFloor ? fData : cData;
        var sw = isFloor ? fW : cW;
        var sh = isFloor ? fH : cH;

        for (var x = 0; x < W; x++) {
          var tb = numTorches > 0 ? sampleTorch(fx, fy) * (isFloor ? 0.95 : 0.72) : 0;
          var dither = BAYER4[bRowOff + (x & 3)] * 0.055;
          var shVal = baseShade + dither;
          if (shVal < 0) shVal = 0;

          var idx = rowOff + x * 4;
          if (shVal <= 0.003 && tb <= 0.004) {
            frameData[idx] = mistR * scanDim;
            frameData[idx + 1] = mistG * scanDim;
            frameData[idx + 2] = mistB * scanDim;
            frameData[idx + 3] = 255;
          } else {
            var tx = ((Math.floor(fx * sw) % sw) + sw) % sw;
            var ty = ((Math.floor(fy * sh) % sh) + sh) % sh;
            var ti = (ty * sw + tx) * 4;

            var rm = shVal * lightR + tb * 1.24;
            var gm = shVal * lightG + tb * 0.76;
            var bm = shVal * lightB + tb * 0.34;

            var rr = (srcD[ti] * rm * (1 - farMist * 0.30) + mistR * farMist) * scanDim;
            var gg = (srcD[ti + 1] * gm * (1 - farMist * 0.28) + mistG * farMist) * scanDim;
            var bb = (srcD[ti + 2] * bm * (1 - farMist * 0.30) + mistB * farMist) * scanDim;
            frameData[idx] = rr > 255 ? 255 : rr;
            frameData[idx + 1] = gg > 255 ? 255 : gg;
            frameData[idx + 2] = bb > 255 ? 255 : bb;
            frameData[idx + 3] = 255;
          }
          fx += stepX;
          fy += stepY;
        }
      }

      // 2. WALLS WITH DREAMLIKE PSYCHEDELIC SIDE-WALL RIPPLE, BREATHING & HUE DRIFT
      for (var col = 0; col < W; col++) {
        var camX = (col * invW - centerShift) * 2;
        var rdx = dirX + planeX * camX;
        var rdy = dirY + planeY * camX;

        var mapX = Math.floor(camPos.x);
        var mapY = Math.floor(camPos.y);
        var dDistX = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
        var dDistY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);

        var stX, stY, sDistX, sDistY;
        if (rdx < 0) {
          stX = -1;
          sDistX = (camPos.x - mapX) * dDistX;
        } else {
          stX = 1;
          sDistX = (mapX + 1.0 - camPos.x) * dDistX;
        }
        if (rdy < 0) {
          stY = -1;
          sDistY = (camPos.y - mapY) * dDistY;
        } else {
          stY = 1;
          sDistY = (mapY + 1.0 - camPos.y) * dDistY;
        }

        var hit = false;
        var side = 0;
        var hitDoor = null;
        var doorPerpDist = 0;
        var doorWallX = 0;
        var steps = 26;
        while (!hit && steps-- > 0) {
          if (sDistX < sDistY) {
            sDistX += dDistX;
            mapX += stX;
            side = 0;
          } else {
            sDistY += dDistY;
            mapY += stY;
            side = 1;
          }
          if (mapY < 0 || mapY >= MAP_H || mapX < 0 || mapX >= MAP_W || GRID[mapY][mapX] === 1) {
            hit = true;
          } else {
            var drHit = titleDoorLookup[mapX + ',' + mapY];
            if (drHit && drHit.openProgress < 0.995) {
              var openP = drHit.openProgress || 0;
              var pOff = typeof drHit.planeOffset === 'number' ? drHit.planeOffset : 0.5;
              var tDoor = -1;
              var uDoor = -1;
              var dSide = 0;
              if (drHit.axis === 'ew') {
                if (Math.abs(rdy) > 1e-6) {
                  tDoor = (mapY + pOff - camPos.y) / rdy;
                  var hxD = camPos.x + tDoor * rdx;
                  if (tDoor > 0.05 && hxD >= mapX && hxD < mapX + 1) {
                    uDoor = hxD - mapX;
                    dSide = 1;
                  }
                }
              } else {
                if (Math.abs(rdx) > 1e-6) {
                  tDoor = (mapX + pOff - camPos.x) / rdx;
                  var hyD = camPos.y + tDoor * rdy;
                  if (tDoor > 0.05 && hyD >= mapY && hyD < mapY + 1) {
                    uDoor = hyD - mapY;
                    dSide = 0;
                  }
                }
              }
              if (uDoor >= 0) {
                if (drHit.kind === 'wood') {
                  if (uDoor >= openP) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor - openP;
                    side = dSide;
                  }
                } else {
                  var halfOpen = openP * 0.5;
                  if (uDoor <= 0.5 - halfOpen) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor + halfOpen;
                    side = dSide;
                  } else if (uDoor >= 0.5 + halfOpen) {
                    hit = true;
                    hitDoor = drHit;
                    doorPerpDist = tDoor;
                    doorWallX = uDoor - halfOpen;
                    side = dSide;
                  }
                }
              }
            }
          }
        }

        var perpDist = hitDoor ? doorPerpDist : (side === 0 ? sDistX - dDistX : sDistY - dDistY);
        if (perpDist < 0.05) perpDist = 0.05;
        zBuffer[col] = perpDist;

        // Stronger dreamlike warp on side walls & mid-to-far corridor depths
        var sideFactor = clamp(Math.abs(camX), 0, 1.15);
        var distDream = clamp((perpDist - 0.65) / 3.2, 0, 1);
        var wallWarp = clamp(distDream * 0.85 + sideFactor * 0.70, 0, 1.35);

        var waveY = (
          Math.sin(state.time * 1.45 + col * 0.045 + perpDist * 1.15) * 4.2 +
          Math.cos(state.time * 0.82 - perpDist * 0.72 + col * 0.02) * 2.0
        ) * wallWarp;

        // Subtle breathing wall height distortion
        var heightBreath = 1.0 + Math.sin(state.time * 0.95 + perpDist * 0.9 + col * 0.028) * 0.048 * wallWarp;
        var lineH = Math.floor((H / perpDist) * heightBreath);
        var drawStart = Math.floor(horizon - lineH * 0.5 + waveY);
        var drawEnd = drawStart + lineH;
        var yStart = drawStart < 0 ? 0 : drawStart;
        var yEnd = drawEnd >= H ? H - 1 : drawEnd;

        var isTitleStairsHit = false;
        if (!hitDoor && stairsWallPix) {
          var tsw = TITLE_STAIRS_WALLS[mapX + ',' + mapY];
          if (tsw && (
            (tsw.faceDy === -1 && side === 1 && rdy > 0) ||
            (tsw.faceDy === 1 && side === 1 && rdy < 0) ||
            (tsw.faceDx === -1 && side === 0 && rdx > 0) ||
            (tsw.faceDx === 1 && side === 0 && rdx < 0)
          )) {
            isTitleStairsHit = true;
          }
        }

        var sideShade = (hitDoor || isTitleStairsHit) ? 0.94 : (side === 1 ? 0.74 : 1.0);
        var wShade = computeShade(perpDist, lightRad) * sideShade;
        var hitX = camPos.x + perpDist * rdx;
        var hitY = camPos.y + perpDist * rdy;
        var wTorch = numTorches > 0 ? sampleTorch(hitX, hitY) * (side === 1 ? 0.86 : 1.0) : 0;
        // Faint ambient silhouette lift on doors & wall-mounted stairs so their details read cleanly in dim halls
        if ((hitDoor || isTitleStairsHit) && perpDist < 7.5) {
          var doorGlow = clamp((1 - perpDist / 7.5), 0, 1) * (isTitleStairsHit ? 0.24 : (hitDoor.kind === 'relic' ? 0.22 : 0.14));
          if (wTorch < doorGlow) wTorch = doorGlow;
        }
        var wMist = clamp((perpDist - 2.0) / 5.0, 0, 1);

        if (!isTitleStairsHit && wShade <= 0.004 && wTorch <= 0.004) {
          for (var wy0 = yStart; wy0 <= yEnd; wy0++) {
            var sd0 = (wy0 & 1) === 1 ? 0.88 : 1.0;
            var wi0 = (wy0 * W + col) * 4;
            frameData[wi0] = mistR * sd0;
            frameData[wi0 + 1] = mistG * sd0;
            frameData[wi0 + 2] = mistB * sd0;
            frameData[wi0 + 3] = 255;
          }
          continue;
        }

        var wallIdx = (((mapX * 7 + mapY * 13) % numWalls) + numWalls) % numWalls;
        var isRelicDoorHit = !!(hitDoor && hitDoor.kind === 'relic');
        var doorTex = isRelicDoorHit ? relicDoorPix : (woodDoorPix || relicDoorPix);
        var wTex = (hitDoor && doorTex) ? doorTex : (isTitleStairsHit ? stairsWallPix : wallPix[wallIdx]);
        var wData = wTex.data;
        var texW = wTex.width;
        var texH = wTex.height;

        var baseTexX;
        if (hitDoor) {
          var dWallX = clamp(doorWallX, 0, 0.999);
          baseTexX = clamp(Math.floor(dWallX * texW), 0, texW - 1);
        } else {
          var wallX = side === 0 ? camPos.y + perpDist * rdy : camPos.x + perpDist * rdx;
          wallX -= Math.floor(wallX);
          baseTexX = Math.floor(wallX * texW);
          if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) {
            baseTexX = texW - baseTexX - 1;
          }
          baseTexX = clamp(baseTexX, 0, texW - 1);
        }

        var texStep = texH / Math.max(1, lineH);
        var texPos = (yStart - drawStart) * texStep;

        // Traveling muted psychedelic hue shimmer along torchlit side walls (mossy verdigris <-> rust <-> twilight plum)
        var colHue = Math.sin(state.time * 0.88 + perpDist * 1.2 + col * 0.035);
        var colHue2 = Math.cos(state.time * 0.56 - perpDist * 0.85 + sideFactor * 2.1);
        var tintAmp = (hitDoor ? 0.14 : 0.22) * wallWarp;
        var baseR = wShade * lightR + wTorch * 1.24;
        var baseG = wShade * lightG + wTorch * 0.76;
        var baseB = wShade * lightB + wTorch * 0.34;
        var rMult = baseR * (0.98 + colHue * tintAmp);
        var gMult = baseG * (1.03 + colHue2 * tintAmp * 0.95);
        var bMult = baseB * (0.96 - colHue * tintAmp * 1.1 + colHue2 * tintAmp * 0.65);

        var vRippleCol = Math.sin(state.time * 1.12 + col * 0.075 + perpDist) * wallWarp * (hitDoor ? 0.8 : 1.4);
        var litStrength = wShade + wTorch;

        for (var wy = yStart; wy <= yEnd; wy++) {
          var rawTexY = (texPos + vRippleCol) | 0;
          var texY = (hitDoor || isTitleStairsHit) ? clamp(rawTexY, 0, texH - 1) : (((rawTexY % texH) + texH) % texH);
          texPos += texStep;

          var texX = baseTexX;
          if (wallWarp > 0.06) {
            var uOff = Math.round(
              Math.sin(state.time * 1.55 + wy * 0.13 + perpDist * 1.25) * wallWarp * ((hitDoor || isTitleStairsHit) ? 1.4 : 2.6) +
              Math.cos(state.time * 0.88 - wy * 0.065 + col * 0.03) * wallWarp * ((hitDoor || isTitleStairsHit) ? 0.6 : 1.1)
            );
            texX = (hitDoor || isTitleStairsHit) ? clamp(baseTexX + uOff, 0, texW - 1) : (((baseTexX + uOff) % texW + texW) % texW);
          }

          var tIdx = (texY * texW + texX) * 4;
          var fIdx = (wy * W + col) * 4;
          var sd = (wy & 1) === 1 ? 0.88 : 1.0;

          if (isTitleStairsHit && texY < texH * 0.22 && wData[tIdx + 2] > 195 && wData[tIdx] < 165) {
            var rGl = Math.max(0.48, 1.0 - wMist * 0.45) * sd;
            frameData[fIdx] = Math.min(255, wData[tIdx] * rGl);
            frameData[fIdx + 1] = Math.min(255, wData[tIdx + 1] * rGl);
            frameData[fIdx + 2] = Math.min(255, wData[tIdx + 2] * rGl);
            frameData[fIdx + 3] = 255;
            continue;
          }
          var bDith = BAYER4[(wy & 3) * 4 + (col & 3)] * 5 * wMist;

          // Subtle vertical chromatic breath across the rippling torchlit stone
          var yTint = Math.sin(state.time * 0.72 + wy * 0.055 + perpDist) * 0.09 * wallWarp;

          var wr = (wData[tIdx] * (rMult + yTint * litStrength) * (1 - wMist * 0.25) + mistR * wMist + bDith) * sd;
          var wg = (wData[tIdx + 1] * (gMult - yTint * 0.5 * litStrength) * (1 - wMist * 0.22) + mistG * wMist + bDith) * sd;
          var wb = (wData[tIdx + 2] * (bMult + yTint * 1.2 * litStrength) * (1 - wMist * 0.25) + mistB * wMist + bDith) * sd;
          frameData[fIdx] = wr < 0 ? 0 : (wr > 255 ? 255 : wr);
          frameData[fIdx + 1] = wg < 0 ? 0 : (wg > 255 ? 255 : wg);
          frameData[fIdx + 2] = wb < 0 ? 0 : (wb > 255 ? 255 : wb);
          frameData[fIdx + 3] = 255;
        }
      }

      // 3. SUBTLE RETRO ANALOG CRT GRAIN (lightweight sparse noise specks in darks)
      var grainSeed = (state.time * 24) | 0;
      for (var g = 0; g < 260; g++) {
        var gx = ((g * 73856093 ^ grainSeed * 19349663) >>> 0) % W;
        var gy = ((g * 83492791 ^ grainSeed * 297121507) >>> 0) % H;
        var gi = (gy * W + gx) * 4;
        var gn = ((g + grainSeed) & 1) ? 10 : -8;
        frameData[gi] = clamp(frameData[gi] + gn, 0, 255);
        frameData[gi + 1] = clamp(frameData[gi + 1] + gn, 0, 255);
        frameData[gi + 2] = clamp(frameData[gi + 2] + gn, 0, 255);
      }

      ctx.putImageData(frameImg, 0, 0);

      // 4. Z-BUFFERED SPRITES: WALL TORCHES & ALCOVE PROPS
      var invDet = 1.0 / (planeX * dirY - dirX * planeY);
      var sprites = [];

      // Wall torches
      for (var st = 0; st < numTorches; st++) {
        var at2 = activeTorches[st];
        var fIdxT = Math.floor(state.time * 7.5 + at2.phase * 2) % 3;
        sprites.push({
          kind: 'torch',
          x: at2.x, y: at2.y,
          spriteKey: 'wall_torch_' + fIdxT,
          scaleW: 0.34, scaleH: 0.44, vMove: -0.06,
          selfLit: true,
          alpha: 1.0,
          distSq: (at2.x - camPos.x) * (at2.x - camPos.x) + (at2.y - camPos.y) * (at2.y - camPos.y)
        });
      }

      // Alcove props
      for (var sp = 0; sp < STATIC_PROPS.length; sp++) {
        var pr = STATIC_PROPS[sp];
        var pdx = pr.x - camPos.x;
        var pdy = pr.y - camPos.y;
        var pdSq = pdx * pdx + pdy * pdy;
        if (pdSq > 75) continue;
        sprites.push({
          kind: 'prop',
          x: pr.x, y: pr.y,
          spriteKey: pr.spriteKey,
          scaleW: pr.scaleW, scaleH: pr.scaleH, vMove: pr.vMove,
          selfLit: false,
          alpha: 1.0,
          distSq: pdSq
        });
      }

      sprites.sort(function (a, b) { return b.distSq - a.distSq; });

      for (var si = 0; si < sprites.length; si++) {
        var s = sprites[si];
        var sx = s.x - camPos.x;
        var sy = s.y - camPos.y;
        var transformX = invDet * (dirY * sx - dirX * sy);
        var transformY = invDet * (-planeY * sx + planeX * sy);
        if (transformY <= 0.18 || transformY > 9.5) continue;

        var screenX = Math.floor(W * (centerShift + 0.5 * (transformX / transformY)));

        var sprCanvas = DF.Textures.sprites[s.spriteKey];
        if (!sprCanvas) continue;

        var sprH = Math.abs(Math.floor((H / transformY) * s.scaleH));
        var sprW = Math.abs(Math.floor((H / transformY) * s.scaleW));
        if (sprH < 2 || sprW < 2) continue;

        var vShift = Math.floor((H / transformY) * s.vMove);
        var drawStartY = Math.floor(horizon - sprH * 0.5 + vShift);
        var drawStartX = Math.floor(screenX - sprW * 0.5);
        var drawEndX = drawStartX + sprW;

        var x0s = Math.max(0, drawStartX);
        var x1s = Math.min(W - 1, drawEndX);

        var shadeS = s.selfLit ? 1.0 : clamp(computeShade(transformY, lightRad) + sampleTorch(s.x, s.y) * 0.9, 0, 1);
        if (shadeS <= 0.05) continue;

        ctx.save();
        ctx.globalAlpha = s.alpha * (s.selfLit ? 1.0 : clamp(shadeS * 1.15, 0.15, 1.0));

        var srcW = sprCanvas.width;
        var srcH = sprCanvas.height;
        var spanStart = -1;
        for (var stripe = x0s; stripe <= x1s + 1; stripe++) {
          var visCol = stripe <= x1s && transformY < zBuffer[stripe];
          if (visCol && spanStart === -1) {
            spanStart = stripe;
          } else if (!visCol && spanStart !== -1) {
            var spanW = stripe - spanStart;
            var u0 = ((spanStart - drawStartX) / sprW) * srcW;
            var uW = (spanW / sprW) * srcW;
            if (uW > 0.01) {
              ctx.drawImage(sprCanvas, u0, 0, uW, srcH, spanStart, drawStartY, spanW, sprH);
            }
            spanStart = -1;
          }
        }
        ctx.restore();
      }
    }

    return {
      render: render,
      reset: function () {
        state.surgeActive = false;
        state.surgeTimer = 0;
      },
      triggerSurge: function () {
        state.surgeActive = true;
        state.surgeTimer = 0;
      },
      getSurgeDuration: function () {
        return state.surgeDuration;
      }
    };
  }

  DF.Raycaster = {
    create: createRaycaster,
    createTitleRenderer: createTitleRenderer
  };
})(window.DF);
