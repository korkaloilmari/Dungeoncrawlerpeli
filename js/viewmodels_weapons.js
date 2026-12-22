// Realistic 1996 Daggerfall-style 112x112 First-Person Weapon, Shield, Staff, Bow & Torch Viewmodels
// Depends on window.DF.ViewmodelLib (js/viewmodels_hands.js)
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var VM_SIZE = 112;

  var KEYS = [
    'sword',
    'dagger',
    'spear',
    'mace',
    'staff_wood',
    'staff',
    'staff_birch',
    'cleaver',
    'bow',
    'bow_long',
    'shield_wood',
    'shield_iron',
    'torch',
    'bare'
  ];

  // Exact normalized (0..1) anchor coordinates for dynamic raycaster overlays
  var ANCHORS = {
    torch: { x: 50 / VM_SIZE, y: 24 / VM_SIZE },
    staff: { x: 25 / VM_SIZE, y: 16 / VM_SIZE },
    staff_birch: { x: 25 / VM_SIZE, y: 16 / VM_SIZE },
    bare: { x: 56 / VM_SIZE, y: 52 / VM_SIZE }
  };

  // Authentic 1996 VGA dark-fantasy material color ramps (darkest -> brightest)
  var RAMPS = {
    STEEL: ['#151920', '#29313d', '#455060', '#69778a', '#95a4b8', '#c6d3e3', '#eef6ff'],
    DARK_IRON: ['#0f1116', '#20242c', '#353c47', '#4f5764', '#707a88', '#98a3b2', '#cdd7e3'],
    BRASS: ['#22170b', '#473216', '#735325', '#a37b38', '#cfa857', '#f2da8c'],
    SILVER_GOLD: ['#26231c', '#504a3b', '#82785f', '#b5ac8c', '#ddd6b5', '#faf5df'],
    LEATHER: ['#1a100a', '#341f14', '#523220', '#72472f', '#946244'],
    RAWHIDE: ['#261b12', '#4a3724', '#72593d', '#9e825f', '#c9af8a'],
    CRIMSON: ['#220808', '#4c1111', '#7e1a18', '#b02824', '#da4e42'],
    RUST_BLOOD: ['#1e0c0a', '#441711', '#6c2619', '#943a21', '#b6542e'],
    OAK: ['#1c1109', '#362112', '#55361e', '#764c2b', '#9a673d', '#bd8758'],
    DARK_OAK: ['#130b06', '#27170d', '#402715', '#5c3920', '#7b502e', '#9a6b44'],
    ASH: ['#1e1711', '#3b2f23', '#5b4a39', '#7d6851', '#a28a6f', '#c6af94'],
    BIRCH: ['#3a352f', '#6b655b', '#9b9489', '#c5bfb4', '#e2ddd3', '#f6f3eb'],
    YEW_HEART: ['#200e07', '#431f10', '#6c3219', '#944a24', '#bb6736', '#da8951'],
    YEW_SAP: ['#3a2b1d', '#685038', '#987b58', '#c5a880', '#e6d0ac'],
    QUARTZ: ['#292622', '#4f4941', '#777065', '#a1998c', '#c9c2b4', '#ece7db'],
    CRYSTAL_BLUE: ['#071936', '#10386b', '#1b60aa', '#2d93de', '#61c7fa', '#b1ebff', '#f2fdff'],
    CRYSTAL_EMERALD: ['#062420', '#0e4a40', '#187a67', '#2ab294', '#5fe2c0', '#aeffee', '#f0fffc'],
    EMBER: ['#180c09', '#45140a', '#85210c', '#c53e0f', '#ef7217', '#ffba36', '#fff4a6'],
    BURLAP: ['#16100b', '#2c2016', '#483624', '#674f36', '#85694a'],
    CHARRED: ['#0b0908', '#1a1512', '#2c241e', '#43362c', '#5e4b3b'],
    HORN: ['#181512', '#332c24', '#574c3e', '#847662', '#b6a78e', '#dfd3bc'],
    IVORY: ['#383228', '#665c4b', '#968a73', '#c6ba9f', '#ebe2cc']
  };

  var _cache = {};
  var _keySet = {};
  for (var ki = 0; ki < KEYS.length; ki++) {
    _keySet[KEYS[ki]] = true;
  }

  function normalizeKind(kind) {
    if (kind && _keySet[kind]) return kind;
    return 'bare';
  }

  function normalizeOpts(opts) {
    var o = opts || {};
    return {
      raceId: o.raceId || 'ihminen',
      coat: o.coat || 'coat',
      classId: o.classId || 'soturi'
    };
  }

  function makeHandOpts(norm, extra) {
    var ho = {
      raceId: norm.raceId,
      coat: norm.coat,
      classId: norm.classId,
      warmRim: false,
      coolRim: false,
      handScale: 1
    };
    if (extra) {
      if (extra.warmRim !== undefined) ho.warmRim = extra.warmRim;
      if (extra.coolRim !== undefined) ho.coolRim = extra.coolRim;
      if (extra.handScale !== undefined) ho.handScale = extra.handScale;
    }
    return ho;
  }

  function hypot2(a, b) {
    return Math.sqrt(a * a + b * b);
  }

  function hash2D(x, y, seed) {
    var n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function pointInPoly(px, py, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1];
      var xj = pts[j][0], yj = pts[j][1];
      var intersect = ((yi > py) !== (yj > py)) &&
        (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // Scan-convert arbitrary polygon with custom per-pixel shader fn(x, y, nx, ny)
  function fillPolyShaded(L, ctx, pts, shadeFn) {
    var minX = VM_SIZE, maxX = -1, minY = VM_SIZE, maxY = -1;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i][0] < minX) minX = pts[i][0];
      if (pts[i][0] > maxX) maxX = pts[i][0];
      if (pts[i][1] < minY) minY = pts[i][1];
      if (pts[i][1] > maxY) maxY = pts[i][1];
    }
    var x0 = Math.max(0, Math.floor(minX));
    var x1 = Math.min(VM_SIZE - 1, Math.ceil(maxX));
    var y0 = Math.max(0, Math.floor(minY));
    var y1 = Math.min(VM_SIZE - 1, Math.ceil(maxY));
    var invW = 1 / Math.max(1, maxX - minX);
    var invH = 1 / Math.max(1, maxY - minY);

    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        if (pointInPoly(x + 0.5, y + 0.5, pts)) {
          var col = shadeFn(x, y, (x + 0.5 - minX) * invW, (y + 0.5 - minY) * invH);
          if (col) L.px(ctx, x, y, col);
        }
      }
    }
  }

  // Scan-convert tapered perspective quad (p0=TL, p1=TR, p2=BR, p3=BL) with exact (u, v) in 0..1
  function fillQuadShaded(L, ctx, p0, p1, p2, p3, shadeFn) {
    var pts = [p0, p1, p2, p3];
    var minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0], p3[0])));
    var maxX = Math.min(VM_SIZE - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0], p3[0])));
    var minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1], p3[1])));
    var maxY = Math.min(VM_SIZE - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1], p3[1])));

    var m0x = (p0[0] + p1[0]) * 0.5;
    var m0y = (p0[1] + p1[1]) * 0.5;
    var ax = (p3[0] + p2[0]) * 0.5 - m0x;
    var ay = (p3[1] + p2[1]) * 0.5 - m0y;
    var aLen2 = ax * ax + ay * ay || 1;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var cx = x + 0.5;
        var cy = y + 0.5;
        if (!pointInPoly(cx, cy, pts)) continue;

        // Initial longitudinal v projection
        var v = L.clamp(((cx - m0x) * ax + (cy - m0y) * ay) / aLen2, 0, 1);
        var lx = L.lerp(p0[0], p3[0], v);
        var ly = L.lerp(p0[1], p3[1], v);
        var rx = L.lerp(p1[0], p2[0], v);
        var ry = L.lerp(p1[1], p2[1], v);
        var wx = rx - lx;
        var wy = ry - ly;
        var u = L.clamp(((cx - lx) * wx + (cy - ly) * wy) / (wx * wx + wy * wy || 1), 0, 1);

        // One refinement pass for exact perspective bilinear (u, v)
        var tx = L.lerp(p0[0], p1[0], u);
        var ty = L.lerp(p0[1], p1[1], u);
        var bx = L.lerp(p3[0], p2[0], u);
        var by = L.lerp(p3[1], p2[1], u);
        var vx = bx - tx;
        var vy = by - ty;
        v = L.clamp(((cx - tx) * vx + (cy - ty) * vy) / (vx * vx + vy * vy || 1), 0, 1);

        lx = L.lerp(p0[0], p3[0], v);
        ly = L.lerp(p0[1], p3[1], v);
        rx = L.lerp(p1[0], p2[0], v);
        ry = L.lerp(p1[1], p2[1], v);
        wx = rx - lx;
        wy = ry - ly;
        u = L.clamp(((cx - lx) * wx + (cy - ly) * wy) / (wx * wx + wy * wy || 1), 0, 1);

        var col = shadeFn(x, y, u, v);
        if (col) L.px(ctx, x, y, col);
      }
    }
  }

  // Scan-convert triangle with barycentric weights (w0, w1, w2)
  function fillTriShaded(L, ctx, a, b, c, shadeFn) {
    var minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    var maxX = Math.min(VM_SIZE - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    var minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    var maxY = Math.min(VM_SIZE - 1, Math.ceil(Math.max(a[1], b[1], c[1])));

    var denom = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(denom) < 1e-6) return;
    var invD = 1 / denom;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var px = x + 0.5;
        var py = y + 0.5;
        var w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) * invD;
        var w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) * invD;
        var w2 = 1 - w0 - w1;
        if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
          var col = shadeFn(x, y, L.clamp(w0, 0, 1), L.clamp(w1, 0, 1), L.clamp(w2, 0, 1));
          if (col) L.px(ctx, x, y, col);
        }
      }
    }
  }

  // Draw a crisp hammered pixel rivet (2x2 or 3x3)
  function drawRivet(L, ctx, cx, cy, ramp, size) {
    var x = Math.round(cx);
    var y = Math.round(cy);
    var dark = ramp[0];
    var mid = ramp[Math.floor(ramp.length * 0.45)];
    var hi = ramp[ramp.length - 1];
    if (size === 2) {
      L.px(ctx, x, y, hi);
      L.px(ctx, x + 1, y, mid);
      L.px(ctx, x, y + 1, mid);
      L.px(ctx, x + 1, y + 1, dark);
    } else {
      L.px(ctx, x - 1, y - 1, hi);
      L.px(ctx, x, y - 1, ramp[ramp.length - 2]);
      L.px(ctx, x - 1, y, mid);
      L.px(ctx, x, y, mid);
      L.px(ctx, x + 1, y, dark);
      L.px(ctx, x, y + 1, dark);
      L.px(ctx, x + 1, y + 1, dark);
    }
  }

  // Carve an authentic combat nick into a blade edge (clears inner bite + adds dark/bright bevel rim)
  function carveNick(L, ctx, cx, cy, inwardX, inwardY, depth, ramp) {
    var rx = Math.round(cx);
    var ry = Math.round(cy);
    ctx.clearRect(rx, ry, 1, 1);
    if (depth >= 2) {
      ctx.clearRect(Math.round(cx + inwardX * 0.7), Math.round(cy + inwardY * 0.7), 1, 1);
    }
    var ix = Math.round(cx + inwardX * (depth * 0.9 + 0.6));
    var iy = Math.round(cy + inwardY * (depth * 0.9 + 0.6));
    L.px(ctx, ix, iy, ramp[0]);
    L.px(ctx, Math.round(cx - inwardY), Math.round(cy + inwardX), ramp[ramp.length - 1]);
    L.px(ctx, Math.round(cx + inwardY), Math.round(cy - inwardX), ramp[1]);
  }

  // Draw a subtle post-finish translucent glow + dithered sparkle pixels (never triggers dark outline)
  function drawPostGlow(L, ctx, cx, cy, radius, r, g, b, maxAlpha, seed) {
    var x0 = Math.max(0, Math.floor(cx - radius));
    var x1 = Math.min(VM_SIZE - 1, Math.ceil(cx + radius));
    var y0 = Math.max(0, Math.floor(cy - radius));
    var y1 = Math.min(VM_SIZE - 1, Math.ceil(cy + radius));
    var r2 = radius * radius;
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        var dx = x - cx;
        var dy = y - cy;
        var d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        var falloff = 1 - Math.sqrt(d2) / radius;
        var a = falloff * falloff * maxAlpha;
        // Ordered pixel dithering for authentic 1996 feel
        var thresh = L.bayer4(x, y) * 0.35;
        if (a > 0.025 && falloff > thresh) {
          L.px(ctx, x, y, L.rgb(r, g, b, a));
        }
      }
    }
    // Tiny crisp pixel motes around the glow
    var rng = L.makeRng(seed);
    for (var m = 0; m < 4; m++) {
      var ang = rng() * Math.PI * 2;
      var dist = radius * (0.45 + rng() * 0.45);
      var mx = Math.round(cx + Math.cos(ang) * dist);
      var my = Math.round(cy + Math.sin(ang) * dist);
      if (mx >= 1 && mx < VM_SIZE - 1 && my >= 1 && my < VM_SIZE - 1) {
        L.px(ctx, mx, my, L.rgb(Math.min(255, r + 90), Math.min(255, g + 90), Math.min(255, b + 90), 0.72));
      }
    }
  }

  // Helper to draw a textured multi-segment crooked wooden branch/shaft with bark fissures & knots
  function drawGnarledWoodChain(L, ctx, points, radii, woodType, ramp, seed, rimOpts) {
    for (var i = 0; i < points.length - 1; i++) {
      var a = points[i];
      var b = points[i + 1];
      L.drawWoodShaft(ctx, a[0], a[1], b[0], b[1], radii[i], radii[i + 1], woodType, seed + i * 31);
    }
    // Layer bespoke pixel bark grain, deep fissures, knot whorls, and optional arcane/fire rim light
    var rng = L.makeRng(seed + 777);
    for (var s = 0; s < points.length - 1; s++) {
      var pA = points[s];
      var pB = points[s + 1];
      var dx = pB[0] - pA[0];
      var dy = pB[1] - pA[1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var rA = radii[s];
      var rB = radii[s + 1];

      // Longitudinal bark ridge / fissure cracks
      for (var f = 0; f < 3; f++) {
        var lat = (f - 1) * 0.48 + (rng() - 0.5) * 0.22;
        var t0 = rng() * 0.3;
        var t1 = Math.min(1, t0 + 0.35 + rng() * 0.45);
        var steps = Math.ceil((t1 - t0) * len);
        for (var k = 0; k <= steps; k++) {
          var t = L.lerp(t0, t1, k / Math.max(1, steps));
          var r = L.lerp(rA, rB, t);
          var wobble = Math.sin(t * 9 + f * 2.1 + s) * 0.7;
          var fx = pA[0] + dx * t + nx * (lat * r + wobble);
          var fy = pA[1] + dy * t + ny * (lat * r + wobble);
          L.px(ctx, fx, fy, ramp[0]);
          if (lat < 0.25) {
            L.px(ctx, fx - nx * 0.9, fy - ny * 0.9, ramp[Math.min(ramp.length - 2, 3)]);
          }
        }
      }

      // Optional rim light along top/left face near crystal or flame
      if (rimOpts && s <= (rimOpts.maxSeg || 0)) {
        var rimSteps = Math.ceil(len);
        for (var rk = 0; rk <= rimSteps; rk++) {
          var rt = rk / Math.max(1, rimSteps);
          var rr = L.lerp(rA, rB, rt);
          var fade = 1 - rt * 0.75;
          var rx = pA[0] + dx * rt - nx * (rr * 0.72);
          var ry = pA[1] + dy * rt - ny * (rr * 0.72);
          if (L.bayer4(Math.round(rx), Math.round(ry)) < fade * rimOpts.strength) {
            L.px(ctx, rx, ry, rimOpts.color);
          }
        }
      }
    }
  }

  // Helper: draw authentic dark horizontal birch lenticels & peeling papery bark edges
  function drawBirchDetails(L, ctx, points, radii, seed) {
    var rng = L.makeRng(seed);
    for (var s = 0; s < points.length - 1; s++) {
      var pA = points[s];
      var pB = points[s + 1];
      var dx = pB[0] - pA[0];
      var dy = pB[1] - pA[1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var rA = radii[s];
      var rB = radii[s + 1];

      // Horizontal charcoal lenticel striations wrapping the pale cylindrical bark
      var count = Math.max(3, Math.floor(len / 4.5));
      for (var i = 0; i < count; i++) {
        var t = (i + 0.25 + rng() * 0.5) / count;
        var r = L.lerp(rA, rB, t);
        var cx = pA[0] + dx * t;
        var cy = pA[1] + dy * t;
        var u0 = -0.82 + rng() * 0.5;
        var u1 = Math.min(0.86, u0 + 0.45 + rng() * 0.65);
        var steps = Math.max(2, Math.ceil((u1 - u0) * r * 1.4));
        var isThick = rng() < 0.35;
        for (var k = 0; k <= steps; k++) {
          var u = L.lerp(u0, u1, k / steps);
          var bx = cx + nx * (u * r);
          var by = cy + ny * (u * r);
          var col = (k === 0 || k === steps) ? '#5a534a' : (u > 0.25 ? '#1c1815' : '#2e2924');
          L.px(ctx, bx, by, col);
          if (isThick && k > 0 && k < steps) {
            L.px(ctx, bx + dx / len * 0.8, by + dy / len * 0.8, '#3b342d');
          }
        }
        // Occasional curled peeling bark flap showing pale amber inner cambium
        if (rng() < 0.22 && r > 3.5) {
          var side = rng() < 0.5 ? -1 : 1;
          var px0 = cx + nx * (side * r * 0.88);
          var py0 = cy + ny * (side * r * 0.88);
          L.px(ctx, px0, py0, '#b58452');
          L.px(ctx, px0 + nx * side, py0 + ny * side, '#f4efe4');
          L.px(ctx, px0 + nx * side + dx / len, py0 + ny * side + dy / len, '#d4cdc0');
        }
      }
    }
  }

  // Helper: draw faceted arcane crystal (6+ crystalline triangles with specular edges & core glow)
  function drawArcaneCrystal(L, ctx, cx, cy, ramp, isEmerald) {
    var top = [cx, cy - 11];
    var ul = [cx - 6.5, cy - 3.5];
    var ur = [cx + 6.5, cy - 2.5];
    var mid = [cx - 0.8, cy - 1];
    var ll = [cx - 5.2, cy + 5.2];
    var lr = [cx + 5.5, cy + 5.8];
    var bot = [cx + 0.5, cy + 9.2];

    // Secondary side shard for emerald birch staff
    if (isEmerald) {
      fillTriShaded(L, ctx, [cx - 9, cy - 4], [cx - 5, cy - 2], [cx - 4.5, cy + 5], function (x, y, w0, w1) {
        return L.pickRamp(ramp, 0.45 + w0 * 0.42 + w1 * 0.1, x, y);
      });
      fillTriShaded(L, ctx, [cx - 9, cy - 4], [cx - 4.5, cy + 5], [cx - 7.5, cy + 4.5], function (x, y, w0) {
        return L.pickRamp(ramp, 0.25 + w0 * 0.35, x, y);
      });
    }

    // Upper-left primary lit facet (brightest!)
    fillTriShaded(L, ctx, top, mid, ul, function (x, y, w0, w1) {
      var t = 0.62 + w0 * 0.28 + w1 * 0.12;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });
    // Upper-right mid facet
    fillTriShaded(L, ctx, top, ur, mid, function (x, y, w0, w1, w2) {
      var t = 0.34 + w0 * 0.25 + w2 * 0.24;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });
    // Center-left glowing core facet
    fillTriShaded(L, ctx, ul, mid, ll, function (x, y, w0, w1) {
      var t = 0.46 + w0 * 0.26 + w1 * 0.26;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });
    // Center-right shadowed jewel facet
    fillTriShaded(L, ctx, mid, ur, lr, function (x, y, w0, w1, w2) {
      var t = 0.16 + w0 * 0.28 + w1 * 0.12;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });
    // Lower-left bevel
    fillTriShaded(L, ctx, ll, mid, bot, function (x, y, w0, w1) {
      var t = 0.22 + w1 * 0.35 + w0 * 0.1;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });
    // Lower-right deep jewel shadow
    fillTriShaded(L, ctx, mid, lr, bot, function (x, y, w0) {
      var t = 0.05 + w0 * 0.24;
      return L.pickRamp(ramp, L.clamp(t, 0, 1), x, y);
    });

    // Crisp specular crystal edges & pure-white internal core glints
    L.line(ctx, top[0], top[1] + 1, mid[0], mid[1], ramp[ramp.length - 1], 1);
    L.line(ctx, ul[0] + 1, ul[1], mid[0], mid[1], ramp[ramp.length - 2], 1);
    L.px(ctx, cx, cy - 9, '#ffffff');
    L.px(ctx, cx - 1, cy - 7, '#ffffff');
    L.px(ctx, cx - 2, cy - 4, '#ffffff');
    L.px(ctx, cx - 1, cy - 2, '#ffffff');
    L.px(ctx, cx + 1, cy - 5, ramp[ramp.length - 1]);
    L.px(ctx, cx - 4, cy - 2, ramp[ramp.length - 1]);
  }

  // =========================================================================
  // 1. SWORD (Rautamiekka) — Medieval Arming Sword in First-Person Perspective
  // =========================================================================
  function drawSword(L, ctx, handOpts) {
    // Wheel pommel at (84, 92)
    L.shadedSphere(ctx, 84, 92, 7.2, 6.4, RAMPS.STEEL, 76, 84, { dither: true });
    // Chamfered octagonal pommel rim facets
    L.line(ctx, 78, 89, 82, 86, RAMPS.STEEL[5], 1);
    L.line(ctx, 82, 86, 88, 88, RAMPS.STEEL[4], 1);
    L.line(ctx, 89, 95, 84, 98, RAMPS.STEEL[0], 1);
    // Raised circular tarnished brass peen cap at pommel center
    L.shadedSphere(ctx, 84.5, 92.5, 3.1, 2.8, RAMPS.BRASS, 81, 89, {});
    L.px(ctx, 83, 91, RAMPS.BRASS[5]);

    // Spiral leather-cord wrapped hilt inside fist
    L.drawLeatherGrip(ctx, 64, 66, 80, 86, 5.2, 'spiral');
    // Subtle cord ridge highlights along upper-left edge of grip
    for (var gi = 0; gi < 5; gi++) {
      var gt = gi / 4;
      var gx = L.lerp(66, 77, gt);
      var gy = L.lerp(69, 83, gt);
      L.line(ctx, gx - 3, gy + 2, gx + 2, gy - 2, RAMPS.LEATHER[0], 1);
      L.px(ctx, gx - 2, gy + 1, RAMPS.LEATHER[4]);
    }

    // Forged tapered double-edged steel blade: tip (12, 6) -> ricasso (65, 67)
    // Axis (-53, -61), unit normal to upper-right = (+0.755, -0.656), down-left = (-0.755, +0.656)
    var tip = [12, 6];
    var shL = [17, 17]; // shoulder near tip (left cutting edge)
    var shR = [24, 11]; // shoulder near tip (right cutting edge)
    var ricL = [58, 72];
    var ricR = [71, 61];

    // Main blade body quad (shL, shR -> ricR, ricL) with true diamond cross-section & recessed fuller
    fillQuadShaded(L, ctx, shL, shR, ricR, ricL, function (x, y, u, v) {
      var t;
      var n = (hash2D(x, y, 101) - 0.5) * 0.05;
      // Diamond bevel contrast across central spine (u = 0.5)
      if (u < 0.5) {
        // Sunlit/torchlit left cutting bevel
        t = 0.72 + (0.5 - u) * 0.42 - v * 0.14;
        if (u < 0.11) t = 0.94 - v * 0.08; // Razor gleaming white-steel edge
      } else {
        // Shadowed gunmetal right bevel
        t = 0.44 - (u - 0.5) * 0.48 - v * 0.12;
        if (u > 0.89) t = 0.52 - v * 0.1; // Catchlight on rear edge
      }

      // Crisp recessed dark fuller (blood groove) running 2/3 of blade (v: 0.14..0.94)
      if (v > 0.14 && v < 0.94 && u > 0.40 && u < 0.61) {
        var fDist = Math.abs(u - 0.505) / 0.105;
        var endFade = Math.min(1, (v - 0.14) * 14, (0.94 - v) * 14);
        if (u < 0.52) {
          // Deep recessed shadow wall of fuller
          t = L.lerp(t, 0.08 + fDist * 0.14, endFade);
        } else {
          // Subtle lit metallic lip on right rim of fuller
          t = L.lerp(t, 0.76 - fDist * 0.22, endFade);
        }
      }

      // Authentic perpendicular honing micro-scratches
      var scratch = hash2D(Math.floor(v * 55), 3, 109);
      if (scratch > 0.91 && u > 0.1 && u < 0.46) {
        t += 0.14;
      } else if (scratch < 0.07 && u > 0.55 && u < 0.88) {
        t -= 0.10;
      }

      // Subtle forged dark patina right at the ricasso
      if (v > 0.86) t -= (v - 0.86) * 0.85;

      return L.pickRamp(RAMPS.STEEL, L.clamp(t + n, 0, 1), x, y);
    });

    // Tapered diamond needle point (tip -> shL, midTip -> shR)
    var midSh = [(shL[0] + shR[0]) * 0.5, (shL[1] + shR[1]) * 0.5];
    fillTriShaded(L, ctx, tip, shL, midSh, function (x, y, w0, w1) {
      var t = 0.76 + w0 * 0.22 + w1 * 0.08;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, tip, midSh, shR, function (x, y, w0, w1) {
      var t = 0.26 + w0 * 0.28 + w1 * 0.16;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });

    // Crisp specular spine & razor tip glints
    L.line(ctx, tip[0], tip[1], midSh[0], midSh[1], RAMPS.STEEL[6], 1);
    L.px(ctx, tip[0], tip[1], '#ffffff');
    L.px(ctx, tip[0] + 1, tip[1] + 1, '#ffffff');

    // 3 tiny authentic combat nicks along the left cutting edge
    carveNick(L, ctx, 27, 30, 0.75, -0.66, 1, RAMPS.STEEL);
    carveNick(L, ctx, 39, 46, 0.75, -0.66, 2, RAMPS.STEEL);
    carveNick(L, ctx, 50, 61, 0.75, -0.66, 1, RAMPS.STEEL);

    // Sculpted forged steel & tarnished-brass cruciform crossguard: (46, 79) -> (82, 51)
    var cgPts = [
      [44, 78], [47, 74], [61, 63], [77, 50], [82, 49],
      [84, 53], [80, 56], [66, 67], [51, 79], [47, 81]
    ];
    fillPolyShaded(L, ctx, cgPts, function (x, y, nx, ny) {
      // Chamfered steel guard with upper-left bevel bright and underside shadowed
      var distFromCenter = Math.abs((x - 64) * 0.62 + (y - 65) * 0.78);
      var ridge = 1 - L.clamp(distFromCenter / 4.2, 0, 1);
      var light = 0.68 - ny * 0.36 - nx * 0.18 + ridge * 0.24;
      // Tarnished brass inlay band along central spine of crossguard
      if (distFromCenter < 1.35) {
        return L.pickRamp(RAMPS.BRASS, L.clamp(light + 0.08, 0, 1), x, y);
      }
      return L.pickRamp(RAMPS.STEEL, L.clamp(light, 0, 1), x, y);
    });
    // Flared octagonal quillon end caps
    L.shadedSphere(ctx, 46, 79, 3.4, 3.2, RAMPS.BRASS, 43, 76, {});
    L.shadedSphere(ctx, 82, 51, 3.4, 3.2, RAMPS.BRASS, 79, 48, {});

    // Shield-shaped central langet overlapping the ricasso
    var langetPts = [
      [56, 61], [63, 55], [69, 62], [64, 68], [58, 67]
    ];
    fillPolyShaded(L, ctx, langetPts, function (x, y, nx, ny) {
      var t = 0.72 - nx * 0.38 - ny * 0.25;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0.1, 0.95), x, y);
    });
    L.line(ctx, 56, 61, 63, 55, RAMPS.STEEL[6], 1);
    drawRivet(L, ctx, 62, 62, RAMPS.BRASS, 2);
  }

  // =========================================================================
  // 2. DAGGER (Tikari) — Compact Medieval Steel Dirk / Stiletto
  // =========================================================================
  function drawDagger(L, ctx, handOpts) {
    // Sculpted teardrop aged-brass pommel
    var pomPts = [[78, 84], [83, 87], [84, 93], [79, 93], [76, 89]];
    fillPolyShaded(L, ctx, pomPts, function (x, y, nx, ny) {
      var t = 0.82 - nx * 0.48 - ny * 0.32;
      return L.pickRamp(RAMPS.BRASS, L.clamp(t, 0.08, 0.96), x, y);
    });
    L.px(ctx, 79, 86, RAMPS.BRASS[5]);

    // Wire-ribbed dark leather grip inside fist
    L.drawLeatherGrip(ctx, 64, 68, 78, 85, 4.4, 'ribbed');
    // Fine twisted brass wire wraps catching single-pixel glints
    for (var wi = 0; wi < 5; wi++) {
      var wt = wi / 4;
      var wx = L.lerp(65, 76, wt);
      var wy = L.lerp(70, 83, wt);
      L.line(ctx, wx - 3, wy + 2, wx + 2, wy - 2, RAMPS.BRASS[2], 1);
      L.px(ctx, wx - 2, wy + 1, RAMPS.BRASS[5]);
      L.px(ctx, wx - 1, wy, RAMPS.BRASS[4]);
    }

    // Compact lethal stiletto/dirk blade: needle tip (24, 22) -> ricasso (65, 68)
    var tip = [24, 22];
    var ricL = [59, 71];
    var ricR = [69, 62];
    var ricM = [64, 66.5];

    // Left bright diamond facet (tip -> ricL -> ricM)
    fillTriShaded(L, ctx, tip, ricL, ricM, function (x, y, w0, w1, w2) {
      var v = 1 - w0; // 0 at tip, 1 at ricasso
      var n = (hash2D(x, y, 202) - 0.5) * 0.06;
      var t = 0.68 + w0 * 0.22 + w1 * 0.16 - v * 0.18;
      // Razor gleaming outer cutting edge
      if (w2 < 0.16) t = 0.94 - v * 0.12;
      // Tarnished pitting & tiny rust flecks near ricasso
      if (v > 0.68) {
        var pit = hash2D(x, y, 211);
        if (pit > 0.83) return L.pickRamp(RAMPS.RUST_BLOOD, 0.35 + (pit - 0.83) * 2.5, x, y);
        if (pit < 0.14) t -= 0.25;
      }
      return L.pickRamp(RAMPS.STEEL, L.clamp(t + n, 0, 1), x, y);
    });

    // Right steeply shadowed diamond facet (tip -> ricM -> ricR)
    fillTriShaded(L, ctx, tip, ricM, ricR, function (x, y, w0, w1, w2) {
      var v = 1 - w0;
      var n = (hash2D(x, y, 205) - 0.5) * 0.05;
      var t = 0.14 + w0 * 0.18 + w1 * 0.18 - v * 0.08;
      // Faint back-edge bounce highlight
      if (w1 < 0.14) t += 0.22;
      if (v > 0.70) {
        var pit = hash2D(x, y, 219);
        if (pit > 0.86) return L.pickRamp(RAMPS.RUST_BLOOD, 0.22, x, y);
        if (pit < 0.15) t -= 0.12;
      }
      return L.pickRamp(RAMPS.STEEL, L.clamp(t + n, 0, 1), x, y);
    });

    // Razor central spine highlight & needle tip
    L.line(ctx, tip[0], tip[1], ricM[0] - 2, ricM[1] - 2, RAMPS.STEEL[6], 1);
    L.px(ctx, tip[0], tip[1], '#ffffff');
    L.px(ctx, tip[0] + 1, tip[1] + 1, '#ffffff');
    // One tiny combat nick on edge
    carveNick(L, ctx, 41, 45, 0.74, -0.67, 1, RAMPS.STEEL);

    // Curved aged-brass quillon guard sweeping slightly forward with finials
    var qPts = [
      [51, 71], [55, 69], [64, 65], [73, 56], [75, 52],
      [78, 55], [75, 60], [66, 69], [57, 74], [53, 75]
    ];
    fillPolyShaded(L, ctx, qPts, function (x, y, nx, ny) {
      var t = 0.76 - nx * 0.35 - ny * 0.35;
      var patina = hash2D(x, y, 233) < 0.12 ? -0.18 : 0;
      return L.pickRamp(RAMPS.BRASS, L.clamp(t + patina, 0.08, 0.96), x, y);
    });
    // Tiny brass spherical quillon finials
    L.shadedSphere(ctx, 51.5, 73, 2.3, 2.3, RAMPS.BRASS, 50, 71, {});
    L.shadedSphere(ctx, 76, 53.5, 2.3, 2.3, RAMPS.BRASS, 74, 52, {});
    // Dark stamped ecusson at guard center
    L.px(ctx, 64, 67, RAMPS.BRASS[0]);
    L.px(ctx, 65, 66, RAMPS.BRASS[5]);
  }

  // =========================================================================
  // 3. CLEAVER (Örkin Terä) — Brutal Hand-Forged Orcish War-Cleaver
  // =========================================================================
  function drawCleaver(L, ctx, handOpts) {
    // Heavy iron tang + jagged butt ring
    L.shadedCapsule(ctx, 53, 58, 82, 93, 4.8, 5.2, RAMPS.DARK_IRON, -2.3, {});
    L.drawLeatherGrip(ctx, 58, 64, 79, 89, 5.4, 'rough');
    // Crude jagged iron butt pommel peeking below hand
    L.shadedSphere(ctx, 83, 94, 5.4, 4.6, RAMPS.DARK_IRON, 79, 90, {});
    L.px(ctx, 83, 94, '#0c0d10');

    // Massive asymmetric hand-forged black-iron chopping slab
    // Spine: (58, 53) -> (35, 11) -> hooked tip (9, 13) -> wide curved belly (11, 33) -> (27, 54) -> heel (48, 63) -> (55, 59)
    var bladePts = [
      [9, 13], [19, 10], [35, 11], [47, 30], [58, 53],
      [54, 60], [46, 63], [33, 58], [21, 47], [12, 34], [8, 22]
    ];

    // Weight hole center near thick spine
    var holeX = 33.5, holeY = 24.5, holeR = 4.3;

    // Cutting edge polyline segments for bevel distance computation
    var edgeSegs = [
      [[9, 13], [8, 22]],
      [[8, 22], [12, 34]],
      [[12, 34], [21, 47]],
      [[21, 47], [33, 58]],
      [[33, 58], [46, 63]]
    ];

    function distToCuttingEdge(px, py) {
      var best = 999;
      for (var i = 0; i < edgeSegs.length; i++) {
        var a = edgeSegs[i][0], b = edgeSegs[i][1];
        var abx = b[0] - a[0], aby = b[1] - a[1];
        var t = L.clamp(((px - a[0]) * abx + (py - a[1]) * aby) / (abx * abx + aby * aby || 1), 0, 1);
        var dx = px - (a[0] + abx * t);
        var dy = py - (a[1] + aby * t);
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) best = d;
      }
      return best;
    }

    // Distance to thick spine edge (19,10)->(35,11)->(58,53)
    function distToSpine(px, py) {
      var ax = 35, ay = 11, bx = 58, by = 53;
      var abx = bx - ax, aby = by - ay;
      var t = L.clamp(((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby), 0, 1);
      var dx = px - (ax + abx * t);
      var dy = py - (ay + aby * t);
      return Math.sqrt(dx * dx + dy * dy);
    }

    fillPolyShaded(L, ctx, bladePts, function (x, y, nx, ny) {
      // Punched crude iron weight hole
      var hdx = x - holeX;
      var hdy = y - holeY;
      var hd = Math.sqrt(hdx * hdx + hdy * hdy);
      if (hd < holeR - 1.1) return null; // Transparent punched hole!
      if (hd < holeR + 0.9) {
        // Thick punched hole inner rim catching light on bottom-right, dark top-left
        var rimLight = (hdx * 0.65 + hdy * 0.75) / (hd || 1);
        return L.pickRamp(RAMPS.DARK_IRON, L.clamp(0.45 + rimLight * 0.42, 0.05, 0.92), x, y);
      }

      var eDist = distToCuttingEdge(x, y);
      var sDist = distToSpine(x, y);

      // Hammer-forged dimple noise (multi-scale pitting)
      var pit1 = hash2D(Math.floor(x / 2), Math.floor(y / 2), 307);
      var pit2 = hash2D(x, y, 313);
      var dimple = (pit1 - 0.5) * 0.24 + (pit2 - 0.5) * 0.1;

      // Thick forged dark iron spine chamfer
      if (sDist < 3.2) {
        var spT = 0.22 + (3.2 - sDist) * 0.09 - ny * 0.12 + dimple * 0.4;
        return L.pickRamp(RAMPS.DARK_IRON, L.clamp(spT, 0.05, 0.55), x, y);
      }

      // Dried crimson blood & rust splatters along cutting belly & forged flats
      var bloodNoise = hash2D(Math.floor(x / 3), Math.floor(y / 3), 331) * 0.65 + pit2 * 0.35;
      var inBloodZone1 = (x > 10 && x < 28 && y > 16 && y < 38 && eDist < 14);
      var inBloodZone2 = (x > 22 && x < 44 && y > 40 && y < 60 && eDist < 12);
      if ((inBloodZone1 && bloodNoise > 0.52) || (inBloodZone2 && bloodNoise > 0.56)) {
        var bRamp = bloodNoise > 0.74 ? RAMPS.CRIMSON : RAMPS.RUST_BLOOD;
        var bt = 0.30 + (1 - Math.min(1, eDist / 14)) * 0.42 + (pit2 - 0.5) * 0.18;
        return L.pickRamp(bRamp, L.clamp(bt, 0.1, 0.88), x, y);
      }

      // Wide irregular hand-ground honed bevel along the cutting belly
      var grindWidth = 9.5 + Math.sin(x * 0.25 + y * 0.19) * 2.2;
      if (eDist < grindWidth) {
        var uBevel = 1 - eDist / grindWidth; // 1 at razor edge, 0 at grind line
        // Coarse grindstone striations perpendicular to edge
        var stria = (hash2D(Math.floor((x + y) * 0.9), 5, 349) - 0.5) * 0.16;
        var btSteel = 0.42 + uBevel * 0.46 + stria - ny * 0.08;
        if (eDist < 1.6) btSteel = 0.92 + stria * 0.3; // Harsh bright honed edge glint
        return L.pickRamp(RAMPS.STEEL, L.clamp(btSteel, 0.15, 0.98), x, y);
      }

      // Hammered black-iron slab flat
      var ironT = 0.36 - nx * 0.18 - ny * 0.16 + dimple;
      // Rust flecks in deep hammer pits
      if (pit1 < 0.14 && pit2 > 0.58) {
        return L.pickRamp(RAMPS.RUST_BLOOD, 0.26, x, y);
      }
      return L.pickRamp(RAMPS.DARK_IRON, L.clamp(ironT, 0.06, 0.62), x, y);
    });

    // Carve 3 deep brutal triangular combat notches into the chopping belly!
    var notches = [
      [10, 26, 0.92, -0.25, 3],
      [18, 43, 0.75, -0.66, 3],
      [34, 57, 0.52, -0.85, 2]
    ];
    for (var ni = 0; ni < notches.length; ni++) {
      var nc = notches[ni];
      carveNick(L, ctx, nc[0], nc[1], nc[2], nc[3], nc[4], RAMPS.STEEL);
      ctx.clearRect(Math.round(nc[0] - nc[2] * 0.5), Math.round(nc[1] - nc[3] * 0.5), 2, 2);
      // Dark dried blood crusted around notch bite
      L.px(ctx, nc[0] + nc[2] * 2.8, nc[1] + nc[3] * 2.8, RAMPS.CRIMSON[1]);
      L.px(ctx, nc[0] + nc[2] * 3.4, nc[1] + nc[3] * 2.2, RAMPS.CRIMSON[2]);
    }

    // Heavy rawhide & jagged bone-splint cross-lashing at blade heel / tang junction
    var lashPts = [[47, 63], [57, 51], [65, 61], [54, 71]];
    fillPolyShaded(L, ctx, lashPts, function (x, y, nx, ny) {
      var stripe = Math.sin((x - y) * 1.15);
      var t = 0.52 - nx * 0.25 - ny * 0.22 + (stripe > 0 ? 0.18 : -0.15);
      return L.pickRamp(RAMPS.RAWHIDE, L.clamp(t, 0.1, 0.92), x, y);
    });
    // Crossed rawhide leather thongs & protruding iron tang rivets
    L.line(ctx, 49, 61, 61, 56, RAMPS.RAWHIDE[0], 1);
    L.line(ctx, 51, 65, 63, 60, RAMPS.RAWHIDE[0], 1);
    L.line(ctx, 53, 55, 58, 67, RAMPS.IVORY[3], 2); // Bone splint wedge
    L.line(ctx, 53, 55, 57, 66, RAMPS.IVORY[4], 1);
    drawRivet(L, ctx, 52, 57, RAMPS.DARK_IRON, 3);
    drawRivet(L, ctx, 60, 65, RAMPS.DARK_IRON, 3);
  }

  // =========================================================================
  // 4. SPEAR (Keihäs) — Long Ash War-Spear with Leaf-Shaped Ribbed Steel Head
  // =========================================================================
  function drawSpear(L, ctx, handOpts) {
    // Long ash polearm shaft receding steeply in perspective from bottom-right (96, 111) to socket (28, 28)
    L.drawWoodShaft(ctx, 28, 28, 96, 111, 3.8, 6.2, 'ash', 404);
    // Extra ash grain lines & organic knot whorl on mid-shaft
    L.line(ctx, 43, 46, 59, 66, RAMPS.ASH[1], 1);
    L.line(ctx, 45, 45, 62, 66, RAMPS.ASH[4], 1);
    L.ellipse(ctx, 53, 58, 2.2, 1.5, RAMPS.ASH[0]);
    L.px(ctx, 52, 57, RAMPS.ASH[3]);

    // Stitched leather handgrip wrapped around gripping section
    L.drawLeatherGrip(ctx, 64, 72, 81, 93, 5.5, 'spiral');

    // Worn crimson/brown leather wind-tassel tied below socket, hanging downward under gravity
    var tasselStrands = [
      [[34, 37], [30, 46], [26, 53]],
      [[35, 38], [33, 48], [31, 56]],
      [[36, 38], [36, 47], [37, 54]],
      [[33, 36], [27, 43], [22, 48]]
    ];
    for (var ts = 0; ts < tasselStrands.length; ts++) {
      var st = tasselStrands[ts];
      var colDark = ts === 3 ? RAMPS.LEATHER[1] : RAMPS.CRIMSON[1];
      var colMid = ts === 3 ? RAMPS.LEATHER[3] : RAMPS.CRIMSON[3];
      var colHi = ts === 3 ? RAMPS.LEATHER[4] : RAMPS.CRIMSON[4];
      L.line(ctx, st[0][0], st[0][1], st[1][0], st[1][1], colDark, 2);
      L.line(ctx, st[1][0], st[1][1], st[2][0], st[2][1], colDark, 1);
      L.line(ctx, st[0][0] - 0.5, st[0][1], st[1][0] - 0.5, st[1][1], colMid, 1);
      L.px(ctx, st[0][0], st[0][1] + 2, colHi);
    }

    // Forged iron tapered socket from (20, 19) down to (36, 38)
    L.shadedCapsule(ctx, 21, 20, 36, 38, 3.6, 4.7, RAMPS.STEEL, -2.35, { dither: true });
    // Twin forged reinforcement bands + rawhide cord tie below socket
    L.drawRivetedBand(ctx, 25, 25, 29, 30, 4.6, 'iron');
    L.drawRivetedBand(ctx, 32, 33, 36, 38, 5.0, 'iron');
    // Rawhide cord collar holding tassel
    L.line(ctx, 31, 39, 38, 33, RAMPS.RAWHIDE[2], 2);
    L.line(ctx, 32, 38, 38, 33, RAMPS.RAWHIDE[4], 1);
    // Twin hammered steel rivets on socket
    drawRivet(L, ctx, 27, 28, RAMPS.STEEL, 2);
    drawRivet(L, ctx, 31, 33, RAMPS.STEEL, 2);

    // Keen leaf-shaped ribbed steel spearhead extending to razor tip (5, 4)
    var spTip = [5, 4];
    var spBase = [23, 22];
    var spMid = [14, 13];
    var wingL = [9, 19];   // Lower-left cutting belly (lit!)
    var wingR = [19, 8];   // Upper-right cutting belly (shadowed)
    var heelL = [17, 23];
    var heelR = [24, 16];

    // Left sunlit leaf blade (upper tip + lower belly)
    fillTriShaded(L, ctx, spTip, wingL, spMid, function (x, y, w0, w1, w2) {
      var t = 0.72 + w0 * 0.24 + w1 * 0.14;
      if (w2 < 0.18) t = 0.95; // Razor honed outer edge
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, wingL, heelL, spBase, function (x, y, w0, w1, w2) {
      var t = 0.62 + w0 * 0.22 - w2 * 0.18;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, wingL, spBase, spMid, function (x, y, w0, w1, w2) {
      // Subtle forged fuller hollow beside the midrib
      var t = 0.56 + w0 * 0.25 + w2 * 0.12 - w1 * 0.15;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });

    // Right shadowed leaf blade
    fillTriShaded(L, ctx, spTip, spMid, wingR, function (x, y, w0, w1, w2) {
      var t = 0.22 + w0 * 0.22 + w1 * 0.22 + (w1 < 0.15 ? 0.18 : 0);
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, spMid, spBase, wingR, function (x, y, w0, w1, w2) {
      var t = 0.16 + w0 * 0.24 + w2 * 0.12;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, wingR, spBase, heelR, function (x, y, w0, w1) {
      var t = 0.14 + w0 * 0.22 - w1 * 0.08;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });

    // Prominent raised central steel midrib catching bright specular line
    L.line(ctx, spTip[0] + 1, spTip[1] + 1, spBase[0] - 1, spBase[1] - 1, RAMPS.STEEL[6], 1);
    L.line(ctx, spTip[0] + 2, spTip[1] + 1, spBase[0], spBase[1] - 1, RAMPS.STEEL[1], 1);
    L.px(ctx, spTip[0], spTip[1], '#ffffff');
    L.px(ctx, spTip[0] + 1, spTip[1] + 1, '#ffffff');
  }

  // =========================================================================
  // 5. MACE (Nuija) — Heavy 6-Flanged Gothic War-Mace
  // =========================================================================
  function drawMace(L, ctx, handOpts) {
    // Iron-reinforced dark oak shaft from (36, 36) down to (92, 110)
    L.drawWoodShaft(ctx, 36, 36, 92, 110, 4.4, 5.8, 'dark_oak', 505);
    L.drawLeatherGrip(ctx, 61, 70, 79, 93, 5.6, 'ribbed');

    // Steel langets (narrow riveted reinforcement straps running down upper neck)
    L.line(ctx, 37, 41, 53, 63, RAMPS.DARK_IRON[1], 2);
    L.line(ctx, 37, 41, 53, 63, RAMPS.STEEL[4], 1);
    L.line(ctx, 43, 37, 59, 59, RAMPS.DARK_IRON[0], 2);
    L.line(ctx, 42, 37, 58, 59, RAMPS.STEEL[2], 1);
    drawRivet(L, ctx, 44, 50, RAMPS.STEEL, 2);
    drawRivet(L, ctx, 50, 58, RAMPS.STEEL, 2);

    // Riveted Gothic flanged collar
    L.drawRivetedBand(ctx, 34, 34, 42, 44, 5.8, 'iron');
    L.line(ctx, 32, 40, 42, 32, RAMPS.STEEL[5], 1);
    L.line(ctx, 35, 44, 45, 36, RAMPS.STEEL[0], 1);

    // Helper for drawing a Gothic cusped steel mace flange with battle dints & bright blade ridge
    function drawFlange(pts, baseLight, edgeA, edgeB, edgeC, seedOff) {
      fillPolyShaded(L, ctx, pts, function (x, y, nx, ny) {
        var pit = (hash2D(x, y, 520 + seedOff) - 0.5) * 0.14;
        var t = baseLight - nx * 0.24 - ny * 0.22 + pit;
        return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0.05, 0.94), x, y);
      });
      if (edgeA && edgeB) {
        L.line(ctx, edgeA[0], edgeA[1], edgeB[0], edgeB[1], RAMPS.STEEL[6], 1);
      }
      if (edgeB && edgeC) {
        L.line(ctx, edgeB[0], edgeB[1], edgeC[0], edgeC[1], RAMPS.STEEL[5], 1);
      }
    }

    // 1. Rear upper-right flange (deep shadow)
    drawFlange(
      [[27, 21], [37, 11], [44, 13], [43, 21], [34, 27]],
      0.32, [37, 11], [44, 13], null, 1
    );
    // 2. Rear lower-right flange (shadowed gunmetal)
    drawFlange(
      [[34, 26], [46, 22], [49, 29], [44, 36], [35, 34]],
      0.26, [46, 22], [49, 29], null, 2
    );

    // Heavy forged central iron core cylinder/hub
    L.shadedCapsule(ctx, 20, 17, 36, 36, 6.2, 6.0, RAMPS.DARK_IRON, -2.3, { dither: true });

    // 3. Top crest Gothic flange (bright sunlit peak!)
    drawFlange(
      [[22, 20], [18, 12], [23, 5], [30, 10], [31, 21]],
      0.74, [23, 5], [18, 12], [22, 20], 3
    );
    // 4. Lower-left broad sweeping Gothic wing flange (dramatic specular!)
    drawFlange(
      [[24, 24], [11, 22], [7, 28], [13, 38], [26, 35]],
      0.66, [11, 22], [7, 28], [13, 38], 4
    );
    // Battle dint on broad left flange
    L.px(ctx, 15, 29, RAMPS.STEEL[0]);
    L.px(ctx, 16, 30, RAMPS.STEEL[1]);
    L.px(ctx, 14, 28, RAMPS.STEEL[6]);

    // 5. Lower-center flange (shadowed underside with lower catchlight)
    drawFlange(
      [[27, 32], [21, 41], [27, 46], [34, 42], [35, 34]],
      0.40, [21, 41], [27, 46], null, 5
    );

    // 6. Front-center ridge flange (pointing straight toward viewer — razor specular!)
    // Contact shadow cast onto hub
    L.line(ctx, 24, 20, 34, 32, RAMPS.STEEL[0], 3);
    drawFlange(
      [[21, 21], [17, 19], [20, 27], [28, 34], [32, 32], [26, 24]],
      0.78, [17, 19], [20, 27], [28, 34], 6
    );
    L.line(ctx, 18, 20, 28, 32, '#ffffff', 1);

    // Spiked crown finial at (16, 12) extending to wicked point (10, 6)
    L.shadedSphere(ctx, 19, 16, 4.4, 4.2, RAMPS.STEEL, 15, 12, {});
    fillTriShaded(L, ctx, [10, 6], [16, 16], [19, 14], function (x, y, w0, w1) {
      return L.pickRamp(RAMPS.STEEL, L.clamp(0.72 + w0 * 0.28, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, [10, 6], [19, 14], [21, 12], function (x, y, w0) {
      return L.pickRamp(RAMPS.STEEL, L.clamp(0.22 + w0 * 0.35, 0, 1), x, y);
    });
    L.px(ctx, 10, 6, '#ffffff');
    L.px(ctx, 11, 7, RAMPS.STEEL[6]);
  }

  // =========================================================================
  // 6. STAFF_WOOD (Puusauva) — Gnarled Weathered Ash/Hazel Walking Staff
  // =========================================================================
  function drawStaffWood(L, ctx, handOpts) {
    // Organic slightly crooked branch contour from (28, 24) down to (92, 111)
    var pts = [
      [28, 24],
      [40, 41],
      [56, 61],
      [71, 83],
      [92, 111]
    ];
    var rads = [4.3, 4.8, 4.5, 5.2, 5.9];
    drawGnarledWoodChain(L, ctx, pts, rads, 'ash', RAMPS.ASH, 606, null);

    // Detailed knot whorls & mossy crevice flecks
    L.ellipse(ctx, 43, 45, 2.8, 2.0, RAMPS.ASH[0]);
    L.ellipse(ctx, 43, 45, 1.5, 1.0, RAMPS.ASH[3]);
    L.ellipse(ctx, 57, 63, 2.4, 1.7, RAMPS.ASH[0]);
    L.px(ctx, 56, 62, RAMPS.ASH[4]);
    // Subtle weathered lichen/moss pixels in bark fissures
    L.px(ctx, 48, 52, '#5a6345');
    L.px(ctx, 49, 53, '#727d58');
    L.px(ctx, 35, 36, '#5a6345');

    // Natural crooked forked wood branches clasping the quartz stone
    // Small twig spur jutting left
    L.drawWoodShaft(ctx, 21, 21, 14, 22, 2.1, 1.1, 'ash', 611);
    // Right gnarled tine (behind quartz)
    L.drawWoodShaft(ctx, 28, 24, 34, 18, 3.2, 2.4, 'ash', 612);
    L.drawWoodShaft(ctx, 34, 18, 31, 9, 2.4, 1.5, 'ash', 613);

    // Rough semi-translucent banded grey-ivory quartz stone at (25, 16)
    var qTop = [24, 9];
    var qUL = [19, 14];
    var qUR = [30, 14];
    var qMid = [24, 16];
    var qLL = [20, 21];
    var qLR = [29, 21];
    var qBot = [25, 23];

    fillTriShaded(L, ctx, qTop, qMid, qUL, function (x, y, w0, w1) {
      var band = Math.sin((x + y * 1.4) * 0.9) * 0.10;
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.72 + w0 * 0.22 + band, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, qTop, qUR, qMid, function (x, y, w0) {
      var band = Math.sin((x + y * 1.4) * 0.9) * 0.08;
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.46 + w0 * 0.24 + band, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, qUL, qMid, qLL, function (x, y, w0, w1) {
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.54 + w1 * 0.22, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, qMid, qUR, qLR, function (x, y, w0) {
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.24 + w0 * 0.25, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, qLL, qMid, qBot, function (x, y, w0, w1) {
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.30 + w1 * 0.25, 0, 1), x, y);
    });
    fillTriShaded(L, ctx, qMid, qLR, qBot, function (x, y, w0) {
      return L.pickRamp(RAMPS.QUARTZ, L.clamp(0.14 + w0 * 0.18, 0, 1), x, y);
    });
    L.px(ctx, 23, 12, RAMPS.QUARTZ[5]);
    L.px(ctx, 22, 13, '#ffffff');
    L.px(ctx, 24, 15, RAMPS.QUARTZ[5]);

    // Left crooked tine curving up in front to clasp the quartz stone
    L.drawWoodShaft(ctx, 27, 24, 18, 19, 3.1, 2.3, 'ash', 614);
    L.drawWoodShaft(ctx, 18, 19, 17, 10, 2.3, 1.5, 'ash', 615);

    // Frayed rawhide twine wrappings & dangling cord around neck (28, 26)-(36, 36)
    for (var tw = 0; tw < 4; tw++) {
      var ty = 26 + tw * 2.5;
      var tx = 28 + tw * 2.0;
      L.line(ctx, tx - 4, ty + 3, tx + 4, ty - 2, RAMPS.RAWHIDE[0], 2);
      L.line(ctx, tx - 4, ty + 2, tx + 4, ty - 3, RAMPS.RAWHIDE[3], 1);
      L.px(ctx, tx - 2, ty + 1, RAMPS.RAWHIDE[4]);
    }
    // Dangling knotted rawhide cords
    L.line(ctx, 29, 32, 26, 40, RAMPS.RAWHIDE[2], 1);
    L.line(ctx, 26, 40, 25, 45, RAMPS.RAWHIDE[3], 1);
    L.line(ctx, 31, 35, 30, 44, RAMPS.RAWHIDE[1], 1);
    L.px(ctx, 26, 41, RAMPS.RAWHIDE[4]);
  }

  // =========================================================================
  // 7. STAFF (Tammisauva) — Ancient Gnarled Dark Oak Arcane Staff
  // =========================================================================
  function drawStaffOak(L, ctx, handOpts) {
    handOpts.coolRim = true;

    // Ancient gnarled dark oak shaft from (28, 24) to (92, 111)
    var pts = [
      [28, 24],
      [41, 42],
      [55, 62],
      [71, 83],
      [92, 111]
    ];
    var rads = [4.6, 5.1, 4.9, 5.4, 6.2];
    drawGnarledWoodChain(L, ctx, pts, rads, 'dark_oak', RAMPS.DARK_OAK, 707, {
      maxSeg: 0,
      strength: 0.65,
      color: RAMPS.CRYSTAL_BLUE[4]
    });

    // Deep oak knurl bump
    L.ellipse(ctx, 48, 53, 3.0, 2.2, RAMPS.DARK_OAK[0]);
    L.ellipse(ctx, 47.5, 52.5, 1.8, 1.3, RAMPS.DARK_OAK[3]);

    // Rear twisted dark oak prong (right side of crystal)
    L.drawWoodShaft(ctx, 29, 25, 35, 19, 3.2, 2.5, 'dark_oak', 711);
    L.drawWoodShaft(ctx, 35, 19, 34, 10, 2.5, 1.7, 'dark_oak', 712);
    L.drawWoodShaft(ctx, 34, 10, 31, 7, 1.7, 1.1, 'dark_oak', 713);
    // Blue arcane rim-light reflected onto inner left edge of right prong
    L.line(ctx, 32, 19, 32, 10, RAMPS.CRYSTAL_BLUE[4], 1);
    L.px(ctx, 31, 13, RAMPS.CRYSTAL_BLUE[5]);
    L.px(ctx, 32, 16, RAMPS.CRYSTAL_BLUE[3]);

    // Glowing multifaceted cerulean-blue arcane crystal centered at (25, 16)
    drawArcaneCrystal(L, ctx, 25, 16, RAMPS.CRYSTAL_BLUE, false);

    // Front twisted dark oak prong (left side curving dramatically around crystal)
    L.drawWoodShaft(ctx, 27, 25, 16, 20, 3.3, 2.5, 'dark_oak', 714);
    L.drawWoodShaft(ctx, 16, 20, 15, 11, 2.5, 1.7, 'dark_oak', 715);
    L.drawWoodShaft(ctx, 15, 11, 18, 8, 1.7, 1.1, 'dark_oak', 716);
    // Pixel-dithered cerulean rim-light reflected onto inner right edge of left prong
    L.line(ctx, 18, 19, 17, 11, RAMPS.CRYSTAL_BLUE[4], 1);
    L.px(ctx, 18, 14, RAMPS.CRYSTAL_BLUE[5]);
    L.px(ctx, 19, 18, RAMPS.CRYSTAL_BLUE[3]);

    // Weathered carved gold-brass runic collar band around neck (28, 26)-(36, 36)
    L.drawRivetedBand(ctx, 27, 25, 35, 35, 5.4, 'gold');
    // Raised gold collar lips & etched glowing/dark arcane runic sigils
    L.line(ctx, 23, 28, 32, 21, RAMPS.BRASS[5], 1);
    L.line(ctx, 31, 38, 40, 31, RAMPS.BRASS[0], 1);
    // Carved glowing cerulean rune ticks in collar recess
    L.px(ctx, 28, 28, RAMPS.CRYSTAL_BLUE[5]);
    L.px(ctx, 29, 29, RAMPS.CRYSTAL_BLUE[3]);
    L.px(ctx, 32, 26, RAMPS.CRYSTAL_BLUE[4]);
    L.px(ctx, 33, 30, RAMPS.CRYSTAL_BLUE[5]);
    L.px(ctx, 30, 32, RAMPS.BRASS[0]);
  }

  // =========================================================================
  // 8. STAFF_BIRCH (Koivusauva) — Nordic Silver-Birch Arcane Staff
  // =========================================================================
  function drawStaffBirch(L, ctx, handOpts) {
    handOpts.coolRim = true;

    // Graceful pale Nordic silver-birch shaft from (28, 24) to (92, 111)
    var pts = [
      [28, 24],
      [41, 42],
      [55, 62],
      [71, 83],
      [92, 111]
    ];
    var rads = [4.4, 4.9, 4.8, 5.3, 6.0];
    for (var i = 0; i < pts.length - 1; i++) {
      L.drawWoodShaft(ctx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rads[i], rads[i + 1], 'birch', 808 + i * 29);
    }
    // Authentic dark charcoal horizontal birch lenticels & peeling papery bark edges
    drawBirchDetails(L, ctx, pts, rads, 819);
    // Pale amber diamond birch knot
    L.ellipse(ctx, 47, 51, 2.3, 1.5, '#302820');
    L.px(ctx, 47, 51, '#b58452');

    // Rear pale birch prong cradling right side of emerald crystal
    L.drawWoodShaft(ctx, 29, 25, 35, 19, 3.0, 2.3, 'birch', 821);
    L.drawWoodShaft(ctx, 35, 19, 35, 9, 2.3, 1.5, 'birch', 822);
    L.drawWoodShaft(ctx, 35, 9, 31, 6, 1.5, 1.0, 'birch', 823);
    L.px(ctx, 34, 15, '#2d2823');
    // Soft teal-aquamarine rim-light reflected onto inner white bark
    L.line(ctx, 33, 18, 33, 9, RAMPS.CRYSTAL_EMERALD[4], 1);
    L.px(ctx, 32, 13, RAMPS.CRYSTAL_EMERALD[5]);

    // Radiant emerald-aquamarine multifaceted crystal centered at (25, 16)
    drawArcaneCrystal(L, ctx, 25, 16, RAMPS.CRYSTAL_EMERALD, true);

    // Front pale birch prong cradling left side of emerald crystal
    L.drawWoodShaft(ctx, 27, 25, 16, 20, 3.1, 2.3, 'birch', 824);
    L.drawWoodShaft(ctx, 16, 20, 15, 10, 2.3, 1.5, 'birch', 825);
    L.drawWoodShaft(ctx, 15, 10, 18, 7, 1.5, 1.0, 'birch', 826);
    L.px(ctx, 16, 16, '#2d2823');
    L.px(ctx, 21, 22, '#2d2823');
    // Soft emerald-teal rim-light on inner pale birch bark
    L.line(ctx, 18, 19, 17, 10, RAMPS.CRYSTAL_EMERALD[4], 1);
    L.px(ctx, 18, 14, RAMPS.CRYSTAL_EMERALD[5]);

    // Ornate tarnished silver-gold runic ferrule around neck (27, 25)-(35, 35)
    L.drawRivetedBand(ctx, 27, 25, 35, 35, 5.2, 'silver');
    L.line(ctx, 23, 28, 32, 21, RAMPS.SILVER_GOLD[5], 1);
    L.line(ctx, 26, 32, 35, 25, RAMPS.SILVER_GOLD[3], 1);
    L.line(ctx, 31, 38, 40, 31, RAMPS.SILVER_GOLD[0], 1);
    // Etched glowing emerald rune dots on silver-gold ferrule
    L.px(ctx, 28, 28, RAMPS.CRYSTAL_EMERALD[5]);
    L.px(ctx, 31, 26, RAMPS.CRYSTAL_EMERALD[4]);
    L.px(ctx, 33, 30, RAMPS.CRYSTAL_EMERALD[5]);
    L.px(ctx, 29, 31, RAMPS.CRYSTAL_EMERALD[3]);
  }

  // =========================================================================
  // 9 & 10. BOW (Lyhytjousi) & BOW_LONG (Pitkäjousi) — First-Person Archery
  // =========================================================================
  function drawBowShared(L, ctx, handOpts, isLong) {
    // Bow stave spline control points (upper nock -> upper limb -> riser -> lower limb -> lower nock)
    var pts = isLong
      ? [[52, 4], [42, 15], [32, 30], [26, 46], [25, 58], [26, 70], [32, 84], [41, 97], [50, 108]]
      : [[48, 8], [38, 17], [30, 31], [26, 47], [26, 58], [27, 68], [31, 80], [39, 92], [48, 102]];
    var rads = isLong
      ? [2.1, 3.0, 3.8, 4.4, 4.6, 4.4, 3.8, 3.0, 2.1]
      : [1.9, 2.7, 3.4, 4.0, 4.1, 4.0, 3.4, 2.7, 1.9];

    var nockTop = pts[0];
    var nockBot = pts[pts.length - 1];
    var drawPt = isLong ? [73, 51] : [69, 50];

    // 1. Taut braided linen/hemp bowstring (drawn slightly back in tension)
    // Subtle dark backing shadow + alternating warm braided linen pixels
    function drawBraidedString(x0, y0, x1, y1) {
      var dx = x1 - x0, dy = y1 - y0;
      var steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
      for (var i = 0; i <= steps; i++) {
        var t = i / Math.max(1, steps);
        var sx = Math.round(x0 + dx * t);
        var sy = Math.round(y0 + dy * t);
        var col = (i % 2 === 0) ? (isLong ? '#d6c8a8' : '#e2d7bc') : (isLong ? '#9c8d6f' : '#aba085');
        L.px(ctx, sx + 1, sy, '#241d15');
        L.px(ctx, sx, sy, col);
      }
    }
    drawBraidedString(nockTop[0], nockTop[1] + 2, drawPt[0], drawPt[1]);
    drawBraidedString(drawPt[0], drawPt[1], nockBot[0], nockBot[1] - 2);

    // 2. Curved laminated / two-tone bow stave (shared vertex normals for seamless watertight joints)
    var leftPts = [];
    var rightPts = [];
    for (var vi = 0; vi < pts.length; vi++) {
      var prev = pts[Math.max(0, vi - 1)];
      var next = pts[Math.min(pts.length - 1, vi + 1)];
      var tdx = next[0] - prev[0];
      var tdy = next[1] - prev[1];
      var tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
      // Outward-left normal (back of bow facing forward/light)
      var vnx = -tdy / tlen;
      var vny = tdx / tlen;
      if (vnx > 0) { vnx = -vnx; vny = -vny; }
      var vr = rads[vi];
      leftPts.push([pts[vi][0] + vnx * vr, pts[vi][1] + vny * vr]);
      rightPts.push([pts[vi][0] - vnx * vr, pts[vi][1] - vny * vr]);
    }

    for (var s = 0; s < pts.length - 1; s++) {
      var q0 = leftPts[s];
      var q1 = rightPts[s];
      var q2 = rightPts[s + 1];
      var q3 = leftPts[s + 1];

      fillQuadShaded(L, ctx, q0, q1, q2, q3, function (x, y, u, v) {
        // u = 0 is outer front-left back of bow; u = 1 is inner right belly
        var grain = (hash2D(Math.floor(u * 12), Math.floor((y + s * 7) * 0.4), isLong ? 911 : 901) - 0.5) * 0.14;
        var curveShade = Math.sin(u * Math.PI);
        if (isLong) {
          // Authentic English Yew two-tone: pale cream sapwood back (u < 0.36), deep warm reddish heartwood belly (u >= 0.36)
          if (u < 0.36) {
            var st = 0.56 + (0.36 - u) * 0.95 + grain * 0.6;
            return L.pickRamp(RAMPS.YEW_SAP, L.clamp(st, 0.12, 0.98), x, y);
          } else {
            var ht = 0.68 - (u - 0.36) * 0.88 + curveShade * 0.12 + grain;
            return L.pickRamp(RAMPS.YEW_HEART, L.clamp(ht, 0.06, 0.94), x, y);
          }
        } else {
          // Laminated hunting recurve: pale ash back strip (u < 0.28), warm oak belly (u >= 0.28)
          if (u < 0.28) {
            var at = 0.62 + (0.28 - u) * 0.9 + grain * 0.6;
            return L.pickRamp(RAMPS.ASH, L.clamp(at, 0.15, 0.96), x, y);
          } else {
            var ot = 0.70 - (u - 0.28) * 0.85 + curveShade * 0.12 + grain;
            return L.pickRamp(RAMPS.OAK, L.clamp(ot, 0.08, 0.94), x, y);
          }
        }
      });
    }

    // Sinew limb bindings & carved bone/horn tip nocks
    var nockRamp = isLong ? RAMPS.IVORY : RAMPS.HORN;
    L.shadedSphere(ctx, nockTop[0] + 0.5, nockTop[1], isLong ? 2.7 : 2.3, isLong ? 3.2 : 2.7, nockRamp, nockTop[0] - 2, nockTop[1] - 2, {});
    L.shadedSphere(ctx, nockBot[0] + 0.5, nockBot[1], isLong ? 2.7 : 2.3, isLong ? 3.2 : 2.7, nockRamp, nockBot[0] - 2, nockBot[1] - 2, {});
    // Sinew wrap collars right below horn tips
    L.line(ctx, pts[1][0] - 2, pts[1][1] - 1, pts[1][0] + 3, pts[1][1] + 2, RAMPS.RAWHIDE[3], 2);
    L.line(ctx, pts[pts.length - 2][0] - 2, pts[pts.length - 2][1] + 1, pts[pts.length - 2][0] + 3, pts[pts.length - 2][1] - 2, RAMPS.RAWHIDE[3], 2);

    // Stitched leather-wrapped riser grip
    L.drawLeatherGrip(ctx, isLong ? 25 : 26, isLong ? 48 : 49, isLong ? 26 : 27, isLong ? 70 : 67, isLong ? 4.9 : 4.4, 'spiral');

    // 4. Nocked wooden arrow pointing forward-left
    var arrowTip = isLong ? [4, 46] : [5, 47];
    var headBase = isLong ? [20, 47] : [20, 48];
    var arrowNock = drawPt;

    // Subtle 1px dark contact shadow under shaft where it rests on thumb shelf
    L.line(ctx, 23, 49, 34, 50, 'rgba(12,8,6,0.65)', 1);

    // Slender ash/birch arrow shaft with top catchlight & underside shadow
    L.line(ctx, headBase[0], headBase[1] + 1, arrowNock[0] + 3, arrowNock[1] + 1, RAMPS.ASH[1], 1);
    L.line(ctx, headBase[0], headBase[1], arrowNock[0] + 3, arrowNock[1], RAMPS.ASH[3], 1);
    L.line(ctx, headBase[0], headBase[1] - 1, arrowNock[0] + 2, arrowNock[1] - 1, RAMPS.ASH[5], 1);

    // Sinew whip-wrapping at arrowhead socket
    L.line(ctx, headBase[0] - 1, headBase[1] - 2, headBase[0] - 1, headBase[1] + 2, RAMPS.RAWHIDE[3], 2);
    L.px(ctx, headBase[0] - 1, headBase[1] - 1, RAMPS.RAWHIDE[4]);

    // Forged steel arrowhead: broadhead for short bow, heavy armor-piercing war bodkin for longbow
    var bhTop = isLong ? [18, 43] : [21, 42];
    var bhBot = isLong ? [18, 51] : [21, 54];
    var bhNeck = [headBase[0] - 3, headBase[1]];

    // Upper lit bevel of arrowhead
    fillTriShaded(L, ctx, arrowTip, bhTop, bhNeck, function (x, y, w0, w1) {
      var t = 0.72 + w0 * 0.26 + w1 * 0.08;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    // Lower shadowed bevel of arrowhead
    fillTriShaded(L, ctx, arrowTip, bhNeck, bhBot, function (x, y, w0, w1) {
      var t = 0.18 + w0 * 0.24 + w1 * 0.20;
      return L.pickRamp(RAMPS.STEEL, L.clamp(t, 0, 1), x, y);
    });
    // Barbed wing tips for short bow broadhead
    if (!isLong) {
      L.line(ctx, bhTop[0], bhTop[1], bhTop[0] + 2, bhTop[1] + 2, RAMPS.STEEL[5], 1);
      L.line(ctx, bhBot[0], bhBot[1], bhBot[0] + 2, bhBot[1] - 2, RAMPS.STEEL[1], 1);
    }
    // Crisp central spine & needle tip
    L.line(ctx, arrowTip[0], arrowTip[1], bhNeck[0], bhNeck[1], RAMPS.STEEL[6], 1);
    L.px(ctx, arrowTip[0], arrowTip[1], '#ffffff');
    L.px(ctx, arrowTip[0] + 1, arrowTip[1], '#ffffff');

    // Barred crimson-and-cream goose-feather fletching at rear nock!
    var fletchStart = isLong ? 62 : 59;
    var fletchEnd = isLong ? 78 : 74;
    var fletchY = drawPt[1];
    // Upper feather vane
    var upFletch = [
      [fletchStart, fletchY - 1],
      [fletchStart + 4, fletchY - (isLong ? 6 : 5)],
      [fletchEnd, fletchY - (isLong ? 7 : 6)],
      [fletchEnd - 1, fletchY - 1]
    ];
    fillPolyShaded(L, ctx, upFletch, function (x, y, nx, ny) {
      // Barred goose-feather stripes (alternating crimson & cream barbs)
      var stripe = Math.floor((x - y * 0.6) / 2.2) % 3;
      if (stripe === 0) {
        return L.pickRamp(RAMPS.IVORY, L.clamp(0.85 - ny * 0.28, 0.25, 0.98), x, y);
      }
      return L.pickRamp(RAMPS.CRIMSON, L.clamp(0.84 - ny * 0.30 - nx * 0.12, 0.2, 0.95), x, y);
    });
    // Lower feather vane (slightly shadowed)
    var loFletch = [
      [fletchStart, fletchY + 1],
      [fletchEnd - 1, fletchY + 1],
      [fletchEnd, fletchY + (isLong ? 7 : 6)],
      [fletchStart + 4, fletchY + (isLong ? 6 : 5)]
    ];
    fillPolyShaded(L, ctx, loFletch, function (x, y, nx, ny) {
      var stripe = Math.floor((x + y * 0.6) / 2.2) % 3;
      if (stripe === 0) {
        return L.pickRamp(RAMPS.IVORY, L.clamp(0.62 - ny * 0.25, 0.15, 0.85), x, y);
      }
      return L.pickRamp(RAMPS.CRIMSON, L.clamp(0.56 - ny * 0.28, 0.1, 0.78), x, y);
    });
    // Sinew binding rings at front & rear of fletching + arrow nock clip on string
    L.line(ctx, fletchStart, fletchY - 2, fletchStart, fletchY + 2, RAMPS.RAWHIDE[3], 1);
    L.line(ctx, arrowNock[0] - 1, arrowNock[1] - 1, arrowNock[0] + 1, arrowNock[1] + 1, RAMPS.IVORY[3], 1);
    L.px(ctx, arrowNock[0], arrowNock[1], RAMPS.IVORY[4]);
  }

  // =========================================================================
  // 11. SHIELD_WOOD (Puukilpi) — Foreshortened Angled Viking/Medieval Round Shield (LEFT HAND)
  // =========================================================================
  function drawShieldWood(L, ctx, handOpts) {
    // Foreshortened angled oval (turned slightly right toward screen center)
    var cx = 48, cy = 60;
    var rx = 33, ry = 42;
    var tilt = -0.085;
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt);

    // 3D visible rim thickness along right-hand edge (shifted +3.5, +1)
    for (var y0 = 14; y0 <= 106; y0++) {
      for (var x0 = 10; x0 <= 90; x0++) {
        var dxT = (x0 - (cx + 3.5)) * cosT - (y0 - (cy + 1)) * sinT;
        var dyT = (x0 - (cx + 3.5)) * sinT + (y0 - (cy + 1)) * cosT;
        var dT = (dxT * dxT) / (rx * rx) + (dyT * dyT) / (ry * ry);
        if (dT <= 1.0) {
          var tRim = 0.14 + (1 - (y0 - 16) / 90) * 0.24;
          L.px(ctx, x0, y0, L.pickRamp(RAMPS.DARK_IRON, L.clamp(tRim, 0.04, 0.42), x0, y0));
        }
      }
    }

    // Main foreshortened wooden shield face + hammered iron rim band
    var plankX = [-25, -15, -5, 5, 16, 25];
    var plankTone = [-0.05, 0.06, -0.02, 0.05, -0.06, 0.03, -0.04];

    for (var y = 14; y <= 105; y++) {
      for (var x = 10; x <= 86; x++) {
        var lx = (x - cx) * cosT - (y - cy) * sinT;
        var ly = (x - cx) * sinT + (y - cy) * cosT;
        var nx = lx / rx;
        var ny = ly / ry;
        var r2 = nx * nx + ny * ny;
        if (r2 > 1.0) continue;

        var dist = Math.sqrt(r2);
        // Cylindrical/spherical 3D shading across angled shield face (bright upper-left, dark right)
        var surfLight = 0.62 - nx * 0.32 - ny * 0.22;

        // Forged dark-iron rim band (outer 14% of radius)
        if (dist > 0.855) {
          var rimU = (dist - 0.855) / 0.145;
          var bevel = rimU < 0.25 ? -0.18 : (rimU > 0.78 ? -0.14 : 0.12);
          var hammer = (hash2D(Math.floor(x / 2), Math.floor(y / 2), 1101) - 0.5) * 0.16;
          // Organic rust flecks along rim crevices
          if (rimU < 0.32 && hash2D(x, y, 1109) > 0.84) {
            L.px(ctx, x, y, L.pickRamp(RAMPS.RUST_BLOOD, 0.34, x, y));
          } else {
            L.px(ctx, x, y, L.pickRamp(RAMPS.DARK_IRON, L.clamp(surfLight * 0.88 + bevel + hammer, 0.06, 0.86), x, y));
          }
          continue;
        }

        // Individual vertical seasoned oak planks
        var plankIdx = 0;
        var seamDist = 99;
        var seamSide = 0;
        for (var pi = 0; pi < plankX.length; pi++) {
          if (lx >= plankX[pi]) plankIdx = pi + 1;
          var sd = lx - plankX[pi];
          if (Math.abs(sd) < seamDist) {
            seamDist = Math.abs(sd);
            seamSide = sd;
          }
        }

        // Directional vertical wood grain + slight organic waviness
        var grainWave = Math.sin(ly * 0.14 + plankIdx * 1.9) * 1.3;
        var grain = (hash2D(Math.floor(lx + grainWave), Math.floor(ly * 0.18), 1120 + plankIdx * 7) - 0.5) * 0.16;
        var micro = (hash2D(x, y, 1133) - 0.5) * 0.05;
        var wt = surfLight + plankTone[plankIdx] + grain + micro;

        // Dark recessed bevel seams between planks with 1px lit right lip
        if (seamDist < 0.75) {
          wt = 0.08;
        } else if (seamSide > 0 && seamSide < 1.85) {
          wt += 0.14;
        }

        // Two realistic organic wood knots
        var k1 = hypot2((lx + 10) * 1.3, ly + 17);
        var k2 = hypot2((lx - 13) * 1.3, ly - 21);
        if (k1 < 3.6 || k2 < 3.2) {
          var kd = Math.min(k1, k2);
          wt = kd < 1.5 ? 0.10 : wt - 0.16;
        }

        // Contact shadow cast just inside the iron rim
        if (dist > 0.81) wt -= 0.16;

        // Realistic diagonal axe gouge & chipped wood scar across upper-left planks!
        // Segment from (-20, -24) to (-5, -11) in shield local coords
        var gAx = -21, gAy = -23, gBx = -4, gBy = -10;
        var gdx = gBx - gAx, gdy = gBy - gAy;
        var gt = ((lx - gAx) * gdx + (ly - gAy) * gdy) / (gdx * gdx + gdy * gdy);
        if (gt > 0 && gt < 1) {
          var gPx = gAx + gdx * gt;
          var gPy = gAy + gdy * gt;
          var signedD = ((lx - gPx) * (-gdy) + (ly - gPy) * gdx) / hypot2(gdx, gdy);
          var gougeW = 1.9 * Math.sin(gt * Math.PI);
          if (Math.abs(signedD) < gougeW) {
            wt = 0.06; // Deep dark chopped wood cleft
          } else if (signedD > gougeW && signedD < gougeW + 1.5) {
            wt = 0.88; // Pale freshly splintered oak edge catching light!
          }
        }

        L.px(ctx, x, y, L.pickRamp(RAMPS.OAK, L.clamp(wt, 0.05, 0.96), x, y));
      }
    }

    // 12 uneven hand-hammered iron rivets spaced around the foreshortened iron rim
    for (var ri = 0; ri < 12; ri++) {
      var ang = (ri / 12) * Math.PI * 2 + 0.18;
      var rlX = Math.cos(ang) * (rx * 0.925);
      var rlY = Math.sin(ang) * (ry * 0.925);
      var rxPos = cx + rlX * cosT + rlY * sinT;
      var ryPos = cy - rlX * sinT + rlY * cosT;
      drawRivet(L, ctx, rxPos, ryPos, RAMPS.STEEL, 2);
    }

    // Prominent 3D domed hammered-steel center boss (umbo), slightly offset right in 3D turn
    var bx = cx + 2.5, by = cy - 1;
    // Soft cast shadow beneath umbo flange onto oak planks
    L.ellipse(ctx, bx + 2.5, by + 2.5, 13.5, 15.5, 'rgba(12,8,5,0.48)');
    // Flanged steel rivet collar
    L.shadedSphere(ctx, bx, by, 13, 15, RAMPS.DARK_IRON, bx - 7, by - 9, { dither: true });
    // Inner boss dome rim shadow
    L.ellipse(ctx, bx + 0.5, by + 0.5, 10, 11.5, RAMPS.STEEL[0]);
    // High-relief hammered steel central dome with bright upper-left specular gleam!
    for (var uy = Math.floor(by - 12); uy <= Math.ceil(by + 12); uy++) {
      for (var ux = Math.floor(bx - 10); ux <= Math.ceil(bx + 10); ux++) {
        var unx = (ux - bx) / 9.4;
        var uny = (uy - by) / 11.0;
        var ur2 = unx * unx + uny * uny;
        if (ur2 > 1.0) continue;
        var uz = Math.sqrt(1 - ur2);
        // Lambert + sharp metallic specular from top-left (-0.52, -0.58, 0.63)
        var ndl = L.clamp(-unx * 0.52 - uny * 0.58 + uz * 0.63, 0, 1);
        var spec = Math.pow(L.clamp(-unx * 0.42 - uny * 0.48 + uz * 0.77, 0, 1), 10) * 0.55;
        var ham = (hash2D(Math.floor(ux / 2), Math.floor(uy / 2), 1177) - 0.5) * 0.08;
        var ut = 0.08 + ndl * 0.66 + spec + ham;
        // Tiny battle dent on lower-right of boss
        if (hypot2(ux - (bx + 3), uy - (by + 2)) < 1.5) ut -= 0.32;
        L.px(ctx, ux, uy, L.pickRamp(RAMPS.STEEL, L.clamp(ut, 0.04, 1), ux, uy));
      }
    }
    L.px(ctx, bx - 3, by - 4, '#ffffff');
    L.px(ctx, bx - 4, by - 3, '#ffffff');

    // 6 radial rivets around the umbo flange
    for (var bi = 0; bi < 6; bi++) {
      var bang = (bi / 6) * Math.PI * 2 + 0.25;
      drawRivet(L, ctx, bx + Math.cos(bang) * 11.2, by + Math.sin(bang) * 12.8, RAMPS.STEEL, 2);
    }
  }

  // =========================================================================
  // 12. SHIELD_IRON (Rautakilpi) — Foreshortened Curved Steel Heater Shield (LEFT HAND)
  // =========================================================================
  function drawShieldIron(L, ctx, handOpts) {
    // Parametric foreshortened curved heater shield outline
    // Top gently arched from (14, 19) through (48, 17) to (79, 22); curves to Gothic tip at (45, 102)
    function getHeaterBounds(y) {
      var topY = 18;
      var botY = 102;
      if (y < topY || y > botY) return null;
      var v = (y - topY) / (botY - topY); // 0 at top, 1 at bottom point
      // Left edge curves gradually inward, accelerating after v = 0.52
      var leftX = v < 0.48
        ? L.lerp(14, 17, v / 0.48)
        : L.lerp(17, 45, Math.pow((v - 0.48) / 0.52, 1.55));
      // Right edge is slightly foreshortened (turned toward center)
      var rightX = v < 0.48
        ? L.lerp(79, 75, v / 0.48)
        : L.lerp(75, 45, Math.pow((v - 0.48) / 0.52, 1.50));
      return { left: leftX, right: rightX, v: v };
    }

    // 3D curved steel right-side thickness edge (+3px shifted right)
    for (var ty = 20; ty <= 102; ty++) {
      var tb = getHeaterBounds(ty);
      if (!tb) continue;
      for (var tx = Math.floor(tb.right); tx <= Math.ceil(tb.right + 3.2); tx++) {
        var edgeT = 0.14 + (1 - tb.v) * 0.18;
        L.px(ctx, tx, ty, L.pickRamp(RAMPS.DARK_IRON, edgeT, tx, ty));
      }
    }

    // Main curved 3D cylindrical forged steel heater shield face + raised dark-steel flanged rim + embossed brass cross
    for (var y = 17; y <= 102; y++) {
      var b = getHeaterBounds(y);
      if (!b) continue;
      var minX = Math.floor(b.left);
      var maxX = Math.ceil(b.right);
      var span = Math.max(1, b.right - b.left);

      // Gentle upward arch along the top rim
      for (var x = minX; x <= maxX; x++) {
        var u = (x - b.left) / span; // 0 = left edge, 1 = right edge
        var archTop = 18 + (u - 0.45) * (u - 0.45) * 6 + u * 3.5;
        if (y < archTop) continue;

        var distTop = y - archTop;
        var distL = x - b.left;
        var distR = b.right - x;
        var distBot = 102 - y;
        var edgeDist = Math.min(distTop, distL, distR, distBot * 0.65);

        // Curved 3D cylindrical normal across shield face (specular ridge peaks around u = 0.34!)
        var cylAngle = (u - 0.36) * 2.25;
        var cylDiff = Math.cos(cylAngle);
        var cylSpec = Math.pow(L.clamp(Math.cos((u - 0.31) * 3.1), 0, 1), 6) * 0.44;
        var vertShade = (1 - b.v) * 0.18;
        var hammerNoise = (hash2D(Math.floor(x / 2), Math.floor(y / 2), 1201) - 0.5) * 0.07;

        // Raised flanged dark-steel perimeter rim (4.2px wide)
        if (edgeDist < 4.2) {
          var rimT = 0.16 + cylDiff * 0.28 + vertShade * 0.7 + hammerNoise;
          if (edgeDist < 1.2) rimT += (u < 0.6 ? 0.22 : -0.10);
          else if (edgeDist > 3.2) rimT -= 0.18; // Deep inner bevel groove
          L.px(ctx, x, y, L.pickRamp(RAMPS.DARK_IRON, L.clamp(rimT, 0.04, 0.78), x, y));
          continue;
        }

        // Thin weathered tarnished-brass gothic inner trim line (at edgeDist 6.2..7.5)
        if (edgeDist > 6.2 && edgeDist < 7.6) {
          var trimT = 0.34 + cylDiff * 0.38 + cylSpec * 0.5 + vertShade * 0.5;
          L.px(ctx, x, y, L.pickRamp(RAMPS.BRASS, L.clamp(trimT, 0.12, 0.92), x, y));
          continue;
        }

        // Curved forged steel face base luminance
        var steelT = 0.18 + L.clamp(cylDiff, 0, 1) * 0.46 + cylSpec + vertShade + hammerNoise;

        // Subtle inner rim contact shadow & grime
        if (edgeDist < 6.0) {
          steelT -= 0.14;
          if (hash2D(x, y, 1217) > 0.87) {
            L.px(ctx, x, y, L.pickRamp(RAMPS.RUST_BLOOD, 0.22, x, y));
            continue;
          }
        }

        // Embossed tarnished-brass medieval heraldic cross following curved perspective center!
        var crossCenterX = L.lerp(47.5, 45.5, b.v);
        var crossBarY = 47 + Math.cos((u - 0.48) * 2.2) * 2.5;
        var dxC = x - crossCenterX;
        var dyC = y - crossBarY;
        // Flared Gothic patonce arm widths
        var vertHalfW = 3.1 + Math.max(0, (Math.abs(dyC) - 14) * 0.18);
        var horizHalfH = 2.9 + Math.max(0, (Math.abs(dxC) - 10) * 0.18);
        var inVertArm = Math.abs(dxC) <= vertHalfW && y >= 27 && y <= 84;
        var inHorizArm = Math.abs(dyC) <= horizHalfH && x >= 26 && x <= 68 && Math.abs(dxC) < span * 0.36;

        // Cast shadow rim right below/right of embossed brass cross for crisp 3D relief
        var inVertShad = (dxC > vertHalfW && dxC <= vertHalfW + 1.5 && y >= 28 && y <= 85);
        var inHorizShad = (dyC > horizHalfH && dyC <= horizHalfH + 1.5 && x >= 27 && x <= 69);

        // Diagonal battle-worn sword slash across steel face & brass cross
        var slashD = Math.abs((x - 32) * 0.58 - (y - 36) * 0.81);
        var onSlash1 = slashD < 0.75 && x > 24 && x < 63;
        var slash2D = Math.abs((x - 52) * 0.42 + (y - 68) * 0.90);
        var onSlash2 = slash2D < 0.65 && x > 38 && x < 64;

        if (inVertArm || inHorizArm) {
          var bevelBrass = 0;
          if (inVertArm && dxC < -vertHalfW + 1.2) bevelBrass = 0.22;
          else if (inHorizArm && dyC < -horizHalfH + 1.2) bevelBrass = 0.20;
          else if (inVertArm && dxC > vertHalfW - 1.2) bevelBrass = -0.22;
          else if (inHorizArm && dyC > horizHalfH - 1.2) bevelBrass = -0.20;

          var bt = 0.34 + cylDiff * 0.36 + cylSpec * 0.65 + bevelBrass + hammerNoise * 1.2;
          // Sword scratch cuts gleaming steel through weathered brass!
          if (onSlash1) {
            L.px(ctx, x, y, RAMPS.STEEL[5]);
          } else {
            L.px(ctx, x, y, L.pickRamp(RAMPS.BRASS, L.clamp(bt, 0.10, 0.96), x, y));
          }
          continue;
        }

        if (inVertShad || inHorizShad) {
          steelT -= 0.22;
        }

        // Two hammered battle dents
        var d1 = hypot2(x - 31, y - 57);
        var d2 = hypot2(x - 59, y - 34);
        if (d1 < 2.6) steelT += (y < 57 ? -0.26 : 0.20);
        if (d2 < 2.2) steelT += (y < 34 ? -0.22 : 0.16);

        // Bright sword-slash scratches on forged steel
        if (onSlash1 || onSlash2) {
          steelT = 0.88;
        }

        L.px(ctx, x, y, L.pickRamp(RAMPS.STEEL, L.clamp(steelT, 0.06, 0.98), x, y));
      }
    }

    // Central raised brass heraldic stud where cross arms intersect
    L.shadedSphere(ctx, 47, 48.5, 4.0, 4.2, RAMPS.BRASS, 44, 45, {});
    L.px(ctx, 45.5, 47, RAMPS.BRASS[5]);

    // 14 evenly spaced hammered steel rivets following exact heater rim contour
    var rivetPts = [
      [18, 22], [29, 20], [41, 19.5], [53, 20], [65, 21.5], [75, 24],
      [17, 36], [18, 51], [22, 66], [31, 80], [45, 97],
      [75, 37], [73, 52], [68, 67], [58, 81]
    ];
    for (var rv = 0; rv < rivetPts.length; rv++) {
      drawRivet(L, ctx, rivetPts[rv][0], rivetPts[rv][1], RAMPS.STEEL, 2);
    }
  }

  // =========================================================================
  // 13. TORCH (Soihtu) — Medieval Dungeon Torch (RIGHT HAND; mirrored for left)
  // =========================================================================
  function drawTorch(L, ctx, handOpts) {
    handOpts.warmRim = true;

    // Thick split resinous pine shaft slanting subtly from (50, 41) down to (62, 111)
    L.drawWoodShaft(ctx, 50, 41, 62, 111, 6.2, 7.4, 'pine', 1313);
    // Split pine facets, dark resin streaks, and warm orange firelight bounce on upper shaft
    L.line(ctx, 52, 50, 60, 102, RAMPS.OAK[0], 1);
    L.line(ctx, 49, 48, 56, 96, RAMPS.OAK[4], 1);
    L.line(ctx, 55, 52, 63, 105, RAMPS.OAK[1], 1);
    // Warm firelight reflection on upper-left pine wood just below rags
    for (var wy = 44; wy <= 62; wy++) {
      var wt = (wy - 44) / 18;
      var wx = Math.round(L.lerp(46, 50, wt));
      if (L.bayer4(wx, wy) < (1 - wt) * 0.72) {
        L.px(ctx, wx, wy, RAMPS.EMBER[4]);
        L.px(ctx, wx + 1, wy, RAMPS.EMBER[3]);
      }
    }

    // Upper shaft transitions into blackened charred wood
    L.drawWoodShaft(ctx, 50, 31, 52, 46, 6.6, 6.4, 'charred', 1319);

    // Oil-soaked tattered burlap rags wrapped tightly around (43..58, 30..45)
    var ragPts = [
      [42, 31], [58, 31], [59, 43], [56, 46], [51, 44], [46, 48], [43, 45], [41, 38]
    ];
    fillPolyShaded(L, ctx, ragPts, function (x, y, nx, ny) {
      // Diagonal overlapping cloth wrap folds + coarse burlap weave
      var fold = Math.sin((x * 0.45 + y * 0.85) * 1.15);
      var weave = ((x + y) % 2 === 0 ? 0.06 : -0.06);
      var fireGlow = (1 - ny) * 0.25;
      var t = 0.36 - nx * 0.22 + fold * 0.20 + weave + fireGlow;
      // Top charred oil-soaked edge
      if (ny < 0.22 && hash2D(x, y, 1327) > 0.45) {
        return L.pickRamp(RAMPS.CHARRED, L.clamp(t * 0.8, 0.04, 0.55), x, y);
      }
      return L.pickRamp(RAMPS.BURLAP, L.clamp(t, 0.05, 0.90), x, y);
    });
    // Ragged drooping tattered cloth strip on lower-left
    L.line(ctx, 44, 44, 42, 51, RAMPS.BURLAP[1], 2);
    L.line(ctx, 44, 44, 43, 49, RAMPS.BURLAP[3], 1);
    L.px(ctx, 42, 52, RAMPS.CHARRED[1]);

    // Twisted iron binding wire biting tightly across the burlap wrap with warm amber catchlights
    L.line(ctx, 42, 36, 58, 38, RAMPS.DARK_IRON[0], 2);
    L.line(ctx, 42, 36, 57, 38, RAMPS.DARK_IRON[4], 1);
    L.line(ctx, 42, 41, 58, 40, RAMPS.DARK_IRON[0], 2);
    L.line(ctx, 43, 41, 57, 40, RAMPS.DARK_IRON[4], 1);
    L.px(ctx, 46, 36, RAMPS.EMBER[5]);
    L.px(ctx, 51, 37, RAMPS.EMBER[4]);
    L.px(ctx, 47, 41, RAMPS.EMBER[4]);

    // Soot-darkened wrought-iron brazier collar & cup rim around (41..59, 26..34)
    L.drawRivetedBand(ctx, 50, 29, 50, 34, 9.2, 'iron');
    // Wrought-iron vertical cage prongs holding the glowing coals
    var prongs = [42, 46, 51, 56, 58];
    for (var pi = 0; pi < prongs.length; pi++) {
      var prx = prongs[pi];
      L.line(ctx, prx, 24, prx, 33, RAMPS.DARK_IRON[1], 2);
      L.px(ctx, prx, 25, RAMPS.EMBER[4]); // Hot fire-reflected iron rim
      L.px(ctx, prx, 26, RAMPS.DARK_IRON[4]);
    }
    // Hammered iron collar rivets
    drawRivet(L, ctx, 44, 32, RAMPS.DARK_IRON, 2);
    drawRivet(L, ctx, 49, 32, RAMPS.DARK_IRON, 2);
    drawRivet(L, ctx, 55, 32, RAMPS.DARK_IRON, 2);

    // Glowing cracked crimson/orange/amber/white-hot ember coal crown centered at (50, 24)!
    var coalPts = [
      [42, 27], [41, 23], [44, 19], [48, 17], [52, 17],
      [56, 19], [59, 23], [58, 27], [54, 29], [46, 29]
    ];
    fillPolyShaded(L, ctx, coalPts, function (x, y, nx, ny) {
      var dx = (x - 50) / 8.5;
      var dy = (y - 23.5) / 6.0;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var n1 = hash2D(Math.floor(x / 2), Math.floor(y / 2), 1351);
      var n2 = hash2D(x, y, 1361);
      // Cracked charcoal chunks separated by incandescent glowing fissures!
      var crack = Math.abs(Math.sin(x * 0.95 + n1 * 2.4) * Math.cos(y * 0.85 - n1 * 1.9));
      var heat = (1 - dist * 0.72) * 0.92 + (1 - ny) * 0.16;
      if (crack < 0.34) {
        // Blazing incandescent coal crack!
        heat += 0.36;
      } else if (n1 > 0.62 && dist > 0.35) {
        // Dark charred black-crust coal chunk on outer edge
        heat -= 0.42;
      }
      return L.pickRamp(RAMPS.EMBER, L.clamp(heat + (n2 - 0.5) * 0.14, 0.04, 1.0), x, y);
    });
    // White-hot ember core pixels right at ANCHORS.torch (50, 24)
    L.px(ctx, 49, 23, '#ffffff');
    L.px(ctx, 50, 24, RAMPS.EMBER[6]);
    L.px(ctx, 51, 22, RAMPS.EMBER[6]);
    L.px(ctx, 48, 25, RAMPS.EMBER[5]);
    // 3 tiny rising glowing sparks just above the coal crown
    L.px(ctx, 47, 15, RAMPS.EMBER[5]);
    L.px(ctx, 52, 14, RAMPS.EMBER[6]);
    L.px(ctx, 55, 16, RAMPS.EMBER[4]);
  }

  // =========================================================================
  // 14. BARE — Empty slot (weapons only, no hands drawn)
  // =========================================================================
  function drawBare() {
    // Intentionally empty transparent canvas
  }

  // =========================================================================
  // PUBLIC API: generate / get / clearCache
  // =========================================================================
  function seedFor(kind, norm) {
    var s = 4201;
    var str = kind + '|' + norm.raceId + '|' + norm.coat + '|' + norm.classId;
    for (var i = 0; i < str.length; i++) {
      s = (Math.imul(s, 31) + str.charCodeAt(i)) | 0;
    }
    return s >>> 0;
  }

  function generate(kind, opts) {
    var L = DF.ViewmodelLib;
    var safeKind = normalizeKind(kind);
    var norm = normalizeOpts(opts);
    var handOpts = makeHandOpts(norm);

    var size = (L && L.VM_SIZE) ? L.VM_SIZE : VM_SIZE;
    var obj = L.createCanvas(size, size);
    var ctx = obj.ctx;

    switch (safeKind) {
      case 'sword':
        drawSword(L, ctx, handOpts);
        break;
      case 'dagger':
        drawDagger(L, ctx, handOpts);
        break;
      case 'cleaver':
        drawCleaver(L, ctx, handOpts);
        break;
      case 'spear':
        drawSpear(L, ctx, handOpts);
        break;
      case 'mace':
        drawMace(L, ctx, handOpts);
        break;
      case 'staff_wood':
        drawStaffWood(L, ctx, handOpts);
        break;
      case 'staff':
        drawStaffOak(L, ctx, handOpts);
        break;
      case 'staff_birch':
        drawStaffBirch(L, ctx, handOpts);
        break;
      case 'bow':
        drawBowShared(L, ctx, handOpts, false);
        break;
      case 'bow_long':
        drawBowShared(L, ctx, handOpts, true);
        break;
      case 'shield_wood':
        drawShieldWood(L, ctx, handOpts);
        break;
      case 'shield_iron':
        drawShieldIron(L, ctx, handOpts);
        break;
      case 'torch':
        drawTorch(L, ctx, handOpts);
        break;
      default:
        drawBare(L, ctx, handOpts);
        break;
    }

    var seed = seedFor(safeKind, norm);
    L.finishViewmodel(obj.canvas, seed, {
      kind: safeKind,
      warmRim: handOpts.warmRim,
      coolRim: handOpts.coolRim
    });

    // Subtle post-finish translucent optical glow for arcane crystals & torch ember crown
    // (Applied after finishViewmodel so the dark pixel silhouette outline stays razor-crisp!)
    if (safeKind === 'staff') {
      drawPostGlow(L, ctx, 25, 16, 14, 58, 185, 255, 0.24, seed + 17);
    } else if (safeKind === 'staff_birch') {
      drawPostGlow(L, ctx, 25, 16, 15, 72, 240, 205, 0.28, seed + 29);
    } else if (safeKind === 'torch') {
      drawPostGlow(L, ctx, 50, 23, 14, 255, 130, 32, 0.26, seed + 41);
    }

    return obj.canvas;
  }

  function get(kind, opts) {
    var safeKind = normalizeKind(kind);
    var norm = normalizeOpts(opts);
    var key = safeKind + '|' + norm.raceId + '|' + norm.coat + '|' + norm.classId;
    if (_cache[key]) return _cache[key];
    var canvas = generate(safeKind, norm);
    _cache[key] = canvas;
    return canvas;
  }

  function clearCache() {
    _cache = {};
  }

  DF.Viewmodels = {
    VM_SIZE: VM_SIZE,
    KEYS: KEYS,
    ANCHORS: ANCHORS,
    generate: generate,
    get: get,
    clearCache: clearCache
  };
})(window.DF);
