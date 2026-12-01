/**
 * Survivor state creation, responsive WASD/dash locomotion with obstacle sliding,
 * hunger/warmth/firelight metabolism, tool harvesting, and melee combat hits.
 */

import { CREATURE_SPECIES, GAME_CONFIG, ITEMS, STRUCTURE_BLUEPRINTS } from './config.js';
import { applyImpactShake } from './camera.js';
import { evaluateLightExposure } from './dayCycle.js';
import { addGatheredItem, spendResourceStack } from './inventory.js';
import { clamp, createRng, dist } from './random.js';
import { queryWorldCollisions } from './world.js';

const HARVEST_LOOT = {
  pine: { primary: 'timber', hitYield: 1, breakYield: 2, bonus: 'resin', bonusChance: 0.45 },
  flint: { primary: 'flint', hitYield: 1, breakYield: 2, bonus: null, bonusChance: 0 },
  resin_stump: { primary: 'resin', hitYield: 1, breakYield: 1, bonus: 'timber', bonusChance: 1.0 },
  bramble: { primary: 'berry', hitYield: 0, breakYield: 2, bonus: 'herb', bonusChance: 0.35 },
  herb: { primary: 'herb', hitYield: 0, breakYield: 2, bonus: null, bonusChance: 0 },
  fish: { primary: 'perch', hitYield: 0, breakYield: 2, bonus: null, bonusChance: 0 },
};

function spawnFloating(state, x, y, text, color, scale = 1) {
  if (!state || !Array.isArray(state.floatTexts)) return;
  state.floatTexts.push({
    x,
    y,
    vy: -36,
    text,
    color,
    life: 1.08,
    maxLife: 1.08,
    scale,
  });
}

function spawnBurst(state, x, y, color, count = 8, kind = 'spark') {
  if (!state || !Array.isArray(state.particles)) return;
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (i % 2) * 0.2;
    const spd = 48 + (i % 4) * 20;
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 12,
      size: 3 + (i % 3),
      color,
      alpha: 0.95,
      life: 0.46,
      maxLife: 0.46,
      kind,
    });
  }
}

function awardResource(state, itemId, count, x, y, popDrop = false) {
  if (!state || !state.inventory || !itemId || count <= 0) return 0;
  const itemDef = ITEMS[itemId];
  if (popDrop && Array.isArray(state.drops)) {
    state._uidSeq = (state._uidSeq || 0) + 1;
    const ang = ((state.tick || 1) * 1.7 + state._uidSeq) % (Math.PI * 2);
    state.drops.push({
      uid: `drop_${state._uidSeq}`,
      itemId,
      count,
      x,
      y,
      vx: Math.cos(ang) * 48,
      vy: Math.sin(ang) * 48,
      z: 10,
      vz: 115,
      age: 0,
    });
    return count;
  }

  const res = addGatheredItem(state.inventory, itemId, count);
  if (res.added > 0) {
    state.player.gatheredCount = (state.player.gatheredCount || 0) + res.added;
    spawnFloating(
      state,
      x,
      y - 24,
      `+${res.added} ${(itemDef?.shortName || itemId).toUpperCase()}`,
      itemDef?.color || '#ebe0c8',
      1.02,
    );
  }
  if (res.overflow > 0 && Array.isArray(state.drops)) {
    state._uidSeq = (state._uidSeq || 0) + 1;
    state.drops.push({
      uid: `drop_${state._uidSeq}`,
      itemId,
      count: res.overflow,
      x,
      y,
      vx: 24,
      vy: -24,
      z: 8,
      vz: 90,
      age: 0,
    });
  }
  return res.added;
}

function computeNearbyPrompt(state) {
  const player = state.player;
  if (!player) return '';
  if (player.buildBlueprintId) {
    const bp = STRUCTURE_BLUEPRINTS[player.buildBlueprintId];
    return `[LMB/RMB] Place ${bp?.name || player.buildBlueprintId} · [Esc] Cancel`;
  }

  for (const struct of state.structures || []) {
    if (!struct || struct.hp <= 0) continue;
    if ((struct.type === 'hearth' || struct.type === 'lantern_post') && dist(player.x, player.y, struct.x, struct.y) < 120) {
      return struct.type === 'hearth'
        ? '[E] Stoke Hearth (1 Timber) · [C] Craft'
        : '[E] Refuel Lantern (1 Resin) · [C] Craft';
    }
  }

  let closest = null;
  let bestD = 76;
  for (const node of state.world?.nodes || []) {
    if (node.hp <= 0) continue;
    const d = dist(player.x, player.y, node.x, node.y) - (node.radius || 18);
    if (d < bestD) {
      bestD = d;
      closest = node;
    }
  }
  if (closest) {
    const labelMap = {
      pine: '[LMB] Chop Pine',
      flint: '[LMB] Chip Flint',
      resin_stump: '[LMB] Tap Resin Stump',
      bramble: '[LMB] Forage Berries',
      herb: '[LMB] Pick Yarrow Herb',
      fish: '[LMB] Spear Perch',
    };
    return `${labelMap[closest.kind] || '[LMB] Gather'} · [C] Craft`;
  }

  const slot = state.inventory?.slots?.[player.equippedSlot];
  if (slot && ITEMS[slot.id]?.kind === 'consumable') {
    return `[F] Use ${ITEMS[slot.id].shortName} · [Space] Dodge · [C] Craft`;
  }
  return '[LMB] Gather/Strike · [Space] Dodge · [C] Craft Journal';
}

export function createSurvivor(x = 1300, y = 1045) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    aimAngle: -Math.PI * 0.35,
    facing: 1,
    walkCycle: 0,
    hp: 100,
    maxHp: 100,
    hunger: 100,
    maxHunger: 100,
    warmth: 100,
    maxWarmth: 100,
    stamina: 100,
    maxStamina: 100,
    equippedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.26,
    swingAngle: 0,
    swingWeapon: 'hatchet',
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,
    hitFlash: 0,
    invulnTimer: 0,
    hurtFlash: 0,
    torchFuel: 0,
    buildBlueprintId: null,
    craftOpen: false,
    nearbyPrompt: '',
    gatheredCount: 0,
    craftedCount: 0,
    builtCount: 0,
    slainCount: 0,
  };
}

export function triggerDodgeDash(state, moveX = 0, moveY = 0) {
  const player = state?.player;
  if (!player || player.dashCooldown > 0 || player.dashTimer > 0 || player.stamina < 22) {
    return false;
  }

  let dx = moveX;
  let dy = moveY;
  const mag = Math.hypot(dx, dy);
  if (mag > 0.05) {
    dx /= mag;
    dy /= mag;
  } else {
    dx = Math.cos(player.aimAngle || 0);
    dy = Math.sin(player.aimAngle || 0);
  }

  player.stamina = Math.max(0, player.stamina - 22);
  player.dashTimer = 0.18;
  player.dashCooldown = 0.72;
  player.invulnTimer = Math.max(player.invulnTimer || 0, 0.24);
  player.dashDirX = dx;
  player.dashDirY = dy;
  player.vx = dx * 520;
  player.vy = dy * 520;

  spawnBurst(state, player.x, player.y + 8, '#d4c39e', 7, 'dust');
  return true;
}

export function updateSurvivorMovement(state, intent = null, dt = 1 / 60) {
  const player = state?.player;
  if (!player || !state.world) return;

  if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - dt);
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.hurtFlash > 0) player.hurtFlash = Math.max(0, player.hurtFlash - dt);

  const moveX = intent?.moveX || 0;
  const moveY = intent?.moveY || 0;

  if (intent && Number.isFinite(intent.aimAngle)) {
    player.aimAngle = intent.aimAngle;
    const cosA = Math.cos(player.aimAngle);
    if (Math.abs(cosA) > 0.08) {
      player.facing = cosA >= 0 ? 1 : -1;
    }
  } else if (Math.abs(moveX) > 0.1) {
    player.facing = moveX >= 0 ? 1 : -1;
    player.aimAngle = Math.atan2(moveY, moveX);
  }

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    player.vx = player.dashDirX * 510;
    player.vy = player.dashDirY * 510;
  } else {
    const moveSpeed = 212;
    const targetVx = moveX * moveSpeed;
    const targetVy = moveY * moveSpeed;
    const accel = 1 - Math.exp(-15 * dt);
    player.vx += (targetVx - player.vx) * accel;
    player.vy += (targetVy - player.vy) * accel;

    if (Math.hypot(moveX, moveY) < 0.01 && Math.hypot(player.vx, player.vy) < 4) {
      player.vx = 0;
      player.vy = 0;
    }

    if (player.dashCooldown <= 0.35) {
      player.stamina = Math.min(player.maxStamina, player.stamina + 20 * dt);
    }
  }

  const nextX = player.x + player.vx * dt;
  const nextY = player.y + player.vy * dt;
  const resolved = queryWorldCollisions(state.world, state.structures, nextX, nextY, 16);
  player.x = resolved.x;
  player.y = resolved.y;

  const actualSpeed = Math.hypot(player.vx, player.vy);
  if (actualSpeed > 18) {
    player.walkCycle += (actualSpeed / 56) * dt;
  }

  player.nearbyPrompt = computeNearbyPrompt(state);
}

export function consumeHungerAndWarmth(state, dt = 1 / 60) {
  const player = state?.player;
  if (!player) return;

  const equipped = state.inventory?.slots?.[player.equippedSlot];
  if (equipped && equipped.id === 'torch') {
    if ((player.torchFuel || 0) <= 0) {
      player.torchFuel = ITEMS.torch.fuelMax || 75;
    }
    player.torchFuel = Math.max(0, player.torchFuel - dt);
    if (player.torchFuel === 0) {
      spendResourceStack(state.inventory, 'torch', 1);
      if (state.inventory.slots[player.equippedSlot]?.id === 'torch') {
        player.torchFuel = ITEMS.torch.fuelMax || 75;
      }
    }
  }

  const moveFactor = Math.hypot(player.vx, player.vy) > 40 ? 1.25 : 1.0;
  player.hunger = Math.max(0, player.hunger - 0.34 * moveFactor * dt);

  const exposure = evaluateLightExposure(state, player.x, player.y);
  const phase = state.day?.phase || 'day';
  const weather = state.day?.weather || 'clear';

  if (exposure.nearLitHearth) {
    player.warmth = Math.min(player.maxWarmth, player.warmth + 15 * dt);
  } else if (exposure.inFirelight) {
    player.warmth = Math.min(player.maxWarmth, player.warmth + 6.5 * dt);
  } else {
    let chillRate = 0.25;
    if (phase === 'dusk' || phase === 'dawn') chillRate = 1.65;
    if (phase === 'night') chillRate = 4.1;
    if (weather === 'mist') chillRate += 0.9;
    if (weather === 'rain') chillRate += 1.65;
    if (weather === 'storm') chillRate += 2.75;
    if (phase === 'day' && weather === 'clear') chillRate = -3.2;
    player.warmth = clamp(player.warmth - chillRate * dt, 0, player.maxWarmth);
  }

  if (player.hunger <= 0 || player.warmth <= 0) {
    const drain = (player.hunger <= 0 ? 1.8 : 0) + (player.warmth <= 0 ? 2.4 : 0);
    player.hp = Math.max(0, player.hp - drain * dt);
    if (player.hp <= 0) {
      state.mode = 'gameover';
    }
  }
}

export function harvestNearestNode(state, aimAngle = null, range = 66, damage = 18) {
  const player = state?.player;
  if (!player || !state.world || !Array.isArray(state.world.nodes)) {
    return { hit: false, node: null, felled: false };
  }

  const angle = aimAngle !== null && aimAngle !== undefined ? aimAngle : player.aimAngle || 0;
  let bestNode = null;
  let bestScore = Infinity;

  for (const node of state.world.nodes) {
    if (!node || node.hp <= 0) continue;
    const dx = node.x - player.x;
    const dy = node.y - player.y;
    const d = Math.hypot(dx, dy);
    const reach = range + (node.radius || 18);
    if (d > reach) continue;

    const dirToNode = Math.atan2(dy, dx);
    let diff = Math.abs(dirToNode - angle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;

    if (d > 40 && diff > 1.25) continue;
    const score = d + diff * 18;
    if (score < bestScore) {
      bestScore = score;
      bestNode = node;
    }
  }

  if (!bestNode) {
    return { hit: false, node: null, felled: false };
  }

  bestNode.hp = Math.max(0, bestNode.hp - damage);
  bestNode.hitFlash = 0.16;
  state.hitStop = Math.max(state.hitStop || 0, GAME_CONFIG.hitStopSec || 0.045);
  applyImpactShake(state.camera, 3.8);

  const loot = HARVEST_LOOT[bestNode.kind] || HARVEST_LOOT.pine;
  const chipColor =
    bestNode.kind === 'flint'
      ? '#8a99a8'
      : bestNode.kind === 'fish'
        ? '#8fd6e0'
        : bestNode.kind === 'bramble'
          ? '#c94156'
          : bestNode.kind === 'herb'
            ? '#d9c65b'
            : '#c78c52';
  spawnBurst(state, bestNode.x, bestNode.y - 6, chipColor, 8, 'chip');

  let felled = false;
  if (bestNode.hp <= 0) {
    felled = true;
    bestNode.respawnTimer = 42;
    awardResource(state, loot.primary, loot.breakYield, bestNode.x, bestNode.y, false);
    if (loot.bonus) {
      const rng = createRng((state.seed || 1) + (state.tick || 0) * 19 + bestNode.x);
      if (rng.chance(loot.bonusChance)) {
        awardResource(state, loot.bonus, 1, bestNode.x + 12, bestNode.y + 8, true);
      }
    }
    spawnBurst(state, bestNode.x, bestNode.y - 10, chipColor, 14, 'chip');
  } else if (loot.hitYield > 0) {
    awardResource(state, loot.primary, loot.hitYield, bestNode.x, bestNode.y, false);
  }

  return { hit: true, node: bestNode, felled };
}

export function swingEquippedTool(state, aimAngle = null) {
  const player = state?.player;
  if (!player || player.swingTimer > 0) {
    return { swung: false, hitCreature: false, hitNode: false };
  }

  const angle = aimAngle !== null && aimAngle !== undefined ? aimAngle : player.aimAngle || 0;
  player.aimAngle = angle;
  const cosA = Math.cos(angle);
  if (Math.abs(cosA) > 0.06) {
    player.facing = cosA >= 0 ? 1 : -1;
  }

  const slot = state.inventory?.slots?.[player.equippedSlot];
  const equippedId = slot?.id || 'fist';
  const itemDef = ITEMS[equippedId];

  const isWeaponOrTool =
    equippedId === 'hatchet' || equippedId === 'spear' || equippedId === 'torch';
  const weaponId = isWeaponOrTool ? equippedId : 'fist';
  const damage = isWeaponOrTool ? itemDef.damage : 12;
  const range = isWeaponOrTool ? itemDef.range : 52;
  const arcHalf = weaponId === 'spear' ? 0.72 : 1.18;

  player.swingWeapon = weaponId;
  player.swingDuration = weaponId === 'spear' ? 0.28 : 0.25;
  player.swingTimer = player.swingDuration;
  player.swingAngle = angle;

  let hitCreature = false;
  for (let i = (state.creatures?.length || 0) - 1; i >= 0; i--) {
    const creature = state.creatures[i];
    if (!creature || creature.hp <= 0) continue;

    const spec = CREATURE_SPECIES[creature.species];
    const cRadius = spec?.radius || 20;
    const dx = creature.x - player.x;
    const dy = creature.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > range + cRadius + 10) continue;

    const dir = Math.atan2(dy, dx);
    let diff = Math.abs(dir - angle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (d > 34 && diff > arcHalf) continue;

    hitCreature = true;
    const finalDmg = weaponId === 'torch' && creature.species === 'gale_moth' ? damage + 10 : damage;
    creature.hp -= finalDmg;
    creature.hitFlash = 0.2;

    const knockMag = weaponId === 'spear' ? 240 : 170;
    const inv = d > 0.001 ? 1 / d : 1;
    creature.knockVx = (dx * inv) * knockMag;
    creature.knockVy = (dy * inv) * knockMag;

    if (creature.aiState === 'telegraph' && weaponId === 'spear') {
      creature.telegraphTimer = Math.min(creature.telegraphMax, creature.telegraphTimer + 0.14);
    }

    state.hitStop = Math.max(state.hitStop || 0, GAME_CONFIG.hitStopSec || 0.045);
    applyImpactShake(state.camera, weaponId === 'spear' ? 6.5 : 4.8);
    spawnBurst(state, creature.x, creature.y - 8, '#ff7754', 10, 'spark');
    spawnFloating(
      state,
      creature.x,
      creature.y - 34,
      `-${finalDmg}!`,
      weaponId === 'spear' ? '#ffdf78' : '#ff6b57',
      1.18,
    );

    if (creature.hp <= 0) {
      player.slainCount = (player.slainCount || 0) + 1;
      spawnBurst(state, creature.x, creature.y - 8, spec?.accentColor || '#c9a6ff', 16, 'spark');
      const dropItem =
        creature.species === 'antler_hulk'
          ? 'timber'
          : creature.species === 'gale_moth'
            ? 'herb'
            : 'resin';
      awardResource(state, dropItem, 1, creature.x, creature.y, true);
      state.creatures.splice(i, 1);
    }
  }

  let hitNode = false;
  if (!hitCreature) {
    const harvestDmg = weaponId === 'hatchet' ? 18 : weaponId === 'spear' ? 12 : 12;
    const harvestRange = weaponId === 'spear' ? 76 : 64;
    const harvestRes = harvestNearestNode(state, angle, harvestRange, harvestDmg);
    hitNode = harvestRes.hit;
  }

  return {
    swung: true,
    weapon: weaponId,
    hitCreature,
    hitNode,
  };
}
