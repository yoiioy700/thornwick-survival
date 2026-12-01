/**
 * Deterministic pseudo-random generation, spatial coordinate hashing,
 * and scalar interpolation helpers used across simulation and rendering.
 */

function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 0x9e3779b9;
  }
  const text = String(seed ?? 'thornwick');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export function createRng(seed = 1) {
  let state = normalizeSeed(seed);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.next = next;
  next.range = (min, max) => min + (max - min) * next();
  next.int = (min, max) => Math.floor(min + (max - min + 1) * next());
  next.chance = (probability) => next() < probability;
  next.pick = (items) => (items.length > 0 ? items[Math.floor(next() * items.length)] : undefined);
  return next;
}

export function hashCoords(x, y, seed = 0) {
  let h = Math.imul(Math.floor(x) | 0, 374761393);
  h = (h + Math.imul(Math.floor(y) | 0, 668265263)) | 0;
  h = (h + Math.imul(normalizeSeed(seed) | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}
