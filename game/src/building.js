/**
 * Camp structure validation, placement, campfire hearth stoking, drying rack
 * & lantern upkeep, and thorn-snare trap / firelight repulsion mechanics.
 */

import { ITEMS, STRUCTURE_BLUEPRINTS, WORLD_SIZE } from './config.js';
import { applyImpactShake } from './camera.js';
import { evaluateLightExposure } from './dayCycle.js';
import { addGatheredItem, countInventoryItem, spendResourceStack } from './inventory.js';
import { clamp, dist } from './random.js';

function isWaterBlocked(world, x, y, radius) {
  for (const pool of world?.waterPools || []) {
    const cos = Math.cos(-(pool.rotation || 0));
    const sin = Math.sin(-(pool.rotation || 0));
    const dx = x - pool.x;
    const dy = y - pool.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const rx = pool.rx * 0.9 + radius;
    const ry = pool.ry * 0.9 + radius;
    if ((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) < 1) {
      return true;
    }
  }
  return false;
}

export function canPlaceStructure(state, blueprintId, x, y) {
  const bp = STRUCTURE_BLUEPRINTS[blueprintId];
  if (!state || !state.world || !state.inventory || !state.player || !bp) {
    return false;
  }

  for (const [itemId, need] of Object.entries(bp.cost || {})) {
    if (countInventoryItem(state.inventory, itemId) < need) {
      return false;
    }
  }

  const width = state.world.width || WORLD_SIZE.width;
  const height = state.world.height || WORLD_SIZE.height;
  const pad = (bp.radius || 22) + 32;
  if (x < pad || x > width - pad || y < pad || y > height - pad) {
    return false;
  }

  const playerDist = dist(state.player.x, state.player.y, x, y);
  if (playerDist > 235) return false;
  if (bp.blocksMovement && playerDist < (bp.radius || 22) + 14) {
    return false;
  }

  if (isWaterBlocked(state.world, x, y, bp.radius || 22)) {
    return false;
  }

  for (const rock of state.world.rocks || []) {
    if (dist(x, y, rock.x, rock.y) < rock.radius + (bp.radius || 22) + 6) {
      return false;
    }
  }

  for (const struct of state.structures || []) {
    if (!struct || struct.hp <= 0) continue;
    const otherBp = STRUCTURE_BLUEPRINTS[struct.type];
    const minSpacing = (otherBp?.radius || 22) + (bp.radius || 22) + 8;
    if (dist(x, y, struct.x, struct.y) < minSpacing) {
      return false;
    }
  }

  return true;
}

export function placeCampStructure(state, blueprintId, x, y) {
  const bp = STRUCTURE_BLUEPRINTS[blueprintId];
  if (!bp) {
    return { ok: false, reason: 'unknown_blueprint' };
  }

  let targetX = x;
  let targetY = y;
  if (state?.player && bp.blocksMovement) {
    const d = dist(state.player.x, state.player.y, targetX, targetY);
    const minD = (bp.radius || 22) + 18;
    if (d < minD) {
      const ang = d > 0.01 ? Math.atan2(targetY - state.player.y, targetX - state.player.x) : state.player.aimAngle || 0;
      targetX = state.player.x + Math.cos(ang) * minD;
      targetY = state.player.y + Math.sin(ang) * minD;
    }
  }

  if (!canPlaceStructure(state, blueprintId, targetX, targetY)) {
    return { ok: false, reason: 'cannot_place' };
  }

  for (const [itemId, need] of Object.entries(bp.cost || {})) {
    spendResourceStack(state.inventory, itemId, need);
  }

  state._uidSeq = (state._uidSeq || 0) + 1;
  const structure = {
    uid: `struct_${state._uidSeq}`,
    type: blueprintId,
    x: Math.round(targetX),
    y: Math.round(targetY),
    hp: bp.maxHp,
    maxHp: bp.maxHp,
    fuel: blueprintId === 'hearth' ? 70 : blueprintId === 'lantern_post' ? 120 : 0,
    maxFuel: blueprintId === 'hearth' ? 100 : blueprintId === 'lantern_post' ? 120 : 0,
    armed: blueprintId === 'thorn_snare',
    cooldown: 0,
    hitFlash: 0,
    builtAt: state.elapsed || 0,
    cureTimer: blueprintId === 'drying_rack' ? 18 : 0,
  };

  state.structures.push(structure);
  state.player.builtCount = (state.player.builtCount || 0) + 1;
  state.player.buildBlueprintId = null;

  if (Array.isArray(state.floatTexts)) {
    state.floatTexts.push({
      x: structure.x,
      y: structure.y - 32,
      vy: -32,
      text: `BUILT ${bp.name.toUpperCase()}`,
      color: '#f2ca7e',
      life: 1.15,
      maxLife: 1.15,
      scale: 1.05,
    });
  }

  if (Array.isArray(state.particles)) {
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12;
      const spd = 38 + (i % 3) * 20;
      state.particles.push({
        x: structure.x,
        y: structure.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 10,
        size: 3.5 + (i % 2),
        color: blueprintId === 'lantern_post' ? '#ffdf78' : '#b89468',
        alpha: 0.9,
        life: 0.5,
        maxLife: 0.5,
        kind: 'chip',
      });
    }
  }

  return { ok: true, structure };
}

export function stokeCampfireHearth(state, structureOrUid = null) {
  if (!state || !state.structures || !state.inventory || !state.player) {
    return { ok: false, reason: 'invalid_state' };
  }

  let hearth = null;
  if (structureOrUid && typeof structureOrUid === 'object') {
    hearth = structureOrUid;
  } else {
    let bestDist = 140;
    for (const struct of state.structures) {
      if (!struct || struct.hp <= 0) continue;
      if (structureOrUid && struct.uid !== structureOrUid) continue;
      if (struct.type !== 'hearth' && struct.type !== 'lantern_post') continue;
      const d = dist(state.player.x, state.player.y, struct.x, struct.y);
      if (d <= bestDist) {
        bestDist = d;
        hearth = struct;
      }
    }
  }

  if (!hearth) {
    return { ok: false, reason: 'no_hearth_nearby' };
  }

  let usedItem = null;
  let fuelAdded = 0;

  if (hearth.type === 'lantern_post') {
    if (spendResourceStack(state.inventory, 'resin', 1)) {
      usedItem = 'resin';
      fuelAdded = 60;
    }
  } else {
    if (spendResourceStack(state.inventory, 'timber', 1)) {
      usedItem = 'timber';
      fuelAdded = 30;
    } else if (spendResourceStack(state.inventory, 'resin', 1)) {
      usedItem = 'resin';
      fuelAdded = 38;
    }
  }

  if (!usedItem) {
    return { ok: false, reason: 'no_fuel_item', hearth };
  }

  const maxFuel = hearth.maxFuel || 100;
  hearth.fuel = clamp((hearth.fuel || 0) + fuelAdded, 0, maxFuel);
  hearth.hp = Math.min(hearth.maxHp, hearth.hp + 18);

  if (Array.isArray(state.floatTexts)) {
    state.floatTexts.push({
      x: hearth.x,
      y: hearth.y - 38,
      vy: -34,
      text: `+${fuelAdded} HEARTH FUEL`,
      color: '#ff9e44',
      life: 1.05,
      maxLife: 1.05,
      scale: 1.0,
    });
  }

  if (Array.isArray(state.particles)) {
    for (let i = 0; i < 12; i++) {
      const ang = -Math.PI * 0.5 + ((i - 6) * 0.22);
      const spd = 48 + (i % 4) * 14;
      state.particles.push({
        x: hearth.x + ((i % 3) - 1) * 6,
        y: hearth.y - 8,
        vx: Math.cos(ang) * spd * 0.55,
        vy: Math.sin(ang) * spd,
        size: 3 + (i % 2),
        color: i % 2 === 0 ? '#ffdf78' : '#eb7a28',
        alpha: 0.95,
        life: 0.55,
        maxLife: 0.55,
        kind: 'ember',
      });
    }
  }

  return { ok: true, hearth, usedItem, fuelAdded };
}

export function updateCampStructures(state, dt = 1 / 60) {
  if (!state || !Array.isArray(state.structures)) return;
  const weather = state.day?.weather || 'clear';
  const rainPenalty = weather === 'storm' ? 1.45 : weather === 'rain' ? 1.25 : 1.0;

  for (let i = state.structures.length - 1; i >= 0; i--) {
    const struct = state.structures[i];
    if (!struct || struct.hp <= 0) {
      state.structures.splice(i, 1);
      continue;
    }

    if (struct.hitFlash > 0) {
      struct.hitFlash = Math.max(0, struct.hitFlash - dt);
    }

    if (struct.type === 'hearth') {
      if ((struct.fuel || 0) > 0) {
        struct.fuel = Math.max(0, struct.fuel - 0.36 * rainPenalty * dt);
        if (Array.isArray(state.particles) && ((state.tick || 0) + i * 7) % 14 === 0 && state.particles.length < 180) {
          const drift = Math.sin((state.elapsed || 0) * 5 + i) * 14;
          state.particles.push({
            x: struct.x + drift * 0.35,
            y: struct.y - 10,
            vx: drift,
            vy: -32 - ((state.tick || 0) % 16),
            size: 2.5,
            color: (state.tick || 0) % 2 === 0 ? '#ffdf78' : '#eb7a28',
            alpha: 0.85,
            life: 0.72,
            maxLife: 0.72,
            kind: 'ember',
          });
        }
      }
    } else if (struct.type === 'lantern_post') {
      if ((struct.fuel || 0) > 0) {
        struct.fuel = Math.max(0, struct.fuel - 0.05 * dt);
      }
    } else if (struct.type === 'thorn_snare') {
      if (!struct.armed && struct.cooldown > 0) {
        struct.cooldown = Math.max(0, struct.cooldown - dt);
        if (struct.cooldown === 0) {
          struct.armed = true;
        }
      }
    } else if (struct.type === 'drying_rack') {
      struct.cureTimer = (struct.cureTimer ?? 18) - dt;
      if (struct.cureTimer <= 0) {
        struct.cureTimer = 24;
        if (state.player && dist(state.player.x, state.player.y, struct.x, struct.y) < 280 && state.inventory) {
          if (spendResourceStack(state.inventory, 'perch', 1)) {
            addGatheredItem(state.inventory, 'berry', 1);
            addGatheredItem(state.inventory, 'herb', 1);
            if (Array.isArray(state.floatTexts)) {
              state.floatTexts.push({
                x: struct.x,
                y: struct.y - 28,
                vy: -26,
                text: 'RACK CURED RATIONS',
                color: '#78d694',
                life: 1.0,
                maxLife: 1.0,
                scale: 0.9,
              });
            }
          }
        }
      }
    }
  }
}

export function triggerTrapAndLightEffects(state, dt = 1 / 60) {
  if (!state || !Array.isArray(state.creatures)) return;

  for (const struct of state.structures || []) {
    if (!struct || struct.hp <= 0 || struct.type !== 'thorn_snare' || !struct.armed) continue;
    const snareRadius = STRUCTURE_BLUEPRINTS.thorn_snare.radius || 22;

    for (const creature of state.creatures) {
      if (!creature || creature.hp <= 0) continue;
      if (creature.species === 'gale_moth') continue;
      const triggerRange = snareRadius + (creature.species === 'antler_hulk' ? 30 : 20);
      if (dist(struct.x, struct.y, creature.x, creature.y) <= triggerRange) {
        const damage = 42;
        creature.hp -= damage;
        creature.rootTimer = 3.2;
        creature.aiState = 'snared';
        creature.telegraphTimer = 0;
        creature.hitFlash = 0.28;
        creature.vx = 0;
        creature.vy = 0;

        struct.armed = false;
        struct.cooldown = 14;
        struct.hp = Math.max(0, struct.hp - 18);
        struct.hitFlash = 0.2;

        applyImpactShake(state.camera, 7);

        if (Array.isArray(state.floatTexts)) {
          state.floatTexts.push({
            x: creature.x,
            y: creature.y - 38,
            vy: -40,
            text: `SNARED! -${damage}`,
            color: '#ff6e4e',
            life: 1.25,
            maxLife: 1.25,
            scale: 1.15,
          });
        }

        if (Array.isArray(state.particles)) {
          for (let i = 0; i < 14; i++) {
            const ang = (Math.PI * 2 * i) / 14;
            const spd = 65 + (i % 3) * 24;
            state.particles.push({
              x: struct.x,
              y: struct.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 3.5,
              color: i % 2 === 0 ? '#e85d4a' : '#ffdf78',
              alpha: 0.95,
              life: 0.48,
              maxLife: 0.48,
              kind: 'spark',
            });
          }
        }
        break;
      }
    }
  }

  for (const creature of state.creatures) {
    if (!creature || creature.hp <= 0 || creature.rootTimer > 0) continue;
    const light = evaluateLightExposure(state, creature.x, creature.y);
    if (!light.inFirelight) continue;

    if (creature.species === 'bog_lynx' || creature.species === 'gale_moth') {
      const source = light.nearestLightSource || state.player;
      if (source) {
        const dx = creature.x - source.x;
        const dy = creature.y - source.y;
        const d = Math.hypot(dx, dy) || 1;
        const repel = creature.species === 'bog_lynx' ? 95 : 75;
        creature.vx += (dx / d) * repel * dt;
        creature.vy += (dy / d) * repel * dt;
        if (creature.aiState === 'stalk' && light.warmthBonus > 0.52) {
          creature.aiState = 'flee';
        }
      }
    }
  }
}
