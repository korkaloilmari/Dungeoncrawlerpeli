// Procedural 1996 Daggerfall-style pixel-art textures, sprites, viewmodels & item icons
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var Textures = {
    initialized: false,
    walls: [],
    relicWall: null,
    relicDoor: null,
    woodDoor: null,
    floor: null,
    ceiling: null,
    sprites: {},
    viewmodels: {},
    icons: {},
    _iconDataUrls: {},
    _keywordIconUrls: {},
    _orcPortraitDataUrl: null,
    _pixelCache: new WeakMap()
  };

  // Deterministic PRNG (Mulberry32)
  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { canvas: c, ctx: ctx };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function rgb(r, g, b, a) {
    r = clamp(r | 0, 0, 255);
    g = clamp(g | 0, 0, 255);
    b = clamp(b | 0, 0, 255);
    if (a === undefined || a >= 1) return 'rgb(' + r + ',' + g + ',' + b + ')';
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(3) + ')';
  }

  function px(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  function rect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function line(ctx, x0, y0, x1, y1, color, thickness) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    var t = thickness || 1;
    var dx = Math.abs(x1 - x0);
    var dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1;
    var sy = y0 < y1 ? 1 : -1;
    var err = dx - dy;
    ctx.fillStyle = color;
    while (true) {
      ctx.fillRect(x0 - Math.floor(t / 2), y0 - Math.floor(t / 2), t, t);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  function ellipse(ctx, cx, cy, rx, ry, color) {
    ctx.fillStyle = color;
    var x0 = Math.floor(cx - rx);
    var x1 = Math.ceil(cx + rx);
    var y0 = Math.floor(cy - ry);
    var y1 = Math.ceil(cy + ry);
    var rx2 = rx * rx || 1;
    var ry2 = ry * ry || 1;
    for (var y = y0; y <= y1; y++) {
      var dy = y - cy;
      var dy2 = (dy * dy) / ry2;
      if (dy2 > 1) continue;
      for (var x = x0; x <= x1; x++) {
        var dx = x - cx;
        if ((dx * dx) / rx2 + dy2 <= 1) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  function poly(ctx, pts, color) {
    if (!pts || pts.length < 3) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Add subtle DOS-style grain/dither on opaque pixels
  function addGrain(ctx, w, h, seed, amount) {
    var rng = makeRng(seed);
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      var n = (rng() - 0.5) * 2 * amount;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    ctx.putImageData(img, 0, 0);
  }

  // Add crisp 1px dark outline around non-transparent sprite silhouette
  function addOutline(ctx, w, h, r, g, b, alpha) {
    var img = ctx.getImageData(0, 0, w, h);
    var src = new Uint8ClampedArray(img.data);
    var dst = img.data;
    var aVal = alpha !== undefined ? alpha : 235;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var idx = (y * w + x) * 4;
        if (src[idx + 3] > 30) continue;
        var hasNeighbor =
          (x > 0 && src[idx - 4 + 3] > 100) ||
          (x < w - 1 && src[idx + 4 + 3] > 100) ||
          (y > 0 && src[idx - w * 4 + 3] > 100) ||
          (y < h - 1 && src[idx + w * 4 + 3] > 100);
        if (hasNeighbor) {
          dst[idx] = r;
          dst[idx + 1] = g;
          dst[idx + 2] = b;
          dst[idx + 3] = aVal;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // Add subtle eerie arcane radial glow behind a relic icon
  function addArcaneGlow(ctx, w, h, gr, gg, gb, strength) {
    var img = ctx.getImageData(0, 0, w, h);
    var src = new Uint8ClampedArray(img.data);
    var dst = img.data;
    var cx = w / 2;
    var cy = h / 2;
    var maxR = Math.min(w, h) * 0.48;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var idx = (y * w + x) * 4;
        var dx = x - cx;
        var dy = y - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > maxR) continue;
        var falloff = Math.pow(1 - dist / maxR, 1.7) * (strength || 0.72);
        if (src[idx + 3] < 40) {
          // Glow halo behind item
          dst[idx] = gr;
          dst[idx + 1] = gg;
          dst[idx + 2] = gb;
          dst[idx + 3] = clamp(falloff * 210, 0, 220);
        } else {
          // Subtle rim tint on item
          dst[idx] = clamp(src[idx] + gr * falloff * 0.18, 0, 255);
          dst[idx + 1] = clamp(src[idx + 1] + gg * falloff * 0.18, 0, 255);
          dst[idx + 2] = clamp(src[idx + 2] + gb * falloff * 0.18, 0, 255);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // =========================================================================
  // WALL, FLOOR & CEILING TEXTURES (64x64)
  // =========================================================================

  function generateStoneWall(variant) {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(199601 + variant * 7919);

    // Base dark mortar fill
    rect(ctx, 0, 0, 64, 64, rgb(18, 17, 16));

    // Brick rows
    var rowHeights = variant === 1 ? [13, 12, 14, 12, 13] : [16, 16, 16, 16];
    var y = 0;
    for (var r = 0; r < rowHeights.length && y < 64; r++) {
      var rh = rowHeights[r];
      var offset = (r % 2) * (variant === 0 ? 14 : 16);
      var bx = -offset;
      while (bx < 64) {
        var bw = 18 + Math.floor(rng() * 14);
        var x0 = bx;
        var x1 = bx + bw;
        bx = x1;

        // Per-stone base color (moody slate / warm grey / olive-tinted)
        var base = 58 + Math.floor(rng() * 24);
        var tintR = variant === 3 ? 6 : variant === 2 ? -2 : 2;
        var tintG = variant === 0 ? 5 : variant === 2 ? 2 : 0;
        var tintB = variant === 1 ? 6 : variant === 2 ? 5 : -3;

        for (var py = y + 1; py < Math.min(64, y + rh - 1); py++) {
          for (var pxX = Math.max(0, x0 + 1); pxX < Math.min(64, x1 - 1); pxX++) {
            var n = (rng() - 0.5) * 16;
            // Bevel shading
            var edgeShade = 0;
            if (py === y + 1) edgeShade += 14;
            else if (py === y + 2) edgeShade += 5;
            if (py === y + rh - 2) edgeShade -= 16;
            if (pxX === x0 + 1) edgeShade += 9;
            if (pxX === x1 - 2) edgeShade -= 13;

            // Subtle vertical dungeon grime near top and bottom of wall
            var grime = 0;
            if (py < 8) grime = -(8 - py) * 2.2;
            if (py > 54) grime = -(py - 54) * 2.4;

            var cr = clamp(base + tintR + n + edgeShade + grime, 12, 155);
            var cg = clamp(base + tintG + n + edgeShade + grime, 12, 155);
            var cb = clamp(base + tintB + n + edgeShade + grime, 12, 155);
            px(ctx, pxX, py, rgb(cr, cg, cb));
          }
        }
      }
      y += rh;
    }

    // Variant-specific atmospheric details
    if (variant === 0) {
      // Dark mossy flagstones: creeping moss along mortar seams & lower wall
      for (var m = 0; m < 26; m++) {
        var mx = Math.floor(rng() * 64);
        var my = rng() < 0.6 ? Math.floor(rng() * 4) * 16 + Math.floor(rng() * 4 - 1) : 44 + Math.floor(rng() * 20);
        var mlen = 3 + Math.floor(rng() * 9);
        for (var k = 0; k < mlen; k++) {
          var xx = (mx + Math.floor((rng() - 0.5) * 5) + 64) % 64;
          var yy = clamp(my + Math.floor(rng() * 5), 0, 63);
          px(ctx, xx, yy, rgb(28 + rng() * 18, 48 + rng() * 28, 22 + rng() * 14));
          if (rng() < 0.5) {
            px(ctx, (xx + 1) % 64, clamp(yy + 1, 0, 63), rgb(20 + rng() * 12, 36 + rng() * 20, 16 + rng() * 10));
          }
        }
      }
    } else if (variant === 1) {
      // Cracked grey stone blocks: jagged fractures & chipped pits
      for (var c = 0; c < 4; c++) {
        var cx = 6 + Math.floor(rng() * 52);
        var cy = 6 + Math.floor(rng() * 46);
        var steps = 10 + Math.floor(rng() * 12);
        for (var s = 0; s < steps; s++) {
          px(ctx, clamp(cx, 0, 63), clamp(cy, 0, 63), rgb(14, 14, 16));
          px(ctx, clamp(cx + 1, 0, 63), clamp(cy, 0, 63), rgb(82, 84, 90));
          cx += Math.floor(rng() * 3) - 1;
          cy += rng() < 0.72 ? 1 : 0;
        }
      }
    } else if (variant === 2) {
      // Damp stained stone + corroded iron wall ring
      for (var st = 0; st < 12; st++) {
        var sx = Math.floor(rng() * 64);
        var sy = Math.floor(rng() * 24);
        var sh = 16 + Math.floor(rng() * 36);
        for (var syy = sy; syy < Math.min(64, sy + sh); syy++) {
          var a = 0.25 * (1 - (syy - sy) / sh);
          rect(ctx, sx, syy, 2, 1, rgb(12, 18, 22, a));
        }
      }
      // Corroded iron bracket & hanging ring in center-ish area
      rect(ctx, 29, 25, 6, 7, rgb(24, 22, 22));
      rect(ctx, 30, 26, 4, 5, rgb(66, 56, 52));
      px(ctx, 31, 27, rgb(105, 92, 82));
      // Ring
      var ringPts = [
        [30, 31], [33, 31], [29, 32], [34, 32],
        [29, 33], [34, 33], [29, 34], [34, 34],
        [30, 35], [33, 35], [31, 36], [32, 36]
      ];
      for (var rp = 0; rp < ringPts.length; rp++) {
        px(ctx, ringPts[rp][0], ringPts[rp][1], rgb(22, 20, 20));
        px(ctx, ringPts[rp][0], ringPts[rp][1] - 1, rgb(78, 66, 58));
      }
    } else if (variant === 3) {
      // Bloody / carved ancient dungeon stone
      // Subtle recessed carved gothic diamond/rune in center
      line(ctx, 32, 18, 22, 30, rgb(24, 20, 20), 1);
      line(ctx, 32, 18, 42, 30, rgb(24, 20, 20), 1);
      line(ctx, 22, 30, 32, 42, rgb(24, 20, 20), 1);
      line(ctx, 42, 30, 32, 42, rgb(24, 20, 20), 1);
      line(ctx, 32, 22, 32, 38, rgb(22, 18, 18), 1);
      line(ctx, 27, 27, 37, 27, rgb(22, 18, 18), 1);
      line(ctx, 33, 19, 43, 31, rgb(88, 82, 76), 1);

      // Dried crimson splatters & streaks
      for (var b = 0; b < 9; b++) {
        var bx2 = 10 + Math.floor(rng() * 44);
        var by2 = 24 + Math.floor(rng() * 32);
        var bl = 4 + Math.floor(rng() * 14);
        for (var k2 = 0; k2 < bl; k2++) {
          var rr = 65 + Math.floor(rng() * 35);
          px(ctx, clamp(bx2 + Math.floor((rng() - 0.5) * 3), 0, 63), clamp(by2 + k2, 0, 63), rgb(rr, 14, 12, 0.78));
        }
      }
    }

    addGrain(ctx, 64, 64, 9000 + variant * 131, 6);
    return obj.canvas;
  }

  // Ancient weathered crypt reliquary stonework for the Relic Room (64x64)
  // Dark grim stone matching the dungeon, with subtle tarnished-bronze trim & carved relief
  function generateRelicWall() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(199677);

    // Deep dark mortar matching standard dungeon stone
    rect(ctx, 0, 0, 64, 64, rgb(16, 15, 14));

    // Dark weathered slate-grey ashlar sanctuary blocks
    var rowHeights = [10, 14, 16, 14, 10];
    var y = 0;
    for (var r = 0; r < rowHeights.length && y < 64; r++) {
      var rh = rowHeights[r];
      var offset = (r % 2) * 16;
      var bx = -offset;
      while (bx < 64) {
        var bw = 20 + Math.floor(rng() * 12);
        var x0 = bx;
        var x1 = bx + bw;
        bx = x1;
        var base = 50 + Math.floor(rng() * 18);
        for (var py = y + 1; py < Math.min(64, y + rh - 1); py++) {
          for (var pxX = Math.max(0, x0 + 1); pxX < Math.min(64, x1 - 1); pxX++) {
            var n = (rng() - 0.5) * 14;
            var bevel = 0;
            if (py === y + 1) bevel += 11;
            if (py === y + rh - 2) bevel -= 14;
            if (pxX === x0 + 1) bevel += 7;
            if (pxX === x1 - 2) bevel -= 11;
            var grime = py < 7 ? -(7 - py) * 2.1 : (py > 56 ? -(py - 56) * 2.3 : 0);
            px(ctx, pxX, py, rgb(
              clamp(base + 2 + n + bevel + grime, 12, 138),
              clamp(base + 1 + n + bevel + grime, 12, 136),
              clamp(base - 1 + n + bevel + grime, 12, 134)
            ));
          }
        }
      }
      y += rh;
    }

    // Subtle weathered stone cornice + thin tarnished antique-bronze hairline inlay
    var bronzeDeep = '#2b2214';
    var bronzeDark = '#4a3b20';
    var bronzeMid  = '#755f35';
    var bronzeHi   = '#9c824c';

    // Upper carved stone molding with thin tarnished bronze strip (y 9..12)
    rect(ctx, 0, 9, 64, 4, '#24211e');
    rect(ctx, 0, 10, 64, 2, bronzeDark);
    for (var gx = 2; gx < 64; gx += 8) {
      rect(ctx, gx, 10, 4, 1, bronzeMid);
      px(ctx, gx, 10, bronzeHi);
    }

    // Lower carved stone plinth molding (y 52..54)
    rect(ctx, 0, 52, 64, 3, '#221f1c');
    rect(ctx, 0, 53, 64, 1, bronzeDark);
    for (var gx2 = 4; gx2 < 64; gx2 += 12) {
      rect(ctx, gx2, 53, 4, 1, bronzeMid);
    }

    // Recessed carved stone gothic niche & small weathered bronze reliquary sigil
    rect(ctx, 23, 22, 18, 20, '#1f1d1b');
    rect(ctx, 24, 23, 16, 18, '#302d29');
    line(ctx, 24, 23, 39, 23, '#4c4740', 1);
    line(ctx, 24, 40, 39, 40, '#141210', 1);

    // Subtle etched diamond & small tarnished bronze emblem in center
    line(ctx, 32, 25, 38, 32, bronzeDeep, 2);
    line(ctx, 38, 32, 32, 39, bronzeDeep, 2);
    line(ctx, 32, 39, 26, 32, bronzeDeep, 2);
    line(ctx, 26, 32, 32, 25, bronzeDeep, 2);
    line(ctx, 32, 26, 37, 32, bronzeDark, 1);
    line(ctx, 37, 32, 32, 38, bronzeDark, 1);
    line(ctx, 32, 38, 27, 32, bronzeMid, 1);
    line(ctx, 27, 32, 32, 26, bronzeMid, 1);
    rect(ctx, 31, 31, 2, 2, bronzeHi);

    addGrain(ctx, 64, 64, 199678, 6);
    return obj.canvas;
  }

  // Heavy iron-bound dark oak Relic Vault Door with subtle tarnished-brass crown seal (64x64)
  function generateRelicDoor() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(199688);

    var ironDeep  = '#16181c';
    var ironDark  = '#2b2f36';
    var ironMid   = '#4c535e';
    var ironHi    = '#77808f';
    var brassDeep = '#33250e';
    var brassDark = '#5c441c';
    var brassMid  = '#8f7034';
    var brassHi   = '#bfa056';
    var brassSpec = '#dfd08e';

    // Outer heavy carved stone & dark iron door frame
    rect(ctx, 0, 0, 64, 64, '#141210');
    rect(ctx, 1, 1, 62, 62, '#332f2a');
    rect(ctx, 2, 2, 60, 60, '#4a443d');
    rect(ctx, 4, 4, 56, 57, ironDeep);
    rect(ctx, 5, 5, 54, 56, ironDark);

    // Inner recessed heavy weathered oak double-door planks (x 6..58, y 6..60)
    rect(ctx, 6, 6, 52, 54, '#1a110a');
    var plankX = [6, 15, 24, 32, 41, 50];
    for (var pi = 0; pi < plankX.length; pi++) {
      var px0 = plankX[pi];
      var pw = (pi === plankX.length - 1) ? (58 - px0) : (plankX[pi + 1] - px0);
      var baseR = 52 + Math.floor(rng() * 12);
      var baseG = 33 + Math.floor(rng() * 9);
      var baseB = 19 + Math.floor(rng() * 6);
      for (var py = 6; py < 60; py++) {
        for (var xx = px0 + 1; xx < px0 + pw - 1; xx++) {
          var grain = Math.sin(py * 0.35 + xx * 0.7 + pi * 1.9) * 6 + (rng() - 0.5) * 8;
          var sideS = (xx === px0 + 1) ? 7 : (xx === px0 + pw - 2) ? -10 : 0;
          var vertS = py < 12 ? -(12 - py) * 1.5 : (py > 53 ? -(py - 53) * 1.9 : 0);
          px(ctx, xx, py, rgb(
            clamp(baseR + grain + sideS + vertS, 12, 112),
            clamp(baseG + grain * 0.7 + sideS + vertS, 9, 82),
            clamp(baseB + grain * 0.5 + sideS + vertS, 6, 58)
          ));
        }
      }
      rect(ctx, px0, 6, 1, 54, '#110a05');
    }

    // Center double-door seam
    rect(ctx, 31, 6, 2, 54, '#0c0704');

    // Heavy horizontal riveted dark-iron reinforcement bands
    var bandYs = [13, 47];
    for (var bi = 0; bi < bandYs.length; bi++) {
      var by = bandYs[bi];
      rect(ctx, 5, by, 54, 6, ironDeep);
      rect(ctx, 6, by + 1, 52, 4, ironDark);
      rect(ctx, 6, by + 1, 52, 2, ironMid);
      rect(ctx, 6, by + 1, 52, 1, ironHi);
      for (var rx = 9; rx <= 55; rx += 7) {
        rect(ctx, rx, by + 2, 2, 2, ironDeep);
        px(ctx, rx, by + 2, ironHi);
      }
    }

    // Center tarnished-brass crown medallion (distinctive Relic Room marker without looking flashy)
    ellipse(ctx, 32, 32, 11, 10, ironDeep);
    ellipse(ctx, 32, 32, 9.5, 8.5, ironDark);
    ellipse(ctx, 32, 32, 8, 7, '#1b140d');
    poly(ctx, [
      [26, 35], [25, 28], [29, 31], [32, 26], [35, 31], [39, 28], [38, 35]
    ], brassDark);
    poly(ctx, [
      [27, 34], [26, 29], [29, 32], [32, 27], [35, 32], [38, 29], [37, 34]
    ], brassMid);
    rect(ctx, 26, 34, 12, 2, brassDeep);
    rect(ctx, 27, 34, 10, 1, brassHi);
    px(ctx, 25, 28, brassHi);
    px(ctx, 32, 26, brassSpec);
    px(ctx, 39, 28, brassHi);
    // Subtle dark crimson stone in crown center
    rect(ctx, 31, 31, 2, 2, '#8c1d1d');
    px(ctx, 31, 31, '#cf4646');

    // Weathered iron & brass ring pull handles on left & right leaves
    var ringXs = [15, 49];
    for (var ri = 0; ri < ringXs.length; ri++) {
      var rcx = ringXs[ri];
      ellipse(ctx, rcx, 35, 3.2, 3.2, ironDeep);
      ellipse(ctx, rcx, 34.5, 2.2, 2.2, ironMid);
      ellipse(ctx, rcx, 39, 3.8, 3.8, ironDeep);
      ellipse(ctx, rcx, 39, 2.8, 2.8, brassMid);
      ellipse(ctx, rcx, 39, 1.4, 1.4, '#1a110a');
      px(ctx, rcx - 1, 37, brassHi);
    }

    // Bottom threshold stone/iron kickplate
    rect(ctx, 4, 59, 56, 5, '#1d1b18');
    rect(ctx, 6, 60, 52, 2, '#3d3933');
    line(ctx, 6, 59, 57, 59, ironMid, 1);

    addGrain(ctx, 64, 64, 199689, 6);
    return obj.canvas;
  }

  // Weathered iron-banded oak dungeon room door with barred peep-grate & iron ring handle (64x64)
  function generateWoodDoor() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(199695);

    var ironDeep = '#151618';
    var ironDark = '#292c30';
    var ironMid  = '#474c54';
    var ironHi   = '#707782';
    var rust     = '#593320';

    // Outer rough stone doorframe matching dungeon walls
    rect(ctx, 0, 0, 64, 64, '#151413');
    rect(ctx, 1, 1, 62, 62, '#373532');
    rect(ctx, 2, 2, 60, 60, '#4c4944');
    // Subtle stone frame block seams
    rect(ctx, 1, 16, 4, 1, '#1a1917');
    rect(ctx, 1, 34, 4, 1, '#1a1917');
    rect(ctx, 1, 49, 4, 1, '#1a1917');
    rect(ctx, 59, 14, 4, 1, '#1a1917');
    rect(ctx, 59, 31, 4, 1, '#1a1917');
    rect(ctx, 59, 47, 4, 1, '#1a1917');
    rect(ctx, 22, 1, 1, 4, '#1a1917');
    rect(ctx, 42, 1, 1, 4, '#1a1917');

    // Deep dark recessed door jamb shadow
    rect(ctx, 5, 5, 54, 56, '#0f0b08');

    // Vertical rough-hewn aged wooden planks (x 6..58, y 6..60)
    var plankX = [6, 15, 24, 33, 42, 50];
    for (var pi = 0; pi < plankX.length; pi++) {
      var px0 = plankX[pi];
      var pw = (pi === plankX.length - 1) ? (58 - px0) : (plankX[pi + 1] - px0);
      var baseR = 76 + Math.floor(rng() * 16);
      var baseG = 50 + Math.floor(rng() * 12);
      var baseB = 28 + Math.floor(rng() * 8);
      for (var py = 6; py < 60; py++) {
        for (var xx = px0 + 1; xx < px0 + pw - 1; xx++) {
          var grain = Math.sin(py * 0.28 + xx * 0.85 + pi * 2.3) * 8 + (rng() - 0.5) * 10;
          var sideS = (xx === px0 + 1) ? 9 : (xx === px0 + pw - 2) ? -12 : 0;
          var vertS = py < 12 ? -(12 - py) * 1.6 : (py > 52 ? -(py - 52) * 2.2 : 0);
          px(ctx, xx, py, rgb(
            clamp(baseR + grain + sideS + vertS, 14, 140),
            clamp(baseG + grain * 0.72 + sideS + vertS, 10, 102),
            clamp(baseB + grain * 0.48 + sideS + vertS, 6, 68)
          ));
        }
      }
      // Dark plank gap seam
      rect(ctx, px0, 6, 1, 54, '#140c06');
      // Wood knot accent on alternating planks
      if (pi % 2 === 1) {
        var ky = 26 + ((pi * 11) % 22);
        ellipse(ctx, px0 + Math.floor(pw * 0.5), ky, 1.8, 2.8, '#2b1a0e');
        px(ctx, px0 + Math.floor(pw * 0.5), ky, '#1a0f08');
      }
    }

    // Small recessed iron-barred dungeon peep-grate in upper center
    rect(ctx, 24, 14, 16, 10, ironDeep);
    rect(ctx, 25, 15, 14, 8, '#090808');
    rect(ctx, 25, 14, 14, 1, ironMid);
    rect(ctx, 25, 23, 14, 1, ironDark);
    for (var bx = 28; bx <= 36; bx += 4) {
      rect(ctx, bx, 15, 2, 8, ironDark);
      rect(ctx, bx, 15, 1, 8, ironMid);
    }
    rect(ctx, 25, 18, 14, 2, ironDark);
    rect(ctx, 25, 18, 14, 1, ironHi);

    // Heavy horizontal riveted iron strap hinges anchored on the right side
    var strapYs = [10, 48];
    for (var si = 0; si < strapYs.length; si++) {
      var sy = strapYs[si];
      rect(ctx, 7, sy, 51, 5, ironDeep);
      rect(ctx, 8, sy + 1, 49, 3, ironDark);
      rect(ctx, 8, sy + 1, 49, 1, ironMid);
      // Rust fleck near right hinge knuckle
      rect(ctx, 52, sy + 1, 5, 3, rust);
      rect(ctx, 55, sy, 3, 5, ironMid);
      px(ctx, 56, sy + 1, ironHi);
      for (var rx = 11; rx <= 51; rx += 8) {
        rect(ctx, rx, sy + 2, 2, 2, ironDeep);
        px(ctx, rx, sy + 2, ironHi);
      }
    }

    // Center iron cross-brace bar for rugged dungeon silhouette
    rect(ctx, 7, 30, 51, 3, ironDeep);
    rect(ctx, 8, 31, 49, 1, ironMid);
    for (var crx = 12; crx <= 52; crx += 10) {
      px(ctx, crx, 31, ironHi);
    }

    // Iron backplate & drop-ring pull handle on the left leaf edge
    rect(ctx, 10, 33, 7, 11, ironDeep);
    rect(ctx, 11, 34, 5, 9, ironDark);
    px(ctx, 12, 35, ironHi);
    px(ctx, 14, 35, ironHi);
    ellipse(ctx, 13.5, 40.5, 3.6, 3.6, ironDeep);
    ellipse(ctx, 13.5, 40.5, 2.6, 2.6, ironMid);
    ellipse(ctx, 13.5, 40.5, 1.3, 1.3, '#22150b');
    px(ctx, 12, 38, ironHi);

    // Worn stone threshold sill at bottom
    rect(ctx, 4, 59, 56, 5, '#1e1c1a');
    rect(ctx, 5, 60, 54, 2, '#3d3a35');
    line(ctx, 5, 59, 58, 59, '#56524b', 1);

    addGrain(ctx, 64, 64, 199696, 7);
    return obj.canvas;
  }

  function generateFloorTexture() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(441122);
    rect(ctx, 0, 0, 64, 64, rgb(18, 16, 15));

    // 4x4 worn flagstones
    for (var ty = 0; ty < 4; ty++) {
      for (var tx = 0; tx < 4; tx++) {
        var x0 = tx * 16;
        var y0 = ty * 16;
        var base = 36 + Math.floor(rng() * 16);
        for (var y = y0 + 1; y < y0 + 15; y++) {
          for (var x = x0 + 1; x < x0 + 15; x++) {
            var n = (rng() - 0.5) * 12;
            var edge = (y === y0 + 1 || x === x0 + 1) ? 5 : (y === y0 + 14 || x === x0 + 14) ? -7 : 0;
            px(ctx, x, y, rgb(base + 3 + n + edge, base + 1 + n + edge, base - 2 + n + edge));
          }
        }
      }
    }
    addGrain(ctx, 64, 64, 441123, 5);
    return obj.canvas;
  }

  function generateCeilingTexture() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;
    var rng = makeRng(773311);
    rect(ctx, 0, 0, 64, 64, rgb(14, 13, 15));
    for (var ty = 0; ty < 4; ty++) {
      var off = (ty % 2) * 8;
      for (var tx = -1; tx < 5; tx++) {
        var x0 = tx * 16 + off;
        var y0 = ty * 16;
        var base = 27 + Math.floor(rng() * 12);
        for (var y = y0 + 1; y < y0 + 15; y++) {
          for (var x = Math.max(0, x0 + 1); x < Math.min(64, x0 + 15); x++) {
            var n = (rng() - 0.5) * 10;
            px(ctx, x, y, rgb(base + n, base + n, base + 3 + n));
          }
        }
      }
    }
    // Dark wooden/iron ceiling beam running across
    rect(ctx, 0, 28, 64, 6, rgb(24, 19, 15));
    rect(ctx, 0, 29, 64, 2, rgb(35, 28, 21));
    addGrain(ctx, 64, 64, 773312, 4);
    return obj.canvas;
  }

  // =========================================================================
  // WORLD BILLBOARD SPRITES (64x80 for upright, 64x64 for floor objects)
  // =========================================================================

  function drawOrcBase(ctx, pose) {
    // pose: 'idle' | 'hurt' | 'attack'
    var isHurt = pose === 'hurt';
    var isAtk = pose === 'attack';

    var skinDark = isHurt ? '#4a261f' : '#2a391c';
    var skinMid = isHurt ? '#733b2c' : '#465e2d';
    var skinHi = isHurt ? '#9c523b' : '#658143';
    var leatherDark = '#2a1c14';
    var leatherMid = '#4a3122';
    var leatherHi = '#6b4832';
    var ironDark = '#30343a';
    var ironMid = '#5d6570';
    var ironHi = '#96a0ad';
    var bone = '#ddd4b6';

    var bodyShiftX = isHurt ? 2 : 0;
    var bodyShiftY = isHurt ? 2 : isAtk ? -1 : 0;

    // Ground shadow
    ellipse(ctx, 32, 76, 18, 3.5, 'rgba(0,0,0,0.45)');

    // --- LEGS & HEAVY BOOTS ---
    // Left leg
    rect(ctx, 21 + bodyShiftX, 53 + bodyShiftY, 8, 12, skinDark);
    rect(ctx, 22 + bodyShiftX, 53 + bodyShiftY, 5, 11, skinMid);
    // Right leg
    rect(ctx, 35 + bodyShiftX, 53 + bodyShiftY, 8, 12, skinDark);
    rect(ctx, 36 + bodyShiftX, 53 + bodyShiftY, 5, 11, skinMid);

    // Knee guards
    rect(ctx, 21 + bodyShiftX, 57 + bodyShiftY, 8, 4, ironMid);
    rect(ctx, 22 + bodyShiftX, 57 + bodyShiftY, 5, 2, ironHi);
    rect(ctx, 35 + bodyShiftX, 57 + bodyShiftY, 8, 4, ironMid);
    rect(ctx, 36 + bodyShiftX, 57 + bodyShiftY, 5, 2, ironHi);

    // Boots
    rect(ctx, 18 + bodyShiftX, 64 + bodyShiftY, 11, 11, leatherDark);
    rect(ctx, 19 + bodyShiftX, 65 + bodyShiftY, 7, 8, leatherMid);
    rect(ctx, 18 + bodyShiftX, 72 + bodyShiftY, 11, 3, '#1a120d');
    rect(ctx, 35 + bodyShiftX, 64 + bodyShiftY, 11, 11, leatherDark);
    rect(ctx, 36 + bodyShiftX, 65 + bodyShiftY, 7, 8, leatherMid);
    rect(ctx, 35 + bodyShiftX, 72 + bodyShiftY, 11, 3, '#1a120d');

    // Tattered armored loincloth / kilt
    poly(ctx, [
      [20 + bodyShiftX, 45 + bodyShiftY],
      [44 + bodyShiftX, 45 + bodyShiftY],
      [46 + bodyShiftX, 57 + bodyShiftY],
      [39 + bodyShiftX, 54 + bodyShiftY],
      [32 + bodyShiftX, 59 + bodyShiftY],
      [25 + bodyShiftX, 54 + bodyShiftY],
      [18 + bodyShiftX, 57 + bodyShiftY]
    ], leatherDark);
    rect(ctx, 25 + bodyShiftX, 47 + bodyShiftY, 14, 9, leatherMid);
    rect(ctx, 29 + bodyShiftX, 48 + bodyShiftY, 6, 8, '#3a2219');

    // --- TORSO (broad hunched orc warrior chest) ---
    ellipse(ctx, 32 + bodyShiftX, 34 + bodyShiftY, 14, 13, skinDark);
    ellipse(ctx, 32 + bodyShiftX, 33 + bodyShiftY, 12, 11, skinMid);

    // Boiled leather cuirass & diagonal strap
    poly(ctx, [
      [20 + bodyShiftX, 24 + bodyShiftY],
      [44 + bodyShiftX, 24 + bodyShiftY],
      [42 + bodyShiftX, 46 + bodyShiftY],
      [22 + bodyShiftX, 46 + bodyShiftY]
    ], leatherDark);
    poly(ctx, [
      [22 + bodyShiftX, 25 + bodyShiftY],
      [41 + bodyShiftX, 25 + bodyShiftY],
      [40 + bodyShiftX, 44 + bodyShiftY],
      [23 + bodyShiftX, 44 + bodyShiftY]
    ], leatherMid);
    // Chest plates / studs
    rect(ctx, 24 + bodyShiftX, 27 + bodyShiftY, 7, 6, leatherHi);
    rect(ctx, 33 + bodyShiftX, 27 + bodyShiftY, 7, 6, leatherHi);
    line(ctx, 21 + bodyShiftX, 25 + bodyShiftY, 42 + bodyShiftX, 44 + bodyShiftY, '#221510', 3);
    px(ctx, 25 + bodyShiftX, 29 + bodyShiftY, ironHi);
    px(ctx, 30 + bodyShiftX, 34 + bodyShiftY, ironHi);
    px(ctx, 36 + bodyShiftX, 39 + bodyShiftY, ironHi);

    // Heavy iron-buckled belt
    rect(ctx, 20 + bodyShiftX, 43 + bodyShiftY, 24, 5, '#1e1410');
    rect(ctx, 28 + bodyShiftX, 43 + bodyShiftY, 8, 5, ironMid);
    rect(ctx, 30 + bodyShiftX, 44 + bodyShiftY, 4, 3, '#c8a962');

    // Spiked shoulder pauldrons
    ellipse(ctx, 18 + bodyShiftX, 25 + bodyShiftY, 7, 6, ironDark);
    ellipse(ctx, 18 + bodyShiftX, 24 + bodyShiftY, 6, 4.5, ironMid);
    line(ctx, 14 + bodyShiftX, 21 + bodyShiftY, 11 + bodyShiftX, 16 + bodyShiftY, ironHi, 2);
    line(ctx, 18 + bodyShiftX, 19 + bodyShiftY, 18 + bodyShiftX, 14 + bodyShiftY, ironHi, 2);

    ellipse(ctx, 46 + bodyShiftX, 25 + bodyShiftY, 7, 6, leatherDark);
    ellipse(ctx, 46 + bodyShiftX, 24 + bodyShiftY, 6, 4.5, leatherHi);
    line(ctx, 49 + bodyShiftX, 21 + bodyShiftY, 53 + bodyShiftX, 16 + bodyShiftY, bone, 2);

    // --- LEFT ARM (viewer's left, orc's right - gripping jagged cleaver) ---
    if (isAtk) {
      // Raised high sweeping cleaver!
      line(ctx, 16, 26, 11, 14, skinDark, 7);
      line(ctx, 16, 26, 11, 14, skinMid, 5);
      line(ctx, 15, 24, 11, 15, skinHi, 2);
      // Bracer
      rect(ctx, 9, 13, 6, 5, ironMid);
      // Cleaver held overhead/angled forward
      line(ctx, 8, 15, 34, 4, '#3d2414', 3); // handle
      poly(ctx, [[16, 8], [44, 2], [46, 12], [38, 15], [20, 14]], ironMid);
      poly(ctx, [[18, 9], [43, 3], [44, 7], [20, 11]], ironHi);
      // Jagged edge & blood
      px(ctx, 29, 14, '#1b1d20');
      px(ctx, 36, 14, '#1b1d20');
      line(ctx, 35, 13, 45, 11, '#8c1616', 2);
      // Motion glint arc
      line(ctx, 46, 5, 52, 16, 'rgba(255,220,170,0.65)', 1);
    } else {
      // Menacing low-held cleaver
      line(ctx, 16 + bodyShiftX, 28 + bodyShiftY, 11 + bodyShiftX, 42 + bodyShiftY, skinDark, 7);
      line(ctx, 16 + bodyShiftX, 28 + bodyShiftY, 11 + bodyShiftX, 42 + bodyShiftY, skinMid, 5);
      line(ctx, 15 + bodyShiftX, 29 + bodyShiftY, 11 + bodyShiftX, 39 + bodyShiftY, skinHi, 2);
      // Iron bracer
      rect(ctx, 8 + bodyShiftX, 38 + bodyShiftY, 6, 6, ironDark);
      rect(ctx, 9 + bodyShiftX, 39 + bodyShiftY, 4, 4, ironMid);
      // Fist
      ellipse(ctx, 11 + bodyShiftX, 46 + bodyShiftY, 3.5, 3.5, skinMid);
      // Massive jagged Orc Cleaver hanging forward
      line(ctx, 11 + bodyShiftX, 40 + bodyShiftY, 8 + bodyShiftX, 65 + bodyShiftY, '#3d2414', 3);
      poly(ctx, [
        [10 + bodyShiftX, 47 + bodyShiftY],
        [4 + bodyShiftX, 50 + bodyShiftY],
        [3 + bodyShiftX, 67 + bodyShiftY],
        [13 + bodyShiftX, 64 + bodyShiftY],
        [12 + bodyShiftX, 50 + bodyShiftY]
      ], ironDark);
      poly(ctx, [
        [9 + bodyShiftX, 48 + bodyShiftY],
        [5 + bodyShiftX, 51 + bodyShiftY],
        [5 + bodyShiftX, 64 + bodyShiftY],
        [11 + bodyShiftX, 62 + bodyShiftY]
      ], ironMid);
      // Sharp bright cutting edge & notches
      line(ctx, 4 + bodyShiftX, 51 + bodyShiftY, 4 + bodyShiftX, 66 + bodyShiftY, ironHi, 1);
      px(ctx, 4 + bodyShiftX, 56 + bodyShiftY, '#1a1a1c');
      px(ctx, 4 + bodyShiftX, 61 + bodyShiftY, '#1a1a1c');
      // Dried blood on cleaver tip
      rect(ctx, 4 + bodyShiftX, 62 + bodyShiftY, 4, 4, '#7d1515');
      px(ctx, 5 + bodyShiftX, 65 + bodyShiftY, '#a61e1e');
    }

    // --- RIGHT ARM (viewer's right, muscular claw/spiked bracer) ---
    var rEndX = isAtk ? 54 : 52 + bodyShiftX;
    var rEndY = isAtk ? 36 : 44 + bodyShiftY;
    line(ctx, 48 + bodyShiftX, 28 + bodyShiftY, rEndX, rEndY, skinDark, 7);
    line(ctx, 48 + bodyShiftX, 28 + bodyShiftY, rEndX, rEndY, skinMid, 5);
    line(ctx, 48 + bodyShiftX, 28 + bodyShiftY, rEndX - 1, rEndY - 3, skinHi, 2);
    rect(ctx, rEndX - 3, rEndY - 4, 6, 6, ironDark);
    rect(ctx, rEndX - 2, rEndY - 3, 4, 4, ironMid);
    px(ctx, rEndX + 3, rEndY - 2, ironHi);
    ellipse(ctx, rEndX, rEndY + 3, 3.5, 3.5, skinMid);

    // --- HEAD (brutal tusked orc head) ---
    var hx = 32 + bodyShiftX;
    var hy = 15 + bodyShiftY;

    // Thick neck
    rect(ctx, hx - 6, hy + 5, 12, 7, skinDark);
    rect(ctx, hx - 4, hy + 6, 8, 5, skinMid);

    // Pointed ears
    poly(ctx, [[hx - 8, hy - 1], [hx - 14, hy - 4], [hx - 9, hy + 3]], skinDark);
    poly(ctx, [[hx - 8, hy], [hx - 12, hy - 3], [hx - 9, hy + 2]], skinMid);
    poly(ctx, [[hx + 8, hy - 1], [hx + 14, hy - 4], [hx + 9, hy + 3]], skinDark);
    poly(ctx, [[hx + 8, hy], [hx + 12, hy - 3], [hx + 9, hy + 2]], skinMid);

    // Skull & heavy jaw
    ellipse(ctx, hx, hy, 8.5, 9, skinDark);
    ellipse(ctx, hx, hy - 0.5, 7.5, 8, skinMid);
    ellipse(ctx, hx, hy - 3, 6.5, 4, skinHi); // forehead highlight

    // Dark iron browband / crude war helm top
    poly(ctx, [
      [hx - 8, hy - 3],
      [hx - 6, hy - 9],
      [hx + 6, hy - 9],
      [hx + 8, hy - 3]
    ], ironDark);
    rect(ctx, hx - 6, hy - 8, 12, 3, ironMid);
    rect(ctx, hx - 4, hy - 8, 6, 1, ironHi);
    // Small jagged helm horns/ridges
    px(ctx, hx, hy - 10, ironHi);
    px(ctx, hx - 5, hy - 10, ironMid);
    px(ctx, hx + 5, hy - 10, ironMid);

    // Furrowed heavy brow shadow
    rect(ctx, hx - 6, hy - 3, 12, 2, skinDark);

    // Glowing menacing eyes
    var eyeOuter = isAtk ? '#ff2a00' : '#d6320e';
    var eyeCore = isAtk ? '#ffee66' : '#ffaa22';
    rect(ctx, hx - 5, hy - 1, 3, 2, '#140806');
    rect(ctx, hx + 2, hy - 1, 3, 2, '#140806');
    px(ctx, hx - 4, hy - 1, eyeOuter);
    px(ctx, hx - 3, hy - 1, eyeCore);
    px(ctx, hx + 3, hy - 1, eyeCore);
    px(ctx, hx + 4, hy - 1, eyeOuter);

    // Flat snout/nose
    rect(ctx, hx - 2, hy + 1, 4, 2, skinDark);
    px(ctx, hx - 1, hy + 1, skinHi);
    px(ctx, hx + 1, hy + 1, skinHi);

    // Snarling mouth & protruding tusks
    var mouthH = isAtk ? 4 : 3;
    rect(ctx, hx - 5, hy + 4, 10, mouthH, '#240b0b');
    rect(ctx, hx - 3, hy + 5, 6, mouthH - 1, '#5e1414');
    // Lower tusks jutting up
    rect(ctx, hx - 5, hy + 3, 2, 4, bone);
    px(ctx, hx - 5, hy + 2, '#fff9e6');
    rect(ctx, hx + 3, hy + 3, 2, 4, bone);
    px(ctx, hx + 4, hy + 2, '#fff9e6');
    // Teeth
    px(ctx, hx - 2, hy + 4, '#d4cab0');
    px(ctx, hx, hy + 4, '#d4cab0');
    px(ctx, hx + 2, hy + 4, '#d4cab0');

    // Hurt bloodied slash & red flash rim
    if (isHurt) {
      line(ctx, 22, 24, 44, 42, '#c81616', 2);
      line(ctx, 23, 23, 45, 41, '#ff5244', 1);
      px(ctx, 27, 17, '#cc1818');
      px(ctx, 28, 18, '#ff4030');
      px(ctx, 35, 32, '#aa1111');
      px(ctx, 36, 35, '#cc1818');
    }
  }

  function generateOrcSprite(pose) {
    var obj = createCanvas(64, 80);
    drawOrcBase(obj.ctx, pose);
    addGrain(obj.ctx, 64, 80, pose === 'hurt' ? 502 : pose === 'attack' ? 503 : 501, 7);
    if (pose === 'hurt') {
      addOutline(obj.ctx, 64, 80, 170, 26, 20, 240);
    } else {
      addOutline(obj.ctx, 64, 80, 12, 10, 9, 235);
    }
    return obj.canvas;
  }

  function generateChestSprite(opened) {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;

    // Ground shadow
    ellipse(ctx, 32, 57, 22, 4, 'rgba(0,0,0,0.52)');

    // Lower wooden chest body
    rect(ctx, 13, 34, 38, 22, '#2a180d');
    rect(ctx, 14, 35, 36, 20, '#4f2f1a');
    // Wood plank grooves & highlights
    for (var py = 38; py <= 52; py += 4) {
      line(ctx, 14, py, 49, py, '#2c190d', 1);
      line(ctx, 14, py + 1, 49, py + 1, '#663e23', 1);
    }
    // Side shading
    rect(ctx, 14, 35, 4, 20, 'rgba(0,0,0,0.28)');
    rect(ctx, 46, 35, 4, 20, 'rgba(0,0,0,0.34)');

    // Vertical iron bands
    rect(ctx, 18, 34, 4, 22, '#34383f');
    rect(ctx, 19, 35, 2, 20, '#626973');
    rect(ctx, 42, 34, 4, 22, '#34383f');
    rect(ctx, 43, 35, 2, 20, '#626973');
    // Bottom iron trim
    rect(ctx, 13, 53, 38, 3, '#2d3138');
    rect(ctx, 14, 53, 36, 1, '#58606a');

    // Rivets
    var rivets = [37, 44, 50];
    for (var i = 0; i < rivets.length; i++) {
      px(ctx, 19, rivets[i], '#9aa3b0');
      px(ctx, 43, rivets[i], '#9aa3b0');
    }

    if (!opened) {
      // Closed arched heavy oak lid
      poly(ctx, [[12, 34], [15, 23], [49, 23], [52, 34]], '#341e10');
      poly(ctx, [[14, 33], [16, 24], [48, 24], [50, 33]], '#623b21');
      rect(ctx, 16, 25, 32, 3, '#7c4c2b');
      line(ctx, 15, 29, 49, 29, '#392112', 1);
      // Iron bands continuing over lid
      rect(ctx, 18, 23, 4, 11, '#393e46');
      rect(ctx, 19, 24, 2, 10, '#727b87');
      rect(ctx, 42, 23, 4, 11, '#393e46');
      rect(ctx, 43, 24, 2, 10, '#727b87');
      // Rim & lockplate
      rect(ctx, 12, 33, 40, 2, '#22262b');
      rect(ctx, 28, 31, 8, 9, '#493c23');
      rect(ctx, 29, 32, 6, 7, '#a8893c');
      rect(ctx, 30, 33, 4, 2, '#dfc06a');
      rect(ctx, 31, 35, 2, 3, '#1a120a');
    } else {
      // Open lid tilted up behind
      poly(ctx, [[13, 34], [11, 15], [53, 15], [51, 34]], '#26150b');
      poly(ctx, [[15, 32], [14, 17], [50, 17], [49, 32]], '#3d2414');
      rect(ctx, 13, 15, 38, 3, '#5d381f');
      // Iron inner bands on lid
      rect(ctx, 18, 16, 4, 17, '#34383f');
      rect(ctx, 42, 16, 4, 17, '#34383f');
      // Dark open cavity
      rect(ctx, 15, 29, 34, 6, '#120a06');
      // Subtle treasure glint inside
      ellipse(ctx, 27, 32, 6, 2, '#967628');
      px(ctx, 25, 31, '#ffe066');
      px(ctx, 29, 32, '#ffd24d');
      px(ctx, 36, 32, '#cc2838');
      px(ctx, 37, 31, '#ff6878');
      // Open latch hanging down
      rect(ctx, 29, 35, 6, 5, '#8c7030');
      rect(ctx, 31, 36, 2, 3, '#1a120a');
    }

    addGrain(ctx, 64, 64, opened ? 611 : 610, 6);
    addOutline(ctx, 64, 64, 12, 10, 8, 235);
    return obj.canvas;
  }

  // Carved 1996 Daggerfall octagonal stone Relic Pedestal (64x64)
  function generatePedestalSprite() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;

    var stoneDeep = '#201f1e';
    var stoneDark = '#373533';
    var stoneMid  = '#5b5854';
    var stoneHi   = '#827e78';
    var stoneSpec = '#a39e96';
    var goldDark  = '#3b2e16';
    var goldMid   = '#6e582c';
    var goldHi    = '#9e8246';
    var goldSpec  = '#c7ad6c';

    // Deep ground shadow beneath altar base
    ellipse(ctx, 32, 58, 22, 4.5, 'rgba(0,0,0,0.58)');

    // --- LOWER STEPPED OCTAGONAL PLINTH BASE (y 48..58) ---
    poly(ctx, [[12, 57], [16, 51], [48, 51], [52, 57]], stoneDeep);
    rect(ctx, 15, 52, 34, 5, stoneDark);
    rect(ctx, 17, 52, 20, 4, stoneMid);
    line(ctx, 16, 51, 48, 51, stoneHi, 1);
    line(ctx, 12, 57, 52, 57, '#141210', 1);

    // Upper stepped plinth tier (y 44..51)
    poly(ctx, [[17, 51], [20, 46], [44, 46], [47, 51]], stoneDark);
    rect(ctx, 20, 47, 24, 4, stoneMid);
    rect(ctx, 21, 47, 12, 3, stoneHi);
    line(ctx, 20, 46, 44, 46, stoneSpec, 1);

    // --- FLUTED STONE COLUMN SHAFT (y 30..46) ---
    rect(ctx, 22, 30, 20, 16, stoneDark);
    rect(ctx, 24, 30, 14, 16, stoneMid);
    rect(ctx, 25, 30, 6, 16, stoneHi);
    // Vertical carved architectural flutes
    var flutes = [25, 29, 34, 38];
    for (var f = 0; f < flutes.length; f++) {
      line(ctx, flutes[f], 32, flutes[f], 45, stoneDeep, 1);
      line(ctx, flutes[f] + 1, 32, flutes[f] + 1, 45, f < 2 ? stoneSpec : stoneHi, 1);
    }

    // Tarnished antique-gold collar ring & carved relic sigil around shaft
    rect(ctx, 21, 35, 22, 5, goldDark);
    rect(ctx, 22, 36, 20, 3, goldMid);
    rect(ctx, 22, 36, 12, 1, goldHi);
    // Central glowing gold diamond seal on front of pedestal
    poly(ctx, [[32, 34], [36, 37.5], [32, 41], [28, 37.5]], goldDark);
    poly(ctx, [[32, 35], [35, 37.5], [32, 40], [29, 37.5]], goldHi);
    px(ctx, 32, 37, goldSpec);

    // --- ORNATE GILDED TOP ALTAR CAPITAL & RELIC TRAY (y 22..31) ---
    poly(ctx, [[18, 30], [15, 24], [49, 24], [46, 30]], stoneDark);
    poly(ctx, [[19, 29], [17, 25], [47, 25], [45, 29]], stoneMid);
    rect(ctx, 16, 24, 32, 2, stoneHi);
    // Gold filigree lip rim around altar capital
    rect(ctx, 15, 24, 34, 3, goldDark);
    rect(ctx, 16, 25, 32, 2, goldMid);
    rect(ctx, 16, 25, 22, 1, goldHi);
    px(ctx, 18, 25, goldSpec);
    px(ctx, 32, 25, goldSpec);
    px(ctx, 44, 25, goldHi);

    // Top altar surface tray (weathered carved stone recess — the floating relic provides the glow!)
    ellipse(ctx, 32, 24, 15, 3.2, stoneDeep);
    ellipse(ctx, 32, 23.5, 13, 2.4, stoneMid);
    ellipse(ctx, 32, 23.5, 8, 1.4, stoneHi);
    px(ctx, 27, 23, stoneSpec);
    px(ctx, 37, 23, stoneHi);

    addGrain(ctx, 64, 64, 619, 5);
    addOutline(ctx, 64, 64, 12, 10, 8, 235);
    return obj.canvas;
  }

  function generateStairsSprite() {
    var obj = createCanvas(64, 80);
    var ctx = obj.ctx;
    var rng = makeRng(8080);

    // Heavy stone archway surround
    poly(ctx, [
      [4, 78], [4, 26], [10, 14], [20, 6], [32, 4], [44, 6], [54, 14], [60, 26], [60, 78]
    ], '#29292c');

    // Stone blocks around the arch rim
    for (var y = 6; y < 78; y += 8) {
      for (var x = 5; x < 59; x += 9) {
        var dx = x + 4 - 32;
        var dy = y + 4 - 34;
        if (y > 24 && x > 14 && x < 42) continue;
        if (dx * dx / 360 + dy * dy / 520 < 0.72) continue;
        var c = 52 + Math.floor(rng() * 22);
        rect(ctx, x, y, 8, 7, rgb(c, c - 1, c - 3));
        line(ctx, x, y, x + 7, y, rgb(c + 16, c + 14, c + 12), 1);
        line(ctx, x, y + 6, x + 7, y + 6, rgb(c - 22, c - 22, c - 22), 1);
      }
    }

    // Keystone at top of arch
    poly(ctx, [[27, 4], [37, 4], [35, 14], [29, 14]], '#5e5d5a');
    line(ctx, 28, 5, 36, 5, '#85827c', 1);

    // Deep dark archway opening
    poly(ctx, [
      [14, 77], [14, 30], [18, 20], [25, 14], [32, 12], [39, 14], [46, 20], [50, 30], [50, 77]
    ], '#060508');

    // Eerie faint abyssal mist glow deep inside
    for (var gy = 20; gy < 55; gy++) {
      var ga = (1 - Math.abs(gy - 36) / 20) * 0.22;
      if (ga > 0) {
        rect(ctx, 20, gy, 24, 1, rgb(85, 125, 155, ga));
      }
    }

    // Descending carved stone steps going down into darkness
    var stepCount = 7;
    for (var s = 0; s < stepCount; s++) {
      var t = s / (stepCount - 1); // 0 = deepest, 1 = front/bottom
      var sy = Math.round(38 + t * 34);
      var inset = Math.round((1 - t) * 7);
      var sw = 36 - inset * 2;
      var sx = 14 + inset;
      var shade = Math.round(24 + t * 52);
      // Step top face
      rect(ctx, sx, sy, sw, 3, rgb(shade + 14, shade + 12, shade + 10));
      // Step riser face
      rect(ctx, sx, sy + 3, sw, 4, rgb(shade - 10, shade - 11, shade - 10));
      // Edge bevel highlight
      line(ctx, sx, sy, sx + sw - 1, sy, rgb(shade + 26, shade + 24, shade + 20), 1);
    }

    // Moss tufts on arch
    for (var m = 0; m < 16; m++) {
      var mx = rng() < 0.5 ? 6 + Math.floor(rng() * 9) : 49 + Math.floor(rng() * 9);
      var my = 20 + Math.floor(rng() * 52);
      rect(ctx, mx, my, 2, 2, rgb(32, 56, 26));
    }

    // Tiny eerie rune/down-arrow glow above arch
    px(ctx, 32, 9, '#8fd8ff');
    px(ctx, 31, 8, '#4a98c8');
    px(ctx, 33, 8, '#4a98c8');

    addGrain(ctx, 64, 80, 8081, 6);
    addOutline(obj.ctx, 64, 80, 10, 9, 10, 240);
    return obj.canvas;
  }

  function generateLootBagSprite() {
    var obj = createCanvas(64, 64);
    var ctx = obj.ctx;

    // Ground shadow
    ellipse(ctx, 32, 55, 16, 4, 'rgba(0,0,0,0.5)');

    // Plump tied leather loot sack
    ellipse(ctx, 30, 45, 12, 10, '#3a2312');
    ellipse(ctx, 29, 44, 10, 8.5, '#644024');
    ellipse(ctx, 27, 41, 6, 4, '#835633');
    // Sack folds
    line(ctx, 25, 38, 23, 50, '#3e2514', 1);
    line(ctx, 34, 39, 36, 49, '#3e2514', 1);

    // Tied top neck & gathered cloth
    poly(ctx, [[24, 34], [27, 27], [34, 27], [36, 34]], '#57361e');
    poly(ctx, [[26, 33], [28, 28], [32, 28], [33, 33]], '#784d2c');
    // Rope tie
    rect(ctx, 25, 33, 10, 3, '#b4924c');
    rect(ctx, 26, 34, 8, 1, '#d8b768');

    // Spilled gleaming gold coins & tiny ruby potion vial beside sack
    ellipse(ctx, 43, 52, 4, 2, '#9a7a26');
    px(ctx, 41, 51, '#ffe066');
    px(ctx, 44, 52, '#ffd24c');
    px(ctx, 46, 53, '#f5c040');
    px(ctx, 18, 53, '#ffd24c');

    // Tiny potion bottle next to bag
    rect(ctx, 42, 44, 5, 6, '#7a1622');
    rect(ctx, 43, 45, 3, 4, '#d62839');
    px(ctx, 43, 45, '#ff8896');
    rect(ctx, 43, 41, 3, 3, '#9ba8b4');
    rect(ctx, 43, 40, 3, 1, '#8c6239');

    // Subtle magical loot sparkles
    px(ctx, 30, 23, '#ffea99');
    px(ctx, 45, 38, '#ffe082');

    addGrain(ctx, 64, 64, 707, 6);
    addOutline(ctx, 64, 64, 14, 10, 8, 230);
    return obj.canvas;
  }

  // =========================================================================
  // FIRST-PERSON VIEWMODELS (96x96 transparent pixel art)
  // =========================================================================

  function drawGlovedHand(ctx, cx, cy, flip) {
    var s = flip ? -1 : 1;
    // Wrist & sleeve
    poly(ctx, [
      [cx - 8 * s, cy + 28],
      [cx + 10 * s, cy + 28],
      [cx + 12 * s, cy + 6],
      [cx - 6 * s, cy + 6]
    ], '#2a1c15');
    poly(ctx, [
      [cx - 5 * s, cy + 28],
      [cx + 7 * s, cy + 28],
      [cx + 8 * s, cy + 8],
      [cx - 4 * s, cy + 8]
    ], '#483123');
    // Leather cuff
    rect(ctx, Math.min(cx - 7 * s, cx + 11 * s), cy + 7, 18, 5, '#5a3d29');
    rect(ctx, Math.min(cx - 7 * s, cx + 11 * s), cy + 7, 18, 2, '#795439');
    // Gripping knuckles / leather glove
    ellipse(ctx, cx + 1 * s, cy, 9, 8, '#3d281c');
    ellipse(ctx, cx + 1 * s, cy - 1, 7, 6, '#65442f');
    // Knuckle highlights
    rect(ctx, cx - 4, cy - 4, 3, 3, '#825a3e');
    rect(ctx, cx, cy - 5, 3, 3, '#825a3e');
    rect(ctx, cx + 4, cy - 3, 3, 3, '#825a3e');
  }

  function generateViewmodel(kind) {
    var obj = createCanvas(96, 96);
    var ctx = obj.ctx;

    if (kind === 'sword') {
      // Diagonal gleaming iron sword blade
      poly(ctx, [[16, 8], [24, 10], [64, 60], [54, 67]], '#5c6470');
      poly(ctx, [[16, 8], [22, 11], [61, 61], [57, 64]], '#a8b3c2');
      line(ctx, 17, 10, 56, 61, '#dbe3ed', 1); // razor edge
      line(ctx, 21, 14, 59, 62, '#3d434d', 2); // fuller
      // Ornate crossguard
      line(ctx, 43, 73, 71, 51, '#3a342c', 6);
      line(ctx, 44, 72, 70, 52, '#8b7548', 3);
      line(ctx, 46, 70, 68, 53, '#c7ab6c', 1);
      // Hilt & pommel
      line(ctx, 59, 63, 73, 81, '#4a2b18', 6);
      ellipse(ctx, 74, 83, 5, 5, '#8b7548');
      drawGlovedHand(ctx, 64, 72, false);
    } else if (kind === 'dagger') {
      // Compact sharp dirk
      poly(ctx, [[28, 24], [35, 28], [62, 62], [53, 68]], '#5b636e');
      poly(ctx, [[28, 24], [33, 28], [59, 62], [55, 65]], '#a6b0bd');
      line(ctx, 29, 25, 55, 64, '#dde5ef', 1);
      // Small brass guard
      line(ctx, 48, 70, 66, 56, '#7a6338', 4);
      line(ctx, 58, 63, 70, 79, '#442616', 5);
      drawGlovedHand(ctx, 63, 71, false);
    } else if (kind === 'spear') {
      // Long oak shaft + keen iron spearhead
      line(ctx, 24, 24, 78, 92, '#472c18', 7);
      line(ctx, 25, 24, 77, 90, '#6e4526', 4);
      line(ctx, 26, 25, 76, 88, '#8a5832', 1);
      // Iron socket & wrappings
      line(ctx, 22, 22, 34, 36, '#484f59', 7);
      line(ctx, 24, 24, 34, 35, '#8d97a6', 2);
      // Spearhead
      poly(ctx, [[6, 4], [25, 16], [28, 28], [16, 25]], '#626b78');
      poly(ctx, [[6, 4], [23, 17], [25, 24]], '#b8c3d1');
      line(ctx, 7, 5, 24, 18, '#eef4fc', 1);
      drawGlovedHand(ctx, 63, 73, false);
    } else if (kind === 'mace') {
      // Heavy flanged iron war-mace
      line(ctx, 32, 32, 72, 86, '#3e2716', 6);
      line(ctx, 33, 32, 71, 84, '#664125', 3);
      // Iron collar
      line(ctx, 30, 30, 42, 46, '#49505a', 8);
      // Flanged mace head
      ellipse(ctx, 28, 26, 13, 13, '#353a42');
      ellipse(ctx, 27, 25, 10, 10, '#646c78');
      // Sharp flanges
      poly(ctx, [[24, 8], [30, 8], [32, 22], [22, 22]], '#96a0ae');
      poly(ctx, [[10, 22], [24, 20], [24, 30], [10, 28]], '#85909e');
      poly(ctx, [[32, 20], [45, 22], [45, 28], [32, 30]], '#757f8d');
      poly(ctx, [[14, 12], [24, 18], [19, 24], [11, 16]], '#b4bfcc');
      drawGlovedHand(ctx, 61, 72, false);
    } else if (kind === 'staff_wood') {
      // Humble weathered wooden starter staff bound with twine & a dim quartz knob
      line(ctx, 26, 22, 76, 94, '#2d1c10', 8);
      line(ctx, 27, 22, 75, 92, '#4d321d', 5);
      line(ctx, 28, 24, 73, 90, '#69472b', 2);
      // Slight gnarled knot & leather twine wrapping
      px(ctx, 44, 48, '#2b1a0e');
      px(ctx, 45, 49, '#2b1a0e');
      line(ctx, 24, 26, 33, 22, '#7d6344', 3);
      line(ctx, 26, 30, 35, 26, '#5c462e', 2);
      // Simple wooden crook holding a small dull quartz pebble
      line(ctx, 27, 24, 19, 15, '#3b2413', 4);
      line(ctx, 27, 24, 33, 14, '#3b2413', 4);
      poly(ctx, [[25, 10], [30, 16], [26, 21], [20, 16]], '#8a8272');
      poly(ctx, [[25, 12], [28, 16], [25, 19], [22, 16]], '#b5ad9c');
      px(ctx, 24, 14, '#ded7c8');
      drawGlovedHand(ctx, 61, 72, false);
    } else if (kind === 'staff') {
      // Gnarled oak mage staff with glowing arcane crystal
      line(ctx, 26, 22, 76, 94, '#3e2614', 8);
      line(ctx, 27, 22, 75, 92, '#684224', 5);
      line(ctx, 28, 24, 73, 90, '#855732', 2);
      // Twisted wooden prongs cradling arcane gem
      line(ctx, 27, 24, 16, 12, '#4f3019', 4);
      line(ctx, 27, 24, 35, 10, '#4f3019', 4);
      // Glowing cyan-gold arcane crystal
      ellipse(ctx, 24, 15, 12, 12, 'rgba(70,190,255,0.22)');
      poly(ctx, [[24, 5], [31, 14], [25, 23], [17, 15]], '#2e90d4');
      poly(ctx, [[24, 7], [29, 14], [24, 20], [19, 15]], '#78d8ff');
      px(ctx, 23, 11, '#ffffff');
      px(ctx, 24, 12, '#ffffff');
      // Gold runic ring
      line(ctx, 25, 26, 35, 22, '#c7a44a', 3);
      drawGlovedHand(ctx, 61, 72, false);
    } else if (kind === 'staff_birch') {
      // Pale Nordic birch mage staff with dark bark markings & luminous pale-emerald/cyan crystal
      line(ctx, 26, 22, 76, 94, '#8d877c', 8);
      line(ctx, 27, 22, 75, 92, '#d8d2c5', 5);
      line(ctx, 28, 24, 73, 90, '#f2ede2', 2);
      // Characteristic dark horizontal birch bark stripes
      line(ctx, 33, 35, 40, 32, '#3a342e', 2);
      line(ctx, 41, 47, 48, 45, '#423b34', 1);
      line(ctx, 48, 57, 56, 54, '#3a342e', 2);
      line(ctx, 56, 68, 63, 66, '#423b34', 1);
      line(ctx, 64, 79, 71, 77, '#3a342e', 2);
      // Pale birch prongs cradling brighter arcane gem
      line(ctx, 27, 24, 16, 12, '#b9b2a4', 4);
      line(ctx, 27, 24, 35, 10, '#b9b2a4', 4);
      line(ctx, 27, 23, 17, 13, '#ece6d9', 1);
      line(ctx, 27, 23, 34, 11, '#ece6d9', 1);
      // Radiant arcane crystal
      ellipse(ctx, 24, 15, 13, 13, 'rgba(95,240,215,0.28)');
      poly(ctx, [[24, 4], [32, 14], [25, 24], [16, 15]], '#2ab8a4');
      poly(ctx, [[24, 6], [29, 14], [24, 21], [19, 15]], '#8fffe8');
      px(ctx, 23, 10, '#ffffff');
      px(ctx, 24, 11, '#ffffff');
      px(ctx, 22, 13, '#e8fffb');
      // Silver-gold runic ring
      line(ctx, 25, 26, 35, 22, '#e2c76b', 3);
      drawGlovedHand(ctx, 61, 72, false);
    } else if (kind === 'cleaver') {
      // Brutal jagged orc cleaver
      line(ctx, 44, 48, 72, 86, '#3a2214', 6);
      poly(ctx, [
        [10, 14], [38, 10], [54, 48], [32, 60], [12, 34]
      ], '#3c4148');
      poly(ctx, [
        [13, 16], [36, 13], [50, 46], [33, 55], [15, 34]
      ], '#6b727c');
      // Razor jagged front edge
      line(ctx, 11, 15, 13, 35, '#b8c0cb', 2);
      line(ctx, 13, 35, 32, 57, '#b8c0cb', 2);
      // Notches & blood stains
      rect(ctx, 12, 24, 4, 3, '#1a1b1e');
      rect(ctx, 21, 44, 4, 3, '#1a1b1e');
      poly(ctx, [[12, 16], [24, 18], [20, 30], [13, 28]], 'rgba(135,20,20,0.72)');
      drawGlovedHand(ctx, 61, 72, false);
    } else if (kind === 'shield_wood') {
      // Heavy iron-rimmed wooden shield (drawn for left hand side)
      ellipse(ctx, 46, 56, 32, 36, '#32363c');
      ellipse(ctx, 46, 56, 28, 32, '#5e391f');
      // Vertical wood planks
      for (var sx = 24; sx <= 68; sx += 9) {
        line(ctx, sx, 26, sx, 86, '#3b2211', 1);
        line(ctx, sx + 1, 26, sx + 1, 86, '#784c2a', 1);
      }
      // Iron rim & boss
      ellipse(ctx, 46, 56, 11, 11, '#3b414a');
      ellipse(ctx, 45, 55, 8, 8, '#7b8594');
      ellipse(ctx, 43, 53, 4, 4, '#b8c2cf');
      // Rim rivets
      var angs = [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6];
      for (var a = 0; a < angs.length; a++) {
        px(ctx, 46 + Math.cos(angs[a]) * 29, 56 + Math.sin(angs[a]) * 33, '#adb6c2');
      }
    } else if (kind === 'shield_iron') {
      // Heavy riveted iron heater shield
      poly(ctx, [
        [16, 22], [76, 22], [74, 62], [46, 90], [18, 62]
      ], '#2b3038');
      poly(ctx, [
        [20, 26], [72, 26], [70, 60], [46, 85], [22, 60]
      ], '#5b6472');
      poly(ctx, [
        [23, 29], [46, 29], [46, 82], [25, 59]
      ], '#768192');
      // Emblem cross
      rect(ctx, 43, 33, 6, 38, '#a68942');
      rect(ctx, 30, 45, 32, 6, '#a68942');
      rect(ctx, 44, 34, 2, 36, '#dec06e');
      // Rivets
      for (var rx = 23; rx <= 69; rx += 9) {
        px(ctx, rx, 28, '#ccd5e0');
      }
    } else if (kind === 'torch') {
      // Wrapped wooden torch shaft (flame animated dynamically by raycaster!)
      line(ctx, 44, 36, 52, 92, '#3d2412', 10);
      line(ctx, 44, 36, 52, 92, '#643d20', 6);
      line(ctx, 43, 36, 50, 90, '#80512d', 2);
      // Oil-soaked cloth head & iron cage
      rect(ctx, 36, 26, 16, 16, '#2e2119');
      rect(ctx, 38, 28, 12, 12, '#4d3322');
      rect(ctx, 36, 37, 16, 4, '#444a54');
      rect(ctx, 37, 38, 14, 2, '#7c8591');
      // Glowing ember coals on top
      rect(ctx, 38, 25, 12, 4, '#c43e14');
      rect(ctx, 40, 24, 8, 3, '#ff8822');
      drawGlovedHand(ctx, 48, 69, true);
    } else if (kind === 'bow' || kind === 'bow_long') {
      var woodDark = kind === 'bow_long' ? '#3a2210' : '#4f3018';
      var woodMid = kind === 'bow_long' ? '#633c1d' : '#7d4f2a';
      var woodHi = kind === 'bow_long' ? '#85532b' : '#a16b3b';
      // Curved bow stave + bowstring + nocked iron-tipped arrow
      line(ctx, 42, 10, 26, 36, woodDark, 7);
      line(ctx, 26, 36, 26, 62, woodDark, 7);
      line(ctx, 26, 62, 42, 88, woodDark, 7);
      line(ctx, 42, 10, 27, 36, woodMid, 4);
      line(ctx, 27, 36, 27, 62, woodMid, 4);
      line(ctx, 27, 62, 42, 88, woodMid, 4);
      line(ctx, 41, 12, 29, 36, woodHi, 1);
      // Taut bowstring
      line(ctx, 43, 12, 54, 49, '#c9bda4', 1);
      line(ctx, 54, 49, 43, 86, '#c9bda4', 1);
      // Nocked arrow pointing forward
      line(ctx, 22, 49, 68, 49, '#6e4928', 2);
      poly(ctx, [[12, 49], [24, 44], [24, 54]], '#b4bec9');
      line(ctx, 64, 46, 70, 44, '#c7362c', 2);
      line(ctx, 64, 52, 70, 54, '#c7362c', 2);
      drawGlovedHand(ctx, 30, 52, false);
    } else {
      // Bare gloved adventurer fist / spell hand
      drawGlovedHand(ctx, 50, 70, false);
      // Fingers slightly curled ready
      ellipse(ctx, 44, 62, 4, 6, '#573927');
      ellipse(ctx, 50, 60, 4, 6, '#694631');
      ellipse(ctx, 56, 62, 4, 6, '#5e3e2b');
      ellipse(ctx, 61, 66, 3.5, 5, '#4c3121');
    }

    addGrain(ctx, 96, 96, 3000 + kind.length * 73 + kind.charCodeAt(0), 5);
    addOutline(ctx, 96, 96, 10, 8, 8, 230);
    return obj.canvas;
  }

  // =========================================================================
  // 32x32 ITEM ICONS FOR EVERY ICON IN DF.ITEMS
  // =========================================================================

  function generateIcon(name) {
    var obj = createCanvas(32, 32);
    var ctx = obj.ctx;

    switch (name) {
      case 'sword':
        line(ctx, 25, 5, 11, 19, '#5e6773', 4);
        line(ctx, 25, 5, 12, 18, '#b4bfcc', 2);
        line(ctx, 26, 4, 14, 16, '#eef4fc', 1);
        line(ctx, 7, 15, 17, 25, '#8c723c', 3);
        line(ctx, 8, 16, 16, 24, '#d4b464', 1);
        line(ctx, 11, 21, 5, 27, '#5a361e', 3);
        rect(ctx, 4, 25, 3, 3, '#c8a654');
        break;

      case 'dagger':
        line(ctx, 23, 8, 13, 18, '#66707d', 3);
        line(ctx, 24, 7, 15, 16, '#ced8e3', 1);
        line(ctx, 10, 16, 16, 22, '#7d6336', 2);
        line(ctx, 12, 20, 7, 25, '#59361e', 3);
        px(ctx, 6, 26, '#c2a252');
        break;

      case 'spear':
        line(ctx, 25, 7, 5, 27, '#6b4222', 2);
        line(ctx, 24, 7, 5, 26, '#8f5b32', 1);
        poly(ctx, [[28, 4], [24, 12], [20, 8]], '#9aa6b5');
        line(ctx, 28, 4, 21, 9, '#eef5ff', 1);
        px(ctx, 21, 11, '#b89444');
        break;

      case 'mace':
        line(ctx, 20, 12, 6, 26, '#5c391e', 3);
        line(ctx, 20, 12, 7, 25, '#7e502c', 1);
        ellipse(ctx, 22, 10, 6, 6, '#58606c');
        rect(ctx, 20, 2, 4, 16, '#8e99a8');
        rect(ctx, 14, 8, 16, 4, '#8e99a8');
        ellipse(ctx, 21, 9, 3, 3, '#c4ceda');
        break;

      case 'staff_wood':
        line(ctx, 22, 10, 7, 28, '#3b2413', 3);
        line(ctx, 22, 10, 8, 27, '#634126', 1);
        line(ctx, 19, 12, 23, 15, '#806646', 1);
        poly(ctx, [[23, 5], [26, 9], [23, 12], [20, 9]], '#8f8674');
        px(ctx, 22, 7, '#cfc7b6');
        break;

      case 'staff':
        line(ctx, 22, 10, 7, 28, '#543319', 3);
        line(ctx, 22, 10, 8, 27, '#7d4e29', 1);
        ellipse(ctx, 23, 8, 5, 5, 'rgba(80,195,255,0.45)');
        poly(ctx, [[23, 3], [27, 8], [23, 13], [19, 8]], '#46b5f5');
        px(ctx, 22, 6, '#ffffff');
        px(ctx, 23, 7, '#d8f4ff');
        break;

      case 'staff_birch':
        line(ctx, 22, 10, 7, 28, '#969083', 3);
        line(ctx, 22, 10, 8, 27, '#e6e0d2', 2);
        px(ctx, 18, 15, '#3b352f');
        px(ctx, 19, 15, '#3b352f');
        px(ctx, 14, 20, '#3b352f');
        px(ctx, 11, 24, '#3b352f');
        ellipse(ctx, 23, 8, 5.5, 5.5, 'rgba(95,245,220,0.50)');
        poly(ctx, [[23, 2], [28, 8], [23, 14], [18, 8]], '#34c7b0');
        poly(ctx, [[23, 4], [26, 8], [23, 12], [20, 8]], '#9cffee');
        px(ctx, 22, 6, '#ffffff');
        px(ctx, 23, 7, '#e6fff9');
        break;

      case 'cleaver':
        line(ctx, 13, 19, 6, 26, '#4f2f19', 3);
        poly(ctx, [[12, 6], [26, 6], [26, 17], [14, 21]], '#616974');
        poly(ctx, [[13, 7], [25, 7], [25, 12], [14, 15]], '#9aa4b2');
        line(ctx, 13, 7, 25, 7, '#dde5ef', 1);
        px(ctx, 22, 7, '#1a1a1c'); // notch
        rect(ctx, 21, 8, 4, 4, '#9e1c1c'); // blood
        px(ctx, 23, 14, '#24262b'); // hole
        break;

      case 'shield_wood':
        ellipse(ctx, 16, 16, 11, 12, '#434952');
        ellipse(ctx, 16, 16, 9, 10, '#6e4323');
        line(ctx, 12, 7, 12, 25, '#472a14', 1);
        line(ctx, 16, 6, 16, 26, '#472a14', 1);
        line(ctx, 20, 7, 20, 25, '#472a14', 1);
        ellipse(ctx, 16, 16, 3.5, 3.5, '#8c96a4');
        px(ctx, 15, 15, '#dce4ee');
        break;

      case 'shield_iron':
        poly(ctx, [[6, 5], [26, 5], [25, 19], [16, 28], [7, 19]], '#3b424c');
        poly(ctx, [[8, 7], [24, 7], [23, 18], [16, 25], [9, 18]], '#7a8596');
        poly(ctx, [[9, 8], [16, 8], [16, 24], [10, 18]], '#9ba6b8');
        rect(ctx, 15, 10, 2, 12, '#c8a54a');
        rect(ctx, 11, 14, 10, 2, '#c8a54a');
        break;

      case 'bow':
      case 'bow_long':
        var bCol = name === 'bow_long' ? '#5e391b' : '#85562c';
        var bHi = name === 'bow_long' ? '#8c5a30' : '#b37a42';
        line(ctx, 18, 4, 8, 12, bCol, 3);
        line(ctx, 8, 12, 8, 20, bCol, 3);
        line(ctx, 8, 20, 18, 28, bCol, 3);
        line(ctx, 17, 5, 9, 13, bHi, 1);
        line(ctx, 19, 5, 19, 27, '#cfc3a8', 1);
        // Arrow across bow
        line(ctx, 6, 16, 26, 16, '#7a5230', 2);
        poly(ctx, [[28, 16], [22, 13], [22, 19]], '#c4cdd9');
        px(ctx, 6, 14, '#c9342b');
        px(ctx, 6, 18, '#c9342b');
        break;

      case 'torch':
        line(ctx, 16, 15, 12, 28, '#5e3a1e', 4);
        line(ctx, 16, 15, 13, 27, '#84542e', 2);
        rect(ctx, 13, 12, 7, 4, '#464d57');
        // Flame
        ellipse(ctx, 17, 10, 5, 5, 'rgba(255,120,20,0.45)');
        poly(ctx, [[13, 13], [17, 3], [21, 13]], '#e84812');
        poly(ctx, [[15, 12], [17, 5], [19, 12]], '#ffaa22');
        rect(ctx, 16, 9, 2, 3, '#fff3a8');
        break;

      case 'coat':
        poly(ctx, [[10, 5], [22, 5], [27, 12], [24, 16], [22, 13], [23, 27], [9, 27], [10, 13], [8, 16], [5, 12]], '#5c3921');
        poly(ctx, [[12, 6], [20, 6], [21, 26], [11, 26]], '#75492b');
        line(ctx, 16, 7, 16, 26, '#361f10', 2);
        rect(ctx, 11, 18, 4, 4, '#472a16');
        rect(ctx, 17, 18, 4, 4, '#472a16');
        px(ctx, 15, 12, '#c2a04c');
        px(ctx, 15, 16, '#c2a04c');
        break;

      case 'robe':
        poly(ctx, [[11, 5], [21, 5], [27, 13], [24, 17], [21, 14], [24, 28], [8, 28], [11, 14], [8, 17], [5, 13]], '#28265c');
        poly(ctx, [[12, 6], [20, 6], [22, 27], [10, 27]], '#3b3982');
        // Gold arcane trim
        line(ctx, 16, 7, 16, 27, '#c7a44a', 2);
        line(ctx, 9, 27, 23, 27, '#c7a44a', 1);
        rect(ctx, 13, 5, 6, 3, '#5856a8');
        break;

      case 'chainmail':
        poly(ctx, [[9, 6], [23, 6], [27, 12], [24, 16], [22, 14], [22, 27], [10, 27], [10, 14], [8, 16], [5, 12]], '#565e6b');
        for (var cy = 7; cy <= 26; cy += 2) {
          for (var cx = 9; cx <= 22; cx += 2) {
            px(ctx, cx + (cy % 4 === 0 ? 1 : 0), cy, '#9aa5b5');
            px(ctx, cx, cy + 1, '#3b414a');
          }
        }
        rect(ctx, 12, 5, 8, 3, '#3b414a');
        break;

      case 'belt':
        rect(ctx, 4, 12, 24, 8, '#5c381f');
        rect(ctx, 5, 13, 22, 6, '#7a4c2b');
        rect(ctx, 12, 11, 8, 10, '#a8883c');
        rect(ctx, 14, 13, 4, 6, '#261a12');
        rect(ctx, 15, 15, 4, 2, '#dfc06a');
        // Small belt pouch
        rect(ctx, 21, 13, 5, 7, '#4a2b16');
        px(ctx, 23, 15, '#c7a44a');
        break;

      case 'backpack':
        rect(ctx, 8, 8, 16, 19, '#5e452b');
        rect(ctx, 9, 9, 14, 17, '#7d5e3b');
        // Top flap
        poly(ctx, [[8, 9], [24, 9], [22, 16], [10, 16]], '#967249');
        // Straps & buckles
        rect(ctx, 11, 10, 2, 15, '#422c18');
        rect(ctx, 19, 10, 2, 15, '#422c18');
        rect(ctx, 11, 15, 2, 2, '#cfb05a');
        rect(ctx, 19, 15, 2, 2, '#cfb05a');
        // Handle
        line(ctx, 13, 8, 13, 5, '#422c18', 2);
        line(ctx, 19, 8, 19, 5, '#422c18', 2);
        line(ctx, 13, 5, 19, 5, '#422c18', 2);
        break;

      case 'backpack_big':
        // Large expedition pack with bedroll on top & side pockets
        rect(ctx, 7, 4, 18, 5, '#6d5c43'); // rolled bedroll
        rect(ctx, 8, 5, 16, 2, '#917d5d');
        rect(ctx, 6, 9, 20, 19, '#4c3823');
        rect(ctx, 8, 10, 16, 17, '#6b4e30');
        // Side pouches
        rect(ctx, 4, 14, 3, 10, '#594026');
        rect(ctx, 25, 14, 3, 10, '#594026');
        // Flap & heavy straps
        poly(ctx, [[7, 10], [25, 10], [23, 17], [9, 17]], '#87643e');
        rect(ctx, 10, 5, 2, 21, '#362313');
        rect(ctx, 20, 5, 2, 21, '#362313');
        rect(ctx, 10, 16, 2, 3, '#dfb95c');
        rect(ctx, 20, 16, 2, 3, '#dfb95c');
        break;

      case 'meat':
        ellipse(ctx, 16, 16, 8, 10, '#6e231c');
        ellipse(ctx, 16, 15, 6.5, 8.5, '#99362b');
        ellipse(ctx, 14, 13, 3, 4, '#bf5646');
        // Bone sticking out
        rect(ctx, 14, 4, 4, 5, '#e2d8be');
        px(ctx, 13, 4, '#f5eed8');
        px(ctx, 18, 4, '#f5eed8');
        // Marbling
        line(ctx, 13, 16, 19, 19, '#d6b8a0', 1);
        break;

      case 'waterskin':
        ellipse(ctx, 16, 19, 8, 9, '#5e3c20');
        ellipse(ctx, 15, 18, 6.5, 7.5, '#825530');
        ellipse(ctx, 13, 16, 3, 4, '#9c6a3e');
        // Neck & wooden stopper
        rect(ctx, 14, 7, 4, 5, '#6b4423');
        rect(ctx, 14, 5, 4, 3, '#b88e58');
        // Strap
        line(ctx, 12, 11, 21, 13, '#3b2413', 1);
        // Water droplet accent
        px(ctx, 18, 20, '#55a8e0');
        px(ctx, 18, 21, '#8cd0ff');
        break;

      case 'potion_hp':
        ellipse(ctx, 16, 20, 8, 8, '#5e141c');
        ellipse(ctx, 16, 20, 6.5, 6.5, '#c81e2d');
        ellipse(ctx, 14, 18, 3, 3, '#ff5968');
        px(ctx, 13, 17, '#ffd6dc');
        // Glass neck & cork
        rect(ctx, 13, 9, 6, 5, '#96a8b8');
        rect(ctx, 14, 10, 4, 3, '#c8d9e8');
        rect(ctx, 14, 6, 4, 3, '#8f6236');
        break;

      case 'potion_mana':
        ellipse(ctx, 16, 20, 8, 8, '#142a66');
        ellipse(ctx, 16, 20, 6.5, 6.5, '#2562d4');
        ellipse(ctx, 14, 18, 3, 3, '#5ea8ff');
        px(ctx, 13, 17, '#dcf0ff');
        rect(ctx, 13, 9, 6, 5, '#96a8b8');
        rect(ctx, 14, 10, 4, 3, '#c8d9e8');
        rect(ctx, 14, 6, 4, 3, '#8f6236');
        break;

      case 'whetstone':
        // Grey sharpening stone + needle & thread
        poly(ctx, [[5, 19], [19, 9], [27, 14], [13, 24]], '#5a6068');
        poly(ctx, [[6, 18], [19, 10], [25, 14], [12, 22]], '#8d96a2');
        line(ctx, 7, 18, 19, 10, '#bcc4cf', 1);
        // Needle & red thread
        line(ctx, 19, 25, 27, 17, '#dce4ee', 1);
        ellipse(ctx, 23, 24, 3, 2, '#9c362c');
        break;

      // --- 5 GLOWING MAGIC RELICS ---
      case 'relic_chalice':
        // Ornate gold & blood-filled chalice
        poly(ctx, [[9, 7], [23, 7], [20, 17], [12, 17]], '#a8832c');
        poly(ctx, [[10, 8], [22, 8], [19, 16], [13, 16]], '#e0b84c');
        // Brim filled with glowing blood
        ellipse(ctx, 16, 8, 6.5, 2.2, '#b81020');
        ellipse(ctx, 16, 8, 4.5, 1.4, '#ff3348');
        // Stem & base
        rect(ctx, 14, 17, 4, 7, '#b58d32');
        rect(ctx, 15, 17, 2, 7, '#f0cc66');
        poly(ctx, [[10, 26], [22, 26], [19, 23], [13, 23]], '#c49b38');
        // Dripping blood drop
        px(ctx, 19, 10, '#ff3348');
        px(ctx, 19, 11, '#c81224');
        addArcaneGlow(ctx, 32, 32, 235, 32, 48, 0.85);
        break;

      case 'relic_eye':
        // Fiery ember eye relic
        ellipse(ctx, 16, 16, 10, 7, '#5c1808');
        ellipse(ctx, 16, 16, 8.5, 5.5, '#d64510');
        ellipse(ctx, 16, 16, 6, 4.5, '#ff9d1c');
        ellipse(ctx, 16, 16, 4, 3.5, '#ffe866');
        // Slit pupil
        rect(ctx, 15, 12, 2, 8, '#1a0604');
        px(ctx, 14, 14, '#ffffff');
        addArcaneGlow(ctx, 32, 32, 255, 120, 24, 0.9);
        break;

      case 'relic_mirror':
        // Jagged reflective arcane mirror shard
        poly(ctx, [[16, 3], [24, 12], [20, 28], [11, 25], [8, 13]], '#4b6882');
        poly(ctx, [[16, 5], [22, 12], [19, 26], [12, 24], [10, 13]], '#8cd4f0');
        // Specular slash reflections
        line(ctx, 11, 14, 18, 7, '#e8fbff', 2);
        line(ctx, 12, 20, 21, 12, '#ffffff', 1);
        line(ctx, 14, 24, 20, 18, '#c2f0ff', 1);
        addArcaneGlow(ctx, 32, 32, 90, 225, 255, 0.85);
        break;

      case 'relic_idol':
        // Heavy eldritch dark obsidian & violet-eyed void idol
        poly(ctx, [[10, 28], [22, 28], [24, 16], [21, 6], [11, 6], [8, 16]], '#241830');
        poly(ctx, [[12, 26], [20, 26], [21, 16], [19, 8], [13, 8], [11, 16]], '#442b5c');
        // Crown horns
        poly(ctx, [[10, 8], [7, 3], [13, 6]], '#5b397a');
        poly(ctx, [[22, 8], [25, 3], [19, 6]], '#5b397a');
        // Three glowing eldritch eyes
        rect(ctx, 12, 12, 2, 2, '#f055ff');
        rect(ctx, 18, 12, 2, 2, '#f055ff');
        rect(ctx, 15, 9, 2, 2, '#ffb8ff');
        // Carved runes on chest
        line(ctx, 14, 19, 18, 19, '#b866ff', 1);
        line(ctx, 16, 17, 16, 24, '#b866ff', 1);
        addArcaneGlow(ctx, 32, 32, 185, 65, 255, 0.9);
        break;

      case 'relic_dice':
        // Pair of carved necrotic bone dice
        // Die 1 (top-left)
        rect(ctx, 5, 7, 11, 11, '#bfb494');
        rect(ctx, 6, 8, 9, 9, '#ebe2c5');
        px(ctx, 8, 10, '#2a1816');
        px(ctx, 12, 10, '#2a1816');
        px(ctx, 10, 12, '#2a1816');
        px(ctx, 8, 14, '#2a1816');
        px(ctx, 12, 14, '#2a1816');
        // Die 2 (bottom-right)
        rect(ctx, 15, 14, 12, 12, '#a89d7e');
        rect(ctx, 16, 15, 10, 10, '#f2ead0');
        px(ctx, 18, 17, '#1d4a3a');
        px(ctx, 23, 17, '#1d4a3a');
        px(ctx, 18, 22, '#1d4a3a');
        px(ctx, 23, 22, '#1d4a3a');
        px(ctx, 21, 20, '#36d99a');
        addArcaneGlow(ctx, 32, 32, 75, 235, 175, 0.8);
        break;

      default:
        // Fallback mystery crate/gem
        rect(ctx, 8, 8, 16, 16, '#6a5b48');
        rect(ctx, 10, 10, 12, 12, '#9a8468');
        break;
    }

    addGrain(ctx, 32, 32, 12000 + name.length * 97 + name.charCodeAt(0), 4);
    if (name.indexOf('relic_') !== 0) {
      addOutline(ctx, 32, 32, 12, 10, 10, 225);
    }
    return obj.canvas;
  }

  // =========================================================================
  // 140x180 FALLOUT-STYLE ORC TARGETING PORTRAIT
  // Clear Head (y 10..54), Torso (y 54..114), Arms (x 8..44 & 96..132), Legs (y 114..172)
  // =========================================================================

  function generateOrcPortraitCanvas() {
    var w = 140;
    var h = 180;
    var obj = createCanvas(w, h);
    var ctx = obj.ctx;
    var rng = makeRng(199699);

    // Dark atmospheric obsidian-dungeon backdrop with subtle radial spotlight
    var grad = ctx.createRadialGradient(70, 82, 12, 70, 90, 96);
    grad.addColorStop(0, '#2a221c');
    grad.addColorStop(0.6, '#151210');
    grad.addColorStop(1, '#090808');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle stone grid background lines
    ctx.strokeStyle = 'rgba(255,210,160,0.04)';
    ctx.lineWidth = 1;
    for (var gx = 0; gx < w; gx += 14) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (var gy = 0; gy < h; gy += 14) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Subtle zone divider tick marks on margins (Fallout VATS vibe)
    ctx.fillStyle = 'rgba(180,145,85,0.22)';
    ctx.fillRect(4, 54, 12, 1);
    ctx.fillRect(124, 54, 12, 1);
    ctx.fillRect(4, 114, 12, 1);
    ctx.fillRect(124, 114, 12, 1);

    // Ground platform shadow
    ellipse(ctx, 70, 171, 46, 7, 'rgba(0,0,0,0.65)');

    var skinDark = '#263519';
    var skinMid = '#465f2e';
    var skinHi = '#678445';
    var leatherDark = '#291a12';
    var leatherMid = '#4e3322';
    var leatherHi = '#734d35';
    var ironDark = '#2d3239';
    var ironMid = '#5f6875';
    var ironHi = '#9ba6b5';
    var bone = '#e4dab8';

    // === LEGS ZONE (y: 114..172) ===
    // Left thigh & shin
    poly(ctx, [[45, 112], [65, 112], [61, 148], [41, 148]], skinDark);
    poly(ctx, [[47, 113], [62, 113], [59, 146], [44, 146]], skinMid);
    // Right thigh & shin
    poly(ctx, [[75, 112], [95, 112], [99, 148], [79, 148]], skinDark);
    poly(ctx, [[78, 113], [93, 113], [96, 146], [81, 146]], skinMid);
    // Iron knee guards
    rect(ctx, 42, 128, 19, 10, ironDark);
    rect(ctx, 44, 129, 15, 7, ironMid);
    rect(ctx, 45, 130, 12, 2, ironHi);
    rect(ctx, 79, 128, 19, 10, ironDark);
    rect(ctx, 81, 129, 15, 7, ironMid);
    rect(ctx, 82, 130, 12, 2, ironHi);
    // Heavy war boots
    poly(ctx, [[37, 145], [61, 145], [62, 170], [32, 170]], leatherDark);
    poly(ctx, [[40, 147], [58, 147], [59, 166], [36, 166]], leatherMid);
    rect(ctx, 32, 166, 30, 5, '#17100c');
    poly(ctx, [[79, 145], [103, 145], [108, 170], [78, 170]], leatherDark);
    poly(ctx, [[82, 147], [100, 147], [104, 166], [81, 166]], leatherMid);
    rect(ctx, 78, 166, 30, 5, '#17100c');

    // === ARMS ZONE (x: 10..44 and 96..130, y: 56..126) ===
    // Left arm (holding jagged cleaver downward/outward)
    poly(ctx, [[34, 60], [47, 68], [33, 106], [17, 102]], skinDark);
    poly(ctx, [[35, 63], [44, 69], [31, 103], [20, 100]], skinMid);
    poly(ctx, [[34, 65], [39, 69], [28, 95], [23, 94]], skinHi);
    // Left iron bracer
    poly(ctx, [[17, 88], [34, 92], [31, 107], [14, 103]], ironDark);
    poly(ctx, [[19, 90], [32, 94], [29, 105], [16, 101]], ironMid);
    line(ctx, 18, 92, 12, 90, ironHi, 2);
    // Fist
    ellipse(ctx, 21, 110, 8, 7, skinMid);
    // Jagged cleaver held in left hand
    line(ctx, 21, 103, 15, 142, '#422614', 5);
    poly(ctx, [[16, 114], [6, 118], [5, 148], [21, 144], [20, 116]], ironDark);
    poly(ctx, [[16, 116], [8, 120], [8, 144], [19, 141]], ironMid);
    line(ctx, 7, 119, 7, 146, ironHi, 2);
    rect(ctx, 7, 136, 7, 8, '#8a1717');

    // Right arm (spiked gauntlet raised menacingly)
    poly(ctx, [[106, 60], [93, 68], [107, 106], [123, 102]], skinDark);
    poly(ctx, [[105, 63], [96, 69], [109, 103], [120, 100]], skinMid);
    poly(ctx, [[104, 65], [101, 69], [112, 95], [117, 94]], skinHi);
    // Right iron bracer
    poly(ctx, [[123, 88], [106, 92], [109, 107], [126, 103]], ironDark);
    poly(ctx, [[121, 90], [108, 94], [111, 105], [124, 101]], ironMid);
    line(ctx, 122, 92, 128, 90, ironHi, 2);
    ellipse(ctx, 119, 110, 8, 7, skinMid);

    // === TORSO ZONE (x: 42..98, y: 54..116) ===
    // Massive shoulders & chest
    ellipse(ctx, 70, 76, 32, 24, skinDark);
    poly(ctx, [[42, 56], [98, 56], [93, 112], [47, 112]], leatherDark);
    poly(ctx, [[45, 58], [95, 58], [90, 109], [50, 109]], leatherMid);
    // Armored pectoral plates
    rect(ctx, 48, 62, 19, 16, leatherHi);
    rect(ctx, 73, 62, 19, 16, leatherHi);
    rect(ctx, 50, 64, 15, 12, '#5c3c27');
    rect(ctx, 75, 64, 15, 12, '#5c3c27');
    // Diagonal iron-studded baldric strap
    line(ctx, 45, 59, 93, 104, '#21140e', 7);
    px(ctx, 54, 68, ironHi);
    px(ctx, 64, 77, ironHi);
    px(ctx, 74, 86, ironHi);
    px(ctx, 84, 95, ironHi);
    // Heavy iron belt & loincloth
    rect(ctx, 45, 101, 50, 11, '#1e140e');
    rect(ctx, 61, 101, 18, 11, ironMid);
    rect(ctx, 64, 103, 12, 7, '#c7a44a');
    rect(ctx, 67, 105, 6, 3, '#26180f');
    poly(ctx, [[49, 112], [91, 112], [86, 128], [70, 134], [54, 128]], leatherDark);
    poly(ctx, [[54, 113], [86, 113], [82, 125], [70, 130], [58, 125]], leatherMid);

    // Shoulder pauldrons
    ellipse(ctx, 40, 62, 14, 11, ironDark);
    ellipse(ctx, 40, 60, 12, 9, ironMid);
    line(ctx, 32, 54, 24, 42, ironHi, 3);
    line(ctx, 40, 51, 39, 39, ironHi, 3);
    ellipse(ctx, 100, 62, 14, 11, leatherDark);
    ellipse(ctx, 100, 60, 12, 9, leatherHi);
    line(ctx, 106, 54, 115, 43, bone, 3);

    // === HEAD ZONE (x: 46..94, y: 10..56) ===
    // Thick neck
    rect(ctx, 57, 45, 26, 14, skinDark);
    rect(ctx, 61, 46, 18, 12, skinMid);
    // Pointed ears
    poly(ctx, [[52, 28], [39, 22], [51, 36]], skinDark);
    poly(ctx, [[52, 30], [43, 25], [51, 35]], skinMid);
    poly(ctx, [[88, 28], [101, 22], [89, 36]], skinDark);
    poly(ctx, [[88, 30], [97, 25], [89, 35]], skinMid);
    // Brutal skull & jaw
    ellipse(ctx, 70, 32, 19, 21, skinDark);
    ellipse(ctx, 70, 31, 17, 19, skinMid);
    ellipse(ctx, 70, 24, 14, 9, skinHi);
    // Crude iron war-cap
    poly(ctx, [[51, 25], [56, 12], [84, 12], [89, 25]], ironDark);
    poly(ctx, [[54, 23], [58, 14], [82, 14], [86, 23]], ironMid);
    rect(ctx, 60, 15, 20, 3, ironHi);
    // Furrowed brow
    rect(ctx, 55, 25, 30, 5, skinDark);
    // Glowing fierce eyes
    rect(ctx, 57, 29, 9, 4, '#140605');
    rect(ctx, 74, 29, 9, 4, '#140605');
    rect(ctx, 59, 30, 5, 2, '#e6390c');
    rect(ctx, 61, 30, 2, 2, '#ffdd55');
    rect(ctx, 76, 30, 5, 2, '#e6390c');
    rect(ctx, 77, 30, 2, 2, '#ffdd55');
    // Broad nose
    poly(ctx, [[66, 35], [74, 35], [76, 40], [64, 40]], skinDark);
    rect(ctx, 67, 35, 6, 3, skinHi);
    // Snarling jaw & ivory tusks
    rect(ctx, 58, 42, 24, 8, '#260a0a');
    rect(ctx, 61, 44, 18, 5, '#691717');
    poly(ctx, [[57, 49], [59, 38], [63, 49]], bone);
    poly(ctx, [[83, 49], [81, 38], [77, 49]], bone);
    rect(ctx, 65, 42, 3, 3, '#ded5b8');
    rect(ctx, 72, 42, 3, 3, '#ded5b8');

    // Subtle film grain over whole portrait
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var gn = (rng() - 0.5) * 14;
      d[i] = clamp(d[i] + gn, 0, 255);
      d[i + 1] = clamp(d[i + 1] + gn, 0, 255);
      d[i + 2] = clamp(d[i + 2] + gn, 0, 255);
    }
    ctx.putImageData(img, 0, 0);

    // Ornate dark-gold inner border
    ctx.strokeStyle = '#5a462a';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.strokeStyle = 'rgba(205,168,95,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    return obj.canvas;
  }

  // =========================================================================
  // HIGH-DETAIL SKELETON WARRIOR ARCHER SPRITE (80x100 — Grim Daggerfall horror)
  // =========================================================================
  function generateSkeletonSprite(pose) {
    var obj = createCanvas(80, 100);
    var ctx = obj.ctx;
    var isHurt = pose === 'hurt';
    var isAtk = pose === 'attack';

    var sx = isHurt ? 2 : 0;
    var sy = isAtk ? -1 : (isHurt ? 1 : 0);

    // 4-tone weathered bone palette + rusted ancient iron + rotten shroud
    var boneDeep = isHurt ? '#734242' : '#574e40';
    var boneDark = isHurt ? '#a36565' : '#8a7f6b';
    var boneMid  = isHurt ? '#dba0a0' : '#ccc1a7';
    var boneHi   = isHurt ? '#ffe5e5' : '#f2ead4';

    var ironDeep = '#1a1c20';
    var ironDark = '#2d3138';
    var ironMid  = '#525965';
    var ironHi   = '#8c96a6';
    var rust     = '#5c331e';

    var shroudDeep = '#0e0b0c';
    var shroudMid  = '#1f181a';
    var shroudHi   = '#332729';
    var leather    = '#3d2517';
    var leatherHi  = '#5e3b25';

    // Ground shadow
    ellipse(ctx, 40, 94, 19, 5, 'rgba(0,0,0,0.62)');

    // --- TATTERED BURIAL SHROUD & ROTTEN CLOAK (back silhouette) ---
    poly(ctx, [
      [21 + sx, 28 + sy], [59 + sx, 28 + sy],
      [64 + sx, 74 + sy], [56 + sx, 68 + sy], [52 + sx, 84 + sy],
      [44 + sx, 74 + sy], [39 + sx, 86 + sy], [33 + sx, 75 + sy],
      [25 + sx, 83 + sy], [22 + sx, 69 + sy], [15 + sx, 74 + sy]
    ], shroudDeep);
    poly(ctx, [
      [24 + sx, 30 + sy], [56 + sx, 30 + sy],
      [58 + sx, 68 + sy], [49 + sx, 76 + sy], [40 + sx, 68 + sy],
      [29 + sx, 76 + sy], [21 + sx, 67 + sy]
    ], shroudMid);
    // Cloak vertical folds
    line(ctx, 27 + sx, 34 + sy, 24 + sx, 72 + sy, shroudHi, 1);
    line(ctx, 53 + sx, 34 + sy, 55 + sx, 70 + sy, shroudHi, 1);
    line(ctx, 47 + sx, 38 + sy, 48 + sx, 75 + sy, '#140f10', 2);

    // --- BACK QUIVER PACKED WITH CRIMSON-FLETCHED ARROWS ---
    poly(ctx, [[47 + sx, 17 + sy], [58 + sx, 23 + sy], [52 + sx, 44 + sy], [43 + sx, 39 + sy]], leather);
    line(ctx, 48 + sx, 19 + sy, 56 + sx, 24 + sy, leatherHi, 2);
    // Arrow shafts & red fletchings jutting above right shoulder
    line(ctx, 50 + sx, 19 + sy, 54 + sx, 9 + sy, '#7d5630', 2);
    line(ctx, 53 + sx, 21 + sy, 60 + sx, 12 + sy, '#7d5630', 2);
    line(ctx, 48 + sx, 18 + sy, 49 + sx, 8 + sy, '#634121', 1);
    poly(ctx, [[52 + sx, 9 + sy], [56 + sx, 7 + sy], [55 + sx, 13 + sy]], '#9e1c1c');
    poly(ctx, [[58 + sx, 11 + sy], [63 + sx, 10 + sy], [60 + sx, 16 + sy]], '#b82525');
    px(ctx, 49 + sx, 8 + sy, '#c4b89d');

    // --- SKELETAL LEGS & RUSTED IRON GREAVES ---
    // Left leg (viewer's left)
    line(ctx, 33 + sx, 59 + sy, 29 + sx, 74 + sy, boneDeep, 5);
    line(ctx, 33 + sx, 59 + sy, 29 + sx, 74 + sy, boneMid, 3);
    line(ctx, 32 + sx, 60 + sy, 29 + sx, 72 + sy, boneHi, 1);
    // Rusted iron knee cop + greave
    ellipse(ctx, 29 + sx, 75 + sy, 4.5, 4, ironDark);
    ellipse(ctx, 28 + sx, 74 + sy, 3, 2.5, ironMid);
    px(ctx, 27 + sx, 73 + sy, ironHi);
    poly(ctx, [[25 + sx, 77 + sy], [33 + sx, 77 + sy], [31 + sx, 90 + sy], [25 + sx, 90 + sy]], ironDark);
    line(ctx, 27 + sx, 78 + sy, 27 + sx, 89 + sy, ironMid, 2);
    px(ctx, 29 + sx, 83 + sy, rust);
    // Armored skeletal boot
    poly(ctx, [[21 + sx, 89 + sy], [32 + sx, 89 + sy], [33 + sx, 94 + sy], [20 + sx, 94 + sy]], ironDeep);
    rect(ctx, 22 + sx, 90 + sy, 9, 2, ironMid);

    // Right leg (viewer's right)
    line(ctx, 47 + sx, 59 + sy, 51 + sx, 74 + sy, boneDeep, 5);
    line(ctx, 47 + sx, 59 + sy, 51 + sx, 74 + sy, boneMid, 3);
    line(ctx, 47 + sx, 60 + sy, 50 + sx, 72 + sy, boneHi, 1);
    ellipse(ctx, 51 + sx, 75 + sy, 4.5, 4, ironDark);
    ellipse(ctx, 50 + sx, 74 + sy, 3, 2.5, ironMid);
    px(ctx, 49 + sx, 73 + sy, ironHi);
    poly(ctx, [[47 + sx, 77 + sy], [55 + sx, 77 + sy], [55 + sx, 90 + sy], [49 + sx, 90 + sy]], ironDark);
    line(ctx, 52 + sx, 78 + sy, 52 + sx, 89 + sy, ironMid, 2);
    px(ctx, 50 + sx, 85 + sy, rust);
    poly(ctx, [[48 + sx, 89 + sy], [59 + sx, 89 + sy], [60 + sx, 94 + sy], [47 + sx, 94 + sy]], ironDeep);
    rect(ctx, 49 + sx, 90 + sy, 9, 2, ironMid);

    // --- PELVIS, IRON BELT & ROTTED LOINCLOTH ---
    poly(ctx, [[30 + sx, 54 + sy], [50 + sx, 54 + sy], [47 + sx, 62 + sy], [33 + sx, 62 + sy]], boneDark);
    poly(ctx, [[32 + sx, 55 + sy], [48 + sx, 55 + sy], [46 + sx, 60 + sy], [34 + sx, 60 + sy]], boneMid);
    rect(ctx, 37 + sx, 57 + sy, 6, 4, '#090707');
    // Tattered blood-stained loincloth
    poly(ctx, [[34 + sx, 56 + sy], [46 + sx, 56 + sy], [44 + sx, 74 + sy], [40 + sx, 69 + sy], [36 + sx, 75 + sy]], '#301b1b');
    line(ctx, 38 + sx, 57 + sy, 37 + sx, 71 + sy, '#4a2929', 1);
    // Heavy belt & tarnished skull buckle
    rect(ctx, 29 + sx, 52 + sy, 22, 5, leather);
    rect(ctx, 36 + sx, 51 + sy, 8, 6, ironMid);
    rect(ctx, 38 + sx, 52 + sy, 4, 4, '#a68746');
    px(ctx, 39 + sx, 53 + sy, '#120d0a');
    px(ctx, 41 + sx, 53 + sy, '#120d0a');

    // --- HOLLOW DARK CHEST CAVITY, SPINE & CURVED ANATOMICAL RIBCAGE ---
    // Pitch-black void inside torso so white ribs pop dramatically!
    poly(ctx, [[27 + sx, 29 + sy], [53 + sx, 29 + sy], [49 + sx, 51 + sy], [31 + sx, 51 + sy]], '#070506');
    // Exposed spine column down the center
    rect(ctx, 37 + sx, 25 + sy, 6, 28, boneDeep);
    for (var sv = 27; sv <= 50; sv += 4) {
      rect(ctx, 38 + sx, sv + sy, 4, 2, boneMid);
      px(ctx, 39 + sx, sv + sy, boneHi);
    }

    // 5 pairs of sculpted curved ribs wrapping around hollow chest
    var ribYs = [31, 35, 39, 43, 47];
    var ribWs = [13, 14, 13, 11, 8];
    for (var ri = 0; ri < ribYs.length; ri++) {
      var ry = ribYs[ri] + sy;
      var rw = ribWs[ri];
      // Left rib arc
      line(ctx, 37 + sx, ry, 40 - rw + sx, ry + 1, boneDark, 3);
      line(ctx, 37 + sx, ry, 40 - rw + 1 + sx, ry, boneMid, 2);
      line(ctx, 36 + sx, ry, 40 - rw + 3 + sx, ry, boneHi, 1);
      // Right rib arc
      line(ctx, 43 + sx, ry, 40 + rw + sx, ry + 1, boneDark, 3);
      line(ctx, 43 + sx, ry, 40 + rw - 1 + sx, ry, boneMid, 2);
      line(ctx, 44 + sx, ry, 40 + rw - 3 + sx, ry, boneHi, 1);
    }
    // Sternum breastbone
    poly(ctx, [[38 + sx, 29 + sy], [42 + sx, 29 + sy], [41 + sx, 43 + sy], [39 + sx, 43 + sy]], boneMid);
    rect(ctx, 39 + sx, 30 + sy, 2, 11, boneHi);

    // Cracked rusted chest-strap crossing ribs
    line(ctx, 27 + sx, 30 + sy, 49 + sx, 51 + sy, leather, 3);
    line(ctx, 28 + sx, 30 + sy, 49 + sx, 50 + sy, leatherHi, 1);

    // Clavicles & SPIKED RUSTED IRON PAULDRONS
    line(ctx, 23 + sx, 28 + sy, 57 + sx, 28 + sy, boneMid, 3);
    line(ctx, 25 + sx, 27 + sy, 55 + sx, 27 + sy, boneHi, 1);

    // Left pauldron (spiked iron)
    ellipse(ctx, 21 + sx, 29 + sy, 8, 6.5, ironDeep);
    ellipse(ctx, 21 + sx, 28 + sy, 7, 5, ironDark);
    ellipse(ctx, 20 + sx, 27 + sy, 5, 3, ironMid);
    px(ctx, 18 + sx, 26 + sy, ironHi);
    px(ctx, 23 + sx, 30 + sy, rust);
    line(ctx, 16 + sx, 25 + sy, 11 + sx, 19 + sy, ironMid, 2);
    px(ctx, 11 + sx, 19 + sy, ironHi);
    line(ctx, 21 + sx, 23 + sy, 19 + sx, 17 + sy, ironMid, 2);
    px(ctx, 19 + sx, 17 + sy, ironHi);

    // Right pauldron (tattered layered iron)
    ellipse(ctx, 59 + sx, 29 + sy, 8, 6.5, ironDeep);
    ellipse(ctx, 59 + sx, 28 + sy, 7, 5, ironDark);
    ellipse(ctx, 58 + sx, 27 + sy, 5, 3, ironMid);
    px(ctx, 57 + sx, 26 + sy, ironHi);
    px(ctx, 61 + sx, 30 + sy, rust);
    line(ctx, 63 + sx, 25 + sy, 68 + sx, 20 + sy, ironMid, 2);
    px(ctx, 68 + sx, 20 + sy, ironHi);

    // --- TERRIFYING SCULPTED SKULL & BROKEN IRON WAR HELM ---
    var hx = 40 + sx;
    var hy = (isAtk ? 16 : 17) + sy;

    // Skeletal neck vertebrae
    rect(ctx, hx - 3, hy + 9, 6, 6, boneDeep);
    rect(ctx, hx - 2, hy + 10, 4, 2, boneMid);
    rect(ctx, hx - 2, hy + 13, 4, 2, boneMid);

    // Cranium (4-tone sculpted bone!)
    ellipse(ctx, hx, hy - 1, 10.5, 10, boneDeep);
    ellipse(ctx, hx, hy - 1.5, 9.5, 9, boneDark);
    ellipse(ctx, hx - 0.5, hy - 2.5, 8, 7.5, boneMid);
    ellipse(ctx, hx - 1, hy - 5, 6, 3.5, boneHi); // bony brow ridge highlight

    // Protruding cheekbones
    ellipse(ctx, hx - 6.5, hy + 2, 3.5, 3, boneMid);
    ellipse(ctx, hx + 6.5, hy + 2, 3.5, 3, boneMid);
    px(ctx, hx - 7, hy + 1, boneHi);
    px(ctx, hx + 7, hy + 1, boneHi);

    // Fracture crack across forehead
    line(ctx, hx + 3, hy - 8, hx + 5, hy - 3, '#1f1812', 1);
    px(ctx, hx + 4, hy - 5, '#0b0806');

    // Ancient broken rusted iron helm / horned browband crooked on skull
    poly(ctx, [
      [hx - 10, hy - 5], [hx - 8, hy - 12], [hx + 7, hy - 12], [hx + 10, hy - 4],
      [hx + 6, hy - 6], [hx - 6, hy - 6]
    ], ironDark);
    poly(ctx, [
      [hx - 8, hy - 6], [hx - 6, hy - 11], [hx + 5, hy - 11], [hx + 7, hy - 6]
    ], ironMid);
    line(ctx, hx - 6, hy - 10, hx + 4, hy - 10, ironHi, 1);
    // Iron nasal guard strip between eyes
    rect(ctx, hx - 1, hy - 7, 2, 6, ironMid);
    px(ctx, hx - 1, hy - 6, ironHi);
    // Jagged broken crown spikes
    line(ctx, hx - 9, hy - 9, hx - 12, hy - 15, ironMid, 2);
    px(ctx, hx - 12, hy - 15, ironHi);
    line(ctx, hx + 8, hy - 9, hx + 11, hy - 13, ironDark, 2);

    // Deep sunken black eye sockets with BURNING HELLFIRE EYES!
    poly(ctx, [[hx - 8, hy - 2], [hx - 2, hy - 1], [hx - 3, hy + 3], [hx - 7, hy + 3]], '#050303');
    poly(ctx, [[hx + 2, hy - 1], [hx + 8, hy - 2], [hx + 7, hy + 3], [hx + 3, hy + 3]], '#050303');
    // Self-luminous glowing pupils (preserved by raycaster glow check!)
    var eyeOuter = isAtk ? '#ff2400' : '#db2e0c';
    var eyeCore  = isAtk ? '#fff066' : '#ffaa22';
    rect(ctx, hx - 6, hy, 3, 2, eyeOuter);
    px(ctx, hx - 5, hy, eyeCore);
    rect(ctx, hx + 3, hy, 3, 2, eyeOuter);
    px(ctx, hx + 4, hy, eyeCore);

    // Sharp triangular nasal cavity
    poly(ctx, [[hx, hy + 2], [hx - 2, hy + 5], [hx + 2, hy + 5]], '#080505');

    // Grinning upper jaw, teeth & screaming lower mandible
    var jawDrop = isAtk ? 3 : 1;
    rect(ctx, hx - 6, hy + 5, 12, 3, boneMid);
    // Hollow dark mouth interior
    rect(ctx, hx - 5, hy + 7, 10, 3 + jawDrop, '#0a0404');
    // Lower jawbone
    poly(ctx, [
      [hx - 6, hy + 8 + jawDrop], [hx + 6, hy + 8 + jawDrop],
      [hx + 4, hy + 12 + jawDrop], [hx - 4, hy + 12 + jawDrop]
    ], boneDark);
    rect(ctx, hx - 4, hy + 9 + jawDrop, 8, 2, boneMid);
    // Individual sharp upper & lower teeth
    for (var tx = hx - 4; tx <= hx + 4; tx += 2) {
      px(ctx, tx, hy + 7, boneHi);
      px(ctx, tx, hy + 8 + jawDrop, boneHi);
    }

    // --- SKELETAL ARMS & GRIM RECURVE WARBOW AIMED AT PLAYER ---
    var bowX = isAtk ? 14 : 18;
    // Viewer's left arm (extended bony arm + iron vambrace gripping warbow)
    line(ctx, 21 + sx, 33 + sy, 17 + sx, 43 + sy, boneDeep, 4);
    line(ctx, 21 + sx, 33 + sy, 17 + sx, 43 + sy, boneMid, 2);
    line(ctx, 17 + sx, 43 + sy, bowX + 2, 44 + sy, ironDark, 4);
    line(ctx, 17 + sx, 43 + sy, bowX + 2, 44 + sy, ironMid, 2);
    // Bony gripping fingers
    rect(ctx, bowX, 42 + sy, 4, 5, boneHi);

    // Viewer's right arm (pulling bowstring taut across chest!)
    var pullX = isAtk ? 45 : 37;
    line(ctx, 59 + sx, 33 + sy, 55 + sx, 45 + sy, boneDeep, 4);
    line(ctx, 59 + sx, 33 + sy, 55 + sx, 45 + sy, boneMid, 2);
    line(ctx, 55 + sx, 45 + sy, pullX, 44 + sy, ironDark, 4);
    line(ctx, 55 + sx, 45 + sy, pullX, 44 + sy, boneMid, 2);
    rect(ctx, pullX - 2, 42 + sy, 4, 4, boneHi);

    // Massive dark-wood & bone-tipped Recurve Warbow
    var bowWoodDark = '#2e1a0c';
    var bowWoodMid  = '#593418';
    var bowWoodHi   = '#875329';
    line(ctx, bowX + 9, 17 + sy, bowX + 1, 32 + sy, bowWoodDark, 5);
    line(ctx, bowX + 1, 32 + sy, bowX + 1, 56 + sy, bowWoodDark, 5);
    line(ctx, bowX + 1, 56 + sy, bowX + 9, 71 + sy, bowWoodDark, 5);
    line(ctx, bowX + 8, 19 + sy, bowX + 2, 32 + sy, bowWoodMid, 3);
    line(ctx, bowX + 2, 32 + sy, bowX + 2, 56 + sy, bowWoodMid, 3);
    line(ctx, bowX + 2, 56 + sy, bowX + 8, 69 + sy, bowWoodMid, 3);
    line(ctx, bowX + 7, 21 + sy, bowX + 3, 32 + sy, bowWoodHi, 1);
    line(ctx, bowX + 3, 32 + sy, bowX + 3, 56 + sy, bowWoodHi, 1);
    // Bone horn bow tips
    rect(ctx, bowX + 8, 15 + sy, 3, 3, boneHi);
    rect(ctx, bowX + 8, 70 + sy, 3, 3, boneHi);

    // Taut bowstring
    line(ctx, bowX + 9, 17 + sy, pullX, 44 + sy, '#d9ccb2', 1);
    line(ctx, pullX, 44 + sy, bowX + 9, 71 + sy, '#d9ccb2', 1);

    // Steel-tipped war arrow aimed straight forward!
    var tipX = isAtk ? bowX - 11 : bowX - 6;
    line(ctx, tipX, 44 + sy, pullX + 3, 44 + sy, '#734b25', 2);
    line(ctx, tipX, 43 + sy, pullX + 1, 43 + sy, '#9e6b3a', 1);
    // Broadhead steel arrowhead
    poly(ctx, [[tipX - 5, 44 + sy], [tipX + 2, 40 + sy], [tipX + 2, 48 + sy]], ironHi);
    px(ctx, tipX - 4, 44 + sy, '#ffffff');
    // Crimson arrow fletching
    line(ctx, pullX, 41 + sy, pullX + 5, 40 + sy, '#b82424', 2);
    line(ctx, pullX, 47 + sy, pullX + 5, 48 + sy, '#b82424', 2);

    if (isAtk) {
      // Menacing release streak around arrow tip
      line(ctx, Math.max(1, tipX - 8), 44 + sy, tipX, 44 + sy, '#ffe596', 2);
      px(ctx, Math.max(1, tipX - 5), 41 + sy, '#ff8833');
      px(ctx, Math.max(1, tipX - 5), 47 + sy, '#ff8833');
    }

    if (isHurt) {
      // Shattering bone splinters & crimson slash across ribs
      line(ctx, 26, 28, 54, 52, '#cc1818', 2);
      line(ctx, 27, 27, 55, 51, '#ff5947', 1);
      rect(ctx, 22, 24, 3, 2, boneHi);
      rect(ctx, 56, 32, 3, 2, boneHi);
      rect(ctx, 28, 56, 2, 3, boneMid);
    }

    addGrain(ctx, 80, 100, isHurt ? 7102 : isAtk ? 7103 : 7101, 6);
    if (isHurt) {
      addOutline(ctx, 80, 100, 175, 28, 22, 240);
    } else {
      addOutline(ctx, 80, 100, 8, 6, 6, 240);
    }
    return obj.canvas;
  }

  // =========================================================================
  // ANIMATED WALL SCONCE TORCH SPRITE (32x64, 3 frames)
  // =========================================================================
  function generateSpiderSprite(pose, isMini) {
    var obj = createCanvas(80, 100);
    var ctx = obj.ctx;
    var isHurt = pose === 'hurt';
    var isAtk = pose === 'attack';

    var sx = isHurt ? 2 : 0;
    var sy = isAtk ? -5 : (isHurt ? 2 : 0);

    // 4-tone glistening damp cave chitin palette + bristly hairs + toxic venom
    var chitBlack = isHurt ? '#3b1010' : (isMini ? '#0c140c' : '#08070a');
    var chitDeep  = isHurt ? '#5c1919' : (isMini ? '#182616' : '#16131c');
    var chitDark  = isHurt ? '#872a2a' : (isMini ? '#2a4026' : '#282333');
    var chitMid   = isHurt ? '#b54646' : (isMini ? '#42633b' : '#403952');
    var chitHi    = isHurt ? '#e68c8c' : (isMini ? '#6d9960' : '#6f6587');
    var chitSpec  = isHurt ? '#ffd4d4' : (isMini ? '#a3cc94' : '#a198bd');

    var markDeep  = isMini ? '#1c6b21' : '#5e0a0f';
    var markMid   = isMini ? '#39c742' : '#ad171f';
    var markHi    = isMini ? '#7dff85' : '#e64037';

    var venomDeep = '#125418';
    var venomMid  = '#32cc3d';
    var venomGlow = '#54ff5e';
    var venomCore = '#e0ffd9';

    // Deep multi-layered ground shadow
    ellipse(ctx, 40, 90, isMini ? 24 : 34, 6, 'rgba(0,0,0,0.68)');
    ellipse(ctx, 40, 89, isMini ? 16 : 24, 4, 'rgba(0,0,0,0.45)');

    // 3-segment jointed chitinous leg with knee spine, bristles & claw tip
    function drawArachnidLeg(x0, y0, x1, y1, x2, y2, x3, y3, thick, flipSpine) {
      // Dark outline / under-shadow
      line(ctx, x0, y0, x1, y1, chitBlack, thick + 2);
      line(ctx, x1, y1, x2, y2, chitBlack, thick + 1);
      line(ctx, x2, y2, x3, y3, chitBlack, Math.max(2, thick));

      // Main chitin segments
      line(ctx, x0, y0, x1, y1, chitDark, thick);
      line(ctx, x1, y1, x2, y2, chitDark, Math.max(1, thick - 1));
      line(ctx, x2, y2, x3, y3, chitDeep, Math.max(1, thick - 2));

      // Specular ridge highlights along upper edge of segments
      line(ctx, x0, y0 - 1, x1, y1 - 1, chitHi, 1);
      line(ctx, x1, y1 - 1, x2, y2 - 1, chitMid, 1);

      // Joint armor bulbs + sharp chitin knee spines
      ellipse(ctx, x1, y1, thick, thick - 0.5, chitDeep);
      ellipse(ctx, x1, y1 - 0.5, Math.max(1.5, thick - 1), Math.max(1, thick - 1.5), chitHi);
      ellipse(ctx, x2, y2, Math.max(1.5, thick - 1), Math.max(1.5, thick - 1), chitMid);
      px(ctx, x1, y1 - 1, chitSpec);

      // Spiny hairs / bristles jutting off leg joints
      var spDir = flipSpine ? 1 : -1;
      line(ctx, x1, y1 - 1, x1 + spDir * 3, y1 - 4, chitMid, 1);
      px(ctx, x1 + spDir * 3, y1 - 4, chitHi);
      line(ctx, Math.round((x1 + x2) * 0.5), Math.round((y1 + y2) * 0.5),
           Math.round((x1 + x2) * 0.5) + spDir * 3, Math.round((y1 + y2) * 0.5) - 2, chitDark, 1);
      // Sharp curved claw tip digging into floor
      px(ctx, x3, y3, chitHi);
    }

    var legT = isMini ? 2.5 : 3.5;

    // --- REAR ARCHING LEGS (pairs 3 & 4 — towering behind abdomen!) ---
    drawArachnidLeg(30 + sx, 56 + sy, 14 + sx, 22 + sy, 5 + sx, 46 + sy, 2 + sx, 78, legT, false);
    drawArachnidLeg(50 + sx, 56 + sy, 66 + sx, 22 + sy, 75 + sx, 46 + sy, 78 + sx, 78, legT, true);

    drawArachnidLeg(31 + sx, 60 + sy, 12 + sx, 35 + sy, 6 + sx, 60 + sy, 5 + sx, 86, legT, false);
    drawArachnidLeg(49 + sx, 60 + sy, 68 + sx, 35 + sy, 74 + sx, 60 + sy, 75 + sx, 86, legT, true);

    // Faint sticky web silk strands stretched between rear legs
    line(ctx, 13 + sx, 27 + sy, 25 + sx, 36 + sy, 'rgba(180,190,200,0.28)', 1);
    line(ctx, 67 + sx, 27 + sy, 55 + sx, 36 + sy, 'rgba(180,190,200,0.28)', 1);
    line(ctx, 8 + sx, 52 + sy, 19 + sx, 56 + sy, 'rgba(180,190,200,0.22)', 1);

    // --- MASSIVE GROTESQUE BULBOUS ABDOMEN ---
    ellipse(ctx, 40 + sx, 41 + sy, 21, 19, chitBlack);
    ellipse(ctx, 40 + sx, 40 + sy, 19, 17, chitDeep);
    ellipse(ctx, 39 + sx, 38 + sy, 16, 14, chitDark);
    ellipse(ctx, 37 + sx, 35 + sy, 11, 9, chitMid);
    ellipse(ctx, 35 + sx, 31 + sy, 6, 4, chitHi);
    ellipse(ctx, 34 + sx, 30 + sy, 3, 2, chitSpec);

    // Segmented abdominal armor creases
    line(ctx, 25 + sx, 33 + sy, 55 + sx, 33 + sy, chitBlack, 1);
    line(ctx, 23 + sx, 41 + sy, 57 + sx, 41 + sy, chitBlack, 1);
    line(ctx, 26 + sx, 49 + sy, 54 + sx, 49 + sy, chitBlack, 1);

    // Bristly chitin hairs stippled around abdomen silhouette
    var hairPts = [
      [21, 35], [20, 42], [22, 48], [26, 28], [32, 23],
      [48, 23], [54, 28], [59, 35], [60, 42], [58, 48]
    ];
    for (var hi = 0; hi < hairPts.length; hi++) {
      var hpx = hairPts[hi][0] + sx;
      var hpy = hairPts[hi][1] + sy;
      px(ctx, hpx, hpy, chitHi);
      px(ctx, hpx + (hairPts[hi][0] < 40 ? -1 : 1), hpy - 1, chitMid);
    }

    // Sinister crimson widow hourglass & toxic egg/venom pustules on abdomen
    poly(ctx, [[34 + sx, 28 + sy], [46 + sx, 28 + sy], [40 + sx, 37 + sy]], markDeep);
    poly(ctx, [[35 + sx, 29 + sy], [45 + sx, 29 + sy], [40 + sx, 36 + sy]], markMid);
    poly(ctx, [[34 + sx, 46 + sy], [46 + sx, 46 + sy], [40 + sx, 37 + sy]], markDeep);
    poly(ctx, [[36 + sx, 45 + sy], [44 + sx, 45 + sy], [40 + sx, 38 + sy]], markMid);
    px(ctx, 39 + sx, 30 + sy, markHi);
    px(ctx, 40 + sx, 43 + sy, markHi);

    // Pulsing toxic venom sacs / egg blisters on abdomen flanks
    ellipse(ctx, 29 + sx, 43 + sy, 3.5, 3, venomDeep);
    ellipse(ctx, 29 + sx, 42 + sy, 2, 2, venomMid);
    px(ctx, 28 + sx, 41 + sy, venomGlow);
    ellipse(ctx, 51 + sx, 43 + sy, 3.5, 3, venomDeep);
    ellipse(ctx, 51 + sx, 42 + sy, 2, 2, venomMid);
    px(ctx, 50 + sx, 41 + sy, venomGlow);

    // --- FRONT PREDATORY LEGS (pairs 1 & 2 — rear high during attack!) ---
    if (isAtk) {
      drawArachnidLeg(32 + sx, 61 + sy, 15 + sx, 29 + sy, 9 + sx, 16 + sy, 13 + sx, 7 + sy, legT, false);
      drawArachnidLeg(48 + sx, 61 + sy, 65 + sx, 29 + sy, 71 + sx, 16 + sy, 67 + sx, 7 + sy, legT, true);
      drawArachnidLeg(33 + sx, 65 + sy, 16 + sx, 48 + sy, 11 + sx, 70 + sy, 12 + sx, 89, legT, false);
      drawArachnidLeg(47 + sx, 65 + sy, 64 + sx, 48 + sy, 69 + sx, 70 + sy, 68 + sx, 89, legT, true);
    } else {
      drawArachnidLeg(32 + sx, 62 + sy, 16 + sx, 46 + sy, 11 + sx, 68 + sy, 11 + sx, 89, legT, false);
      drawArachnidLeg(48 + sx, 62 + sy, 64 + sx, 46 + sy, 69 + sx, 68 + sy, 69 + sx, 89, legT, true);
      drawArachnidLeg(34 + sx, 66 + sy, 22 + sx, 57 + sy, 19 + sx, 75 + sy, 21 + sx, 92, legT - 0.5, false);
      drawArachnidLeg(46 + sx, 66 + sy, 58 + sx, 57 + sy, 61 + sx, 75 + sy, 59 + sx, 92, legT - 0.5, true);
    }

    // --- ARMORED CEPHALOTHORAX (SCULPTED HEAD CARAPACE) ---
    ellipse(ctx, 40 + sx, 60 + sy, 15, 12, chitBlack);
    ellipse(ctx, 40 + sx, 59 + sy, 13.5, 10.5, chitDeep);
    ellipse(ctx, 40 + sx, 58 + sy, 11.5, 8.5, chitDark);
    ellipse(ctx, 38 + sx, 55 + sy, 7.5, 5, chitMid);
    ellipse(ctx, 37 + sx, 53 + sy, 4, 2.5, chitHi);
    // Ridged brow crest above eyes
    line(ctx, 30 + sx, 55 + sy, 50 + sx, 55 + sy, chitBlack, 2);
    line(ctx, 31 + sx, 54 + sy, 49 + sx, 54 + sy, chitHi, 1);

    // Jointed hairy pedipalps (mouth feelers)
    line(ctx, 29 + sx, 64 + sy, 24 + sx, 73 + sy, chitBlack, 4);
    line(ctx, 29 + sx, 64 + sy, 24 + sx, 73 + sy, chitMid, 2);
    line(ctx, 24 + sx, 73 + sy, 28 + sx, 79 + sy, chitDark, 2);
    px(ctx, 27 + sx, 78 + sy, chitHi);

    line(ctx, 51 + sx, 64 + sy, 56 + sx, 73 + sy, chitBlack, 4);
    line(ctx, 51 + sx, 64 + sy, 56 + sx, 73 + sy, chitMid, 2);
    line(ctx, 56 + sx, 73 + sy, 52 + sx, 79 + sy, chitDark, 2);
    px(ctx, 53 + sx, 78 + sy, chitHi);

    // --- 8 ASYMMETRIC PREDATORY GLOWING EYES ---
    // Black eye sockets for high contrast
    rect(ctx, 29 + sx, 55 + sy, 22, 8, chitBlack);
    // 2 HUGE primary central eyes
    ellipse(ctx, 36 + sx, 59 + sy, 3, 3, venomDeep);
    rect(ctx, 34 + sx, 57 + sy, 4, 4, venomGlow);
    px(ctx, 35 + sx, 58 + sy, venomCore);
    ellipse(ctx, 44 + sx, 59 + sy, 3, 3, venomDeep);
    rect(ctx, 42 + sx, 57 + sy, 4, 4, venomGlow);
    px(ctx, 43 + sx, 58 + sy, venomCore);
    // Upper outer pair
    rect(ctx, 30 + sx, 56 + sy, 3, 2, venomGlow);
    px(ctx, 31 + sx, 56 + sy, venomCore);
    rect(ctx, 47 + sx, 56 + sy, 3, 2, venomGlow);
    px(ctx, 48 + sx, 56 + sy, venomCore);
    // Lower side pair
    rect(ctx, 31 + sx, 60 + sy, 2, 2, venomMid);
    rect(ctx, 47 + sx, 60 + sy, 2, 2, venomMid);
    // Tiny forehead ocelli pair
    px(ctx, 38 + sx, 55 + sy, venomGlow);
    px(ctx, 42 + sx, 55 + sy, venomGlow);

    // --- HORRIFYING JAWS, CHELICERAE & DRIPPING VENOM FANGS ---
    var fangY = isAtk ? 4 : 0;
    var jawSpread = isAtk ? 2 : 0;
    // Gaping wet dark maw behind fangs
    ellipse(ctx, 40 + sx, 69 + sy, 7 + jawSpread, 4 + (isAtk ? 2 : 0), '#1f0508');
    ellipse(ctx, 40 + sx, 70 + sy, 4 + jawSpread, 2, '#590d16');

    // Heavy segmented chelicerae bases
    poly(ctx, [
      [32 - jawSpread + sx, 65 + sy], [39 - jawSpread + sx, 65 + sy],
      [37 - jawSpread + sx, 74 + sy], [31 - jawSpread + sx, 72 + sy]
    ], chitBlack);
    poly(ctx, [
      [33 - jawSpread + sx, 66 + sy], [38 - jawSpread + sx, 66 + sy],
      [36 - jawSpread + sx, 72 + sy], [32 - jawSpread + sx, 71 + sy]
    ], chitDark);

    poly(ctx, [
      [48 + jawSpread + sx, 65 + sy], [41 + jawSpread + sx, 65 + sy],
      [43 + jawSpread + sx, 74 + sy], [49 + jawSpread + sx, 72 + sy]
    ], chitBlack);
    poly(ctx, [
      [47 + jawSpread + sx, 66 + sy], [42 + jawSpread + sx, 66 + sy],
      [44 + jawSpread + sx, 72 + sy], [48 + jawSpread + sx, 71 + sy]
    ], chitDark);

    // Razor-sharp curved glistening fangs
    poly(ctx, [
      [33 - jawSpread + sx, 72 + sy], [37 - jawSpread + sx, 72 + sy],
      [35 - jawSpread + sx, 81 + sy + fangY], [33 - jawSpread + sx, 77 + sy + fangY]
    ], '#9aa6b5');
    line(ctx, 35 - jawSpread + sx, 72 + sy, 35 - jawSpread + sx, 80 + sy + fangY, '#edf5ff', 1);

    poly(ctx, [
      [47 + jawSpread + sx, 72 + sy], [43 + jawSpread + sx, 72 + sy],
      [45 + jawSpread + sx, 81 + sy + fangY], [47 + jawSpread + sx, 77 + sy + fangY]
    ], '#9aa6b5');
    line(ctx, 45 + jawSpread + sx, 72 + sy, 45 + jawSpread + sx, 80 + sy + fangY, '#edf5ff', 1);

    // Dripping glowing acid-green venom strands from fang tips!
    rect(ctx, 34 - jawSpread + sx, 79 + sy + fangY, 2, 4, venomGlow);
    px(ctx, 35 - jawSpread + sx, 80 + sy + fangY, venomCore);
    px(ctx, 35 - jawSpread + sx, 85 + sy + fangY, venomMid);
    px(ctx, 35 - jawSpread + sx, 88, venomGlow);

    rect(ctx, 44 + jawSpread + sx, 79 + sy + fangY, 2, 4, venomGlow);
    px(ctx, 45 + jawSpread + sx, 80 + sy + fangY, venomCore);
    px(ctx, 45 + jawSpread + sx, 84 + sy + fangY, venomMid);

    return obj.canvas;
  }

  function generateMinotaurSprite(pose) {
    var obj = createCanvas(96, 112);
    var ctx = obj.ctx;
    var isHurt = pose === 'hurt';
    var isAtk = pose === 'attack';
    var rng = makeRng(isAtk ? 883 : (isHurt ? 882 : 881));

    var sx = isHurt ? 3 : 0;
    var sy = isAtk ? -5 : (isHurt ? 2 : 0);

    // Brutal 1996 Daggerfall Minotaur palette: dark mahogany hide, weathered ivory horns, bloodstained iron!
    var outline   = '#0d0806';
    var hideDeep  = isHurt ? '#4a1714' : '#26140c';
    var hideDark  = isHurt ? '#6e241d' : '#402214';
    var hideMid   = isHurt ? '#94352a' : '#633721';
    var hideHi    = isHurt ? '#bd5242' : '#8a5133';
    var maneCol   = '#170d08';
    var hornDark  = '#7a6c52';
    var hornMid   = '#bfb08e';
    var hornHi    = '#ede2c4';
    var ironDark  = '#23272e';
    var ironMid   = '#4f5763';
    var ironHi    = '#9aa4b3';
    var copper    = '#d99b38';
    var bloodCol  = '#9e1515';
    var bloodHi   = '#d92828';
    var eyeGlow   = isHurt ? '#ff8866' : '#ff2414';
    var eyeCore   = '#fff2b0';

    // Heavy shadow under cloven hooves
    ellipse(ctx, 48, 107, 30, 5, 'rgba(0,0,0,0.70)');

    // --- MASSIVE MUSCULAR LEGS & CLOVEN HOOVES ---
    poly(ctx, [[27 + sx, 72 + sy], [44 + sx, 72 + sy], [41 + sx, 102], [23 + sx, 102]], outline);
    poly(ctx, [[29 + sx, 73 + sy], [42 + sx, 73 + sy], [39 + sx, 99], [25 + sx, 99]], hideDark);
    poly(ctx, [[30 + sx, 74 + sy], [38 + sx, 74 + sy], [36 + sx, 92], [28 + sx, 92]], hideMid);
    rect(ctx, 24 + sx, 99, 16, 7, ironDark);
    rect(ctx, 26 + sx, 100, 5, 5, '#141210');
    rect(ctx, 33 + sx, 100, 5, 5, '#141210');

    poly(ctx, [[52 + sx, 72 + sy], [69 + sx, 72 + sy], [73 + sx, 102], [55 + sx, 102]], outline);
    poly(ctx, [[54 + sx, 73 + sy], [67 + sx, 73 + sy], [71 + sx, 99], [57 + sx, 99]], hideDark);
    poly(ctx, [[56 + sx, 74 + sy], [64 + sx, 74 + sy], [68 + sx, 92], [59 + sx, 92]], hideMid);
    rect(ctx, 56 + sx, 99, 16, 7, ironDark);
    rect(ctx, 58 + sx, 100, 5, 5, '#141210');
    rect(ctx, 65 + sx, 100, 5, 5, '#141210');

    // --- HUGE DOUBLE-HEADED GREATAXE (behind/beside body or swung overhead in attack!) ---
    if (isAtk) {
      // Colossal bloodstained battleaxe raised high overhead ready to cleave!
      line(ctx, 18 + sx, 38 + sy, 78 + sx, 14 + sy, '#4a2d16', 5);
      line(ctx, 19 + sx, 37 + sy, 77 + sx, 13 + sy, '#7a4d28', 2);
      // Giant twin crescent blades at top-right
      poly(ctx, [[58 + sx, 4 + sy], [86 + sx, 2 + sy], [90 + sx, 22 + sy], [68 + sx, 24 + sy]], outline);
      poly(ctx, [[61 + sx, 6 + sy], [84 + sx, 4 + sy], [87 + sx, 20 + sy], [70 + sx, 22 + sy]], ironMid);
      line(ctx, 84 + sx, 4 + sy, 87 + sx, 20 + sy, ironHi, 2);
      line(ctx, 83 + sx, 6 + sy, 85 + sx, 17 + sy, bloodHi, 2);
    } else {
      // Heavy double-axe gripped diagonally across right side
      line(ctx, 74 + sx, 16 + sy, 82 + sx, 98 + sy, '#4a2d16', 5);
      line(ctx, 75 + sx, 17 + sy, 83 + sx, 97 + sy, '#784c26', 2);
      // Double crescent axe blades
      poly(ctx, [[60 + sx, 16 + sy], [92 + sx, 12 + sy], [94 + sx, 38 + sy], [62 + sx, 36 + sy]], outline);
      poly(ctx, [[63 + sx, 18 + sy], [74 + sx, 22 + sy], [74 + sx, 30 + sy], [64 + sx, 34 + sy]], ironMid);
      poly(ctx, [[80 + sx, 21 + sy], [90 + sx, 15 + sy], [91 + sx, 35 + sy], [81 + sx, 31 + sy]], ironMid);
      line(ctx, 63 + sx, 18 + sy, 64 + sx, 34 + sy, ironHi, 2);
      line(ctx, 90 + sx, 15 + sy, 91 + sx, 35 + sy, ironHi, 2);
      line(ctx, 90 + sx, 18 + sy, 90 + sx, 28 + sy, bloodCol, 2);
      px(ctx, 89 + sx, 24 + sy, bloodHi);
    }

    // --- BROAD HULKING TORSO, SHAGGY MANE & IRON HARNESS ---
    poly(ctx, [
      [20 + sx, 26 + sy], [76 + sx, 26 + sy],
      [70 + sx, 60 + sy], [66 + sx, 76 + sy],
      [30 + sx, 76 + sy], [26 + sx, 60 + sy]
    ], outline);
    poly(ctx, [
      [22 + sx, 28 + sy], [74 + sx, 28 + sy],
      [68 + sx, 59 + sy], [64 + sx, 74 + sy],
      [32 + sx, 74 + sy], [28 + sx, 59 + sy]
    ], hideDark);

    // Massive pectoral muscles & battle scars
    ellipse(ctx, 38 + sx, 43 + sy, 12, 9, hideMid);
    ellipse(ctx, 58 + sx, 43 + sy, 12, 9, hideMid);
    ellipse(ctx, 37 + sx, 40 + sy, 8, 4, hideHi);
    ellipse(ctx, 59 + sx, 40 + sy, 8, 4, hideHi);
    ellipse(ctx, 48 + sx, 56 + sy, 13, 8, hideMid);
    // Diagonal chest scar
    line(ctx, 34 + sx, 39 + sy, 46 + sx, 52 + sy, '#2e0d0b', 2);
    line(ctx, 35 + sx, 39 + sy, 45 + sx, 50 + sy, '#a83c32', 1);

    // Crossed iron chest straps, skull buckle & tattered battle kilt
    line(ctx, 25 + sx, 32 + sy, 68 + sx, 62 + sy, ironDark, 4);
    line(ctx, 26 + sx, 31 + sy, 67 + sx, 61 + sy, ironHi, 1);
    line(ctx, 71 + sx, 32 + sy, 28 + sx, 62 + sy, ironDark, 4);
    line(ctx, 70 + sx, 31 + sy, 29 + sx, 61 + sy, ironHi, 1);
    ellipse(ctx, 48 + sx, 47 + sy, 5, 5, ironMid);
    ellipse(ctx, 48 + sx, 47 + sy, 2, 2, copper);

    // Studded iron belt & loincloth
    rect(ctx, 27 + sx, 62 + sy, 42, 7, ironDark);
    rect(ctx, 28 + sx, 63 + sy, 40, 2, ironMid);
    for (var stx = 31; stx <= 63; stx += 8) rect(ctx, stx + sx, 64 + sy, 3, 3, copper);
    poly(ctx, [[36 + sx, 69 + sy], [60 + sx, 69 + sy], [56 + sx, 88 + sy], [40 + sx, 88 + sy]], '#3d1313');
    line(ctx, 41 + sx, 70 + sy, 43 + sx, 86 + sy, '#6e2020', 2);
    line(ctx, 55 + sx, 70 + sy, 53 + sx, 86 + sy, '#6e2020', 2);

    // --- MASSIVE MUSCULAR ARMS & SPIKED IRON PAULDRONS ---
    // Left arm
    poly(ctx, [[9 + sx, 30 + sy], [27 + sx, 28 + sy], [25 + sx, 66 + sy], [7 + sx, 64 + sy]], outline);
    poly(ctx, [[11 + sx, 32 + sy], [25 + sx, 30 + sy], [23 + sx, 64 + sy], [9 + sx, 62 + sy]], hideDark);
    poly(ctx, [[12 + sx, 34 + sy], [21 + sx, 32 + sy], [19 + sx, 56 + sy], [11 + sx, 55 + sy]], hideMid);
    // Left spiked pauldron
    poly(ctx, [[8 + sx, 24 + sy], [28 + sx, 21 + sy], [26 + sx, 38 + sy], [9 + sx, 38 + sy]], ironDark);
    poly(ctx, [[10 + sx, 25 + sy], [26 + sx, 23 + sy], [24 + sx, 32 + sy], [11 + sx, 33 + sy]], ironMid);
    poly(ctx, [[12 + sx, 24 + sy], [8 + sx, 16 + sy], [18 + sx, 23 + sy]], ironHi);
    // Left iron bracer & fist
    rect(ctx, 9 + sx, 54 + sy, 14, 11, ironDark);
    rect(ctx, 10 + sx, 55 + sy, 12, 2, ironHi);

    // Right arm
    poly(ctx, [[69 + sx, 28 + sy], [87 + sx, 30 + sy], [89 + sx, 64 + sy], [71 + sx, 66 + sy]], outline);
    poly(ctx, [[71 + sx, 30 + sy], [85 + sx, 32 + sy], [87 + sx, 62 + sy], [73 + sx, 64 + sy]], hideDark);
    poly(ctx, [[75 + sx, 32 + sy], [84 + sx, 34 + sy], [85 + sx, 55 + sy], [77 + sx, 56 + sy]], hideMid);
    // Right spiked pauldron
    poly(ctx, [[68 + sx, 21 + sy], [88 + sx, 24 + sy], [87 + sx, 38 + sy], [70 + sx, 38 + sy]], ironDark);
    poly(ctx, [[70 + sx, 23 + sy], [86 + sx, 25 + sy], [85 + sx, 33 + sy], [72 + sx, 32 + sy]], ironMid);
    poly(ctx, [[84 + sx, 24 + sy], [88 + sx, 16 + sy], [78 + sx, 23 + sy]], ironHi);
    rect(ctx, 73 + sx, 54 + sy, 14, 11, ironDark);
    rect(ctx, 74 + sx, 55 + sy, 12, 2, ironHi);

    // --- SHAGGY NECK MANE & FEARSOME BULL HEAD ---
    ellipse(ctx, 48 + sx, 26 + sy, 20, 12, maneCol);

    // Sweeping curved ivory horns (left & right!)
    poly(ctx, [[34 + sx, 18 + sy], [18 + sx, 14 + sy], [10 + sx, 4 + sy], [16 + sx, 1 + sy], [25 + sx, 10 + sy], [37 + sx, 12 + sy]], outline);
    poly(ctx, [[35 + sx, 16 + sy], [20 + sx, 12 + sy], [12 + sx, 4 + sy], [16 + sx, 3 + sy], [24 + sx, 10 + sy], [36 + sx, 13 + sy]], hornMid);
    line(ctx, 14 + sx, 4 + sy, 24 + sx, 10 + sy, hornHi, 2);
    line(ctx, 25 + sx, 11 + sy, 33 + sx, 14 + sy, hornDark, 2);

    poly(ctx, [[62 + sx, 18 + sy], [78 + sx, 14 + sy], [86 + sx, 4 + sy], [80 + sx, 1 + sy], [71 + sx, 10 + sy], [59 + sx, 12 + sy]], outline);
    poly(ctx, [[61 + sx, 16 + sy], [76 + sx, 12 + sy], [84 + sx, 4 + sy], [80 + sx, 3 + sy], [72 + sx, 10 + sy], [60 + sx, 13 + sy]], hornMid);
    line(ctx, 82 + sx, 4 + sy, 72 + sx, 10 + sy, hornHi, 2);
    line(ctx, 71 + sx, 11 + sy, 63 + sx, 14 + sy, hornDark, 2);

    // Bull head & heavy snout
    poly(ctx, [
      [35 + sx, 11 + sy], [61 + sx, 11 + sy],
      [63 + sx, 24 + sy], [57 + sx, 36 + sy],
      [39 + sx, 36 + sy], [33 + sx, 24 + sy]
    ], outline);
    poly(ctx, [
      [37 + sx, 13 + sy], [59 + sx, 13 + sy],
      [61 + sx, 23 + sy], [55 + sx, 34 + sy],
      [41 + sx, 34 + sy], [35 + sx, 23 + sy]
    ], hideDark);
    poly(ctx, [[41 + sx, 14 + sy], [55 + sx, 14 + sy], [53 + sx, 30 + sy], [43 + sx, 30 + sy]], hideMid);
    // Broad snout muzzle & flared nostrils
    ellipse(ctx, 48 + sx, 30 + sy, 8, 5, hideDeep);
    rect(ctx, 43 + sx, 28 + sy, 3, 2, '#080404');
    rect(ctx, 50 + sx, 28 + sy, 3, 2, '#080404');
    // Gleaming copper nose ring!
    ellipse(ctx, 48 + sx, 34 + sy, 4, 3, copper);
    ellipse(ctx, 48 + sx, 34 + sy, 2, 1.5, hideDeep);
    px(ctx, 46 + sx, 36 + sy, '#ffe699');

    // Deep furrowed brow & blazing crimson eyes (self-luminous in darkness!)
    line(ctx, 37 + sx, 18 + sy, 46 + sx, 21 + sy, outline, 3);
    line(ctx, 59 + sx, 18 + sy, 50 + sx, 21 + sy, outline, 3);
    rect(ctx, 39 + sx, 20 + sy, 5, 3, eyeGlow);
    rect(ctx, 41 + sx, 20 + sy, 2, 2, eyeCore);
    rect(ctx, 52 + sx, 20 + sy, 5, 3, eyeGlow);
    rect(ctx, 53 + sx, 20 + sy, 2, 2, eyeCore);

    // Fur & hide grit texture
    for (var mi = 0; mi < 45; mi++) {
      var mx = 16 + Math.floor(rng() * 64) + sx;
      var my = 16 + Math.floor(rng() * 82) + sy;
      if (ctx.getImageData(Math.max(0, Math.min(95, mx)), Math.max(0, Math.min(111, my)), 1, 1).data[3] > 200) {
        px(ctx, mx, my, mi % 2 === 0 ? hideDeep : hideHi);
      }
    }

    return obj.canvas;
  }

  function generateGhostSprite(pose) {
    var obj = createCanvas(80, 100);
    var ctx = obj.ctx;
    var isHurt = pose === 'hurt';
    var isAtk = pose === 'attack';

    var sx = isHurt ? 2 : 0;
    var sy = isAtk ? -3 : (isHurt ? 2 : 0);

    // Terrifying drowned / tortured dead human corpse-spirit palette (Daggerfall horror!)
    var auraCol   = isHurt ? 'rgba(180, 75, 165, 0.22)' : 'rgba(95, 195, 220, 0.20)';
    var shroudDeep = isHurt ? 'rgba(42, 16, 36, 0.78)' : 'rgba(14, 24, 34, 0.80)';
    var shroudMid  = isHurt ? 'rgba(84, 38, 74, 0.80)' : 'rgba(34, 56, 72, 0.82)';
    var shroudHi   = isHurt ? 'rgba(140, 75, 128, 0.84)' : 'rgba(72, 112, 134, 0.84)';
    var ragEdge    = isHurt ? 'rgba(185, 120, 175, 0.70)' : 'rgba(128, 178, 198, 0.72)';

    // Pale cadaverous dead-human flesh (4 tones)
    var fleshDeep = isHurt ? 'rgba(95, 42, 68, 0.90)' : 'rgba(46, 68, 82, 0.90)';
    var fleshDark = isHurt ? 'rgba(145, 76, 108, 0.92)' : 'rgba(86, 118, 135, 0.92)';
    var fleshMid  = isHurt ? 'rgba(198, 126, 158, 0.94)' : 'rgba(144, 182, 198, 0.94)';
    var fleshHi   = isHurt ? 'rgba(242, 194, 218, 0.96)' : 'rgba(204, 234, 244, 0.96)';

    // Matted wet dead hair, dark necrotic wounds & rusted grave chains
    var hairDeep  = 'rgba(10, 14, 20, 0.94)';
    var hairMid   = 'rgba(26, 36, 46, 0.90)';
    var woundDark = 'rgba(46, 12, 22, 0.90)';
    var woundMid  = 'rgba(92, 24, 40, 0.82)';
    var chainCol  = 'rgba(82, 96, 110, 0.85)';
    var eyeGlow   = isHurt ? '#ffc2ff' : '#9effff';
    var eyeCore   = '#ffffff';

    // Cold spectral ectoplasm aura behind dead human silhouette
    ellipse(ctx, 40 + sx, 44 + sy, 26, 36, auraCol);

    // --- RAGGED GRAVE SHROUD & TORN BURIAL ROBES (drifting off the ground) ---
    poly(ctx, [
      [21 + sx, 26 + sy], [59 + sx, 26 + sy],
      [65 + sx, 64 + sy], [59 + sx, 84 + sy], [52 + sx, 74 + sy],
      [47 + sx, 92 + sy], [41 + sx, 79 + sy], [36 + sx, 93 + sy],
      [30 + sx, 77 + sy], [23 + sx, 88 + sy], [17 + sx, 68 + sy]
    ], shroudDeep);

    poly(ctx, [
      [24 + sx, 28 + sy], [56 + sx, 28 + sy],
      [60 + sx, 60 + sy], [53 + sx, 78 + sy], [46 + sx, 70 + sy],
      [40 + sx, 84 + sy], [34 + sx, 70 + sy], [27 + sx, 79 + sy],
      [21 + sx, 61 + sy]
    ], shroudMid);

    // Tattered cloth folds & ghostly frayed hemline
    line(ctx, 25 + sx, 33 + sy, 22 + sx, 76 + sy, shroudHi, 2);
    line(ctx, 55 + sx, 33 + sy, 58 + sx, 74 + sy, shroudHi, 2);
    line(ctx, 31 + sx, 54 + sy, 28 + sx, 82 + sy, ragEdge, 1);
    line(ctx, 49 + sx, 54 + sy, 51 + sx, 80 + sy, ragEdge, 1);
    line(ctx, 40 + sx, 58 + sy, 39 + sx, 86 + sy, ragEdge, 1);

    // --- GAUNT DEAD HUMAN TORSO, EXPOSED COLLARBONES & NECROTIC WOUND ---
    poly(ctx, [
      [28 + sx, 29 + sy], [52 + sx, 29 + sy],
      [48 + sx, 58 + sy], [32 + sx, 58 + sy]
    ], fleshDeep);
    poly(ctx, [
      [30 + sx, 30 + sy], [50 + sx, 30 + sy],
      [46 + sx, 56 + sy], [34 + sx, 56 + sy]
    ], fleshDark);

    // Prominent gaunt human collarbones & hollow throat
    line(ctx, 29 + sx, 31 + sy, 38 + sx, 33 + sy, fleshHi, 2);
    line(ctx, 51 + sx, 31 + sy, 42 + sx, 33 + sy, fleshHi, 2);
    ellipse(ctx, 40 + sx, 32 + sy, 3, 2.5, 'rgba(12, 20, 28, 0.85)');

    // Sunken emaciated human ribs visible through stretched pale corpse skin
    var ribYs = [37, 41, 45, 49];
    for (var ri = 0; ri < ribYs.length; ri++) {
      var ry = ribYs[ri] + sy;
      line(ctx, 32 + sx, ry, 38 + sx, ry + 1, fleshMid, 2);
      line(ctx, 33 + sx, ry, 37 + sx, ry, fleshHi, 1);
      line(ctx, 48 + sx, ry, 42 + sx, ry + 1, fleshMid, 2);
      line(ctx, 47 + sx, ry, 43 + sx, ry, fleshHi, 1);
      line(ctx, 32 + sx, ry + 2, 38 + sx, ry + 2, shroudDeep, 1);
      line(ctx, 48 + sx, ry + 2, 42 + sx, ry + 2, shroudDeep, 1);
    }

    // Gaping fatal stab/heart wound in chest bleeding dark necrotic stain + glowing soul mist
    poly(ctx, [[37 + sx, 38 + sy], [45 + sx, 37 + sy], [44 + sx, 46 + sy], [38 + sx, 48 + sy]], woundDark);
    ellipse(ctx, 41 + sx, 42 + sy, 3, 4, woundMid);
    px(ctx, 41 + sx, 41 + sy, eyeGlow);
    line(ctx, 40 + sx, 46 + sy, 39 + sx, 56 + sy, woundDark, 2);
    line(ctx, 42 + sx, 47 + sy, 43 + sx, 54 + sy, woundMid, 1);

    // Torn shroud shawl draped across one shoulder
    poly(ctx, [[22 + sx, 28 + sy], [34 + sx, 28 + sy], [28 + sx, 56 + sy], [20 + sx, 52 + sy]], shroudMid);
    line(ctx, 33 + sx, 29 + sy, 28 + sx, 55 + sy, ragEdge, 1);
    poly(ctx, [[47 + sx, 28 + sy], [58 + sx, 28 + sy], [59 + sx, 50 + sy], [51 + sx, 46 + sy]], shroudMid);
    line(ctx, 48 + sx, 29 + sy, 52 + sx, 46 + sy, ragEdge, 1);

    // --- GAUNT CORPSE ARMS, BROKEN SHACKLES & REACHING DEAD FINGERS ---
    function drawDeadHand(hx, hy, dirX, reachUp) {
      ellipse(ctx, hx, hy, 3.5, 3, fleshMid);
      px(ctx, hx, hy - 1, fleshHi);
      // 4 long spindly grasping dead fingers!
      var fy = reachUp ? -6 : 5;
      line(ctx, hx, hy, hx + dirX * 5, hy + fy - 2, fleshHi, 1);
      line(ctx, hx, hy, hx + dirX * 6, hy + fy + 1, fleshMid, 1);
      line(ctx, hx, hy, hx + dirX * 4, hy + fy + 4, fleshHi, 1);
      line(ctx, hx, hy, hx + dirX * 2, hy + fy + 5, fleshDark, 1);
    }

    if (isAtk) {
      // Lunging corpse hands straight out to choke/drain the player!
      line(ctx, 25 + sx, 34 + sy, 14 + sx, 29 + sy, fleshDeep, 6);
      line(ctx, 25 + sx, 34 + sy, 14 + sx, 29 + sy, fleshMid, 3);
      line(ctx, 14 + sx, 29 + sy, 8 + sx, 22 + sy, fleshHi, 3);
      drawDeadHand(8 + sx, 21 + sy, -1, true);

      line(ctx, 55 + sx, 34 + sy, 66 + sx, 29 + sy, fleshDeep, 6);
      line(ctx, 55 + sx, 34 + sy, 66 + sx, 29 + sy, fleshMid, 3);
      line(ctx, 66 + sx, 29 + sy, 72 + sx, 22 + sy, fleshHi, 3);
      drawDeadHand(72 + sx, 21 + sy, 1, true);
    } else {
      // Hunched, trembling dead human arms reaching weakly forward
      line(ctx, 24 + sx, 34 + sy, 15 + sx, 46 + sy, fleshDeep, 5);
      line(ctx, 24 + sx, 34 + sy, 15 + sx, 46 + sy, fleshMid, 3);
      line(ctx, 15 + sx, 46 + sy, 11 + sx, 56 + sy, fleshHi, 3);
      drawDeadHand(11 + sx, 56 + sy, -1, false);

      // Broken iron prisoner shackle & dangling chain on left wrist!
      rect(ctx, 9 + sx, 52 + sy, 5, 3, chainCol);
      line(ctx, 10 + sx, 55 + sy, 9 + sx, 68 + sy, chainCol, 1);
      px(ctx, 9 + sx, 60 + sy, fleshHi);
      px(ctx, 9 + sx, 65 + sy, fleshHi);

      line(ctx, 56 + sx, 34 + sy, 65 + sx, 45 + sy, fleshDeep, 5);
      line(ctx, 56 + sx, 34 + sy, 65 + sx, 45 + sy, fleshMid, 3);
      line(ctx, 65 + sx, 45 + sy, 68 + sx, 55 + sy, fleshHi, 3);
      drawDeadHand(68 + sx, 55 + sy, 1, false);
    }

    // --- TERRIFYING GAUNT DEAD HUMAN HEAD & SCREAMING FACE ---
    var hx = 40 + sx;
    var hy = (isAtk ? 16 : 17) + sy;

    // Sinewy dead human neck with bruised hang/strangle mark
    rect(ctx, hx - 4, hy + 9, 8, 7, fleshDeep);
    line(ctx, hx - 2, hy + 10, hx - 2, hy + 15, fleshMid, 1);
    line(ctx, hx + 2, hy + 10, hx + 2, hy + 15, fleshMid, 1);
    line(ctx, hx - 4, hy + 12, hx + 4, hy + 12, woundDark, 2);

    // Back layer of long tangled wet dead hair framing head & shoulders
    poly(ctx, [
      [hx - 13, hy - 3], [hx - 9, hy - 11], [hx, hy - 13], [hx + 9, hy - 11], [hx + 13, hy - 3],
      [hx + 15, hy + 16], [hx + 11, hy + 14], [hx + 10, hy + 21],
      [hx - 10, hy + 21], [hx - 11, hy + 14], [hx - 15, hy + 16]
    ], hairDeep);

    // Sculpted emaciated dead human face (forehead, gaunt cheeks, bony jaw)
    ellipse(ctx, hx, hy - 1, 9.5, 11, fleshDeep);
    ellipse(ctx, hx, hy - 1.5, 8.5, 10, fleshDark);
    ellipse(ctx, hx, hy - 2, 7.5, 8.5, fleshMid);
    // Pale brow & gaunt bridge of nose
    ellipse(ctx, hx, hy - 5.5, 6, 3, fleshHi);
    rect(ctx, hx - 1, hy - 3, 2, 6, fleshHi);

    // Hollow sunken cheeks (cadaverous gaunt look!)
    ellipse(ctx, hx - 5.5, hy + 4, 2.5, 3.5, fleshDeep);
    ellipse(ctx, hx + 5.5, hy + 4, 2.5, 3.5, fleshDeep);
    // Sharp protruding pale cheekbones above sunken hollows
    line(ctx, hx - 7, hy + 1, hx - 4, hy + 2, fleshHi, 2);
    line(ctx, hx + 7, hy + 1, hx + 4, hy + 2, fleshHi, 2);
    // Pointed gaunt chin
    poly(ctx, [[hx - 4, hy + 7], [hx + 4, hy + 7], [hx + 2, hy + 11], [hx - 2, hy + 11]], fleshMid);

    // Deep blackened necrotic eye sockets
    ellipse(ctx, hx - 4, hy - 1, 3.2, 2.8, '#060a10');
    ellipse(ctx, hx + 4, hy - 1, 3.2, 2.8, '#060a10');
    // Piercing unblinking ghostly pinprick eyes staring straight at player!
    rect(ctx, hx - 5, hy - 2, 2, 2, eyeGlow);
    px(ctx, hx - 4, hy - 2, eyeCore);
    rect(ctx, hx + 3, hy - 2, 2, 2, eyeGlow);
    px(ctx, hx + 4, hy - 2, eyeCore);

    // Dark tear / dried-blood streaks weeping from sunken eyes down cheeks
    line(ctx, hx - 4, hy + 1, hx - 5, hy + 6, woundDark, 1);
    line(ctx, hx + 4, hy + 1, hx + 5, hy + 6, woundDark, 1);

    // Hollow nasal nostrils
    px(ctx, hx - 1, hy + 2, '#0b1017');
    px(ctx, hx + 1, hy + 2, '#0b1017');

    // UNNATURALLY WIDE SCREAMING DEAD HUMAN MOUTH WITH CROOKED TEETH!
    var mH = isAtk ? 5 : 3.5;
    ellipse(ctx, hx, hy + 6.5, 4, mH, '#05080d');
    ellipse(ctx, hx, hy + 6.5, 3, mH - 1, '#12060c');
    // Crooked pale upper & lower dead teeth
    px(ctx, hx - 2, hy + 4, fleshHi);
    px(ctx, hx, hy + 4, fleshMid);
    px(ctx, hx + 2, hy + 4, fleshHi);
    if (isAtk) {
      px(ctx, hx - 2, hy + 9, fleshMid);
      px(ctx, hx + 1, hy + 9, fleshHi);
    }

    // Stringy matted dead hair strands hanging across forehead & eyes!
    line(ctx, hx - 9, hy - 6, hx - 11, hy + 12, hairDeep, 2);
    line(ctx, hx + 9, hy - 6, hx + 11, hy + 12, hairDeep, 2);
    line(ctx, hx - 6, hy - 10, hx - 7, hy - 2, hairDeep, 2);
    line(ctx, hx - 2, hy - 11, hx - 3, hy - 4, hairMid, 1);
    line(ctx, hx + 4, hy - 10, hx + 6, hy - 1, hairDeep, 2);
    line(ctx, hx - 8, hy - 2, hx - 9, hy + 15, hairMid, 1);
    line(ctx, hx + 8, hy - 2, hx + 10, hy + 15, hairMid, 1);

    // Drifting ghostly ectoplasm wisps rising off corpse
    px(ctx, 16 + sx, 22 + sy, eyeGlow);
    px(ctx, 64 + sx, 28 + sy, eyeGlow);
    px(ctx, 21 + sx, 74 + sy, ragEdge);
    px(ctx, 59 + sx, 72 + sy, ragEdge);

    return obj.canvas;
  }

  function generateWallTorchSprite(frameIdx) {
    var obj = createCanvas(32, 64);
    var ctx = obj.ctx;
    var fShift = frameIdx === 1 ? -1 : frameIdx === 2 ? 1 : 0;
    var fTall = frameIdx === 1 ? 2 : frameIdx === 2 ? -1 : 0;

    // Soft warm glow halo behind flame
    ellipse(ctx, 16, 20, 12, 12, 'rgba(255, 115, 20, 0.28)');
    ellipse(ctx, 16, 20, 8, 9, 'rgba(255, 165, 35, 0.35)');

    // Wrought-iron wall sconce bracket & spiked ring
    rect(ctx, 13, 44, 6, 14, '#24272c');
    rect(ctx, 14, 45, 4, 12, '#3d424a');
    px(ctx, 15, 46, '#7a828f');
    px(ctx, 15, 55, '#7a828f');
    rect(ctx, 10, 34, 12, 5, '#2b2f36');
    rect(ctx, 11, 35, 10, 3, '#4f5661');
    line(ctx, 16, 48, 12, 37, '#343840', 2);
    line(ctx, 16, 48, 20, 37, '#343840', 2);

    // Wooden torch handle & charred head
    rect(ctx, 14, 28, 4, 20, '#4f3018');
    rect(ctx, 15, 29, 2, 18, '#7a4d29');
    rect(ctx, 12, 24, 8, 7, '#291c15');
    rect(ctx, 13, 25, 6, 5, '#472c1d');
    // Glowing ember crown
    rect(ctx, 12, 23, 8, 3, '#c43b12');
    rect(ctx, 13, 22, 6, 2, '#ff8c20');

    // Flickering multi-layered pixel flame!
    poly(ctx, [
      [11, 24],
      [12 + fShift, 14 - fTall],
      [16 + fShift, 7 - fTall],
      [20 + fShift, 14 - fTall],
      [21, 24]
    ], '#d93d0f');
    poly(ctx, [
      [13, 23],
      [14 + fShift, 15 - fTall],
      [16 + fShift, 10 - fTall],
      [18 + fShift, 15 - fTall],
      [19, 23]
    ], '#ff9e1f');
    poly(ctx, [
      [14, 22],
      [16 + Math.round(fShift * 0.5), 14 - Math.round(fTall * 0.5)],
      [18, 22]
    ], '#fff2a6');

    // Rising pixel sparks
    px(ctx, 14 - fShift, 5, '#ffd466');
    px(ctx, 19 + fShift, 8 + fTall, '#ff8c29');
    if (frameIdx === 1) px(ctx, 16, 3, '#fff0a6');

    return obj.canvas;
  }

  function applyGrimDarkPass(canvas, brightness, contrast, gritAmp, seed) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;
    var rng = makeRng(seed || 1337);
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      // Preserve glowing Orc eyes & bright arcane runes
      var isEyeOrRune = (d[i] > 210 && d[i + 1] < 235 && d[i + 2] < 100) || (d[i + 2] > 210 && d[i] < 120);
      if (isEyeOrRune) continue;
      var grain = (rng() - 0.5) * gritAmp;
      var lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      for (var c = 0; c < 3; c++) {
        // Slight desaturation + deeper shadows + gritty contrast
        var v = d[i + c] * 0.85 + lum * 0.15;
        v = ((v - 85) * contrast + 85) * brightness + grain;
        d[i + c] = clamp(v, 0, 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  Textures.init = function () {
    if (Textures.initialized) return Textures;

    // 4 stone dungeon wall variants (64x64) — grim, dark & gritty DOS stone
    Textures.walls = [
      applyGrimDarkPass(generateStoneWall(0), 0.72, 1.24, 18, 901),
      applyGrimDarkPass(generateStoneWall(1), 0.70, 1.26, 20, 902),
      applyGrimDarkPass(generateStoneWall(2), 0.70, 1.24, 18, 903),
      applyGrimDarkPass(generateStoneWall(3), 0.72, 1.28, 20, 904)
    ];
    Textures.relicWall = applyGrimDarkPass(generateRelicWall(), 0.72, 1.24, 16, 909);
    Textures.relicDoor = applyGrimDarkPass(generateRelicDoor(), 0.78, 1.22, 14, 910);
    Textures.woodDoor = applyGrimDarkPass(generateWoodDoor(), 0.76, 1.24, 16, 908);

    // Floor & ceiling stone textures (64x64)
    Textures.floor = applyGrimDarkPass(generateFloorTexture(), 0.68, 1.22, 18, 905);
    Textures.ceiling = applyGrimDarkPass(generateCeilingTexture(), 0.60, 1.20, 16, 906);

    // World sprites (grittier & darker, preserving glowing eyes)
    Textures.sprites = {
      orc: applyGrimDarkPass(generateOrcSprite('idle'), 0.80, 1.22, 12, 911),
      orc_hurt: applyGrimDarkPass(generateOrcSprite('hurt'), 0.86, 1.20, 12, 912),
      orc_attack: applyGrimDarkPass(generateOrcSprite('attack'), 0.80, 1.22, 12, 913),
      skeleton: applyGrimDarkPass(generateSkeletonSprite('idle'), 0.98, 1.15, 8, 918),
      skeleton_hurt: applyGrimDarkPass(generateSkeletonSprite('hurt'), 1.04, 1.15, 8, 919),
      skeleton_attack: applyGrimDarkPass(generateSkeletonSprite('attack'), 0.98, 1.15, 8, 920),
      spider: applyGrimDarkPass(generateSpiderSprite('idle', false), 0.90, 1.20, 10, 921),
      spider_hurt: applyGrimDarkPass(generateSpiderSprite('hurt', false), 0.96, 1.18, 10, 922),
      spider_attack: applyGrimDarkPass(generateSpiderSprite('attack', false), 0.92, 1.20, 10, 923),
      mini_spider: applyGrimDarkPass(generateSpiderSprite('idle', true), 0.94, 1.16, 8, 924),
      mini_spider_hurt: applyGrimDarkPass(generateSpiderSprite('hurt', true), 1.00, 1.16, 8, 925),
      mini_spider_attack: applyGrimDarkPass(generateSpiderSprite('attack', true), 0.94, 1.16, 8, 926),
      ghost: generateGhostSprite('idle'),
      ghost_hurt: generateGhostSprite('hurt'),
      ghost_attack: generateGhostSprite('attack'),
      boss_minotaur: applyGrimDarkPass(generateMinotaurSprite('idle'), 0.92, 1.18, 10, 931),
      boss_minotaur_hurt: applyGrimDarkPass(generateMinotaurSprite('hurt'), 0.98, 1.16, 10, 932),
      boss_minotaur_attack: applyGrimDarkPass(generateMinotaurSprite('attack'), 0.95, 1.18, 10, 933),
      chest_closed: applyGrimDarkPass(generateChestSprite(false), 0.78, 1.18, 12, 914),
      chest_open: applyGrimDarkPass(generateChestSprite(true), 0.78, 1.18, 12, 915),
      pedestal: applyGrimDarkPass(generatePedestalSprite(), 0.86, 1.16, 10, 929),
      stairs: applyGrimDarkPass(generateStairsSprite(), 0.74, 1.24, 14, 916),
      loot_bag: applyGrimDarkPass(generateLootBagSprite(), 0.82, 1.18, 10, 917),
      wall_torch_0: generateWallTorchSprite(0),
      wall_torch_1: generateWallTorchSprite(1),
      wall_torch_2: generateWallTorchSprite(2)
    };

    // First-person weapon/hand viewmodels
    var vmKeys = (DF.Viewmodels && DF.Viewmodels.KEYS) ? DF.Viewmodels.KEYS : [
      'sword', 'dagger', 'spear', 'mace', 'staff_wood', 'staff', 'staff_birch', 'cleaver',
      'bow', 'bow_long', 'shield_wood', 'shield_iron', 'torch', 'bare'
    ];
    Textures.viewmodels = {};
    var defaultVmOpts = { raceId: 'ihminen', coat: 'coat', classId: 'soturi' };
    for (var v = 0; v < vmKeys.length; v++) {
      var vmKey = vmKeys[v];
      Textures.viewmodels[vmKey] = (DF.Viewmodels && DF.Viewmodels.get)
        ? DF.Viewmodels.get(vmKey, defaultVmOpts)
        : generateViewmodel(vmKey);
    }

    // 32x32 pixel-art icons for every icon in DF.ITEMS
    var iconNames = [
      'sword', 'dagger', 'spear', 'mace', 'staff_wood', 'staff', 'staff_birch', 'cleaver',
      'bow', 'bow_long', 'shield_wood', 'shield_iron', 'torch',
      'coat', 'robe', 'chainmail', 'belt', 'backpack', 'backpack_big',
      'meat', 'waterskin', 'potion_hp', 'potion_mana', 'whetstone',
      'relic_chalice', 'relic_eye', 'relic_mirror', 'relic_idol', 'relic_dice'
    ];

    // Also pick up any extra icon names dynamically from DF.ITEMS if defined
    if (DF.ITEMS) {
      var itemKeys = Object.keys(DF.ITEMS);
      for (var k = 0; k < itemKeys.length; k++) {
        var ic = DF.ITEMS[itemKeys[k]].icon;
        if (ic && iconNames.indexOf(ic) === -1) {
          iconNames.push(ic);
        }
      }
    }

    Textures.icons = {};
    Textures._iconDataUrls = {};
    Textures._cardArtUrls = {};
    for (var i = 0; i < iconNames.length; i++) {
      Textures.icons[iconNames[i]] = generateIcon(iconNames[i]);
    }

    Textures._orcPortraitDataUrl = null;
    Textures.initialized = true;
    return Textures;
  };

  function generateCardArt(cardId) {
    var obj = createCanvas(72, 46);
    var ctx = obj.ctx;
    var W = 72, H = 46;
    var seed = 400;
    for (var si = 0; si < cardId.length; si++) seed = (seed * 33 + cardId.charCodeAt(si)) | 0;
    var rng = makeRng(seed);

    // Mood background per card category/theme
    var bgTop = '#140f0c', bgBot = '#080605';
    if (cardId === 'tulipallo' || cardId === 'fireball' || cardId === 'torch_sweep') { bgTop = '#290d07'; bgBot = '#0e0503'; }
    else if (cardId === 'jaapiikki' || cardId === 'frost_shard' || cardId === 'huurreloukku') { bgTop = '#0c1f2e'; bgBot = '#050b12'; }
    else if (cardId === 'sielun_virta' || cardId === 'taikakilpi' || cardId === 'taikavasama' || cardId === 'riimupurkaus' || cardId === 'taikavirtaus' || cardId === 'keskittyminen' || cardId === 'arcane_shield' || cardId === 'focus' || cardId === 'staff_surge') { bgTop = '#121830'; bgBot = '#060812'; }
    else if (cardId === 'valon_kosketus' || cardId === 'valonleimahdus' || cardId === 'arcane_mend') { bgTop = '#2b220e'; bgBot = '#0c0905'; }
    else if (cardId === 'viilto' || cardId === 'pisto' || cardId === 'kaksoisviilto' || cardId === 'teloitus' || cardId === 'armoton_isku' || cardId === 'janneviilto' || cardId === 'veriloyly' || cardId === 'vastatera' || cardId === 'verenjano' || cardId === 'epaatoivoinen_isku' || cardId === 'veriuhri' || cardId === 'blood_pact' || cardId === 'execute_cut' || cardId === 'blade_slash') { bgTop = '#260909'; bgBot = '#0a0404'; }
    else if (cardId === 'tyonto' || cardId === 'syoksy' || cardId === 'hiekan_heitto' || cardId === 'taisteluhuuto' || cardId === 'kenttapaikkaus' || cardId === 'sinnikkyys' || cardId === 'taktinen_veto') { bgTop = '#241c0f'; bgBot = '#0a0805'; }
    else if (cardId === 'nuoli' || cardId === 'tarkkalaukaus' || cardId === 'polvilaukaus' || cardId === 'pikasarja' || cardId === 'vetaytymislaukaus' || cardId === 'vakanuoli' || cardId === 'metsastajan_laukaus' || cardId === 'seinaannaulaus' || cardId === 'nopea_veto') { bgTop = '#122114'; bgBot = '#060b07'; }
    else if (cardId === 'torjuminen' || cardId === 'kilpi_isku' || cardId === 'rautamuuri' || cardId === 'kilpipuskuri' || cardId === 'kilpisyoksy' || cardId === 'suoja_asento' || cardId === 'piikkimurska' || cardId === 'kilpityonto' || cardId === 'suojavirta' || cardId === 'shield_raise' || cardId === 'shield_bash' || cardId === 'iron_fortress') { bgTop = '#161b21'; bgBot = '#08090b'; }

    // Dithered retro gradient sky/backdrop
    for (var y = 0; y < H; y++) {
      var t = y / H;
      for (var x = 0; x < W; x++) {
        var useBot = t + ((x + y) % 2 === 0 ? 0.08 : -0.08) + (rng() - 0.5) * 0.1 > 0.52;
        ctx.fillStyle = useBot ? bgBot : bgTop;
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Subtle stone dungeon floor horizon
    rect(ctx, 0, 38, W, 8, '#0b0908');
    for (var gx = 0; gx < W; gx += 6) {
      rect(ctx, gx, 38, 5, 1, '#1f1914');
    }

    // Card-specific retro pixel illustration
    if (cardId === 'tulipallo' || cardId === 'fireball') {
      ellipse(ctx, 42, 22, 16, 14, '#7a1908');
      ellipse(ctx, 40, 22, 12, 10, '#cf4510');
      ellipse(ctx, 38, 22, 7, 6, '#ffa826');
      ellipse(ctx, 36, 22, 3, 3, '#fff4b8');
      line(ctx, 10, 26, 30, 22, '#cf4510', 3);
      line(ctx, 14, 17, 30, 19, '#ff8e1c', 2);
      line(ctx, 16, 30, 32, 26, '#9e260b', 2);
    } else if (cardId === 'jaapiikki' || cardId === 'frost_shard') {
      poly(ctx, [[12, 30], [58, 12], [62, 16], [24, 34]], '#2d8ac4');
      poly(ctx, [[16, 28], [58, 13], [56, 16], [24, 30]], '#8ce2ff');
      line(ctx, 20, 28, 59, 13, '#e8fbff', 1);
      for (var fi = 0; fi < 10; fi++) {
        px(ctx, 16 + rng() * 44, 10 + rng() * 24, '#aef0ff');
      }
    } else if (cardId === 'valon_kosketus' || cardId === 'arcane_mend') {
      ellipse(ctx, 36, 22, 18, 16, '#4d3a12');
      ellipse(ctx, 36, 22, 11, 11, '#a8832c');
      rect(ctx, 34, 6, 4, 32, '#ffe896');
      rect(ctx, 20, 20, 32, 4, '#ffe896');
      ellipse(ctx, 36, 22, 5, 5, '#fffbe0');
    } else if (cardId === 'taikakilpi' || cardId === 'arcane_shield') {
      ellipse(ctx, 36, 22, 16, 16, '#1c427a');
      ellipse(ctx, 36, 22, 13, 13, '#3375cc');
      ellipse(ctx, 36, 22, 9, 9, '#112242');
      poly(ctx, [[36, 9], [48, 22], [36, 35], [24, 22]], '#6cb6ff');
      ellipse(ctx, 36, 22, 5, 5, '#182b4d');
      px(ctx, 36, 22, '#d6f2ff');
    } else if (cardId === 'taikavasama') {
      // Crackling violet-cyan arcane missile bolt
      line(ctx, 10, 30, 26, 24, '#3c5ec9', 4);
      line(ctx, 26, 24, 38, 17, '#6ba8ff', 4);
      line(ctx, 38, 17, 58, 12, '#b8e8ff', 3);
      line(ctx, 12, 30, 58, 12, '#ffffff', 1);
      ellipse(ctx, 56, 13, 6, 5, '#4b82e8');
      ellipse(ctx, 57, 13, 3, 3, '#e8f8ff');
      for (var ai2 = 0; ai2 < 10; ai2++) {
        px(ctx, 14 + rng() * 48, 7 + rng() * 26, ai2 % 2 === 0 ? '#a8d8ff' : '#c69cff');
      }
    } else if (cardId === 'nuoli') {
      // Clean single feathered iron-tipped arrow streaking right
      line(ctx, 12, 23, 56, 23, '#a68255', 2);
      line(ctx, 14, 22, 54, 22, '#d4b383', 1);
      poly(ctx, [[54, 19], [65, 23], [54, 27]], '#cfd9e6');
      line(ctx, 55, 22, 64, 23, '#ffffff', 1);
      // Crimson fletching
      line(ctx, 9, 19, 17, 22, '#bd332a', 2);
      line(ctx, 9, 27, 17, 24, '#bd332a', 2);
      line(ctx, 13, 19, 20, 22, '#e35d52', 1);
      line(ctx, 13, 27, 20, 24, '#e35d52', 1);
    } else if (cardId === 'sielun_virta' || cardId === 'staff_surge') {
      line(ctx, 18, 40, 48, 10, '#5e3c20', 4);
      line(ctx, 19, 39, 47, 11, '#855832', 2);
      ellipse(ctx, 49, 11, 8, 8, '#285eb8');
      ellipse(ctx, 49, 11, 4, 4, '#b8e8ff');
      line(ctx, 49, 11, 64, 6, '#ffe57a', 1);
      line(ctx, 49, 11, 62, 24, '#8ce0ff', 1);
      line(ctx, 49, 11, 34, 4, '#8ce0ff', 1);
      for (var mi = 0; mi < 8; mi++) px(ctx, 28 + rng() * 34, 5 + rng() * 22, '#7ac6ff');
    } else if (cardId === 'torch_sweep') {
      line(ctx, 14, 39, 34, 22, '#59361a', 4);
      line(ctx, 34, 22, 58, 10, '#d94814', 6);
      line(ctx, 36, 21, 56, 12, '#ffa424', 3);
      line(ctx, 38, 20, 50, 14, '#fff2a6', 1);
      for (var ti = 0; ti < 12; ti++) px(ctx, 32 + rng() * 34, 6 + rng() * 24, '#ffae34');
    } else if (cardId === 'sinnikkyys') {
      // Resilient human heart glowing inside golden-rimmed iron shield
      poly(ctx, [[22, 7], [50, 7], [50, 25], [36, 39], [22, 25]], '#5e4b2b');
      poly(ctx, [[25, 10], [47, 10], [47, 24], [36, 35], [25, 24]], '#2b1b12');
      ellipse(ctx, 32, 19, 5, 5, '#b82525');
      ellipse(ctx, 40, 19, 5, 5, '#b82525');
      poly(ctx, [[27, 20], [45, 20], [36, 31]], '#d93636');
      ellipse(ctx, 33, 18, 2, 2, '#ff9482');
      rect(ctx, 35, 14, 2, 12, '#ffe896');
      rect(ctx, 30, 19, 12, 2, '#ffe896');
    } else if (cardId === 'taktinen_veto') {
      // Glowing blue mana crystal + golden tactical card fan
      rect(ctx, 14, 14, 14, 20, '#3a5d94');
      rect(ctx, 16, 16, 10, 16, '#8ec8ff');
      rect(ctx, 26, 10, 16, 22, '#7d6230');
      rect(ctx, 28, 12, 12, 18, '#e8cf90');
      poly(ctx, [[52, 8], [62, 22], [52, 36], [42, 22]], '#2c6bd1');
      poly(ctx, [[52, 13], [58, 22], [52, 31], [46, 22]], '#9ed8ff');
      px(ctx, 52, 22, '#ffffff');
    } else if (cardId === 'taisteluhuuto') {
      // Brass warhorn blasting blazing golden battle shockwaves
      line(ctx, 10, 29, 32, 20, '#8c6626', 4);
      poly(ctx, [[28, 16], [42, 9], [42, 31], [28, 24]], '#c99738');
      ellipse(ctx, 42, 20, 4, 11, '#5e3d12');
      ellipse(ctx, 42, 20, 2, 8, '#ffe082');
      line(ctx, 49, 12, 56, 20, '#ffae2b', 2);
      line(ctx, 56, 20, 49, 28, '#ffae2b', 2);
      line(ctx, 56, 7, 65, 20, '#ffe885', 2);
      line(ctx, 65, 20, 56, 33, '#ffe885', 2);
    } else if (cardId === 'epaatoivoinen_isku') {
      // Cracked crimson-glowing blade unleashing desperate fiery cleave
      ellipse(ctx, 36, 22, 16, 13, '#4f0909');
      line(ctx, 12, 36, 56, 8, '#cfd8e3', 5);
      line(ctx, 14, 35, 55, 9, '#ffffff', 1);
      line(ctx, 20, 10, 58, 34, '#ff401f', 3);
      line(ctx, 26, 8, 60, 28, '#ffb838', 1);
      for (var di = 0; di < 10; di++) px(ctx, 18 + rng() * 42, 6 + rng() * 30, '#ff6830');
    } else if (cardId === 'kenttapaikkaus') {
      // Whetstone & hammer sparks repairing a steel blade on anvil
      rect(ctx, 18, 28, 36, 8, '#3f454f');
      rect(ctx, 22, 26, 28, 3, '#6d7787');
      line(ctx, 14, 24, 56, 16, '#aeb8c4', 4);
      line(ctx, 16, 23, 55, 16, '#eef5ff', 1);
      rect(ctx, 30, 10, 12, 7, '#7d6338');
      rect(ctx, 32, 11, 8, 5, '#b89456');
      for (var ki = 0; ki < 12; ki++) px(ctx, 24 + rng() * 28, 8 + rng() * 18, ki % 2 === 0 ? '#ffe878' : '#ff9924');
    } else if (cardId === 'kilpisyoksy') {
      // Heavy iron shield slamming forward with blazing gold kinetic shockwaves!
      line(ctx, 4, 13, 20, 13, '#ffe38f', 2);
      line(ctx, 2, 22, 22, 22, '#fff5cc', 3);
      line(ctx, 5, 31, 20, 31, '#ffe38f', 2);
      poly(ctx, [[24, 7], [52, 7], [52, 25], [38, 39], [24, 25]], '#4a515c');
      poly(ctx, [[27, 10], [49, 10], [49, 24], [38, 35], [27, 24]], '#2d323b');
      rect(ctx, 36, 10, 4, 24, '#9ea8b8');
      rect(ctx, 27, 18, 22, 4, '#9ea8b8');
      ellipse(ctx, 38, 20, 4, 4, '#e6eef7');
      // Blazing impact burst right
      line(ctx, 54, 9, 66, 5, '#ffd24d', 2);
      line(ctx, 56, 19, 69, 19, '#fff2ad', 3);
      line(ctx, 54, 29, 66, 35, '#ffd24d', 2);
    } else if (cardId === 'armoton_isku') {
      // Ruthless downward cleave splitting a glowing crimson wound + card glint!
      ellipse(ctx, 42, 24, 13, 12, '#5e0b0b');
      ellipse(ctx, 42, 24, 8, 8, '#a61414');
      line(ctx, 16, 8, 58, 36, '#d6e0eb', 4);
      line(ctx, 18, 9, 57, 35, '#ffffff', 1);
      line(ctx, 24, 34, 56, 10, '#ff4d2e', 2);
      // Floating draw glint
      rect(ctx, 56, 6, 7, 10, '#4f7fc4');
      rect(ctx, 57, 7, 5, 8, '#b8e0ff');
      px(ctx, 44, 29, '#ff6644');
      px(ctx, 38, 17, '#ff6644');
    } else if (cardId === 'torjuminen' || cardId === 'kilpi_isku' || cardId === 'rautamuuri' || cardId === 'kilpipuskuri' || cardId === 'shield_raise' || cardId === 'shield_bash' || cardId === 'iron_fortress') {
      // Heavy riveted shield
      var isFort = (cardId === 'rautamuuri' || cardId === 'iron_fortress');
      var isBash = (cardId === 'kilpi_isku' || cardId === 'shield_bash');
      var isBuf = (cardId === 'kilpipuskuri');
      poly(ctx, [[22, 8], [50, 8], [50, 26], [36, 40], [22, 26]], '#4f555e');
      poly(ctx, [[25, 11], [47, 11], [47, 25], [36, 36], [25, 25]], isFort ? '#333840' : (isBuf ? '#473626' : '#5e3c22'));
      rect(ctx, 34, 11, 4, 24, '#858d99');
      rect(ctx, 25, 19, 22, 4, '#858d99');
      ellipse(ctx, 36, 21, 4, 4, '#c4ccd6');
      if (isBash) {
        line(ctx, 54, 12, 65, 8, '#ffe078', 2);
        line(ctx, 56, 21, 68, 21, '#ffe078', 2);
        line(ctx, 54, 30, 65, 34, '#ffe078', 2);
      } else if (isFort) {
        rect(ctx, 12, 18, 6, 20, '#3a3f47');
        rect(ctx, 54, 18, 6, 20, '#3a3f47');
        rect(ctx, 12, 14, 3, 4, '#7d8899');
        rect(ctx, 57, 14, 3, 4, '#7d8899');
        // Iron thorns spikes
        line(ctx, 20, 14, 13, 11, '#d8e0eb', 1);
        line(ctx, 52, 14, 59, 11, '#d8e0eb', 1);
        line(ctx, 52, 24, 60, 24, '#d8e0eb', 1);
      } else if (isBuf) {
        line(ctx, 53, 11, 61, 21, '#85b8ff', 2);
        line(ctx, 61, 21, 53, 31, '#85b8ff', 2);
        line(ctx, 10, 18, 20, 18, '#a3adb8', 1);
        line(ctx, 12, 24, 20, 24, '#a3adb8', 1);
      }
    } else if (cardId === 'tarkkalaukaus') {
      // Drawn wooden bow + glowing piercing arrow
      line(ctx, 24, 7, 16, 22, '#7d5029', 3);
      line(ctx, 16, 22, 24, 37, '#7d5029', 3);
      line(ctx, 24, 8, 24, 36, '#b8ab93', 1);
      line(ctx, 14, 22, 58, 22, '#c4a678', 2);
      poly(ctx, [[56, 18], [67, 22], [56, 26]], '#dce8f5');
      line(ctx, 42, 22, 66, 22, '#fff7c2', 1);
    } else if (cardId === 'polvilaukaus') {
      // Downward-angled crippling arrow + red snap lines
      line(ctx, 12, 10, 54, 32, '#b08b5c', 2);
      poly(ctx, [[50, 27], [60, 35], [47, 34]], '#d2dce8');
      line(ctx, 10, 7, 16, 13, '#d64538', 2);
      line(ctx, 52, 23, 62, 26, '#d62b2b', 2);
      line(ctx, 44, 36, 56, 38, '#d62b2b', 2);
      px(ctx, 58, 30, '#ff6655');
    } else if (cardId === 'pikasarja') {
      // Three rapid arrows streaking across the frame
      var ys = [12, 22, 32];
      var xs = [10, 16, 8];
      for (var ai = 0; ai < 3; ai++) {
        line(ctx, xs[ai], ys[ai], xs[ai] + 44, ys[ai], '#ba996c', 2);
        poly(ctx, [[xs[ai] + 42, ys[ai] - 3], [xs[ai] + 50, ys[ai]], [xs[ai] + 42, ys[ai] + 3]], '#e2ecf7');
        line(ctx, xs[ai] - 2, ys[ai] - 2, xs[ai] + 4, ys[ai], '#c93c2e', 1);
        line(ctx, xs[ai] - 2, ys[ai] + 2, xs[ai] + 4, ys[ai], '#c93c2e', 1);
      }
    } else if (cardId === 'vetaytymislaukaus') {
      // Retreat motion streaks left + bow shot right
      line(ctx, 8, 14, 24, 14, '#79c287', 2);
      line(ctx, 4, 22, 22, 22, '#a4e6b0', 2);
      line(ctx, 10, 30, 24, 30, '#79c287', 2);
      line(ctx, 34, 9, 28, 22, '#85562d', 3);
      line(ctx, 28, 22, 34, 35, '#85562d', 3);
      line(ctx, 30, 22, 62, 22, '#ccb085', 2);
      poly(ctx, [[60, 18], [68, 22], [60, 26]], '#eef6ff');
    } else if (cardId === 'pisto') {
      // Fast piercing rapier thrust + blood drops
      line(ctx, 8, 26, 22, 24, '#6e4926', 3);
      rect(ctx, 20, 19, 3, 11, '#c99b44');
      poly(ctx, [[23, 22], [65, 19], [23, 27]], '#cdd7e3');
      line(ctx, 24, 23, 64, 19, '#ffffff', 1);
      ellipse(ctx, 56, 20, 4, 4, '#a61414');
      px(ctx, 54, 28, '#d92121');
      px(ctx, 59, 31, '#d92121');
      px(ctx, 51, 33, '#9e1313');
    } else if (cardId === 'syoksy') {
      // Forward armored charge + speed lines bursting right
      line(ctx, 6, 12, 30, 12, '#d4b472', 2);
      line(ctx, 4, 22, 36, 22, '#ffe7a8', 3);
      line(ctx, 8, 32, 28, 32, '#d4b472', 2);
      poly(ctx, [[34, 10], [64, 22], [34, 34], [42, 22]], '#cfd8e3');
      line(ctx, 42, 22, 64, 22, '#ffffff', 2);
    } else if (cardId === 'hiekan_heitto') {
      // Blinding cloud of ochre dungeon grit & dust
      line(ctx, 8, 32, 36, 22, '#8a6d3b', 4);
      line(ctx, 12, 26, 48, 16, '#b89452', 3);
      line(ctx, 16, 30, 52, 28, '#9e7d43', 3);
      for (var si2 = 0; si2 < 42; si2++) {
        var sx = 16 + rng() * 50;
        var sy = 8 + rng() * 28;
        var colS = si2 % 3 === 0 ? '#f0d592' : (si2 % 3 === 1 ? '#c79f56' : '#7a5d2e');
        px(ctx, sx, sy, colS);
      }
    } else if (cardId === 'spear_thrust' || cardId === 'impale_hold') {
      line(ctx, 6, 34, 52, 14, '#593b21', 3);
      poly(ctx, [[48, 12], [66, 8], [54, 20]], '#b8c0cc');
      line(ctx, 50, 14, 65, 9, '#edf3fc', 1);
      if (cardId === 'impale_hold') {
        ellipse(ctx, 58, 14, 5, 5, '#9e1515');
        px(ctx, 56, 22, '#c91c1c');
        px(ctx, 60, 25, '#c91c1c');
      }
    } else if (cardId === 'skull_crack') {
      // Skull + war mace
      ellipse(ctx, 48, 25, 10, 11, '#bfb49b');
      rect(ctx, 43, 32, 10, 5, '#bfb49b');
      rect(ctx, 43, 22, 3, 4, '#0c0806');
      rect(ctx, 50, 22, 3, 4, '#0c0806');
      line(ctx, 12, 38, 38, 14, '#5c3c20', 3);
      ellipse(ctx, 39, 13, 7, 7, '#6b727d');
      line(ctx, 44, 16, 52, 22, '#ffcf54', 2);
    } else if (cardId === 'quick_stab' || cardId === 'hamstring') {
      line(ctx, 16, 32, 30, 24, '#5c3c20', 3);
      poly(ctx, [[28, 22], [58, 12], [33, 27]], '#b8c4d1');
      line(ctx, 30, 23, 57, 12, '#eef5ff', 1);
      line(ctx, 10, 22, 24, 18, '#8fa3b8', 1);
      line(ctx, 8, 28, 22, 24, '#8fa3b8', 1);
      if (cardId === 'hamstring') {
        line(ctx, 42, 24, 58, 34, '#b81d1d', 2);
      }
    } else if (cardId === 'tyonto') {
      // Iron gauntlet shoving forward with concentric wind/force shockwaves!
      ellipse(ctx, 18, 24, 9, 8, '#4a5059');
      ellipse(ctx, 20, 23, 7, 6, '#7d8694');
      rect(ctx, 22, 18, 7, 10, '#a3adb8');
      // Shockwave force arcs bursting right
      line(ctx, 35, 13, 39, 23, '#e8d7a6', 2);
      line(ctx, 39, 23, 35, 33, '#e8d7a6', 2);
      line(ctx, 45, 9, 51, 23, '#c9b482', 2);
      line(ctx, 51, 23, 45, 37, '#c9b482', 2);
      line(ctx, 56, 7, 63, 23, '#8c7a52', 1);
      line(ctx, 63, 23, 56, 39, '#8c7a52', 1);
    } else if (cardId === 'veriuhri' || cardId === 'blood_pact' || cardId === 'soul_drain') {
      var isBlood = (cardId === 'veriuhri' || cardId === 'blood_pact');
      ellipse(ctx, 36, 22, 12, 14, isBlood ? '#8f1111' : '#6c38ad');
      ellipse(ctx, 36, 24, 7, 9, isBlood ? '#d92222' : '#a86bf5');
      ellipse(ctx, 36, 17, 4, 4, '#120a0a');
      for (var bi = 0; bi < 12; bi++) {
        px(ctx, 18 + rng() * 36, 6 + rng() * 30, isBlood ? (bi % 2 === 0 ? '#5cb8ff' : '#ff4444') : '#c69eff');
      }
    } else if (cardId === 'keskittyminen' || cardId === 'focus' || cardId === 'guard') {
      var isFocus = (cardId === 'keskittyminen' || cardId === 'focus');
      ellipse(ctx, 36, 22, 16, 10, isFocus ? '#244e8a' : '#3d3326');
      ellipse(ctx, 36, 22, 9, 8, isFocus ? '#6cb8ff' : '#73624b');
      ellipse(ctx, 36, 22, 4, 6, '#0a0806');
      px(ctx, 35, 20, '#ffffff');
      if (cardId === 'keskittyminen') {
        // Two subtle floating card silhouettes flanking the focused eye
        rect(ctx, 8, 12, 8, 12, '#3a5d94');
        rect(ctx, 9, 13, 6, 10, '#8ec8ff');
        rect(ctx, 56, 12, 8, 12, '#3a5d94');
        rect(ctx, 57, 13, 6, 10, '#8ec8ff');
      }
    } else if (cardId === 'janneviilto') {
      // Low sweeping crimson hamstring slash severing tendons
      rect(ctx, 32, 7, 10, 29, '#3d332c');
      rect(ctx, 34, 9, 6, 25, '#665448');
      line(ctx, 10, 32, 60, 18, '#cfd8e3', 4);
      line(ctx, 12, 31, 59, 18, '#ffffff', 1);
      line(ctx, 14, 24, 58, 28, '#d92626', 3);
      line(ctx, 26, 22, 48, 30, '#ff6e42', 1);
      px(ctx, 42, 31, '#e82525');
      px(ctx, 31, 33, '#e82525');
      px(ctx, 48, 22, '#ff5436');
    } else if (cardId === 'veriloyly') {
      // Frenzy of crisscrossing crimson blade arcs exploding from center
      ellipse(ctx, 36, 22, 16, 13, '#4f0808');
      line(ctx, 10, 34, 62, 10, '#d2dce8', 3);
      line(ctx, 10, 10, 62, 34, '#d2dce8', 3);
      line(ctx, 18, 6, 54, 38, '#e62e2e', 3);
      line(ctx, 18, 38, 54, 6, '#ff6838', 2);
      line(ctx, 12, 33, 60, 11, '#ffffff', 1);
      line(ctx, 12, 11, 60, 33, '#ffffff', 1);
      for (var vli = 0; vli < 10; vli++) px(ctx, 16 + rng() * 40, 6 + rng() * 30, vli % 2 === 0 ? '#ff3838' : '#ffb84d');
    } else if (cardId === 'vastatera') {
      // Iron guard rim deflecting a blow into a razor riposte counter-slash
      poly(ctx, [[12, 11], [32, 11], [32, 26], [22, 36], [12, 26]], '#4f5661');
      poly(ctx, [[15, 14], [29, 14], [29, 25], [22, 32], [15, 25]], '#292e36');
      line(ctx, 24, 34, 60, 9, '#d6e0eb', 4);
      line(ctx, 25, 33, 59, 9, '#ffffff', 1);
      // Counter-riposte golden sparks + blood glint
      line(ctx, 33, 14, 42, 8, '#ffe078', 2);
      line(ctx, 34, 24, 46, 28, '#e02424', 2);
      px(ctx, 52, 19, '#ff3b3b');
      px(ctx, 56, 24, '#ff3b3b');
    } else if (cardId === 'verenjano') {
      // Swirling crimson blood droplets transforming into glowing blue mana sparks
      ellipse(ctx, 24, 24, 9, 11, '#7a0d0d');
      ellipse(ctx, 24, 25, 6, 8, '#c91e1e');
      ellipse(ctx, 22, 22, 2, 3, '#ff7866');
      // Siphoning arc from blood into mana crystal
      line(ctx, 28, 17, 46, 17, '#a83279', 2);
      line(ctx, 30, 26, 46, 24, '#5e56c9', 2);
      poly(ctx, [[52, 9], [62, 22], [52, 35], [42, 22]], '#2c6bd1');
      poly(ctx, [[52, 14], [58, 22], [52, 30], [46, 22]], '#9ed8ff');
      px(ctx, 52, 22, '#ffffff');
      for (var vji = 0; vji < 8; vji++) px(ctx, 26 + rng() * 30, 8 + rng() * 28, vji % 2 === 0 ? '#7ec8ff' : '#ff4d4d');
    } else if (cardId === 'suoja_asento') {
      // Braced iron shield glowing with upward golden reinforcement chevrons
      ellipse(ctx, 36, 22, 18, 15, '#2b2514');
      poly(ctx, [[22, 9], [50, 9], [50, 26], [36, 39], [22, 26]], '#5d6673');
      poly(ctx, [[25, 12], [47, 12], [47, 25], [36, 35], [25, 25]], '#2c333d');
      line(ctx, 30, 24, 36, 17, '#ffe078', 2);
      line(ctx, 36, 17, 42, 24, '#ffe078', 2);
      line(ctx, 30, 30, 36, 23, '#c99b3b', 2);
      line(ctx, 36, 23, 42, 30, '#c99b3b', 2);
    } else if (cardId === 'piikkimurska') {
      // Spiked tower shield slamming forward with dizzying stun stars
      poly(ctx, [[18, 8], [46, 8], [46, 26], [32, 39], [18, 26]], '#4a525e');
      poly(ctx, [[21, 11], [43, 11], [43, 25], [32, 35], [21, 25]], '#272c33');
      // Heavy iron spikes
      poly(ctx, [[45, 11], [59, 13], [45, 17]], '#dbe5f2');
      poly(ctx, [[45, 20], [62, 22], [45, 26]], '#ffffff');
      poly(ctx, [[42, 28], [55, 32], [40, 34]], '#dbe5f2');
      // Golden stun impact burst
      line(ctx, 56, 8, 66, 16, '#ffd24d', 2);
      line(ctx, 64, 8, 56, 16, '#ffd24d', 2);
      px(ctx, 63, 27, '#fff2ad');
    } else if (cardId === 'kilpityonto') {
      // Shield slamming force wave into a cracked stone dungeon wall
      rect(ctx, 54, 4, 14, 34, '#36322e');
      rect(ctx, 56, 6, 10, 8, '#4f4942');
      rect(ctx, 56, 16, 10, 8, '#47423c');
      rect(ctx, 56, 26, 10, 10, '#4f4942');
      line(ctx, 54, 15, 62, 21, '#0c0908', 2);
      line(ctx, 54, 25, 60, 21, '#0c0908', 1);
      // Shield + shockwaves
      poly(ctx, [[10, 10], [32, 10], [32, 26], [21, 37], [10, 26]], '#59616e');
      poly(ctx, [[13, 13], [29, 13], [29, 25], [21, 33], [13, 25]], '#333942');
      line(ctx, 36, 13, 48, 21, '#ffe082', 2);
      line(ctx, 48, 21, 36, 29, '#ffe082', 2);
      line(ctx, 44, 10, 53, 21, '#ff9436', 2);
      line(ctx, 53, 21, 44, 32, '#ff9436', 2);
    } else if (cardId === 'suojavirta') {
      // Steel shield channeling blue mana currents into a glowing gem
      poly(ctx, [[12, 10], [34, 10], [34, 26], [23, 37], [12, 26]], '#4f5866');
      poly(ctx, [[15, 13], [31, 13], [31, 25], [23, 33], [15, 25]], '#273142');
      line(ctx, 32, 18, 46, 18, '#4a96e8', 2);
      line(ctx, 32, 25, 46, 25, '#85d0ff', 2);
      poly(ctx, [[54, 9], [64, 22], [54, 35], [44, 22]], '#2c6bd1');
      poly(ctx, [[54, 14], [60, 22], [54, 30], [48, 22]], '#a8e2ff');
      px(ctx, 54, 22, '#ffffff');
    } else if (cardId === 'valonleimahdus') {
      // Blinding golden-white flash burst radiating from staff tip
      ellipse(ctx, 38, 20, 17, 15, '#594210');
      ellipse(ctx, 38, 20, 11, 10, '#c79c2e');
      line(ctx, 10, 38, 36, 21, '#664324', 3);
      line(ctx, 38, 4, 38, 36, '#fff0a6', 2);
      line(ctx, 20, 20, 58, 20, '#fff0a6', 2);
      line(ctx, 26, 8, 50, 32, '#ffe078', 2);
      line(ctx, 50, 8, 26, 32, '#ffe078', 2);
      ellipse(ctx, 38, 20, 5, 5, '#ffffff');
    } else if (cardId === 'riimupurkaus') {
      // Glowing arcane rune sigil detonating in violet-cyan rays
      ellipse(ctx, 36, 22, 18, 15, '#251a54');
      poly(ctx, [[36, 6], [52, 22], [36, 38], [20, 22]], '#4d73e6');
      poly(ctx, [[36, 11], [47, 22], [36, 33], [25, 22]], '#171938');
      line(ctx, 36, 9, 36, 35, '#9ee4ff', 2);
      line(ctx, 23, 22, 49, 22, '#c89eff', 2);
      ellipse(ctx, 36, 22, 4, 4, '#ffffff');
      for (var rpi = 0; rpi < 12; rpi++) px(ctx, 14 + rng() * 44, 6 + rng() * 32, rpi % 2 === 0 ? '#a8e4ff' : '#d6a6ff');
    } else if (cardId === 'huurreloukku') {
      // Jagged ice crystal jaws snapping shut around frost sigil
      ellipse(ctx, 36, 24, 18, 12, '#102d45');
      poly(ctx, [[14, 10], [28, 26], [22, 34]], '#3d9cd6');
      poly(ctx, [[58, 10], [44, 26], [50, 34]], '#3d9cd6');
      poly(ctx, [[24, 8], [36, 24], [30, 34]], '#8ce2ff');
      poly(ctx, [[48, 8], [36, 24], [42, 34]], '#8ce2ff');
      ellipse(ctx, 36, 23, 5, 5, '#e8fbff');
      for (var hli = 0; hli < 10; hli++) px(ctx, 14 + rng() * 44, 8 + rng() * 26, '#c4f4ff');
    } else if (cardId === 'taikavirtaus') {
      // Swirling arcane cards orbiting a bright blue mana vortex
      ellipse(ctx, 36, 22, 16, 14, '#1b386b');
      ellipse(ctx, 36, 22, 10, 9, '#3978d4');
      ellipse(ctx, 36, 22, 4, 4, '#ccf0ff');
      rect(ctx, 10, 12, 11, 16, '#436cb0');
      rect(ctx, 12, 14, 7, 12, '#9ed8ff');
      rect(ctx, 51, 12, 11, 16, '#436cb0');
      rect(ctx, 53, 14, 7, 12, '#9ed8ff');
      line(ctx, 21, 16, 30, 14, '#8ce0ff', 1);
      line(ctx, 42, 30, 51, 26, '#8ce0ff', 1);
    } else if (cardId === 'vakanuoli') {
      // Pair of jagged barbed arrows dripping crimson blood
      line(ctx, 10, 16, 54, 16, '#a68255', 2);
      poly(ctx, [[50, 12], [63, 16], [50, 20], [53, 16]], '#dce6f2');
      line(ctx, 14, 29, 58, 29, '#a68255', 2);
      poly(ctx, [[54, 25], [67, 29], [54, 33], [57, 29]], '#dce6f2');
      px(ctx, 55, 22, '#d92121');
      px(ctx, 58, 35, '#d92121');
      px(ctx, 61, 20, '#ff4d4d');
      line(ctx, 8, 13, 15, 16, '#bd332a', 1);
      line(ctx, 12, 26, 19, 29, '#bd332a', 1);
    } else if (cardId === 'metsastajan_laukaus') {
      // Crosshair reticle locking onto a glowing golden sniper arrow
      ellipse(ctx, 48, 22, 14, 14, '#244729');
      ellipse(ctx, 48, 22, 11, 11, '#09120b');
      line(ctx, 48, 6, 48, 38, '#73d683', 1);
      line(ctx, 32, 22, 64, 22, '#73d683', 1);
      line(ctx, 8, 22, 54, 22, '#d4b383', 2);
      poly(ctx, [[50, 18], [62, 22], [50, 26]], '#fff5ba');
      ellipse(ctx, 48, 22, 3, 3, '#ff4d38');
    } else if (cardId === 'seinaannaulaus') {
      // Heavy arrow pinning impact straight into a cracked stone wall
      rect(ctx, 52, 4, 16, 34, '#38332e');
      rect(ctx, 54, 6, 12, 8, '#524b43');
      rect(ctx, 54, 16, 12, 8, '#4a443d');
      rect(ctx, 54, 26, 12, 10, '#524b43');
      line(ctx, 10, 21, 55, 21, '#c4a272', 3);
      line(ctx, 12, 20, 54, 20, '#f2deb8', 1);
      poly(ctx, [[48, 17], [58, 21], [48, 25]], '#e6f0fa');
      // Impact cracks & stun sparks
      line(ctx, 52, 21, 61, 12, '#ffe078', 2);
      line(ctx, 52, 21, 61, 30, '#ffe078', 2);
      line(ctx, 52, 21, 46, 12, '#ff9c38', 1);
      line(ctx, 52, 21, 46, 30, '#ff9c38', 1);
    } else if (cardId === 'nopea_veto') {
      // Wind-swept green feathers + glowing mana trail & twin cards
      line(ctx, 8, 14, 34, 14, '#5ec478', 2);
      line(ctx, 6, 22, 42, 22, '#9cf0b0', 2);
      line(ctx, 10, 30, 32, 30, '#5ec478', 2);
      rect(ctx, 36, 10, 12, 18, '#36609e');
      rect(ctx, 38, 12, 8, 14, '#9ed8ff');
      rect(ctx, 50, 14, 12, 18, '#36609e');
      rect(ctx, 52, 16, 8, 14, '#9ed8ff');
      px(ctx, 28, 18, '#c8f5ff');
      px(ctx, 34, 27, '#c8f5ff');
    } else if (cardId === 'kaksoisviilto' || cardId === 'twin_cut') {
      line(ctx, 14, 34, 56, 10, '#c7d1de', 3);
      line(ctx, 14, 10, 56, 34, '#c7d1de', 3);
      line(ctx, 16, 33, 55, 11, '#ffffff', 1);
      line(ctx, 16, 11, 55, 33, '#ffffff', 1);
    } else {
      // viilto, teloitus, strike, blade_slash, execute_cut
      if (cardId === 'teloitus' || cardId === 'execute_cut') {
        ellipse(ctx, 50, 14, 11, 11, '#851616');
      }
      line(ctx, 14, 36, 26, 26, '#5e3d21', 3);
      rect(ctx, 21, 22, 10, 3, '#b88f46');
      line(ctx, 26, 24, 56, 8, '#aeb8c4', 4);
      line(ctx, 27, 23, 56, 8, '#eef4fc', 1);
      if (cardId === 'viilto' || cardId === 'teloitus' || cardId === 'blade_slash' || cardId === 'execute_cut') {
        line(ctx, 22, 12, 58, 30, '#c41818', 2);
        px(ctx, 44, 28, '#e02424');
        px(ctx, 48, 33, '#e02424');
      }
    }

    // Subtle dark frame edge inside art
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    return obj.canvas;
  }

  // ===================== HAND-DRAWN 12x12 PIXEL-ART KEYWORD SYMBOLS =====================
  function drawPixelSprite(rows, palette) {
    var h = rows.length;
    var w = rows[0].length;
    var obj = createCanvas(w, h);
    var ctx = obj.ctx;
    for (var y = 0; y < h; y++) {
      var row = rows[y];
      for (var x = 0; x < w; x++) {
        var ch = row.charAt(x);
        if (ch === '.' || ch === ' ') continue;
        var col = palette[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return obj.canvas;
  }

  var KEYWORD_SPRITES = {
    // Diagonal steel sword blade
    dmg: {
      palette: { '#': '#140d08', W: '#f4f8ff', S: '#9aa6b8', G: '#d9a43d', H: '#7a4b24' },
      rows: [
        '........###.',
        '.......#WW#.',
        '......#WWS#.',
        '.....#WWS#..',
        '....#WWS#...',
        '..##WWS#....',
        '.#GGWS#.....',
        '..#GG#......',
        '.#HHGG#.....',
        '#HH#.#......',
        '#H#.........',
        '.#..........'
      ]
    },
    // Blazing fire flame
    fire: {
      palette: { '#': '#1a0905', R: '#c72612', O: '#ff6e1a', Y: '#ffd540', W: '#fff8c4' },
      rows: [
        '.....##.....',
        '....#RR#....',
        '....#OR#....',
        '...#OOR##...',
        '..#ROYYOR#..',
        '..#OYYWOR#..',
        '.#ROYWYYR#..',
        '.#ROYWWYR#..',
        '.#ROYYWOR#..',
        '..#ROOOR#...',
        '...#RRR#....',
        '....###.....'
      ]
    },
    // Six-point frost crystal
    frost: {
      palette: { '#': '#091826', B: '#2a84c9', C: '#80e2ff', W: '#f0fdff' },
      rows: [
        '.....##.....',
        '....#CC#....',
        '.##.#WW#.##.',
        '#BB##CC##BB#',
        '.#CC#WW#CC#.',
        '..##BWWB##..',
        '..##BWWB##..',
        '.#CC#WW#CC#.',
        '#BB##CC##BB#',
        '.##.#WW#.##.',
        '....#CC#....',
        '.....##.....'
      ]
    },
    // Four-point arcane burst star
    arcane: {
      palette: { '#': '#110a24', P: '#7f4ae6', B: '#54aeff', W: '#f0f9ff' },
      rows: [
        '.....##.....',
        '....#PP#....',
        '....#BP#....',
        '..#.#WB#.#..',
        '.#P##WW##P#.',
        '#PPBWWWWBPP#',
        '#PPBWWWWBPP#',
        '.#P##WW##P#.',
        '..#.#WB#.#..',
        '....#BP#....',
        '....#PP#....',
        '.....##.....'
      ]
    },
    // Cracked shield pierced by bright bolt
    pierce: {
      palette: { '#': '#140d08', D: '#565f6e', L: '#9aa5b5', Y: '#ffe052', W: '#ffffff' },
      rows: [
        '.........##.',
        '..######W##.',
        '.#LLLL#WY#..',
        '.#LDD#WY#D#.',
        '.#LD#WY#DD#.',
        '.#L#WY#DDD#.',
        '.##WY#DDDD#.',
        '.#WY#DDDD#..',
        '#WY##DDD#...',
        '#Y#..#D#....',
        '.#....#.....',
        '............'
      ]
    },
    // Medieval riveted heater shield
    block: {
      palette: { '#': '#120d0a', D: '#3e4e63', L: '#7f9cc2', G: '#e0b348', W: '#dbe9fa' },
      rows: [
        '.##########.',
        '#GGGGGGGGGG#',
        '#GLLGGWWLLG#',
        '#GLLGGWWLLG#',
        '#GGGGGGGGGG#',
        '#GDDGGLLDDG#',
        '.#DDGGLLDD#.',
        '.#DDGGLLDD#.',
        '..#DGGLLD#..',
        '...#GGLG#...',
        '....#GG#....',
        '.....##.....'
      ]
    },
    // Three sharp steel thorns spikes
    thorns: {
      palette: { '#': '#120c08', D: '#5a626e', S: '#b8c4d4', W: '#f2f7ff', R: '#b82626' },
      rows: [
        '.....##.....',
        '....#WS#....',
        '.#..#WS#..#.',
        '#W#.#WS#.#W#',
        '#WS##WS##SW#',
        '#WSD#WS#DSW#',
        '#WSD#WS#DSW#',
        '#DDDDDDDDDD#',
        '#RRRRRRRRRR#',
        '#DDDDDDDDDD#',
        '.##########.',
        '............'
      ]
    },
    // Glossy crimson blood droplet
    bleed: {
      palette: { '#': '#1c0505', D: '#8c1111', R: '#e32424', W: '#ffa69c' },
      rows: [
        '.....##.....',
        '....#RR#....',
        '....#RR#....',
        '...#RWRR#...',
        '..#RWWRRD#..',
        '..#RWRRRD#..',
        '.#RRRRRRDD#.',
        '.#RRRRRRDD#.',
        '.#RRRRDDDD#.',
        '..#RRDDDD#..',
        '...#DDDD#...',
        '....####....'
      ]
    },
    // Red X slash wound scar (distinct from blood drop)
    wound: {
      palette: { '#': '#1c0505', D: '#8c1212', R: '#ed2b2b', P: '#ff9c85' },
      rows: [
        '.##......##.',
        '#PR#....#RP#',
        '#RRD#..#DRR#',
        '.#RRD##DRR#.',
        '..#PRRRRP#..',
        '...#RRRR#...',
        '...#RRRR#...',
        '..#DRRRRD#..',
        '.#DRR##RRD#.',
        '#DRR#..#RRD#',
        '#DD#....#DD#',
        '.##......##.'
      ]
    },
    // Crippled leg/boot with bright fracture crack
    cripple_legs: {
      palette: { '#': '#140d08', B: '#6e4a2c', L: '#a8764a', R: '#e62c2c', Y: '#ffe252' },
      rows: [
        '...#####....',
        '...#LLB#....',
        '...#LLB#.#..',
        '...#LL#RY#..',
        '...#L#RY#...',
        '...##RY#B#..',
        '...#RY#BB#..',
        '..#RY#LLBB#.',
        '..#BBLLLLB#.',
        '..#BBBBBBB#.',
        '..#########.',
        '............'
      ]
    },
    // Snapped/broken sword blade (crippled arms)
    cripple_arms: {
      palette: { '#': '#140d08', S: '#9aa6b8', W: '#eef5ff', R: '#e02424', G: '#c9963b' },
      rows: [
        '........###.',
        '.......#WW#.',
        '......#WWS#.',
        '....##WWS#..',
        '...#RR#S#...',
        '....#RR#....',
        '..##.#RR#...',
        '.#WS#..#....',
        '.#GG#.......',
        '#GG#........',
        '#G#.........',
        '.#..........'
      ]
    },
    // Golden stun star/spiral
    stun: {
      palette: { '#': '#1a1205', O: '#d4821c', Y: '#ffda47', W: '#fff9c7' },
      rows: [
        '...######...',
        '..#YYYYYY#..',
        '.#YY####OY#.',
        '.#Y#.##.#Y#.',
        '#Y#.#WW#.#Y#',
        '#Y#.#WW#.#O#',
        '#O#..##.#O#.',
        '.#O#...#O#..',
        '.#OO###OO#..',
        '..#OOOOO#...',
        '...#####....',
        '............'
      ]
    },
    // Faceted glowing blue mana crystal
    mana: {
      palette: { '#': '#081124', D: '#1d56b8', B: '#4ca6ff', C: '#a8e4ff', W: '#ffffff' },
      rows: [
        '.....##.....',
        '....#CC#....',
        '...#CWWB#...',
        '..#CCWWBB#..',
        '.#CCCWBBBB#.',
        '#CCCBBBBDDD#',
        '#CCCBBBBDDD#',
        '.#CCBBBDDD#.',
        '..#CBBDDD#..',
        '...#BDDD#...',
        '....#DD#....',
        '.....##.....'
      ]
    },
    // Bright crimson RPG heart
    hp: {
      palette: { '#': '#1c0505', D: '#941212', R: '#eb2828', W: '#ffa89e' },
      rows: [
        '............',
        '.###....###.',
        '#RRR#..#RRR#',
        '#RWWR##RRRR#',
        '#RWRRRRRRRD#',
        '#RRRRRRRRDD#',
        '.#RRRRRRDD#.',
        '..#RRRRDD#..',
        '...#RRDD#...',
        '....#DD#....',
        '.....##.....',
        '............'
      ]
    },
    // Parchment card with bright green draw arrow
    draw: {
      palette: { '#': '#140e08', P: '#efe0ba', T: '#bfa578', G: '#42c968', W: '#c2ffcf' },
      rows: [
        '......##....',
        '.####GWWG#..',
        '#PPP#GWWGG#.',
        '#PPT###GG##.',
        '#PPPPP#GG#..',
        '#PPTTT#GG#..',
        '#PPPPP####..',
        '#PPTTT#.....',
        '#PPPPP#.....',
        '#TTTTT#.....',
        '.#####......',
        '............'
      ]
    },
    // Radiant golden sun / magic light
    light: {
      palette: { '#': '#1a1205', O: '#d48b1c', Y: '#ffdf4d', W: '#fffbe0' },
      rows: [
        '.....##.....',
        '.#..#YY#..#.',
        '..#.#OO#.#..',
        '...##YY##...',
        '.###YWWY###.',
        '#YOYWWWWYOY#',
        '#YOYWWWWYOY#',
        '.###YWWY###.',
        '...##YY##...',
        '..#.#OO#.#..',
        '.#..#YY#..#.',
        '.....##.....'
      ]
    },
    // Rightward shove double-chevron >>
    push: {
      palette: { '#': '#140e08', O: '#c97828', Y: '#ffd452', W: '#fff6c4' },
      rows: [
        '............',
        '.##...##....',
        '#WY#.#WY#...',
        '#OWY##OWY#..',
        '.#OWY##OWY#.',
        '..#OWY##OWY#',
        '..#OWY##OWY#',
        '.#OWY##OWY#.',
        '#OWY##OWY#..',
        '#OY#.#OY#...',
        '.##...##....',
        '............'
      ]
    },
    // Forward dash lunge arrow with cyan speed trails
    dash: {
      palette: { '#': '#0e141a', C: '#52c4eb', W: '#ebfaff', Y: '#ffd852' },
      rows: [
        '............',
        '......##....',
        '.....#WY#...',
        '.#####WYY#..',
        '#CCCCWWYYY#.',
        '#WWWWWWYYYY#',
        '#CCCCWWYYY#.',
        '.#####WYY#..',
        '.....#WY#...',
        '......##....',
        '............',
        '............'
      ]
    },
    // Curved backward leap arrow pointing left
    back: {
      palette: { '#': '#0a1a0e', D: '#2c8a47', G: '#6ce38a', W: '#d9ffe3' },
      rows: [
        '............',
        '....##......',
        '...#WG#.....',
        '..#WGG####..',
        '.#WGGGGGGD#.',
        '#WGGG####GD#',
        '.#WGG#..#GD#',
        '..#DG#..#GD#',
        '...##...#DD#',
        '.........##.',
        '............',
        '............'
      ]
    },
    // Stone brick wall with golden impact crack
    wall: {
      palette: { '#': '#120e0b', D: '#575048', L: '#8f8579', Y: '#ffe052', O: '#ff7a24' },
      rows: [
        '############',
        '#LLLL#LLLLL#',
        '#LDD##Y#DDD#',
        '####OY#O####',
        '#LL#Y#Y#LLL#',
        '#DD##Y##DDD#',
        '#####OY#####',
        '#LLLL#Y#LLL#',
        '#DDDD##DDDD#',
        '############',
        '............',
        '............'
      ]
    },
    // Double-headed range arrow <->
    dist: {
      palette: { '#': '#0f1711', D: '#38784b', G: '#7ee098', W: '#e6ffec' },
      rows: [
        '............',
        '............',
        '...#....#...',
        '..#W#..#W#..',
        '.#WG####GW#.',
        '#WGGGGGGGGW#',
        '#DGGGGGGGGD#',
        '.#DG####GD#.',
        '..#D#..#D#..',
        '...#....#...',
        '............',
        '............'
      ]
    },
    // Smith's repair hammer + golden spark
    repair: {
      palette: { '#': '#140d08', H: '#8c5a2b', S: '#9da8b8', W: '#eef5ff', Y: '#ffe252' },
      rows: [
        '..######..#.',
        '.#WWSSSS##Y#',
        '.#SSSSSS#.#.',
        '..###SS#....',
        '....#HH#....',
        '....#HH#....',
        '....#HH#....',
        '....#HH#....',
        '....#HH#....',
        '....#HH#....',
        '.....##.....',
        '............'
      ]
    },
    // Double upward golden power chevrons (+50% boost)
    boost: {
      palette: { '#': '#1a1104', O: '#d47a18', Y: '#ffdc42', W: '#fff9cc' },
      rows: [
        '.....##.....',
        '....#WW#....',
        '...#WYYW#...',
        '..#WYOOYW#..',
        '.#WY#..#YW#.',
        '..##.##.##..',
        '...#WYYW#...',
        '..#WYOOYW#..',
        '.#WY#..#YW#.',
        '#OY#....#YO#',
        '.##......##.',
        '............'
      ]
    }
  };

  Textures.getKeywordIconDataUrl = function (key) {
    if (!Textures.initialized) Textures.init();
    if (Textures._keywordIconUrls[key]) return Textures._keywordIconUrls[key];
    var spec = KEYWORD_SPRITES[key];
    if (!spec) return null;
    var c = drawPixelSprite(spec.rows, spec.palette);
    var url = c.toDataURL('image/png');
    Textures._keywordIconUrls[key] = url;
    return url;
  };

  Textures.getCardArtDataUrl = function (cardId) {
    if (!Textures.initialized) Textures.init();
    var key = cardId || 'strike';
    if (Textures._cardArtUrls[key]) return Textures._cardArtUrls[key];
    var c = generateCardArt(key);
    var url = c.toDataURL('image/png');
    Textures._cardArtUrls[key] = url;
    return url;
  };

  Textures.getIconDataUrl = function (iconName) {
    if (!Textures.initialized) Textures.init();
    var key = iconName || 'whetstone';
    if (Textures._iconDataUrls[key]) return Textures._iconDataUrls[key];
    var canvas = Textures.icons[key];
    if (!canvas) {
      canvas = generateIcon(key);
      Textures.icons[key] = canvas;
    }
    var url = canvas.toDataURL('image/png');
    Textures._iconDataUrls[key] = url;
    return url;
  };

  Textures.getOrcPortraitDataUrl = function () {
    if (!Textures.initialized) Textures.init();
    if (!Textures._orcPortraitDataUrl) {
      var c = generateOrcPortraitCanvas();
      Textures._orcPortraitDataUrl = c.toDataURL('image/png');
    }
    return Textures._orcPortraitDataUrl;
  };

  Textures.getViewmodel = function (kind, opts) {
    if (!Textures.initialized) Textures.init();
    var k = kind || 'bare';
    if (DF.Viewmodels && DF.Viewmodels.get) {
      return DF.Viewmodels.get(k, opts);
    }
    return Textures.viewmodels[k] || Textures.viewmodels.bare;
  };

  // Cached raw RGBA pixel buffer for fast software raycasting
  Textures.getPixels = function (canvas) {
    if (!canvas) return null;
    var cached = Textures._pixelCache.get(canvas);
    if (cached) return cached;
    var ctx = canvas.getContext('2d');
    var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var entry = {
      width: canvas.width,
      height: canvas.height,
      data: img.data
    };
    Textures._pixelCache.set(canvas, entry);
    return entry;
  };

  DF.Textures = Textures;
})(window.DF);
