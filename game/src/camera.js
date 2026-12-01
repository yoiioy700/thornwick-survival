/**
 * Look-ahead camera tracking toward player aim/cursor, deterministic impact
 * screen-shake, and world-to-screen / screen-to-world coordinate transforms.
 */

import { clamp, lerp } from './random.js';

export function createLookAheadCamera(x = 1300, y = 1000, zoom = 1) {
  return {
    x,
    y,
    shakeX: 0,
    shakeY: 0,
    shakeMag: 0,
    zoom,
    lookX: 0,
    lookY: 0,
  };
}

export function applyImpactShake(camera, magnitude = 6) {
  if (!camera || !Number.isFinite(magnitude) || magnitude <= 0) return;
  camera.shakeMag = clamp(Math.max(camera.shakeMag || 0, magnitude), 0, 18);
}

export function updateCameraTracking(
  state,
  intent = null,
  dt = 1 / 60,
  viewWidth = 1280,
  viewHeight = 800,
) {
  if (!state || !state.camera || !state.player || !state.world) return state?.camera;

  const camera = state.camera;
  const player = state.player;
  const world = state.world;
  const zoom = camera.zoom || 1;

  let targetLookX = Math.cos(player.aimAngle || 0) * 58;
  let targetLookY = Math.sin(player.aimAngle || 0) * 44;

  if (intent && Number.isFinite(intent.mouseX) && Number.isFinite(intent.mouseY)) {
    const normX = clamp((intent.mouseX - viewWidth * 0.5) / (viewWidth * 0.5), -1, 1);
    const normY = clamp((intent.mouseY - viewHeight * 0.5) / (viewHeight * 0.5), -1, 1);
    targetLookX = normX * 115;
    targetLookY = normY * 82;
  }

  const lookBlend = 1 - Math.exp(-5.5 * Math.max(0, dt));
  camera.lookX = lerp(camera.lookX || 0, targetLookX, lookBlend);
  camera.lookY = lerp(camera.lookY || 0, targetLookY, lookBlend);

  const halfW = (viewWidth * 0.5) / zoom;
  const halfH = (viewHeight * 0.5) / zoom;
  const desiredX = clamp(
    player.x + camera.lookX,
    Math.min(halfW, world.width * 0.5),
    Math.max(halfW, world.width - halfW),
  );
  const desiredY = clamp(
    player.y + camera.lookY,
    Math.min(halfH, world.height * 0.5),
    Math.max(halfH, world.height - halfH),
  );

  const followBlend = 1 - Math.exp(-8.5 * Math.max(0, dt));
  camera.x = lerp(camera.x, desiredX, followBlend);
  camera.y = lerp(camera.y, desiredY, followBlend);

  if (camera.shakeMag > 0.05) {
    const t = state.elapsed || 0;
    camera.shakeX = Math.sin(t * 71.3) * camera.shakeMag;
    camera.shakeY = Math.cos(t * 89.7) * camera.shakeMag * 0.85;
    camera.shakeMag *= Math.exp(-14 * Math.max(0, dt));
    if (camera.shakeMag <= 0.05) {
      camera.shakeMag = 0;
      camera.shakeX = 0;
      camera.shakeY = 0;
    }
  } else {
    camera.shakeMag = 0;
    camera.shakeX = 0;
    camera.shakeY = 0;
  }

  return camera;
}

export function worldToScreen(camera, wx, wy, viewWidth = 1280, viewHeight = 800) {
  const zoom = camera?.zoom || 1;
  return {
    x: (wx - (camera?.x || 0)) * zoom + viewWidth * 0.5 + (camera?.shakeX || 0),
    y: (wy - (camera?.y || 0)) * zoom + viewHeight * 0.5 + (camera?.shakeY || 0),
  };
}

export function screenToWorld(camera, sx, sy, viewWidth = 1280, viewHeight = 800) {
  const zoom = camera?.zoom || 1;
  return {
    x: (sx - (camera?.shakeX || 0) - viewWidth * 0.5) / zoom + (camera?.x || 0),
    y: (sy - (camera?.shakeY || 0) - viewHeight * 0.5) / zoom + (camera?.y || 0),
  };
}
