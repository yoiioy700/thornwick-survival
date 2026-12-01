/**
 * Painterly 2.5D world renderer: seamless biome washes, reed pools, Y-sorted entities,
 * creature attack telegraphs, half-res indigo night lightmap with warm firelight pools,
 * dynamic highland weather, paper tooth, and high-contrast floating numbers.
 */

import { PALETTE, STRUCTURE_BLUEPRINTS } from './config.js';
import { clamp, createRng, hashCoords, lerp } from './random.js';
import {
  buildProceduralSpriteAtlas,
  drawCampStructure,
  drawDistinctCreature,
  drawGroundDrop,
  drawResourceNode,
  drawSurvivorCharacter,
} from './sprites.js';

function worldToView(camera, wx, wy, viewW, viewH) {
  const zoom = camera?.zoom || 1;
  return {
    x: (wx - (camera?.x || 0)) * zoom + viewW * 0.5 + (camera?.shakeX || 0),
    y: (wy - (camera?.y || 0)) * zoom + viewH * 0.5 + (camera?.shakeY || 0),
  };
}

function drawBoulder(ctx, rock) {
  const r = rock.radius || 28;
  const rot = (rock.seed || 1) * 0.37;
  ctx.save();
  ctx.translate(rock.x, rock.y);
  ctx.fillStyle = 'rgba(18, 16, 13, 0.44)';
  ctx.beginPath();
  ctx.ellipse(2, r * 0.34, r * 1.04, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(rot * 0.15);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  ctx.fillStyle = rock.biome === 'marsh' ? '#495452' : '#5e6870';
  ctx.beginPath();
  const pts = 7;
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rad = r * (0.84 + hashCoords(i, rock.seed || 3, 19) * 0.26);
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad * 0.78;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sunlit stone facet & mossy lichen cap
  ctx.fillStyle = 'rgba(196, 206, 214, 0.25)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.2, -r * 0.22, r * 0.5, r * 0.26, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rock.biome === 'moor' ? 'rgba(164, 148, 78, 0.55)' : 'rgba(72, 102, 58, 0.65)';
  ctx.beginPath();
  ctx.ellipse(r * 0.15, -r * 0.28, r * 0.38, r * 0.2, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGroundDecal(ctx, decal) {
  ctx.save();
  ctx.translate(decal.x, decal.y);
  ctx.rotate(decal.rotation || 0);
  ctx.globalAlpha = decal.alpha ?? 0.4;
  const r = decal.radius || 20;

  if (decal.kind === 'stone_slab') {
    ctx.fillStyle = '#4c565e';
    ctx.strokeStyle = 'rgba(26, 22, 18, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-r * 0.65, -r * 0.42, r * 1.3, r * 0.84, 5);
    ctx.fill();
    ctx.stroke();
  } else if (decal.kind === 'scorch') {
    ctx.fillStyle = 'rgba(26, 20, 16, 0.65)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.9, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (decal.kind === 'stump_ring') {
    ctx.strokeStyle = 'rgba(128, 92, 56, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.55, r * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#7e5c3a';
    for (let i = 0; i < 4; i++) {
      const lx = Math.cos(i * 1.6) * r * 0.45;
      const ly = Math.sin(i * 1.6) * r * 0.35;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 4, 2, i * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function traceClearingContour(ctx, world) {
  const cx = (world?.width || 2600) * 0.5;
  const cy = (world?.height || 2000) * 0.5;
  const seed = world?.seed || 101;
  const steps = 48;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const baseRx = 545;
    const baseRy = 475;
    const px = cx + Math.cos(a) * baseRx;
    const py = cy + Math.sin(a) * baseRy;
    const warp = (hashCoords(Math.floor(px / 90), Math.floor(py / 90), seed) - 0.5) * 85;
    const rx = baseRx - warp * 0.55;
    const ry = baseRy - warp * 0.55;
    const wx = cx + Math.cos(a) * rx;
    const wy = cy + Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(wx, wy);
    else ctx.lineTo(wx, wy);
  }
  ctx.closePath();
}

function traceMarshRegion(ctx, world) {
  const w = world?.width || 2600;
  const h = world?.height || 2000;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const seed = world?.seed || 101;
  ctx.beginPath();
  const samples = 26;
  for (let i = 0; i <= samples; i++) {
    const x = (i / samples) * (w + 400) - 200;
    const warp = (hashCoords(Math.floor(x / 90), 11, seed) - 0.5) * 140;
    const y = cy + (120 - (x - cx) * 0.65 - warp) / 0.95;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 200, h + 200);
  ctx.lineTo(-200, h + 200);
  ctx.closePath();
}

/**
 * Initializes offscreen sprite atlas, half-res dynamic lightmap, and weather seeds.
 */
export function createPainterlyRenderer(canvasOrWidth = 1280, heightOrSeed = 800, maybeSeed = 42) {
  let width = 1280;
  let height = 800;
  let seed = 42;

  if (typeof canvasOrWidth === 'object' && canvasOrWidth !== null) {
    width = canvasOrWidth.width || 1280;
    height = canvasOrWidth.height || 800;
    seed = typeof heightOrSeed === 'number' ? heightOrSeed : 42;
  } else {
    width = Number(canvasOrWidth) || 1280;
    height = Number(heightOrSeed) || 800;
    seed = Number(maybeSeed) || 42;
  }

  const atlas = buildProceduralSpriteAtlas(seed);
  const lightW = Math.max(160, Math.round(width * 0.5));
  const lightH = Math.max(100, Math.round(height * 0.5));
  let lightCanvas = null;
  let lightCtx = null;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = lightW;
    lightCanvas.height = lightH;
    lightCtx = lightCanvas.getContext('2d');
  } else if (typeof OffscreenCanvas !== 'undefined') {
    lightCanvas = new OffscreenCanvas(lightW, lightH);
    lightCtx = lightCanvas.getContext('2d');
  }

  const rng = createRng(seed + 313);
  const dustMotes = Array.from({ length: 36 }, () => ({
    x: rng.range(0, width),
    y: rng.range(0, height),
    r: rng.range(1.4, 3.2),
    vx: rng.range(8, 22),
    vy: rng.range(-7, 7),
    phase: rng.range(0, Math.PI * 2),
  }));
  const rainStreaks = Array.from({ length: 96 }, () => ({
    x: rng.range(0, width),
    y: rng.range(0, height),
    len: rng.range(16, 30),
    speed: rng.range(520, 760),
  }));
  const mistBands = Array.from({ length: 8 }, (_, idx) => ({
    y: (idx / 8) * height + rng.range(-30, 30),
    rx: rng.range(240, 420),
    ry: rng.range(52, 92),
    offset: rng.range(0, width),
    speed: rng.range(14, 30),
  }));

  const renderer = {
    width,
    height,
    seed,
    atlas,
    lightCanvas,
    lightCtx,
    dustMotes,
    rainStreaks,
    mistBands,
    renderFrame: null,
  };

  renderer.renderFrame = (ctx, state) => {
    renderTerrainAndBiomes(ctx, state, renderer);
    renderAttackTelegraphs(ctx, state, renderer);
    renderWorldEntities(ctx, state, renderer);
    renderDynamicNightLighting(ctx, state, renderer);
    renderWeatherAndVfx(ctx, state, renderer);
  };

  return renderer;
}

/**
 * Renders the 3 highland biomes (Slate Moor, Tidal Marsh, Pine Clearing),
 * dirt camp trails, ground decals, and animated reed pools.
 */
export function renderTerrainAndBiomes(ctx, state, renderer) {
  if (!ctx || !state?.world) return;
  const world = state.world;
  const camera = state.camera || { x: world.width * 0.5, y: world.height * 0.5, zoom: 1 };
  const atlas = renderer?.atlas;
  const viewW = ctx.canvas?.width || renderer?.width || 1280;
  const viewH = ctx.canvas?.height || renderer?.height || 800;
  const zoom = camera.zoom || 1;
  const elapsed = state.elapsed || 0;

  ctx.save();
  ctx.fillStyle = '#1b1d1c';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.translate(viewW * 0.5 + (camera.shakeX || 0), viewH * 0.5 + (camera.shakeY || 0));
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);

  const halfW = (viewW * 0.5) / zoom + 120;
  const halfH = (viewH * 0.5) / zoom + 120;
  const minX = Math.max(-160, camera.x - halfW);
  const minY = Math.max(-160, camera.y - halfH);
  const maxX = Math.min(world.width + 160, camera.x + halfW);
  const maxY = Math.min(world.height + 160, camera.y + halfH);

  // Base Slate Moor pattern
  ctx.fillStyle = atlas?.moorPattern || PALETTE.moorSlate;
  ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

  // Tidal Reed Marsh southeast biome
  ctx.save();
  traceMarshRegion(ctx, world);
  ctx.fillStyle = atlas?.marshPattern || PALETTE.marshTeal;
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 58, 52, 0.24)';
  ctx.lineWidth = 28;
  ctx.stroke();
  ctx.restore();

  // Central Pine Clearing sanctuary biome
  ctx.save();
  traceClearingContour(ctx, world);
  ctx.fillStyle = atlas?.clearingPattern || PALETTE.clearingGrass;
  ctx.fill();
  ctx.strokeStyle = 'rgba(84, 114, 62, 0.22)';
  ctx.lineWidth = 28;
  ctx.stroke();
  ctx.restore();

  // Worn packed-earth camp hub pad around central hearth clearing
  const hubX = (world.width || 2600) * 0.5;
  const hubY = (world.height || 2000) * 0.5 + 10;
  ctx.save();
  ctx.fillStyle = 'rgba(42, 32, 22, 0.22)';
  ctx.beginPath();
  ctx.ellipse(hubX, hubY, 108, 80, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = atlas?.trailPattern || '#69533d';
  ctx.beginPath();
  ctx.ellipse(hubX, hubY, 98, 70, -0.12, 0, Math.PI * 2);
  ctx.fill();
  // Scattered flat stepping flagstones around hearth clearing
  ctx.fillStyle = 'rgba(110, 118, 124, 0.42)';
  ctx.strokeStyle = 'rgba(28, 24, 20, 0.35)';
  ctx.lineWidth = 1.2;
  for (const [sx, sy, sr] of [[-58, 18, 11], [62, -16, 10], [-28, -42, 9], [46, 36, 12]]) {
    ctx.beginPath();
    ctx.ellipse(hubX + sx, hubY + sy, sr, sr * 0.62, sx * 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Smooth curved highland dirt camp trails
  for (const path of world.paths || []) {
    const pts = path?.points;
    if (!pts || pts.length < 2) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }
    ctx.strokeStyle = 'rgba(42, 32, 22, 0.22)';
    ctx.lineWidth = (path.width || 40) + 12;
    ctx.stroke();
    ctx.strokeStyle = atlas?.trailPattern || '#69533d';
    ctx.lineWidth = path.width || 40;
    ctx.stroke();
    ctx.restore();
  }

  // Ground decals inside view
  for (const decal of world.groundDecals || []) {
    if (decal.x < minX || decal.x > maxX || decal.y < minY || decal.y > maxY) continue;
    drawGroundDecal(ctx, decal);
  }

  // Tidal Marsh reed pools with animated foam ripples
  for (const pool of world.waterPools || []) {
    if (pool.x + pool.rx + 40 < minX || pool.x - pool.rx - 40 > maxX) continue;
    if (pool.y + pool.ry + 40 < minY || pool.y - pool.ry - 40 > maxY) continue;

    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.rotate(pool.rotation || 0);

    const shore = pool.shoreWidth || 16;
    ctx.fillStyle = '#253833';
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx + shore, pool.ry + shore, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3a6862';
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx + 4, pool.ry + 4, 0, 0, Math.PI * 2);
    ctx.fill();

    const waterGrad = ctx.createRadialGradient(-pool.rx * 0.2, -pool.ry * 0.2, 10, 0, 0, pool.rx);
    waterGrad.addColorStop(0, '#336264');
    waterGrad.addColorStop(0.68, '#234749');
    waterGrad.addColorStop(1, '#193235');
    ctx.fillStyle = waterGrad;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx, pool.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated shoreline seafoam wave
    const pulse = Math.sin(elapsed * 2.1 + pool.x * 0.02) * 3.2;
    ctx.strokeStyle = 'rgba(218, 240, 232, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx - 8 + pulse, pool.ry - 6 + pulse * 0.7, 0, 0.3, Math.PI * 0.92);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx - 12 - pulse * 0.6, pool.ry - 9 - pulse * 0.4, 0, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Shoreline reeds
    ctx.strokeStyle = '#55784c';
    ctx.lineWidth = 1.8;
    for (let r = 0; r < 6; r++) {
      const ang = r * 1.05 + 0.4;
      const rx = Math.cos(ang) * (pool.rx + 4);
      const ry = Math.sin(ang) * (pool.ry + 4);
      const sway = Math.sin(elapsed * 2.4 + r) * 2.5;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + sway, ry - 11, rx + sway * 1.5, ry - 18);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Soft coastal ridge outline at world boundary
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 12;
  ctx.strokeRect(4, 4, world.width - 8, world.height - 8);

  ctx.restore();
}

/**
 * Draws ground telegraphs (crimson lunge arcs, amber slam shockwaves, violet frost lanes)
 * and build placement ghost preview when a blueprint is selected.
 */
export function renderAttackTelegraphs(ctx, state, renderer) {
  if (!ctx || !state?.world) return;
  const camera = state.camera || { x: 1300, y: 1000, zoom: 1 };
  const viewW = ctx.canvas?.width || renderer?.width || 1280;
  const viewH = ctx.canvas?.height || renderer?.height || 800;
  const zoom = camera.zoom || 1;
  const elapsed = state.elapsed || 0;

  ctx.save();
  ctx.translate(viewW * 0.5 + (camera.shakeX || 0), viewH * 0.5 + (camera.shakeY || 0));
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);

  for (const creature of state.creatures || []) {
    if (!creature || creature.hp <= 0 || creature.aiState !== 'telegraph') continue;
    const progress = 1 - clamp((creature.telegraphTimer || 0) / Math.max(0.05, creature.telegraphMax || 0.6), 0, 1);

    if (creature.species === 'antler_hulk') {
      const radius = creature.telegraphRadius || 84;
      ctx.save();
      ctx.translate(creature.x, creature.y);
      ctx.fillStyle = `rgba(216, 140, 40, ${0.14 + progress * 0.16})`;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(232, 82, 58, 0.85)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(255, 223, 120, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, radius * Math.max(0.15, progress), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      const tx = creature.telegraphX ?? creature.x;
      const ty = creature.telegraphY ?? creature.y;
      const ang = Math.atan2(ty - creature.y, tx - creature.x);
      const range = creature.telegraphRadius || 88;
      const isMoth = creature.species === 'gale_moth';
      const strokeCol = isMoth ? 'rgba(201, 166, 255, 0.9)' : 'rgba(228, 68, 68, 0.9)';
      const fillCol = isMoth ? 'rgba(136, 98, 198, 0.24)' : 'rgba(208, 52, 52, 0.24)';

      ctx.save();
      ctx.translate(creature.x, creature.y);
      ctx.rotate(ang);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(range * (0.45 + progress * 0.55), -24);
      ctx.lineTo(range * (0.55 + progress * 0.55), 0);
      ctx.lineTo(range * (0.45 + progress * 0.55), 24);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Structure placement ghost
  const player = state.player;
  if (player?.buildBlueprintId && STRUCTURE_BLUEPRINTS[player.buildBlueprintId]) {
    const bp = STRUCTURE_BLUEPRINTS[player.buildBlueprintId];
    const ang = player.aimAngle || 0;
    const gx = player.x + Math.cos(ang) * 76;
    const gy = player.y + Math.sin(ang) * 76;
    ctx.save();
    ctx.globalAlpha = 0.65 + Math.sin(elapsed * 6) * 0.1;
    ctx.strokeStyle = '#8ee3c8';
    ctx.fillStyle = 'rgba(142, 227, 200, 0.18)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(gx, gy, bp.radius || 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    drawCampStructure(ctx, { type: player.buildBlueprintId, x: gx, y: gy, fuel: 50, armed: true }, state, renderer?.atlas);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders ground pickups, Y-sorted boulders, resource nodes, camp structures,
 * creatures, survivor, and crisp world particles.
 */
export function renderWorldEntities(ctx, state, renderer) {
  if (!ctx || !state?.world) return;
  const world = state.world;
  const camera = state.camera || { x: 1300, y: 1000, zoom: 1 };
  const atlas = renderer?.atlas;
  const viewW = ctx.canvas?.width || renderer?.width || 1280;
  const viewH = ctx.canvas?.height || renderer?.height || 800;
  const zoom = camera.zoom || 1;

  const halfW = (viewW * 0.5) / zoom + 130;
  const halfH = (viewH * 0.5) / zoom + 130;
  const minX = camera.x - halfW;
  const maxX = camera.x + halfW;
  const minY = camera.y - halfH;
  const maxY = camera.y + halfH;

  ctx.save();
  ctx.translate(viewW * 0.5 + (camera.shakeX || 0), viewH * 0.5 + (camera.shakeY || 0));
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);

  // Ground drops underneath standing structures/trees
  for (const drop of state.drops || []) {
    if (drop.x < minX || drop.x > maxX || drop.y < minY || drop.y > maxY) continue;
    drawGroundDrop(ctx, drop, state, atlas);
  }

  const drawables = [];
  for (const rock of world.rocks || []) {
    if (rock.x < minX || rock.x > maxX || rock.y < minY || rock.y > maxY) continue;
    drawables.push({ y: rock.y, kind: 'rock', item: rock });
  }
  for (const node of world.nodes || []) {
    if (node.x < minX || node.x > maxX || node.y < minY || node.y > maxY) continue;
    drawables.push({ y: node.kind === 'fish' ? node.y - 40 : node.y, kind: 'node', item: node });
  }
  for (const struct of state.structures || []) {
    if (!struct || struct.hp <= 0) continue;
    if (struct.x < minX || struct.x > maxX || struct.y < minY || struct.y > maxY) continue;
    const sortBias = struct.type === 'thorn_snare' ? -18 : 0;
    drawables.push({ y: struct.y + sortBias, kind: 'struct', item: struct });
  }
  for (const creature of state.creatures || []) {
    if (!creature || creature.hp <= 0) continue;
    if (creature.x < minX || creature.x > maxX || creature.y < minY || creature.y > maxY) continue;
    const sortBias = creature.species === 'gale_moth' ? 14 : 0;
    drawables.push({ y: creature.y + sortBias, kind: 'creature', item: creature });
  }
  if (state.player) {
    drawables.push({ y: state.player.y, kind: 'player', item: state.player });
  }

  drawables.sort((a, b) => a.y - b.y);

  for (const entry of drawables) {
    if (entry.kind === 'rock') drawBoulder(ctx, entry.item);
    else if (entry.kind === 'node') drawResourceNode(ctx, entry.item, state, atlas);
    else if (entry.kind === 'struct') drawCampStructure(ctx, entry.item, state, atlas);
    else if (entry.kind === 'creature') drawDistinctCreature(ctx, entry.item, state, atlas);
    else if (entry.kind === 'player') drawSurvivorCharacter(ctx, entry.item, state, atlas);
  }

  // World particles (woodchips, sparks, dust puffs, frost spores)
  for (const p of state.particles || []) {
    if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha ?? 0.9, 0, 1);
    ctx.fillStyle = p.color || PALETTE.fireCore;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1;
    const sz = p.size || 3;
    if (p.kind === 'chip') {
      ctx.fillRect(p.x - sz * 0.6, p.y - sz * 0.4, sz * 1.2, sz * 0.8);
      ctx.strokeRect(p.x - sz * 0.6, p.y - sz * 0.4, sz * 1.2, sz * 0.8);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Multiplies a half-res indigo/golden-hour lightmap punched by flickering warm firelight
 * pools and subtle creature eye/core glints so night remains atmospheric and readable.
 */
export function renderDynamicNightLighting(ctx, state, renderer) {
  if (!ctx || !renderer?.lightCanvas || !renderer?.lightCtx) return;
  const day = state?.day || { phase: 'day', ambientDarkness: 0.04, lightningFlash: 0 };
  const camera = state?.camera || { x: 1300, y: 1000, zoom: 1 };
  const viewW = ctx.canvas?.width || renderer.width || 1280;
  const viewH = ctx.canvas?.height || renderer.height || 800;
  const lightCanvas = renderer.lightCanvas;
  const lctx = renderer.lightCtx;
  const lw = lightCanvas.width;
  const lh = lightCanvas.height;
  const scaleX = lw / viewW;
  const scaleY = lh / viewH;
  const zoom = camera.zoom || 1;
  const elapsed = state?.elapsed || 0;

  // Keep night readable (~0.70 max darkness, never pitch black 1.0)
  const dark = clamp(day.ambientDarkness ?? 0.04, 0, 0.7);
  const flash = clamp(day.lightningFlash ?? 0, 0, 1);

  let r = 255;
  let g = 250;
  let b = 240;
  if (day.phase === 'dawn') {
    r = lerp(252, 168, dark * 0.85);
    g = lerp(226, 136, dark * 0.9);
    b = lerp(196, 170, dark * 0.65);
  } else if (day.phase === 'dusk') {
    r = lerp(246, 124, dark);
    g = lerp(192, 96, dark);
    b = lerp(164, 150, dark * 0.6);
  } else if (day.phase === 'night') {
    r = lerp(220, 74, dark / 0.7);
    g = lerp(225, 92, dark / 0.7);
    b = lerp(245, 146, dark / 0.7);
  } else {
    r = lerp(255, 192, dark);
    g = lerp(252, 202, dark);
    b = lerp(244, 218, dark);
  }

  if (flash > 0.05) {
    r = lerp(r, 224, flash * 0.75);
    g = lerp(g, 236, flash * 0.75);
    b = lerp(b, 255, flash * 0.85);
  }

  lctx.save();
  lctx.globalCompositeOperation = 'source-over';
  lctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  lctx.fillRect(0, 0, lw, lh);

  lctx.globalCompositeOperation = 'lighter';

  const punchLight = (wx, wy, worldRadius, innerCol, midCol, intensity = 1) => {
    const pos = worldToView(camera, wx, wy, viewW, viewH);
    const lx = pos.x * scaleX;
    const ly = pos.y * scaleY;
    const rad = worldRadius * zoom * scaleX;
    if (lx + rad < 0 || lx - rad > lw || ly + rad < 0 || ly - rad > lh) return;
    const grad = lctx.createRadialGradient(lx, ly, 2, lx, ly, rad);
    grad.addColorStop(0, innerCol);
    grad.addColorStop(0.48, midCol);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.globalAlpha = clamp(intensity, 0, 1);
    lctx.fillStyle = grad;
    lctx.beginPath();
    lctx.arc(lx, ly, rad, 0, Math.PI * 2);
    lctx.fill();
  };

  // Structures firelight halos
  const bloomSpots = [];
  for (const struct of state?.structures || []) {
    if (!struct || struct.hp <= 0) continue;
    if (struct.type === 'hearth' && (struct.fuel ?? 1) > 0) {
      const flicker = 1 + Math.sin(elapsed * 9.5 + struct.x) * 0.05 + Math.cos(elapsed * 16) * 0.03;
      const rad = 315 * flicker;
      punchLight(struct.x, struct.y - 6, rad, 'rgba(255, 232, 162, 0.98)', 'rgba(240, 142, 52, 0.6)', 1);
      bloomSpots.push({ x: struct.x, y: struct.y - 8, rad: 170 * flicker, col: 'rgba(255, 184, 78, 0.18)' });
    } else if (struct.type === 'lantern_post' && (struct.fuel ?? 1) > 0) {
      const flicker = 1 + Math.sin(elapsed * 5.2 + struct.y) * 0.03;
      const rad = 245 * flicker;
      punchLight(struct.x + 12, struct.y - 22, rad, 'rgba(255, 236, 172, 0.94)', 'rgba(235, 156, 58, 0.5)', 0.95);
      bloomSpots.push({ x: struct.x + 12, y: struct.y - 22, rad: 124 * flicker, col: 'rgba(255, 204, 102, 0.16)' });
    } else if (struct.type === 'drying_rack') {
      punchLight(struct.x, struct.y, 70, 'rgba(224, 182, 126, 0.46)', 'rgba(155, 105, 58, 0.16)', 0.65);
    }
  }

  // Player awareness & equipped/active torch glow
  const player = state?.player;
  if (player) {
    const equippedId = state?.inventory?.slots?.[player.equippedSlot]?.id;
    const hasTorch = equippedId === 'torch' || (player.torchFuel || 0) > 0;
    if (hasTorch) {
      const flicker = 1 + Math.sin(elapsed * 13) * 0.06;
      punchLight(player.x, player.y, 205 * flicker, 'rgba(255, 226, 154, 0.94)', 'rgba(238, 142, 52, 0.5)', 0.95);
      bloomSpots.push({ x: player.x, y: player.y - 6, rad: 105 * flicker, col: 'rgba(255, 184, 82, 0.15)' });
    } else {
      punchLight(player.x, player.y, 96, 'rgba(190, 208, 228, 0.48)', 'rgba(128, 154, 184, 0.16)', 0.75);
    }
  }

  // Creature eye & core glints so monsters stay legible in shadows
  for (const creature of state?.creatures || []) {
    if (!creature || creature.hp <= 0) continue;
    if (creature.species === 'antler_hulk') {
      punchLight(creature.x, creature.y, 68, 'rgba(255, 176, 62, 0.65)', 'rgba(195, 102, 24, 0.22)', 0.75);
    } else if (creature.species === 'gale_moth') {
      punchLight(creature.x, creature.y - 14, 72, 'rgba(206, 172, 255, 0.7)', 'rgba(122, 82, 184, 0.24)', 0.8);
    } else {
      punchLight(creature.x, creature.y, 40, 'rgba(142, 227, 200, 0.56)', 'rgba(76, 166, 150, 0.16)', 0.68);
    }
  }

  lctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lightCanvas, 0, 0, lw, lh, 0, 0, viewW, viewH);

  // Warm additive firelight bloom + golden hour sheen
  ctx.globalCompositeOperation = 'screen';
  for (const spot of bloomSpots) {
    const pos = worldToView(camera, spot.x, spot.y, viewW, viewH);
    const rad = spot.rad * zoom;
    const gBloom = ctx.createRadialGradient(pos.x, pos.y, 2, pos.x, pos.y, rad);
    gBloom.addColorStop(0, spot.col);
    gBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gBloom;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  if (day.phase === 'dawn' || day.phase === 'dusk') {
    const rimGrad = ctx.createLinearGradient(0, 0, viewW, viewH);
    rimGrad.addColorStop(0, day.phase === 'dawn' ? 'rgba(255, 198, 138, 0.12)' : 'rgba(242, 146, 84, 0.12)');
    rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  ctx.restore();
}

/**
 * Renders atmospheric weather (sunlight dust motes, drifting highland mist, angled rain/storm
 * streaks + ground puddle ripples + lightning flash), gouache paper tooth, and floating numbers.
 */
export function renderWeatherAndVfx(ctx, state, renderer) {
  if (!ctx || !state) return;
  const day = state.day || { weather: 'clear', weatherIntensity: 0.1, lightningFlash: 0 };
  const camera = state.camera || { x: 1300, y: 1000, zoom: 1 };
  const viewW = ctx.canvas?.width || renderer?.width || 1280;
  const viewH = ctx.canvas?.height || renderer?.height || 800;
  const elapsed = state.elapsed || 0;
  const weather = day.weather || 'clear';
  const intensity = clamp(day.weatherIntensity ?? 0.3, 0, 1);

  ctx.save();

  if (weather === 'clear' && (day.phase === 'day' || day.phase === 'dawn')) {
    for (const mote of renderer?.dustMotes || []) {
      const mx = (mote.x + elapsed * mote.vx) % viewW;
      const my = ((mote.y + Math.sin(elapsed * 1.4 + mote.phase) * 16 + elapsed * mote.vy) % viewH + viewH) % viewH;
      ctx.fillStyle = `rgba(255, 240, 192, ${0.28 + Math.sin(elapsed * 2.5 + mote.phase) * 0.14})`;
      ctx.beginPath();
      ctx.arc(mx, my, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (weather === 'mist' || weather === 'storm' || day.phase === 'dawn') {
    const mistAlpha = weather === 'mist' ? 0.18 : weather === 'storm' ? 0.11 : 0.08;
    for (const band of renderer?.mistBands || []) {
      const bx = ((band.offset + elapsed * band.speed) % (viewW + band.rx * 2)) - band.rx;
      ctx.save();
      ctx.translate(bx, band.y);
      ctx.scale(1, band.ry / band.rx);
      const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, band.rx);
      grad.addColorStop(0, `rgba(220, 232, 228, ${mistAlpha})`);
      grad.addColorStop(0.55, `rgba(220, 232, 228, ${mistAlpha * 0.45})`);
      grad.addColorStop(1, 'rgba(220, 232, 228, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, band.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  if (weather === 'rain' || weather === 'storm') {
    const count = weather === 'storm' ? renderer?.rainStreaks?.length || 96 : 62;
    const streaks = renderer?.rainStreaks || [];
    ctx.strokeStyle = weather === 'storm' ? 'rgba(198, 222, 242, 0.44)' : 'rgba(186, 214, 234, 0.34)';
    ctx.lineWidth = weather === 'storm' ? 1.5 : 1.2;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const st = streaks[i];
      if (!st) continue;
      const rx = ((st.x - elapsed * 145) % viewW + viewW) % viewW;
      const ry = (st.y + elapsed * st.speed) % viewH;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + st.len);
    }
    ctx.stroke();

    // Ground raindrop ripple rings across visible ground
    ctx.strokeStyle = 'rgba(205, 228, 240, 0.28)';
    ctx.lineWidth = 1.2;
    for (let p = 0; p < 12; p++) {
      const phase = (elapsed * 1.9 + p * 0.27) % 1;
      const px = hashCoords(p, Math.floor(elapsed * 1.9 + p), 51) * viewW;
      const py = hashCoords(p + 17, Math.floor(elapsed * 1.9 + p), 89) * viewH;
      ctx.beginPath();
      ctx.ellipse(px, py, 3 + phase * 13, 1.5 + phase * 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if ((day.lightningFlash || 0) > 0.04) {
    ctx.fillStyle = `rgba(220, 236, 255, ${clamp(day.lightningFlash * 0.26, 0, 0.28)})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Gouache paper tooth & warm sepia vignette
  if (renderer?.atlas?.paperPattern) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = renderer.atlas.paperPattern;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  const vig = ctx.createRadialGradient(
    viewW * 0.5,
    viewH * 0.5,
    Math.min(viewW, viewH) * 0.36,
    viewW * 0.5,
    viewH * 0.5,
    Math.max(viewW, viewH) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, `rgba(18, 14, 12, ${0.26 + intensity * 0.08})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewW, viewH);

  if ((state.player?.hurtFlash || 0) > 0) {
    ctx.fillStyle = `rgba(195, 42, 42, ${clamp(state.player.hurtFlash * 0.6, 0, 0.25)})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // High-contrast floating pickup and combat damage numbers (readable at 252x158!)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of state.floatTexts || []) {
    const pos = worldToView(camera, ft.x, ft.y, viewW, viewH);
    const alpha = clamp((ft.life || 1) / Math.max(0.1, ft.maxLife || 1) * 1.4, 0, 1);
    const pxSize = Math.round(18 * (ft.scale || 1));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${pxSize}px Georgia, 'Times New Roman', serif`;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4.6;
    ctx.strokeText(ft.text, pos.x, pos.y);
    ctx.fillStyle = ft.color || PALETTE.parchment;
    ctx.fillText(ft.text, pos.x, pos.y);
    ctx.restore();
  }

  ctx.restore();
}
