/**
 * Deterministic showcase & screenshot preset configurations ('cover', 'day-craft',
 * 'night-siege', 'dawn-outpost') driven by seeded simulation state and real engine ticks.
 */

import { CREATURE_SPECIES, ITEMS } from './config.js';
import { createLookAheadCamera, updateCameraTracking } from './camera.js';
import { computeAttackTelegraph } from './creatures.js';
import { createDayWeatherState, shiftWeatherPhase } from './dayCycle.js';
import { createInventory } from './inventory.js';
import { createSurvivor, swingEquippedTool } from './player.js';
import { dist } from './random.js';
import { generateIslandWorld } from './world.js';

export const VALID_SHOT_NAMES = Object.freeze([
  'cover',
  'day-craft',
  'night-siege',
  'dawn-outpost',
]);

function addPresetStructure(state, type, x, y, overrides = {}) {
  state._uidSeq = (state._uidSeq || 0) + 1;
  state.structures.push({
    uid: `struct_${state._uidSeq}`,
    type,
    x,
    y,
    hp: overrides.hp ?? 180,
    maxHp: overrides.maxHp ?? 180,
    fuel: overrides.fuel ?? 0,
    maxFuel: overrides.maxFuel ?? 100,
    armed: overrides.armed ?? (type === 'thorn_snare'),
    cooldown: overrides.cooldown ?? 0,
    hitFlash: overrides.hitFlash ?? 0,
    builtAt: overrides.builtAt ?? 10,
    cureTimer: overrides.cureTimer ?? 14,
  });
}

function addPresetCreature(state, species, x, y, overrides = {}) {
  const spec = CREATURE_SPECIES[species] || CREATURE_SPECIES.bog_lynx;
  state._uidSeq = (state._uidSeq || 0) + 1;
  const creature = {
    uid: `mob_${state._uidSeq}`,
    species,
    x,
    y,
    vx: 0,
    vy: 0,
    knockVx: 0,
    knockVy: 0,
    hp: overrides.hp ?? spec.maxHp,
    maxHp: spec.maxHp,
    facing: overrides.facing ?? -1,
    animPhase: overrides.animPhase ?? 1.2,
    aiState: overrides.aiState ?? 'stalk',
    telegraphTimer: overrides.telegraphTimer ?? 0,
    telegraphMax: spec.telegraphDuration,
    telegraphX: overrides.telegraphX ?? x - 40,
    telegraphY: overrides.telegraphY ?? y,
    telegraphRadius: overrides.telegraphRadius ?? spec.attackRange,
    hitFlash: overrides.hitFlash ?? 0,
    rootTimer: overrides.rootTimer ?? 0,
    attackCooldown: overrides.attackCooldown ?? 0.6,
    aggroTarget: overrides.aggroTarget ?? 'player',
  };
  state.creatures.push(creature);
  return creature;
}

function clearObstaclesAround(world, x, y, radius) {
  if (!world) return;
  world.rocks = (world.rocks || []).filter((r) => dist(r.x, r.y, x, y) > radius + (r.radius || 24));
  world.nodes = (world.nodes || []).filter((n) => dist(n.x, n.y, x, y) > radius);
}

function ensureNodeAt(world, kind, x, y, hp = null) {
  if (!world) return null;
  clearObstaclesAround(world, x, y, 42);
  const maxHp = kind === 'pine' || kind === 'flint' ? 34 : 24;
  const node = {
    uid: `preset_${kind}_${x}_${y}`,
    kind,
    x,
    y,
    hp: hp !== null ? hp : maxHp,
    maxHp,
    radius: kind === 'pine' ? 22 : 18,
    hitFlash: 0,
    respawnTimer: hp === 0 ? 34 : 0,
    swayPhase: 0.7,
  };
  world.nodes.push(node);
  return node;
}

function pushFloat(state, x, y, text, color, scale = 1.06) {
  state.floatTexts.push({
    x,
    y,
    vy: -24,
    text,
    color,
    life: 0.94,
    maxLife: 1.08,
    scale,
  });
}

function pushChips(state, x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + 0.2;
    const spd = 34 + (i % 3) * 18;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 8,
      size: 3.5 + (i % 2),
      color,
      alpha: 0.95,
      life: 0.42,
      maxLife: 0.48,
      kind: 'chip',
    });
  }
}

function runSteps(state, count, stepTickFn) {
  if (typeof stepTickFn !== 'function') return;
  for (let i = 0; i < count; i++) {
    stepTickFn(state, 1 / 60);
  }
}

function resetCommonState(state, seed, shotName) {
  state.seed = seed;
  state.elapsed = 14;
  state.tick = 180;
  state.mode = 'playing';
  state.hitStop = 0;
  state._uidSeq = 100;
  state._spawnTimer = 999;
  state.shotName = shotName;
  state.shotFrozen = true;
  state.world = generateIslandWorld(seed);
  state.day = createDayWeatherState(seed);
  state.structures = [];
  state.creatures = [];
  state.drops = [];
  state.particles = [];
  state.floatTexts = [];
  state.notifications = [];
}

/**
 * Configures a deterministic survival state for one of the four showcase presets
 * and steps real fixed-dt simulation ticks so particles, shadows, and telegraphs are genuine.
 */
export function applyDeterministicShotPreset(state, shotName = 'cover', stepTickFn = null) {
  if (!state) return state;
  const preset = VALID_SHOT_NAMES.includes(shotName) ? shotName : 'cover';

  if (preset === 'cover') {
    resetCommonState(state, 20261130, preset);
    state.day.number = 2;
    state.day.timeOfDay = 0.71;
    state.day.phase = 'dusk';
    shiftWeatherPhase(state, 'mist');
    state.day.ambientDarkness = 0.44;
    state.day.temperature = 8;

    state.player = createSurvivor(1320, 1035);
    state.player.hp = 86;
    state.player.hunger = 74;
    state.player.warmth = 82;
    state.player.stamina = 92;
    state.player.equippedSlot = 1;
    state.player.aimAngle = -0.1;
    state.player.facing = 1;
    state.player.gatheredCount = 16;
    state.player.craftedCount = 4;
    state.player.builtCount = 4;
    state.player.nearbyPrompt = '[LMB] Strike Lynx · [E] Stoke Hearth · [C] Craft';

    state.inventory = createInventory([
      { id: 'hatchet', count: 1 },
      { id: 'spear', count: 1 },
      { id: 'torch', count: 1 },
      { id: 'timber', count: 9 },
      { id: 'flint', count: 5 },
      { id: 'resin', count: 4 },
      { id: 'berry', count: 4 },
      { id: 'stew', count: 1 },
    ]);

    clearObstaclesAround(state.world, 1310, 995, 220);
    addPresetStructure(state, 'hearth', 1254, 1014, { hp: 220, maxHp: 220, fuel: 86 });
    addPresetStructure(state, 'palisade', 1192, 918, { hp: 180, maxHp: 180 });
    addPresetStructure(state, 'palisade', 1252, 894, { hp: 180, maxHp: 180 });
    addPresetStructure(state, 'lantern_post', 1418, 948, { hp: 110, maxHp: 110, fuel: 108, maxFuel: 120 });
    addPresetStructure(state, 'thorn_snare', 1468, 1044, { hp: 90, maxHp: 90, armed: true });

    ensureNodeAt(state.world, 'pine', 1138, 1088, 0);
    ensureNodeAt(state.world, 'pine', 1020, 1142, 34);
    ensureNodeAt(state.world, 'pine', 1492, 858, 34);
    ensureNodeAt(state.world, 'flint', 1108, 868, 34);
    ensureNodeAt(state.world, 'herb', 1435, 1185, 14);

    state.camera = createLookAheadCamera(1310, 995, 1);
    runSteps(state, 36, stepTickFn);

    state.drops.push({
      uid: 'drop_cover_resin',
      itemId: 'resin',
      count: 1,
      x: 1166,
      y: 1104,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      age: 0.6,
    });
    pushChips(state, 1138, 1082, '#c78c52', 10);
    pushFloat(state, 1138, 1048, '+2 TIMBER', ITEMS.timber.color, 1.12);

    const lynx = addPresetCreature(state, 'bog_lynx', 1588, 1016, { facing: -1 });
    computeAttackTelegraph(lynx, 1465, 1038);
    addPresetCreature(state, 'antler_hulk', 1065, 930, { facing: 1, aiState: 'stalk' });

    state.camera.x = 1310;
    state.camera.y = 995;
    state.camera.lookX = 0;
    state.camera.lookY = 0;
    runSteps(state, 2, stepTickFn);
    state.camera.x = 1310;
    state.camera.y = 995;
    state.player.nearbyPrompt = '[LMB] Strike Lynx · [E] Stoke Hearth · [C] Craft';
    return state;
  }

  if (preset === 'day-craft') {
    resetCommonState(state, 20261131, preset);
    state.day.number = 2;
    state.day.timeOfDay = 0.36;
    state.day.phase = 'day';
    shiftWeatherPhase(state, 'clear');
    state.day.ambientDarkness = 0.03;
    state.day.temperature = 17;

    state.player = createSurvivor(1328, 1078);
    state.player.hp = 92;
    state.player.hunger = 81;
    state.player.warmth = 96;
    state.player.stamina = 88;
    state.player.equippedSlot = 0;
    state.player.aimAngle = -0.22;
    state.player.facing = 1;
    state.player.craftOpen = true;
    state.player.gatheredCount = 22;
    state.player.craftedCount = 2;
    state.player.builtCount = 2;
    state.player.nearbyPrompt = '[LMB] Chop Pine · [C] Field Craft Journal · [E] Stoke';

    state.inventory = createInventory([
      { id: 'hatchet', count: 1 },
      { id: 'torch', count: 1 },
      { id: 'timber', count: 8 },
      { id: 'flint', count: 3 },
      { id: 'resin', count: 1 },
      { id: 'perch', count: 1 },
      { id: 'berry', count: 2 },
      { id: 'herb', count: 1 },
    ]);

    clearObstaclesAround(state.world, 1345, 1065, 175);
    addPresetStructure(state, 'hearth', 1212, 1020, { hp: 220, maxHp: 220, fuel: 74 });
    addPresetStructure(state, 'palisade', 1165, 948, { hp: 180, maxHp: 180 });
    const targetPine = ensureNodeAt(state.world, 'pine', 1384, 1062, 34);
    ensureNodeAt(state.world, 'flint', 1152, 1138, 34);
    ensureNodeAt(state.world, 'bramble', 1435, 1185, 18);

    state.camera = createLookAheadCamera(1445, 1075, 1);
    runSteps(state, 30, stepTickFn);

    swingEquippedTool(state, -0.22);
    if (targetPine) {
      targetPine.hitFlash = 0.16;
    }
    state.player.swingTimer = 0.16;
    state.player.swingDuration = 0.25;
    state.floatTexts = [];
    pushFloat(state, 1384, 988, '+2 TIMBER', '#e8b366', 1.1);
    pushFloat(state, 1432, 1016, '+1 RESIN', '#ffbe47', 1.02);
    pushChips(state, 1384, 1054, '#c78c52', 12);

    state.camera.x = 1445;
    state.camera.y = 1075;
    runSteps(state, 2, stepTickFn);
    state.camera.x = 1445;
    state.camera.y = 1075;
    state.player.nearbyPrompt = '[LMB] Chop Pine · [C] Field Craft Journal · [E] Stoke';
    return state;
  }

  if (preset === 'night-siege') {
    resetCommonState(state, 20261132, preset);
    state.day.number = 2;
    state.day.timeOfDay = 0.88;
    state.day.phase = 'night';
    shiftWeatherPhase(state, 'storm');
    state.day.weatherIntensity = 0.96;
    state.day.ambientDarkness = 0.76;
    state.day.lightningFlash = 0.16;
    state.day.temperature = -2;

    state.player = createSurvivor(1334, 995);
    state.player.hp = 68;
    state.player.hunger = 62;
    state.player.warmth = 71;
    state.player.stamina = 58;
    state.player.equippedSlot = 1;
    state.player.aimAngle = -0.24;
    state.player.facing = 1;
    state.player.slainCount = 3;
    state.player.nearbyPrompt = '[LMB] Thrust Spear · [Space] Dodge Dash · [F] Salve';

    state.inventory = createInventory([
      { id: 'hatchet', count: 1 },
      { id: 'spear', count: 1 },
      { id: 'torch', count: 1 },
      { id: 'timber', count: 5 },
      { id: 'flint', count: 2 },
      { id: 'resin', count: 2 },
      { id: 'salve', count: 1 },
      { id: 'stew', count: 1 },
    ]);

    clearObstaclesAround(state.world, 1320, 1005, 230);
    addPresetStructure(state, 'hearth', 1258, 1006, { hp: 220, maxHp: 220, fuel: 88 });
    addPresetStructure(state, 'lantern_post', 1430, 954, { hp: 110, maxHp: 110, fuel: 98, maxFuel: 120 });
    addPresetStructure(state, 'palisade', 1382, 1006, { hp: 152, maxHp: 180 });
    addPresetStructure(state, 'palisade', 1358, 906, { hp: 180, maxHp: 180 });
    addPresetStructure(state, 'thorn_snare', 1480, 1046, { hp: 72, maxHp: 90, armed: false, cooldown: 11 });

    state.camera = createLookAheadCamera(1315, 1000, 1);
    runSteps(state, 36, stepTickFn);

    const lynx = addPresetCreature(state, 'bog_lynx', 1396, 978, {
      hp: 34,
      facing: -1,
      hitFlash: 0.2,
      aiState: 'stalk',
    });
    const hulk = addPresetCreature(state, 'antler_hulk', 1480, 1046, {
      hp: 106,
      facing: -1,
      aiState: 'snared',
      rootTimer: 2.6,
      hitFlash: 0.08,
    });
    const moth = addPresetCreature(state, 'gale_moth', 1136, 918, {
      hp: 52,
      facing: 1,
    });
    computeAttackTelegraph(moth, 1264, 962);

    state.player.swingWeapon = 'spear';
    state.player.swingDuration = 0.28;
    state.player.swingTimer = 0.17;
    state.player.swingAngle = -0.24;

    pushChips(state, lynx.x, lynx.y - 6, '#ff7754', 10);
    pushChips(state, hulk.x, hulk.y - 4, '#ffdf78', 12);
    pushChips(state, moth.x - 24, moth.y - 8, '#c9a6ff', 8);
    pushFloat(state, lynx.x, lynx.y - 38, '-34!', '#ffdf78', 1.22);
    pushFloat(state, hulk.x, hulk.y - 44, 'SNARED! -42', '#ff6e4e', 1.18);

    state.camera.x = 1315;
    state.camera.y = 1000;
    runSteps(state, 2, stepTickFn);
    hulk.hitFlash = 0.08;
    state.camera.x = 1315;
    state.camera.y = 1000;
    state.player.nearbyPrompt = '[LMB] Thrust Spear · [Space] Dodge Dash · [F] Salve';
    return state;
  }

  // 'dawn-outpost'
  resetCommonState(state, 20261133, preset);
  state.day.number = 3;
  state.day.timeOfDay = 0.08;
  state.day.phase = 'dawn';
  shiftWeatherPhase(state, 'mist');
  state.day.ambientDarkness = 0.26;
  state.day.temperature = 9;

  state.player = createSurvivor(1292, 1015);
  state.player.hp = 78;
  state.player.hunger = 88;
  state.player.warmth = 94;
  state.player.stamina = 98;
  state.player.equippedSlot = 2;
  state.player.torchFuel = 48;
  state.player.aimAngle = -0.18;
  state.player.facing = 1;
  state.player.gatheredCount = 46;
  state.player.craftedCount = 8;
  state.player.builtCount = 8;
  state.player.slainCount = 5;
  state.player.nearbyPrompt = '[E] Stoke Hearth · [C] Craft Journal · [F] Eat Stew';

  state.inventory = createInventory([
    { id: 'hatchet', count: 1 },
    { id: 'spear', count: 1 },
    { id: 'torch', count: 1 },
    { id: 'timber', count: 11 },
    { id: 'flint', count: 6 },
    { id: 'resin', count: 5 },
    { id: 'perch', count: 3 },
    { id: 'stew', count: 1 },
  ]);

  clearObstaclesAround(state.world, 1340, 1005, 250);
  addPresetStructure(state, 'hearth', 1236, 1012, { hp: 220, maxHp: 220, fuel: 78 });
  addPresetStructure(state, 'drying_rack', 1168, 950, { hp: 130, maxHp: 130 });
  addPresetStructure(state, 'lantern_post', 1376, 924, { hp: 110, maxHp: 110, fuel: 102, maxFuel: 120 });
  addPresetStructure(state, 'lantern_post', 1362, 1104, { hp: 110, maxHp: 110, fuel: 96, maxFuel: 120 });
  addPresetStructure(state, 'palisade', 1442, 950, { hp: 180, maxHp: 180 });
  addPresetStructure(state, 'palisade', 1456, 1018, { hp: 180, maxHp: 180 });
  addPresetStructure(state, 'palisade', 1442, 1086, { hp: 180, maxHp: 180 });
  addPresetStructure(state, 'thorn_snare', 1518, 990, { hp: 90, maxHp: 90, armed: true });
  addPresetStructure(state, 'thorn_snare', 1512, 1070, { hp: 90, maxHp: 90, armed: true });

  state.camera = createLookAheadCamera(1415, 998, 0.94);
  runSteps(state, 36, stepTickFn);

  pushFloat(state, 1292, 964, '+48 HUNGER', '#f2b652', 1.1);
  pushFloat(state, 1292, 934, '+24 HP', '#78d694', 1.0);
  pushChips(state, 1292, 1000, '#d46b2f', 8);

  clearObstaclesAround(state.world, 1670, 930, 70);
  clearObstaclesAround(state.world, 1742, 1052, 55);
  addPresetCreature(state, 'antler_hulk', 1670, 930, { facing: -1, aiState: 'stalk' });
  addPresetCreature(state, 'bog_lynx', 1742, 1052, { facing: -1, aiState: 'stalk' });

  state.camera.x = 1415;
  state.camera.y = 998;
  state.camera.zoom = 0.94;
  runSteps(state, 2, stepTickFn);
  updateCameraTracking(state, null, 0, 1280, 800);
  state.camera.x = 1415;
  state.camera.y = 998;
  state.camera.zoom = 0.94;
  state.player.nearbyPrompt = '[E] Stoke Hearth · [C] Craft Journal · [F] Eat Stew';
  return state;
}
