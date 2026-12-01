/**
 * Day-night cycle, coastal highland weather progression, storm lightning,
 * firelight exposure queries, and nocturnal danger scaling.
 */

import { GAME_CONFIG, STRUCTURE_BLUEPRINTS } from './config.js';
import { clamp, createRng, dist, lerp } from './random.js';

const WEATHER_ORDER = ['clear', 'mist', 'rain', 'storm'];

function computePhaseFromTime(timeOfDay) {
  if (timeOfDay < 0.14) return 'dawn';
  if (timeOfDay < 0.62) return 'day';
  if (timeOfDay < 0.76) return 'dusk';
  return 'night';
}

function computeDarknessFromTime(timeOfDay, weather) {
  let darkness = 0.03;
  if (timeOfDay < 0.14) {
    const t = timeOfDay / 0.14;
    darkness = lerp(0.56, 0.04, t);
  } else if (timeOfDay < 0.62) {
    darkness = 0.03;
  } else if (timeOfDay < 0.76) {
    const t = (timeOfDay - 0.62) / 0.14;
    darkness = lerp(0.04, 0.54, t);
  } else {
    const t = (timeOfDay - 0.76) / 0.24;
    const midnightCurve = Math.sin(t * Math.PI);
    darkness = lerp(0.54, 0.78, 0.35 + 0.65 * midnightCurve);
  }

  if (weather === 'mist') darkness += 0.05;
  if (weather === 'rain') darkness += 0.07;
  if (weather === 'storm') darkness += 0.11;

  return clamp(darkness, 0, 0.84);
}

function computeWeatherTargetIntensity(weather) {
  if (weather === 'mist') return 0.58;
  if (weather === 'rain') return 0.74;
  if (weather === 'storm') return 0.96;
  return 0.08;
}

export function createDayWeatherState(seed = 1) {
  const rng = createRng((seed >>> 0) + 17);
  const timeOfDay = 0.24;
  return {
    number: 1,
    timeOfDay,
    phase: computePhaseFromTime(timeOfDay),
    ambientDarkness: computeDarknessFromTime(timeOfDay, 'clear'),
    temperature: 17,
    weather: 'clear',
    weatherIntensity: 0.08,
    lightningFlash: 0,
    weatherTimer: Math.round(rng.range(36, 54)),
    lightningCooldown: 8,
  };
}

export function shiftWeatherPhase(state, forcedWeather = null) {
  if (!state || !state.day) return 'clear';
  const day = state.day;

  if (forcedWeather && WEATHER_ORDER.includes(forcedWeather)) {
    day.weather = forcedWeather;
    day.weatherIntensity = computeWeatherTargetIntensity(forcedWeather);
    day.weatherTimer = 42;
    return day.weather;
  }

  const rng = createRng((state.seed || 1) + (state.tick || 0) * 31 + day.number * 97);
  const roll = rng();
  let nextWeather = 'clear';

  if (day.phase === 'dawn') {
    nextWeather = roll < 0.58 ? 'mist' : roll < 0.85 ? 'clear' : 'rain';
  } else if (day.phase === 'day') {
    nextWeather = roll < 0.66 ? 'clear' : roll < 0.86 ? 'mist' : 'rain';
  } else if (day.phase === 'dusk') {
    nextWeather = roll < 0.42 ? 'mist' : roll < 0.72 ? 'clear' : roll < 0.9 ? 'rain' : 'storm';
  } else {
    if (day.number >= 2) {
      nextWeather = roll < 0.34 ? 'storm' : roll < 0.68 ? 'rain' : roll < 0.88 ? 'mist' : 'clear';
    } else {
      nextWeather = roll < 0.46 ? 'mist' : roll < 0.76 ? 'rain' : roll < 0.9 ? 'clear' : 'storm';
    }
  }

  day.weather = nextWeather;
  day.weatherTimer = Math.round(rng.range(34, 56));
  return day.weather;
}

export function advanceDayNightClock(state, dt = 1 / 60) {
  if (!state || !state.day) return state?.day;
  const day = state.day;
  const duration = GAME_CONFIG.dayDurationSec || 150;
  const prevPhase = day.phase;

  day.timeOfDay += dt / duration;
  if (day.timeOfDay >= 1) {
    day.timeOfDay -= Math.floor(day.timeOfDay);
    day.number += 1;
    if (Array.isArray(state.notifications)) {
      state.notifications.push({
        text: `Day ${day.number} breaks across Thornwick.`,
        color: '#f2ca7e',
        ttl: 4.5,
      });
    }
  }

  day.phase = computePhaseFromTime(day.timeOfDay);

  if (prevPhase !== day.phase && day.phase === 'night' && Array.isArray(state.notifications)) {
    state.notifications.push({
      text: 'Nightfall gathers. Keep Hearth & Lanterns lit!',
      color: '#ff9a52',
      ttl: 4.5,
    });
  }

  day.weatherTimer = (day.weatherTimer ?? 40) - dt;
  if (day.weatherTimer <= 0 || prevPhase !== day.phase) {
    shiftWeatherPhase(state);
  }

  const targetIntensity = computeWeatherTargetIntensity(day.weather);
  day.weatherIntensity = lerp(day.weatherIntensity ?? targetIntensity, targetIntensity, clamp(dt * 0.8, 0, 1));
  day.ambientDarkness = computeDarknessFromTime(day.timeOfDay, day.weather);

  if (day.lightningFlash > 0) {
    day.lightningFlash = Math.max(0, day.lightningFlash - dt * 2.8);
  }
  if (day.weather === 'storm') {
    day.lightningCooldown = (day.lightningCooldown ?? 6) - dt;
    if (day.lightningCooldown <= 0) {
      const rng = createRng((state.seed || 1) + (state.tick || 0) * 13);
      day.lightningFlash = 0.88;
      day.lightningCooldown = rng.range(5.5, 11.5);
    }
  }

  const baseTemp =
    day.phase === 'day' ? 17 : day.phase === 'dawn' ? 11 : day.phase === 'dusk' ? 10 : 4;
  const weatherChill =
    day.weather === 'storm' ? -6 : day.weather === 'rain' ? -3.5 : day.weather === 'mist' ? -2 : 0;
  day.temperature = Math.round(baseTemp + weatherChill);

  return day;
}

export function evaluateLightExposure(state, x, y) {
  let lightLevel = 1 - (state?.day?.ambientDarkness ?? 0);
  let warmthBonus = 0;
  let nearestFireDist = Infinity;
  let nearLitHearth = false;
  let nearestLightSource = null;

  const structures = state?.structures || [];
  for (const structure of structures) {
    if (!structure || structure.hp <= 0) continue;
    const bp = STRUCTURE_BLUEPRINTS[structure.type];
    if (!bp || bp.lightRadius <= 0) continue;

    if (structure.type === 'hearth' && (structure.fuel || 0) <= 0) continue;
    if (structure.type === 'lantern_post' && (structure.fuel ?? 1) <= 0) continue;

    const d = dist(x, y, structure.x, structure.y);
    if (d < nearestFireDist) {
      nearestFireDist = d;
      nearestLightSource = structure;
    }

    if (d <= bp.lightRadius) {
      const falloff = 1 - d / bp.lightRadius;
      const strength = structure.type === 'hearth' ? 1.0 : structure.type === 'lantern_post' ? 0.82 : 0.32;
      lightLevel = Math.max(lightLevel, falloff * strength);
      if (structure.type === 'hearth') {
        warmthBonus = Math.max(warmthBonus, falloff);
        if (d <= 155) nearLitHearth = true;
      } else if (structure.type === 'lantern_post') {
        warmthBonus = Math.max(warmthBonus, falloff * 0.5);
      }
    }
  }

  const player = state?.player;
  if (player && (player.torchFuel || 0) > 0) {
    const torchDist = dist(x, y, player.x, player.y);
    const torchRadius = 165;
    if (torchDist < nearestFireDist) {
      nearestFireDist = torchDist;
    }
    if (torchDist <= torchRadius) {
      const falloff = 1 - torchDist / torchRadius;
      lightLevel = Math.max(lightLevel, falloff * 0.78);
      warmthBonus = Math.max(warmthBonus, falloff * 0.55);
    }
  }

  return {
    lightLevel: clamp(lightLevel, 0, 1),
    warmthBonus: clamp(warmthBonus, 0, 1),
    nearestFireDist,
    nearLitHearth,
    inFirelight: warmthBonus > 0.16,
    nearestLightSource,
  };
}

export function getNightDangerMultiplier(state) {
  const day = state?.day;
  if (!day) return 1;

  let base = 1.0;
  if (day.phase === 'dawn') base = 1.1;
  else if (day.phase === 'dusk') base = 1.32;
  else if (day.phase === 'night') base = 1.72;

  if (day.weather === 'mist') base += 0.15;
  else if (day.weather === 'rain') base += 0.22;
  else if (day.weather === 'storm') base += 0.42;

  const dayScale = 1 + Math.max(0, (day.number || 1) - 1) * 0.14;
  return Number((base * dayScale).toFixed(2));
}
