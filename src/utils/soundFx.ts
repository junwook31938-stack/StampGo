// Pure Web Audio API procedural SFX engine for 《도장 찍고 출격!》
// Zero external audio assets; safe fallback if AudioContext is unavailable or blocked.

const STORAGE_KEY = 'stampgo-sfx-muted';

type MuteListener = (muted: boolean) => void;

const listeners = new Set<MuteListener>();
let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
const lastPlayed = new Map<string, number>();

function readInitialMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let mutedState = readInitialMuted();

export function isSfxMuted(): boolean {
  return mutedState;
}

export function setSfxMuted(muted: boolean): void {
  if (mutedState === muted) return;
  mutedState = muted;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // ignore storage failures
  }
  listeners.forEach((cb) => {
    try {
      cb(mutedState);
    } catch {
      // ignore listener errors
    }
  });
}

export function toggleSfxMuted(): boolean {
  const next = !mutedState;
  setSfxMuted(next);
  if (!next) {
    playWoodClack();
  }
  return next;
}

export function subscribeSfxMuted(cb: MuteListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getContext(): AudioContext | null {
  if (mutedState) return null;
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.45);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic-ish lightweight noise generation (UI audio only, never affects battle sim)
  let seed = 0x1234567;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function canPlay(key: string, cooldownMs: number): boolean {
  if (mutedState) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayed.get(key) ?? -Infinity;
  if (now - prev < cooldownMs) return false;
  lastPlayed.set(key, now);
  return true;
}

function safeRun(key: string, cooldownMs: number, fn: (ctx: AudioContext, now: number) => void): void {
  if (!canPlay(key, cooldownMs)) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    fn(ctx, ctx.currentTime);
  } catch {
    // never let audio errors break gameplay
  }
}

/** Heavy rubber-stamp thud ("쾅!") — dispatch, approve, buy, resolve */
export function playStampThud(): void {
  safeRun('stamp', 65, (ctx, now) => {
    // Low desk thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(168, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    // Crisp rubber pad impact burst
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.Q.setValueAtTime(1.4, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.05);
  });
}

/** Crisp parchment page-flip whoosh ("사각") — tab switches, selecting dossier/contract */
export function playPaperFlip(): void {
  safeRun('paper', 60, (ctx, now) => {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.095);
    filter.Q.setValueAtTime(1.8, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.125);
  });
}

/** Warm wooden standee clack ("탁!") — placing merc in slot, moving rooms, equipping weapon */
export function playWoodClack(): void {
  safeRun('wood', 45, (ctx, now) => {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(210, now + 0.045);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1180, now);
    osc2.frequency.exponentialRampToValueAtTime(640, now + 0.032);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.19, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.07);
    osc2.stop(now + 0.05);
  });
}

/** Battle strike / crit hit (rate-limited for large battles) */
export function playBattleHit(isCrit = false): void {
  safeRun(isCrit ? 'battle-crit' : 'battle-hit', isCrit ? 80 : 105, (ctx, now) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isCrit ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isCrit ? 360 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 95 : 70, now + (isCrit ? 0.09 : 0.055));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isCrit ? 2200 : 1100, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isCrit ? 0.17 : 0.1, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCrit ? 0.11 : 0.068));

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    if (isCrit) {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.07);
    }
  });
}

/** Battle weapon skill / special burst */
export function playBattleSkill(): void {
  safeRun('battle-skill', 230, (ctx, now) => {
    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t + 0.11);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  });
}

/** Battle clash / parry clang */
export function playBattleClash(): void {
  safeRun('battle-clash', 200, (ctx, now) => {
    [1460, 2180].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 0.14);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, now);
      bp.Q.setValueAtTime(4, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.1 : 0.08, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    });
  });
}

/** Paper rip & confetti flutter on unit KO */
export function playBattleConfetti(): void {
  safeRun('battle-confetti', 160, (ctx, now) => {
    [0, 0.038].forEach((offset, idx) => {
      const t = now + offset;
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(idx === 0 ? 2100 : 2900, t);
      bp.Q.setValueAtTime(2.2, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.075);
    });
  });
}

/** Bright tabletop victory fanfare */
export function playVictoryFanfare(): void {
  safeRun('victory', 500, (ctx, now) => {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const dur = idx === notes.length - 1 ? 0.34 : 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  });
}

/** Low somber defeat thud */
export function playDefeatThud(): void {
  safeRun('defeat', 500, (ctx, now) => {
    const notes = [293.66, 220.0];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + 0.24);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.17, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  });
}
