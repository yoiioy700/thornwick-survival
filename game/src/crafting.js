/**
 * Crafting recipe validation, survival item forging with inventory slot accounting,
 * and resource trade-off evaluation across timber, flint, resin, and herbs.
 */

import { CRAFT_RECIPES, ITEMS } from './config.js';
import { evaluateLightExposure } from './dayCycle.js';
import {
  addGatheredItem,
  canFitInventoryItem,
  countInventoryItem,
  createInventory,
  spendResourceStack,
} from './inventory.js';

function resolveRecipe(recipeOrId) {
  if (!recipeOrId) return null;
  if (typeof recipeOrId === 'string') {
    return CRAFT_RECIPES.find((r) => r.id === recipeOrId || r.outputId === recipeOrId) || null;
  }
  return recipeOrId;
}

function isNearLitHearth(state) {
  if (!state || !state.player) return false;
  const light = evaluateLightExposure(state, state.player.x, state.player.y);
  return Boolean(light.nearLitHearth);
}

function canFitAfterSpending(inventory, recipe) {
  const clone = createInventory();
  clone.slots = inventory.slots.map((slot) => (slot ? { ...slot } : null));
  for (const [itemId, need] of Object.entries(recipe.ingredients || {})) {
    if (!spendResourceStack(clone, itemId, need)) return false;
  }
  return canFitInventoryItem(clone, recipe.outputId, recipe.outputCount || 1);
}

export function canAffordRecipe(state, recipeOrId) {
  const recipe = resolveRecipe(recipeOrId);
  if (!state || !state.inventory || !recipe) return false;

  if (recipe.requiresLitHearth && !isNearLitHearth(state)) {
    return false;
  }

  for (const [itemId, need] of Object.entries(recipe.ingredients || {})) {
    if (countInventoryItem(state.inventory, itemId) < need) {
      return false;
    }
  }
  return true;
}

export function craftSurvivalItem(state, recipeOrId) {
  const recipe = resolveRecipe(recipeOrId);
  if (!state || !state.inventory || !state.player || !recipe) {
    return { ok: false, reason: 'invalid_recipe' };
  }

  const nearHearth = isNearLitHearth(state);
  if (recipe.requiresLitHearth && !nearHearth) {
    return { ok: false, reason: 'requires_lit_hearth', recipe };
  }

  for (const [itemId, need] of Object.entries(recipe.ingredients || {})) {
    if (countInventoryItem(state.inventory, itemId) < need) {
      return { ok: false, reason: 'missing_ingredients', missingItem: itemId, recipe };
    }
  }

  if (!canFitAfterSpending(state.inventory, recipe)) {
    return { ok: false, reason: 'inventory_full', recipe };
  }

  for (const [itemId, need] of Object.entries(recipe.ingredients || {})) {
    spendResourceStack(state.inventory, itemId, need);
  }

  const outCount = recipe.outputCount || 1;
  const added = addGatheredItem(state.inventory, recipe.outputId, outCount);
  state.player.craftedCount = (state.player.craftedCount || 0) + 1;

  const outItem = ITEMS[recipe.outputId];
  if (Array.isArray(state.floatTexts)) {
    state.floatTexts.push({
      x: state.player.x,
      y: state.player.y - 42,
      vy: -38,
      text: `+${added.added} ${(outItem?.shortName || recipe.name).toUpperCase()}`,
      color: '#ffdf78',
      life: 1.2,
      maxLife: 1.2,
      scale: 1.08,
    });
  }

  if (Array.isArray(state.particles)) {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      const spd = 45 + (i % 3) * 20;
      state.particles.push({
        x: state.player.x,
        y: state.player.y - 12,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 3.5,
        color: outItem?.color || '#ffdf78',
        alpha: 0.95,
        life: 0.55,
        maxLife: 0.55,
        kind: 'spark',
      });
    }
  }

  return {
    ok: true,
    recipe,
    itemId: recipe.outputId,
    count: added.added,
    slotIndex: added.slotIndex,
  };
}

export function getAvailableRecipes(state) {
  const nearHearth = isNearLitHearth(state);
  return CRAFT_RECIPES.map((recipe) => {
    const ingredientStatus = Object.entries(recipe.ingredients || {}).map(([id, need]) => {
      const have = countInventoryItem(state?.inventory, id);
      return {
        id,
        name: ITEMS[id]?.shortName || id,
        have,
        need,
        met: have >= need,
      };
    });
    const hasIngredients = ingredientStatus.every((entry) => entry.met);
    const hearthMet = !recipe.requiresLitHearth || nearHearth;
    const canCraft = hasIngredients && hearthMet && Boolean(state?.inventory && canFitAfterSpending(state.inventory, recipe));

    return {
      ...recipe,
      outputItem: ITEMS[recipe.outputId] || null,
      ingredientStatus,
      hasIngredients,
      nearLitHearth: nearHearth,
      hearthMet,
      canCraft,
    };
  });
}

export function evaluateResourceTradeoffs(state) {
  const inv = state?.inventory;
  const timber = countInventoryItem(inv, 'timber');
  const flint = countInventoryItem(inv, 'flint');
  const resin = countInventoryItem(inv, 'resin');
  const herb = countInventoryItem(inv, 'herb');
  const nearHearth = isNearLitHearth(state);

  const hearths = (state?.structures || []).filter((s) => s.type === 'hearth' && s.hp > 0);
  const lowestFuel = hearths.length > 0 ? Math.min(...hearths.map((h) => h.fuel || 0)) : 0;

  let urgentNeed = 'Gather Timber & Flint before dusk';
  if ((state?.player?.warmth ?? 100) < 38 || lowestFuel < 22) {
    urgentNeed = 'Stoke Hearth or light Torch before chill sets in';
  } else if ((state?.player?.hp ?? 100) < 48 && herb >= 2) {
    urgentNeed = 'Brew Yarrow Salve (+42 HP) from Herbs + Resin';
  } else if (state?.day?.phase === 'dusk' || state?.day?.phase === 'night') {
    urgentNeed = 'Spend Timber/Resin on Lanterns, Snares, or Spear';
  }

  return {
    urgentNeed,
    nearLitHearth: nearHearth,
    counts: { timber, flint, resin, herb },
    decisions: [
      {
        resource: 'Timber',
        have: timber,
        options: ['Stoke Hearth (+30 Fuel)', 'Build Palisade (3)', 'Craft Pitch Torch (2)'],
      },
      {
        resource: 'Flint + Resin',
        have: Math.min(flint, resin),
        options: ['Craft Resin Spear (2F+1R)', 'Build Lantern Post (1F+2R)'],
      },
      {
        resource: 'Yarrow Herb',
        have: herb,
        options: ['Chew Raw (+12 HP)', 'Yarrow Salve (+42 HP)', 'Hearth Stew (+48 Hunger)'],
      },
    ],
  };
}
