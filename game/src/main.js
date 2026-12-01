/**
 * Main entry point and fixed-timestep game loop for Thornwick:
 * integrates simulation systems, painterly Canvas 2D rendering, procedural Web Audio,
 * diegetic HUD interactions, deterministic shot presets, and browser test hooks.
 */

import { GAME_CONFIG, STRUCTURE_BLUEPRINTS, STRUCTURE_ORDER } from './config.js';
import { clamp, dist } from './random.js';
import { generateIslandWorld, updateWorldResources } from './world.js';
import { advanceDayNightClock, createDayWeatherState, shiftWeatherPhase } from './dayCycle.js';
import { consumeEdibleOrSalve, createInventory, selectHotbarSlot } from './inventory.js';
import { craftSurvivalItem } from './crafting.js';
import {
  canPlaceStructure,
  placeCampStructure,
  stokeCampfireHearth,
  triggerTrapAndLightEffects,
  updateCampStructures,
} from './building.js';
import {
  consumeHungerAndWarmth,
  createSurvivor,
  swingEquippedTool,
  triggerDodgeDash,
  updateSurvivorMovement,
} from './player.js';
import { spawnNocturnalThreat, updateCreatureBehavior } from './creatures.js';
import { createLookAheadCamera, screenToWorld, updateCameraTracking } from './camera.js';
import { bindKeyboardAndMouse, createInputController, pollPlayerIntent } from './input.js';
import { drawItemIcon } from './sprites.js';
import { createPainterlyRenderer } from './render.js';
import {
  createProceduralAudio,
  playCampfireCrackle,
  playCraftChime,
  playGatherImpact,
  playWeaponHit,
  updateWeatherAmbience,
} from './audio.js';
import { renderDiegeticHud } from './hud.js';
import { VALID_SHOT_NAMES, applyDeterministicShotPreset } from './shots.js';

function isPointInRect(px, py, rect) {
  if (!rect) return false;
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

function startNewSurvivalRun(state, seed = 20261130) {
  state.seed = seed;
  state.elapsed = 0;
  state.tick = 0;
  state.mode = 'playing';
  state.hitStop = 0;
  state._uidSeq = 10;
  state._spawnTimer = 14;
  state.shotName = null;
  state.shotFrozen = false;

  state.world = generateIslandWorld(seed);
  state.day = createDayWeatherState(seed);
  state.day.number = 1;
  state.day.timeOfDay = 0.24;
  state.day.phase = 'day';
  shiftWeatherPhase(state, 'clear');

  state.player = createSurvivor(1300, 1045);
  state.inventory = createInventory([
    { id: 'hatchet', count: 1 },
    { id: 'torch', count: 1 },
    { id: 'berry', count: 3 },
    { id: 'timber', count: 4 },
    { id: 'flint', count: 2 },
  ]);

  state.structures = [
    {
      uid: 'struct_starter_hearth',
      type: 'hearth',
      x: 1255,
      y: 1005,
      hp: 220,
      maxHp: 220,
      fuel: 84,
      maxFuel: 100,
      armed: false,
      cooldown: 0,
      hitFlash: 0,
      builtAt: 0,
      cureTimer: 0,
    },
  ];
  state.creatures = [];
  state.drops = [];
  state.particles = [];
  state.floatTexts = [];
  state.notifications = [
    { text: 'Day 1: Gather Timber & Flint before dusk.', color: '#f2ca7e', ttl: 4.5 },
  ];

  spawnNocturnalThreat(state, 'bog_lynx', { x: 1560, y: 975 });
  state.camera = createLookAheadCamera(state.player.x, state.player.y, 1);
  return state;
}

function cycleBuildBlueprint(state) {
  const player = state?.player;
  if (!player) return null;
  if (!player.buildBlueprintId) {
    player.buildBlueprintId = STRUCTURE_ORDER[0];
    return player.buildBlueprintId;
  }
  const idx = STRUCTURE_ORDER.indexOf(player.buildBlueprintId);
  const next = idx + 1;
  player.buildBlueprintId = next < STRUCTURE_ORDER.length ? STRUCTURE_ORDER[next] : null;
  return player.buildBlueprintId;
}

function resolveBuildCoordinates(state, clickX, clickY, viewW, viewH) {
  const worldPos = screenToWorld(state.camera, clickX, clickY, viewW, viewH);
  const bpId = state.player?.buildBlueprintId;
  if (bpId && canPlaceStructure(state, bpId, worldPos.x, worldPos.y)) {
    return worldPos;
  }
  const ang = state.player?.aimAngle || 0;
  const fallbackDist = bpId && STRUCTURE_BLUEPRINTS[bpId]?.blocksMovement ? 76 : 58;
  return {
    x: state.player.x + Math.cos(ang) * fallbackDist,
    y: state.player.y + Math.sin(ang) * fallbackDist,
  };
}

/**
 * Advances one deterministic fixed-dt simulation step across day-night clock,
 * survivor locomotion/metabolism, structures, traps, creatures, and look-ahead camera.
 */
export function handleFixedTick(
  state,
  dt = GAME_CONFIG.fixedDt,
  intent = null,
  audio = null,
) {
  if (!state) return state;

  if (state.mode === 'playing' && intent) {
    if (intent.slotSelected !== null && intent.slotSelected !== undefined) {
      selectHotbarSlot(state, intent.slotSelected);
    } else if (intent.wheelDelta) {
      const len = state.inventory?.slots?.length || GAME_CONFIG.maxInventorySlots;
      const cur = state.player?.equippedSlot ?? 0;
      const next = (cur + Math.sign(intent.wheelDelta) + len) % len;
      selectHotbarSlot(state, next);
    }

    if (intent.craftToggled && state.player) {
      state.player.craftOpen = !state.player.craftOpen;
    }

    if (intent.cancelPressed && state.player) {
      if (state.player.buildBlueprintId) {
        state.player.buildBlueprintId = null;
      } else if (state.player.craftOpen) {
        state.player.craftOpen = false;
      }
    }

    if (intent.buildCyclePressed) {
      cycleBuildBlueprint(state);
    }

    if (intent.dashPressed) {
      triggerDodgeDash(state, intent.moveX, intent.moveY);
    }

    if (intent.interactPressed) {
      const stoked = stokeCampfireHearth(state);
      if (stoked.ok && audio) {
        playCampfireCrackle(audio, 0.95);
      }
    }

    if (intent.consumePressed) {
      const ate = consumeEdibleOrSalve(state);
      if (ate.consumed && audio) {
        playCraftChime(audio, 'food');
      }
    }
  }

  if ((state.hitStop || 0) > 0) {
    state.hitStop = Math.max(0, state.hitStop - dt);
    updateCameraTracking(
      state,
      intent,
      dt,
      GAME_CONFIG.canvasWidth,
      GAME_CONFIG.canvasHeight,
    );
    return state;
  }

  state.tick = (state.tick || 0) + 1;
  state.elapsed = (state.elapsed || 0) + dt;

  if (state.mode === 'title') {
    updateWorldResources(state, dt);
    updateCampStructures(state, dt);
    updateCreatureBehavior(state, dt);
    updateCameraTracking(
      state,
      null,
      dt,
      GAME_CONFIG.canvasWidth,
      GAME_CONFIG.canvasHeight,
    );
    return state;
  }

  if (state.mode === 'gameover') {
    updateWorldResources(state, dt * 0.5);
    updateCameraTracking(
      state,
      null,
      dt,
      GAME_CONFIG.canvasWidth,
      GAME_CONFIG.canvasHeight,
    );
    return state;
  }

  advanceDayNightClock(state, dt);
  updateSurvivorMovement(state, intent, dt);
  consumeHungerAndWarmth(state, dt);
  updateWorldResources(state, dt);
  updateCampStructures(state, dt);
  triggerTrapAndLightEffects(state, dt);
  updateCreatureBehavior(state, dt);
  updateCameraTracking(
    state,
    intent,
    dt,
    GAME_CONFIG.canvasWidth,
    GAME_CONFIG.canvasHeight,
  );

  if (audio) {
    updateWeatherAmbience(audio, state.day, dt);
    if (state.tick % 96 === 0) {
      const nearHearth = (state.structures || []).some(
        (s) => s.type === 'hearth' && (s.fuel || 0) > 0 && dist(s.x, s.y, state.player.x, state.player.y) < 220,
      );
      if (nearHearth) {
        playCampfireCrackle(audio, 0.48);
      }
    }
  }

  return state;
}

/**
 * Dispatches pointer clicks against Title/GameOver overlays, hotbar slots,
 * Field Craft & Build Journal cards, structure placement, and world swings.
 */
export function handleCanvasAction(game, click) {
  if (!game || !game.state || !click) {
    return { handled: false };
  }
  const { state, hitZones, audio, canvas } = game;
  const viewW = canvas?.width || GAME_CONFIG.canvasWidth;
  const viewH = canvas?.height || GAME_CONFIG.canvasHeight;

  if (state.mode === 'title') {
    if (click.button === 0 && (isPointInRect(click.x, click.y, hitZones?.playButton) || !hitZones?.playButton)) {
      startNewSurvivalRun(state, state.seed || 20261130);
      audio?.unlock?.();
      playCraftChime(audio, 'ward');
      return { handled: true, action: 'start_play' };
    }
    return { handled: false };
  }

  if (state.mode === 'gameover') {
    if (click.button === 0 && (isPointInRect(click.x, click.y, hitZones?.restartButton) || !hitZones?.restartButton)) {
      startNewSurvivalRun(state, state.seed || 20261130);
      audio?.unlock?.();
      playCraftChime(audio, 'ward');
      return { handled: true, action: 'restart' };
    }
    return { handled: false };
  }

  if (click.button === 0 && isPointInRect(click.x, click.y, hitZones?.muteBtn)) {
    audio?.toggleMute?.();
    state.audioMuted = Boolean(audio?.muted);
    return { handled: true, action: 'toggle_mute' };
  }

  if (click.button === 0 && Array.isArray(hitZones?.hotbarSlots)) {
    for (const slotRect of hitZones.hotbarSlots) {
      if (isPointInRect(click.x, click.y, slotRect)) {
        selectHotbarSlot(state, slotRect.index);
        return { handled: true, action: 'select_slot', slot: slotRect.index };
      }
    }
  }

  if (state.player?.craftOpen && click.button === 0) {
    if (isPointInRect(click.x, click.y, hitZones?.craftCloseBtn)) {
      state.player.craftOpen = false;
      return { handled: true, action: 'close_craft' };
    }

    for (const card of hitZones?.craftCards || []) {
      if (isPointInRect(click.x, click.y, card)) {
        const res = craftSurvivalItem(state, card.id);
        if (res.ok && audio) {
          playCraftChime(audio, res.recipe?.category || 'tool');
        }
        return { handled: true, action: 'craft', result: res };
      }
    }

    for (const bCard of hitZones?.buildCards || []) {
      if (isPointInRect(click.x, click.y, bCard)) {
        state.player.buildBlueprintId =
          state.player.buildBlueprintId === bCard.id ? null : bCard.id;
        if (bCard.canAfford && state.player.buildBlueprintId) {
          state.player.craftOpen = false;
        }
        return { handled: true, action: 'select_blueprint', blueprintId: state.player.buildBlueprintId };
      }
    }
  }

  if (state.player?.buildBlueprintId) {
    const pos = resolveBuildCoordinates(state, click.x, click.y, viewW, viewH);
    const placed = placeCampStructure(state, state.player.buildBlueprintId, pos.x, pos.y);
    if (placed.ok && audio) {
      playCraftChime(audio, 'build');
    }
    return { handled: true, action: 'place_structure', result: placed };
  }

  if (click.button === 0 && state.player) {
    const worldPos = screenToWorld(state.camera, click.x, click.y, viewW, viewH);
    const angle = Math.atan2(worldPos.y - state.player.y, worldPos.x - state.player.x);
    const res = swingEquippedTool(state, angle);
    if (res.hitCreature && audio) {
      playWeaponHit(audio, res.weapon, false);
    } else if (res.hitNode && audio) {
      playGatherImpact(audio, 'pine');
    }
    return { handled: true, action: 'swing', result: res };
  }

  if (click.button === 2 && state.player) {
    const stoked = stokeCampfireHearth(state);
    if (stoked.ok) {
      if (audio) playCampfireCrackle(audio, 0.95);
      return { handled: true, action: 'stoke', result: stoked };
    }
    const ate = consumeEdibleOrSalve(state);
    if (ate.consumed && audio) {
      playCraftChime(audio, 'food');
    }
    return { handled: true, action: 'consume', result: ate };
  }

  return { handled: false };
}

/**
 * Syncs live survival state summary to the screen-reader status element
 * without performing per-frame redundant DOM mutations.
 */
export function syncGameState(state, statusEl = null) {
  if (!state || !statusEl) return;
  const p = state.player || {};
  const d = state.day || {};
  const summary =
    state.mode === 'title'
      ? 'Thornwick ready. Press Enter or click Begin Survival.'
      : state.mode === 'gameover'
        ? `Hearth went cold on Day ${d.number || 1}. Press R to restart.`
        : `Day ${d.number || 1} ${d.phase || 'day'} ${d.weather || 'clear'}. HP ${Math.ceil(p.hp || 0)}, Hunger ${Math.ceil(p.hunger || 0)}, Warmth ${Math.ceil(p.warmth || 0)}.`;

  if (statusEl.textContent !== summary) {
    statusEl.textContent = summary;
  }
}

function renderCurrentFrame(game) {
  const { ctx, state, renderer, hitZones, input, statusEl } = game;
  if (!ctx || !state || !renderer) return;

  if (hitZones) {
    hitZones.hovered = isPointInRect(input?.mouseX ?? -1, input?.mouseY ?? -1, hitZones.playButton)
      ? 'play'
      : null;
  }

  renderer.renderFrame(ctx, state);

  // Subtle world cursor hint when hovering build blueprint or holding active consumable
  if (state.mode === 'playing' && input && state.player && !state.shotFrozen) {
    const slot = state.inventory?.slots?.[state.player.equippedSlot];
    if (slot && slot.id && !state.player.craftOpen && !state.player.buildBlueprintId) {
      const mx = clamp(input.mouseX, 24, GAME_CONFIG.canvasWidth - 24);
      const my = clamp(input.mouseY, 24, GAME_CONFIG.canvasHeight - 24);
      if (my > 140 && my < 660 && slot.id === 'salve') {
        drawItemIcon(ctx, slot.id, mx + 16, my + 16, 18);
      }
    }
  }

  renderDiegeticHud(ctx, state, hitZones);
  syncGameState(state, statusEl);
}

/**
 * Creates the full Thornwick browser runtime: canvas, renderer, audio, input,
 * live or deterministic `?shot=` state, and test verification hooks.
 */
export function createGame(options = {}) {
  const canvas =
    options.canvas ||
    (typeof document !== 'undefined' ? document.getElementById('game-canvas') : null);
  const statusEl =
    options.statusEl ||
    (typeof document !== 'undefined' ? document.getElementById('status-line') : null);
  const ctx = canvas ? canvas.getContext('2d') : null;
  const renderer = createPainterlyRenderer(
    canvas || GAME_CONFIG.canvasWidth,
    GAME_CONFIG.canvasHeight,
    20261130,
  );
  const audio = createProceduralAudio();
  const input = createInputController();
  const hitZones = {
    hovered: null,
    playButton: null,
    restartButton: null,
    craftCloseBtn: null,
    craftCards: [],
    buildCards: [],
    hotbarSlots: [],
    muteBtn: null,
  };

  const state = {
    seed: 20261130,
    elapsed: 0,
    tick: 0,
    mode: 'title',
    hitStop: 0,
    audioMuted: false,
    shotName: null,
    shotFrozen: false,
  };

  const stepFn = (s, dt) => handleFixedTick(s, dt, null, null);
  const search = typeof window !== 'undefined' ? window.location?.search || '' : '';
  const shotParam = new URLSearchParams(search).get('shot');

  if (shotParam && VALID_SHOT_NAMES.includes(shotParam)) {
    applyDeterministicShotPreset(state, shotParam, stepFn);
  } else {
    applyDeterministicShotPreset(state, 'cover', stepFn);
    state.mode = 'title';
    state.shotFrozen = false;
    state.shotName = null;
    state.floatTexts = [];
    state.creatures = state.creatures.slice(0, 1);
    if (state.creatures[0]) {
      state.creatures[0].aiState = 'stalk';
      state.creatures[0].telegraphTimer = 0;
    }
  }

  let unbind = () => {};
  if (typeof window !== 'undefined' && canvas) {
    unbind = bindKeyboardAndMouse(input, window, canvas);
  }

  const game = {
    canvas,
    ctx,
    statusEl,
    renderer,
    audio,
    input,
    hitZones,
    state,
    rafId: 0,
    running: false,
    destroy: () => {
      game.running = false;
      if (game.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(game.rafId);
      }
      unbind();
    },
  };

  if (typeof window !== 'undefined') {
    const testHook = {
      getState: () => game.state,
      stepTicks: (count = 1) => {
        const n = Math.max(0, Math.min(600, Math.floor(count)));
        for (let i = 0; i < n; i++) {
          handleFixedTick(game.state, GAME_CONFIG.fixedDt, null, game.audio);
        }
        renderCurrentFrame(game);
        return game.state;
      },
      setShot: (name) => {
        applyDeterministicShotPreset(game.state, name, stepFn);
        renderCurrentFrame(game);
        return game.state;
      },
    };
    window.__THORNWICK_TEST__ = testHook;
    window.__THORNWICK__ = testHook;
  }

  renderCurrentFrame(game);
  return game;
}

/**
 * Starts the fixed-timestep 60Hz simulation and requestAnimationFrame render loop.
 */
export function startGameLoop(game) {
  if (!game || game.running) return game;
  game.running = true;

  const fixedDt = GAME_CONFIG.fixedDt || 1 / 60;
  let lastTime = typeof performance !== 'undefined' ? performance.now() : 0;
  let accumulator = 0;

  const stepFrame = (now) => {
    if (!game.running) return;
    const rawDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (game.state.shotFrozen) {
      if (game.input.clickQueue.length > 0 || game.input.justPressed.size > 0) {
        game.state.shotFrozen = false;
      }
      renderCurrentFrame(game);
      if (typeof requestAnimationFrame === 'function') {
        game.rafId = requestAnimationFrame(stepFrame);
      }
      return;
    }

    accumulator += rawDt;
    while (accumulator >= fixedDt) {
      const just = game.input.justPressed;
      if (just.has('KeyM')) {
        game.audio?.toggleMute?.();
        game.state.audioMuted = Boolean(game.audio?.muted);
      }
      if (game.state.mode === 'title' && (just.has('Enter') || just.has('Space'))) {
        just.clear();
        game.input.clickQueue.length = 0;
        startNewSurvivalRun(game.state, game.state.seed || 20261130);
        game.audio?.unlock?.();
        playCraftChime(game.audio, 'ward');
        accumulator = 0;
        break;
      }
      if (game.state.mode === 'gameover' && (just.has('Enter') || just.has('KeyR'))) {
        just.clear();
        game.input.clickQueue.length = 0;
        startNewSurvivalRun(game.state, game.state.seed || 20261130);
        game.audio?.unlock?.();
        playCraftChime(game.audio, 'ward');
        accumulator = 0;
        break;
      }

      const intent = pollPlayerIntent(
        game.input,
        game.state.camera,
        game.state.player,
        GAME_CONFIG.canvasWidth,
        GAME_CONFIG.canvasHeight,
      );

      for (const click of intent.clicks) {
        handleCanvasAction(game, click);
      }

      handleFixedTick(game.state, fixedDt, intent, game.audio);
      accumulator -= fixedDt;
    }

    renderCurrentFrame(game);
    if (typeof requestAnimationFrame === 'function') {
      game.rafId = requestAnimationFrame(stepFrame);
    }
  };

  renderCurrentFrame(game);
  if (typeof requestAnimationFrame === 'function') {
    game.rafId = requestAnimationFrame(stepFrame);
  }
  return game;
}

if (typeof document !== 'undefined') {
  const boot = () => {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      const game = createGame({ canvas });
      startGameLoop(game);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
