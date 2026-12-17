// Lumen Vale - synthesised audio engine (Web Audio API only, no audio files).
// ES module. Usage:
//   import { Sound } from './audio.js';
//   button.addEventListener('pointerup', () => Sound.init());   // must be inside a user gesture (iOS)
//   Sound.music('field'); Sound.ambience({ wind:.5, birds:.8 }); Sound.sfx('jump'); Sound.step('grass', .7);
// Testing: Sound.init(new OfflineAudioContext(2, sr*secs, sr)); ...; Sound._pump(secs); ctx.startRendering().
//
// Graph:  [music modes] -> musicVol --+--> master -> compressor -> out -> destination
//         [sfx]  -> sfxVol -----------+          ^
//         [magic sfx] -> magic -> sfxVol         |
//         [ambience beds/events] -> ambVol ------+
//         every *Vol also feeds a send -> one shared ConvolverNode (generated IR) -> master

const R = Math.random;
const rr = (a, b) => a + R() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const LOOKAHEAD = 0.35;   // s of audio scheduled ahead of currentTime
const TICK_MS = 90;       // scheduler period
const MAX = { music: 18, sfx: 14, step: 4, amb: 8 };

// user-facing volume settings survive re-init
const settings = { master: 0.9, music: 0.6, sfx: 0.85, muted: false };
const ambTarget = { wind: 0, birds: 0, water: 0, night: 0, cave: 0 };
let pendingMode = 'none';
let S = null; // engine state (built in init)

// ---------------------------------------------------------------- graph build
function makeNoise(ctx, secs, brown) {
  const len = Math.floor(ctx.sampleRate * secs);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = R() * 2 - 1;
    if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w * 0.7;
  }
  // short crossfade at loop point to avoid a click
  const fade = Math.min(2048, len >> 3);
  for (let i = 0; i < fade; i++) { const k = i / fade; d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k; }
  return buf;
}

function makeImpulse(ctx, secs) {
  const sr = ctx.sampleRate, len = Math.floor(sr * secs), pre = Math.floor(sr * 0.018);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const c = 0.85 - 0.72 * Math.min(1, t / secs);   // darker tail (one-pole lowpass closing over time)
      y += c * ((R() * 2 - 1) - y);
      d[i] = y * Math.exp(-t * 2.9);
    }
    // a few sparse early reflections
    for (let k = 0; k < 7; k++) {
      const i = pre + Math.floor(sr * rr(0.004, 0.075));
      d[i] += (R() < 0.5 ? -1 : 1) * rr(0.3, 0.7);
    }
  }
  return buf;
}

function build(ctx) {
  const st = {
    ctx, offline: typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext,
    voices: { music: [], sfx: [], step: [], amb: [] }, gen: null, modeGain: null, mode: 'none',
    amb: null, lastAmbApply: -1, timer: 0, listeners: [],
  };
  S = st;
  const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  st.white = makeNoise(ctx, 2.5, false);
  st.brown = makeNoise(ctx, 3.0, true);

  st.out = g(0.92);
  st.comp = ctx.createDynamicsCompressor();
  const c = st.comp;
  c.threshold.value = -16; c.knee.value = 12; c.ratio.value = 4; c.attack.value = 0.004; c.release.value = 0.22;
  st.master = g(settings.muted ? 0 : settings.master);
  st.master.connect(c); c.connect(st.out); st.out.connect(ctx.destination);

  st.verb = ctx.createConvolver();
  st.verb.buffer = makeImpulse(ctx, 2.6);
  st.verbOut = g(0.9);
  st.verb.connect(st.verbOut); st.verbOut.connect(st.master);

  st.musicVol = g(settings.music * 0.65);
  st.sfxVol = g(settings.sfx);
  st.ambVol = g(settings.sfx * 0.8);
  for (const n of [st.musicVol, st.sfxVol, st.ambVol]) n.connect(st.master);
  st.musicSend = g(0.6); st.musicVol.connect(st.musicSend); st.musicSend.connect(st.verb);
  st.sfxSend = g(0.12); st.sfxVol.connect(st.sfxSend); st.sfxSend.connect(st.verb);
  st.ambSend = g(0.18); st.ambVol.connect(st.ambSend); st.ambSend.connect(st.verb);
  st.magic = g(1); st.magic.connect(st.sfxVol);
  st.magicSend = g(0.55); st.magic.connect(st.magicSend); st.magicSend.connect(st.verb);
  st.stepBus = g(1); st.stepBus.connect(st.sfxVol);

  // three shared panners for ambient point sources (birds, crickets, drips)
  const mkPan = (p) => {
    if (ctx.createStereoPanner) { const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(st.ambVol); return n; }
    const n = g(1); n.connect(st.ambVol); return n;   // old iOS fallback: no panning
  };
  st.pans = [mkPan(-0.7), mkPan(0), mkPan(0.7)];
  return st;
}

function teardown() {
  if (!S) return;
  clearInterval(S.timer);
  for (const [tgt, ev, fn, opt] of S.listeners) tgt.removeEventListener(ev, fn, opt);
  try { S.out.disconnect(); } catch (e) { /* ignore */ }
  S = null;
}

// ---------------------------------------------------------------- helpers
const now = () => S.ctx.currentTime;

function claim(cat, t, end) {
  const a = S.voices[cat];
  for (let i = a.length - 1; i >= 0; i--) if (a[i] <= t) a.splice(i, 1);
  if (a.length >= MAX[cat]) return false;
  a.push(end);
  return true;
}

function env(p, t, a, v, hold, tau) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(v, t + a);
  if (hold) p.setValueAtTime(v, t + a + hold);
  p.setTargetAtTime(0, t + a + hold, tau);
}

function setParam(p, v, tau, t) {
  t = t ?? now();
  p.cancelScheduledValues(t);
  p.setValueAtTime(p.value, t);
  p.setTargetAtTime(v, t, tau);
}

// Oscillator with optional pitch sweep + lowpass + envelope.
// o: { type, f, f2, sweep, f3, sweep2, vel, a, hold, tau, dur, lp, lpq }
function tone(dest, t, o) {
  const ctx = S.ctx;
  const a = o.a ?? 0.004, hold = o.hold || 0, tau = o.tau ?? 0.08;
  const end = t + (o.dur ?? a + hold + tau * 6);
  const os = ctx.createOscillator();
  os.type = o.type || 'sine';
  os.frequency.setValueAtTime(o.f, t);
  if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep ?? 0.1));
  if (o.f3) os.frequency.exponentialRampToValueAtTime(o.f3, t + (o.sweep2 ?? 0.2));
  let node = os;
  if (o.lp) {
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.lp; fl.Q.value = o.lpq ?? 0.7;
    if (o.lp2) { fl.frequency.setValueAtTime(o.lp, t); fl.frequency.exponentialRampToValueAtTime(o.lp2, t + (o.lpT ?? 0.2)); }
    os.connect(fl); node = fl;
  }
  const gn = ctx.createGain(); gn.gain.value = 0;
  env(gn.gain, t, a, o.vel, hold, tau);
  node.connect(gn); gn.connect(dest);
  os.start(t); os.stop(end);
  os.onended = () => gn.disconnect();
}

// Filtered noise burst. o: { type, f, f2, sweep, q, vel, a, hold, tau, dur, brown }
function noise(dest, t, o) {
  const ctx = S.ctx;
  const a = o.a ?? 0.003, hold = o.hold || 0, tau = o.tau ?? 0.05;
  const dur = o.dur ?? a + hold + tau * 6;
  const src = ctx.createBufferSource();
  src.buffer = o.brown ? S.brown : S.white;
  src.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = o.type || 'bandpass';
  fl.frequency.setValueAtTime(o.f, t);
  if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep ?? dur * 0.5));
  if (o.f3) fl.frequency.exponentialRampToValueAtTime(o.f3, t + (o.sweep2 ?? dur));
  fl.Q.value = o.q ?? 1;
  const gn = ctx.createGain(); gn.gain.value = 0;
  env(gn.gain, t, a, o.vel, hold, tau);
  src.connect(fl); fl.connect(gn); gn.connect(dest);
  src.start(t, rr(0, Math.max(0, src.buffer.duration - dur - 0.05)));
  src.stop(t + dur);
  src.onended = () => gn.disconnect();
}

// ---------------------------------------------------------------- instruments (FM)
// Two-operator FM voice: modulation index decays fast (bright attack -> soft sine tail) = piano/harp/celesta/bell.
const PRESET = {
  piano:   { ratio: 1,   idx0: 1.5, idx1: 0.18, idxTau: 0.11, a: 0.004, tau: 1.25, tine: [4.0, 0.06, 0.03] },
  harp:    { ratio: 1,   idx0: 1.1, idx1: 0.04, idxTau: 0.045, a: 0.0025, tau: 0.7 },
  celesta: { ratio: 3,   idx0: 0.9, idx1: 0.05, idxTau: 0.05, a: 0.002, tau: 0.55 },
  bell:    { ratio: 3.5, idx0: 1.6, idx1: 0.12, idxTau: 0.45, a: 0.003, tau: 1.4 },
  pluck:   { ratio: 1,   idx0: 0.9, idx1: 0.02, idxTau: 0.03, a: 0.002, tau: 0.22 },
};

function fm(dest, t, midi, vel, name, opt) {
  const p = PRESET[name];
  const ctx = S.ctx;
  const f = mtof(midi);
  const pitchScale = Math.pow(440 / f, 0.33);           // low notes ring longer
  const tau = p.tau * Math.min(2.2, Math.max(0.45, pitchScale)) * (opt?.len || 1);
  const end = t + p.a + tau * 5.5;
  if (!claim('music', t, t + p.a + tau * 2.5) && !opt?.force) return;
  const bright = Math.min(1, 1500 / f) * (0.6 + vel * 2.5);   // tame index for high notes, velocity-sensitive brightness
  const c = ctx.createOscillator(); c.frequency.value = f;
  const m = ctx.createOscillator(); m.frequency.value = f * p.ratio;
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(f * p.idx0 * bright, t);
  mg.gain.setTargetAtTime(f * p.idx1 * bright, t, p.idxTau);
  m.connect(mg); mg.connect(c.frequency);
  const amp = ctx.createGain(); amp.gain.value = 0;
  const v = vel * Math.min(1.2, Math.pow(523 / f, 0.25));   // gentle equal-loudness compensation
  env(amp.gain, t, p.a, v, 0, tau);
  c.connect(amp); amp.connect(dest);
  c.start(t); m.start(t); c.stop(end); m.stop(end);
  c.onended = () => { amp.disconnect(); mg.disconnect(); };
  if (p.tine && f < 1400) tone(dest, t, { f: f * p.tine[0], vel: v * p.tine[1], a: 0.002, tau: p.tine[2] });
}

// Warm pad: two detuned saws per note through one shared lowpass; slow envelope.
function pad(dest, t, notes, o) {
  const ctx = S.ctx;
  const att = o.a ?? 2, hold = o.hold ?? 2, rel = o.rel ?? 1.5;
  const end = t + att + hold + rel * 5;
  if (!claim('music', t, t + att + hold + rel) && !o.force) return;
  const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.q ?? 0.6;
  fl.frequency.setValueAtTime(o.cut ?? 800, t);
  if (o.cut2) fl.frequency.exponentialRampToValueAtTime(o.cut2, t + att);
  const gn = ctx.createGain(); gn.gain.value = 0;
  gn.gain.setValueAtTime(0, t);
  gn.gain.linearRampToValueAtTime(o.vel, t + att);
  gn.gain.setValueAtTime(o.vel, t + att + hold);
  gn.gain.setTargetAtTime(0, t + att + hold, rel);
  fl.connect(gn); gn.connect(dest);
  const per = 1 / Math.sqrt(notes.length * 2);
  for (const n of notes) {
    for (const det of [-7, 6]) {
      const os = ctx.createOscillator(); os.type = o.type || 'sawtooth';
      os.frequency.value = mtof(n); os.detune.value = det + rr(-2, 2);
      const og = ctx.createGain(); og.gain.value = per;
      os.connect(og); og.connect(fl);
      os.start(t); os.stop(end);
    }
  }
  setTimeoutSafe(() => gn.disconnect(), (end - now() + 0.2) * 1000);
}
function setTimeoutSafe(fn, ms) { if (!S.offline) setTimeout(fn, Math.max(0, ms)); }

// ---------------------------------------------------------------- music generators
// Pitch pool: every midi in [lo,hi] whose pitch class (relative to base) is in pcs.
function pool(base, pcs, lo, hi) {
  const a = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(((m - base) % 12 + 12) % 12)) a.push(m);
  return a;
}
function nearestIdx(arr, m) { let bi = 0; for (let i = 0; i < arr.length; i++) if (Math.abs(arr[i] - m) < Math.abs(arr[bi] - m)) bi = i; return bi; }

// Sparse BotW-like phrase generator (shared by field + night).
function sparseGen(cfg) {
  const base = cfg.base + pick(cfg.transpose);
  const mel = pool(base, cfg.pcs, base + cfg.melLo, base + cfg.melHi);
  const melColour = pool(base, cfg.pcs.concat(cfg.colour), base + cfg.melLo, base + cfg.melHi);
  let lastChord = -1, first = true;
  return {
    run(t, out) {
      let ci; do { ci = ri(0, cfg.chords.length - 1); } while (ci === lastChord && cfg.chords.length > 1);
      lastChord = ci;
      const ch = cfg.chords[ci];
      const beat = cfg.beat * rr(0.92, 1.08);
      let tt = t;
      // optional bass + rolled chord
      if (R() < cfg.chordP || first) {
        fm(out, tt, base - 12 + ch[0] - (ch[0] > 4 ? 12 : 0), cfg.vel * 0.85, cfg.bassInst, { len: 1.6 });
        if (R() < 0.6) {
          const roll = rr(0.05, 0.09);
          ch.slice(1).forEach((iv, k) => fm(out, tt + 0.12 + k * roll, base + iv - 12 + (iv < 3 ? 12 : 0), cfg.vel * rr(0.45, 0.6), cfg.chordInst));
        }
        tt += beat * pick([1, 2]);
      }
      // melody: short random walk starting near a chord tone
      const arr = R() < 0.3 ? melColour : mel;
      let i = nearestIdx(arr, base + 12 + pick(ch));
      const n = ri(cfg.nMin, cfg.nMax);
      for (let k = 0; k < n; k++) {
        const accent = k === 0 ? 1.15 : rr(0.75, 1);
        fm(out, tt, arr[i], cfg.vel * accent, cfg.melInst);
        if (cfg.doubleP && R() < cfg.doubleP) fm(out, tt + 0.01, arr[i] - 12, cfg.vel * 0.35, cfg.bassInst);
        tt += beat * (k === n - 1 ? 2 : pick(cfg.rhythm));
        let step = pick([-2, -1, -1, 1, 1, 1, 2]);
        if (i + step < 0 || i + step >= arr.length) step = -step;
        i = Math.max(0, Math.min(arr.length - 1, i + step));
      }
      // echo: answer the phrase tail an octave up, quietly
      if (R() < cfg.echoP) {
        fm(out, tt, arr[i] + 12, cfg.vel * 0.5, cfg.echoInst);
        fm(out, tt + beat, arr[Math.max(0, i - 1)] + 12, cfg.vel * 0.4, cfg.echoInst);
        tt += beat * 2;
      }
      first = false;
      return tt + rr(cfg.gapMin, cfg.gapMax);   // long silence, like BotW field music
    },
  };
}

const GEN = {
  field: () => sparseGen({
    base: 60, transpose: [0, 2, -3, 5], pcs: [0, 2, 4, 7, 9], colour: [6, 11],          // pentatonic + lydian colour
    chords: [[0, 7, 11, 16], [2, 9, 14, 18], [-3, 4, 9, 12], [4, 11, 14, 19]],           // Imaj7, II (lydian), vi, iii
    melLo: 2, melHi: 24, beat: 0.46, rhythm: [1, 1, 1, 2, 0.5, 1.5], nMin: 2, nMax: 6,
    vel: 0.2, chordP: 0.55, echoP: 0.3, gapMin: 3.5, gapMax: 9,
    melInst: 'piano', bassInst: 'piano', chordInst: 'harp', echoInst: 'celesta', doubleP: 0.08,
  }),
  night: () => sparseGen({
    base: 57, transpose: [0, -2, 2], pcs: [0, 3, 5, 7, 10], colour: [2, 9],               // minor pent + dorian colour
    chords: [[0, 7, 10, 15], [5, 9, 12, 16], [-2, 5, 9, 14], [3, 10, 14, 19]],
    melLo: 10, melHi: 29, beat: 0.74, rhythm: [1, 1.5, 2, 1], nMin: 2, nMax: 4,
    vel: 0.19, chordP: 0.5, echoP: 0.35, gapMin: 5.5, gapMax: 12,
    melInst: 'celesta', bassInst: 'piano', chordInst: 'harp', echoInst: 'celesta',
  }),
  village: villageGen,
  shrine: shrineGen,
  puzzle: puzzleGen,
};

// Village: original 8-bar motif in G major, varied on each repeat, harp arpeggio underneath.
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const deg = (base, d) => base + 12 * Math.floor(d / 7) + MAJOR[((d % 7) + 7) % 7];
const V_MOTIF = [
  [[2, 1], [4, 1], [5, 1.5], [4, 0.5]],
  [[2, 2], [null, 1], [1, 0.5], [2, 0.5]],
  [[4, 1], [5, 1], [7, 1], [6, 0.5], [5, 0.5]],
  [[4, 3], [null, 1]],
  [[2, 1], [4, 1], [5, 1.5], [7, 0.5]],
  [[8, 2], [7, 1], [5, 1]],
  [[4, 1], [3, 1], [1, 1], [2, 0.5], [1, 0.5]],
  [[0, 3], [null, 1]],
];
const V_CHORDS = [0, 5, 3, 4, 0, 3, 4, 0];

function villageGen() {
  const key = 55 + pick([0, 0, 2, -2]);       // G3 (or F/A)
  const beat = 0.6;
  let bar = 0, rest = 0, melody = null, inst = 'piano', oct = 0;
  const vary = () => V_MOTIF.map((b, bi) => {
    const out = [];
    for (const [d, len] of b) {
      const cadence = (bi === 3 || bi === 7) && len >= 3;
      if (d !== null && !cadence && R() < 0.18) {
        out.push([d + pick([-1, 1]), len]);
      } else if (d !== null && len === 1 && R() < 0.15) {
        out.push([d, 0.5], [d + pick([-1, 1]), 0.5]);   // passing tone
      } else out.push([d, len]);
    }
    return out;
  });
  melody = V_MOTIF;
  return {
    run(t, out) {
      const chord = V_CHORDS[bar];
      const playMel = rest === 0;
      // harp accompaniment (softer during rests)
      const av = playMel ? 0.1 : 0.07;
      if (rest === 0 || R() < 0.75) {
        let bass = deg(key - 12, chord); if (bass > key - 5) bass -= 12;
        fm(out, t, bass, av * 1.1, 'harp', { len: 1.8 });
        fm(out, t + beat, deg(key, chord + 4), av * 0.7, 'harp');
        fm(out, t + beat * 2, deg(key, chord + 2) + 12, av * 0.75, 'harp');
        fm(out, t + beat * 3, deg(key, chord + 4), av * 0.65, 'harp');
        if (R() < 0.35) fm(out, t + beat * 3.5, deg(key, chord + 7), av * 0.5, 'harp');
      }
      if (playMel) {
        let tt = t;
        for (const [d, len] of melody[bar]) {
          if (d !== null) fm(out, tt, deg(key + 12, d) + oct, inst === 'piano' ? 0.2 : 0.14, inst, { len: Math.min(1.6, 0.6 + len * 0.4) });
          tt += len * beat;
        }
      }
      bar = (bar + 1) % 8;
      if (bar === 0) {
        if (rest > 0) rest--;
        else {
          // after each full statement: sometimes rest 1 cycle (accompaniment / silence), then a variation
          rest = R() < 0.45 ? 1 : 0;
          melody = vary();
          inst = R() < 0.3 ? 'celesta' : 'piano';
          oct = inst === 'celesta' ? 12 : (R() < 0.15 ? -12 : 0);
        }
      }
      return t + beat * 4 + (bar === 0 && R() < 0.3 ? beat * 4 : 0);   // occasional breath between statements
    },
  };
}

// Shrine: slow mystical pads (D minor colour, #11) + sparse bell tones.
function shrineGen() {
  const chords = [[50, 57, 60, 64], [46, 53, 57, 64], [43, 50, 58, 62], [45, 52, 55, 62], [50, 57, 62, 65]];
  const bells = [74, 76, 77, 81, 84, 86, 88, 89, 93];
  let ci = 0;
  return {
    run(t, out) {
      const ch = chords[ci]; ci = (ci + 1 + (R() < 0.25 ? 1 : 0)) % chords.length;
      pad(out, t, ch, { a: 3, hold: 3.5, rel: 1.6, vel: 0.11, cut: 450, cut2: rr(900, 1500), force: true });
      fm(out, t + 0.05, ch[0] - 12, 0.12, 'piano', { len: 2.2, force: true });
      const nb = ri(1, 4);
      for (let k = 0; k < nb; k++) {
        const bt = t + rr(1, 8);
        fm(out, bt, pick(bells), rr(0.05, 0.09), 'bell');
        if (R() < 0.3) fm(out, bt + rr(0.25, 0.5), pick(bells), 0.04, 'bell');
      }
      return t + 8;
    },
  };
}

// Puzzle: very quiet minimal ticking + short pluck ostinato that mutates.
function puzzleGen() {
  const scale = [64, 67, 69, 71, 74, 76, 79, 81];
  const step = 0.24;
  const newPat = () => { const p = new Array(8).fill(null); for (let k = 0; k < ri(3, 4); k++) p[ri(0, 7)] = pick(scale); return p; };
  let pat = newPat(), reps = 0, restBars = 0, barN = 0;
  return {
    run(t, out) {
      for (let s = 0; s < 8; s += 2) {           // ticks on the quarter, accent on bar start
        noise(out, t + s * step, { f: 3200, q: 1.5, vel: s === 0 ? 0.05 : 0.028, a: 0.001, tau: 0.007 });
      }
      if (restBars > 0) {
        restBars--;
        if (R() < 0.3) fm(out, t, pick(scale) - 24, 0.07, 'harp', { len: 1.5 });
      } else {
        pat.forEach((m, s) => { if (m) fm(out, t + s * step, m, rr(0.07, 0.1), 'pluck'); });
        if (barN % 2 === 0) fm(out, t, 52 + pick([0, 0, 5, -3]), 0.09, 'harp', { len: 1.4 });
        if (++reps >= 4) {
          reps = 0;
          if (R() < 0.4) { restBars = ri(1, 3); pat = newPat(); } else { pat[ri(0, 7)] = R() < 0.3 ? null : pick(scale); }
        }
      }
      barN++;
      return t + 8 * step;
    },
  };
}

const MODE_LEVEL = { field: 1, night: 1, village: 0.9, shrine: 0.85, puzzle: 0.6 };

function setMode(mode) {
  if (!S) { pendingMode = mode; return; }
  if (mode === S.mode) return;
  const t = now();
  const XF = 3;
  if (S.modeGain) {
    const old = S.modeGain;
    setParam(old.gain, 0, XF / 4, t);
    setTimeoutSafe(() => old.disconnect(), (XF + 6) * 1000);
  }
  S.mode = mode;
  S.gen = null; S.modeGain = null;
  if (!GEN[mode]) return;
  const mg = S.ctx.createGain();
  mg.gain.setValueAtTime(0, t);
  mg.gain.linearRampToValueAtTime(MODE_LEVEL[mode], t + XF);
  mg.connect(S.musicVol);
  S.modeGain = mg;
  S.gen = GEN[mode]();
  S.gen.next = t + (mode === 'field' || mode === 'night' ? 1.2 : 0.3);
}

// ---------------------------------------------------------------- ambience
function ensureAmb() {
  if (S.amb) return S.amb;
  const ctx = S.ctx, A = {};
  const g = (v, dest) => { const n = ctx.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; };
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(now(), rr(0, buf.duration)); return s; };
  const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };

  // wind: brown noise -> lowpass (gusting) + resonant bandpass whistle
  A.windLvl = g(0, S.ambVol);
  A.windSrc = loop(S.brown);
  A.windLP = filt('bandpass', 500, 0.6); A.windGust = g(0.8, A.windLvl);   // bandpass: no sub rumble on phone speakers
  A.windSrc.connect(A.windLP); A.windLP.connect(A.windGust);
  A.windBP = filt('bandpass', 700, 5); A.windWh = g(0.1, A.windLvl);
  A.windSrc.connect(A.windBP); A.windBP.connect(A.windWh);

  // water: white noise -> babbling bandpass + low rumble
  A.waterLvl = g(0, S.ambVol);
  A.waterSrc = loop(S.white);
  A.waterBP = filt('bandpass', 900, 2.5); A.waterBab = g(0.5, A.waterLvl);
  A.waterSrc.connect(A.waterBP); A.waterBP.connect(A.waterBab);
  A.waterLP = filt('lowpass', 420, 0.7); A.waterLow = g(0.6, A.waterLvl);
  A.waterSrc.connect(A.waterLP); A.waterLP.connect(A.waterLow);

  // cave: low rumble drone
  A.caveLvl = g(0, S.ambVol);
  A.caveSrc = A.windSrc;                       // reuse wind's brown noise source
  A.caveLP = filt('lowpass', 140, 0.8);
  A.caveSrc.connect(A.caveLP); A.caveLP.connect(A.caveLvl);

  // crickets: 2 carriers, AM tremolo, gated chirps
  A.crLvl = g(0, null);
  A.crickets = [[4350, 29], [4720, 23]].map(([f, am]) => {
    const car = ctx.createOscillator(); car.frequency.value = f;
    const amN = g(0.5); const lfo = ctx.createOscillator(); lfo.frequency.value = am;
    const depth = g(0.5); lfo.connect(depth); depth.connect(amN.gain);
    const gate = g(0); car.connect(amN); amN.connect(gate); gate.connect(A.crLvl);
    car.start(); lfo.start();
    return { gate, next: now() + rr(0, 1) };
  });
  A.crLvl.connect(S.pans[1]);

  A.lvl = { wind: 0, birds: 0, water: 0, night: 0, cave: 0 };
  A.nextGust = now(); A.nextBird = now() + rr(0.3, 1.5); A.nextBab = now(); A.nextDrip = now() + 1; A.nextOwl = now() + rr(8, 20);
  S.amb = A;
  return A;
}

function applyAmb(t) {
  const A = ensureAmb(), T = ambTarget;
  const day = 1 - T.night;
  A.lvl = { ...T };
  setParam(A.windLvl.gain, T.wind * 0.5, 0.6, t);
  setParam(A.waterLvl.gain, T.water * 0.32, 0.6, t);
  setParam(A.caveLvl.gain, T.cave * 0.2, 0.8, t);
  setParam(A.crLvl.gain, T.night * (1 - T.cave) * 0.018, 0.9, t);
  setParam(S.ambSend.gain, 0.15 + T.cave * 0.6, 0.8, t);
  setParam(S.sfxSend.gain, 0.12 + T.cave * 0.4, 0.8, t);
  A.birdLvl = T.birds * day * (1 - T.cave);
}

function bird(t) {
  if (!claim('amb', t, t + 1.2)) return;
  const dest = pick(S.pans), d = rr(0.35, 1) * S.amb.birdLvl * 0.07;
  const base = rr(2400, 4200);
  switch (ri(0, 4)) {
    case 0: { // descending whistles
      const n = ri(2, 4);
      for (let k = 0; k < n; k++) tone(dest, t + k * 0.17, { f: base * (1 - k * 0.04), f2: base * (0.85 - k * 0.04), sweep: 0.1, vel: d, a: 0.01, tau: 0.03, dur: 0.16 });
      break;
    }
    case 1: { // trill (FM)
      const ctx = S.ctx, c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), a = ctx.createGain();
      c.frequency.value = base; m.frequency.value = rr(22, 38); mg.gain.value = base * 0.09;
      m.connect(mg); mg.connect(c.frequency);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(d * 0.8, t + 0.08); a.gain.setValueAtTime(d * 0.8, t + 0.35); a.gain.linearRampToValueAtTime(0, t + 0.55);
      c.connect(a); a.connect(dest);
      c.start(t); m.start(t); c.stop(t + 0.6); m.stop(t + 0.6);
      c.onended = () => a.disconnect();
      break;
    }
    case 2: // tee-oo
      tone(dest, t, { f: base * 0.9, f2: base * 1.15, sweep: 0.08, vel: d, a: 0.01, tau: 0.03, dur: 0.14 });
      tone(dest, t + 0.2, { f: base * 1.05, f2: base * 0.75, sweep: 0.22, vel: d * 0.9, a: 0.02, hold: 0.12, tau: 0.04, dur: 0.32 });
      break;
    case 3: { // warbler: quick random notes
      const n = ri(5, 9);
      for (let k = 0; k < n; k++) { const f = base * rr(0.8, 1.3); tone(dest, t + k * 0.065, { f, f2: f * rr(0.85, 1.2), sweep: 0.04, vel: d * 0.8, a: 0.005, tau: 0.014, dur: 0.06 }); }
      break;
    }
    default: { // two-note call repeated
      const f1 = base, f2 = base * rr(1.12, 1.26), n = ri(2, 3);
      for (let k = 0; k < n; k++) {
        tone(dest, t + k * 0.32, { f: f1, vel: d, a: 0.01, tau: 0.025, dur: 0.12 });
        tone(dest, t + k * 0.32 + 0.11, { f: f2, f2: f2 * 0.97, sweep: 0.08, vel: d, a: 0.01, tau: 0.03, dur: 0.14 });
      }
    }
  }
}

function ambTick(h) {
  const A = S.amb; if (!A) return;
  const L = A.lvl;
  // wind gusts
  while (A.nextGust < h) {
    const t = A.nextGust, dur = rr(1.5, 4.5), gst = rr(0.25, 1);
    A.windGust.gain.setTargetAtTime(0.5 + gst * 1.3, t, dur / 3);
    A.windLP.frequency.setTargetAtTime(300 + gst * 900, t, dur / 3);
    A.windBP.frequency.setTargetAtTime(500 + gst * 700 + rr(-80, 80), t, dur / 2.5);
    A.windWh.gain.setTargetAtTime(gst * gst * 0.22, t, dur / 3);
    A.nextGust = t + dur;
  }
  // water babble: jump the bandpass centre/level every few tens of ms
  if (L.water > 0.01) {
    while (A.nextBab < h) {
      const t = A.nextBab;
      A.waterBP.frequency.setTargetAtTime(rr(450, 1700), t, 0.025);
      A.waterBab.gain.setTargetAtTime(rr(0.25, 0.8), t, 0.03);
      if (R() < 0.12 * L.water && claim('amb', t, t + 0.06)) {
        const f = rr(500, 1100); tone(pick(S.pans), t, { f, f2: f * rr(1.6, 2.4), sweep: 0.035, vel: 0.03 * L.water, a: 0.002, tau: 0.012, dur: 0.06 });
      }
      A.nextBab = t + rr(0.045, 0.11);
    }
  } else A.nextBab = h;
  // birds (day)
  if (A.birdLvl > 0.02) {
    while (A.nextBird < h) { bird(A.nextBird); A.nextBird += rr(0.6, 3.5) / (0.3 + A.birdLvl) + (R() < 0.2 ? rr(2, 5) : 0); }
  } else A.nextBird = h + rr(0.2, 1);
  // crickets (night): gate open in short chirp bursts
  const cr = L.night * (1 - L.cave);
  for (const c of A.crickets) {
    if (cr < 0.02) { c.next = h; continue; }
    while (c.next < h) {
      const t = c.next, on = rr(0.18, 0.32);
      c.gate.gain.setTargetAtTime(1, t, 0.012); c.gate.gain.setTargetAtTime(0, t + on, 0.02);
      c.next = t + on + rr(0.25, 0.7) + (R() < 0.15 ? rr(1, 3) : 0);
    }
  }
  // owl (rare, night)
  if (cr > 0.3) {
    while (A.nextOwl < h) {
      const t = A.nextOwl, f = rr(360, 420), d = 0.07 * cr, p = pick(S.pans);
      if (claim('amb', t, t + 1.2)) {
        tone(p, t, { f, f2: f * 0.94, sweep: 0.3, vel: d, a: 0.04, hold: 0.15, tau: 0.06, lp: 700 });
        tone(p, t + 0.55, { f: f * 0.97, f2: f * 0.9, sweep: 0.2, vel: d * 0.8, a: 0.03, hold: 0.08, tau: 0.05, lp: 700 });
        tone(p, t + 0.8, { f: f * 0.97, f2: f * 0.88, sweep: 0.3, vel: d * 0.9, a: 0.03, hold: 0.2, tau: 0.07, lp: 700 });
      }
      A.nextOwl = t + rr(15, 40);
    }
  } else A.nextOwl = h + rr(5, 15);
  // cave drips
  if (L.cave > 0.05) {
    while (A.nextDrip < h) {
      const t = A.nextDrip, f = rr(900, 1600);
      if (claim('amb', t, t + 0.1)) tone(pick(S.pans), t, { f, f2: f * 1.9, sweep: 0.03, vel: 0.09 * L.cave, a: 0.001, tau: 0.018, dur: 0.1 });
      A.nextDrip = t + rr(0.8, 4) / L.cave;
    }
  } else A.nextDrip = h + 1;
}

// ---------------------------------------------------------------- scheduler
function pump(h) {
  if (!S) return;
  const gen = S.gen;
  if (gen) {
    if (gen.next < now() - 1) gen.next = now() + 0.1;
    let guard = 0;
    while (gen.next < h && guard++ < 64) {
      const n = gen.run(gen.next, S.modeGain);
      gen.next = n > gen.next ? n : gen.next + 0.5;
    }
  }
  ambTick(h);
}

function tick() {
  if (!S || S.ctx.state !== 'running') return;
  const t = now();
  if (S.ambDirty && t - S.lastAmbApply > 0.1) { S.ambDirty = false; S.lastAmbApply = t; applyAmb(t); }
  pump(t + LOOKAHEAD);
}

// ---------------------------------------------------------------- iOS / lifecycle
function attachLifecycle() {
  const ctx = S.ctx;
  const on = (tgt, ev, fn, opt) => { tgt.addEventListener(ev, fn, opt); S.listeners.push([tgt, ev, fn, opt]); };
  const tryResume = () => {
    if (!S || document.hidden) return;
    if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  };
  // any later gesture re-unlocks (iOS 'interrupted' after calls/Siri, or failed resume on visibility)
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) on(window, ev, tryResume, { capture: true, passive: true });
  on(document, 'visibilitychange', () => {
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend().catch(() => {}); } else tryResume();
  });
  on(window, 'pagehide', () => { if (ctx.state === 'running') ctx.suspend().catch(() => {}); });
  on(window, 'pageshow', tryResume);
  on(window, 'focus', tryResume);
  ctx.onstatechange = () => { if (S && ctx.state === 'interrupted' && !document.hidden) setTimeout(tryResume, 500); };
}

function unlockIOS(ctx) {
  try { // play one silent sample inside the gesture: required by older iOS
    const b = ctx.createBuffer(1, 1, ctx.sampleRate), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
  } catch (e) { /* ignore */ }
  if (ctx.resume) ctx.resume().catch(() => {});
}

// ---------------------------------------------------------------- SFX
function out(magic) { return magic ? S.magic : S.sfxVol; }
const J = (x, amt = 0.06) => x * (1 + (R() * 2 - 1) * amt);   // random pitch jitter

const SFX = {
  jump(t) {
    tone(out(), t, { type: 'triangle', f: J(210), f2: J(380), sweep: 0.12, vel: 0.18, a: 0.01, tau: 0.05, lp: 1800 });
    noise(out(), t, { f: 1200, f2: 2800, sweep: 0.12, q: 0.8, vel: 0.2, a: 0.02, tau: 0.04 });
  },
  land(t) {
    tone(out(), t, { f: J(120), f2: 48, sweep: 0.1, vel: 0.45, a: 0.002, tau: 0.05 });
    noise(out(), t, { type: 'lowpass', f: 900, q: 0.7, vel: 0.35, a: 0.002, tau: 0.035 });
  },
  landHard(t) {
    tone(out(), t, { f: J(85), f2: 32, sweep: 0.25, vel: 0.8, a: 0.002, tau: 0.11 });
    noise(out(), t, { type: 'lowpass', f: 1400, f2: 250, sweep: 0.3, q: 0.8, vel: 0.55, a: 0.002, tau: 0.08, brown: true });
    noise(out(), t, { f: 2500, q: 0.9, vel: 0.15, a: 0.002, tau: 0.04 });
    for (let k = 0; k < 4; k++) noise(out(), t + rr(0.06, 0.35), { f: rr(2000, 4500), q: 3, vel: rr(0.04, 0.09), a: 0.001, tau: 0.01 });
  },
  climb(t) {
    noise(out(), t, { f: J(1500, 0.2), q: 1.2, vel: 0.3, a: 0.004, tau: 0.025 });
    tone(out(), t, { f: J(300), f2: 190, sweep: 0.04, vel: 0.1, a: 0.002, tau: 0.02 });
  },
  grab(t) {
    noise(out(), t, { f: J(1200), q: 1, vel: 0.25, a: 0.002, tau: 0.018 });
    tone(out(), t, { f: J(170), f2: 110, sweep: 0.05, vel: 0.32, a: 0.002, tau: 0.03 });
  },
  vault(t) {
    noise(out(), t, { f: 600, f2: 2200, sweep: 0.18, q: 1.2, vel: 0.18, a: 0.06, tau: 0.05 });
    SFX.grab(t + 0.06);
  },
  glideOpen(t) {
    // cloth snapping open: 3 fast flaps + whoosh + low fwump
    for (let k = 0; k < 3; k++) noise(out(), t + k * 0.045, { f: 700 + k * 450, q: 1.6, vel: 0.28 - k * 0.06, a: 0.004, tau: 0.02 });
    noise(out(), t + 0.05, { f: 500, f2: 1800, sweep: 0.2, q: 1, vel: 0.16, a: 0.06, tau: 0.08 });
    tone(out(), t + 0.1, { f: 140, f2: 85, sweep: 0.12, vel: 0.22, a: 0.004, tau: 0.05 });
  },
  glideClose(t) {
    noise(out(), t, { f: 1600, f2: 500, sweep: 0.14, q: 1.3, vel: 0.32, a: 0.008, tau: 0.04 });
    tone(out(), t + 0.03, { f: 120, f2: 75, sweep: 0.08, vel: 0.15, a: 0.003, tau: 0.035 });
  },
  whoosh(t) {
    noise(out(), t, { f: 350, f2: 1600, sweep: 0.2, f3: 500, sweep2: 0.45, q: 1.2, vel: 0.55, a: 0.14, tau: 0.09, dur: 0.6 });
  },
  stamina(t) {
    tone(out(), t, { type: 'triangle', f: 784, vel: 0.16, a: 0.006, hold: 0.04, tau: 0.03 });
    tone(out(), t + 0.16, { type: 'triangle', f: 698, vel: 0.14, a: 0.006, hold: 0.04, tau: 0.03 });
  },
  mote(t) {
    const base = pick([88, 86, 90]);
    [0, 3, 7, 12].forEach((iv, k) => fm(out(true), t + k * 0.045, base + iv, 0.13 - k * 0.015, 'celesta', { force: true, len: 0.8 }));
    noise(out(true), t, { type: 'highpass', f: 7000, q: 0.5, vel: 0.05, a: 0.03, tau: 0.08 });
  },
  chest(t) {
    // wooden creak (filtered saw with wobbling pitch) then a bright rolled chord
    tone(out(), t, { type: 'sawtooth', f: 95, f2: 70, sweep: 0.4, f3: 85, sweep2: 0.55, vel: 0.07, a: 0.05, hold: 0.3, tau: 0.06, lp: 900, lpq: 6 });
    tone(out(), t + 0.55, { f: 150, f2: 90, sweep: 0.06, vel: 0.3, a: 0.002, tau: 0.04 });
    [67, 71, 74, 79, 83, 86].forEach((m, k) => fm(out(true), t + 0.6 + k * 0.06, m, 0.12, 'harp', { force: true }));
    fm(out(true), t + 0.95, 91, 0.1, 'bell', { force: true });
  },
  ui(t) {
    tone(out(), t, { f: J(1400, 0.03), f2: 1000, sweep: 0.025, vel: 0.17, a: 0.002, tau: 0.018 });
  },
  open(t) {
    fm(out(), t, 79, 0.14, 'harp', { force: true, len: 0.5 });
    fm(out(), t + 0.06, 86, 0.12, 'harp', { force: true, len: 0.5 });
  },
  close(t) {
    fm(out(), t, 86, 0.11, 'harp', { force: true, len: 0.4 });
    fm(out(), t + 0.06, 79, 0.11, 'harp', { force: true, len: 0.4 });
  },
  shrineEnter(t) {
    pad(out(true), t, [50, 57, 62, 64, 69], { a: 1.6, hold: 0.3, rel: 0.5, vel: 0.22, cut: 300, cut2: 2600, force: true });
    noise(out(true), t, { f: 700, f2: 4500, sweep: 1.8, q: 1.2, vel: 0.1, a: 1.7, tau: 0.08, dur: 2.2 });
    tone(out(true), t, { f: 73.4, vel: 0.25, a: 1.2, hold: 0.4, tau: 0.4 });
    fm(out(true), t + 1.85, 86, 0.14, 'bell', { force: true });
    fm(out(true), t + 1.9, 93, 0.09, 'bell', { force: true });
  },
  discover(t) {
    // rising lydian figure resolving to a held chord (original)
    const seq = [[74, 0], [81, 0.13], [88, 0.26], [90, 0.39], [93, 0.62]];
    seq.forEach(([m, dt], k) => fm(out(true), t + dt, m, k === 4 ? 0.16 : 0.13, k === 4 ? 'bell' : 'celesta', { force: true, len: k === 4 ? 1.4 : 1 }));
    [62, 69, 74, 78, 81].forEach((m, k) => fm(out(true), t + 0.62 + k * 0.03, m, 0.09, 'harp', { force: true, len: 1.5 }));
    pad(out(true), t + 0.5, [50, 57, 66, 69, 76], { a: 0.25, hold: 0.6, rel: 0.45, vel: 0.12, cut: 1600, force: true, type: 'triangle' });
  },
  wardstone(t) {
    const o = out(true);
    // boom + rumble
    tone(o, t, { f: 60, f2: 36, sweep: 0.8, vel: 0.6, a: 0.005, tau: 0.35 });
    noise(o, t, { type: 'lowpass', f: 200, f2: 900, sweep: 2.5, q: 0.7, vel: 0.25, a: 2.3, tau: 0.12, brown: true, dur: 3 });
    // C -> Ab -> Bb -> Cmaj9, brassy saw pads opening up
    pad(o, t + 0.05, [36, 43, 48, 52, 55], { a: 0.9, hold: 0.2, rel: 0.25, vel: 0.22, cut: 400, cut2: 1300, force: true });
    pad(o, t + 1.3, [44, 51, 56, 60, 63], { a: 0.5, hold: 0.25, rel: 0.2, vel: 0.24, cut: 900, cut2: 1800, force: true });
    pad(o, t + 2.05, [46, 53, 58, 62, 65], { a: 0.3, hold: 0.15, rel: 0.15, vel: 0.26, cut: 1200, cut2: 2200, force: true });
    pad(o, t + 2.55, [36, 48, 55, 60, 64, 67, 74], { a: 0.08, hold: 0.55, rel: 0.45, vel: 0.3, cut: 2600, cut2: 1400, force: true });
    // timpani-ish hit + bell cascade on arrival
    tone(o, t + 2.55, { f: 98, f2: 82, sweep: 0.3, vel: 0.5, a: 0.003, tau: 0.25 });
    noise(o, t + 2.55, { type: 'lowpass', f: 600, q: 0.7, vel: 0.25, a: 0.002, tau: 0.08 });
    [84, 88, 91, 96, 100, 103].forEach((m, k) => fm(o, t + 2.58 + k * 0.075, m, 0.11 - k * 0.01, 'bell', { force: true, len: 0.9 }));
    [72, 76, 79].forEach((m, k) => fm(o, t + 2.56 + k * 0.02, m, 0.13, 'piano', { force: true, len: 1.6 }));
  },
  // ---- puzzle
  tap(t) {
    tone(out(), t, { f: J(1800, 0.04), vel: 0.16, a: 0.001, tau: 0.01 });
    noise(out(), t, { f: 3000, q: 3, vel: 0.14, a: 0.001, tau: 0.006 });
  },
  move(t) {
    fm(out(), t, pick([74, 76, 79]), 0.12, 'pluck', { force: true });
    tone(out(), t, { type: 'triangle', f: 600, f2: 800, sweep: 0.06, vel: 0.04, a: 0.01, tau: 0.03, lp: 2000 });
  },
  place(t) {
    tone(out(), t, { f: J(320, 0.03), f2: 250, sweep: 0.05, vel: 0.3, a: 0.002, tau: 0.04 });
    noise(out(), t, { f: 900, q: 4, vel: 0.22, a: 0.001, tau: 0.02 });
    fm(out(), t, 55, 0.12, 'harp', { force: true, len: 0.5 });
  },
  undo(t) {
    tone(out(), t, { type: 'triangle', f: 700, f2: 420, sweep: 0.1, vel: 0.14, a: 0.005, tau: 0.05, lp: 2500 });
  },
  error(t) {
    for (let k = 0; k < 2; k++) {
      tone(out(), t + k * 0.11, { type: 'sawtooth', f: 116.5, vel: 0.11, a: 0.004, hold: 0.04, tau: 0.03, lp: 650 });
      tone(out(), t + k * 0.11, { type: 'sawtooth', f: 123.5, vel: 0.09, a: 0.004, hold: 0.04, tau: 0.03, lp: 650 });
    }
  },
  good(t) {
    fm(out(true), t, 79, 0.14, 'harp', { force: true });
    fm(out(true), t + 0.08, 86, 0.13, 'harp', { force: true });
    fm(out(true), t + 0.16, 91, 0.09, 'celesta', { force: true });
  },
  win(t) {
    const o = out(true);
    [[72, 0], [76, 0.09], [79, 0.18], [81, 0.36], [79, 0.45], [84, 0.6]].forEach(([m, dt], k) =>
      fm(o, t + dt, m, k === 5 ? 0.2 : 0.16, 'piano', { force: true, len: k === 5 ? 1.2 : 0.6 }));
    [48, 55, 64, 71, 76].forEach((m, k) => fm(o, t + 0.6 + k * 0.035, m, 0.1, 'harp', { force: true, len: 1.4 }));
    fm(o, t + 0.62, 96, 0.08, 'bell', { force: true, len: 0.7 });
    fm(o, t + 0.7, 91, 0.06, 'celesta', { force: true });
  },
  break(t) {
    noise(out(), t, { f: 1500, q: 0.8, vel: 0.45, a: 0.002, tau: 0.06 });
    tone(out(), t, { f: 150, f2: 60, sweep: 0.12, vel: 0.4, a: 0.002, tau: 0.06 });
    for (let k = 0; k < 6; k++) noise(out(), t + rr(0.04, 0.4), { f: rr(2000, 5000), q: 4, vel: rr(0.05, 0.12), a: 0.001, tau: 0.008 });
  },
  bounce(t) {
    tone(out(), t, { type: 'triangle', f: J(240), f2: 620, sweep: 0.05, f3: 330, sweep2: 0.17, vel: 0.18, a: 0.003, hold: 0.06, tau: 0.04, lp: 2400 });
  },
  lose(t) {
    [[75, 0], [72, 0.2], [68, 0.4]].forEach(([m, dt], k) => fm(out(), t + dt, m, 0.11, 'piano', { force: true, len: k === 2 ? 1.2 : 0.6 }));
    fm(out(), t + 0.4, 56, 0.08, 'piano', { force: true, len: 1.2 });
  },
};
const SFX_LEN = { wardstone: 4.5, shrineEnter: 3.5, discover: 2.5, win: 1.8, chest: 2, mote: 1, lose: 1.5 };

// Footsteps
const STEP = {
  grass(t, v) {
    noise(S.stepBus, t, { f: J(2000, 0.2), q: 0.7, vel: 0.26 * v, a: 0.008, tau: 0.03 });
    noise(S.stepBus, t + 0.01, { type: 'lowpass', f: 500, q: 0.7, vel: 0.22 * v, a: 0.004, tau: 0.02 });
  },
  stone(t, v) {
    noise(S.stepBus, t, { f: J(1600, 0.15), q: 1.2, vel: 0.16 * v, a: 0.001, tau: 0.007 });
    tone(S.stepBus, t, { f: J(700, 0.15), f2: 500, sweep: 0.03, vel: 0.1 * v, a: 0.001, tau: 0.012 });
    noise(S.stepBus, t, { type: 'lowpass', f: 300, q: 0.7, vel: 0.12 * v, a: 0.002, tau: 0.015 });
  },
  wood(t, v) {
    tone(S.stepBus, t, { f: J(210, 0.08), f2: 170, sweep: 0.06, vel: 0.15 * v, a: 0.002, tau: 0.03 });
    noise(S.stepBus, t, { f: J(750, 0.1), q: 5, vel: 0.12 * v, a: 0.001, tau: 0.02 });
  },
  water(t, v) {
    noise(S.stepBus, t, { f: J(1700, 0.15), f2: 600, sweep: 0.15, q: 1.1, vel: 0.3 * v, a: 0.006, tau: 0.05 });
    for (let k = 0; k < 2; k++) { const f = rr(500, 900); tone(S.stepBus, t + 0.03 + k * rr(0.03, 0.07), { f, f2: f * 2, sweep: 0.03, vel: 0.05 * v, a: 0.002, tau: 0.012 }); }
  },
  snow(t, v) {
    for (let k = 0; k < 5; k++) noise(S.stepBus, t + k * rr(0.015, 0.028), { f: J(1900, 0.3), q: 1.2, vel: rr(0.2, 0.32) * v, a: 0.002, tau: 0.009 });
    noise(S.stepBus, t, { type: 'lowpass', f: 400, q: 0.7, vel: 0.2 * v, a: 0.004, tau: 0.03 });
  },
};

// ---------------------------------------------------------------- public API
function ready() { return !!S && (S.offline || S.ctx.state === 'running'); }
function ramp(p, v) { if (S) setParam(p, v, 0.05); }

export const Sound = {
  // Call from the first user gesture (pointerup/touchend/click). Idempotent.
  // Pass an AudioContext/OfflineAudioContext to inject one (tests).
  init(ctx) {
    if (S && (!ctx || ctx === S.ctx)) { if (!S.offline) unlockIOS(S.ctx); return Sound; }
    if (S && ctx && ctx !== S.ctx) teardown();
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return Sound;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
    }
    build(ctx);
    if (!S.offline) {
      unlockIOS(ctx);
      attachLifecycle();
      S.timer = setInterval(tick, TICK_MS);
    }
    const m = pendingMode; pendingMode = 'none';
    if (m !== 'none') setMode(m);
    if (Object.values(ambTarget).some((v) => v > 0)) applyAmb(now());
    return Sound;
  },
  get ctx() { return S ? S.ctx : null; },
  get ready() { return ready(); },
  get mode() { return S ? S.mode : pendingMode; },

  setMaster(v) { settings.master = clamp01(v); if (S && !settings.muted) ramp(S.master.gain, settings.master); },
  setMusic(v) { settings.music = clamp01(v); if (S) ramp(S.musicVol.gain, settings.music * 0.65); },
  setSfx(v) { settings.sfx = clamp01(v); if (S) { ramp(S.sfxVol.gain, settings.sfx); ramp(S.ambVol.gain, settings.sfx * 0.8); } },
  mute(b) { settings.muted = !!b; if (S) ramp(S.master.gain, settings.muted ? 0 : settings.master); },

  // Safe to call every frame: values are stored, applied (ramped) at most ~10x/s.
  ambience(p = {}) {
    let changed = false;
    for (const k in ambTarget) {
      if (p[k] === undefined) continue;
      const v = clamp01(p[k]);
      if (Math.abs(v - ambTarget[k]) > 0.002) { ambTarget[k] = v; changed = true; }
    }
    if (!S || !changed) return;
    S.ambDirty = true;
    if (S.offline || !S.amb) { S.ambDirty = false; applyAmb(now()); }
  },

  music(mode) { setMode(GEN[mode] ? mode : 'none'); },

  step(surface, speed = 0.6) {
    if (!ready()) return;
    const t = now() + 0.005;
    if (!claim('step', t, t + 0.12)) return;
    const v = 0.3 + 0.7 * clamp01(speed);
    (STEP[surface] || STEP.grass)(t, v);
  },

  sfx(name) {
    if (!ready()) return;
    const f = SFX[name]; if (!f) return;
    const t = now() + 0.005;
    if (!claim('sfx', t, t + (SFX_LEN[name] || 0.4))) return;
    f(t);
  },

  // --- testing hooks (OfflineAudioContext): schedule generative music/ambience up to time h (seconds)
  _pump(h) { if (S) { if (S.ambDirty) { S.ambDirty = false; applyAmb(now()); } pump(h); } },
  _sfxAt(name, t) { if (S && SFX[name]) SFX[name](t); },
  _stepAt(surface, speed, t) { if (S) (STEP[surface] || STEP.grass)(t, 0.3 + 0.7 * clamp01(speed)); },
  _reset() { teardown(); pendingMode = 'none'; for (const k in ambTarget) ambTarget[k] = 0; },
};

export default Sound;
