/**
 * Procedural ink-and-gouache 2.5D sprite rendering, offscreen biome pattern atlas,
 * shared item icons, survivor ranger, three highland threats, camp structures, and resource nodes.
 */

import { PALETTE } from './config.js';
import { clamp, createRng, hashCoords } from './random.js';

function makeOffscreen(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : null;
}

function oval(ctx, x, y, rx, ry, rot = 0, fill = null, stroke = null) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function poly(ctx, pts, fill = null, stroke = PALETTE.ink) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function roundBox(ctx, x, y, w, h, r, fill = null, stroke = PALETTE.ink) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function resolveFacingAngle(entity) {
  if (!entity) return 0;
  if (typeof entity.aimAngle === 'number' && Number.isFinite(entity.aimAngle)) return entity.aimAngle;
  if (entity.aiState === 'telegraph' && Number.isFinite(entity.telegraphX) && Number.isFinite(entity.telegraphY)) {
    const dx = entity.telegraphX - entity.x;
    const dy = entity.telegraphY - entity.y;
    if (dx !== 0 || dy !== 0) return Math.atan2(dy, dx);
  }
  if (typeof entity.vx === 'number' && typeof entity.vy === 'number' && Math.hypot(entity.vx, entity.vy) > 6) {
    return Math.atan2(entity.vy, entity.vx);
  }
  if (entity.facing === -1 || entity.facing === 'left') return Math.PI;
  if (entity.facing === 'up') return -Math.PI * 0.5;
  if (entity.facing === 'down') return Math.PI * 0.5;
  return 0;
}

function resolveHorizontalSign(entity) {
  if (!entity) return 1;
  if (entity.aiState === 'telegraph' && Number.isFinite(entity.telegraphX)) {
    const dx = entity.telegraphX - entity.x;
    if (Math.abs(dx) > 4) return dx >= 0 ? 1 : -1;
  }
  if (typeof entity.vx === 'number' && Math.abs(entity.vx) > 6) return entity.vx >= 0 ? 1 : -1;
  return entity.facing === -1 || entity.facing === 'left' ? -1 : 1;
}

function drawWrapped(ctx, size, fn) {
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      ctx.save();
      ctx.translate(ox, oy);
      fn(ctx);
      ctx.restore();
    }
  }
}

function buildBiomeTile(size, baseA, baseB, seed, painter) {
  const canvas = makeOffscreen(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  ctx.fillStyle = baseA;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 34; i++) {
    const bx = rng.range(0, size);
    const by = rng.range(0, size);
    const br = rng.range(24, 56);
    const rot = rng.range(0, Math.PI);
    const col = rng.chance(0.55) ? baseB : 'rgba(22, 19, 16, 0.08)';
    drawWrapped(ctx, size, (c) => {
      c.save();
      c.globalAlpha = rng.chance(0.55) ? 0.28 : 0.65;
      oval(c, bx, by, br, br * 0.72, rot, col);
      c.restore();
    });
  }
  painter(ctx, size, rng);
  return canvas;
}

function buildGlowSprite(size, innerColor, midColor) {
  const canvas = makeOffscreen(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.42, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Pre-bakes seamless biome terrain tiles, paper texture tooth, glow sprites,
 * and a reusable offscreen silhouette buffer for clean hit-flashes.
 */
export function buildProceduralSpriteAtlas(seed = 42) {
  const tileSize = 256;

  const clearingTile = buildBiomeTile(tileSize, '#49663d', '#557245', seed + 11, (ctx, s, rng) => {
    for (let i = 0; i < 110; i++) {
      const x = rng.range(0, s);
      const y = rng.range(0, s);
      const ang = rng.range(0, Math.PI);
      const len = rng.range(6, 13);
      const col = i % 3 === 0 ? 'rgba(138, 92, 49, 0.45)' : 'rgba(38, 56, 32, 0.45)';
      drawWrapped(ctx, s, (c) => {
        c.strokeStyle = col;
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        c.stroke();
      });
    }
    for (let i = 0; i < 64; i++) {
      const gx = rng.range(0, s);
      const gy = rng.range(0, s);
      const sc = rng.range(0.8, 1.25);
      drawWrapped(ctx, s, (c) => {
        c.lineCap = 'round';
        for (let b = -1; b <= 1; b++) {
          c.strokeStyle = b === 0 ? '#6f8e56' : '#334a2b';
          c.lineWidth = 1.6 * sc;
          c.beginPath();
          c.moveTo(gx + b * 3, gy);
          c.quadraticCurveTo(gx + b * 6, gy - 7 * sc, gx + b * 8, gy - 11 * sc);
          c.stroke();
        }
      });
    }
    for (let i = 0; i < 24; i++) {
      const fx = rng.range(0, s);
      const fy = rng.range(0, s);
      const col = i % 3 === 0 ? 'rgba(214, 198, 128, 0.48)' : 'rgba(162, 120, 152, 0.42)';
      drawWrapped(ctx, s, (c) => oval(c, fx, fy, 1.9, 1.9, 0, col));
    }
  });

  const moorTile = buildBiomeTile(tileSize, '#525c64', '#5f6972', seed + 29, (ctx, s, rng) => {
    const cellW = s / 4;
    const cellH = s / 4;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * cellW + rng.range(-6, 6);
        const cy = r * cellH + rng.range(-6, 6);
        const w = cellW * rng.range(0.76, 0.9);
        const h = cellH * rng.range(0.74, 0.88);
        const shade = rng.chance(0.5) ? 'rgba(110, 122, 132, 0.24)' : 'rgba(42, 48, 54, 0.22)';
        const pts = [[cx + 4, cy + 2], [cx + w - 3, cy + 4], [cx + w, cy + h - 5], [cx + 6, cy + h]];
        drawWrapped(ctx, s, (c) => {
          c.lineWidth = 1.5;
          poly(c, pts, shade, 'rgba(28, 25, 22, 0.36)');
          c.strokeStyle = 'rgba(218, 224, 226, 0.14)';
          c.lineWidth = 1.2;
          c.beginPath();
          c.moveTo(cx + 5, cy + 3);
          c.lineTo(cx + w - 4, cy + 5);
          c.stroke();
        });
      }
    }
    for (let i = 0; i < 36; i++) {
      const lx = rng.range(0, s);
      const ly = rng.range(0, s);
      const rad = rng.range(4, 11);
      const rot = rng.range(0, Math.PI);
      const col = rng.chance(0.45) ? 'rgba(176, 155, 82, 0.36)' : 'rgba(72, 98, 60, 0.44)';
      drawWrapped(ctx, s, (c) => oval(c, lx, ly, rad, rad * 0.65, rot, col));
    }
  });

  const marshTile = buildBiomeTile(tileSize, '#273f3c', '#304e4b', seed + 47, (ctx, s, rng) => {
    for (let i = 0; i < 28; i++) {
      const px = rng.range(0, s);
      const py = rng.range(0, s);
      const rx = rng.range(10, 26);
      const ry = rng.range(6, 14);
      const rot = rng.range(-0.4, 0.4);
      const col = i % 2 === 0 ? 'rgba(22, 34, 34, 0.42)' : 'rgba(78, 134, 122, 0.16)';
      drawWrapped(ctx, s, (c) => oval(c, px, py, rx, ry, rot, col));
    }
    for (let i = 0; i < 48; i++) {
      const tx = rng.range(0, s);
      const ty = rng.range(0, s);
      drawWrapped(ctx, s, (c) => {
        c.strokeStyle = 'rgba(84, 120, 82, 0.6)';
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(tx, ty);
        c.quadraticCurveTo(tx - 4, ty - 9, tx - 7, ty - 14);
        c.moveTo(tx + 2, ty);
        c.quadraticCurveTo(tx + 5, ty - 10, tx + 8, ty - 13);
        c.stroke();
        if (i % 4 === 0) oval(c, tx - 6, ty - 14, 2, 2, 0, 'rgba(235, 224, 200, 0.5)');
      });
    }
  });

  const trailTile = buildBiomeTile(tileSize, '#69533d', '#5c4734', seed + 71, (ctx, s, rng) => {
    for (let i = 0; i < 80; i++) {
      const gx = rng.range(0, s);
      const gy = rng.range(0, s);
      const rad = rng.range(1.5, 4.5);
      const rot = rng.range(0, Math.PI);
      const col = i % 2 === 0 ? 'rgba(42, 31, 22, 0.28)' : 'rgba(176, 146, 108, 0.22)';
      drawWrapped(ctx, s, (c) => oval(c, gx, gy, rad * 1.3, rad, rot, col));
    }
  });

  const paperGrainTile = makeOffscreen(128, 128);
  if (paperGrainTile) {
    const pctx = paperGrainTile.getContext('2d');
    const prng = createRng(seed + 101);
    for (let i = 0; i < 420; i++) {
      pctx.fillStyle = prng.chance(0.5) ? 'rgba(255, 248, 232, 0.045)' : 'rgba(30, 25, 21, 0.045)';
      pctx.fillRect(prng.range(0, 128), prng.range(0, 128), prng.range(1, 2.4), prng.range(1, 2.4));
    }
  }

  const probe = makeOffscreen(8, 8);
  const pctx = probe ? probe.getContext('2d') : null;
  const makePat = (t) => (pctx && t ? pctx.createPattern(t, 'repeat') : null);

  return {
    tileSize,
    clearingTile,
    moorTile,
    marshTile,
    trailTile,
    paperGrainTile,
    clearingPattern: makePat(clearingTile),
    moorPattern: makePat(moorTile),
    marshPattern: makePat(marshTile),
    trailPattern: makePat(trailTile),
    paperPattern: makePat(paperGrainTile),
    flashCanvas: makeOffscreen(160, 160),
    amberGlow: buildGlowSprite(128, 'rgba(255, 224, 130, 0.72)', 'rgba(235, 122, 40, 0.28)'),
    frostGlow: buildGlowSprite(128, 'rgba(210, 184, 255, 0.68)', 'rgba(107, 77, 138, 0.24)'),
    greenGlow: buildGlowSprite(96, 'rgba(142, 227, 200, 0.78)', 'rgba(76, 166, 150, 0.22)'),
  };
}

function applySilhouetteFlash(targetCtx, worldX, worldY, radius, alpha, flashCanvas, drawContent) {
  if (!flashCanvas || alpha <= 0.02) return;
  const size = Math.min(flashCanvas.width, Math.max(64, Math.ceil(radius * 3.2)));
  const half = size * 0.5;
  const fctx = flashCanvas.getContext('2d');
  fctx.clearRect(0, 0, size, size);
  fctx.save();
  fctx.translate(half - worldX, half - worldY);
  drawContent(fctx);
  fctx.restore();
  fctx.globalCompositeOperation = 'source-in';
  fctx.fillStyle = `rgba(255, 248, 236, ${clamp(alpha, 0, 0.92)})`;
  fctx.fillRect(0, 0, size, size);
  fctx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(flashCanvas, 0, 0, size, size, worldX - half, worldY - half, size, size);
}

function drawImpactSlashMark(ctx, x, y, radius, alpha) {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp(alpha, 0, 0.95);
  ctx.strokeStyle = '#fff5d4';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius, -0.85, 0.65);
  ctx.stroke();
  ctx.strokeStyle = '#ff9d3b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-radius * 0.55, -radius * 0.5);
  ctx.lineTo(radius * 0.65, radius * 0.45);
  ctx.stroke();
  ctx.restore();
}

function drawHealthStrip(ctx, x, y, width, ratio, fillColor = PALETTE.crimson) {
  const clamped = clamp(ratio, 0, 1);
  ctx.save();
  ctx.lineWidth = 1.4;
  roundBox(ctx, x - width * 0.5 - 1, y - 3, width + 2, 6, 3, 'rgba(24, 19, 15, 0.85)', PALETTE.ink);
  if (clamped > 0) roundBox(ctx, x - width * 0.5, y - 2, width * clamped, 4, 2, fillColor, null);
  ctx.restore();
}

/**
 * Draws any survival item icon centered at (x, y) inside a size x size square.
 * Shared by both ground pickups and the diegetic HUD/crafting journal.
 */
export function drawItemIcon(ctx, itemId, x, y, size = 32) {
  const s = size / 32;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.65;

  switch (itemId) {
    case 'timber':
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.translate(i === 0 ? -1 : 2, i === 0 ? 3 : -4);
        ctx.rotate(i === 0 ? -0.22 : 0.25);
        roundBox(ctx, -11, -4, 22, 8, 3, '#7e4e2d', PALETTE.ink);
        oval(ctx, 9, 0, 2.8, 3.8, 0, '#d7b482', PALETTE.ink);
        ctx.restore();
      }
      break;
    case 'flint':
      poly(ctx, [[-2, -12], [9, -5], [11, 7], [-4, 12], [-11, 2]], '#5c6b78');
      poly(ctx, [[-2, -11], [6, -4], [0, 4], [-7, 1]], '#9db0bd', null);
      break;
    case 'resin': {
      const g = ctx.createRadialGradient(-2, -3, 1, 0, 2, 12);
      g.addColorStop(0, '#ffe182');
      g.addColorStop(0.6, '#e28f26');
      g.addColorStop(1, '#9d4d14');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.bezierCurveTo(9, -3, 11, 7, 0, 12);
      ctx.bezierCurveTo(-11, 7, -9, -3, 0, -12);
      ctx.fill();
      ctx.stroke();
      oval(ctx, -3, 0, 2.1, 4.2, -0.35, 'rgba(255, 250, 225, 0.78)');
      break;
    }
    case 'berry':
      ctx.strokeStyle = '#3f5a34';
      ctx.beginPath();
      ctx.moveTo(-5, -10);
      ctx.quadraticCurveTo(0, -6, 6, -9);
      ctx.stroke();
      oval(ctx, -5, -7, 4.5, 2.2, -0.4, '#4e733e', PALETTE.ink);
      for (const [bx, by] of [[-5, 3], [5, 2], [0, -1]]) {
        oval(ctx, bx, by, 5.2, 5.2, 0, '#b9293e', PALETTE.ink);
        oval(ctx, bx - 1.6, by - 1.6, 1.3, 1.3, 0, 'rgba(255, 215, 220, 0.75)');
      }
      break;
    case 'herb':
      ctx.strokeStyle = '#3d5932';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-2, 11);
      ctx.quadraticCurveTo(-1, 0, -5, -7);
      ctx.moveTo(-2, 11);
      ctx.quadraticCurveTo(1, 0, 4, -8);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      for (const [hx, hy, hr] of [[-6, -7, 4], [4, -8, 4.4], [-1, -10, 3.8]]) {
        oval(ctx, hx, hy, hr, hr, 0, '#e5c14d', PALETTE.ink);
      }
      oval(ctx, 4, 3, 5, 2.2, -0.5, '#738f52', PALETTE.ink);
      break;
    case 'perch':
      ctx.save();
      ctx.rotate(-0.35);
      ctx.fillStyle = '#6f96a4';
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-2, -9, 9, -2);
      ctx.lineTo(13, -6);
      ctx.lineTo(11, 0);
      ctx.lineTo(13, 6);
      ctx.lineTo(9, 2);
      ctx.quadraticCurveTo(-2, 9, -12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      oval(ctx, -2, 2, 7, 2.8, 0, '#c9d7dc');
      oval(ctx, -7, -1, 1.4, 1.4, 0, PALETTE.ink);
      ctx.restore();
      break;
    case 'stew':
      ctx.fillStyle = '#6e4528';
      ctx.beginPath();
      ctx.moveTo(-11, -1);
      ctx.lineTo(11, -1);
      ctx.quadraticCurveTo(10, 11, 0, 11);
      ctx.quadraticCurveTo(-10, 11, -11, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      oval(ctx, 0, -1, 10.5, 4.2, 0, '#dc7932', PALETTE.ink);
      oval(ctx, -3, -1, 1.8, 1.8, 0, '#f3bf59');
      oval(ctx, 3, 0, 1.6, 1.6, 0, '#f3bf59');
      ctx.strokeStyle = 'rgba(248, 240, 224, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.quadraticCurveTo(-6, -10, -3, -13);
      ctx.moveTo(3, -7);
      ctx.quadraticCurveTo(5, -10, 2, -13);
      ctx.stroke();
      break;
    case 'salve':
      roundBox(ctx, -8, -5, 16, 15, 4, '#4e7d63');
      roundBox(ctx, -5, -11, 10, 6, 2, '#b98f5c');
      oval(ctx, 0, 3, 4.2, 4.2, 0, '#ebe0c8');
      ctx.strokeStyle = '#3b6647';
      ctx.beginPath();
      ctx.moveTo(-2, 3);
      ctx.lineTo(2, 3);
      ctx.moveTo(0, 1);
      ctx.lineTo(0, 5);
      ctx.stroke();
      break;
    case 'hatchet':
      ctx.save();
      ctx.rotate(-0.55);
      roundBox(ctx, -2.5, -12, 5, 24, 2, '#8b5c37');
      ctx.fillStyle = '#7f8f9b';
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(10, -13);
      ctx.quadraticCurveTo(12, -5, 9, -1);
      ctx.lineTo(0, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    case 'spear':
      ctx.save();
      ctx.rotate(-0.72);
      roundBox(ctx, -2, -6, 4, 20, 1.5, '#9a6539');
      ctx.fillStyle = '#d69034';
      ctx.fillRect(-2.5, -8, 5, 3);
      poly(ctx, [[0, -16], [5, -7], [0, -5], [-5, -7]], '#95a7b4');
      ctx.restore();
      break;
    case 'torch':
      ctx.save();
      ctx.rotate(-0.35);
      roundBox(ctx, -2.5, -2, 5, 15, 2, '#6c4224');
      ctx.fillStyle = '#eb7a28';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(8, -6, 4, -1);
      ctx.lineTo(-4, -1);
      ctx.quadraticCurveTo(-8, -6, 0, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      oval(ctx, 0, -5, 2.5, 4.5, 0, '#ffdf78');
      ctx.restore();
      break;
    default:
      oval(ctx, 0, 0, 9, 9, 0, PALETTE.parchmentDark, PALETTE.ink);
  }
  ctx.restore();
}

/**
 * Draws a bobbing ground item drop with a subtle parchment highlight ring.
 */
export function drawGroundDrop(ctx, drop, state, atlas) {
  const elapsed = state?.elapsed ?? 0;
  const bob = Math.sin(elapsed * 3.4 + (drop.x + drop.y) * 0.05) * 2.5;
  const dy = drop.y - bob - (drop.z || 0);

  ctx.save();
  oval(ctx, drop.x, drop.y + 8, 11, 5, 0, 'rgba(20, 16, 12, 0.36)');
  if (atlas?.amberGlow) {
    ctx.globalAlpha = 0.32;
    ctx.drawImage(atlas.amberGlow, drop.x - 18, dy - 18, 36, 36);
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = 1.2;
  oval(ctx, drop.x, dy, 13, 13, 0, 'rgba(235, 224, 200, 0.22)', 'rgba(235, 224, 200, 0.6)');
  drawItemIcon(ctx, drop.itemId, drop.x, dy, 24);
  ctx.restore();
}

function drawEquippedWeaponInHand(ctx, weaponId, swingProgress, isSwinging, elapsed, px) {
  ctx.save();
  ctx.strokeStyle = PALETTE.ink;
  if (weaponId === 'spear') {
    const thrust = isSwinging ? Math.sin(swingProgress * Math.PI) * 20 : 0;
    ctx.translate(12 + thrust, 7);
    ctx.rotate(0.08);
    ctx.lineWidth = 1.8;
    roundBox(ctx, -16, -2, 34, 4, 1.5, '#8b5a34');
    ctx.fillStyle = '#c48332';
    ctx.fillRect(14, -2.5, 4, 5);
    poly(ctx, [[28, 0], [17, -5], [19, 0], [17, 5]], '#9eb2bf');
    if (isSwinging && swingProgress < 0.85) {
      ctx.strokeStyle = 'rgba(255, 246, 214, 0.82)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(38, 0);
      ctx.stroke();
    }
  } else if (weaponId === 'torch') {
    ctx.translate(11, 7);
    ctx.rotate(-0.45 + (isSwinging ? Math.sin(swingProgress * Math.PI) * 0.9 : 0));
    ctx.lineWidth = 1.7;
    roundBox(ctx, -2, -16, 4.5, 19, 1.5, '#633c22');
    const flicker = Math.sin(elapsed * 18 + px * 0.1) * 1.6;
    ctx.fillStyle = PALETTE.fireHalo;
    ctx.beginPath();
    ctx.moveTo(0, -28 + flicker);
    ctx.quadraticCurveTo(7, -19, 4, -14);
    ctx.lineTo(-4, -14);
    ctx.quadraticCurveTo(-7, -19, 0, -28 + flicker);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    oval(ctx, 0, -18 + flicker * 0.4, 2.4, 4.4, 0, PALETTE.fireCore);
  } else if (weaponId === 'salve' || weaponId === 'stew' || weaponId === 'berry' || weaponId === 'herb') {
    ctx.translate(12, 7);
    drawItemIcon(ctx, weaponId, 0, 0, 18);
  } else {
    ctx.rotate(isSwinging ? -1.15 + swingProgress * 2.35 : -0.3);
    ctx.translate(12, 5);
    ctx.lineWidth = 1.7;
    roundBox(ctx, -2, -15, 4.2, 20, 1.6, '#8b5c37');
    ctx.fillStyle = '#7e8f9c';
    ctx.beginPath();
    ctx.moveTo(1, -15);
    ctx.lineTo(10, -17);
    ctx.quadraticCurveTo(12, -10, 9, -6);
    ctx.lineTo(1, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the hooded highland ranger with stitched cloak, satchel, facing,
 * held/swung item, dash afterimage, and crisp silhouette hit-flash.
 */
export function drawSurvivorCharacter(ctx, player, state, atlas) {
  const angle = resolveFacingAngle(player);
  const elapsed = state?.elapsed ?? 0;
  const speed = Math.hypot(player.vx || 0, player.vy || 0);
  const walkBob = speed > 6 ? Math.sin((player.walkCycle || elapsed * 10) * 1.6) * 2.2 : Math.sin(elapsed * 2.3) * 0.7;
  const stride = speed > 6 ? Math.sin((player.walkCycle || elapsed * 10) * 1.6) * 5.5 : 0;
  const equippedId =
    (player.swingTimer > 0 && player.swingWeapon) ||
    state?.inventory?.slots?.[player.equippedSlot]?.id ||
    'hatchet';

  const isSwinging = (player.swingTimer || 0) > 0 && (player.swingDuration || 0) > 0;
  const swingProgress = isSwinging ? 1 - clamp(player.swingTimer / Math.max(0.01, player.swingDuration), 0, 1) : 0;

  const drawRangerBody = (c) => {
    c.save();
    c.translate(player.x, player.y + walkBob);
    c.scale(1.16, 1.16);

    if ((equippedId === 'torch' || (player.torchFuel || 0) > 0) && atlas?.amberGlow) {
      c.save();
      c.globalAlpha = 0.34 + Math.sin(elapsed * 14) * 0.06;
      c.drawImage(atlas.amberGlow, -48, -54, 96, 96);
      c.restore();
    }

    c.lineWidth = 1.7;
    oval(c, -5, 11 + stride * 0.5, 4.4, 3.2, 0, '#33241a', PALETTE.ink);
    oval(c, 5, 11 - stride * 0.5, 4.4, 3.2, 0, '#33241a', PALETTE.ink);

    c.save();
    c.rotate(angle);

    if (isSwinging && equippedId !== 'spear') {
      c.save();
      c.rotate((player.swingAngle ?? angle) - angle);
      c.strokeStyle = equippedId === 'torch' ? 'rgba(255, 178, 72, 0.72)' : 'rgba(244, 234, 206, 0.78)';
      c.lineWidth = 5.5;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(6, 0, 26, -1.1 + swingProgress * 0.4, -1.1 + swingProgress * 2.15);
      c.stroke();
      c.restore();
    }

    // Satchel & brass buckle
    c.lineWidth = 1.7;
    roundBox(c, -14, -9, 9, 14, 3, '#6c482c');
    c.fillStyle = PALETTE.brass;
    c.fillRect(-11, -3, 3, 4);

    // Highland stitched cloak
    c.fillStyle = '#324e3b';
    c.strokeStyle = PALETTE.ink;
    c.beginPath();
    c.moveTo(-12, -11);
    c.quadraticCurveTo(4, -15, 10, -8);
    c.quadraticCurveTo(13, 0, 10, 8);
    c.quadraticCurveTo(4, 15, -12, 11);
    c.quadraticCurveTo(-16, 0, -12, -11);
    c.closePath();
    c.fill();
    c.stroke();

    c.strokeStyle = '#b48a4e';
    c.lineWidth = 1.2;
    c.setLineDash([2.5, 2.5]);
    c.beginPath();
    c.arc(-3, 0, 10, 2.2, 4.1);
    c.stroke();
    c.setLineDash([]);

    drawEquippedWeaponInHand(c, equippedId, swingProgress, isSwinging, elapsed, player.x);

    // Pointed hood + warm face glimpse + brass clasp
    c.strokeStyle = PALETTE.ink;
    c.lineWidth = 1.9;
    c.fillStyle = '#3d5e47';
    c.beginPath();
    c.moveTo(-11, 0);
    c.quadraticCurveTo(-8, -10, 2, -9);
    c.quadraticCurveTo(11, -6, 10, 0);
    c.quadraticCurveTo(11, 6, 2, 9);
    c.quadraticCurveTo(-8, 10, -11, 0);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = '#d6b08a';
    c.beginPath();
    c.arc(5.5, 0, 4.4, -1.1, 1.1);
    c.fill();
    c.fillStyle = '#24362a';
    c.beginPath();
    c.moveTo(2, -6);
    c.quadraticCurveTo(8, 0, 2, 6);
    c.quadraticCurveTo(-3, 0, 2, -6);
    c.fill();

    oval(c, 3, 5, 2.1, 2.1, 0, PALETTE.brass);
    c.restore();
    c.restore();
  };

  if ((player.dashTimer || 0) > 0 && speed > 10) {
    const nx = (player.vx || 0) / speed;
    const ny = (player.vy || 0) / speed;
    for (let g = 2; g >= 1; g--) {
      ctx.save();
      ctx.globalAlpha = 0.22 / g;
      oval(ctx, player.x - nx * g * 12, player.y - ny * g * 12, 13, 10, angle, '#88b498');
      ctx.restore();
    }
  }

  oval(ctx, player.x, player.y + 15, 17.5, 8.8, 0, 'rgba(18, 15, 12, 0.44)');
  drawRangerBody(ctx);

  const flashAmt = Math.max(player.hitFlash || 0, player.hurtFlash || 0);
  if (flashAmt > 0.01) {
    applySilhouetteFlash(ctx, player.x, player.y + walkBob, 30, clamp(flashAmt * 2.2, 0, 0.38), atlas?.flashCanvas, drawRangerBody);
    drawImpactSlashMark(ctx, player.x, player.y + walkBob, 20, clamp(flashAmt * 4, 0, 0.9));
  }
}

/**
 * Draws the three unmistakable highland threat creatures with bold thumbnail-readable silhouettes.
 */
export function drawDistinctCreature(ctx, creature, state, atlas) {
  const species = creature.species || 'bog_lynx';
  const elapsed = state?.elapsed ?? 0;
  const anim = creature.animPhase ?? elapsed * 5;
  const dirX = resolveHorizontalSign(creature);
  const fullAngle = resolveFacingAngle(creature);
  const lean = clamp(Math.sin(fullAngle) * 0.22, -0.25, 0.25);
  const isTelegraph = creature.aiState === 'telegraph';
  const isSnared = creature.aiState === 'snared' || (creature.rootTimer || 0) > 0;
  const hoverLift = species === 'gale_moth' ? 16 + Math.sin(anim * 1.4) * 4 : 0;

  const speciesScale = species === 'gale_moth' ? 1.12 : 1.18;
  const shadowRx = (species === 'antler_hulk' ? 28 : species === 'gale_moth' ? 17 : 19) * speciesScale;
  oval(
    ctx,
    creature.x,
    creature.y + 14,
    shadowRx,
    shadowRx * 0.46,
    0,
    species === 'gale_moth' ? 'rgba(18, 15, 22, 0.34)' : 'rgba(18, 14, 12, 0.46)',
  );

  const drawSpeciesBody = (c) => {
    c.save();
    c.translate(creature.x, creature.y - hoverLift);
    c.scale(speciesScale, speciesScale);
    c.save();
    if (species === 'gale_moth') c.rotate(fullAngle);
    else {
      c.scale(dirX, 1);
      c.rotate(lean);
    }
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = PALETTE.ink;

    if (species === 'bog_lynx') {
      const crouch = isTelegraph ? 0.86 : 1;
      const pounce = creature.aiState === 'attack' ? 1.15 : 1;
      c.scale(crouch * pounce, 2 - crouch * pounce * 0.95);

      const wag = Math.sin(anim * 1.7) * 5;
      c.lineWidth = 5;
      c.strokeStyle = PALETTE.ink;
      c.beginPath();
      c.moveTo(-16, 0);
      c.quadraticCurveTo(-25, wag, -29, wag * 1.4 - 4);
      c.stroke();
      c.strokeStyle = PALETTE.lynxSlate;
      c.lineWidth = 2.6;
      c.stroke();

      c.lineWidth = 2;
      oval(c, -2, 0, 17, 10.5, 0, PALETTE.lynxSlate, PALETTE.ink);
      poly(c, [[6, -12], [13, -7], [15, 0], [13, 7], [6, 12], [3, 5], [3, -5]], '#e8dec6');
      oval(c, 14, 0, 8, 7.5, 0, '#475866', PALETTE.ink);
      for (const side of [-1, 1]) {
        poly(c, [[10, side * 5], [5, side * 13], [15, side * 7]], PALETTE.lynxSlate);
      }
      oval(c, 17.5, -3.2, 2.2, 1.3, 0.25, '#8ee3c8');
      oval(c, 17.5, 3.2, 2.2, 1.3, -0.25, '#8ee3c8');
    } else if (species === 'antler_hulk') {
      const lumber = Math.sin(anim * 0.9) * 2.5;
      const slamLift = isTelegraph ? -6 : 0;
      c.lineWidth = 2.3;

      // Towering 2.5D bark-and-moss forest brute
      poly(
        c,
        [[-22, 6], [-24, -10], [-11, -20], [10, -18], [22, -8], [20, 8], [10, 14], [-12, 14]],
        PALETTE.hulkBark,
      );
      // Heavy mossy ridge on back/shoulders
      poly(
        c,
        [[-18, -8], [-9, -19], [9, -17], [15, -7], [5, -2], [-10, -2]],
        '#536f3f',
      );
      // Heavy clubbed forelimbs
      oval(c, -18, 9 + lumber * 0.4 + slamLift, 7.5, 10, -0.2, '#3b2b20', PALETTE.ink);
      oval(c, 19, 8 - lumber * 0.4 + slamLift, 8, 10.5, 0.2, '#3b2b20', PALETTE.ink);

      // Glowing amber sap chest core
      const corePulse = 0.78 + Math.sin(elapsed * 5 + (creature.x || 0)) * 0.22;
      if (atlas?.amberGlow) {
        c.save();
        c.globalAlpha = 0.6 * corePulse;
        c.drawImage(atlas.amberGlow, -22, -20, 52, 52);
        c.restore();
      }
      oval(c, 4, 3, 7, 8, 0, '#ffaa33', PALETTE.ink);
      oval(c, 5, 3, 3.4, 3.6, 0, '#ffe58f');

      // Snarling bark head + glowing amber eyes
      oval(c, 5, -10, 9.5, 8, 0, '#3e2d21', PALETTE.ink);
      oval(c, 3, -10, 2.2, 1.4, -0.2, '#ffe17d');
      oval(c, 9, -10, 2.2, 1.4, 0.2, '#ffe17d');

      // Wide branching ivory antlers sweeping high above shoulders
      c.fillStyle = '#ece2ca';
      c.strokeStyle = PALETTE.ink;
      c.lineWidth = 2.1;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(4 + side * 4, -15);
        c.quadraticCurveTo(4 + side * 14, -26, 4 + side * 27, -34);
        c.lineTo(4 + side * 31, -39);
        c.lineTo(4 + side * 21, -30);
        c.lineTo(4 + side * 21, -39);
        c.lineTo(4 + side * 16, -38);
        c.lineTo(4 + side * 15, -27);
        c.lineTo(4 + side * 10, -34);
        c.lineTo(4 + side * 6, -32);
        c.lineTo(4 + side * 9, -21);
        c.closePath();
        c.fill();
        c.stroke();
      }
    } else {
      const flap = 0.45 + Math.abs(Math.cos(anim * 1.9)) * 0.65;
      c.lineWidth = 1.9;
      if (atlas?.frostGlow) {
        c.save();
        c.globalAlpha = 0.42;
        c.drawImage(atlas.frostGlow, -34, -34, 68, 68);
        c.restore();
      }
      for (const side of [-1, 1]) {
        c.save();
        c.scale(1, flap);
        c.fillStyle = PALETTE.mothViolet;
        c.beginPath();
        c.moveTo(3, side * 3);
        c.quadraticCurveTo(12, side * 26, -6, side * 29);
        c.quadraticCurveTo(-17, side * 22, -7, side * 5);
        c.closePath();
        c.fill();
        c.stroke();

        c.fillStyle = '#8263a6';
        c.beginPath();
        c.moveTo(-4, side * 3);
        c.quadraticCurveTo(-18, side * 19, -22, side * 10);
        c.quadraticCurveTo(-16, side * 3, -6, side * 2);
        c.closePath();
        c.fill();
        c.stroke();

        oval(c, -4, side * 18, 4.6, 3.1, side * 0.4, '#e5d4ff');
        oval(c, -4, side * 18, 1.5, 1.5, 0, '#2d1c42');
        c.restore();
      }
      oval(c, 0, 0, 12, 4.6, 0, '#cfc3dc', PALETTE.ink);
      c.strokeStyle = '#e7d9f8';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(10, -2);
      c.quadraticCurveTo(18, -9, 21, -6);
      c.moveTo(10, 2);
      c.quadraticCurveTo(18, 9, 21, 6);
      c.stroke();
    }
    c.restore();

    if (isSnared) {
      c.strokeStyle = '#d97a32';
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 6, 18, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  };

  drawSpeciesBody(ctx);

  if (species === 'bog_lynx' && atlas?.greenGlow) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.drawImage(atlas.greenGlow, creature.x - 16, creature.y - 16, 32, 32);
    ctx.restore();
  }

  if ((creature.hitFlash || 0) > 0) {
    const rad = species === 'antler_hulk' ? 50 : 40;
    applySilhouetteFlash(
      ctx,
      creature.x,
      creature.y - hoverLift,
      rad,
      clamp(creature.hitFlash * 2.1, 0, 0.38),
      atlas?.flashCanvas,
      drawSpeciesBody,
    );
    drawImpactSlashMark(ctx, creature.x, creature.y - hoverLift, rad * 0.56, clamp(creature.hitFlash * 4.5, 0, 0.95));
  }

  if (typeof creature.hp === 'number' && typeof creature.maxHp === 'number' && creature.hp < creature.maxHp) {
    const barY = creature.y - hoverLift - (species === 'antler_hulk' ? 44 : 32);
    drawHealthStrip(ctx, creature.x, barY, species === 'antler_hulk' ? 48 : 36, creature.hp / creature.maxHp, PALETTE.crimson);
  }
}

/**
 * Draws the 5 buildable camp structures with crisp 2.5D silhouettes and fuel/armed states.
 */
export function drawCampStructure(ctx, structure, state, atlas) {
  const elapsed = state?.elapsed ?? 0;
  const type = structure.type || 'hearth';

  const drawStruct = (c) => {
    c.save();
    c.translate(structure.x, structure.y);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = PALETTE.ink;

    if (type === 'hearth') {
      const lit = structure.fuel === undefined ? true : structure.fuel > 0;
      oval(c, 0, 4, 30, 20, 0, lit ? 'rgba(38, 22, 12, 0.55)' : 'rgba(26, 25, 24, 0.45)');
      c.lineWidth = 1.9;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const sx = Math.cos(a) * 23;
        const sy = Math.sin(a) * 14 + 2;
        oval(c, sx, sy, 8.2, 6.2, a * 0.4, i % 2 === 0 ? '#687176' : '#58625b', PALETTE.ink);
        oval(c, sx - 2, sy - 2, 3.2, 1.7, 0, 'rgba(215, 220, 212, 0.28)');
      }
      for (const ang of [-0.48, 0.48]) {
        c.save();
        c.rotate(ang);
        roundBox(c, -14, -3.5, 28, 7, 2.5, '#38251a');
        c.restore();
      }
      if (lit) {
        if (atlas?.amberGlow) {
          c.save();
          c.globalAlpha = 0.6 + Math.sin(elapsed * 11) * 0.08;
          c.drawImage(atlas.amberGlow, -56, -64, 112, 112);
          c.restore();
        }
        const sway = Math.sin(elapsed * 12 + structure.x) * 2.5;
        const pulse = 1 + Math.sin(elapsed * 16) * 0.1;
        c.fillStyle = PALETTE.fireHalo;
        c.beginPath();
        c.moveTo(sway, -32 * pulse);
        c.quadraticCurveTo(15, -14, 11, 2);
        c.lineTo(-11, 2);
        c.quadraticCurveTo(-15, -14, sway, -32 * pulse);
        c.closePath();
        c.fill();
        c.stroke();

        c.fillStyle = PALETTE.fireCore;
        c.beginPath();
        c.moveTo(sway * 0.6, -21 * pulse);
        c.quadraticCurveTo(7, -9, 5, 1);
        c.lineTo(-5, 1);
        c.quadraticCurveTo(-7, -9, sway * 0.6, -21 * pulse);
        c.closePath();
        c.fill();

        for (let e = 0; e < 3; e++) {
          const ep = (elapsed * 1.4 + e * 0.33) % 1;
          oval(c, Math.sin(elapsed * 5 + e * 2.1) * 8, -18 - ep * 28, 1.8 * (1 - ep * 0.5), 1.8 * (1 - ep * 0.5), 0, `rgba(255, 223, 120, ${1 - ep})`);
        }
      }
    } else if (type === 'palisade') {
      oval(c, 0, 12, 30, 11, 0, 'rgba(18, 15, 12, 0.42)');
      c.lineWidth = 2;
      for (const sx of [-18, -6, 6, 18]) {
        poly(c, [[sx - 5.5, 11], [sx - 5, -18], [sx, -26], [sx + 5, -18], [sx + 5.5, 11]], sx % 12 === 0 ? '#744b2c' : '#633e24');
        poly(c, [[sx - 4, -18], [sx, -25], [sx + 4, -18]], '#cfad7b', null);
      }
      roundBox(c, -24, -6, 48, 7, 2, '#53341d');
      c.strokeStyle = '#c8aa74';
      c.lineWidth = 2;
      for (const rx of [-12, 0, 12]) {
        c.beginPath();
        c.moveTo(rx - 4, -9);
        c.lineTo(rx + 4, 2);
        c.moveTo(rx + 4, -9);
        c.lineTo(rx - 4, 2);
        c.stroke();
      }
    } else if (type === 'lantern_post') {
      oval(c, 0, 11, 16, 7, 0, 'rgba(18, 15, 12, 0.42)');
      c.lineWidth = 2;
      oval(c, 0, 8, 10, 5.5, 0, '#626b70', PALETTE.ink);
      c.fillStyle = '#6b4326';
      c.beginPath();
      c.moveTo(-4, 8);
      c.lineTo(-4, -36);
      c.quadraticCurveTo(-4, -46, 8, -44);
      c.lineTo(14, -40);
      c.lineTo(14, -36);
      c.lineTo(6, -38);
      c.quadraticCurveTo(2, -39, 2, -32);
      c.lineTo(2, 8);
      c.closePath();
      c.fill();
      c.stroke();

      const swing = Math.sin(elapsed * 2.4 + structure.x * 0.05) * 2.2;
      if (atlas?.amberGlow) {
        c.save();
        c.globalAlpha = 0.65;
        c.drawImage(atlas.amberGlow, 12 + swing - 42, -26 - 42, 84, 84);
        c.restore();
      }
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(12, -37);
      c.lineTo(12 + swing, -30);
      c.stroke();
      roundBox(c, 6 + swing, -30, 12, 15, 3, PALETTE.fireCore);
      c.fillStyle = PALETTE.brass;
      c.fillRect(5 + swing, -31, 14, 3);
      c.fillRect(5 + swing, -16, 14, 3);
    } else if (type === 'thorn_snare') {
      const armed = structure.armed !== false;
      oval(c, 0, 2, 22, 12, 0, 'rgba(20, 16, 12, 0.35)');
      c.lineWidth = 1.9;
      oval(c, 0, 0, 18, 10, 0, '#3d454c', PALETTE.ink);
      const sp = armed ? 7.5 : 1.5;
      for (const side of [-1, 1]) {
        poly(
          c,
          [
            [-14, side * sp], [-9, side * (sp + 5)], [-4, side * sp], [0, side * (sp + 5)],
            [5, side * sp], [10, side * (sp + 5)], [14, side * sp], [11, side * (sp - 3)], [-11, side * (sp - 3)],
          ],
          armed ? '#7f8c96' : '#525b63',
        );
      }
      c.strokeStyle = '#4e693b';
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(0, 0, 16, 0.2, Math.PI - 0.2);
      c.stroke();
    } else if (type === 'drying_rack') {
      oval(c, 0, 11, 27, 9, 0, 'rgba(18, 15, 12, 0.42)');
      c.lineWidth = 2;
      for (const sx of [-19, 19]) {
        poly(c, [[sx - 6, 11], [sx, -26], [sx + 6, 11], [sx + 2, 11], [sx, -16], [sx - 2, 11]], '#6f4729');
      }
      roundBox(c, -24, -22, 48, 5, 2, '#6f4729');
      const sway = Math.sin(elapsed * 2 + structure.x) * 1.4;
      oval(c, -10 + sway, -8, 3.8, 9, 0.1, '#85abb8', PALETTE.ink);
      oval(c, 2 + sway, -8, 3.8, 9, 0.1, '#85abb8', PALETTE.ink);
      oval(c, 12 + sway, -9, 4.2, 8, -0.15, '#ccb64c', PALETTE.ink);
    }
    c.restore();
  };

  drawStruct(ctx);

  if ((structure.hitFlash || 0) > 0) {
    applySilhouetteFlash(ctx, structure.x, structure.y - 10, 42, clamp(structure.hitFlash * 4.2, 0, 0.88), atlas?.flashCanvas, drawStruct);
  }
  if (typeof structure.hp === 'number' && typeof structure.maxHp === 'number' && structure.hp < structure.maxHp) {
    drawHealthStrip(ctx, structure.x, structure.y + 20, 38, structure.hp / structure.maxHp, PALETTE.amber);
  }
}

/**
 * Draws resource nodes (Scots pine, flint outcrop, berry bramble, yarrow herbs,
 * amber resin stump, shimmering fish ripples) and depleted stumps/bases.
 */
export function drawResourceNode(ctx, node, state) {
  const elapsed = state?.elapsed ?? 0;
  const kind = node.kind || 'pine';
  const depleted = (node.hp ?? 1) <= 0 || (node.respawnTimer ?? 0) > 0;
  const sway = Math.sin(elapsed * 1.9 + (node.swayPhase || node.x * 0.03)) * 2.4;
  const shakeX = (node.hitFlash || 0) > 0 ? Math.sin(elapsed * 55) * 3 * node.hitFlash : 0;

  ctx.save();
  ctx.translate(node.x + shakeX, node.y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.ink;

  if (depleted) {
    oval(ctx, 0, 4, 16, 8, 0, 'rgba(20, 16, 12, 0.3)');
    if (kind === 'pine' || kind === 'resin_stump') {
      ctx.lineWidth = 1.8;
      roundBox(ctx, -10, -4, 20, 12, 3, '#5c3c24');
      oval(ctx, 0, -4, 10, 4.5, 0, '#d4b383', PALETTE.ink);
    } else if (kind === 'flint') {
      ctx.lineWidth = 1.6;
      oval(ctx, -4, 2, 7, 4, 0.2, '#48545e', PALETTE.ink);
      oval(ctx, 5, 3, 5, 3, -0.3, '#48545e', PALETTE.ink);
    }
    ctx.restore();
    return;
  }

  if (kind === 'pine') {
    oval(ctx, 4, 12, 27, 13, 0, 'rgba(18, 16, 13, 0.42)');
    ctx.lineWidth = 2.1;
    poly(ctx, [[-8, 12], [-5, -24], [5, -24], [8, 12]], '#5b3c27');
    const tiers = [
      { y: -22, rx: 28, ry: 17, col: '#28422f' },
      { y: -38, rx: 22, ry: 15, col: '#38593d' },
      { y: -52, rx: 14, ry: 12, col: '#4d734b' },
    ];
    tiers.forEach((tier, t) => {
      const ox = sway * (0.4 + t * 0.35);
      ctx.fillStyle = tier.col;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rBump = i % 2 === 0 ? 1.06 : 0.86;
        const px = ox + Math.cos(a) * tier.rx * rBump;
        const py = tier.y + Math.sin(a) * tier.ry * rBump;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      oval(ctx, ox - 3, tier.y - tier.ry * 0.32, tier.rx * 0.56, tier.ry * 0.35, -0.2, 'rgba(166, 198, 124, 0.25)');
    });
  } else if (kind === 'flint') {
    oval(ctx, 0, 9, 24, 10, 0, 'rgba(18, 16, 14, 0.42)');
    ctx.lineWidth = 2;
    const spires = [
      { pts: [[-18, 8], [-11, -14], [0, -6], [-2, 10]], col: '#505f6b', hi: '#8ca0ae' },
      { pts: [[2, 10], [8, -16], [19, 3], [14, 11]], col: '#5b6c78', hi: '#9eb2bf' },
      { pts: [[-8, 11], [-2, -21], [10, -8], [7, 11]], col: '#697b87', hi: '#b4c5d0' },
    ];
    for (const sp of spires) {
      poly(ctx, sp.pts, sp.col);
      poly(ctx, [
        [sp.pts[1][0], sp.pts[1][1] + 2],
        [sp.pts[2][0] - 2, sp.pts[2][1] + 2],
        [(sp.pts[0][0] + sp.pts[3][0]) * 0.5, 4],
      ], sp.hi, null);
    }
  } else if (kind === 'bramble') {
    oval(ctx, 0, 7, 20, 9, 0, 'rgba(18, 18, 14, 0.38)');
    ctx.lineWidth = 1.8;
    oval(ctx, 0, 0, 18, 12, 0, '#32482c', PALETTE.ink);
    oval(ctx, -4, -4, 12, 8, -0.2, '#44613b', PALETTE.ink);
    for (const [bx, by] of [[-8, -3], [4, -6], [9, 1], [-1, 3], [-11, 4]]) {
      oval(ctx, bx, by, 3.6, 3.6, 0, '#c82b41', PALETTE.ink);
      oval(ctx, bx - 1, by - 1.2, 1, 1, 0, 'rgba(255, 224, 228, 0.75)');
    }
  } else if (kind === 'herb') {
    oval(ctx, 0, 6, 15, 7, 0, 'rgba(18, 18, 14, 0.3)');
    for (const [dx, dy, r] of [[-7, -12, 4.5], [0, -15, 5], [8, -11, 4.2]]) {
      ctx.strokeStyle = '#466a3c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.quadraticCurveTo(dx * 0.4, -3, dx + sway * 0.5, dy);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      oval(ctx, dx + sway * 0.5, dy, r, r, 0, '#e5c14d', PALETTE.ink);
    }
  } else if (kind === 'resin_stump') {
    oval(ctx, 0, 9, 20, 9, 0, 'rgba(18, 16, 13, 0.42)');
    ctx.lineWidth = 2;
    poly(ctx, [[-14, 8], [-11, -12], [11, -12], [15, 8]], '#5d3e28');
    oval(ctx, 0, -12, 11, 5, 0, '#c9a16d', PALETTE.ink);
    ctx.fillStyle = '#efa12e';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.bezierCurveTo(-10, -2, -8, 6, -4, 6);
    ctx.bezierCurveTo(0, 6, 1, -2, -4, -9);
    ctx.moveTo(6, -10);
    ctx.bezierCurveTo(10, -4, 10, 2, 6, 2);
    ctx.bezierCurveTo(3, 2, 3, -4, 6, -10);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'fish') {
    const rPhase = (elapsed * 0.7 + hashCoords(node.x, node.y, 9)) % 1;
    for (let ring = 0; ring < 2; ring++) {
      const p = (rPhase + ring * 0.5) % 1;
      ctx.strokeStyle = `rgba(182, 232, 224, ${(1 - p) * 0.58})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9 + p * 18, 5 + p * 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const swimAng = elapsed * 1.4 + node.x;
    oval(ctx, Math.cos(swimAng) * 7, Math.sin(swimAng) * 4, 6.5, 2.5, swimAng + Math.PI * 0.5, 'rgba(138, 198, 206, 0.72)');
  }

  if ((node.hitFlash || 0) > 0) {
    oval(ctx, 0, -10, 20, 20, 0, `rgba(255, 248, 228, ${clamp(node.hitFlash * 4.2, 0, 0.72)})`);
  }
  ctx.restore();
}
