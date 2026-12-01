/**
 * 8-slot survival inventory management, stack operations, hotbar selection,
 * and consumable restoration (berries, yarrow herbs, perch, stew, salve).
 */

import { GAME_CONFIG, ITEMS } from './config.js';

function pushInventoryFloat(state, x, y, text, color, scale = 1) {
  if (!state || !Array.isArray(state.floatTexts)) return;
  state.floatTexts.push({
    x,
    y,
    vy: -36,
    text,
    color,
    life: 1.05,
    maxLife: 1.05,
    scale,
  });
}

function emitInventoryBurst(state, x, y, color, count = 8) {
  if (!state || !Array.isArray(state.particles)) return;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count;
    const speed = 42 + (i % 3) * 18;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 12,
      size: 3 + (i % 2),
      color,
      alpha: 0.9,
      life: 0.48,
      maxLife: 0.48,
      kind: 'spark',
    });
  }
}

export function createInventory(initialItems = []) {
  const slots = new Array(GAME_CONFIG.maxInventorySlots).fill(null);
  const inventory = { slots };
  if (Array.isArray(initialItems)) {
    for (const entry of initialItems) {
      if (entry && entry.id && entry.count > 0) {
        addGatheredItem(inventory, entry.id, entry.count);
      }
    }
  }
  return inventory;
}

export function countInventoryItem(inventory, itemId) {
  if (!inventory || !Array.isArray(inventory.slots) || !itemId) return 0;
  let total = 0;
  for (const slot of inventory.slots) {
    if (slot && slot.id === itemId && slot.count > 0) {
      total += slot.count;
    }
  }
  return total;
}

export function canFitInventoryItem(inventory, itemId, count = 1) {
  const itemDef = ITEMS[itemId];
  if (!inventory || !Array.isArray(inventory.slots) || !itemDef || count <= 0) return false;
  let remaining = count;
  for (const slot of inventory.slots) {
    if (slot && slot.id === itemId) {
      const space = Math.max(0, itemDef.maxStack - slot.count);
      remaining -= space;
    } else if (!slot) {
      remaining -= itemDef.maxStack;
    }
    if (remaining <= 0) return true;
  }
  return false;
}

export function addGatheredItem(inventory, itemId, count = 1) {
  const itemDef = ITEMS[itemId];
  if (!inventory || !Array.isArray(inventory.slots) || !itemDef || count <= 0) {
    return { added: 0, overflow: Math.max(0, count || 0), slotIndex: -1 };
  }

  let remaining = count;
  let firstSlot = -1;

  for (let i = 0; i < inventory.slots.length && remaining > 0; i++) {
    const slot = inventory.slots[i];
    if (slot && slot.id === itemId && slot.count < itemDef.maxStack) {
      const add = Math.min(remaining, itemDef.maxStack - slot.count);
      slot.count += add;
      remaining -= add;
      if (firstSlot === -1) firstSlot = i;
    }
  }

  for (let i = 0; i < inventory.slots.length && remaining > 0; i++) {
    if (!inventory.slots[i]) {
      const add = Math.min(remaining, itemDef.maxStack);
      inventory.slots[i] = { id: itemId, count: add };
      remaining -= add;
      if (firstSlot === -1) firstSlot = i;
    }
  }

  return {
    added: count - remaining,
    overflow: remaining,
    slotIndex: firstSlot,
  };
}

export function spendResourceStack(inventory, itemId, count = 1) {
  if (!inventory || !Array.isArray(inventory.slots) || count <= 0) return false;
  if (countInventoryItem(inventory, itemId) < count) return false;

  let remaining = count;
  for (let i = inventory.slots.length - 1; i >= 0 && remaining > 0; i--) {
    const slot = inventory.slots[i];
    if (slot && slot.id === itemId) {
      const take = Math.min(remaining, slot.count);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) {
        inventory.slots[i] = null;
      }
    }
  }
  return true;
}

export function selectHotbarSlot(state, slotIndex) {
  if (!state || !state.player || !state.inventory) return null;
  const maxSlots = state.inventory.slots.length;
  const clamped = Math.max(0, Math.min(maxSlots - 1, Math.floor(slotIndex)));
  state.player.equippedSlot = clamped;
  state.player.buildBlueprintId = null;
  return state.inventory.slots[clamped] || null;
}

export function consumeEdibleOrSalve(state, slotIndex = null) {
  if (!state || !state.player || !state.inventory) {
    return { consumed: false, itemId: null, reason: 'invalid_state' };
  }

  const targetSlot =
    slotIndex !== null && slotIndex !== undefined
      ? slotIndex
      : state.player.equippedSlot;
  const slot = state.inventory.slots[targetSlot];
  if (!slot) {
    return { consumed: false, itemId: null, reason: 'empty_slot' };
  }

  const itemDef = ITEMS[slot.id];
  if (!itemDef || itemDef.kind !== 'consumable') {
    return { consumed: false, itemId: slot.id, reason: 'not_consumable' };
  }

  const player = state.player;
  const needHp = player.hp < player.maxHp && itemDef.healHp > 0;
  const needHunger = player.hunger < player.maxHunger && itemDef.restoreHunger > 0;
  const needWarmth = player.warmth < player.maxWarmth && itemDef.restoreWarmth > 0;
  if (!needHp && !needHunger && !needWarmth) {
    return { consumed: false, itemId: slot.id, reason: 'already_full' };
  }

  slot.count -= 1;
  if (slot.count <= 0) {
    state.inventory.slots[targetSlot] = null;
  }

  const prevHp = player.hp;
  const prevHunger = player.hunger;
  const prevWarmth = player.warmth;

  player.hp = Math.min(player.maxHp, player.hp + itemDef.healHp);
  player.hunger = Math.min(player.maxHunger, player.hunger + itemDef.restoreHunger);
  player.warmth = Math.min(player.maxWarmth, player.warmth + itemDef.restoreWarmth);

  const gainedHp = Math.round(player.hp - prevHp);
  const gainedHunger = Math.round(player.hunger - prevHunger);
  const gainedWarmth = Math.round(player.warmth - prevWarmth);

  if (gainedHp > 0) {
    pushInventoryFloat(state, player.x, player.y - 34, `+${gainedHp} HP`, '#78d694', 1.05);
  }
  if (gainedHunger > 0) {
    pushInventoryFloat(
      state,
      player.x + (gainedHp > 0 ? 18 : 0),
      player.y - (gainedHp > 0 ? 52 : 34),
      `+${gainedHunger} HUNGER`,
      '#f2b652',
      1.0,
    );
  }
  if (gainedWarmth > 0 && gainedHp === 0) {
    pushInventoryFloat(state, player.x, player.y - 46, `+${gainedWarmth} WARMTH`, '#ff944d', 0.95);
  }

  emitInventoryBurst(state, player.x, player.y - 14, itemDef.color, 9);

  return {
    consumed: true,
    itemId: itemDef.id,
    effects: { hp: gainedHp, hunger: gainedHunger, warmth: gainedWarmth },
  };
}
