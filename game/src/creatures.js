/**
 * Nocturnal bog threats (Bog-Lynx, Antler-Hulk, Gale-Moth): deterministic spawning,
 * firelight aversion, structure/survivor targeting, telegraph geometry, and combat resolution.
 */

import { CREATURE_SPECIES, STRUCTURE_BLUEPRINTS } from './config.js';
import { applyImpactShake } from './camera.js';
import { evaluateLightExposure, getNightDangerMultiplier } from './dayCycle.js';
import { clamp, createRng, dist } from './random.js';
import { queryWorldCollisions } from './world.js';

function pickWeightedSpecies(state, rng) {
  const phase = state.day?.phase || 'day';
  const weather = state.day?.weather || 'clear';
  const dayNum = state.day?.number || 1;
  const roll = rng();

  if (phase === 'night' || weather === 'storm') {
    if (dayNum >= 2 || weather === 'storm') {
      if (roll < 0.38) return 'bog_lynx';
      if (roll < 0.68) return 'antler_hulk';
      return 'gale_moth';
    }
    return roll < 0.56 ? 'bog_lynx' : roll < 0.84 ? 'gale_moth' : 'antler_hulk';
  }
  if (weather === 'mist' || phase === 'dusk' || phase === 'dawn') {
    return roll < 0.54 ? 'gale_moth' : roll < 0.88 ? 'bog_lynx' : 'antler_hulk';
  }
  return 'bog_lynx';
}

function chooseTarget(state, creature, spec) {
  const player = state.player;
  if (!player) return null;

  if (creature.species === 'antler_hulk') {
    let bestStruct = null;
    let bestD = Infinity;
    for (const s of state.structures || []) {
      if (!s || s.hp <= 0) continue;
      if (s.type === 'thorn_snare') continue;
      const d = dist(creature.x, creature.y, s.x, s.y);
      if (d < bestD && d < 320) {
        bestD = d;
        bestStruct = s;
      }
    }
    const pDist = dist(creature.x, creature.y, player.x, player.y);
    if (bestStruct && bestD + 65 < pDist) {
      return {
        kind: 'structure',
        id: bestStruct.uid,
        x: bestStruct.x,
        y: bestStruct.y,
        radius: STRUCTURE_BLUEPRINTS[bestStruct.type]?.radius || 22,
        ref: bestStruct,
      };
    }
  }

  return {
    kind: 'player',
    id: 'player',
    x: player.x,
    y: player.y,
    radius: 16,
    ref: player,
    spec,
  };
}

export function spawnNocturnalThreat(state, speciesId = null, customPos = null) {
  if (!state || !state.world || !Array.isArray(state.creatures)) return null;
  const rng = createRng((state.seed || 1) + (state.tick || 0) * 41 + state.creatures.length * 17);
  const chosenSpecies =
    speciesId && CREATURE_SPECIES[speciesId] ? speciesId : pickWeightedSpecies(state, rng);
  const spec = CREATURE_SPECIES[chosenSpecies] || CREATURE_SPECIES.bog_lynx;

  let spawnX = customPos?.x;
  let spawnY = customPos?.y;

  if (!Number.isFinite(spawnX) || !Number.isFinite(spawnY)) {
    const px = state.player?.x ?? 1300;
    const py = state.player?.y ?? 1000;
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = rng.range(0, Math.PI * 2);
      const radius = rng.range(470, 640);
      const cx = clamp(px + Math.cos(ang) * radius, 80, state.world.width - 80);
      const cy = clamp(py + Math.sin(ang) * radius, 80, state.world.height - 80);
      const checkWorld =
        chosenSpecies === 'gale_moth'
          ? { ...state.world, waterPools: [] }
          : state.world;
      const resolved = queryWorldCollisions(checkWorld, state.structures, cx, cy, spec.radius);
      const light = evaluateLightExposure(state, resolved.x, resolved.y);
      if (!light.inFirelight || attempt === 15) {
        spawnX = resolved.x;
        spawnY = resolved.y;
        break;
      }
    }
  }

  state._uidSeq = (state._uidSeq || 0) + 1;
  const creature = {
    uid: `mob_${state._uidSeq}`,
    species: chosenSpecies,
    x: Math.round(spawnX),
    y: Math.round(spawnY),
    vx: 0,
    vy: 0,
    knockVx: 0,
    knockVy: 0,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    facing: 1,
    animPhase: rng.range(0, Math.PI * 2),
    aiState: 'stalk',
    telegraphTimer: 0,
    telegraphMax: spec.telegraphDuration,
    telegraphX: spawnX,
    telegraphY: spawnY,
    telegraphRadius: spec.attackRange,
    hitFlash: 0,
    rootTimer: 0,
    attackCooldown: 0.4,
    aggroTarget: 'player',
  };

  state.creatures.push(creature);
  return creature;
}

export function computeAttackTelegraph(creature, targetX, targetY, speciesSpec = null) {
  if (!creature) return null;
  const spec = speciesSpec || CREATURE_SPECIES[creature.species] || CREATURE_SPECIES.bog_lynx;
  const duration = spec.telegraphDuration || 0.6;
  const radius = creature.species === 'antler_hulk' ? 84 : spec.attackRange || 88;
  const angle = Math.atan2(targetY - creature.y, targetX - creature.x);

  creature.aiState = 'telegraph';
  creature.telegraphMax = duration;
  creature.telegraphTimer = duration;
  creature.telegraphX = targetX;
  creature.telegraphY = targetY;
  creature.telegraphRadius = radius;
  if (Math.abs(Math.cos(angle)) > 0.05) {
    creature.facing = Math.cos(angle) >= 0 ? 1 : -1;
  }

  return {
    kind: creature.species === 'antler_hulk' ? 'slam_circle' : 'lunge_arc',
    x: targetX,
    y: targetY,
    angle,
    radius,
    progress: 0,
  };
}

export function resolveThreatDamage(state, creature) {
  if (!state || !creature || creature.hp <= 0) return { hitPlayer: false, hitStructures: 0 };
  const spec = CREATURE_SPECIES[creature.species] || CREATURE_SPECIES.bog_lynx;
  const player = state.player;
  let hitPlayer = false;
  let hitStructures = 0;

  if (creature.species === 'bog_lynx' || creature.species === 'gale_moth') {
    const dx = (creature.telegraphX ?? creature.x) - creature.x;
    const dy = (creature.telegraphY ?? creature.y) - creature.y;
    const d = Math.hypot(dx, dy) || 1;
    const dashDist = Math.min(d + 22, creature.species === 'bog_lynx' ? 92 : 76);
    const checkWorld =
      creature.species === 'gale_moth' ? { ...state.world, waterPools: [] } : state.world;
    const moved = queryWorldCollisions(
      checkWorld,
      state.structures,
      creature.x + (dx / d) * dashDist,
      creature.y + (dy / d) * dashDist,
      spec.radius,
    );
    creature.x = moved.x;
    creature.y = moved.y;
  }

  if (player && state.mode === 'playing') {
    const hitRange =
      creature.species === 'antler_hulk'
        ? (creature.telegraphRadius || 84) + 14
        : spec.radius + 32;
    const dToPlayer = dist(creature.x, creature.y, player.x, player.y);

    if (dToPlayer <= hitRange && (player.invulnTimer || 0) <= 0) {
      hitPlayer = true;
      player.hp = Math.max(0, player.hp - spec.damage);
      player.hitFlash = 0.22;
      player.hurtFlash = 0.3;
      player.invulnTimer = 0.48;

      if (spec.warmthDrain > 0) {
        player.warmth = Math.max(0, player.warmth - spec.warmthDrain);
      }

      const pushDx = player.x - creature.x;
      const pushDy = player.y - creature.y;
      const pushD = Math.hypot(pushDx, pushDy) || 1;
      player.vx += (pushDx / pushD) * 210;
      player.vy += (pushDy / pushD) * 210;

      applyImpactShake(state.camera, creature.species === 'antler_hulk' ? 9 : 6);

      if (Array.isArray(state.floatTexts)) {
        state.floatTexts.push({
          x: player.x,
          y: player.y - 36,
          vy: -36,
          text: `-${spec.damage}`,
          color: '#e84d4d',
          life: 1.0,
          maxLife: 1.0,
          scale: 1.15,
        });
        if (spec.warmthDrain > 0) {
          state.floatTexts.push({
            x: player.x + 14,
            y: player.y - 54,
            vy: -32,
            text: `-${spec.warmthDrain} WARMTH`,
            color: '#c9a6ff',
            life: 1.0,
            maxLife: 1.0,
            scale: 0.95,
          });
        }
      }

      if (Array.isArray(state.particles)) {
        for (let i = 0; i < 10; i++) {
          const ang = (Math.PI * 2 * i) / 10;
          const spd = 55 + (i % 3) * 20;
          state.particles.push({
            x: player.x,
            y: player.y - 8,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 3.2,
            color: creature.species === 'gale_moth' ? '#c9a6ff' : '#e84d4d',
            alpha: 0.95,
            life: 0.45,
            maxLife: 0.45,
            kind: 'spark',
          });
        }
      }

      if (player.hp <= 0) {
        state.mode = 'gameover';
      }
    }
  }

  if (creature.species === 'antler_hulk') {
    applyImpactShake(state.camera, 7.5);
    const slamRadius = creature.telegraphRadius || 84;
    if (Array.isArray(state.particles)) {
      for (let i = 0; i < 16; i++) {
        const ang = (Math.PI * 2 * i) / 16;
        state.particles.push({
          x: creature.x + Math.cos(ang) * 20,
          y: creature.y + Math.sin(ang) * 20,
          vx: Math.cos(ang) * 115,
          vy: Math.sin(ang) * 115,
          size: 4,
          color: '#d88c28',
          alpha: 0.9,
          life: 0.45,
          maxLife: 0.45,
          kind: 'dust',
        });
      }
    }

    for (let i = (state.structures?.length || 0) - 1; i >= 0; i--) {
      const struct = state.structures[i];
      if (!struct || struct.hp <= 0) continue;
      const bp = STRUCTURE_BLUEPRINTS[struct.type];
      if (dist(creature.x, creature.y, struct.x, struct.y) <= slamRadius + (bp?.radius || 22)) {
        struct.hp = Math.max(0, struct.hp - spec.damage);
        struct.hitFlash = 0.24;
        hitStructures += 1;
        if (Array.isArray(state.floatTexts)) {
          state.floatTexts.push({
            x: struct.x,
            y: struct.y - 26,
            vy: -28,
            text: `-${spec.damage}`,
            color: '#e88b4d',
            life: 0.9,
            maxLife: 0.9,
            scale: 0.95,
          });
        }
        if (struct.hp <= 0) {
          state.structures.splice(i, 1);
        }
      }
    }
  }

  creature.aiState = 'stalk';
  creature.attackCooldown = spec.attackCooldown || 1.4;
  return { hitPlayer, hitStructures };
}

export function updateCreatureBehavior(state, dt = 1 / 60) {
  if (!state || !Array.isArray(state.creatures) || !state.world) return;

  const danger = getNightDangerMultiplier(state);
  const phase = state.day?.phase || 'day';
  const weather = state.day?.weather || 'clear';
  const maxActive =
    phase === 'night'
      ? weather === 'storm'
        ? 5
        : 4
      : phase === 'dusk' || weather === 'mist' || weather === 'rain'
        ? 3
        : state.elapsed > 18
          ? 1
          : 0;

  state._spawnTimer = (state._spawnTimer ?? 6) - dt * danger;
  if (state._spawnTimer <= 0 && state.creatures.length < maxActive && state.mode === 'playing') {
    spawnNocturnalThreat(state);
    state._spawnTimer = phase === 'night' ? 9.5 : 16;
  }

  for (let i = state.creatures.length - 1; i >= 0; i--) {
    const creature = state.creatures[i];
    if (!creature) {
      state.creatures.splice(i, 1);
      continue;
    }

    const spec = CREATURE_SPECIES[creature.species] || CREATURE_SPECIES.bog_lynx;
    if (creature.hp <= 0) {
      if (state.player) {
        state.player.slainCount = (state.player.slainCount || 0) + 1;
      }
      if (Array.isArray(state.particles)) {
        for (let p = 0; p < 12; p++) {
          const ang = (Math.PI * 2 * p) / 12;
          state.particles.push({
            x: creature.x,
            y: creature.y,
            vx: Math.cos(ang) * 70,
            vy: Math.sin(ang) * 70,
            size: 3.5,
            color: spec.accentColor || '#ffdf78',
            alpha: 0.9,
            life: 0.5,
            maxLife: 0.5,
            kind: 'spark',
          });
        }
      }
      state.creatures.splice(i, 1);
      continue;
    }

    creature.animPhase = (creature.animPhase || 0) + dt * (creature.species === 'gale_moth' ? 9.5 : 5.5);
    if (creature.hitFlash > 0) creature.hitFlash = Math.max(0, creature.hitFlash - dt);
    if (creature.attackCooldown > 0) creature.attackCooldown = Math.max(0, creature.attackCooldown - dt);

    if (Math.abs(creature.knockVx || 0) > 1 || Math.abs(creature.knockVy || 0) > 1) {
      const checkWorld =
        creature.species === 'gale_moth' ? { ...state.world, waterPools: [] } : state.world;
      const kPos = queryWorldCollisions(
        checkWorld,
        state.structures,
        creature.x + (creature.knockVx || 0) * dt,
        creature.y + (creature.knockVy || 0) * dt,
        spec.radius,
      );
      creature.x = kPos.x;
      creature.y = kPos.y;
      creature.knockVx *= Math.exp(-10 * dt);
      creature.knockVy *= Math.exp(-10 * dt);
    }

    if (creature.rootTimer > 0) {
      creature.rootTimer = Math.max(0, creature.rootTimer - dt);
      creature.aiState = 'snared';
      if (creature.rootTimer === 0) {
        creature.aiState = 'stalk';
      }
      continue;
    }

    const target = chooseTarget(state, creature, spec);
    if (!target) continue;
    creature.aggroTarget = target.kind;

    if (creature.aiState === 'telegraph') {
      creature.telegraphTimer = Math.max(0, creature.telegraphTimer - dt);
      creature.vx *= Math.exp(-10 * dt);
      creature.vy *= Math.exp(-10 * dt);
      if (creature.telegraphTimer <= 0) {
        resolveThreatDamage(state, creature);
      }
      continue;
    }

    const dx = target.x - creature.x;
    const dy = target.y - creature.y;
    const d = Math.hypot(dx, dy) || 1;
    const light = evaluateLightExposure(state, creature.x, creature.y);

    let desiredVx = 0;
    let desiredVy = 0;

    if (
      (creature.species === 'bog_lynx' || creature.species === 'gale_moth') &&
      light.inFirelight &&
      light.warmthBonus > 0.36
    ) {
      creature.aiState = 'flee';
      const src = light.nearestLightSource || state.player;
      const fx = creature.x - src.x;
      const fy = creature.y - src.y;
      const fd = Math.hypot(fx, fy) || 1;
      const tangentX = -fy / fd;
      const tangentY = fx / fd;
      desiredVx = ((fx / fd) * 0.72 + tangentX * 0.45) * spec.speed;
      desiredVy = ((fy / fd) * 0.72 + tangentY * 0.45) * spec.speed;
    } else if (d > 540 && phase === 'day' && weather === 'clear') {
      creature.aiState = 'prowl';
      const orbitAngle = (creature.animPhase || 0) * 0.25;
      desiredVx = Math.cos(orbitAngle) * spec.prowlSpeed;
      desiredVy = Math.sin(orbitAngle) * spec.prowlSpeed;
    } else {
      creature.aiState = 'stalk';
      const triggerRange =
        creature.species === 'antler_hulk'
          ? 68 + target.radius
          : spec.attackRange * 0.88;
      if (d <= triggerRange && creature.attackCooldown <= 0 && state.mode === 'playing') {
        computeAttackTelegraph(creature, target.x, target.y, spec);
        continue;
      }

      if (creature.species === 'bog_lynx' && d < 165 && creature.attackCooldown > 0.4) {
        const perpX = -dy / d;
        const perpY = dx / d;
        desiredVx = perpX * spec.prowlSpeed * 1.15;
        desiredVy = perpY * spec.prowlSpeed * 1.15;
      } else {
        desiredVx = (dx / d) * spec.speed;
        desiredVy = (dy / d) * spec.speed;
      }
    }

    const blend = 1 - Math.exp(-8 * dt);
    creature.vx += (desiredVx - creature.vx) * blend;
    creature.vy += (desiredVy - creature.vy) * blend;
    if (Math.abs(creature.vx) > 6) {
      creature.facing = creature.vx >= 0 ? 1 : -1;
    }

    const checkWorld =
      creature.species === 'gale_moth' ? { ...state.world, waterPools: [] } : state.world;
    const resolved = queryWorldCollisions(
      checkWorld,
      state.structures,
      creature.x + creature.vx * dt,
      creature.y + creature.vy * dt,
      spec.radius,
    );
    creature.x = resolved.x;
    creature.y = resolved.y;
  }
}
