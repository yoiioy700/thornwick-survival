/**
 * Diegetic Canvas 2D HUD rendered in the same ink-and-gouache aesthetic as the world:
 * weathered parchment plates, carved oak frames, brass rivets, sundial, camp radar,
 * 8-slot hotbar, field craft & build journal, threat edge chevrons, and title/gameover screens.
 */

import {
  ITEMS,
  PALETTE,
  STRUCTURE_BLUEPRINT_LIST,
  WORLD_SIZE,
} from './config.js';
import { worldToScreen } from './camera.js';
import { evaluateResourceTradeoffs, getAvailableRecipes } from './crafting.js';
import { countInventoryItem } from './inventory.js';
import { clamp } from './random.js';
import { drawItemIcon } from './sprites.js';

const DISPLAY_FONT = "Georgia, 'Times New Roman', serif";
const NUM_FONT = "'Trebuchet MS', 'Segoe UI', sans-serif";

function drawOutlinedText(
  ctx,
  text,
  x,
  y,
  font,
  fillStyle,
  strokeStyle = PALETTE.ink,
  lineWidth = 3.6,
  align = 'left',
  baseline = 'middle',
) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (lineWidth > 0) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawBrassRivet(ctx, cx, cy, r = 3.5) {
  ctx.save();
  ctx.fillStyle = PALETTE.brass;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f5dc93';
  ctx.beginPath();
  ctx.arc(cx - r * 0.28, cy - r * 0.28, r * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParchmentPanel(ctx, x, y, w, h, options = {}) {
  const radius = options.radius ?? 8;
  const oakBorder = options.oakBorder ?? 4;
  const rivets = options.rivets !== false;

  ctx.save();
  // Soft world shadow
  ctx.fillStyle = 'rgba(12, 9, 7, 0.48)';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 4, w, h, radius + 2);
  ctx.fill();

  // Carved oak outer frame
  const oakGrad = ctx.createLinearGradient(x, y, x, y + h);
  oakGrad.addColorStop(0, '#63432d');
  oakGrad.addColorStop(0.5, PALETTE.oak);
  oakGrad.addColorStop(1, '#362317');
  ctx.fillStyle = oakGrad;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();

  // Inner weathered parchment face
  const px = x + oakBorder;
  const py = y + oakBorder;
  const pw = w - oakBorder * 2;
  const ph = h - oakBorder * 2;
  const pGrad = ctx.createLinearGradient(px, py, px, py + ph);
  pGrad.addColorStop(0, '#f2e8cf');
  pGrad.addColorStop(0.55, PALETTE.parchment);
  pGrad.addColorStop(1, '#d4c19a');
  ctx.fillStyle = pGrad;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, Math.max(3, radius - 2));
  ctx.fill();
  ctx.stroke();

  // Subtle parchment ruled grain lines
  ctx.strokeStyle = 'rgba(120, 92, 54, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let ly = py + 14; ly < py + ph - 8; ly += 16) {
    ctx.moveTo(px + 8, ly);
    ctx.lineTo(px + pw - 8, ly);
  }
  ctx.stroke();

  // Stitched inner rule
  ctx.strokeStyle = 'rgba(104, 76, 44, 0.45)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.roundRect(px + 3, py + 3, pw - 6, ph - 6, Math.max(2, radius - 4));
  ctx.stroke();
  ctx.setLineDash([]);

  if (rivets) {
    const off = oakBorder + 5;
    drawBrassRivet(ctx, x + off, y + off, 3.2);
    drawBrassRivet(ctx, x + w - off, y + off, 3.2);
    drawBrassRivet(ctx, x + off, y + h - off, 3.2);
    drawBrassRivet(ctx, x + w - off, y + h - off, 3.2);
  }
  ctx.restore();
}

function drawDarkOakRibbon(ctx, x, y, w, h, radius = 7) {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 9, 7, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 3, w, h, radius);
  ctx.fill();

  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#442e1f');
  grad.addColorStop(1, '#261911');
  ctx.fillStyle = grad;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 150, 63, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(x + 2.5, y + 2.5, w - 5, h - 5, Math.max(2, radius - 2));
  ctx.stroke();
  ctx.restore();
}

function drawVitalGlyph(ctx, kind, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  if (kind === 'hp') {
    ctx.fillStyle = PALETTE.crimson;
    ctx.beginPath();
    ctx.moveTo(0, 6.5);
    ctx.bezierCurveTo(-9, 1, -9, -6, -4, -6.5);
    ctx.bezierCurveTo(-1, -6.8, 0, -4, 0, -2.5);
    ctx.bezierCurveTo(0, -4, 1, -6.8, 4, -6.5);
    ctx.bezierCurveTo(9, -6, 9, 1, 0, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'hunger') {
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(0, -1, 6.8, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2ca7e';
    ctx.beginPath();
    ctx.ellipse(0, -1, 6.8, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'warmth') {
    ctx.fillStyle = PALETTE.fireHalo;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(7, -1, 5.2, 5.5);
    ctx.quadraticCurveTo(0, 8, -5.2, 5.5);
    ctx.quadraticCurveTo(-7, -1, 0, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.arc(0, 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeatherGlyph(ctx, weather, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (weather === 'clear') {
    ctx.fillStyle = PALETTE.fireCore;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = PALETTE.fireCore;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
      ctx.lineTo(Math.cos(a) * 8.2, Math.sin(a) * 8.2);
      ctx.stroke();
    }
  } else if (weather === 'mist') {
    ctx.strokeStyle = '#d8eae6';
    ctx.lineWidth = 2;
    for (const wy of [-3.5, 0.5, 4.5]) {
      ctx.beginPath();
      ctx.moveTo(-7, wy);
      ctx.quadraticCurveTo(-2, wy - 2, 2, wy);
      ctx.quadraticCurveTo(5, wy + 1.5, 8, wy);
      ctx.stroke();
    }
  } else if (weather === 'rain') {
    ctx.strokeStyle = '#8ad0f0';
    ctx.lineWidth = 2;
    for (const dx of [-4, 0, 4]) {
      ctx.beginPath();
      ctx.moveTo(dx + 1, -5);
      ctx.lineTo(dx - 2, 5);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#ffe272';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(2, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(-2, 7);
    ctx.lineTo(5, -1);
    ctx.lineTo(1, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawBlueprintGlyph(ctx, bpId, cx, cy, size = 26) {
  const s = size / 28;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (bpId === 'hearth') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = '#6c757a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 8, Math.sin(a) * 5 + 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.fireHalo;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.quadraticCurveTo(8, -1, 5, 5);
    ctx.lineTo(-5, 5);
    ctx.quadraticCurveTo(-8, -1, 0, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.arc(0, 1, 2.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (bpId === 'palisade') {
    for (const sx of [-7, 0, 7]) {
      ctx.fillStyle = sx === 0 ? '#784c2c' : '#633d23';
      ctx.beginPath();
      ctx.moveTo(sx - 3.2, 10);
      ctx.lineTo(sx - 3, -5);
      ctx.lineTo(sx, -11);
      ctx.lineTo(sx + 3, -5);
      ctx.lineTo(sx + 3.2, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#c8aa74';
    ctx.fillRect(-10, -1, 20, 3);
  } else if (bpId === 'lantern_post') {
    ctx.fillStyle = '#6b4326';
    ctx.fillRect(-6, -10, 4, 21);
    ctx.strokeRect(-6, -10, 4, 21);
    ctx.fillRect(-6, -10, 13, 3.2);
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.roundRect(1, -5, 8, 10, 2);
    ctx.fill();
    ctx.stroke();
  } else if (bpId === 'thorn_snare') {
    ctx.fillStyle = '#5a656e';
    ctx.beginPath();
    ctx.ellipse(0, 2, 11, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9aa8b2';
    for (const tx of [-7, -2, 3, 8]) {
      ctx.beginPath();
      ctx.moveTo(tx - 2, -2);
      ctx.lineTo(tx, -8);
      ctx.lineTo(tx + 2, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#6f4729';
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.lineTo(-4, -10);
    ctx.lineTo(4, -10);
    ctx.lineTo(10, 10);
    ctx.stroke();
    ctx.fillRect(-11, -9, 22, 3.2);
    ctx.fillStyle = '#85abb8';
    ctx.fillRect(-4, -5, 3, 8);
    ctx.fillRect(2, -5, 3, 8);
  }
  ctx.restore();
}

function drawCampRadar(ctx, state, x, y, w, h) {
  drawParchmentPanel(ctx, x, y, w, h, { radius: 6, oakBorder: 3, rivets: false });
  const pad = 6;
  const mapX = x + pad;
  const mapY = y + pad;
  const mapW = w - pad * 2;
  const mapH = h - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 3);
  ctx.clip();

  // Highland biome regions
  ctx.fillStyle = '#475057';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  ctx.fillStyle = '#2b4a4a';
  ctx.beginPath();
  ctx.moveTo(mapX + mapW * 0.25, mapY + mapH);
  ctx.lineTo(mapX + mapW, mapY + mapH * 0.25);
  ctx.lineTo(mapX + mapW, mapY + mapH);
  ctx.closePath();
  ctx.fill();

  const sx = mapW / (state.world?.width || WORLD_SIZE.width);
  const sy = mapH / (state.world?.height || WORLD_SIZE.height);

  // Central pine clearing
  ctx.fillStyle = '#537243';
  ctx.beginPath();
  ctx.ellipse(
    mapX + 1300 * sx,
    mapY + 1000 * sy,
    510 * sx,
    460 * sy,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Reed pools
  ctx.fillStyle = '#214045';
  for (const pool of state.world?.waterPools || []) {
    ctx.beginPath();
    ctx.ellipse(mapX + pool.x * sx, mapY + pool.y * sy, pool.rx * sx, pool.ry * sy, pool.rotation || 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Camp structures in brass/gold
  for (const struct of state.structures || []) {
    if (!struct || struct.hp <= 0) continue;
    const bx = mapX + struct.x * sx;
    const by = mapY + struct.y * sy;
    if (struct.type === 'hearth' && (struct.fuel ?? 1) > 0) {
      ctx.fillStyle = 'rgba(255, 194, 72, 0.36)';
      ctx.beginPath();
      ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = struct.type === 'hearth' ? PALETTE.fireCore : PALETTE.brass;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1;
    ctx.fillRect(bx - 2.3, by - 2.3, 4.6, 4.6);
    ctx.strokeRect(bx - 2.3, by - 2.3, 4.6, 4.6);
  }

  // Active threats in bold crimson / violet dots
  for (const creature of state.creatures || []) {
    if (!creature || creature.hp <= 0) continue;
    const cx = mapX + creature.x * sx;
    const cy = mapY + creature.y * sy;
    ctx.fillStyle = creature.species === 'gale_moth' ? '#c9a6ff' : '#ff4747';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, creature.species === 'antler_hulk' ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Survivor dot in crisp white/emerald
  if (state.player) {
    const px = mapX + state.player.x * sx;
    const py = mapY + state.player.y * sy;
    ctx.fillStyle = '#e8ffea';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  drawOutlinedText(
    ctx,
    'RADAR',
    x + w * 0.5,
    y + h - 11,
    `700 9px ${NUM_FONT}`,
    PALETTE.parchment,
    PALETTE.ink,
    2.4,
    'center',
  );
}

/**
 * Draws the top-left Vitals parchment plate (Health, Hunger, Warmth, Stamina)
 * and the top-right Brass Day-Night Sundial + Camp Radar + Mute button.
 */
export function drawVitalsAndDayDial(ctx, state, hitZones = null) {
  const viewW = ctx.canvas?.width || 1280;
  const player = state?.player;
  const day = state?.day || { number: 1, timeOfDay: 0.25, phase: 'day', weather: 'clear', temperature: 16 };

  // 1. Top-Left Vitals Plate (~294x118)
  const vx = 16;
  const vy = 14;
  const vw = 294;
  const vh = 118;
  drawParchmentPanel(ctx, vx, vy, vw, vh, { radius: 8, oakBorder: 4 });

  if (player) {
    const bars = [
      {
        kind: 'hp',
        label: 'HEALTH',
        val: Math.ceil(clamp(player.hp, 0, player.maxHp || 100)),
        max: player.maxHp || 100,
        fillA: '#df4a4a',
        fillB: PALETTE.crimson,
        y: vy + 22,
      },
      {
        kind: 'hunger',
        label: 'HUNGER',
        val: Math.ceil(clamp(player.hunger, 0, player.maxHunger || 100)),
        max: player.maxHunger || 100,
        fillA: '#f0ad3e',
        fillB: PALETTE.amber,
        y: vy + 51,
      },
      {
        kind: 'warmth',
        label: 'WARMTH',
        val: Math.ceil(clamp(player.warmth, 0, player.maxWarmth || 100)),
        max: player.maxWarmth || 100,
        fillA: '#f58438',
        fillB: '#d9571e',
        y: vy + 80,
      },
    ];

    for (const bar of bars) {
      drawVitalGlyph(ctx, bar.kind, vx + 23, bar.y);
      const bx = vx + 39;
      const bw = 240;
      const bh = 21;
      const by = bar.y - bh * 0.5;
      const ratio = clamp(bar.val / Math.max(1, bar.max), 0, 1);

      ctx.save();
      ctx.fillStyle = '#281d16';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      if (ratio > 0.01) {
        const fillGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
        fillGrad.addColorStop(0, bar.fillA);
        fillGrad.addColorStop(1, bar.fillB);
        ctx.fillStyle = fillGrad;
        ctx.beginPath();
        ctx.roundRect(bx + 1.5, by + 1.5, Math.max(6, (bw - 3) * ratio), bh - 3, 3.5);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 245, 224, 0.22)';
        ctx.fillRect(bx + 3, by + 2.5, Math.max(4, (bw - 6) * ratio), 4);
      }

      if (bar.val < 30 && Math.sin((state.elapsed || 0) * 8) > 0) {
        ctx.strokeStyle = '#ff6c5c';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(bx - 1, by - 1, bw + 2, bh + 2, 5.5);
        ctx.stroke();
      }
      ctx.restore();

      drawOutlinedText(
        ctx,
        bar.label,
        bx + 8,
        bar.y + 0.5,
        `800 12px ${NUM_FONT}`,
        '#fff7e6',
        PALETTE.ink,
        3.2,
        'left',
      );
      drawOutlinedText(
        ctx,
        `${bar.val}/${bar.max}`,
        bx + bw - 7,
        bar.y + 0.5,
        `900 14px ${NUM_FONT}`,
        '#fff9eb',
        PALETTE.ink,
        3.6,
        'right',
      );
    }

    // Compact Stamina strip along bottom
    const sy = vy + 100;
    const sx = vx + 39;
    const sw = 240;
    const sh = 9;
    const sRatio = clamp((player.stamina ?? 100) / Math.max(1, player.maxStamina || 100), 0, 1);

    drawOutlinedText(ctx, 'STM', vx + 23, sy + 4, `800 9px ${NUM_FONT}`, PALETTE.ink, '#f2e8cf', 0, 'center');
    ctx.save();
    ctx.fillStyle = '#241c16';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, 4);
    ctx.fill();
    ctx.stroke();
    if (sRatio > 0.01) {
      ctx.fillStyle = PALETTE.teal;
      ctx.beginPath();
      ctx.roundRect(sx + 1, sy + 1, Math.max(4, (sw - 2) * sRatio), sh - 2, 3);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Top-Right Camp Radar (~114x92) + Day-Night Sundial Plate (~258x118)
  const dialW = 258;
  const dialH = 118;
  const dialX = viewW - dialW - 16;
  const dialY = 14;

  const radarW = 114;
  const radarH = 92;
  const radarX = dialX - radarW - 10;
  const radarY = 14;
  drawCampRadar(ctx, state, radarX, radarY, radarW, radarH);

  drawParchmentPanel(ctx, dialX, dialY, dialW, dialH, { radius: 8, oakBorder: 4 });

  // Ornate circular brass sundial on left of top-right card
  const cx = dialX + 46;
  const cy = dialY + 59;
  const rad = 33;
  ctx.save();
  ctx.fillStyle = 'rgba(18, 14, 10, 0.35)';
  ctx.beginPath();
  ctx.arc(cx + 1, cy + 2, rad + 5, 0, Math.PI * 2);
  ctx.fill();

  // Rotating sky disc: daytime top when timeOfDay ~ 0.38, nighttime top when timeOfDay ~ 0.88
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.clip();

  const dialAngle = (day.timeOfDay - 0.38) * Math.PI * 2;
  ctx.translate(cx, cy);
  ctx.rotate(-dialAngle);

  // Day sky half
  ctx.fillStyle = '#5c91b5';
  ctx.fillRect(-rad - 4, -rad - 4, rad * 2 + 8, rad + 4);
  // Night indigo half
  ctx.fillStyle = '#1b2747';
  ctx.fillRect(-rad - 4, 0, rad * 2 + 8, rad + 4);

  // Horizon gold band
  ctx.fillStyle = 'rgba(232, 154, 72, 0.45)';
  ctx.fillRect(-rad - 4, -5, rad * 2 + 8, 10);

  // Sun orb at top (0, -19)
  ctx.fillStyle = PALETTE.fireCore;
  ctx.strokeStyle = PALETTE.fireHalo;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -18, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crescent moon at bottom (0, +18)
  ctx.fillStyle = '#e7eefc';
  ctx.beginPath();
  ctx.arc(0, 18, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b2747';
  ctx.beginPath();
  ctx.arc(2.8, 16.5, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Brass bezel + pointer notch at top
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.brass;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();

  // Brass pointer triangle at top
  ctx.fillStyle = '#ffdf78';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - rad + 5);
  ctx.lineTo(cx - 5, cy - rad - 5);
  ctx.lineTo(cx + 5, cy - rad - 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Right text column inside Day-Night card
  const tx = dialX + 90;
  const phaseLabel = String(day.phase || 'day').toUpperCase();
  const dayTitle = `DAY ${day.number || 1} · ${phaseLabel}`;
  drawOutlinedText(
    ctx,
    dayTitle,
    tx,
    dialY + 29,
    `900 17px ${DISPLAY_FONT}`,
    PALETTE.ink,
    '#f8efe0',
    0,
    'left',
  );

  // Weather badge pill
  const weather = String(day.weather || 'clear').toLowerCase();
  const weatherText = `${weather.toUpperCase()} · ${day.temperature ?? 12}°C`;
  drawDarkOakRibbon(ctx, tx, dialY + 46, 150, 27, 6);
  drawWeatherGlyph(ctx, weather, tx + 16, dialY + 59.5);
  drawOutlinedText(
    ctx,
    weatherText,
    tx + 30,
    dialY + 60,
    `800 12.5px ${NUM_FONT}`,
    '#fff5dc',
    PALETTE.ink,
    3,
    'left',
  );

  // Camp warmth / danger hint
  const dangerHint =
    day.phase === 'night' || weather === 'storm'
      ? 'Stay near Firelight'
      : day.phase === 'dusk'
        ? 'Light Hearth & Lanterns'
        : 'Gather & Fortify Camp';
  drawOutlinedText(
    ctx,
    dangerHint,
    tx,
    dialY + 91,
    `700 11.5px ${DISPLAY_FONT}`,
    '#4f341f',
    '#f2e8cf',
    0,
    'left',
  );

  // Compact Mute toggle pill tucked just below Radar
  const muteW = 114;
  const muteH = 22;
  const muteX = radarX;
  const muteY = radarY + radarH + 6;
  drawDarkOakRibbon(ctx, muteX, muteY, muteW, muteH, 5);
  const muteLabel = state.audioMuted ? '[M] SOUND OFF' : '[M] SOUND ON';
  drawOutlinedText(
    ctx,
    muteLabel,
    muteX + muteW * 0.5,
    muteY + muteH * 0.5 + 0.5,
    `700 10.5px ${NUM_FONT}`,
    state.audioMuted ? '#d98c72' : '#ebd9b5',
    PALETTE.ink,
    2.4,
    'center',
  );
  if (hitZones) {
    hitZones.muteBtn = { x: muteX, y: muteY, w: muteW, h: muteH };
  }
}

/**
 * Draws the bottom-center 8-slot carved-oak & stitched-leather Inventory Hotbar
 * and contextual control prompt ribbon directly above it.
 */
export function drawInventoryHotbar(ctx, state, hitZones = null) {
  const viewW = ctx.canvas?.width || 1280;
  const viewH = ctx.canvas?.height || 800;
  const slots = state?.inventory?.slots || [];
  const equipped = state?.player?.equippedSlot ?? 0;

  const slotSize = 58;
  const gap = 8;
  const padX = 14;
  const padY = 10;
  const trayW = slots.length * slotSize + (slots.length - 1) * gap + padX * 2;
  const trayH = slotSize + padY * 2;
  const trayX = Math.round((viewW - trayW) * 0.5);
  const trayY = viewH - trayH - 14;

  // Contextual prompt ribbon above hotbar
  const promptText =
    state?.player?.nearbyPrompt ||
    '[LMB] Gather/Strike · [C] Craft · [E] Stoke Hearth · [F] Use Item';
  ctx.save();
  ctx.font = `700 13px ${DISPLAY_FONT}`;
  const textW = ctx.measureText(promptText).width;
  const ribW = Math.max(360, Math.min(620, Math.round(textW + 38)));
  const ribH = 28;
  const ribX = Math.round((viewW - ribW) * 0.5);
  const ribY = trayY - ribH - 7;
  ctx.restore();

  drawDarkOakRibbon(ctx, ribX, ribY, ribW, ribH, 7);
  drawOutlinedText(
    ctx,
    promptText,
    viewW * 0.5,
    ribY + ribH * 0.5 + 0.5,
    `700 13px ${DISPLAY_FONT}`,
    '#f6ead0',
    PALETTE.ink,
    3,
    'center',
  );

  // Carved oak hotbar housing
  drawParchmentPanel(ctx, trayX, trayY, trayW, trayH, { radius: 9, oakBorder: 5 });

  if (hitZones) {
    hitZones.hotbarSlots = [];
  }

  for (let i = 0; i < slots.length; i++) {
    const sx = trayX + padX + i * (slotSize + gap);
    const sy = trayY + padY;
    const slot = slots[i];
    const isSelected = i === equipped && !state?.player?.buildBlueprintId;

    ctx.save();
    // Stitched dark leather slot recess
    ctx.fillStyle = isSelected ? '#442e1d' : '#2b1e16';
    ctx.strokeStyle = isSelected ? '#ffdf78' : PALETTE.ink;
    ctx.lineWidth = isSelected ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(sx, sy, slotSize, slotSize, 6);
    ctx.fill();
    ctx.stroke();

    if (isSelected) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(sx - 2, sy - 2, slotSize + 4, slotSize + 4, 7.5);
      ctx.stroke();
    }

    ctx.strokeStyle = isSelected ? 'rgba(255, 223, 120, 0.45)' : 'rgba(148, 114, 76, 0.36)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.roundRect(sx + 3.5, sy + 3.5, slotSize - 7, slotSize - 7, 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Key number badge [1]..[8]
    drawOutlinedText(
      ctx,
      String(i + 1),
      sx + 7,
      sy + 11,
      `800 11.5px ${NUM_FONT}`,
      isSelected ? '#ffdf78' : '#d6c39c',
      PALETTE.ink,
      2.6,
      'left',
    );

    if (slot && slot.id) {
      drawItemIcon(ctx, slot.id, sx + slotSize * 0.5, sy + slotSize * 0.5 - 2, 36);
      const itemDef = ITEMS[slot.id];

      if (slot.id === 'torch' && (state?.player?.torchFuel || 0) > 0 && isSelected) {
        const fuelFrac = clamp(state.player.torchFuel / (itemDef?.fuelMax || 75), 0, 1);
        ctx.fillStyle = '#1b140f';
        ctx.fillRect(sx + 7, sy + slotSize - 8, slotSize - 14, 4);
        ctx.fillStyle = PALETTE.fireHalo;
        ctx.fillRect(sx + 7, sy + slotSize - 8, (slotSize - 14) * fuelFrac, 4);
      }

      if (slot.count > 1 || itemDef?.maxStack > 1) {
        drawOutlinedText(
          ctx,
          String(slot.count),
          sx + slotSize - 5,
          sy + slotSize - 10,
          `900 16px ${NUM_FONT}`,
          '#fff9ea',
          PALETTE.ink,
          4,
          'right',
        );
      } else if (itemDef) {
        drawOutlinedText(
          ctx,
          itemDef.shortName.slice(0, 8).toUpperCase(),
          sx + slotSize * 0.5,
          sy + slotSize - 8,
          `800 9px ${NUM_FONT}`,
          '#ebd9b5',
          PALETTE.ink,
          2.6,
          'center',
        );
      }
    }

    if (hitZones) {
      hitZones.hotbarSlots.push({ index: i, x: sx, y: sy, w: slotSize, h: slotSize });
    }
  }
}

/**
 * Draws the right-side illustrated Field Craft & Build Journal when player.craftOpen is true.
 * Never obscures the center character or top-right sundial, and registers clickable hit regions.
 */
export function drawCraftingWorkbench(ctx, state, hitZones = null) {
  if (!state?.player?.craftOpen) return;

  const viewW = ctx.canvas?.width || 1280;
  const viewH = ctx.canvas?.height || 800;
  const panelW = 336;
  const panelX = viewW - panelW - 16;
  const panelY = 140;
  const panelH = viewH - panelY - 16;

  drawParchmentPanel(ctx, panelX, panelY, panelW, panelH, { radius: 9, oakBorder: 5 });

  // Stitched dark leather spine on left edge
  ctx.save();
  ctx.fillStyle = '#3a2517';
  ctx.fillRect(panelX + 5, panelY + 5, 11, panelH - 10);
  ctx.strokeStyle = '#9c7848';
  ctx.lineWidth = 1.4;
  for (let sy = panelY + 18; sy < panelY + panelH - 18; sy += 24) {
    ctx.beginPath();
    ctx.moveTo(panelX + 6, sy);
    ctx.lineTo(panelX + 15, sy);
    ctx.stroke();
  }
  ctx.restore();

  const ix = panelX + 22;
  const iw = panelW - 32;

  drawOutlinedText(
    ctx,
    'FIELD CRAFT & BUILD',
    ix + 2,
    panelY + 25,
    `900 17px ${DISPLAY_FONT}`,
    PALETTE.ink,
    '#f5ebd6',
    0,
    'left',
  );

  // Close [C] button
  const closeW = 46;
  const closeH = 22;
  const closeX = ix + iw - closeW;
  const closeY = panelY + 14;
  drawDarkOakRibbon(ctx, closeX, closeY, closeW, closeH, 5);
  drawOutlinedText(ctx, '[C] X', closeX + closeW * 0.5, closeY + 11.5, `800 11px ${NUM_FONT}`, '#f2e8cf', PALETTE.ink, 2.5, 'center');
  if (hitZones) {
    hitZones.craftCloseBtn = { x: closeX, y: closeY, w: closeW, h: closeH };
  }

  // Trade-off advisory line
  const tradeoffs = evaluateResourceTradeoffs(state);
  ctx.save();
  ctx.fillStyle = 'rgba(78, 53, 36, 0.14)';
  ctx.beginPath();
  ctx.roundRect(ix, panelY + 41, iw, 24, 5);
  ctx.fill();
  ctx.restore();
  drawOutlinedText(
    ctx,
    tradeoffs.urgentNeed,
    ix + iw * 0.5,
    panelY + 53,
    `700 11.5px ${DISPLAY_FONT}`,
    '#4d2f18',
    '#f2e8cf',
    0,
    'center',
  );

  // Section 1: Craft Recipes
  let cursorY = panelY + 72;
  drawOutlinedText(ctx, 'CRAFT RECIPES', ix + 2, cursorY, `900 11.5px ${NUM_FONT}`, '#4a301c', '#f2e8cf', 0, 'left');
  cursorY += 10;

  const recipes = getAvailableRecipes(state);
  if (hitZones) hitZones.craftCards = [];

  for (const recipe of recipes) {
    const ch = 48;
    const cardBg = recipe.canCraft ? 'rgba(62, 114, 68, 0.16)' : 'rgba(92, 66, 44, 0.1)';
    const borderCol = recipe.canCraft ? '#2c6b42' : '#7c6244';

    ctx.save();
    ctx.fillStyle = cardBg;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = recipe.canCraft ? 2 : 1.3;
    ctx.beginPath();
    ctx.roundRect(ix, cursorY, iw, ch, 6);
    ctx.fill();
    ctx.stroke();

    // Icon medallion
    ctx.fillStyle = '#2d2017';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(ix + 6, cursorY + 6, 36, 36, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawItemIcon(ctx, recipe.outputId, ix + 24, cursorY + 24, 28);

    // Clean recipe title + trade-off subline (with Lit Hearth tag moved off title line)
    drawOutlinedText(
      ctx,
      recipe.name,
      ix + 48,
      cursorY + 14,
      `800 13.5px ${DISPLAY_FONT}`,
      PALETTE.ink,
      '#f2e8cf',
      0,
      'left',
    );

    const subText = recipe.requiresLitHearth ? 'Lit Hearth · +48 Hunger' : recipe.tradeoffNote;
    drawOutlinedText(
      ctx,
      subText,
      ix + 48,
      cursorY + 32,
      `700 11px ${DISPLAY_FONT}`,
      '#6b4423',
      '#f2e8cf',
      0,
      'left',
    );

    // Ingredient cost pills stacked cleanly on right
    const ingList = recipe.ingredientStatus || [];
    let pillX = ix + iw - 6;
    for (let k = ingList.length - 1; k >= 0; k--) {
      const ing = ingList[k];
      const tag = `${ing.name.slice(0, 1)}${ing.have}/${ing.need}`;
      const pw = Math.max(36, tag.length * 7 + 7);
      pillX -= pw;
      ctx.save();
      ctx.fillStyle = ing.met ? '#276b43' : '#963131';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(pillX, cursorY + 6, pw, 17, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawOutlinedText(
        ctx,
        tag,
        pillX + pw * 0.5,
        cursorY + 15,
        `800 10px ${NUM_FONT}`,
        '#fff9eb',
        PALETTE.ink,
        2.3,
        'center',
      );
      pillX -= 3;
    }

    // Craft action badge bottom-right
    const btnW = 60;
    const btnH = 17;
    const btnX = ix + iw - btnW - 6;
    const btnY = cursorY + 26;
    ctx.save();
    ctx.fillStyle = recipe.canCraft ? PALETTE.brass : '#8d7a5e';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawOutlinedText(
      ctx,
      recipe.canCraft ? 'CRAFT' : recipe.requiresLitHearth && !recipe.hearthMet ? 'NEED FIRE' : 'SHORT',
      btnX + btnW * 0.5,
      btnY + 9,
      `900 9.5px ${NUM_FONT}`,
      recipe.canCraft ? PALETTE.ink : '#efe6d0',
      PALETTE.ink,
      recipe.canCraft ? 0 : 2,
      'center',
    );

    if (hitZones) {
      hitZones.craftCards.push({
        id: recipe.id,
        canCraft: recipe.canCraft,
        x: ix,
        y: cursorY,
        w: iw,
        h: ch,
      });
    }
    cursorY += ch + 4;
  }

  // Section 2: Camp Blueprints
  cursorY += 8;
  drawOutlinedText(ctx, 'CAMP STRUCTURES', ix + 2, cursorY, `900 11.5px ${NUM_FONT}`, '#4a301c', '#f2e8cf', 0, 'left');
  cursorY += 10;

  if (hitZones) hitZones.buildCards = [];

  for (const bp of STRUCTURE_BLUEPRINT_LIST) {
    const ch = 43;
    const costEntries = Object.entries(bp.cost || {});
    const canAfford = costEntries.every(([id, need]) => countInventoryItem(state.inventory, id) >= need);
    const isActive = state.player.buildBlueprintId === bp.id;

    ctx.save();
    ctx.fillStyle = isActive
      ? 'rgba(196, 150, 63, 0.34)'
      : canAfford
        ? 'rgba(62, 114, 68, 0.15)'
        : 'rgba(92, 66, 44, 0.1)';
    ctx.strokeStyle = isActive ? PALETTE.brass : canAfford ? '#2c6b42' : '#7c6244';
    ctx.lineWidth = isActive || canAfford ? 2 : 1.3;
    ctx.beginPath();
    ctx.roundRect(ix, cursorY, iw, ch, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2d2017';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(ix + 6, cursorY + 5, 33, 33, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawBlueprintGlyph(ctx, bp.id, ix + 22.5, cursorY + 21.5, 24);

    drawOutlinedText(
      ctx,
      bp.name,
      ix + 46,
      cursorY + 13.5,
      `800 13px ${DISPLAY_FONT}`,
      PALETTE.ink,
      '#f2e8cf',
      0,
      'left',
    );
    drawOutlinedText(
      ctx,
      bp.tradeoffNote,
      ix + 46,
      cursorY + 30.5,
      `700 10.5px ${DISPLAY_FONT}`,
      '#6b4423',
      '#f2e8cf',
      0,
      'left',
    );

    let pillX = ix + iw - 6;
    for (let k = costEntries.length - 1; k >= 0; k--) {
      const [itemId, need] = costEntries[k];
      const have = countInventoryItem(state.inventory, itemId);
      const met = have >= need;
      const short = (ITEMS[itemId]?.shortName || itemId).slice(0, 1).toUpperCase();
      const tag = `${short}${have}/${need}`;
      const pw = Math.max(35, tag.length * 7 + 6);
      pillX -= pw;
      ctx.save();
      ctx.fillStyle = met ? '#276b43' : '#963131';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(pillX, cursorY + 5, pw, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawOutlinedText(
        ctx,
        tag,
        pillX + pw * 0.5,
        cursorY + 13.5,
        `800 9.5px ${NUM_FONT}`,
        '#fff9eb',
        PALETTE.ink,
        2.2,
        'center',
      );
      pillX -= 3;
    }

    const btnW = 54;
    const btnH = 16;
    const btnX = ix + iw - btnW - 6;
    const btnY = cursorY + 24;
    ctx.save();
    ctx.fillStyle = isActive ? '#ffdf78' : canAfford ? PALETTE.brass : '#8d7a5e';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawOutlinedText(
      ctx,
      isActive ? 'PLACING' : canAfford ? 'BUILD' : 'LOCKED',
      btnX + btnW * 0.5,
      btnY + 8.5,
      `900 9.5px ${NUM_FONT}`,
      canAfford || isActive ? PALETTE.ink : '#efe6d0',
      PALETTE.ink,
      canAfford || isActive ? 0 : 2,
      'center',
    );

    if (hitZones) {
      hitZones.buildCards.push({
        id: bp.id,
        canAfford,
        x: ix,
        y: cursorY,
        w: iw,
        h: ch,
      });
    }

    cursorY += ch + 4;
  }
}

/**
 * Draws crisp crimson/amber/violet directional chevrons on screen edges
 * pointing toward offscreen nocturnal threats.
 */
export function drawThreatEdgeIndicators(ctx, state) {
  const viewW = ctx.canvas?.width || 1280;
  const viewH = ctx.canvas?.height || 800;
  const camera = state?.camera;
  if (!camera) return;

  const padX = 34;
  const padY = 34;
  const halfW = viewW * 0.5;
  const halfH = viewH * 0.5;
  const elapsed = state.elapsed || 0;

  for (const creature of state.creatures || []) {
    if (!creature || creature.hp <= 0) continue;
    const screen = worldToScreen(camera, creature.x, creature.y, viewW, viewH);
    if (
      screen.x >= 24 &&
      screen.x <= viewW - 24 &&
      screen.y >= 24 &&
      screen.y <= viewH - 24
    ) {
      continue;
    }

    const dx = screen.x - halfW;
    const dy = screen.y - halfH;
    const angle = Math.atan2(dy, dx);
    const maxRx = halfW - padX;
    const maxRy = halfH - padY;
    const scale = Math.min(
      Math.abs(dx) > 0.001 ? maxRx / Math.abs(dx) : Infinity,
      Math.abs(dy) > 0.001 ? maxRy / Math.abs(dy) : Infinity,
    );

    let ax = clamp(halfW + dx * scale, padX, viewW - padX);
    let ay = clamp(halfH + dy * scale, padY, viewH - padY);

    // Keep arrows clear of top HUD corners
    if (ay < 142 && ax < 328) ay = 148;
    if (ay < 142 && ax > viewW - 412) ay = 148;

    const color =
      creature.species === 'gale_moth'
        ? '#c9a6ff'
        : creature.species === 'antler_hulk'
          ? '#f09436'
          : '#eb4949';
    const label =
      creature.species === 'gale_moth'
        ? 'MOTH'
        : creature.species === 'antler_hulk'
          ? 'HULK'
          : 'LYNX';

    const pulse = 1 + Math.sin(elapsed * 7 + (creature.x || 0)) * 0.08;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(pulse, pulse);

    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawOutlinedText(
      ctx,
      label,
      0,
      19,
      `900 10.5px ${NUM_FONT}`,
      color,
      PALETTE.ink,
      3,
      'center',
    );
    ctx.restore();
  }
}

/**
 * Draws the framed weathered-parchment Title Banner floating over the live animated dusk camp scene.
 */
export function drawTitleOverlay(ctx, state, hitZones = null) {
  if (state?.mode !== 'title') return;
  const viewW = ctx.canvas?.width || 1280;
  const viewH = ctx.canvas?.height || 800;

  ctx.save();
  const backdrop = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, 180, viewW * 0.5, viewH * 0.5, 760);
  backdrop.addColorStop(0, 'rgba(18, 13, 10, 0.14)');
  backdrop.addColorStop(1, 'rgba(14, 10, 8, 0.56)');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  const bw = 540;
  const bh = 304;
  const bx = Math.round((viewW - bw) * 0.5);
  const by = Math.round((viewH - bh) * 0.5) - 18;
  drawParchmentPanel(ctx, bx, by, bw, bh, { radius: 12, oakBorder: 6 });

  // Brass crest flourish above title
  ctx.save();
  ctx.fillStyle = PALETTE.brass;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(viewW * 0.5, by + 22);
  ctx.lineTo(viewW * 0.5 + 14, by + 33);
  ctx.lineTo(viewW * 0.5, by + 44);
  ctx.lineTo(viewW * 0.5 - 14, by + 33);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawOutlinedText(
    ctx,
    'THORNWICK',
    viewW * 0.5,
    by + 84,
    `900 54px ${DISPLAY_FONT}`,
    PALETTE.ink,
    '#f6ebd6',
    0,
    'center',
  );
  drawOutlinedText(
    ctx,
    'Survive the Highland Bog',
    viewW * 0.5,
    by + 124,
    `italic 700 20px ${DISPLAY_FONT}`,
    '#5e3b1f',
    '#f6ebd6',
    0,
    'center',
  );

  // Ruled divider
  ctx.save();
  ctx.strokeStyle = 'rgba(78, 53, 36, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx + 64, by + 144);
  ctx.lineTo(bx + bw - 64, by + 144);
  ctx.stroke();
  ctx.restore();

  drawOutlinedText(
    ctx,
    'Gather by daylight · Craft tough trade-offs · Guard the Hearth at night',
    viewW * 0.5,
    by + 164,
    `700 13.5px ${DISPLAY_FONT}`,
    '#432b19',
    '#f6ebd6',
    0,
    'center',
  );

  // Interactive BEGIN SURVIVAL button
  const btnW = 248;
  const btnH = 52;
  const btnX = Math.round((viewW - btnW) * 0.5);
  const btnY = by + 188;
  const hover = hitZones?.hovered === 'play';

  ctx.save();
  ctx.fillStyle = 'rgba(12, 9, 7, 0.45)';
  ctx.beginPath();
  ctx.roundRect(btnX + 2, btnY + 4, btnW, btnH, 9);
  ctx.fill();

  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX, btnY + btnH);
  btnGrad.addColorStop(0, hover ? '#ffd978' : '#dca84a');
  btnGrad.addColorStop(1, hover ? '#c98e2c' : '#9c6e24');
  ctx.fillStyle = btnGrad;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#ffefbd';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(btnX + 3, btnY + 3, btnW - 6, btnH - 6, 5.5);
  ctx.stroke();
  ctx.restore();

  drawOutlinedText(
    ctx,
    'BEGIN SURVIVAL',
    viewW * 0.5,
    btnY + btnH * 0.5 + 1,
    `900 19px ${DISPLAY_FONT}`,
    PALETTE.ink,
    '#ffefbd',
    0,
    'center',
  );

  if (hitZones) {
    hitZones.playButton = { x: btnX, y: btnY, w: btnW, h: btnH };
  }

  // 4 concise control badges
  const badges = [
    'WASD Move',
    'LMB Gather / Strike',
    'C Craft & Build',
    'Space Dash · E Stoke',
  ];
  const badgeW = 116;
  const badgeGap = 8;
  const rowW = badges.length * badgeW + (badges.length - 1) * badgeGap;
  const startX = Math.round((viewW - rowW) * 0.5);
  const badgeY = by + 256;

  badges.forEach((label, idx) => {
    const x = startX + idx * (badgeW + badgeGap);
    drawDarkOakRibbon(ctx, x, badgeY, badgeW, 26, 5);
    drawOutlinedText(
      ctx,
      label,
      x + badgeW * 0.5,
      badgeY + 13.5,
      `700 10.5px ${NUM_FONT}`,
      '#f6ead0',
      PALETTE.ink,
      2.4,
      'center',
    );
  });
}

/**
 * Draws the parchment chronicle Game Over overlay with survival stats & restart button.
 */
export function drawGameOverOverlay(ctx, state, hitZones = null) {
  if (state?.mode !== 'gameover') return;
  const viewW = ctx.canvas?.width || 1280;
  const viewH = ctx.canvas?.height || 800;

  ctx.save();
  ctx.fillStyle = 'rgba(14, 10, 9, 0.64)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  const bw = 470;
  const bh = 310;
  const bx = Math.round((viewW - bw) * 0.5);
  const by = Math.round((viewH - bh) * 0.5);
  drawParchmentPanel(ctx, bx, by, bw, bh, { radius: 12, oakBorder: 6 });

  drawOutlinedText(
    ctx,
    'THE HEARTH WENT COLD',
    viewW * 0.5,
    by + 48,
    `900 28px ${DISPLAY_FONT}`,
    '#9a2222',
    '#f6ebd6',
    0,
    'center',
  );
  drawOutlinedText(
    ctx,
    `Fell on Day ${state.day?.number || 1} (${String(state.day?.phase || 'night').toUpperCase()})`,
    viewW * 0.5,
    by + 78,
    `italic 700 15px ${DISPLAY_FONT}`,
    '#4f3520',
    '#f6ebd6',
    0,
    'center',
  );

  const p = state.player || {};
  const stats = [
    ['Resources Gathered', p.gatheredCount || 0],
    ['Survival Gear Crafted', p.craftedCount || 0],
    ['Camp Structures Built', p.builtCount || 0],
    ['Bog Threats Repelled', p.slainCount || 0],
  ];

  stats.forEach(([label, val], idx) => {
    const sy = by + 112 + idx * 28;
    drawOutlinedText(ctx, label, bx + 56, sy, `700 14px ${DISPLAY_FONT}`, PALETTE.ink, '#f2e8cf', 0, 'left');
    drawOutlinedText(ctx, String(val), bx + bw - 56, sy, `900 15px ${NUM_FONT}`, '#5c3b1e', '#f2e8cf', 0, 'right');
  });

  const btnW = 220;
  const btnH = 46;
  const btnX = Math.round((viewW - btnW) * 0.5);
  const btnY = by + 236;

  ctx.save();
  const grad = ctx.createLinearGradient(btnX, btnY, btnX, btnY + btnH);
  grad.addColorStop(0, '#dca84a');
  grad.addColorStop(1, '#9c6e24');
  ctx.fillStyle = grad;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawOutlinedText(
    ctx,
    'RISE AGAIN [R]',
    viewW * 0.5,
    btnY + btnH * 0.5 + 1,
    `900 17px ${DISPLAY_FONT}`,
    PALETTE.ink,
    '#ffefbd',
    0,
    'center',
  );

  if (hitZones) {
    hitZones.restartButton = { x: btnX, y: btnY, w: btnW, h: btnH };
  }
}

/**
 * Top-level diegetic HUD orchestrator drawing vitals, sundial, radar, hotbar,
 * craft/build journal, edge threat chevrons, and title/gameover overlays on Canvas 2D.
 */
export function renderDiegeticHud(ctx, state, hitZones = null) {
  if (!ctx || !state) return;

  if (hitZones) {
    hitZones.playButton = null;
    hitZones.restartButton = null;
    hitZones.craftCloseBtn = null;
    hitZones.craftCards = [];
    hitZones.buildCards = [];
    hitZones.hotbarSlots = [];
    hitZones.muteBtn = null;
  }

  if (state.mode !== 'title') {
    drawThreatEdgeIndicators(ctx, state);
    drawVitalsAndDayDial(ctx, state, hitZones);
    drawInventoryHotbar(ctx, state, hitZones);
    drawCraftingWorkbench(ctx, state, hitZones);
  } else {
    // Still render compact vitals/sundial & hotbar quietly or keep clean title showcase?
    // Keeping top corners subtle or showing vitals + sundial makes even Title frame look alive!
    drawVitalsAndDayDial(ctx, state, hitZones);
    drawTitleOverlay(ctx, state, hitZones);
  }

  if (state.mode === 'gameover') {
    drawGameOverOverlay(ctx, state, hitZones);
  }
}
