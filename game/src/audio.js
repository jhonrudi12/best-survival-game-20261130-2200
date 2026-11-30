// Embervale — Survive the Ashen Vale | audio.js
// All sound is synthesized with the Web Audio API. No imports, no network,
// no audio files, no assets. Original sounds only. Two layers share one
// master gain: an SFX bus (one-shot effects) and a music bus (a quiet
// generative loop, scheduled ahead by a lookahead scheduler).
// Levels are modest — master ~0.35, music ~0.12 — so nothing clips.
// Every source is stopped and disconnected when done.

export const SFX_NAMES = [
  'chop', 'mine', 'pickup', 'craft', 'place', 'hit', 'hurt', 'eat',
  'drink', 'wolf', 'wisp', 'levelup', 'quest', 'fire', 'click',
  'death', 'day', 'night', 'build', 'error',
];
// Pentatonic / modal note sets, in Hz — a short scale plus a deterministic
// step pattern is all a generative loop needs.
const SCALES = {
  // C major pentatonic — bright, safe, daytime.
  day: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25],
  // A natural minor — sparse and low, for night.
  night: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  // Diminished-leaning set for danger stabs: tense, never resolving.
  danger: [233.08, 246.94, 311.13, 349.23, 466.16, 493.88],
  // C major, low octave — slow and gentle, for the title screen.
  title: [261.63, 329.63, 392.0, 523.25],
};
// Per-mood music settings. stepDur is the scheduler grid; scheduleStep()
// chooses everything else from the mood's scale.
const MOODS = {
  title: { stepDur: 0.46, padEvery: 8, pluckEvery: 4, pulse: false },
  day: { stepDur: 0.32, padEvery: 8, pluckEvery: 2, pulse: false },
  night: { stepDur: 0.5, padEvery: 8, pluckEvery: 6, pulse: false },
  danger: { stepDur: 0.19, padEvery: 4, pluckEvery: 4, pulse: true },
};

const PAD_ROOTS = {
  title: [130.81, 196.0, 164.81, 220.0],
  day: [130.81, 164.81, 196.0, 146.83],
  night: [110.0, 98.0, 123.47, 110.0],
  danger: [116.54, 110.0, 123.47, 116.54],
};
export function createAudio() {
  let ctx = null;
  let master = null;
  let musicBus = null;
  let sfxBus = null;
  let noiseBuf = null;

  let isMuted = false;
  let mood = 'title';
  let schedulerId = null;
  let nextTime = 0;
  let step = 0;
  let fadeTimer = null;

  // ---------------------------------------------------------------- helpers
  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  // Deterministic pick: the same step always yields the same note, so the
  // loop feels composed, not random, and never like a 4-note loop.
  function pick(scale, n) {
    return scale[(n * 7 + 3) % scale.length];
  }

  function pickRoot(n) {
    const roots = PAD_ROOTS[mood];
    return roots[(n * 5 + 1) % roots.length];
  }

  // One second of white noise, built once and reused for every percussive effect.
  function ensureNoise() {
    if (noiseBuf || !ctx) return;
    const len = ctx.sampleRate;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  // Tear a finished voice down: disconnect both nodes so nothing lingers.
  function finish(source, gain) {
    source.onended = () => {
      try { source.disconnect(); } catch (e) { /* already gone */ }
      try { gain.disconnect(); } catch (e) { /* already gone */ }
    };
  }

  // One oscillator tone with attack/decay envelope and optional pitch glide.
  // `when` is an absolute ctx time so music can schedule ahead.
  function blip(opts) {
    if (!ctx) return;
    const freq = opts.freq || 440;
    const freqEnd = opts.freqEnd || 0;
    const dur = opts.dur || 0.15;
    const type = opts.type || 'sine';
    const vol = opts.vol || 0.25;
    const when = opts.when || now();
    const bus = opts.bus || sfxBus;
    if (!bus) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), when + dur);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(vol, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(when);
    osc.stop(when + dur + 0.05);
    finish(osc, gain);
  }

  // A burst of filtered noise: the body of chops, hits, crackles and thuds.
  function noiseBurst(opts) {
    if (!ctx) return;
    const dur = opts.dur || 0.1;
    const vol = opts.vol || 0.3;
    const freq = opts.freq || 1200;
    const type = opts.filter || 'bandpass';
    const q = opts.q || 1;
    const when = opts.when || now();
    const bus = opts.bus || sfxBus;
    if (!bus) return;
    ensureNoise();

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(vol, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(when);
    src.stop(when + dur + 0.05);
    src.onended = () => {
      try { src.disconnect(); } catch (e) { /* already gone */ }
      try { filter.disconnect(); } catch (e) { /* already gone */ }
      try { gain.disconnect(); } catch (e) { /* already gone */ }
    };
  }

  // A plucked string (triangle, fast attack, natural decay) for melody notes.
  function pluck(freq, when, vol, dur) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(vol || 0.16, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + (dur || 0.5));
    osc.connect(gain);
    gain.connect(musicBus);
    osc.start(when);
    osc.stop(when + (dur || 0.5) + 0.05);
    finish(osc, gain);
  }

  // A slow pad note: two detuned sines swelling in and out — the harmonic bed.
  function padNote(freq, when, dur, vol, type) {
    if (!ctx || !musicBus) return;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc2.type = type || 'sine';
    osc.frequency.value = freq;
    osc2.frequency.value = freq * 1.003;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol || 0.07, when + dur * 0.3);
    gain.gain.linearRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(musicBus);
    osc.start(when);
    osc2.start(when);
    osc.stop(when + dur + 0.05);
    osc2.stop(when + dur + 0.05);
    osc.onended = () => {
      try { osc.disconnect(); } catch (e) { /* already gone */ }
      try { osc2.disconnect(); } catch (e) { /* already gone */ }
      try { gain.disconnect(); } catch (e) { /* already gone */ }
    };
  }

  // A short descending/ascending note run on the SFX bus.
  function arpeggio(notes, noteDur, type, vol, gap) {
    const t0 = now();
    notes.forEach((freq, i) => {
      blip({ freq, dur: noteDur, type, vol, when: t0 + i * (gap || noteDur * 0.9) });
    });
  }

  // ------------------------------------------------------------------- music
  // One scheduler step: pad on the long grid, plucks on the short grid,
  // and — danger only — a driving low pulse plus a dissonant stab.
  function scheduleStep(n, when) {
    const cfg = MOODS[mood];
    const scale = SCALES[mood];
    const grid = cfg.stepDur * cfg.padEvery;

    if (n % cfg.padEvery === 0) {
      const root = pickRoot(Math.floor(n / cfg.padEvery));
      padNote(root, when, grid * 1.2, mood === 'night' ? 0.09 : 0.07);
      padNote(root * 1.5, when, grid * 1.2, 0.04);
      if (mood === 'night') padNote(root * 0.5, when, grid * 1.2, 0.08, 'triangle');
    }

    if (n % cfg.pluckEvery === 0) {
      const note = pick(scale, n);
      const octave = n % (cfg.pluckEvery * 4) === 0 ? 2 : 1;
      pluck(note * octave, when, mood === 'danger' ? 0.1 : 0.15, 0.6);
      // Daytime gets a quiet harmony a third above, every other pluck.
      if (mood === 'day' && n % (cfg.pluckEvery * 2) === 0) {
        pluck(note * 1.25, when + 0.02, 0.07, 0.45);
      }
    }

    if (cfg.pulse) {
      // Danger pulse: a short low thump on every step, like a heartbeat.
      blip({ freq: 98, freqEnd: 55, dur: 0.12, type: 'sine', vol: 0.22, when, bus: musicBus });
      if (n % cfg.pluckEvery === 0) {
        // Dissonant stab: two close minor-second notes, short and sharp.
        blip({ freq: pick(SCALES.danger, n), dur: 0.16, type: 'sawtooth', vol: 0.05, when, bus: musicBus });
        blip({ freq: pick(SCALES.danger, n) * 1.06, dur: 0.16, type: 'sawtooth', vol: 0.05, when, bus: musicBus });
      }
    }

    // Night gets one very low, very slow breath note per pad cycle.
    if (mood === 'night' && n % cfg.padEvery === 0) {
      blip({ freq: 55, dur: grid, type: 'sine', vol: 0.08, when, bus: musicBus });
    }
  }

  // Lookahead scheduler: every 80 ms, schedule every step in the next 0.35 s.
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const horizon = ctx.currentTime + 0.35;
    while (nextTime < horizon) {
      scheduleStep(step, nextTime);
      step += 1;
      nextTime += MOODS[mood].stepDur;
    }
  }

  function startScheduler() {
    if (schedulerId !== null || !ctx) return;
    nextTime = ctx.currentTime + 0.08;
    step = 0;
    schedulerId = setInterval(tick, 80);
  }

  // --------------------------------------------------------------------- sfx

  const SFX = {
    chop() {
      noiseBurst({ dur: 0.09, vol: 0.35, freq: 900, filter: 'bandpass', q: 1.2 });
      blip({ freq: 170, freqEnd: 70, dur: 0.1, type: 'triangle', vol: 0.3 });
    },
    mine() {
      blip({ freq: 1250, freqEnd: 900, dur: 0.12, type: 'square', vol: 0.12 });
      noiseBurst({ dur: 0.05, vol: 0.25, freq: 3200, filter: 'highpass' });
      blip({ freq: 620, freqEnd: 480, dur: 0.08, type: 'triangle', vol: 0.14 });
    },
    pickup() {
      blip({ freq: 660, dur: 0.09, type: 'sine', vol: 0.25 });
      blip({ freq: 880, dur: 0.14, type: 'sine', vol: 0.25, when: now() + 0.07 });
    },
    craft() {
      arpeggio([523.25, 659.25, 783.99], 0.12, 'triangle', 0.2, 0.09);
    },
    place() {
      blip({ freq: 220, freqEnd: 110, dur: 0.1, type: 'triangle', vol: 0.3 });
      noiseBurst({ dur: 0.04, vol: 0.18, freq: 2000, filter: 'highpass' });
    },
    hit() {
      noiseBurst({ dur: 0.12, vol: 0.35, freq: 500, filter: 'lowpass' });
      blip({ freq: 150, freqEnd: 60, dur: 0.14, type: 'square', vol: 0.2 });
    },
    hurt() {
      blip({ freq: 320, freqEnd: 110, dur: 0.28, type: 'sawtooth', vol: 0.18 });
      noiseBurst({ dur: 0.18, vol: 0.2, freq: 700, filter: 'bandpass', q: 0.8 });
    },
    eat() {
      noiseBurst({ dur: 0.07, vol: 0.3, freq: 600, filter: 'lowpass' });
      noiseBurst({ dur: 0.07, vol: 0.3, freq: 500, filter: 'lowpass', when: now() + 0.12 });
    },
    drink() {
      blip({ freq: 420, freqEnd: 240, dur: 0.12, type: 'sine', vol: 0.25 });
      blip({ freq: 380, freqEnd: 200, dur: 0.12, type: 'sine', vol: 0.25, when: now() + 0.14 });
    },
    wolf() {
      // A howl: glide up, held peak, then fall, with a soft second voice above.
      const t0 = now();
      blip({ freq: 420, freqEnd: 780, dur: 0.5, type: 'sawtooth', vol: 0.07, when: t0 });
      blip({ freq: 780, freqEnd: 520, dur: 0.45, type: 'sawtooth', vol: 0.07, when: t0 + 0.48 });
      blip({ freq: 630, freqEnd: 1170, dur: 0.5, type: 'sine', vol: 0.05, when: t0 });
    },
    wisp() {
      blip({ freq: 1150, freqEnd: 1900, dur: 0.4, type: 'sine', vol: 0.12 });
      blip({ freq: 1720, freqEnd: 2300, dur: 0.35, type: 'sine', vol: 0.07, when: now() + 0.08 });
      noiseBurst({ dur: 0.35, vol: 0.06, freq: 4500, filter: 'highpass' });
    },
    levelup() {
      arpeggio([523.25, 659.25, 783.99, 1046.5], 0.16, 'triangle', 0.22, 0.1);
      blip({ freq: 2093, dur: 0.3, type: 'sine', vol: 0.08, when: now() + 0.42 });
    },
    quest() {
      blip({ freq: 880, dur: 0.18, type: 'sine', vol: 0.22 });
      blip({ freq: 1318.5, dur: 0.28, type: 'sine', vol: 0.2, when: now() + 0.12 });
      noiseBurst({ dur: 0.2, vol: 0.05, freq: 6000, filter: 'highpass', when: now() + 0.12 });
    },
    fire() {
      // Campfire crackle: three staggered pops over a low warm rumble.
      const t0 = now();
      noiseBurst({ dur: 0.05, vol: 0.28, freq: 1800, filter: 'bandpass', q: 2, when: t0 });
      noiseBurst({ dur: 0.04, vol: 0.2, freq: 2400, filter: 'bandpass', q: 2, when: t0 + 0.09 });
      noiseBurst({ dur: 0.06, vol: 0.24, freq: 1400, filter: 'bandpass', q: 2, when: t0 + 0.2 });
      blip({ freq: 90, freqEnd: 60, dur: 0.35, type: 'sine', vol: 0.14, when: t0 });
    },
    click() {
      blip({ freq: 1050, dur: 0.035, type: 'sine', vol: 0.18 });
    },
    death() {
      arpeggio([392.0, 311.13, 261.63, 196.0], 0.3, 'triangle', 0.2, 0.22);
      blip({ freq: 65, dur: 1.1, type: 'sine', vol: 0.2, when: now() + 0.1 });
    },
    day() {
      // Sunrise: a bright major run plus one bird-like chirp.
      arpeggio([523.25, 659.25, 783.99, 1046.5], 0.14, 'sine', 0.2, 0.1);
      blip({ freq: 2100, freqEnd: 2800, dur: 0.12, type: 'sine', vol: 0.08, when: now() + 0.45 });
      blip({ freq: 2800, freqEnd: 2100, dur: 0.1, type: 'sine', vol: 0.06, when: now() + 0.58 });
    },
    night() {
      // Nightfall: a low drone plus two soft owl hoots.
      padNote(110.0, now(), 1.4, 0.09);
      blip({ freq: 340, freqEnd: 300, dur: 0.16, type: 'sine', vol: 0.16, when: now() + 0.15 });
      blip({ freq: 340, freqEnd: 300, dur: 0.2, type: 'sine', vol: 0.14, when: now() + 0.45 });
    },
    build() {
      const t0 = now();
      for (let i = 0; i < 3; i++) {
        noiseBurst({ dur: 0.05, vol: 0.28, freq: 1500, filter: 'bandpass', q: 1.5, when: t0 + i * 0.13 });
        blip({ freq: 200, freqEnd: 120, dur: 0.07, type: 'triangle', vol: 0.22, when: t0 + i * 0.13 });
      }
      blip({ freq: 130, freqEnd: 70, dur: 0.18, type: 'triangle', vol: 0.25, when: t0 + 0.42 });
    },
    error() {
      blip({ freq: 140, dur: 0.14, type: 'sawtooth', vol: 0.16 });
      blip({ freq: 140, dur: 0.2, type: 'sawtooth', vol: 0.16, when: now() + 0.17 });
    },
  };

  // -------------------------------------------------------------------- api

  function init() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = isMuted ? 0 : 0.35;
        master.connect(ctx.destination);
        musicBus = ctx.createGain();
        musicBus.gain.value = 0.12;
        musicBus.connect(master);
        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.8;
        sfxBus.connect(master);
        ensureNoise();
      }
      // Safe before any gesture: a suspended context stays suspended until resume() succeeds.
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      startScheduler();
    } catch (e) {
      // Audio unavailable (no Web Audio, blocked, headless): stay silent.
      ctx = null;
    }
  }

  function sfx(name) {
    if (!ctx || !SFX[name]) return;
    if (ctx.state === 'suspended') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    try {
      SFX[name]();
    } catch (e) {
      // One bad effect must never break the game loop.
    }
  }

  function setMood(next) {
    if (!MOODS[next]) return;
    mood = next;
    if (!ctx || !musicBus) return;
    // Crossfade: dip the music bus, let the new mood take over, then bring it back up.
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    const t = ctx.currentTime;
    try {
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setTargetAtTime(0.02, t, 0.08);
      fadeTimer = setTimeout(() => {
        if (!ctx || !musicBus) return;
        musicBus.gain.setTargetAtTime(0.12, ctx.currentTime, 0.25);
      }, 350);
    } catch (e) { /* gain automation is best-effort */ }
  }

  function setMuted(m) {
    isMuted = !!m;
    if (!ctx || !master) return;
    try {
      master.gain.setTargetAtTime(isMuted ? 0 : 0.35, ctx.currentTime, 0.02);
    } catch (e) { /* gain automation is best-effort */ }
  }

  function toggleMute() {
    setMuted(!isMuted);
    return isMuted;
  }

  return {
    init,
    sfx,
    setMood,
    toggleMute,
    setMuted,
    get muted() {
      return isMuted;
    },
  };
}
