/**
 * Zero-asset procedural Web Audio synthesis for gathering impacts, melee strikes,
 * campfire crackles, craft/build chimes, and dynamic highland wind/rain ambience.
 */

import { clamp } from './random.js';

function ensureAudioContext(audio) {
  if (!audio || audio.unavailable) return null;
  if (!audio.ctx) {
    const AudioCtx =
      typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioCtx) {
      audio.unavailable = true;
      return null;
    }
    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = audio.muted ? 0 : 0.48;
      master.connect(ctx.destination);

      const sampleCount = Math.floor(ctx.sampleRate * 1.6);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < sampleCount; i++) {
        const white = ((i * 1664525 + 1013904223) >>> 0) / 2147483648 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = clamp((b0 + b1 + b2 + white * 0.18) * 1.4, -1, 1);
      }

      audio.ctx = ctx;
      audio.masterGain = master;
      audio.noiseBuffer = buffer;
    } catch {
      audio.unavailable = true;
      return null;
    }
  }
  return audio.ctx;
}

function playNoiseBurst(audio, freq, q, filterType, duration, volume, delay = 0) {
  const ctx = audio.ctx;
  if (!ctx || !audio.masterGain || !audio.noiseBuffer) return;
  const now = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = audio.noiseBuffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.masterGain);

  src.start(now, ((audio.pulseSeed = (audio.pulseSeed + 0.37) % 1.1)));
  src.stop(now + duration + 0.02);
}

function playTone(audio, type, startFreq, endFreq, duration, volume, delay = 0) {
  const ctx = audio.ctx;
  if (!ctx || !audio.masterGain) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(24, startFreq), now);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(audio.masterGain);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Creates a safe procedural Web Audio controller that unlocks cleanly on the
 * first pointer or keyboard interaction without external assets.
 */
export function createProceduralAudio() {
  const audio = {
    ctx: null,
    masterGain: null,
    noiseBuffer: null,
    ambienceSource: null,
    ambienceFilter: null,
    ambienceGain: null,
    muted: false,
    unlocked: false,
    unavailable: false,
    crackleCooldown: 0,
    thunderCooldown: 0,
    pulseSeed: 0.13,
    unlock: null,
    setMuted: null,
    toggleMute: null,
  };

  const unlock = () => {
    const ctx = ensureAudioContext(audio);
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    audio.unlocked = ctx.state === 'running' || true;
    return audio.unlocked;
  };

  const setMuted = (muted) => {
    audio.muted = Boolean(muted);
    if (audio.ctx && audio.masterGain) {
      audio.masterGain.gain.setTargetAtTime(audio.muted ? 0 : 0.48, audio.ctx.currentTime, 0.04);
    }
    return audio.muted;
  };

  const toggleMute = () => setMuted(!audio.muted);

  audio.unlock = unlock;
  audio.setMuted = setMuted;
  audio.toggleMute = toggleMute;

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const handleGesture = () => {
      unlock();
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
  }

  return audio;
}

/**
 * Synthesizes tactile gathering impacts tailored to pine, flint, berry/herb, or fish.
 */
export function playGatherImpact(audio, nodeKind = 'pine') {
  if (!audio || audio.muted || !audio.unlocked) return;
  const ctx = ensureAudioContext(audio);
  if (!ctx) return;

  if (nodeKind === 'flint') {
    playTone(audio, 'sine', 1520, 1280, 0.12, 0.14);
    playTone(audio, 'sine', 2410, 2120, 0.09, 0.09);
    playNoiseBurst(audio, 2800, 2.2, 'bandpass', 0.06, 0.16);
  } else if (nodeKind === 'bramble' || nodeKind === 'herb') {
    playNoiseBurst(audio, 2100, 1.4, 'bandpass', 0.13, 0.12);
    playTone(audio, 'triangle', 420, 290, 0.07, 0.06);
  } else if (nodeKind === 'fish') {
    playTone(audio, 'sine', 280, 590, 0.14, 0.15);
    playNoiseBurst(audio, 860, 1.2, 'lowpass', 0.18, 0.14);
  } else {
    // pine or resin_stump chop
    playTone(audio, 'triangle', 195, 62, 0.11, 0.22);
    playNoiseBurst(audio, 1080, 1.8, 'bandpass', 0.08, 0.16);
  }
}

/**
 * Synthesizes melee weapon impact and snare clamp transients.
 */
export function playWeaponHit(audio, weaponId = 'hatchet', isSpecial = false) {
  if (!audio || audio.muted || !audio.unlocked) return;
  const ctx = ensureAudioContext(audio);
  if (!ctx) return;

  if (isSpecial) {
    playTone(audio, 'sawtooth', 780, 290, 0.14, 0.12);
    playTone(audio, 'triangle', 140, 48, 0.18, 0.24);
    playNoiseBurst(audio, 1900, 2.5, 'bandpass', 0.1, 0.18);
    return;
  }

  if (weaponId === 'spear') {
    playNoiseBurst(audio, 2400, 1.6, 'highpass', 0.08, 0.14);
    playTone(audio, 'triangle', 170, 52, 0.13, 0.24);
  } else if (weaponId === 'torch') {
    playTone(audio, 'triangle', 150, 58, 0.1, 0.18);
    playNoiseBurst(audio, 3400, 1.3, 'highpass', 0.12, 0.15);
  } else {
    playTone(audio, 'triangle', 135, 44, 0.12, 0.24);
    playNoiseBurst(audio, 1250, 1.9, 'bandpass', 0.07, 0.15);
  }
}

/**
 * Triggers a warm hearth pop & crackle pulse when tending fire or idling beside a hearth.
 */
export function playCampfireCrackle(audio, intensity = 0.6) {
  if (!audio || audio.muted || !audio.unlocked) return;
  if ((audio.crackleCooldown || 0) > 0) return;
  const ctx = ensureAudioContext(audio);
  if (!ctx) return;

  audio.crackleCooldown = 0.22;
  const vol = clamp(intensity, 0.1, 1) * 0.14;
  playNoiseBurst(audio, 3200, 3.2, 'bandpass', 0.032, vol);
  playNoiseBurst(audio, 220, 0.9, 'lowpass', 0.16, vol * 0.75, 0.02);
}

/**
 * Plays a warm Dorian acoustic chord chime for crafting, cooking, or building.
 */
export function playCraftChime(audio, category = 'tool') {
  if (!audio || audio.muted || !audio.unlocked) return;
  const ctx = ensureAudioContext(audio);
  if (!ctx) return;

  const chords = {
    food: [392.0, 493.88, 587.33],
    ward: [329.63, 440.0, 659.25],
    build: [220.0, 293.66, 440.0],
    tool: [293.66, 440.0, 587.33],
  };
  const notes = chords[category] || chords.tool;
  notes.forEach((freq, idx) => {
    playTone(audio, 'sine', freq, freq, 0.28, 0.11, idx * 0.055);
    playTone(audio, 'triangle', freq * 2, freq * 2, 0.16, 0.03, idx * 0.055);
  });
}

/**
 * Smoothly updates continuous procedural wind/rain noise bed and thunder swells.
 */
export function updateWeatherAmbience(audio, dayState, dt = 1 / 60) {
  if (!audio) return;
  if (audio.crackleCooldown > 0) audio.crackleCooldown = Math.max(0, audio.crackleCooldown - dt);
  if (audio.thunderCooldown > 0) audio.thunderCooldown = Math.max(0, audio.thunderCooldown - dt);

  if (audio.muted || !audio.unlocked || audio.unavailable) return;
  const ctx = ensureAudioContext(audio);
  if (!ctx || !audio.noiseBuffer || !audio.masterGain) return;

  if (!audio.ambienceSource) {
    try {
      const src = ctx.createBufferSource();
      src.buffer = audio.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 380;
      filter.Q.value = 0.85;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.masterGain);
      src.start();

      audio.ambienceSource = src;
      audio.ambienceFilter = filter;
      audio.ambienceGain = gain;
    } catch {
      return;
    }
  }

  const weather = dayState?.weather || 'clear';
  const intensity = clamp(dayState?.weatherIntensity ?? 0.2, 0, 1);

  let targetFreq = 360;
  let targetGain = 0.022;
  if (weather === 'mist') {
    targetFreq = 460;
    targetGain = 0.038;
  } else if (weather === 'rain') {
    targetFreq = 1150;
    targetGain = 0.068 * Math.max(0.5, intensity);
  } else if (weather === 'storm') {
    targetFreq = 1480;
    targetGain = 0.095 * Math.max(0.65, intensity);
  }

  audio.ambienceFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.45);
  audio.ambienceGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.45);

  if ((dayState?.lightningFlash || 0) > 0.72 && audio.thunderCooldown <= 0) {
    audio.thunderCooldown = 4.5;
    playNoiseBurst(audio, 110, 0.7, 'lowpass', 1.1, 0.22, 0.08);
    playTone(audio, 'sine', 64, 34, 0.9, 0.14, 0.1);
  }
}
