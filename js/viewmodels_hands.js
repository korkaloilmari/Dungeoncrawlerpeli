// Anatomical 1996 Daggerfall-style first-person hand, forearm, sleeve & material shading library
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var VM_SIZE = 112;

  // 4x4 Bayer ordered dithering threshold matrix (values 0..15)
  var BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  var _hexCache = {};

  // =========================================================================
  // 1. CORE PIXEL & MATH HELPERS
  // =========================================================================

  // Deterministic PRNG (Mulberry32)
  function makeRng(seed) {
    var a = (seed >>> 0) || 1;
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

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexToRgb(hex) {
    if (Array.isArray(hex)) {
      return [hex[0] | 0, hex[1] | 0, hex[2] | 0];
    }
    if (typeof hex !== 'string') return [128, 128, 128];
    if (_hexCache[hex]) return _hexCache[hex];
    var s = hex.trim();
    if (s.charAt(0) === '#') s = s.slice(1);
    var r = 128, g = 128, b = 128;
    if (s.length === 3) {
      r = parseInt(s.charAt(0) + s.charAt(0), 16) || 0;
      g = parseInt(s.charAt(1) + s.charAt(1), 16) || 0;
      b = parseInt(s.charAt(2) + s.charAt(2), 16) || 0;
    } else if (s.length >= 6) {
      r = parseInt(s.slice(0, 2), 16) || 0;
      g = parseInt(s.slice(2, 4), 16) || 0;
      b = parseInt(s.slice(4, 6), 16) || 0;
    } else if (s.indexOf('rgb') === 0) {
      var m = s.match(/\d+/g);
      if (m && m.length >= 3) {
        r = parseInt(m[0], 10) || 0;
        g = parseInt(m[1], 10) || 0;
        b = parseInt(m[2], 10) || 0;
      }
    }
    var out = [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
    _hexCache[hex] = out;
    return out;
  }

  function rgb(r, g, b, a) {
    r = clamp(Math.round(r), 0, 255);
    g = clamp(Math.round(g), 0, 255);
    b = clamp(Math.round(b), 0, 255);
    if (a === undefined || a >= 1) return 'rgb(' + r + ',' + g + ',' + b + ')';
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(3) + ')';
  }

  function mixRgb(c1, c2, t) {
    var a = Array.isArray(c1) ? c1 : hexToRgb(c1);
    var b = Array.isArray(c2) ? c2 : hexToRgb(c2);
    var k = clamp(t, 0, 1);
    return [
      Math.round(a[0] + (b[0] - a[0]) * k),
      Math.round(a[1] + (b[1] - a[1]) * k),
      Math.round(a[2] + (b[2] - a[2]) * k)
    ];
  }

  function bayer4(x, y) {
    var xi = (x | 0) & 3;
    var yi = (y | 0) & 3;
    return (BAYER4[yi][xi] + 0.5) / 16;
  }

  function normalizeRamp(ramp) {
    var out = [];
    for (var i = 0; i < ramp.length; i++) {
      out.push(Array.isArray(ramp[i]) ? ramp[i] : hexToRgb(ramp[i]));
    }
    return out;
  }

  function pickRampRgb(normRamp, t, x, y) {
    var n = normRamp.length;
    if (n === 0) return [128, 128, 128];
    if (n === 1) return normRamp[0];
    var clamped = clamp(t, 0, 1);
    var scaled = clamped * (n - 1);
    var idx = Math.floor(scaled);
    var frac = scaled - idx;
    if (idx >= n - 1) {
      idx = n - 1;
      frac = 0;
    } else if (frac > bayer4(x, y)) {
      idx += 1;
    }
    return normRamp[idx];
  }

  function pickRamp(ramp, t, x, y) {
    var norm = (ramp && ramp._norm) ? ramp._norm : normalizeRamp(ramp);
    if (ramp && !ramp._norm && Array.isArray(ramp)) {
      ramp._norm = norm;
    }
    var c = pickRampRgb(norm, t, x, y);
    return rgb(c[0], c[1], c[2]);
  }

  // Fast deterministic 2D coordinate hash in [0, 1)
  function hash2(x, y, seed) {
    var h = (Math.imul((x | 0) + 374761393, 668265263) ^
             Math.imul((y | 0) + 1274126177, 2246822519) ^
             Math.imul((seed | 0) + 1442695041, 3266489917)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function px(ctx, x, y, col) {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  function rect(ctx, x, y, w, h, col) {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function line(ctx, x0, y0, x1, y1, col, thickness) {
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
    var half = Math.floor(t / 2);
    ctx.fillStyle = col;
    while (true) {
      ctx.fillRect(x0 - half, y0 - half, t, t);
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

  function ellipse(ctx, cx, cy, rx, ry, col) {
    ctx.fillStyle = col;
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

  function poly(ctx, pts, col) {
    if (!pts || pts.length < 3) return;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Helper: resolve 3D light direction from either unit dir or canvas point
  function resolveLightDir(lightX, lightY, cx, cy, forceDir) {
    var lx = -0.58;
    var ly = -0.62;
    var lz = 0.53;
    if (lightX !== undefined && lightX !== null && lightY !== undefined && lightY !== null) {
      var isDir = forceDir || (Math.abs(lightX) <= 1.05 && Math.abs(lightY) <= 1.05 && (lightX < 0 || lightY < 0));
      if (isDir) {
        lx = lightX;
        ly = lightY;
        lz = 0.62;
      } else {
        lx = lightX - cx;
        ly = lightY - cy;
        lz = 26;
      }
      var len = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      lx /= len;
      ly /= len;
      lz /= len;
    }
    return [lx, ly, lz];
  }

  // Helper: apply optional warm/cool rim light to an RGB triple
  function applyRimColor(baseRgb, nx, ny, nz, rimLight, x, y) {
    if (!rimLight || !rimLight.strength) return baseRgb;
    var rAng = rimLight.angle !== undefined ? rimLight.angle : -Math.PI * 0.52;
    var rlx = Math.cos(rAng);
    var rly = Math.sin(rAng);
    var facing = clamp(nx * rlx + ny * rly, 0, 1);
    var fresnel = Math.pow(clamp(1 - nz, 0, 1), rimLight.power || 1.6);
    var rim = facing * (0.35 + 0.65 * fresnel) * rimLight.strength;
    if (rim <= 0.04) return baseRgb;
    var rimCol = Array.isArray(rimLight.color) ? rimLight.color : hexToRgb(rimLight.color || '#ff9c38');
    // Quantize rim blend lightly using Bayer threshold for crisp pixel art
    var q = clamp(rim, 0, 0.92);
    if (q < 0.25 && q < bayer4(x, y) * 0.35) return baseRgb;
    return mixRgb(baseRgb, rimCol, q);
  }

  // =========================================================================
  // 2. PIXEL-BY-PIXEL 3D BAYER-DITHERED SHADING PRIMITIVES
  // =========================================================================

  // Tapered 3D cylinder/capsule rasterizer with cylindrical normal lighting + Bayer ramp
  function shadedCapsule(ctx, x0, y0, x1, y1, r0, r1, ramp, lightAngle, opts) {
    opts = opts || {};
    var norm = normalizeRamp(ramp);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var vx = x1 - x0;
    var vy = y1 - y0;
    var len = Math.sqrt(vx * vx + vy * vy);
    var ux = len > 0.0001 ? vx / len : 0;
    var uy = len > 0.0001 ? vy / len : 1;
    var pxn = -uy;
    var pyn = ux;

    var maxR = Math.max(r0, r1);
    var minX = Math.max(0, Math.floor(Math.min(x0, x1) - maxR - 1));
    var maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + maxR + 1));
    var minY = Math.max(0, Math.floor(Math.min(y0, y1) - maxR - 1));
    var maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + maxR + 1));

    var ang = (lightAngle !== undefined && lightAngle !== null) ? lightAngle : (-Math.PI * 0.72);
    var lx = Math.cos(ang) * 0.78;
    var ly = Math.sin(ang) * 0.78;
    var lz = 0.62;
    var hx = lx;
    var hy = ly;
    var hz = lz + 1;
    var hlen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    hx /= hlen;
    hy /= hlen;
    hz /= hlen;

    var specAmt = opts.specular || 0;
    var specPow = opts.specPower || 12;
    var grainAmt = opts.grain || 0;
    var seed = opts.seed !== undefined ? opts.seed : 101;
    var flatEnds = !!opts.flatEnds;
    var endShade0 = opts.endShade0 || 0;
    var endShade1 = opts.endShade1 || 0;
    var creases = opts.creases || null;
    var rimLight = opts.rimLight || null;
    var edgeDarken = opts.edgeDarken !== undefined ? opts.edgeDarken : 0.14;
    var shadeBias = opts.shadeBias || 0;
    var tintColor = opts.tintColor ? (Array.isArray(opts.tintColor) ? opts.tintColor : hexToRgb(opts.tintColor)) : null;
    var tintStrength = opts.tintStrength || 0;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var rx = x - x0;
        var ry = y - y0;
        var proj = rx * ux + ry * uy;
        var sRaw = len > 0.0001 ? proj / len : 0;
        if (flatEnds && (sRaw < 0 || sRaw > 1)) continue;
        var s = clamp(sRaw, 0, 1);

        var cx = x0 + ux * (s * len);
        var cy = y0 + uy * (s * len);
        var dx = x - cx;
        var dy = y - cy;
        var r = lerp(r0, r1, s);
        if (r <= 0.1) continue;
        var dist2 = dx * dx + dy * dy;
        if (dist2 > r * r) continue;

        var invR = 1 / r;
        var nx = dx * invR;
        var ny = dy * invR;
        var nz = Math.sqrt(Math.max(0, 1 - dist2 * invR * invR));

        var ndotl = nx * lx + ny * ly + nz * lz;
        var t = clamp(0.14 + 0.84 * ((ndotl + 0.42) / 1.42) + shadeBias, 0, 1);

        if (specAmt > 0) {
          var ndoth = clamp(nx * hx + ny * hy + nz * hz, 0, 1);
          t = clamp(t + Math.pow(ndoth, specPow) * specAmt, 0, 1);
        }

        // End darkening / joint taper shading
        if (endShade0 !== 0 && s < 0.3) {
          t = clamp(t + endShade0 * (1 - s / 0.3), 0, 1);
        }
        if (endShade1 !== 0 && s > 0.7) {
          t = clamp(t + endShade1 * ((s - 0.7) / 0.3), 0, 1);
        }

        // Joint / skin / leather creases along the capsule
        if (creases) {
          for (var c = 0; c < creases.length; c++) {
            var cr = creases[c];
            var ds = Math.abs(s - cr.s);
            var cw = cr.width || 0.08;
            if (ds < cw) {
              var factor = 1 - ds / cw;
              // Slight highlight ridge beside the crease if cr.ridge
              t = clamp(t - (cr.depth || 0.25) * factor, 0, 1);
            } else if (cr.ridge && ds < cw * 1.9) {
              t = clamp(t + 0.08 * (1 - (ds - cw) / (cw * 0.9)), 0, 1);
            }
          }
        }

        // Grain/texture noise
        if (grainAmt > 0) {
          var across = (rx * pxn + ry * pyn);
          var nVal = (hash2(Math.floor(proj * 0.7), Math.floor(across * 1.3), seed) - 0.5) * 2;
          t = clamp(t + nVal * grainAmt, 0, 1);
        }

        // Crisp 3D rim/silhouette edge darkening on shadowed side
        var radFrac = Math.sqrt(dist2) * invR;
        if (edgeDarken > 0 && radFrac > 0.78 && ndotl < 0.35) {
          t = clamp(t - edgeDarken * ((radFrac - 0.78) / 0.22), 0, 1);
        }

        var colRgb = pickRampRgb(norm, t, x, y);
        if (tintColor && tintStrength > 0) {
          colRgb = mixRgb(colRgb, tintColor, tintStrength * (0.4 + 0.6 * nz));
        }
        if (rimLight) {
          colRgb = applyRimColor(colRgb, nx, ny, nz, rimLight, x, y);
        }
        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Point-in-polygon (ray casting)
  function pointInPoly(x, y, pts) {
    var inside = false;
    var n = pts.length;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var xi = pts[i][0], yi = pts[i][1];
      var xj = pts[j][0], yj = pts[j][1];
      var intersect = ((yi > y) !== (yj > y)) &&
        (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 0.00001) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // Arbitrary polygon rasterizer with directional/faceted/bevel lighting + Bayer dither
  function shadedPolygon(ctx, pts, ramp, lightX, lightY, opts) {
    if (!pts || pts.length < 3) return;
    opts = opts || {};
    var norm = normalizeRamp(ramp);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var minX = w, maxX = 0, minY = h, maxY = 0;
    var cx = 0, cy = 0;
    var n = pts.length;
    for (var i = 0; i < n; i++) {
      var px0 = pts[i][0], py0 = pts[i][1];
      if (px0 < minX) minX = px0;
      if (px0 > maxX) maxX = px0;
      if (py0 < minY) minY = py0;
      if (py0 > maxY) maxY = py0;
      cx += px0;
      cy += py0;
    }
    cx /= n;
    cy /= n;

    minX = Math.max(0, Math.floor(minX));
    maxX = Math.min(w - 1, Math.ceil(maxX));
    minY = Math.max(0, Math.floor(minY));
    maxY = Math.min(h - 1, Math.ceil(maxY));

    var span = Math.max(maxX - minX, maxY - minY, 4);
    var ldir = resolveLightDir(lightX, lightY, cx, cy, !!opts.lightIsDirection);
    var lx = ldir[0], ly = ldir[1], lz = ldir[2];

    // Precompute edge vectors & outward normals (oriented away from centroid)
    var edges = [];
    for (var e = 0; e < n; e++) {
      var a = pts[e];
      var b = pts[(e + 1) % n];
      var ex = b[0] - a[0];
      var ey = b[1] - a[1];
      var elen = Math.sqrt(ex * ex + ey * ey) || 1;
      var nx = ey / elen;
      var ny = -ex / elen;
      // Ensure normal points outward (same side as edge midpoint - centroid)
      var mx = (a[0] + b[0]) * 0.5 - cx;
      var my = (a[1] + b[1]) * 0.5 - cy;
      if (nx * mx + ny * my < 0) {
        nx = -nx;
        ny = -ny;
      }
      edges.push({ x0: a[0], y0: a[1], ex: ex, ey: ey, len2: ex * ex + ey * ey || 1, nx: nx, ny: ny });
    }

    var bevel = opts.bevel !== undefined ? opts.bevel : 2.2;
    var bevelStr = opts.bevelStrength !== undefined ? opts.bevelStrength : 0.34;
    var scratches = opts.scratches || 0;
    var pitting = opts.pitting || 0;
    var grainAmt = opts.grain || 0;
    var seed = opts.seed !== undefined ? opts.seed : 211;
    var shadeBias = opts.shadeBias || 0;
    var concave = !!opts.concave;
    var faceted = !!opts.faceted;
    var rimLight = opts.rimLight || null;
    var edgeDarken = opts.edgeDarken !== undefined ? opts.edgeDarken : 0.1;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        if (!pointInPoly(x + 0.5, y + 0.5, pts)) continue;

        // Nearest edge distance & outward normal for bevels
        var minDist = 9999;
        var bnx = 0, bny = 0;
        for (var k = 0; k < edges.length; k++) {
          var ed = edges[k];
          var tSeg = clamp(((x - ed.x0) * ed.ex + (y - ed.y0) * ed.ey) / ed.len2, 0, 1);
          var qx = ed.x0 + ed.ex * tSeg;
          var qy = ed.y0 + ed.ey * tSeg;
          var dd = Math.sqrt((x - qx) * (x - qx) + (y - qy) * (y - qy));
          if (dd < minDist) {
            minDist = dd;
            bnx = ed.nx;
            bny = ed.ny;
          }
        }

        // Base directional tone across polygon face
        var rx = (x - cx) / (span * 0.65);
        var ry = (y - cy) / (span * 0.65);
        var dirDot = rx * lx + ry * ly;
        var t = 0.52 + dirDot * (faceted ? 0.42 : 0.34) + shadeBias;

        // Optional concave bowl shading (great for open palm hollow!)
        if (concave) {
          var rCenter = Math.sqrt(rx * rx + ry * ry);
          t += (clamp(rCenter, 0, 1.1) - 0.55) * 0.24;
        }

        // Faceted central ridge effect (for sword blades, iron shields)
        if (faceted) {
          var perp = Math.abs(rx * (-ly) + ry * lx);
          t += (0.35 - clamp(perp, 0, 0.7)) * 0.22;
        }

        // Beveled 3D edge lighting
        var snx = 0, sny = 0, snz = 1;
        if (bevel > 0 && minDist < bevel) {
          var bf = 1 - minDist / bevel;
          snx = bnx * bf * 0.85;
          sny = bny * bf * 0.85;
          snz = Math.sqrt(Math.max(0.05, 1 - snx * snx - sny * sny));
          var bDot = snx * lx + sny * ly;
          t += bDot * bevelStr * bf;
          if (edgeDarken > 0 && minDist < 1.15 && bDot < 0.05) {
            t -= edgeDarken;
          }
        }

        // Surface scratches (diagonal bright/dark micro-streaks)
        if (scratches > 0) {
          var sc = hash2(Math.floor(x * 0.6 + y * 0.4), Math.floor(y * 0.9 - x * 0.3), seed + 17);
          if (sc > 1 - scratches * 0.14) {
            t += 0.16;
          } else if (sc < scratches * 0.08) {
            t -= 0.14;
          }
        }

        // Forged pitting / dungeon grime speckles
        if (pitting > 0) {
          var pit = hash2(x, y, seed + 53);
          if (pit < pitting * 0.12) {
            t -= 0.22;
          }
        }

        // Fine pixel grain
        if (grainAmt > 0) {
          t += (hash2(x, y, seed) - 0.5) * 2 * grainAmt;
        }

        t = clamp(t, 0, 1);
        var colRgb = pickRampRgb(norm, t, x, y);
        if (rimLight) {
          colRgb = applyRimColor(colRgb, snx || rx * 0.4, sny || ry * 0.4, snz, rimLight, x, y);
        }
        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 3D shaded ellipsoid rasterizer (knuckles, pommels, shield bosses, mace heads)
  function shadedSphere(ctx, cx, cy, rx, ry, ramp, lightX, lightY, opts) {
    opts = opts || {};
    var norm = normalizeRamp(ramp);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var minX = Math.max(0, Math.floor(cx - rx - 1));
    var maxX = Math.min(w - 1, Math.ceil(cx + rx + 1));
    var minY = Math.max(0, Math.floor(cy - ry - 1));
    var maxY = Math.min(h - 1, Math.ceil(cy + ry + 1));
    var irx = rx > 0.01 ? 1 / rx : 1;
    var iry = ry > 0.01 ? 1 / ry : 1;

    var ldir = resolveLightDir(lightX, lightY, cx, cy, !!opts.lightIsDirection);
    var lx = ldir[0], ly = ldir[1], lz = ldir[2];
    var hx = lx, hy = ly, hz = lz + 1;
    var hlen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    hx /= hlen;
    hy /= hlen;
    hz /= hlen;

    var specAmt = opts.specular !== undefined ? opts.specular : 0.2;
    var specPow = opts.specPower || 14;
    var pitting = opts.pitting || 0;
    var grainAmt = opts.grain || 0;
    var seed = opts.seed !== undefined ? opts.seed : 307;
    var rimLight = opts.rimLight || null;
    var edgeDarken = opts.edgeDarken !== undefined ? opts.edgeDarken : 0.12;
    var shadeBias = opts.shadeBias || 0;
    var tintColor = opts.tintColor ? (Array.isArray(opts.tintColor) ? opts.tintColor : hexToRgb(opts.tintColor)) : null;
    var tintStrength = opts.tintStrength || 0;

    for (var y = minY; y <= maxY; y++) {
      var dy = (y - cy) * iry;
      var dy2 = dy * dy;
      if (dy2 > 1) continue;
      for (var x = minX; x <= maxX; x++) {
        var dx = (x - cx) * irx;
        var r2 = dx * dx + dy2;
        if (r2 > 1) continue;

        var nx = dx;
        var ny = dy;
        var nz = Math.sqrt(Math.max(0, 1 - r2));

        var ndotl = nx * lx + ny * ly + nz * lz;
        var t = clamp(0.12 + 0.86 * ((ndotl + 0.4) / 1.4) + shadeBias, 0, 1);

        if (specAmt > 0) {
          var ndoth = clamp(nx * hx + ny * hy + nz * hz, 0, 1);
          t = clamp(t + Math.pow(ndoth, specPow) * specAmt, 0, 1);
        }
        if (pitting > 0 && hash2(x, y, seed + 29) < pitting * 0.14) {
          t = clamp(t - 0.2, 0, 1);
        }
        if (grainAmt > 0) {
          t = clamp(t + (hash2(x, y, seed) - 0.5) * 2 * grainAmt, 0, 1);
        }
        if (edgeDarken > 0 && r2 > 0.65 && ndotl < 0.3) {
          t = clamp(t - edgeDarken * ((r2 - 0.65) / 0.35), 0, 1);
        }

        var colRgb = pickRampRgb(norm, t, x, y);
        if (tintColor && tintStrength > 0) {
          colRgb = mixRgb(colRgb, tintColor, tintStrength * nz);
        }
        if (rimLight) {
          colRgb = applyRimColor(colRgb, nx, ny, nz, rimLight, x, y);
        }
        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // =========================================================================
  // 3. RACE & GARMENT PALETTES
  // =========================================================================

  var SKIN_PALETTES = {
    ihminen: {
      ramp: [
        [42, 24, 17],    // deep shadow
        [72, 42, 30],    // crevice
        [108, 67, 48],   // dark
        [148, 99, 72],   // mid weathered
        [184, 132, 98],  // lit
        [214, 168, 134]  // highlight
      ],
      palm: [
        [44, 24, 18],
        [76, 44, 33],
        [114, 70, 54],
        [154, 102, 80],
        [188, 136, 108],
        [214, 170, 142]
      ],
      knuckle: [148, 78, 60],
      nail: [176, 148, 130],
      nailHi: [224, 202, 184],
      vein: [90, 68, 58],
      outline: [24, 14, 10],
      widthMod: 1.0,
      lengthMod: 1.0
    }
  };

  function getSkinPalette(raceId) {
    var key = (raceId || 'ihminen').toLowerCase();
    return SKIN_PALETTES[key] || SKIN_PALETTES.ihminen;
  }

  function getSleeveStyle(coat) {
    if (!coat) return 'none';
    var s = String(coat).toLowerCase();
    if (s === 'coat' || s === 'leather_coat' || s === 'leather' || s.indexOf('coat') >= 0 || s.indexOf('leather') >= 0) {
      return 'coat';
    }
    if (s === 'robe' || s === 'mage_robe' || s === 'robes' || s.indexOf('robe') >= 0 || s.indexOf('mage') >= 0) {
      return 'robe';
    }
    if (s === 'chainmail' || s === 'chain_tunic' || s === 'chain' || s === 'mail' || s.indexOf('chain') >= 0 || s.indexOf('mail') >= 0) {
      return 'chainmail';
    }
    return 'none';
  }

  // Shared garment & metal ramps
  var RAMP_LEATHER_DARK = [
    [20, 12, 8],
    [38, 23, 14],
    [62, 38, 23],
    [88, 56, 35],
    [118, 79, 50],
    [148, 104, 70]
  ];

  var RAMP_LEATHER_STRAP = [
    [28, 16, 10],
    [52, 30, 18],
    [80, 48, 28],
    [110, 68, 40],
    [140, 92, 56],
    [168, 118, 76]
  ];

  var RAMP_CLOTH_DARK = [
    [14, 12, 13],
    [26, 22, 24],
    [42, 36, 38],
    [60, 52, 54],
    [80, 70, 72]
  ];

  var RAMP_ROBE_INDIGO = [
    [10, 12, 24],
    [19, 24, 46],
    [32, 41, 76],
    [48, 61, 108],
    [70, 87, 144],
    [100, 120, 178]
  ];

  var RAMP_GOLD_TRIM = [
    [48, 34, 12],
    [88, 64, 22],
    [136, 102, 36],
    [182, 142, 58],
    [220, 184, 92],
    [248, 224, 148]
  ];

  var RAMP_IRON = [
    [24, 27, 32],
    [46, 51, 59],
    [74, 82, 94],
    [108, 118, 132],
    [148, 160, 176],
    [196, 208, 222]
  ];

  var RAMP_STEEL = [
    [30, 35, 42],
    [58, 66, 78],
    [94, 105, 120],
    [136, 150, 168],
    [182, 196, 214],
    [232, 240, 250]
  ];

  var RAMP_BRASS = [
    [40, 29, 13],
    [74, 54, 22],
    [114, 86, 36],
    [156, 122, 54],
    [196, 160, 82],
    [234, 206, 132]
  ];

  var RAMP_LINEN = [
    [36, 30, 24],
    [64, 54, 42],
    [96, 82, 65],
    [130, 114, 92],
    [162, 145, 120],
    [192, 176, 150]
  ];

  var RAMP_GAMBESON = [
    [22, 18, 16],
    [40, 33, 28],
    [62, 51, 43],
    [86, 72, 60],
    [112, 95, 80]
  ];

  // Build rimLight option object from hand opts
  function buildRimLight(opts, customAngle) {
    if (!opts) return null;
    if (opts.warmRim) {
      return {
        color: [255, 162, 58],
        angle: customAngle !== undefined ? customAngle : -Math.PI * 0.56,
        strength: typeof opts.warmRim === 'number' ? opts.warmRim : 0.72,
        power: 1.5
      };
    }
    if (opts.coolRim) {
      return {
        color: [115, 228, 255],
        angle: customAngle !== undefined ? customAngle : -Math.PI * 0.62,
        strength: typeof opts.coolRim === 'number' ? opts.coolRim : 0.62,
        power: 1.6
      };
    }
    return null;
  }

  // =========================================================================
  // 4. DETAILED FOREARM / SLEEVE RENDERER
  // =========================================================================

  // Helper: draw a circumferential leather strap + brass buckle across a forearm segment
  function drawForearmStrap(ctx, sx, sy, ux, uy, pxn, pyn, rad, strapHalfW, hasBuckle, rimLight) {
    // Drop shadow just beneath strap
    var shX0 = sx + ux * (strapHalfW + 0.8) - pxn * rad;
    var shY0 = sy + uy * (strapHalfW + 0.8) - pyn * rad;
    var shX1 = sx + ux * (strapHalfW + 0.8) + pxn * rad;
    var shY1 = sy + uy * (strapHalfW + 0.8) + pyn * rad;
    line(ctx, shX0, shY0, shX1, shY1, 'rgba(12,7,5,0.65)', 2);

    // Strap leather band across forearm width
    var bx0 = sx - pxn * (rad + 0.4);
    var by0 = sy - pyn * (rad + 0.4);
    var bx1 = sx + pxn * (rad + 0.4);
    var by1 = sy + pyn * (rad + 0.4);
    shadedCapsule(ctx, bx0, by0, bx1, by1, strapHalfW, strapHalfW, RAMP_LEATHER_STRAP, -Math.PI * 0.72, {
      grain: 0.08,
      specular: 0.12,
      rimLight: rimLight,
      edgeDarken: 0.18
    });

    // Tarnished brass buckle near upper-lit side of forearm
    if (hasBuckle) {
      var bkx = sx - pxn * (rad * 0.25);
      var bky = sy - pyn * (rad * 0.25);
      // Dark buckle recess
      rect(ctx, bkx - 2, bky - 2, 5, 5, '#1b120b');
      // Brass frame
      rect(ctx, bkx - 2, bky - 2, 5, 1, rgb(212, 178, 96));
      rect(ctx, bkx - 2, bky + 2, 5, 1, rgb(126, 94, 40));
      rect(ctx, bkx - 2, bky - 2, 1, 5, rgb(188, 152, 74));
      rect(ctx, bkx + 2, bky - 2, 1, 5, rgb(104, 76, 30));
      // Buckle tongue pin & glint
      line(ctx, bkx - 1, bky, bkx + 1, bky, rgb(168, 134, 60), 1);
      px(ctx, bkx - 2, bky - 2, rgb(246, 224, 146));
    }

    // Small tarnished brass rivets on strap ends
    var rvX = sx + pxn * (rad * 0.52);
    var rvY = sy + pyn * (rad * 0.52);
    px(ctx, rvX, rvY + 1, '#1c120a');
    px(ctx, rvX, rvY, rgb(198, 162, 82));
    px(ctx, rvX - 1, rvY - 1, rgb(236, 206, 130));
  }

  function drawForearmSleeve(ctx, wristX, wristY, endX, endY, wristRadius, endRadius, coat, raceId, opts) {
    opts = opts || {};
    var style = getSleeveStyle(coat);
    var skin = getSkinPalette(raceId);
    var rimLight = buildRimLight(opts);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    // Ensure forearm extends seamlessly past bottom edge (y = h - 1 = 111)
    var ex = endX;
    var ey = endY;
    var er = endRadius;
    var targetY = h + 4;
    if (ey < targetY && ey > wristY + 1) {
      var extT = (targetY - wristY) / (ey - wristY);
      ex = wristX + (endX - wristX) * extT;
      ey = targetY;
      er = wristRadius + (endRadius - wristRadius) * Math.min(extT, 1.45);
    }

    var vx = ex - wristX;
    var vy = ey - wristY;
    var len = Math.sqrt(vx * vx + vy * vy) || 1;
    var ux = vx / len;
    var uy = vy / len;
    var pxn = -uy;
    var pyn = ux;

    // 1. Base anatomical wrist skin (exposed where hand meets cuff)
    var skinLen = style === 'none' ? 0.54 : 0.24;
    var skinEndX = wristX + vx * skinLen;
    var skinEndY = wristY + vy * skinLen;
    var skinEndR = lerp(wristRadius, er, skinLen) * 0.96;

    shadedCapsule(ctx, wristX, wristY, skinEndX, skinEndY, wristRadius * 0.95, skinEndR, skin.ramp, -Math.PI * 0.72, {
      grain: 0.05,
      endShade1: -0.22,
      rimLight: rimLight,
      seed: 401
    });

    // Subtle anatomical ulna bone bump + wrist tendons
    var ulnaSide = opts.isLeftHand ? -1 : 1;
    var ulnaX = wristX + ux * 3 + pxn * (wristRadius * 0.55 * ulnaSide);
    var ulnaY = wristY + uy * 3 + pyn * (wristRadius * 0.55 * ulnaSide);
    shadedSphere(ctx, ulnaX, ulnaY, 2.6, 2.2, skin.ramp, ulnaX - 4, ulnaY - 5, {
      specular: 0.08,
      edgeDarken: 0.05,
      rimLight: rimLight
    });
    // Subtle wrist tendons running down into forearm
    var tColDark = rgb(skin.vein[0], skin.vein[1], skin.vein[2], 0.52);
    var tColHi = rgb(skin.ramp[4][0], skin.ramp[4][1], skin.ramp[4][2], 0.45);
    line(ctx, wristX - pxn * 2.2, wristY - pyn * 2.2,
      wristX + ux * (len * skinLen * 0.8) - pxn * 1.6,
      wristY + uy * (len * skinLen * 0.8) - pyn * 1.6, tColDark, 1);
    line(ctx, wristX - pxn * 1.2, wristY - pyn * 1.2,
      wristX + ux * (len * skinLen * 0.75) - pxn * 0.6,
      wristY + uy * (len * skinLen * 0.75) - pyn * 0.6, tColHi, 1);

    // 2. Render garment sleeve style from cuff to bottom edge
    if (style === 'coat') {
      // Dark under-tunic cuff peeking out above leather vambrace
      var cuff0X = wristX + vx * 0.14;
      var cuff0Y = wristY + vy * 0.14;
      var cuff1X = wristX + vx * 0.28;
      var cuff1Y = wristY + vy * 0.28;
      shadedCapsule(ctx, cuff0X, cuff0Y, cuff1X, cuff1Y,
        lerp(wristRadius, er, 0.14) + 1.0, lerp(wristRadius, er, 0.28) + 1.2,
        RAMP_CLOTH_DARK, -Math.PI * 0.72, { grain: 0.08, endShade0: -0.25, rimLight: rimLight });

      // Heavy coat sleeve folds at lower forearm extending past bottom edge
      var coatStartX = wristX + vx * 0.62;
      var coatStartY = wristY + vy * 0.62;
      shadedCapsule(ctx, coatStartX, coatStartY, ex, ey,
        lerp(wristRadius, er, 0.62) + 2.4, er + 3.2,
        RAMP_CLOTH_DARK, -Math.PI * 0.72, {
          grain: 0.1,
          creases: [
            { s: 0.22, depth: 0.28, width: 0.1, ridge: true },
            { s: 0.58, depth: 0.25, width: 0.11, ridge: true }
          ],
          rimLight: rimLight,
          seed: 419
        });

      // Stitched oiled dark brown leather vambrace/bracer
      var br0X = wristX + vx * 0.20;
      var br0Y = wristY + vy * 0.20;
      var br1X = wristX + vx * 0.72;
      var br1Y = wristY + vy * 0.72;
      var brR0 = lerp(wristRadius, er, 0.20) + 1.4;
      var brR1 = lerp(wristRadius, er, 0.72) + 2.2;

      // Cast shadow onto wrist above bracer edge
      line(ctx, br0X - pxn * brR0, br0Y - pyn * brR0, br0X + pxn * brR0, br0Y + pyn * brR0, 'rgba(14,8,6,0.75)', 2);

      shadedCapsule(ctx, br0X, br0Y, br1X, br1Y, brR0, brR1, RAMP_LEATHER_DARK, -Math.PI * 0.72, {
        grain: 0.09,
        specular: 0.14,
        specPower: 10,
        endShade0: 0.14,
        endShade1: -0.18,
        creases: [{ s: 0.45, depth: 0.12, width: 0.07 }],
        rimLight: rimLight,
        seed: 433
      });

      // Worn bevel highlight along upper lip of leather vambrace
      line(ctx, br0X - pxn * (brR0 * 0.75), br0Y - pyn * (brR0 * 0.75),
        br0X + pxn * (brR0 * 0.45), br0Y + pyn * (brR0 * 0.45),
        opts.warmRim ? rgb(235, 152, 74) : rgb(148, 104, 70), 1);

      // Saddle-stitching seam along vambrace edge
      for (var st = 0.26; st <= 0.68; st += 0.075) {
        var stX = wristX + vx * st + pxn * (lerp(brR0, brR1, (st - 0.2) / 0.52) * 0.35);
        var stY = wristY + vy * st + pyn * (lerp(brR0, brR1, (st - 0.2) / 0.52) * 0.35);
        px(ctx, stX, stY, rgb(162, 134, 96));
        px(ctx, stX + ux, stY + uy, '#1c100a');
      }

      // Two buckled leather wrist straps + tarnished brass buckles & rivets
      var s1X = wristX + vx * 0.34, s1Y = wristY + vy * 0.34;
      var s2X = wristX + vx * 0.56, s2Y = wristY + vy * 0.56;
      drawForearmStrap(ctx, s1X, s1Y, ux, uy, pxn, pyn, lerp(brR0, brR1, 0.27), 1.9, true, rimLight);
      drawForearmStrap(ctx, s2X, s2Y, ux, uy, pxn, pyn, lerp(brR0, brR1, 0.69), 1.9, true, rimLight);

    } else if (style === 'robe') {
      // Wide draped midnight-indigo arcane mage sleeve with sculpted folds & gold rune trim
      var rc0X = wristX + vx * 0.16;
      var rc0Y = wristY + vy * 0.16;
      var rR0 = lerp(wristRadius, er, 0.16) + 3.2;
      var rR1 = er + 6.0;

      // Dark shadowed inner sleeve opening around the wrist
      ellipse(ctx, rc0X - ux * 1.5, rc0Y - uy * 1.5, rR0 * 0.95, rR0 * 0.58, '#090a14');

      // Pixel-by-pixel draped woven indigo sleeve with longitudinal cloth folds & gold trim band
      var normIndigo = normalizeRamp(RAMP_ROBE_INDIGO);
      var normGold = normalizeRamp(RAMP_GOLD_TRIM);
      var maxRad = Math.max(rR0, rR1) + 2;
      var minX = Math.max(0, Math.floor(Math.min(rc0X, ex) - maxRad));
      var maxX = Math.min(w - 1, Math.ceil(Math.max(rc0X, ex) + maxRad));
      var minY = Math.max(0, Math.floor(Math.min(rc0Y, ey) - maxRad));
      var maxY = Math.min(h - 1, Math.ceil(Math.max(rc0Y, ey) + maxRad));

      var rvx = ex - rc0X;
      var rvy = ey - rc0Y;
      var rLen = Math.sqrt(rvx * rvx + rvy * rvy) || 1;
      var rux = rvx / rLen;
      var ruy = rvy / rLen;
      var rpx = -ruy;
      var rpy = rux;
      var lx = -0.64, ly = -0.58, lz = 0.50;

      for (var y = minY; y <= maxY; y++) {
        for (var x = minX; x <= maxX; x++) {
          var dx0 = x - rc0X;
          var dy0 = y - rc0Y;
          var along = dx0 * rux + dy0 * ruy;
          if (along < -1.2 || along > rLen + 2) continue;
          var s = clamp(along / rLen, 0, 1);
          var across = dx0 * rpx + dy0 * rpy;
          // Gentle scalloped sleeve flare along drapery
          var baseRad = lerp(rR0, rR1, s) + Math.sin(s * 9.0) * 0.7;
          if (Math.abs(across) > baseRad) continue;

          // Rounded cuff lip contour at s ~ 0
          var normAcross = across / baseRad;
          var cuffCurve = Math.sqrt(Math.max(0, 1 - normAcross * normAcross)) * 2.4;
          if (along < -cuffCurve * 0.55) continue;

          var nx = normAcross * rpx;
          var ny = normAcross * rpy;
          var nz = Math.sqrt(Math.max(0.05, 1 - normAcross * normAcross));

          // Sculpted longitudinal cloth folds (waves along across + slight diagonal twist)
          var foldPhase = normAcross * 6.4 + s * 2.2;
          var foldWave = Math.sin(foldPhase);
          var foldSlope = Math.cos(foldPhase) * 0.35;
          var fnx = nx + rpx * foldSlope;
          var fny = ny + rpy * foldSlope;

          var ndotl = fnx * lx + fny * ly + nz * lz;
          var t = clamp(0.16 + 0.76 * ((ndotl + 0.45) / 1.45) + foldWave * 0.14, 0, 1);

          // Woven cloth cross-hatch texture
          var weave = (((x + y) & 1) === 0 ? 0.03 : -0.03);
          t = clamp(t + weave, 0, 1);

          // Embroidered antique-gold arcane trim band near cuff (along 2.5..7.5 px)
          var inGoldBand = (along >= 2.2 && along <= 7.2);
          var inGoldBorder = (along >= 1.2 && along < 2.2) || (along > 7.2 && along <= 8.2);
          var colRgb;

          if (inGoldBand) {
            // Stitched pixel rune pattern inside the gold band
            var runeCellX = Math.floor((across + 30) * 0.9);
            var runeCellY = Math.floor(along - 2.2);
            var isRuneCut = ((runeCellX % 4 === 1) && (runeCellY === 2)) ||
                            ((runeCellX % 4 === 2) && (runeCellY === 1 || runeCellY === 3)) ||
                            ((runeCellX % 4 === 3) && (runeCellY === 2));
            if (isRuneCut) {
              colRgb = pickRampRgb(normIndigo, clamp(t * 0.55, 0, 1), x, y);
            } else {
              colRgb = pickRampRgb(normGold, clamp(t + 0.15, 0, 1), x, y);
            }
          } else if (inGoldBorder) {
            colRgb = pickRampRgb(normIndigo, clamp(t * 0.4, 0, 1), x, y);
          } else {
            // Subtle cuff lip highlight right at opening
            if (along < 1.2) t = clamp(t + 0.12, 0, 1);
            colRgb = pickRampRgb(normIndigo, t, x, y);
          }

          if (rimLight) {
            colRgb = applyRimColor(colRgb, fnx, fny, nz, rimLight, x, y);
          }
          ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
          ctx.fillRect(x, y, 1, 1);
        }
      }

    } else if (style === 'chainmail') {
      // Padded quilted gambeson cuff + narrow riveted leather wrist guard + interlocking steel mail rings!
      var g0X = wristX + vx * 0.13;
      var g0Y = wristY + vy * 0.13;
      var g1X = wristX + vx * 0.28;
      var g1Y = wristY + vy * 0.28;
      var gR0 = lerp(wristRadius, er, 0.13) + 1.0;
      var gR1 = lerp(wristRadius, er, 0.28) + 1.6;

      // Quilted padded gambeson under-cuff
      shadedCapsule(ctx, g0X, g0Y, g1X, g1Y, gR0, gR1, RAMP_GAMBESON, -Math.PI * 0.72, {
        grain: 0.08,
        creases: [{ s: 0.45, depth: 0.22, width: 0.14 }],
        rimLight: rimLight
      });

      // Chainmail body from s = 0.25 to bottom edge (ex, ey)
      var m0X = wristX + vx * 0.25;
      var m0Y = wristY + vy * 0.25;
      var mR0 = lerp(wristRadius, er, 0.25) + 1.9;
      var mR1 = er + 2.8;

      var mvx = ex - m0X;
      var mvy = ey - m0Y;
      var mLen = Math.sqrt(mvx * mvx + mvy * mvy) || 1;
      var mux = mvx / mLen;
      var muy = mvy / mLen;
      var mpx = -muy;
      var mpy = mux;

      var normSteel = normalizeRamp(RAMP_STEEL);
      var normIron = normalizeRamp(RAMP_IRON);
      var maxRadM = Math.max(mR0, mR1) + 2;
      var mMinX = Math.max(0, Math.floor(Math.min(m0X, ex) - maxRadM));
      var mMaxX = Math.min(w - 1, Math.ceil(Math.max(m0X, ex) + maxRadM));
      var mMinY = Math.max(0, Math.floor(Math.min(m0Y, ey) - maxRadM));
      var mMaxY = Math.min(h - 1, Math.ceil(Math.max(m0Y, ey) + maxRadM));
      var lxM = -0.62, lyM = -0.60, lzM = 0.50;

      for (var my = mMinY; my <= mMaxY; my++) {
        for (var mx = mMinX; mx <= mMaxX; mx++) {
          var mdx = mx - m0X;
          var mdy = my - m0Y;
          var mAlong = mdx * mux + mdy * muy;
          if (mAlong < -0.5 || mAlong > mLen + 2) continue;
          var ms = clamp(mAlong / mLen, 0, 1);
          var mAcross = mdx * mpx + mdy * mpy;
          var mr = lerp(mR0, mR1, ms);
          if (Math.abs(mAcross) > mr) continue;

          var na = mAcross / mr;
          var nzM = Math.sqrt(Math.max(0.05, 1 - na * na));
          var nxM = na * mpx;
          var nyM = na * mpy;
          var ndotlM = nxM * lxM + nyM * lyM + nzM * lzM;
          var baseTone = clamp(0.14 + 0.84 * ((ndotlM + 0.4) / 1.4), 0, 1);

          // Map cylinder arc-length angle for authentic curved interlocking chainmail rings!
          var arcCoord = Math.asin(clamp(na, -0.99, 0.99)) * mr;
          var row = Math.floor(mAlong / 2.8);
          var rowFrac = (mAlong / 2.8) - row;
          var stagger = (row & 1) ? 1.8 : 0;
          var colPos = (arcCoord + 60 + stagger) / 3.6;
          var colFrac = colPos - Math.floor(colPos);

          // Ring distance from cell center (0.5, 0.5)
          var rdx = (colFrac - 0.5) * 2;
          var rdy = (rowFrac - 0.5) * 2;
          var ringR = Math.sqrt(rdx * rdx + rdy * rdy);

          var colRgbM;
          if (ringR < 0.34) {
            // Dark shadowed hole inside each steel link
            colRgbM = pickRampRgb(normIron, clamp(baseTone * 0.18, 0, 1), mx, my);
          } else if (ringR < 0.88) {
            // Metallic link wire: top-left arc catches bright glint, lower-right shadowed
            var linkShade = (rdx < 0.1 && rdy < 0.15) ? 0.24 : -0.10;
            var specGlint = (rdx < -0.25 && rdy < -0.15 && ndotlM > 0.15) ? 0.22 : 0;
            var linkT = clamp(baseTone + linkShade + specGlint, 0, 1);
            colRgbM = pickRampRgb(normSteel, linkT, mx, my);
          } else {
            // Interlocking overlap crevice between rings
            colRgbM = pickRampRgb(normIron, clamp(baseTone * 0.42, 0, 1), mx, my);
          }

          if (rimLight) {
            colRgbM = applyRimColor(colRgbM, nxM, nyM, nzM, rimLight, mx, my);
          }
          ctx.fillStyle = rgb(colRgbM[0], colRgbM[1], colRgbM[2]);
          ctx.fillRect(mx, my, 1, 1);
        }
      }

      // Riveted leather wrist guard collar sealing the edge of the chainmail
      var wgX = wristX + vx * 0.24;
      var wgY = wristY + vy * 0.24;
      drawForearmStrap(ctx, wgX, wgY, ux, uy, pxn, pyn, lerp(wristRadius, er, 0.24) + 1.8, 2.1, false, rimLight);

    } else {
      // 'none': Weathered exposed forearm + worn rawhide wrist wrap + rolled homespun linen sleeve
      // Worn leather wrist-wrap bindings (2 overlapping angled strips)
      var w1X = wristX + vx * 0.15, w1Y = wristY + vy * 0.15;
      var w2X = wristX + vx * 0.27, w2Y = wristY + vy * 0.27;
      var wr1 = lerp(wristRadius, er, 0.15) + 0.6;
      var wr2 = lerp(wristRadius, er, 0.27) + 0.8;
      shadedCapsule(ctx,
        w1X - pxn * wr1 - ux * 1.1, w1Y - pyn * wr1 - uy * 1.1,
        w1X + pxn * wr1 + ux * 1.1, w1Y + pyn * wr1 + uy * 1.1,
        1.7, 1.7, RAMP_LEATHER_STRAP, -Math.PI * 0.72, { grain: 0.1, rimLight: rimLight });
      shadedCapsule(ctx,
        w2X - pxn * wr2 + ux * 0.8, w2Y - pyn * wr2 + uy * 0.8,
        w2X + pxn * wr2 - ux * 0.8, w2Y + pyn * wr2 - uy * 0.8,
        1.7, 1.7, RAMP_LEATHER_DARK, -Math.PI * 0.72, { grain: 0.1, rimLight: rimLight });

      // Rough rolled-up homespun linen sleeve starting lower down forearm to bottom edge
      var ln0X = wristX + vx * 0.48;
      var ln0Y = wristY + vy * 0.48;
      var lnR0 = lerp(wristRadius, er, 0.48) + 2.2;
      var lnR1 = er + 3.2;

      // Cast shadow from rolled linen cuff onto forearm skin
      line(ctx, ln0X - ux * 1.5 - pxn * lnR0, ln0Y - uy * 1.5 - pyn * lnR0,
        ln0X - ux * 1.5 + pxn * lnR0, ln0Y - uy * 1.5 + pyn * lnR0, 'rgba(18,12,8,0.68)', 2);

      shadedCapsule(ctx, ln0X, ln0Y, ex, ey, lnR0, lnR1, RAMP_LINEN, -Math.PI * 0.72, {
        grain: 0.12,
        creases: [
          { s: 0.16, depth: 0.24, width: 0.09, ridge: true },
          { s: 0.54, depth: 0.22, width: 0.11, ridge: true }
        ],
        rimLight: rimLight,
        seed: 461
      });

      // Chunky rolled linen cuff edge
      shadedCapsule(ctx,
        ln0X - pxn * (lnR0 * 0.94), ln0Y - pyn * (lnR0 * 0.94),
        ln0X + pxn * (lnR0 * 0.94), ln0Y + pyn * (lnR0 * 0.94),
        2.3, 2.3, RAMP_LINEN, -Math.PI * 0.72, { grain: 0.12, rimLight: rimLight });
    }
  }

  // =========================================================================
  // 5. ANATOMICAL FIRST-PERSON HAND RENDERER (TWO-LAYER SYSTEM)
  // =========================================================================

  // Helper: draw a subtle realistic pixel fingernail on a fingertip
  function drawFingernail(ctx, nx, ny, dx, dy, width, skin, warmRim, coolRim) {
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / len, uy = dy / len;
    var pxn = -uy, pyn = ux;
    var baseCol = rgb(skin.nail[0], skin.nail[1], skin.nail[2]);
    var hiCol = warmRim ? rgb(255, 206, 134) : (coolRim ? rgb(196, 244, 255) : rgb(skin.nailHi[0], skin.nailHi[1], skin.nailHi[2]));
    var edgeCol = rgb(skin.ramp[1][0], skin.ramp[1][1], skin.ramp[1][2]);

    // Base nail plate (2-3 px crisp cluster)
    px(ctx, nx - ux * 0.6, ny - uy * 0.6, edgeCol);
    px(ctx, nx, ny, baseCol);
    px(ctx, nx + ux * 0.8, ny + uy * 0.8, baseCol);
    if (width >= 2) {
      px(ctx, nx + pxn * 0.8, ny + pyn * 0.8, baseCol);
      px(ctx, nx - pxn * 0.7, ny - pyn * 0.7, hiCol);
    } else {
      px(ctx, nx - pxn * 0.5 + ux * 0.5, ny - pyn * 0.5 + uy * 0.5, hiCol);
    }
  }

  // Helper: draw one realistic curled gripping finger (knuckle + proximal + middle/distal + crevice + nail)
  function drawCurledFinger(ctx, kx, ky, mx, my, tx, ty, rK, rM, rT, skin, rimLight, opts) {
    opts = opts || {};
    var lightAng = opts.lightAngle !== undefined ? opts.lightAngle : -Math.PI * 0.72;
    var showNail = opts.showNail !== undefined ? opts.showNail : true;

    // 1. Proximal phalanx (metacarpal knuckle -> PIP joint)
    shadedCapsule(ctx, kx, ky, mx, my, rK, rM, skin.ramp, lightAng, {
      grain: 0.04,
      specular: 0.08,
      specPower: 10,
      endShade0: -0.06,
      creases: [{ s: 0.85, depth: 0.16, width: 0.14, ridge: true }],
      rimLight: rimLight,
      edgeDarken: 0.22,
      seed: opts.seed || 511
    });

    // 2. Subtle ruddy knuckle ridge at MCP & PIP joints
    shadedSphere(ctx, kx, ky, rK * 0.92, rK * 0.86, skin.ramp, kx - 5, ky - 6, {
      specular: 0.1,
      tintColor: skin.knuckle,
      tintStrength: 0.22,
      edgeDarken: 0.14,
      rimLight: rimLight
    });

    // 3. Middle & distal phalanx curling inward toward palm/grip
    shadedCapsule(ctx, mx, my, tx, ty, rM * 0.96, rT, skin.ramp, lightAng, {
      grain: 0.04,
      specular: 0.07,
      endShade1: -0.22,
      creases: [{ s: 0.52, depth: 0.15, width: 0.14 }],
      rimLight: rimLight,
      edgeDarken: 0.22,
      seed: (opts.seed || 511) + 7
    });

    // PIP joint bump highlight (gives authentic bony finger silhouette!)
    shadedSphere(ctx, mx, my, rM * 0.88, rM * 0.82, skin.ramp, mx - 5, my - 5, {
      specular: 0.14,
      tintColor: skin.knuckle,
      tintStrength: 0.16,
      edgeDarken: 0.08,
      rimLight: rimLight
    });

    // Subtle fingernail glint near curled tip
    if (showNail) {
      drawFingernail(ctx, tx + (mx - tx) * 0.18, ty + (my - ty) * 0.18, tx - mx, ty - my, rT >= 2.2 ? 2 : 1, skin, opts.warmRim, opts.coolRim);
    }

    // Crisp dark crevice line along lower edge separating fingers cleanly
    if (opts.creviceBelow) {
      var crvCol = rgb(skin.ramp[0][0], skin.ramp[0][1], skin.ramp[0][2]);
      line(ctx, mx + 0.5, my + rM * 0.92, tx + 0.5, ty + rT * 0.9, crvCol, 1);
    }
  }

  // Helper: draw an extended/semi-curled 3-phalanx finger for 'bare_ready'
  function drawArticulatedFinger(ctx, p0, p1, p2, p3, r0, r1, r2, r3, skin, rimLight, opts) {
    opts = opts || {};
    var lightAng = -Math.PI * 0.72;
    // Proximal phalanx
    shadedCapsule(ctx, p0[0], p0[1], p1[0], p1[1], r0, r1, skin.ramp, lightAng, {
      grain: 0.04,
      endShade0: -0.1,
      rimLight: rimLight,
      edgeDarken: 0.18,
      seed: opts.seed || 601
    });
    // Middle phalanx
    shadedCapsule(ctx, p1[0], p1[1], p2[0], p2[1], r1 * 0.96, r2, skin.ramp, lightAng, {
      grain: 0.04,
      rimLight: rimLight,
      edgeDarken: 0.18,
      seed: (opts.seed || 601) + 11
    });
    // Distal phalanx
    shadedCapsule(ctx, p2[0], p2[1], p3[0], p3[1], r2 * 0.95, r3, skin.ramp, lightAng, {
      grain: 0.03,
      specular: 0.1,
      rimLight: rimLight,
      edgeDarken: 0.16,
      seed: (opts.seed || 601) + 23
    });

    // Joint creases & subtle knuckle pads at PIP (p1) and DIP (p2)
    var crvCol = rgb(skin.ramp[1][0], skin.ramp[1][1], skin.ramp[1][2], 0.85);
    var vx1 = p2[0] - p0[0], vy1 = p2[1] - p0[1];
    var l1 = Math.sqrt(vx1 * vx1 + vy1 * vy1) || 1;
    var nx1 = -vy1 / l1, ny1 = vx1 / l1;
    line(ctx, p1[0] - nx1 * (r1 * 0.6), p1[1] - ny1 * (r1 * 0.6),
      p1[0] + nx1 * (r1 * 0.6), p1[1] + ny1 * (r1 * 0.6), crvCol, 1);
    line(ctx, p2[0] - nx1 * (r2 * 0.55), p2[1] - ny1 * (r2 * 0.55),
      p2[0] + nx1 * (r2 * 0.55), p2[1] + ny1 * (r2 * 0.55), crvCol, 1);

    // Fingernail on distal tip
    drawFingernail(ctx, p3[0] - (p3[0] - p2[0]) * 0.15, p3[1] - (p3[1] - p2[1]) * 0.15,
      p3[0] - p2[0], p3[1] - p2[1], r3 >= 2.0 ? 2 : 1, skin, opts.warmRim, opts.coolRim);
  }

  // Helper: draw opposable thumb (thenar base + proximal + distal + thumbnail)
  function drawOpposableThumb(ctx, b0, j1, j2, tip, r0, r1, r2, r3, skin, rimLight, opts) {
    opts = opts || {};
    var lightAng = opts.lightAngle !== undefined ? opts.lightAngle : -Math.PI * 0.68;

    // Cast shadow under distal thumb onto weapon shaft / index finger
    if (opts.castShadow) {
      line(ctx, j2[0], j2[1] + r2 * 0.85, tip[0], tip[1] + r3 * 0.9, 'rgba(18,10,7,0.68)', 2);
    }

    // Thenar pad / metacarpal
    shadedCapsule(ctx, b0[0], b0[1], j1[0], j1[1], r0, r1, skin.ramp, lightAng, {
      grain: 0.04,
      endShade0: -0.14,
      rimLight: rimLight,
      edgeDarken: 0.18,
      seed: 701
    });
    // Proximal phalanx
    shadedCapsule(ctx, j1[0], j1[1], j2[0], j2[1], r1 * 0.96, r2, skin.ramp, lightAng, {
      grain: 0.04,
      specular: 0.09,
      rimLight: rimLight,
      edgeDarken: 0.2,
      seed: 713
    });
    // Distal phalanx
    shadedCapsule(ctx, j2[0], j2[1], tip[0], tip[1], r2 * 0.95, r3, skin.ramp, lightAng, {
      grain: 0.03,
      specular: 0.12,
      rimLight: rimLight,
      edgeDarken: 0.18,
      seed: 727
    });

    // IP joint knuckle mound & skin crease
    shadedSphere(ctx, j2[0], j2[1], r2 * 0.88, r2 * 0.82, skin.ramp, j2[0] - 4, j2[1] - 5, {
      specular: 0.12,
      tintColor: skin.knuckle,
      tintStrength: 0.16,
      rimLight: rimLight
    });
    var crv = rgb(skin.ramp[1][0], skin.ramp[1][1], skin.ramp[1][2], 0.8);
    px(ctx, j2[0], j2[1] + 1, crv);

    // Realistic thumbnail on upper-outer face of distal phalanx
    var nailX = lerp(j2[0], tip[0], 0.65);
    var nailY = lerp(j2[1], tip[1], 0.65) - 0.6;
    drawFingernail(ctx, nailX, nailY, tip[0] - j2[0], tip[1] - j2[1], 2, skin, opts.warmRim, opts.coolRim);
  }

  // Layer 1 (BACK): Forearm/sleeve, wrist, palm heel, inner recessed palm pocket
  // Drawn BEFORE the weapon shaft/hilt so weapons sit nestled inside the fist.
  function drawHandBack(ctx, pose, cx, cy, opts) {
    opts = opts || {};
    var skin = getSkinPalette(opts.raceId);
    var s = (opts.handScale || 1.0);
    var wm = skin.widthMod * s;
    var lm = skin.lengthMod * s;
    var rimLight = buildRimLight(opts);
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    if (pose === 'grip_diagonal') {
      // Right forearm entering cleanly from bottom-right to wrist
      drawForearmSleeve(
        ctx,
        cx + 8 * s, cy + 16 * s,
        cx + 22 * s, Math.max(h + 3, 114),
        7.5 * wm, 11.4 * wm,
        opts.coat, opts.raceId, opts
      );

      // Recessed dark inner palm & thenar/hypothenar cradle behind the diagonal hilt
      var palmPts = [
        [cx + 12 * wm, cy + 13 * s],
        [cx + 3 * wm, cy + 16 * s],
        [cx - 6 * wm, cy + 5 * s],
        [cx - 8 * wm, cy - 5 * s],
        [cx + 4 * wm, cy - 9 * s],
        [cx + 12 * wm, cy - 3 * s],
        [cx + 14 * wm, cy + 7 * s]
      ];
      shadedPolygon(ctx, palmPts, skin.palm, cx - 14, cy - 16, {
        shadeBias: -0.22,
        bevel: 2.0,
        grain: 0.05,
        edgeDarken: 0.2,
        rimLight: rimLight,
        seed: 801
      });

      // Deep occlusion crevice where the weapon grip rests against the palm
      line(ctx, cx - 5 * s, cy - 6 * s, cx + 6 * s, cy + 8 * s, rgb(skin.ramp[0][0], skin.ramp[0][1], skin.ramp[0][2], 0.8), Math.max(2, Math.round(4 * s)));

      // Subtle lower pinky heel pad & inner thumb web peeking behind grip
      shadedSphere(ctx, cx - 5.5 * wm, cy + 3.5 * s, 4.2 * wm, 5.0 * s, skin.palm, cx - 12, cy - 6, {
        shadeBias: -0.1,
        rimLight: rimLight
      });

    } else if (pose === 'grip_vertical') {
      // Right forearm entering from bottom-right for upright torch grip
      drawForearmSleeve(
        ctx,
        cx + 6 * s, cy + 16 * s,
        cx + 18 * s, Math.max(h + 3, 114),
        7.4 * wm, 11.2 * wm,
        opts.coat, opts.raceId, opts
      );

      // Recessed inner palm behind vertical torch shaft
      var vPalmPts = [
        [cx + 11 * wm, cy + 14 * s],
        [cx + 1 * wm, cy + 16 * s],
        [cx - 7 * wm, cy + 11 * s],
        [cx - 7 * wm, cy - 8 * s],
        [cx + 4 * wm, cy - 11 * s],
        [cx + 12 * wm, cy - 6 * s]
      ];
      shadedPolygon(ctx, vPalmPts, skin.palm, cx - 8, cy - 22, {
        shadeBias: -0.2,
        bevel: 1.8,
        grain: 0.05,
        rimLight: rimLight,
        seed: 811
      });

      // Deep vertical occlusion behind torch wood
      line(ctx, cx - 1 * s, cy - 9 * s, cx + 1 * s, cy + 12 * s, rgb(skin.ramp[0][0], skin.ramp[0][1], skin.ramp[0][2], 0.8), Math.max(2, Math.round(4 * s)));

    } else if (pose === 'grip_bow') {
      // Archer's bow-hand forearm from bottom-right
      drawForearmSleeve(
        ctx,
        cx + 10 * s, cy + 14 * s,
        cx + 24 * s, Math.max(h + 3, 114),
        7.2 * wm, 11.0 * wm,
        opts.coat, opts.raceId, opts
      );

      // Stitched leather archery bracer guard along the inner forearm (protects from bowstring slap!)
      var br0x = cx + 12 * s, br0y = cy + 18 * s;
      var br1x = cx + 19 * s, br1y = cy + 34 * s;
      shadedCapsule(ctx, br0x, br0y, br1x, br1y, 7.6 * wm, 9.0 * wm, RAMP_LEATHER_DARK, -Math.PI * 0.72, {
        grain: 0.09,
        specular: 0.14,
        rimLight: rimLight,
        seed: 823
      });
      // Lacing straps on archery bracer
      var bvx = br1x - br0x, bvy = br1y - br0y;
      var blen = Math.sqrt(bvx * bvx + bvy * bvy) || 1;
      var bux = bvx / blen, buy = bvy / blen;
      var bpx = -buy, bpy = bux;
      drawForearmStrap(ctx, lerp(br0x, br1x, 0.25), lerp(br0y, br1y, 0.25), bux, buy, bpx, bpy, 7.9 * wm, 1.5, false, rimLight);
      drawForearmStrap(ctx, lerp(br0x, br1x, 0.70), lerp(br0y, br1y, 0.70), bux, buy, bpx, bpy, 8.6 * wm, 1.5, true, rimLight);

      // Palm heel bracing the vertical bow riser from the right/back
      var bPalmPts = [
        [cx + 12 * wm, cy + 14 * s],
        [cx + 3 * wm, cy + 14 * s],
        [cx - 3 * wm, cy + 8 * s],
        [cx - 3 * wm, cy - 6 * s],
        [cx + 6 * wm, cy - 8 * s],
        [cx + 12 * wm, cy + 1 * s]
      ];
      shadedPolygon(ctx, bPalmPts, skin.palm, cx - 10, cy - 14, {
        shadeBias: -0.14,
        bevel: 1.8,
        grain: 0.05,
        rimLight: rimLight,
        seed: 829
      });

    } else if (pose === 'shield_brace') {
      // LEFT HAND entering from bottom-left bracing inside/bottom edge of angled shield
      var endLeftX = clamp(cx - 16 * s, 8, 34);
      var leftOpts = {
        raceId: opts.raceId,
        coat: opts.coat,
        warmRim: opts.warmRim,
        coolRim: opts.coolRim,
        isLeftHand: true
      };
      drawForearmSleeve(
        ctx,
        cx + 2 * s, cy + 8 * s,
        endLeftX, Math.max(h + 3, 114),
        7.5 * wm, 11.4 * wm,
        opts.coat, opts.raceId, leftOpts
      );

      // Heavy riveted leather enarme shield arm-strap across the left forearm
      var svx = endLeftX - (cx + 2 * s);
      var svy = Math.max(h + 3, 114) - (cy + 8 * s);
      var slen = Math.sqrt(svx * svx + svy * svy) || 1;
      var sux = svx / slen, suy = svy / slen;
      var spx = -suy, spy = sux;
      var strapX = (cx + 2 * s) + svx * 0.34;
      var strapY = (cy + 8 * s) + svy * 0.34;
      drawForearmStrap(ctx, strapX, strapY, sux, suy, spx, spy, 9.2 * wm, 2.3, true, rimLight);

      // Deep cast shadow from shield lower edge onto upper left forearm
      shadedCapsule(ctx, cx - 8 * s, cy + 4 * s, cx + 10 * s, cy + 8 * s, 2.6 * s, 2.6 * s, RAMP_CLOTH_DARK, -Math.PI * 0.7, {
        shadeBias: -0.35
      });

    } else {
      // 'bare_ready': Complete forearm & anatomical wrist with tendons
      drawForearmSleeve(
        ctx,
        cx + 8 * s, cy + 19 * s,
        cx + 22 * s, Math.max(h + 3, 114),
        7.4 * wm, 11.6 * wm,
        opts.coat, opts.raceId, opts
      );

      // Anatomical wrist bridge with visible radial/palmar tendons entering the palm heel
      shadedCapsule(ctx, cx + 4 * s, cy + 11 * s, cx + 9 * s, cy + 21 * s, 6.8 * wm, 7.5 * wm, skin.ramp, -Math.PI * 0.72, {
        grain: 0.04,
        rimLight: rimLight,
        seed: 853
      });
      var tendShadow = rgb(skin.vein[0], skin.vein[1], skin.vein[2], 0.65);
      var tendHi = rgb(skin.ramp[4][0], skin.ramp[4][1], skin.ramp[4][2], 0.65);
      line(ctx, cx + 2 * s, cy + 12 * s, cx + 6 * s, cy + 22 * s, tendShadow, 1);
      line(ctx, cx + 3 * s, cy + 12 * s, cx + 7 * s, cy + 22 * s, tendHi, 1);
      line(ctx, cx + 5.5 * s, cy + 12 * s, cx + 9.5 * s, cy + 22 * s, tendShadow, 1);
      line(ctx, cx + 6.5 * s, cy + 12 * s, cx + 10.5 * s, cy + 22 * s, tendHi, 1);
    }
  }

  // Layer 2 (FRONT): Wrapped anatomical fingers, knuckles, creases, fingernails & opposable thumb
  // Drawn AFTER the weapon shaft/hilt so the hand convincingly clasps the weapon.
  function drawHandFront(ctx, pose, cx, cy, opts) {
    opts = opts || {};
    var skin = getSkinPalette(opts.raceId);
    var s = (opts.handScale || 1.0);
    var wm = skin.widthMod * s;
    var lm = skin.lengthMod * s;
    var isMage = (opts.classId || '').toLowerCase() === 'maagi';
    var rimLight = buildRimLight(opts);
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    if (pose === 'grip_diagonal') {
      // Outer dorsal hand ridge seamlessly joining wrist to the 4 curled knuckles
      shadedCapsule(ctx, cx + 10.5 * wm, cy + 14 * s, cx + 10.2 * wm, cy - 4 * s,
        4.6 * wm, 4.0 * wm, skin.ramp, -Math.PI * 0.72, {
          grain: 0.05,
          endShade0: -0.14,
          rimLight: rimLight,
          seed: 901
        });

      // 4 individually shaded curled fingers (pinky -> ring -> middle -> index)
      // Pinky (lowest, smallest)
      drawCurledFinger(ctx,
        cx + 11.4 * wm, cy + 9.6 * s,
        cx + 7.4 * wm, cy + 11.4 * s,
        cx + 2.4 * wm, cy + 11.2 * s,
        2.7 * wm, 2.3 * wm, 1.8 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 911, creviceBelow: false });

      // Ring finger
      drawCurledFinger(ctx,
        cx + 11.8 * wm, cy + 4.8 * s,
        cx + 6.2 * wm, cy + 6.9 * s,
        cx - 0.2 * wm, cy + 7.2 * s,
        3.0 * wm, 2.6 * wm, 2.0 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 919, creviceBelow: true });

      // Middle finger (broadest, strongest curl)
      drawCurledFinger(ctx,
        cx + 11.2 * wm, cy - 0.3 * s,
        cx + 4.5 * wm, cy + 2.0 * s,
        cx - 2.8 * wm, cy + 2.7 * s,
        3.3 * wm, 2.8 * wm, 2.2 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 929, creviceBelow: true });

      // Index finger (uppermost gripping digit)
      drawCurledFinger(ctx,
        cx + 9.4 * wm, cy - 5.3 * s,
        cx + 2.2 * wm, cy - 3.0 * s,
        cx - 4.8 * wm, cy - 1.6 * s,
        3.2 * wm, 2.7 * wm, 2.1 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 937, creviceBelow: true });

      // Opposable thumb wrapping over the upper-left side of the weapon grip
      drawOpposableThumb(ctx,
        [cx - 5.8 * wm, cy + 2.2 * s],
        [cx - 8.2 * wm, cy - 4.4 * s],
        [cx - 5.2 * wm, cy - 9.4 * s],
        [cx + 1.4 * wm, cy - 9.6 * s],
        3.8 * wm, 3.3 * wm, 2.9 * wm, 2.3 * wm,
        skin, rimLight, { castShadow: true, warmRim: opts.warmRim, coolRim: opts.coolRim });

    } else if (pose === 'grip_vertical') {
      // Torch firelight rim (stronger upward angle when warmRim is enabled)
      var torchRim = opts.warmRim ? {
        color: [255, 168, 56],
        angle: -Math.PI * 0.5,
        strength: 0.85,
        power: 1.35
      } : rimLight;

      // Outer right dorsal hand connection from wrist to knuckles
      shadedCapsule(ctx, cx + 8.5 * wm, cy + 14.5 * s, cx + 9.8 * wm, cy - 5.5 * s,
        4.6 * wm, 4.1 * wm, skin.ramp, -Math.PI * 0.65, {
          grain: 0.05,
          rimLight: torchRim,
          seed: 941
        });

      // 4 horizontally wrapped curled fingers stacked vertically along the torch shaft
      // Pinky
      drawCurledFinger(ctx,
        cx + 9.0 * wm, cy + 9.4 * s,
        cx + 2.8 * wm, cy + 10.2 * s,
        cx - 4.6 * wm, cy + 9.6 * s,
        2.7 * wm, 2.3 * wm, 1.9 * wm,
        skin, torchRim, { lightAngle: -Math.PI * 0.62, warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 947, creviceBelow: false });

      // Ring
      drawCurledFinger(ctx,
        cx + 10.0 * wm, cy + 4.7 * s,
        cx + 2.6 * wm, cy + 5.5 * s,
        cx - 6.0 * wm, cy + 4.8 * s,
        3.0 * wm, 2.6 * wm, 2.1 * wm,
        skin, torchRim, { lightAngle: -Math.PI * 0.62, warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 953, creviceBelow: true });

      // Middle
      drawCurledFinger(ctx,
        cx + 10.4 * wm, cy - 0.3 * s,
        cx + 2.2 * wm, cy + 0.4 * s,
        cx - 6.8 * wm, cy - 0.2 * s,
        3.3 * wm, 2.8 * wm, 2.3 * wm,
        skin, torchRim, { lightAngle: -Math.PI * 0.62, warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 967, creviceBelow: true });

      // Index (catches bright overhead flame light!)
      drawCurledFinger(ctx,
        cx + 9.6 * wm, cy - 5.5 * s,
        cx + 2.0 * wm, cy - 4.9 * s,
        cx - 6.2 * wm, cy - 5.1 * s,
        3.2 * wm, 2.8 * wm, 2.2 * wm,
        skin, torchRim, { lightAngle: -Math.PI * 0.56, warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 971, creviceBelow: true });

      // Opposable thumb locking firmly across the top of the index & torch shaft
      drawOpposableThumb(ctx,
        [cx + 8.6 * wm, cy - 7.8 * s],
        [cx + 5.8 * wm, cy - 10.6 * s],
        [cx + 0.0 * wm, cy - 11.6 * s],
        [cx - 6.0 * wm, cy - 9.8 * s],
        3.5 * wm, 3.2 * wm, 2.9 * wm, 2.4 * wm,
        skin, torchRim, { lightAngle: -Math.PI * 0.52, castShadow: true, warmRim: opts.warmRim, coolRim: opts.coolRim });

      // Dedicated crisp firelight specular rim pixels when opts.warmRim is true
      if (opts.warmRim) {
        var fireBright = rgb(255, 212, 114);
        var fireMid = rgb(255, 146, 42);
        // Top of thumb arc
        line(ctx, cx - 4.5 * wm, cy - 12.2 * s, cx + 4.2 * wm, cy - 13.4 * s, fireBright, 1);
        line(ctx, cx - 5.5 * wm, cy - 11.4 * s, cx + 5.2 * wm, cy - 12.4 * s, fireMid, 1);
        // Upper index knuckle ridge
        line(ctx, cx + 5.5 * wm, cy - 8.2 * s, cx + 10.2 * wm, cy - 7.4 * s, fireBright, 1);
        // Upper lip of wrist cuff catching warm torchlight
        line(ctx, cx + 2.5 * wm, cy + 19.5 * s, cx + 12.5 * wm, cy + 17.5 * s, fireMid, 1);
      }

    } else if (pose === 'grip_bow') {
      // Outer hand edge connecting wrist to bow grip knuckles
      shadedCapsule(ctx, cx + 9.2 * wm, cy + 13 * s, cx + 9.4 * wm, cy - 3.5 * s,
        4.2 * wm, 3.8 * wm, skin.ramp, -Math.PI * 0.72, {
          grain: 0.05,
          rimLight: rimLight,
          seed: 977
        });

      // 4 fingers bracing the vertical bow riser beneath the nocked arrow shaft
      drawCurledFinger(ctx,
        cx + 8.6 * wm, cy + 10.2 * s,
        cx + 2.2 * wm, cy + 11.0 * s,
        cx - 3.8 * wm, cy + 10.2 * s,
        2.5 * wm, 2.2 * wm, 1.8 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 983, creviceBelow: false });

      drawCurledFinger(ctx,
        cx + 9.4 * wm, cy + 5.8 * s,
        cx + 2.2 * wm, cy + 6.4 * s,
        cx - 4.8 * wm, cy + 5.6 * s,
        2.8 * wm, 2.5 * wm, 2.0 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 991, creviceBelow: true });

      drawCurledFinger(ctx,
        cx + 9.8 * wm, cy + 1.1 * s,
        cx + 2.0 * wm, cy + 1.6 * s,
        cx - 5.2 * wm, cy + 0.9 * s,
        3.1 * wm, 2.6 * wm, 2.1 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 997, creviceBelow: true });

      drawCurledFinger(ctx,
        cx + 9.0 * wm, cy - 3.5 * s,
        cx + 1.8 * wm, cy - 3.3 * s,
        cx - 4.8 * wm, cy - 3.8 * s,
        3.0 * wm, 2.6 * wm, 2.0 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 1009, creviceBelow: true });

      // Opposable thumb forming stable arrow rest shelf just below the arrow pass
      drawOpposableThumb(ctx,
        [cx + 7.2 * wm, cy - 5.4 * s],
        [cx + 4.4 * wm, cy - 7.8 * s],
        [cx - 0.4 * wm, cy - 8.4 * s],
        [cx - 4.4 * wm, cy - 7.6 * s],
        3.1 * wm, 2.9 * wm, 2.6 * wm, 2.1 * wm,
        skin, rimLight, { castShadow: true, warmRim: opts.warmRim, coolRim: opts.coolRim });

    } else if (pose === 'shield_brace') {
      // Compact braced LEFT HAND + riveted leather rim-grip peeking at lower-left shield edge
      // Riveted leather rim-clamp / grip tab
      shadedCapsule(ctx, cx - 5 * s, cy + 1 * s, cx + 6 * s, cy + 4 * s,
        3.6 * s, 3.2 * s, RAMP_LEATHER_DARK, -Math.PI * 0.72, {
          grain: 0.09,
          rimLight: rimLight
        });
      // Two bright iron rivets on the leather shield brace
      px(ctx, cx - 2 * s, cy + 2.5 * s, '#1a1d22');
      px(ctx, cx - 2 * s, cy + 1.5 * s, rgb(186, 198, 214));
      px(ctx, cx + 3 * s, cy + 4.0 * s, '#1a1d22');
      px(ctx, cx + 3 * s, cy + 3.0 * s, rgb(186, 198, 214));

      // Three tense curled left-hand fingers clutching the lower-left grip
      drawCurledFinger(ctx,
        cx - 3.2 * wm, cy + 5.2 * s,
        cx + 0.6 * wm, cy + 4.8 * s,
        cx + 3.6 * wm, cy + 2.8 * s,
        2.5 * wm, 2.2 * wm, 1.8 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 1013, showNail: false });
      drawCurledFinger(ctx,
        cx - 5.4 * wm, cy + 2.6 * s,
        cx - 1.4 * wm, cy + 2.2 * s,
        cx + 1.8 * wm, cy + 0.4 * s,
        2.6 * wm, 2.3 * wm, 1.9 * wm,
        skin, rimLight, { warmRim: opts.warmRim, coolRim: opts.coolRim, seed: 1019, showNail: false });

    } else {
      // 'bare_ready': Complete iconic Daggerfall first-person bare combat / spellcasting hand!
      // Auto-draw forearm/sleeve if drawHandBack wasn't called beforehand
      var checkX = clamp(Math.round(cx + 20 * s), 0, (ctx.canvas ? ctx.canvas.width : VM_SIZE) - 1);
      var checkY = clamp(h - 2, 0, h - 1);
      try {
        var sample = ctx.getImageData(checkX, checkY, 1, 1).data;
        if (sample[3] < 40) {
          drawHandBack(ctx, 'bare_ready', cx, cy, opts);
        }
      } catch (e) {
        // Fallback if canvas cannot be read
      }

      // For mages, add subtle arcane fingertip rim light unless warmRim is explicitly set
      var bareRim = rimLight;
      if (isMage && !bareRim) {
        bareRim = {
          color: [120, 226, 255],
          angle: -Math.PI * 0.55,
          strength: 0.62,
          power: 1.4
        };
      }
      var bareCool = opts.coolRim || (isMage && !opts.warmRim);

      // 1. Sculpted anatomical palm (slightly cupped/concave hollow)
      var openPalmPts = [
        [cx - 7.5 * wm, cy + 5.5 * s],
        [cx - 8.0 * wm, cy - 5.5 * s],
        [cx - 1.0 * wm, cy - 9.0 * s],
        [cx + 6.5 * wm, cy - 7.2 * s],
        [cx + 11.8 * wm, cy - 2.0 * s],
        [cx + 12.2 * wm, cy + 9.5 * s],
        [cx + 7.0 * wm, cy + 15.8 * s],
        [cx - 1.5 * wm, cy + 14.5 * s]
      ];
      shadedPolygon(ctx, openPalmPts, skin.palm, cx - 18, cy - 22, {
        concave: true,
        bevel: 2.6,
        bevelStrength: 0.28,
        grain: 0.04,
        rimLight: bareRim,
        seed: 1031
      });

      // Thenar eminence (fleshy thumb-base muscle pad) & Hypothenar heel pad
      shadedSphere(ctx, cx - 3.6 * wm, cy + 7.2 * s, 5.4 * wm, 6.4 * s, skin.palm, cx - 14, cy - 6, {
        specular: 0.08,
        edgeDarken: 0.08,
        rimLight: bareRim
      });
      shadedSphere(ctx, cx + 8.6 * wm, cy + 7.6 * s, 4.0 * wm, 5.8 * s, skin.palm, cx - 6, cy - 6, {
        shadeBias: -0.06,
        edgeDarken: 0.12,
        rimLight: bareRim
      });

      // 4 subtle metacarpal knuckle pads across upper palm
      shadedSphere(ctx, cx - 5.8 * wm, cy - 5.4 * s, 3.0 * wm, 2.5 * s, skin.palm, cx - 10, cy - 12, { tintColor: skin.knuckle, tintStrength: 0.14 });
      shadedSphere(ctx, cx - 0.2 * wm, cy - 7.2 * s, 3.1 * wm, 2.6 * s, skin.palm, cx - 6, cy - 14, { tintColor: skin.knuckle, tintStrength: 0.14 });
      shadedSphere(ctx, cx + 5.2 * wm, cy - 5.8 * s, 2.9 * wm, 2.4 * s, skin.palm, cx, cy - 12, { tintColor: skin.knuckle, tintStrength: 0.14 });
      shadedSphere(ctx, cx + 9.6 * wm, cy - 2.4 * s, 2.6 * wm, 2.2 * s, skin.palm, cx + 4, cy - 8, { tintColor: skin.knuckle, tintStrength: 0.14 });

      // Crisp 1px anatomical palm creases (life line, head line, heart line)
      var palmLineCol = rgb(skin.ramp[1][0], skin.ramp[1][1], skin.ramp[1][2], 0.85);
      var palmLineHi = rgb(skin.palm[4][0], skin.palm[4][1], skin.palm[4][2], 0.45);
      // Life line arcing around thenar pad
      line(ctx, cx - 5.0 * wm, cy + 0.5 * s, cx + 0.2 * wm, cy + 5.2 * s, palmLineCol, 1);
      line(ctx, cx + 0.2 * wm, cy + 5.2 * s, cx + 1.8 * wm, cy + 12.2 * s, palmLineCol, 1);
      // Head line across center hollow
      line(ctx, cx - 5.2 * wm, cy + 0.2 * s, cx + 5.8 * wm, cy + 2.5 * s, palmLineCol, 1);
      // Heart line beneath knuckles
      line(ctx, cx - 1.5 * wm, cy - 3.0 * s, cx + 8.5 * wm, cy - 0.5 * s, palmLineCol, 1);
      line(ctx, cx - 1.5 * wm, cy - 2.0 * s, cx + 7.5 * wm, cy + 0.4 * s, palmLineHi, 1);

      // 2. Four articulated anatomical fingers + opposable thumb
      var fOpts = { warmRim: opts.warmRim, coolRim: bareCool };
      if (isMage) {
        // Mystic spellcasting pose: fingers gracefully splayed & arched cradling arcane power
        drawArticulatedFinger(ctx,
          [cx + 9.8 * wm, cy - 2.6 * s],
          [cx + 13.8 * wm, cy - 10.6 * lm],
          [cx + 15.8 * wm, cy - 17.0 * lm],
          [cx + 14.0 * wm, cy - 21.8 * lm],
          2.6 * wm, 2.2 * wm, 1.9 * wm, 1.5 * wm,
          skin, bareRim, { seed: 1049, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx + 5.2 * wm, cy - 6.0 * s],
          [cx + 6.4 * wm, cy - 16.2 * lm],
          [cx + 5.2 * wm, cy - 23.2 * lm],
          [cx + 2.2 * wm, cy - 26.8 * lm],
          2.9 * wm, 2.5 * wm, 2.1 * wm, 1.7 * wm,
          skin, bareRim, { seed: 1051, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx - 0.4 * wm, cy - 7.6 * s],
          [cx - 1.2 * wm, cy - 18.8 * lm],
          [cx - 2.2 * wm, cy - 26.8 * lm],
          [cx - 4.6 * wm, cy - 30.8 * lm],
          3.1 * wm, 2.7 * wm, 2.3 * wm, 1.8 * wm,
          skin, bareRim, { seed: 1061, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx - 6.2 * wm, cy - 5.6 * s],
          [cx - 10.4 * wm, cy - 15.6 * lm],
          [cx - 12.2 * wm, cy - 23.4 * lm],
          [cx - 9.8 * wm, cy - 28.8 * lm],
          3.0 * wm, 2.6 * wm, 2.2 * wm, 1.8 * wm,
          skin, bareRim, { seed: 1063, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        // Splayed arched mage thumb
        drawOpposableThumb(ctx,
          [cx - 6.8 * wm, cy + 5.8 * s],
          [cx - 13.8 * wm, cy - 1.2 * s],
          [cx - 17.8 * wm, cy - 8.8 * lm],
          [cx - 16.8 * wm, cy - 15.2 * lm],
          4.0 * wm, 3.2 * wm, 2.7 * wm, 2.1 * wm,
          skin, bareRim, { warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        // Faint arcane shimmer on mage fingertips
        var tipGlow = opts.warmRim ? rgb(255, 206, 118) : rgb(168, 242, 255);
        px(ctx, cx - 9.8 * wm, cy - 29.8 * lm, tipGlow);
        px(ctx, cx - 4.6 * wm, cy - 31.8 * lm, tipGlow);
        px(ctx, cx + 2.2 * wm, cy - 27.6 * lm, tipGlow);
        px(ctx, cx + 14.0 * wm, cy - 22.8 * lm, tipGlow);
        px(ctx, cx - 16.8 * wm, cy - 16.0 * lm, tipGlow);
      } else {
        // Classic Daggerfall martial ready hand: semi-curled, poised, ruggedly shaded
        drawArticulatedFinger(ctx,
          [cx + 9.6 * wm, cy - 2.4 * s],
          [cx + 12.0 * wm, cy - 9.8 * lm],
          [cx + 11.4 * wm, cy - 15.4 * lm],
          [cx + 8.8 * wm, cy - 18.0 * lm],
          2.6 * wm, 2.3 * wm, 1.9 * wm, 1.6 * wm,
          skin, bareRim, { seed: 1069, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx + 5.2 * wm, cy - 5.8 * s],
          [cx + 6.0 * wm, cy - 14.8 * lm],
          [cx + 4.8 * wm, cy - 21.2 * lm],
          [cx + 2.2 * wm, cy - 23.8 * lm],
          2.9 * wm, 2.5 * wm, 2.1 * wm, 1.8 * wm,
          skin, bareRim, { seed: 1087, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx - 0.2 * wm, cy - 7.4 * s],
          [cx - 0.6 * wm, cy - 17.6 * lm],
          [cx - 1.4 * wm, cy - 25.0 * lm],
          [cx - 3.2 * wm, cy - 27.8 * lm],
          3.1 * wm, 2.7 * wm, 2.3 * wm, 1.9 * wm,
          skin, bareRim, { seed: 1091, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        drawArticulatedFinger(ctx,
          [cx - 5.8 * wm, cy - 5.6 * s],
          [cx - 8.4 * wm, cy - 15.0 * lm],
          [cx - 8.8 * wm, cy - 22.4 * lm],
          [cx - 6.2 * wm, cy - 25.8 * lm],
          3.0 * wm, 2.6 * wm, 2.2 * wm, 1.8 * wm,
          skin, bareRim, { seed: 1093, warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });

        // Naturally angled ready thumb
        drawOpposableThumb(ctx,
          [cx - 6.8 * wm, cy + 5.4 * s],
          [cx - 13.0 * wm, cy - 0.8 * s],
          [cx - 15.6 * wm, cy - 7.8 * lm],
          [cx - 12.8 * wm, cy - 13.0 * lm],
          4.0 * wm, 3.3 * wm, 2.8 * wm, 2.2 * wm,
          skin, bareRim, { warmRim: fOpts.warmRim, coolRim: fOpts.coolRim });
      }
    }
  }

  // =========================================================================
  // 6. REUSABLE REALISTIC WEAPON MATERIAL SHADERS
  // =========================================================================

  var WOOD_RAMPS = {
    oak: [
      [26, 15, 9],
      [48, 29, 17],
      [74, 46, 26],
      [104, 67, 38],
      [134, 89, 52],
      [164, 114, 70]
    ],
    dark_oak: [
      [18, 11, 7],
      [34, 21, 13],
      [54, 34, 20],
      [76, 49, 29],
      [100, 66, 40],
      [126, 86, 54]
    ],
    ash: [
      [36, 30, 23],
      [64, 54, 42],
      [96, 82, 64],
      [130, 112, 88],
      [162, 142, 114],
      [194, 174, 144]
    ],
    birch: [
      [66, 62, 56],
      [108, 102, 94],
      [148, 142, 131],
      [186, 180, 168],
      [218, 212, 198],
      [242, 238, 226]
    ],
    yew_heart: [
      [34, 16, 10],
      [64, 32, 18],
      [98, 52, 27],
      [134, 74, 38],
      [168, 98, 52],
      [198, 126, 72]
    ],
    yew_sap: [
      [52, 38, 20],
      [92, 70, 38],
      [136, 106, 58],
      [178, 144, 84],
      [212, 180, 114],
      [238, 212, 148]
    ],
    pine: [
      [40, 25, 13],
      [74, 48, 24],
      [112, 74, 37],
      [150, 104, 54],
      [184, 134, 74],
      [214, 166, 102]
    ],
    charred: [
      [10, 9, 10],
      [20, 18, 19],
      [34, 30, 29],
      [52, 45, 41],
      [74, 63, 55],
      [98, 84, 72]
    ]
  };

  // Realistic 3D cylindrical shaded wood shaft with species-specific grain, knots, bark & char
  function drawWoodShaft(ctx, x0, y0, x1, y1, r0, r1, woodType, seed) {
    var type = (woodType || 'oak').toLowerCase();
    var sd = seed !== undefined ? seed : 1201;
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var vx = x1 - x0;
    var vy = y1 - y0;
    var len = Math.sqrt(vx * vx + vy * vy) || 1;
    var ux = vx / len;
    var uy = vy / len;
    var pxn = -uy;
    var pyn = ux;

    var maxR = Math.max(r0, r1) + 1;
    var minX = Math.max(0, Math.floor(Math.min(x0, x1) - maxR));
    var maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + maxR));
    var minY = Math.max(0, Math.floor(Math.min(y0, y1) - maxR));
    var maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + maxR));

    var baseRamp = normalizeRamp(WOOD_RAMPS[type] || (type === 'yew' ? WOOD_RAMPS.yew_heart : WOOD_RAMPS.oak));
    var sapRamp = type === 'yew' ? normalizeRamp(WOOD_RAMPS.yew_sap) : null;
    var birchDark = [42, 36, 30];
    var birchPeel = [164, 126, 86];
    var emberDeep = [156, 34, 12];
    var emberHot = [255, 134, 30];

    // Place 1-2 deterministic wood knots along the shaft
    var rng = makeRng(sd);
    var knot1S = 0.28 + rng() * 0.25;
    var knot1A = (rng() - 0.5) * 0.7;
    var knot2S = 0.62 + rng() * 0.25;
    var knot2A = (rng() - 0.5) * 0.7;

    var lx = -0.62, ly = -0.60, lz = 0.50;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var rx = x - x0;
        var ry = y - y0;
        var along = rx * ux + ry * uy;
        var sRaw = along / len;
        var s = clamp(sRaw, 0, 1);

        var cx = x0 + ux * (s * len);
        var cy = y0 + uy * (s * len);
        var dx = x - cx;
        var dy = y - cy;
        var r = lerp(r0, r1, s);
        if (r <= 0.1) continue;
        var dist2 = dx * dx + dy * dy;
        if (dist2 > r * r) continue;

        var invR = 1 / r;
        var nx = dx * invR;
        var ny = dy * invR;
        var nz = Math.sqrt(Math.max(0, 1 - dist2 * invR * invR));
        var across = (rx * pxn + ry * pyn);
        var normAcross = clamp(across * invR, -1, 1);

        var ndotl = nx * lx + ny * ly + nz * lz;
        var t = clamp(0.14 + 0.84 * ((ndotl + 0.42) / 1.42), 0, 1);

        // Longitudinal wood grain fibers (slightly wavy along shaft)
        var wave = Math.sin(along * 0.16 + sd * 0.1) * 0.7 + Math.sin(along * 0.06) * 0.5;
        var fiberCoord = across * 1.45 + wave;
        var fiberWave = Math.sin(fiberCoord * 2.2) * 0.5 + Math.sin(fiberCoord * 4.7 + along * 0.08) * 0.3;
        t = clamp(t + fiberWave * (type === 'birch' ? 0.05 : 0.11), 0, 1);

        // Subtle dark wood knots
        var dk1 = Math.sqrt(Math.pow((s - knot1S) * 14, 2) + Math.pow((normAcross - knot1A) * 3.2, 2));
        var dk2 = Math.sqrt(Math.pow((s - knot2S) * 14, 2) + Math.pow((normAcross - knot2A) * 3.2, 2));
        var minKnot = Math.min(dk1, dk2);
        if (minKnot < 1.0 && type !== 'birch') {
          t = clamp(t - (1 - minKnot) * 0.34, 0, 1);
        }

        // Fine grain micro-variation
        t = clamp(t + (hash2(Math.floor(along * 0.5), Math.floor(across * 1.6), sd) - 0.5) * 0.1, 0, 1);

        var colRgb;
        if (type === 'yew') {
          // Bright golden sapwood on lit outer side, rich reddish heartwood on shaded belly
          var sapMix = clamp((0.35 - normAcross) * 1.6, 0, 1);
          var useSap = sapMix > bayer4(x, y);
          colRgb = pickRampRgb(useSap ? sapRamp : baseRamp, t, x, y);
        } else if (type === 'birch') {
          colRgb = pickRampRgb(baseRamp, t, x, y);
          // Characteristic dark horizontal birch bark lenticels + occasional pale-tan peeling flecks
          var band = Math.floor(along * 0.42);
          var bandFrac = (along * 0.42) - band;
          var lentHash = hash2(band, 19, sd);
          if (bandFrac < 0.34 && lentHash > 0.36) {
            var lCenter = (hash2(band, 41, sd) - 0.5) * 1.3;
            var lHalf = 0.25 + hash2(band, 73, sd) * 0.45;
            if (Math.abs(normAcross - lCenter) < lHalf) {
              colRgb = mixRgb(birchDark, colRgb, 0.22 * (1 - t));
            }
          } else if (bandFrac > 0.65 && lentHash < 0.18 && Math.abs(normAcross) < 0.65) {
            // Subtle peeling warm inner bark fleck
            colRgb = mixRgb(birchPeel, colRgb, 0.35);
          }
        } else if (type === 'charred') {
          // Cracked blackened charcoal wood with subtle glowing ember fissures near s < 0.38
          var crack = Math.sin(along * 0.9 + hash2(Math.floor(along * 0.5), Math.floor(across), sd) * 3.0) *
                      Math.cos(across * 1.8);
          if (crack > 0.58) {
            if (s < 0.38 && hash2(x, y, sd + 9) > 0.35) {
              var heat = clamp((0.38 - s) / 0.38, 0, 1);
              colRgb = mixRgb(emberDeep, emberHot, heat * (0.45 + 0.55 * hash2(x, y, sd + 21)));
            } else {
              colRgb = [8, 7, 8];
            }
          } else {
            colRgb = pickRampRgb(baseRamp, clamp(t * 0.85, 0, 1), x, y);
          }
        } else {
          colRgb = pickRampRgb(baseRamp, t, x, y);
        }

        // Edge darkening on far shaded silhouette edge
        if (dist2 > r * r * 0.68 && ndotl < 0.25) {
          colRgb = mixRgb(colRgb, [14, 9, 6], 0.35);
        }

        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  var GRIP_RAMPS = {
    brown: RAMP_LEATHER_DARK,
    dark: [
      [14, 12, 12],
      [26, 22, 22],
      [42, 36, 36],
      [62, 54, 52],
      [84, 74, 70],
      [108, 96, 90]
    ],
    red: [
      [26, 10, 10],
      [52, 18, 17],
      [84, 28, 25],
      [118, 42, 36],
      [148, 60, 50],
      [178, 84, 70]
    ],
    oxblood: [
      [26, 10, 10],
      [52, 18, 17],
      [84, 28, 25],
      [118, 42, 36],
      [148, 60, 50],
      [178, 84, 70]
    ],
    cord: [
      [44, 36, 26],
      [76, 64, 46],
      [112, 96, 70],
      [148, 128, 96],
      [182, 160, 124],
      [212, 192, 156]
    ],
    rawhide: [
      [42, 30, 20],
      [74, 54, 36],
      [110, 82, 54],
      [146, 112, 76],
      [178, 144, 104],
      [208, 176, 134]
    ]
  };

  // Spiral-wrapped cord/leather hilt grip with alternating diagonal ridges & shadow seams
  function drawLeatherGrip(ctx, x0, y0, x1, y1, radius, style) {
    var st = (style || 'brown').toLowerCase();
    var norm = normalizeRamp(GRIP_RAMPS[st] || GRIP_RAMPS.brown);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var vx = x1 - x0;
    var vy = y1 - y0;
    var len = Math.sqrt(vx * vx + vy * vy) || 1;
    var ux = vx / len;
    var uy = vy / len;
    var pxn = -uy;
    var pyn = ux;

    var r = Math.max(1.5, radius || 3.5);
    var minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1));
    var maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + r + 1));
    var minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1));
    var maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + r + 1));

    var pitch = st === 'cord' ? 2.6 : 3.6;
    var lx = -0.62, ly = -0.60, lz = 0.50;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var rx = x - x0;
        var ry = y - y0;
        var along = rx * ux + ry * uy;
        if (along < -0.5 || along > len + 0.5) continue;
        var across = rx * pxn + ry * pyn;
        if (Math.abs(across) > r) continue;

        var na = across / r;
        var nx = na * pxn;
        var ny = na * pyn;
        var nz = Math.sqrt(Math.max(0.05, 1 - na * na));
        var ndotl = nx * lx + ny * ly + nz * lz;

        // Diagonal spiral wrap phase
        var spiralPos = (along + across * 0.58) / pitch;
        var frac = spiralPos - Math.floor(spiralPos);

        // Deep crevice seam where wraps overlap, convex lit ridge across strap center
        var ridgeShade;
        if (frac < 0.16) {
          ridgeShade = -0.42; // deep overlap shadow seam
        } else if (frac < 0.34) {
          ridgeShade = 0.18;  // bright upper bevel of leather strip
        } else {
          ridgeShade = Math.sin(frac * Math.PI) * 0.16 - 0.04;
        }

        var wornNoise = (hash2(x, y, 1307) - 0.5) * 0.1;
        var t = clamp(0.16 + 0.78 * ((ndotl + 0.42) / 1.42) + ridgeShade + wornNoise, 0, 1);

        // Edge silhouette darkening
        if (Math.abs(na) > 0.82 && ndotl < 0.25) t = clamp(t - 0.18, 0, 1);

        var colRgb = pickRampRgb(norm, t, x, y);
        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  var METAL_RAMPS = {
    iron: RAMP_IRON,
    steel: RAMP_STEEL,
    silver: [
      [48, 52, 58],
      [88, 94, 102],
      [132, 140, 150],
      [176, 184, 194],
      [216, 224, 232],
      [246, 250, 255]
    ],
    brass: RAMP_BRASS,
    gold: RAMP_GOLD_TRIM,
    bronze: [
      [36, 22, 12],
      [68, 42, 22],
      [104, 68, 36],
      [142, 98, 54],
      [180, 134, 80],
      [218, 176, 120]
    ],
    copper: [
      [40, 19, 13],
      [76, 36, 23],
      [118, 58, 36],
      [162, 86, 54],
      [200, 122, 82],
      [234, 166, 124]
    ]
  };

  // Forged iron or tarnished brass collar/ferrule with specular highlight & raised dome rivets
  function drawRivetedBand(ctx, x0, y0, x1, y1, radius, metalType) {
    var mt = (metalType || 'iron').toLowerCase();
    var norm = normalizeRamp(METAL_RAMPS[mt] || RAMP_IRON);
    var w = ctx.canvas ? ctx.canvas.width : VM_SIZE;
    var h = ctx.canvas ? ctx.canvas.height : VM_SIZE;

    var vx = x1 - x0;
    var vy = y1 - y0;
    var len = Math.sqrt(vx * vx + vy * vy) || 1;
    var ux = vx / len;
    var uy = vy / len;
    var pxn = -uy;
    var pyn = ux;

    var r = Math.max(1.5, radius || 4);
    var minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1));
    var maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + r + 1));
    var minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1));
    var maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + r + 1));

    var lx = -0.62, ly = -0.60, lz = 0.50;
    var hx = lx, hy = ly, hz = lz + 1;
    var hlen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    hx /= hlen; hy /= hlen; hz /= hlen;

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var rx = x - x0;
        var ry = y - y0;
        var along = rx * ux + ry * uy;
        if (along < -0.2 || along > len + 0.2) continue;
        var across = rx * pxn + ry * pyn;
        if (Math.abs(across) > r) continue;

        var na = across / r;
        var nx = na * pxn;
        var ny = na * pyn;
        var nz = Math.sqrt(Math.max(0.05, 1 - na * na));

        var ndotl = nx * lx + ny * ly + nz * lz;
        var ndoth = clamp(nx * hx + ny * hy + nz * hz, 0, 1);
        var spec = Math.pow(ndoth, 10) * 0.48;
        var t = clamp(0.14 + 0.72 * ((ndotl + 0.35) / 1.35) + spec, 0, 1);

        // Forged collar bevels at top & bottom rims
        if (along < 1.1) {
          t = clamp(t + 0.16, 0, 1);
        } else if (along > len - 1.2) {
          t = clamp(t - 0.28, 0, 1);
        }

        // Subtle forged hammer-pitting
        if (hash2(x, y, 1409) < 0.08) t = clamp(t - 0.16, 0, 1);

        var colRgb = pickRampRgb(norm, t, x, y);
        ctx.fillStyle = rgb(colRgb[0], colRgb[1], colRgb[2]);
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Raised domed rivets spaced cleanly across the visible arc of the band
    var midX = (x0 + x1) * 0.5;
    var midY = (y0 + y1) * 0.5;
    var rivetOffsets = r >= 5.5 ? [-0.58, 0, 0.58] : [-0.45, 0.45];
    var darkCol = rgb(norm[0][0], norm[0][1], norm[0][2]);
    var midCol = rgb(norm[3][0], norm[3][1], norm[3][2]);
    var hiCol = rgb(norm[norm.length - 1][0], norm[norm.length - 1][1], norm[norm.length - 1][2]);

    for (var i = 0; i < rivetOffsets.length; i++) {
      var rvx = midX + pxn * (r * rivetOffsets[i]);
      var rvy = midY + pyn * (r * rivetOffsets[i]);
      // Cast shadow pixel under rivet dome
      px(ctx, rvx + ux * 0.9, rvy + uy * 0.9, darkCol);
      px(ctx, rvx + pxn * 0.7, rvy + pyn * 0.7, darkCol);
      // Rivet dome + bright specular dot
      px(ctx, rvx, rvy, midCol);
      px(ctx, rvx - 0.5, rvy - 0.5, hiCol);
    }
  }

  // Detect self-luminous pixels (fire embers, torch flame, arcane cyan/emerald/gold crystal glow)
  function isLuminousPixel(r, g, b, a) {
    if (a < 180) return true; // translucent glow halo
    // Warm fire / molten ember (saturated bright red-orange-yellow)
    if (r > 198 && g > 58 && (r - b) > 96) return true;
    // Cool arcane cyan / emerald / ice magic
    if ((g > 175 || b > 195) && (Math.max(g, b) - r) > 52) return true;
    // White-hot specular crystal/fire core
    if (r > 236 && g > 234 && b > 218) return true;
    return false;
  }

  // Final post-process pass: subtle 1996 DOS grain + grimdark contrast + crisp 1px #0b0908 silhouette outline
  // Preserves self-luminous fire embers & arcane crystal glow pixels!
  function finishViewmodel(canvas, seed, opts) {
    if (!canvas) return canvas;
    var c = canvas.canvas ? canvas.canvas : canvas;
    var ctx = c.getContext('2d');
    opts = opts || {};

    var w = c.width;
    var h = c.height;
    var grainAmt = opts.grain !== undefined ? opts.grain : 4.2;
    var contrast = opts.contrast !== undefined ? opts.contrast : 1.07;
    var doOutline = opts.outline !== undefined ? opts.outline : true;
    var outAlpha = opts.outlineAlpha !== undefined ? opts.outlineAlpha : 240;

    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;
    var rng = makeRng((seed !== undefined ? seed : 3001) + w * 13);

    // 1. Subtle 1996 DOS grain + gentle grimdark contrast calibration (preserving luminous pixels)
    for (var i = 0; i < d.length; i += 4) {
      var a = d[i + 3];
      if (a < 20) continue;
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var lum = isLuminousPixel(r, g, b, a);

      if (!lum) {
        // Gentle grimdark contrast curve centered slightly below midtone
        r = (r - 118) * contrast + 115;
        g = (g - 118) * contrast + 115;
        b = (b - 118) * contrast + 114;

        if (grainAmt > 0) {
          var n = (rng() - 0.5) * 2 * grainAmt;
          r += n;
          g += n * 0.96;
          b += n * 0.92;
        }
        d[i] = clamp(Math.round(r), 0, 255);
        d[i + 1] = clamp(Math.round(g), 0, 255);
        d[i + 2] = clamp(Math.round(b), 0, 255);
      } else {
        // Advance rng consistently even for luminous pixels, keep glow crisp & vivid
        rng();
      }
    }

    // 2. Crisp 1px dark silhouette outline (#0b0908, alpha 240) around solid opaque silhouette
    // Ignores soft semi-transparent glow halos (a < 155) so arcane auras stay clean!
    if (doOutline) {
      var src = new Uint8ClampedArray(d);
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var idx = (y * w + x) * 4;
          if (src[idx + 3] > 35) continue;

          var solidNeighbor =
            (x > 0 && src[idx - 4 + 3] > 155) ||
            (x < w - 1 && src[idx + 4 + 3] > 155) ||
            (y > 0 && src[idx - w * 4 + 3] > 155) ||
            (y < h - 1 && src[idx + w * 4 + 3] > 155);

          if (solidNeighbor) {
            d[idx] = 11;      // #0b
            d[idx + 1] = 9;   // #09
            d[idx + 2] = 8;   // #08
            d[idx + 3] = outAlpha;
          }
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return c;
  }

  // =========================================================================
  // PUBLIC API EXPORT
  // =========================================================================

  DF.ViewmodelLib = {
    VM_SIZE: VM_SIZE,

    // Core pixel helpers
    makeRng: makeRng,
    createCanvas: createCanvas,
    clamp: clamp,
    lerp: lerp,
    hexToRgb: hexToRgb,
    rgb: rgb,
    mixRgb: mixRgb,
    bayer4: bayer4,
    pickRamp: pickRamp,
    px: px,
    rect: rect,
    line: line,
    ellipse: ellipse,
    poly: poly,
    shadedCapsule: shadedCapsule,
    shadedPolygon: shadedPolygon,
    shadedSphere: shadedSphere,

    // Race & Garment palettes
    getSkinPalette: getSkinPalette,
    getSleeveStyle: getSleeveStyle,

    // Detailed Forearm / Sleeve Renderer
    drawForearmSleeve: drawForearmSleeve,

    // Anatomical First-Person Hand Renderer (two-layer system)
    drawHandBack: drawHandBack,
    drawHandFront: drawHandFront,

    // Reusable Realistic Weapon Material Shaders
    drawWoodShaft: drawWoodShaft,
    drawLeatherGrip: drawLeatherGrip,
    drawRivetedBand: drawRivetedBand,
    finishViewmodel: finishViewmodel
  };

})(window.DF);
