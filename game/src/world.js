/**
 * Procedural highland island generation across 3 distinct biomes (Pine Clearing,
 * Shattered Slate Moor, Tidal Reed Marsh), resource node ecology, smooth sliding
 * collision queries, and world drop/particle/floating-text tick updates.
 */

import { ITEMS, STRUCTURE_BLUEPRINTS, WORLD_SIZE } from './config.js';
import { addGatheredItem } from './inventory.js';
import { clamp, createRng, dist, hashCoords } from './random.js';

const NODE_SPECS = {
  pine: { maxHp: 34, radius: 22 },
  flint: { maxHp: 34, radius: 20 },
  bramble: { maxHp: 18, radius: 16 },
  herb: { maxHp: 14, radius: 14 },
  fish: { maxHp: 18, radius: 20 },
  resin_stump: { maxHp: 28, radius: 18 },
};

function pointToEllipsePush(px, py, radius, pool) {
  const cos = Math.cos(-(pool.rotation || 0));
  const sin = Math.sin(-(pool.rotation || 0));
  const dx = px - pool.x;
  const dy = py - pool.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;

  const rx = Math.max(20, pool.rx * 0.84 + radius);
  const ry = Math.max(20, pool.ry * 0.84 + radius);
  const nx = lx / rx;
  const ny = ly / ry;
  const magSq = nx * nx + ny * ny;
  if (magSq >= 1) return null;

  const mag = Math.sqrt(magSq) || 0.0001;
  const pushLocalX = (nx / mag) * rx - lx;
  const pushLocalY = (ny / mag) * ry - ly;

  const invCos = Math.cos(pool.rotation || 0);
  const invSin = Math.sin(pool.rotation || 0);
  return {
    dx: pushLocalX * invCos - pushLocalY * invSin,
    dy: pushLocalX * invSin + pushLocalY * invCos,
  };
}

function isInsideAnyPool(waterPools, x, y, pad = 16) {
  for (const pool of waterPools) {
    const cos = Math.cos(-(pool.rotation || 0));
    const sin = Math.sin(-(pool.rotation || 0));
    const dx = x - pool.x;
    const dy = y - pool.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const rx = pool.rx + pad;
    const ry = pool.ry + pad;
    if ((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) < 1) {
      return true;
    }
  }
  return false;
}

function isOverlappingRocks(rocks, x, y, pad = 18) {
  for (const rock of rocks) {
    if (dist(x, y, rock.x, rock.y) < rock.radius + pad) return true;
  }
  return false;
}

export function sampleBiomeAt(worldOrX, xOrY, maybeY) {
  let x = xOrY;
  let y = maybeY;
  let width = WORLD_SIZE.width;
  let height = WORLD_SIZE.height;
  let seed = 101;

  if (typeof worldOrX === 'number') {
    x = worldOrX;
    y = xOrY;
  } else if (worldOrX) {
    width = worldOrX.width || WORLD_SIZE.width;
    height = worldOrX.height || WORLD_SIZE.height;
    seed = worldOrX.seed || 101;
  }

  const cx = width * 0.5;
  const cy = height * 0.5;
  const warp = (hashCoords(Math.floor(x / 90), Math.floor(y / 90), seed) - 0.5) * 180;
  const clearingDist = Math.hypot((x - cx) * 0.92, (y - cy) * 1.06) + warp * 0.55;
  if (clearingDist < 510) return 'clearing';

  const diagonal = (x - cx) * 0.65 + (y - cy) * 0.95 + warp;
  if (diagonal > 120) return 'marsh';
  return 'moor';
}

export function spawnResourceNodes(world, seed = 1) {
  const rng = createRng((seed >>> 0) + 709);
  const nodes = [];
  let uidCounter = 1;
  const addNode = (kind, x, y) => {
    const spec = NODE_SPECS[kind] || NODE_SPECS.pine;
    nodes.push({
      uid: `node_${uidCounter++}`,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      radius: spec.radius,
      hitFlash: 0,
      respawnTimer: 0,
      swayPhase: rng.range(0, Math.PI * 2),
    });
  };

  const canPlaceNode = (x, y, minSpacing = 48) => {
    if (x < 90 || x > world.width - 90 || y < 90 || y > world.height - 90) return false;
    if (dist(x, y, 1300, 1000) < 130) return false;
    if (isInsideAnyPool(world.waterPools, x, y, 10)) return false;
    if (isOverlappingRocks(world.rocks, x, y, 24)) return false;
    for (const existing of nodes) {
      if (dist(x, y, existing.x, existing.y) < minSpacing) return false;
    }
    return true;
  };

  const guaranteedStarter = [
    ['pine', 1145, 920],
    ['pine', 1435, 890],
    ['pine', 1185, 1140],
    ['flint', 1110, 845],
    ['flint', 1470, 965],
    ['resin_stump', 1135, 1015],
    ['bramble', 1395, 1130],
    ['herb', 1445, 1195],
  ];
  for (const [kind, gx, gy] of guaranteedStarter) {
    if (!isInsideAnyPool(world.waterPools, gx, gy, 8) && !isOverlappingRocks(world.rocks, gx, gy, 18)) {
      addNode(kind, gx, gy);
    }
  }

  for (const pool of world.waterPools) {
    const fishSpots = pool.rx > 120 ? 3 : 2;
    for (let i = 0; i < fishSpots; i++) {
      const ang = (Math.PI * 2 * i) / fishSpots + rng.range(-0.35, 0.35);
      const fx = pool.x + Math.cos(ang + (pool.rotation || 0)) * (pool.rx * 0.94);
      const fy = pool.y + Math.sin(ang + (pool.rotation || 0)) * (pool.ry * 0.94);
      if (fx > 80 && fx < world.width - 80 && fy > 80 && fy < world.height - 80) {
        addNode('fish', fx, fy);
      }
    }
  }

  for (let attempt = 0; attempt < 950 && nodes.length < 138; attempt++) {
    const x = rng.range(110, world.width - 110);
    const y = rng.range(110, world.height - 110);
    const biome = sampleBiomeAt(world, x, y);

    let kind = 'pine';
    const roll = rng();
    if (biome === 'clearing') {
      kind = roll < 0.62 ? 'pine' : roll < 0.77 ? 'bramble' : roll < 0.9 ? 'resin_stump' : 'herb';
    } else if (biome === 'moor') {
      kind = roll < 0.44 ? 'flint' : roll < 0.7 ? 'resin_stump' : roll < 0.9 ? 'pine' : 'herb';
    } else {
      kind = roll < 0.42 ? 'herb' : roll < 0.74 ? 'bramble' : 'pine';
    }

    if (canPlaceNode(x, y, kind === 'pine' ? 68 : 54)) {
      addNode(kind, x, y);
    }
  }

  world.nodes = nodes;
  return nodes;
}

export function generateIslandWorld(seed = 1) {
  const rng = createRng(seed);
  const width = WORLD_SIZE.width;
  const height = WORLD_SIZE.height;

  const waterPools = [
    { uid: 'pool_1', x: 1590, y: 1170, rx: 118, ry: 82, rotation: -0.22, shoreWidth: 16 },
    { uid: 'pool_2', x: 1860, y: 1410, rx: 158, ry: 108, rotation: 0.34, shoreWidth: 18 },
    { uid: 'pool_3', x: 2140, y: 1210, rx: 128, ry: 92, rotation: -0.4, shoreWidth: 16 },
    { uid: 'pool_4', x: 2060, y: 1660, rx: 170, ry: 116, rotation: 0.16, shoreWidth: 20 },
    { uid: 'pool_5', x: 1520, y: 1630, rx: 124, ry: 86, rotation: 0.52, shoreWidth: 16 },
    { uid: 'pool_6', x: 1140, y: 1580, rx: 108, ry: 78, rotation: -0.18, shoreWidth: 15 },
  ];

  const rocks = [];
  let rockSeq = 1;
  for (let i = 0; i < 64 && rocks.length < 28; i++) {
    const x = rng.range(140, width - 140);
    const y = rng.range(140, height - 140);
    if (dist(x, y, 1300, 1000) < 230) continue;
    if (isInsideAnyPool(waterPools, x, y, 44)) continue;

    const biome = sampleBiomeAt({ width, height, seed }, x, y);
    if (biome === 'clearing' && rng() > 0.25) continue;

    const radius = Math.round(rng.range(24, 42));
    let overlaps = false;
    for (const existing of rocks) {
      if (dist(x, y, existing.x, existing.y) < existing.radius + radius + 55) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    rocks.push({
      uid: `rock_${rockSeq++}`,
      x: Math.round(x),
      y: Math.round(y),
      radius,
      biome,
      seed: rng.int(1, 9999),
    });
  }

  const paths = [
    {
      width: 40,
      points: [
        { x: 1270, y: 984 },
        { x: 1172, y: 962 },
        { x: 1068, y: 892 },
        { x: 970, y: 804 },
        { x: 832, y: 744 },
        { x: 678, y: 632 },
        { x: 540, y: 525 },
      ],
    },
    {
      width: 38,
      points: [
        { x: 1326, y: 1030 },
        { x: 1384, y: 1118 },
        { x: 1424, y: 1216 },
        { x: 1518, y: 1292 },
        { x: 1642, y: 1318 },
        { x: 1692, y: 1428 },
      ],
    },
    {
      width: 36,
      points: [
        { x: 1336, y: 988 },
        { x: 1446, y: 942 },
        { x: 1572, y: 938 },
        { x: 1706, y: 866 },
        { x: 1852, y: 794 },
        { x: 2045, y: 690 },
      ],
    },
    {
      width: 34,
      points: [
        { x: 1276, y: 1024 },
        { x: 1212, y: 1112 },
        { x: 1122, y: 1184 },
        { x: 1006, y: 1266 },
        { x: 924, y: 1392 },
        { x: 785, y: 1515 },
      ],
    },
  ];

  const groundDecals = [];
  const decalKinds = ['stone_slab', 'leaf_scatter', 'stump_ring', 'scorch'];
  for (let i = 0; i < 65; i++) {
    const x = rng.range(120, width - 120);
    const y = rng.range(120, height - 120);
    if (isInsideAnyPool(waterPools, x, y, 20)) continue;
    const biome = sampleBiomeAt({ width, height, seed }, x, y);
    const kind =
      biome === 'moor'
        ? 'stone_slab'
        : biome === 'marsh'
          ? 'leaf_scatter'
          : decalKinds[i % 3];
    groundDecals.push({
      uid: `decal_${i + 1}`,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      radius: Math.round(rng.range(14, 34)),
      alpha: Number(rng.range(0.28, 0.58).toFixed(2)),
      rotation: Number(rng.range(0, Math.PI * 2).toFixed(2)),
    });
  }

  const world = {
    seed,
    width,
    height,
    waterPools,
    rocks,
    paths,
    nodes: [],
    groundDecals,
  };

  spawnResourceNodes(world, seed);
  return world;
}

export function queryWorldCollisions(world, structuresOrX, xOrY, yOrRadius, maybeRadius) {
  let structures = [];
  let x = xOrY;
  let y = yOrRadius;
  let radius = maybeRadius;

  if (typeof structuresOrX === 'number') {
    x = structuresOrX;
    y = xOrY;
    radius = yOrRadius;
  } else {
    structures = structuresOrX || [];
  }

  const width = world?.width || WORLD_SIZE.width;
  const height = world?.height || WORLD_SIZE.height;
  const r = Math.max(4, radius || 16);
  const pad = r + 18;

  let nx = clamp(x, pad, width - pad);
  let ny = clamp(y, pad, height - pad);
  let collided = nx !== x || ny !== y;
  let hitWater = false;
  let hitRock = false;
  let hitStructure = false;

  for (let pass = 0; pass < 2; pass++) {
    for (const pool of world?.waterPools || []) {
      const push = pointToEllipsePush(nx, ny, r, pool);
      if (push) {
        nx += push.dx;
        ny += push.dy;
        collided = true;
        hitWater = true;
      }
    }

    for (const rock of world?.rocks || []) {
      const minD = rock.radius + r;
      const dx = nx - rock.x;
      const dy = ny - rock.y;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        const inv = d > 0.001 ? 1 / d : 1;
        const ux = d > 0.001 ? dx * inv : 1;
        const uy = d > 0.001 ? dy * inv : 0;
        nx = rock.x + ux * minD;
        ny = rock.y + uy * minD;
        collided = true;
        hitRock = true;
      }
    }

    for (const struct of structures) {
      if (!struct || struct.hp <= 0) continue;
      const bp = STRUCTURE_BLUEPRINTS[struct.type];
      if (!bp || !bp.blocksMovement) continue;
      const minD = (bp.radius || 22) + r;
      const dx = nx - struct.x;
      const dy = ny - struct.y;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        const inv = d > 0.001 ? 1 / d : 1;
        const ux = d > 0.001 ? dx * inv : 1;
        const uy = d > 0.001 ? dy * inv : 0;
        nx = struct.x + ux * minD;
        ny = struct.y + uy * minD;
        collided = true;
        hitStructure = true;
      }
    }

    nx = clamp(nx, pad, width - pad);
    ny = clamp(ny, pad, height - pad);
  }

  return { x: nx, y: ny, collided, hitWater, hitRock, hitStructure };
}

export function updateWorldResources(state, dt = 1 / 60) {
  if (!state || !state.world) return;
  const player = state.player;

  for (const node of state.world.nodes || []) {
    node.swayPhase = (node.swayPhase || 0) + dt * 1.9;
    if (node.hitFlash > 0) {
      node.hitFlash = Math.max(0, node.hitFlash - dt);
    }
    if (node.hp <= 0) {
      node.respawnTimer = (node.respawnTimer || 0) - dt;
      if (node.respawnTimer <= 0) {
        const farEnough = !player || dist(player.x, player.y, node.x, node.y) > 85;
        if (farEnough) {
          node.hp = node.maxHp;
          node.respawnTimer = 0;
        }
      }
    }
  }

  if (Array.isArray(state.drops)) {
    for (let i = state.drops.length - 1; i >= 0; i--) {
      const drop = state.drops[i];
      drop.age = (drop.age || 0) + dt;
      drop.x += (drop.vx || 0) * dt;
      drop.y += (drop.vy || 0) * dt;
      drop.vx = (drop.vx || 0) * Math.exp(-6.5 * dt);
      drop.vy = (drop.vy || 0) * Math.exp(-6.5 * dt);

      if (drop.z > 0 || (drop.vz || 0) > 0) {
        drop.vz = (drop.vz || 0) - 240 * dt;
        drop.z = Math.max(0, (drop.z || 0) + drop.vz * dt);
        if (drop.z === 0 && Math.abs(drop.vz) > 40) {
          drop.vz = -drop.vz * 0.35;
        } else if (drop.z === 0) {
          drop.vz = 0;
        }
      }

      if (player && drop.age > 0.32) {
        const d = dist(player.x, player.y, drop.x, drop.y);
        if (d < 82) {
          const pull = clamp(1 - d / 82, 0.15, 1) * 260;
          const inv = d > 0.001 ? 1 / d : 0;
          drop.x += (player.x - drop.x) * inv * pull * dt;
          drop.y += (player.y - drop.y) * inv * pull * dt;
        }
        if (d < 28 && state.inventory) {
          const res = addGatheredItem(state.inventory, drop.itemId, drop.count);
          if (res.added > 0) {
            player.gatheredCount = (player.gatheredCount || 0) + res.added;
            const itemDef = ITEMS[drop.itemId];
            if (Array.isArray(state.floatTexts)) {
              state.floatTexts.push({
                x: drop.x,
                y: drop.y - 18,
                vy: -34,
                text: `+${res.added} ${(itemDef?.shortName || drop.itemId).toUpperCase()}`,
                color: itemDef?.color || '#ebe0c8',
                life: 0.95,
                maxLife: 0.95,
                scale: 0.95,
              });
            }
            if (res.overflow <= 0) {
              state.drops.splice(i, 1);
            } else {
              drop.count = res.overflow;
            }
          }
        }
      }
    }
  }

  if (Array.isArray(state.particles)) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      p.vx = (p.vx || 0) * Math.exp(-3.2 * dt);
      p.vy = (p.vy || 0) * Math.exp(-3.2 * dt);
      p.alpha = clamp(p.life / (p.maxLife || 1), 0, 1);
    }
  }

  if (Array.isArray(state.floatTexts)) {
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        state.floatTexts.splice(i, 1);
        continue;
      }
      ft.y += (ft.vy || -30) * dt;
      ft.vy = (ft.vy || -30) * Math.exp(-1.5 * dt);
    }
  }

  if (Array.isArray(state.notifications)) {
    for (let i = state.notifications.length - 1; i >= 0; i--) {
      state.notifications[i].ttl -= dt;
      if (state.notifications[i].ttl <= 0) {
        state.notifications.splice(i, 1);
      }
    }
  }
}
