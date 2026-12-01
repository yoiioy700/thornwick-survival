/**
 * Keyboard & mouse input state tracking, canvas-scaled pointer coordinates,
 * and single-frame intent polling for movement, swings, dodge dashes, and UI actions.
 */

import { screenToWorld } from './camera.js';

export function createInputController() {
  return {
    keys: new Set(),
    justPressed: new Set(),
    mouseX: 640,
    mouseY: 400,
    leftDown: false,
    leftClicked: false,
    rightClicked: false,
    clickQueue: [],
    wheelDelta: 0,
  };
}

function normalizeKey(code, key) {
  if (code) return code;
  if (typeof key === 'string') return key.toLowerCase();
  return '';
}

function mapClientToCanvas(canvas, clientX, clientY, fallbackWidth = 1280, fallbackHeight = 800) {
  if (!canvas || typeof canvas.getBoundingClientRect !== 'function') {
    return { x: clientX || 0, y: clientY || 0 };
  }
  const rect = canvas.getBoundingClientRect();
  const w = rect.width || fallbackWidth;
  const h = rect.height || fallbackHeight;
  const cw = canvas.width || fallbackWidth;
  const ch = canvas.height || fallbackHeight;
  return {
    x: ((clientX - rect.left) / w) * cw,
    y: ((clientY - rect.top) / h) * ch,
  };
}

export function bindKeyboardAndMouse(controller, targetWindow, canvas) {
  if (!controller || !targetWindow || typeof targetWindow.addEventListener !== 'function') {
    return () => {};
  }

  const onKeyDown = (event) => {
    const code = normalizeKey(event.code, event.key);
    if (!code) return;
    if (!controller.keys.has(code)) {
      controller.justPressed.add(code);
    }
    controller.keys.add(code);

    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }
  };

  const onKeyUp = (event) => {
    const code = normalizeKey(event.code, event.key);
    if (code) controller.keys.delete(code);
  };

  const onMouseMove = (event) => {
    const pos = mapClientToCanvas(canvas, event.clientX, event.clientY);
    controller.mouseX = pos.x;
    controller.mouseY = pos.y;
  };

  const onMouseDown = (event) => {
    const pos = mapClientToCanvas(canvas, event.clientX, event.clientY);
    controller.mouseX = pos.x;
    controller.mouseY = pos.y;
    if (event.button === 0) {
      controller.leftDown = true;
      controller.leftClicked = true;
      controller.clickQueue.push({ button: 0, x: pos.x, y: pos.y });
    } else if (event.button === 2) {
      controller.rightClicked = true;
      controller.clickQueue.push({ button: 2, x: pos.x, y: pos.y });
    }
  };

  const onMouseUp = (event) => {
    if (event.button === 0) {
      controller.leftDown = false;
    }
  };

  const onContextMenu = (event) => {
    if (typeof event.preventDefault === 'function') event.preventDefault();
  };

  const onWheel = (event) => {
    controller.wheelDelta += Math.sign(event.deltaY || 0);
  };

  const onBlur = () => {
    controller.keys.clear();
    controller.justPressed.clear();
    controller.leftDown = false;
  };

  targetWindow.addEventListener('keydown', onKeyDown);
  targetWindow.addEventListener('keyup', onKeyUp);
  targetWindow.addEventListener('blur', onBlur);

  const mouseTarget = canvas || targetWindow;
  mouseTarget.addEventListener('mousemove', onMouseMove);
  mouseTarget.addEventListener('mousedown', onMouseDown);
  targetWindow.addEventListener('mouseup', onMouseUp);
  mouseTarget.addEventListener('contextmenu', onContextMenu);
  mouseTarget.addEventListener('wheel', onWheel, { passive: true });

  return () => {
    targetWindow.removeEventListener('keydown', onKeyDown);
    targetWindow.removeEventListener('keyup', onKeyUp);
    targetWindow.removeEventListener('blur', onBlur);
    mouseTarget.removeEventListener('mousemove', onMouseMove);
    mouseTarget.removeEventListener('mousedown', onMouseDown);
    targetWindow.removeEventListener('mouseup', onMouseUp);
    mouseTarget.removeEventListener('contextmenu', onContextMenu);
    mouseTarget.removeEventListener('wheel', onWheel);
  };
}

export function pollPlayerIntent(controller, camera, player, viewWidth = 1280, viewHeight = 800) {
  if (!controller) {
    return {
      moveX: 0,
      moveY: 0,
      aimAngle: player?.aimAngle || 0,
      cursorWorldX: player?.x || 1300,
      cursorWorldY: player?.y || 1000,
      mouseX: viewWidth * 0.5,
      mouseY: viewHeight * 0.5,
      dashPressed: false,
      primaryPressed: false,
      primaryHeld: false,
      secondaryPressed: false,
      interactPressed: false,
      craftToggled: false,
      consumePressed: false,
      buildCyclePressed: false,
      cancelPressed: false,
      slotSelected: null,
      wheelDelta: 0,
      clicks: [],
    };
  }

  const keys = controller.keys;
  const just = controller.justPressed;

  let moveX = 0;
  let moveY = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;

  const mag = Math.hypot(moveX, moveY);
  if (mag > 1) {
    moveX /= mag;
    moveY /= mag;
  }

  const worldCursor = screenToWorld(camera, controller.mouseX, controller.mouseY, viewWidth, viewHeight);
  const aimAngle = player
    ? Math.atan2(worldCursor.y - player.y, worldCursor.x - player.x)
    : 0;

  let slotSelected = null;
  for (let i = 1; i <= 8; i++) {
    if (just.has(`Digit${i}`)) {
      slotSelected = i - 1;
      break;
    }
  }

  const intent = {
    moveX,
    moveY,
    aimAngle,
    cursorWorldX: worldCursor.x,
    cursorWorldY: worldCursor.y,
    mouseX: controller.mouseX,
    mouseY: controller.mouseY,
    dashPressed: just.has('Space'),
    primaryPressed: controller.leftClicked,
    primaryHeld: controller.leftDown,
    secondaryPressed: controller.rightClicked,
    interactPressed: just.has('KeyE'),
    craftToggled: just.has('KeyC') || just.has('Tab'),
    consumePressed: just.has('KeyF') || just.has('KeyQ'),
    buildCyclePressed: just.has('KeyB'),
    cancelPressed: just.has('Escape'),
    slotSelected,
    wheelDelta: controller.wheelDelta,
    clicks: controller.clickQueue.splice(0, controller.clickQueue.length),
  };

  controller.justPressed.clear();
  controller.leftClicked = false;
  controller.rightClicked = false;
  controller.wheelDelta = 0;

  return intent;
}
