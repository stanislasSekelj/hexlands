// The recipes for every synthesized sound, and the settings chosen for each in
// the Hexlands sound lab (design/sound-lab.html). The synths here match the
// lab's one for one, so a preset saved there can be pasted into PRESETS as is.
//
// Every one-shot preset has an `echo`: how much of it is sent into the
// stone-hall echo (0 = dry, 1 = the full send). sound.ts does the routing.

export type Preset = Record<string, number>;
type Synth = (c: BaseAudioContext, out: AudioNode, t: number, p: Preset) => void;

const WAVES: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];

// ── Helpers ─────────────────────────────────────────────────────────────────

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(c: BaseAudioContext): AudioBufferSourceNode {
  let b = noiseBuffers.get(c);
  if (!b) {
    b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseBuffers.set(c, b);
  }
  const s = c.createBufferSource();
  s.buffer = b;
  s.loop = true;
  return s;
}
function osc(c: BaseAudioContext, type: OscillatorType, f: number) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = f;
  return o;
}
function gn(c: BaseAudioContext, v = 0) {
  const g = c.createGain();
  g.gain.value = v;
  return g;
}
function flt(c: BaseAudioContext, type: BiquadFilterType, f: number, q = 1) {
  const b = c.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}
/** A percussive envelope: up to `peak` in `a` seconds, then down over `dec`. */
function env(g: GainNode, t: number, a: number, peak: number, dec: number) {
  const at = Math.max(a, 0.001);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t + at + Math.max(dec, 0.005));
}
const vary = (x: number, pct: number) => x * (1 + ((Math.random() * 2 - 1) * pct) / 100);
const pos = (x: number) => Math.max(x, 1);
/** A burst of noise through a chain of nodes, into `out`. */
function burst(c: BaseAudioContext, out: AudioNode, t: number, dur: number, chain: AudioNode[]) {
  const n = noise(c);
  let last: AudioNode = n;
  for (const node of chain) last = last.connect(node);
  last.connect(out);
  n.start(t, Math.random() * 1.5);
  n.stop(t + dur + 0.05);
}

// ── Synths ──────────────────────────────────────────────────────────────────

const bell: Synth = (c, out, t, p) => {
  [1, 2.01, 2.76, 4.07, 5.4, 6.8, 8.2].slice(0, p.partials).forEach((r, i) => {
    const f = p.pitch * (1 + (r - 1) * p.stretch);
    const level = (p.vol / (i + 1.2)) * (i ? p.bright : 1);
    const dec = p.decay / (1 + i * p.damp);
    const o = osc(c, 'sine', f);
    const g = gn(c);
    env(g, t, 0.01, level, dec);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + p.decay + 0.4);
    if (p.beat > 0 && i < 3) {
      const o2 = osc(c, 'sine', f + p.beat);
      const g2 = gn(c);
      env(g2, t, 0.01, (p.vol / (i + 1.2)) * 0.5, dec);
      o2.connect(g2).connect(out);
      o2.start(t);
      o2.stop(t + p.decay + 0.4);
    }
  });
  if (p.strike > 0) {
    const g = gn(c);
    env(g, t, 0.002, p.vol * p.strike, 0.06);
    burst(c, out, t, 0.08, [flt(c, 'bandpass', p.pitch * 6, 2), g]);
  }
  if (p.sub > 0) {
    const o = osc(c, 'sine', p.pitch * p.subRatio);
    o.frequency.exponentialRampToValueAtTime(p.pitch * p.subRatio * 0.8, t + p.decay);
    const g = gn(c);
    env(g, t, 0.03, p.vol * p.sub, p.decay * 1.2);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + p.decay * 1.3 + 0.1);
  }
  if (p.swell > 0) {
    for (const r of [2, 2.52, 3, 4]) {
      const o = osc(c, 'triangle', p.pitch * r);
      const g = gn(c);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p.vol * p.swell * 0.12, t + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7 + p.decay);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + p.decay + 0.8);
    }
  }
};

/** One die striking: `p.intensity` is how hard, as the dice's physics reports it. */
const diceHit: Synth = (c, out, t, p) => {
  const vol = Math.min(1, p.intensity / 14) * p.vol;
  const r = vary(1, p.pv);
  const g = gn(c);
  env(g, t, 0.002, vol, p.cdec);
  burst(c, out, t, p.cdec + 0.02, [flt(c, 'bandpass', (p.click + Math.random() * p.clickRand) * r, p.q), g]);
  const k = osc(c, WAVES[p.kwave], p.k0 * r);
  k.frequency.exponentialRampToValueAtTime(pos(p.k1 * r), t + p.kdec * 0.8);
  const kg = gn(c);
  env(kg, t, 0.002, vol * p.kmix, p.kdec);
  k.connect(kg).connect(out);
  k.start(t);
  k.stop(t + p.kdec + 0.05);
};

const thud: Synth = (c, out, t, p) => {
  const r = vary(1, p.pv);
  const o = osc(c, 'sine', p.f0 * r);
  o.frequency.exponentialRampToValueAtTime(pos(p.f1 * r), t + p.dec * 0.85);
  const g = gn(c);
  env(g, t, 0.003, p.vol, p.dec);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + p.dec + 0.05);
  if (p.click > 0) {
    const cg = gn(c);
    env(cg, t, 0.001, p.vol * p.click, 0.025);
    burst(c, out, t, 0.04, [flt(c, 'lowpass', p.clickF * r), cg]);
  }
  if (p.body > 0) {
    const b = osc(c, 'triangle', p.bodyF * r);
    const bg = gn(c);
    env(bg, t, 0.002, p.vol * p.body * 0.5, 0.09);
    b.connect(bg).connect(out);
    b.start(t);
    b.stop(t + 0.15);
  }
};

const flick: Synth = (c, out, t, p) => {
  const bp = flt(c, 'bandpass', p.f0, p.q);
  bp.frequency.setValueAtTime(p.f0, t);
  bp.frequency.exponentialRampToValueAtTime(p.f1, t + p.dur * 0.8);
  const g = gn(c);
  env(g, t, p.att, p.vol, p.dur);
  if (p.flutter > 0) {
    const l = osc(c, 'square', 38);
    const lg = gn(c, p.vol * p.flutter * 0.6);
    l.connect(lg).connect(g.gain);
    l.start(t);
    l.stop(t + p.dur + 0.05);
  }
  burst(c, out, t, p.dur + 0.05, [bp, g]);
};

const whisper: Synth = (c, out, t, p) => {
  for (let v = 0; v < p.voices; v++) {
    const m = 1 + v * p.spread;
    const bp = flt(c, 'bandpass', p.f0 * m, p.q);
    bp.frequency.setValueAtTime(p.f0 * m, t);
    bp.frequency.exponentialRampToValueAtTime(p.f1 * m, t + p.dur * 0.47);
    bp.frequency.exponentialRampToValueAtTime(p.f2 * m, t + p.dur);
    const g = gn(c);
    env(g, t + v * 0.05, p.att, p.vol / Math.sqrt(p.voices), Math.max(0.05, p.dur - p.att));
    const chain: AudioNode[] = [bp, g];
    if (p.trem > 0) {
      const tg = gn(c, 1 - p.trem / 2);
      const l = osc(c, 'sine', p.tremRate * (1 + v * 0.13));
      const lg = gn(c, p.trem / 2);
      l.connect(lg).connect(tg.gain);
      l.start(t);
      l.stop(t + p.dur + 0.2);
      chain.push(tg);
    }
    burst(c, out, t + v * 0.05, p.dur + 0.1, chain);
  }
};

const shimmer: Synth = (c, out, t, p) => {
  let ratios = [1, 1.189, 1.498, 1.782, 2, 2.378].slice(0, p.notes);
  if (p.down) ratios = ratios.reverse();
  ratios.forEach((r, i) => {
    const s = t + i * p.sp;
    for (const d of p.det ? [0, p.det] : [0]) {
      const o = osc(c, WAVES[p.wave], p.base * r * (1 + d / 1000));
      const g = gn(c);
      env(g, s, 0.02, p.vol / (d ? 1.5 : 1), p.dec);
      o.connect(g).connect(out);
      o.start(s);
      o.stop(s + p.dec + 0.1);
    }
  });
};

const bubble: Synth = (c, out, t, p) => {
  const lp = flt(c, 'lowpass', p.thick, 0.7);
  lp.connect(out);
  for (let i = 0; i < p.count; i++) {
    const s = t + i * p.sp + Math.random() * p.jit;
    const f = p.fmin + Math.random() * p.frange;
    const o = osc(c, 'sine', f);
    o.frequency.exponentialRampToValueAtTime(f * p.sweep, s + p.len * 0.75);
    const g = gn(c);
    env(g, s, 0.01, p.vol, p.len);
    o.connect(g).connect(lp);
    o.start(s);
    o.stop(s + p.len + 0.05);
  }
};

const drink: Synth = (c, out, t, p) => {
  for (let i = 0; i < p.gulps; i++) {
    const s = t + i * p.sp;
    const o = osc(c, 'sine', vary(p.f0, 6));
    o.frequency.exponentialRampToValueAtTime(p.f1, s + p.glen);
    const g = gn(c);
    env(g, s, 0.008, p.gvol, p.glen);
    o.connect(g).connect(out);
    o.start(s);
    o.stop(s + p.glen + 0.05);
    const ng = gn(c);
    env(ng, s, 0.005, p.gvol * 0.3, p.glen * 0.6);
    burst(c, out, s, p.glen, [flt(c, 'lowpass', 600), ng]);
  }
  if (p.tail > 0) {
    const s = t + p.gulps * p.sp;
    [1, 1.5, 2.01].forEach((r, i) => {
      const o = osc(c, 'triangle', p.tailF * r);
      const g = gn(c);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime((p.tail * 0.08) / (i + 1), s + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.25 + p.tailLen);
      o.connect(g).connect(out);
      o.start(s);
      o.stop(s + p.tailLen + 0.4);
    });
  }
};

const ashen: Synth = (c, out, t, p) => {
  const lp = flt(c, 'lowpass', p.lp0);
  lp.frequency.setValueAtTime(p.lp0, t);
  lp.frequency.exponentialRampToValueAtTime(p.lp1, t + p.dur * 0.47);
  lp.frequency.exponentialRampToValueAtTime(p.lp2, t + p.dur);
  const g = gn(c);
  env(g, t, p.att, p.vol, Math.max(0.05, p.dur - p.att));
  burst(c, out, t, p.dur, [lp, g]);
  for (let i = 0; i < Math.round(p.crackle * 24); i++) {
    const s = t + Math.random() * p.dur;
    const cg = gn(c);
    env(cg, s, 0.001, p.vol * (0.3 + Math.random() * 0.7), 0.012);
    burst(c, out, s, 0.02, [flt(c, 'highpass', 2500), cg]);
  }
};

const drowned: Synth = (c, out, t, p) => {
  const lp = flt(c, 'lowpass', p.deep, 0.7);
  lp.connect(out);
  for (let i = 0; i < p.count; i++) {
    const s = t + i * p.sp + Math.random() * 0.03;
    const f = p.base + i * p.step + Math.random() * 40;
    const o = osc(c, 'sine', f);
    o.frequency.exponentialRampToValueAtTime(f * p.rise, s + p.len * 0.67);
    const g = gn(c);
    env(g, s, 0.01, p.vol, p.len);
    o.connect(g).connect(lp);
    o.start(s);
    o.stop(s + p.len + 0.05);
  }
};

const thorn: Synth = (c, out, t, p) => {
  const o = osc(c, 'sawtooth', p.f0);
  o.frequency.setValueAtTime(p.f0, t);
  o.frequency.linearRampToValueAtTime(p.f1, t + p.dur * 0.36);
  o.frequency.linearRampToValueAtTime(p.f2, t + p.dur);
  const g = gn(c);
  env(g, t, 0.05, p.vol, Math.max(0.05, p.dur - 0.05));
  let last: AudioNode = o.connect(flt(c, 'bandpass', p.bp, p.q)).connect(g);
  if (p.grain > 0) {
    const sg = gn(c, 1 - p.grain / 2);
    const l = osc(c, 'square', 13);
    const lg = gn(c, p.grain / 2);
    l.connect(lg).connect(sg.gain);
    l.start(t);
    l.stop(t + p.dur + 0.1);
    last = last.connect(sg);
  }
  last.connect(out);
  o.start(t);
  o.stop(t + p.dur + 0.05);
};

const hollow: Synth = (c, out, t, p) => {
  [1, 0.8412, 0.6677, 0.5612, 0.4203].forEach((r, i) => {
    const s = t + i * p.sp;
    const o = osc(c, WAVES[p.wave], p.tune * r);
    const g = gn(c);
    env(g, s, 0.01, p.vol, p.dec);
    o.connect(g).connect(out);
    o.start(s);
    o.stop(s + p.dec + 0.1);
    if (p.bell > 0) {
      const o2 = osc(c, 'sine', p.tune * r * 2.76);
      const g2 = gn(c);
      env(g2, s, 0.005, p.vol * p.bell * 0.6, p.dec * 0.5);
      o2.connect(g2).connect(out);
      o2.start(s);
      o2.stop(s + p.dec);
    }
  });
};

const clink: Synth = (c, out, t, p) => {
  for (let i = 0; i < p.count; i++) {
    const s = t + i * p.sp;
    const f = vary(p.f, p.pv);
    [1, 2.76, 5.4].forEach((r, j) => {
      const o = osc(c, 'sine', f * r);
      const g = gn(c);
      env(g, s, 0.002, p.vol / (j + 1), p.dec / (1 + j * 0.6));
      o.connect(g).connect(out);
      o.start(s);
      o.stop(s + p.dec + 0.05);
    });
    if (p.tick > 0) {
      const g = gn(c);
      env(g, s, 0.001, p.vol * p.tick * 1.5, 0.01);
      burst(c, out, s, 0.02, [flt(c, 'highpass', 4000), g]);
    }
  }
};

const click: Synth = (c, out, t, p) => {
  const g = gn(c);
  env(g, t, 0.001, p.vol, p.dec);
  burst(c, out, t, p.dec + 0.02, [flt(c, 'bandpass', p.f, 1.5), g]);
  if (p.body > 0) {
    const o = osc(c, 'sine', p.bodyF);
    o.frequency.exponentialRampToValueAtTime(p.bodyF * 0.6, t + 0.05);
    const bg = gn(c);
    env(bg, t, 0.002, p.vol * p.body, 0.05);
    o.connect(bg).connect(out);
    o.start(t);
    o.stop(t + 0.08);
  }
};

/** The ambient hum. It runs until the function it returns is called. */
export function droneSynth(c: BaseAudioContext, out: AudioNode, t: number, p: Preset): () => void {
  const g = gn(c);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(p.vol, t + 3);
  const lp = flt(c, 'lowpass', p.lp);
  const l = osc(c, 'sine', p.lfo);
  const lg = gn(c, p.lfoD);
  l.connect(lg).connect(lp.frequency);
  const all: AudioScheduledSourceNode[] = [p.root, p.root + p.det, p.root * p.fifth].map((f) => {
    const o = osc(c, WAVES[p.wave], f);
    o.connect(lp);
    o.start(t);
    return o;
  });
  lp.connect(g).connect(out);
  l.start(t);
  all.push(l);
  if (p.wind > 0) {
    // Wind moving through the fog: noise through a slowly wandering band.
    const n = noise(c);
    const bp = flt(c, 'bandpass', 500, 1.5);
    const wg = gn(c, p.wind * 0.6);
    const wl = osc(c, 'sine', p.lfo * 1.7);
    const wlg = gn(c, 300);
    wl.connect(wlg).connect(bp.frequency);
    n.connect(bp).connect(wg).connect(g);
    n.start(t);
    wl.start(t);
    all.push(n, wl);
  }
  return () => {
    const now = c.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + 1);
    all.forEach((o) => o.stop(now + 1.1));
  };
}

/** A small creature's squeal: `count` quick chirps, each sliding up and back down, with a flutter. */
const squeak: Synth = (c, out, t, p) => {
  let s = t;
  for (let i = 0; i < p.count; i++) {
    const f = vary(p.pitch, p.pv) * (1 - i * p.fall);
    const len = vary(p.len, 15);
    const o = osc(c, WAVES[p.wave] ?? 'sine', f * 0.8);
    o.frequency.setValueAtTime(f * 0.8, s);
    o.frequency.exponentialRampToValueAtTime(f * p.rise, s + len * 0.35);
    o.frequency.exponentialRampToValueAtTime(f * 0.85, s + len);
    const lfo = osc(c, 'sine', p.flutter);
    const depth = gn(c, f * 0.04);
    lfo.connect(depth).connect(o.frequency);
    const g = gn(c);
    env(g, s, 0.004, p.vol, len);
    o.connect(g).connect(out);
    o.start(s);
    lfo.start(s);
    o.stop(s + len + 0.05);
    lfo.stop(s + len + 0.05);
    s += len + vary(p.sp, 30);
  }
};

// ── The sounds and their settings ───────────────────────────────────────────

/** Bell settings left at the game's original sound, for bells not yet reworked in the lab. */
const BELL_BASE: Preset = { decay: 3.2, partials: 5, stretch: 1, bright: 1, damp: 0.35, beat: 0, strike: 0, sub: 0, subRatio: 0.5, swell: 0, echo: 1 };

export const SOUNDS = {
  bellTurn: { synth: bell, p: { pitch: 102, vol: 0.1, decay: 2.1, partials: 2, stretch: 1.01, bright: 0.32, damp: 0.86, beat: 2.2, strike: 0.91, sub: 0.15, subRatio: 0.48, swell: 0, echo: 1 } },
  bellStart: { synth: bell, p: { pitch: 187, vol: 0.15, decay: 4.6, partials: 3, stretch: 0.8, bright: 0.56, damp: 0.15, beat: 0.3, strike: 0, sub: 0.6, subRatio: 0.34, swell: 0.37, echo: 1 } },
  bellFogRises: { synth: bell, p: { pitch: 30, vol: 0.37, decay: 1.1, partials: 6, stretch: 1.19, bright: 1.24, damp: 1.02, beat: 4.2, strike: 0, sub: 1.37, subRatio: 0.85, swell: 0, echo: 1 } },
  bellFogClosed: { synth: bell, p: { pitch: 44, vol: 0.15, decay: 3.2, partials: 1, stretch: 1, bright: 0.28, damp: 0.35, beat: 0, strike: 0, sub: 0, subRatio: 0.5, swell: 0, echo: 1 } },
  bellFogEnd: { synth: bell, p: { ...BELL_BASE, pitch: 49, vol: 0.45 } }, // not reworked yet
  bellWin: { synth: bell, p: { pitch: 172, vol: 0.15, decay: 3.2, partials: 4, stretch: 1, bright: 1, damp: 0.85, beat: 0, strike: 0, sub: 0, subRatio: 0.5, swell: 1.15, echo: 1 } },
  // `intensity` is replaced on every hit by the dice's own; the lab's preview-roll settings are left out.
  dice: { synth: diceHit, p: { intensity: 7.5, vol: 0.69, click: 2490, clickRand: 1840, q: 3.9, cdec: 0.035, k0: 216, k1: 60, kdec: 0.08, kmix: 0.39, kwave: 1, pv: 0, echo: 1 } },
  thud: { synth: thud, p: { f0: 40, f1: 115, dec: 0.22, vol: 0.17, click: 0.68, clickF: 4320, body: 0.32, bodyF: 220, pv: 2, echo: 0 } },
  flick: { synth: flick, p: { dur: 0.25, f0: 700, f1: 500, q: 1.8, att: 0.05, vol: 0.18, flutter: 0.02, echo: 0 } },
  whisper: { synth: whisper, p: { dur: 1.5, f0: 700, f1: 300, f2: 100, q: 6, att: 0.48, vol: 0.31, voices: 4, spread: 0.58, trem: 0.08, tremRate: 20, echo: 1.45 } },
  shimmer: { synth: shimmer, p: { base: 657, notes: 4, sp: 0.235, dec: 1, vol: 0.01, wave: 0, det: 7, down: 0, echo: 0.35 } },
  bubble: { synth: bubble, p: { count: 18, sp: 0.045, jit: 0.075, fmin: 60, frange: 240, sweep: 2.15, len: 0.29, vol: 0.04, thick: 8000, echo: 0.44 } },
  drink: { synth: drink, p: { gulps: 2, sp: 0.38, f0: 100, f1: 40, glen: 0.045, gvol: 0.17, tail: 0.06, tailF: 205, tailLen: 1.2, echo: 0 } },
  ashen: { synth: ashen, p: { dur: 1.65, lp0: 620, lp1: 8800, lp2: 970, att: 0.1, vol: 0.19, crackle: 0.56, echo: 0.11 } },
  drowned: { synth: drowned, p: { count: 7, sp: 0.07, base: 100, step: 15, rise: 2.75, len: 0.195, vol: 0.205, deep: 8000, echo: 0.34 } },
  thorn: { synth: thorn, p: { dur: 1.85, f0: 20, f1: 39, f2: 26, bp: 270, q: 27, vol: 0.89, grain: 0, echo: 1.08 } },
  hollow: { synth: hollow, p: { tune: 642, sp: 0.105, dec: 0.45, vol: 0.02, wave: 2, bell: 0.27, echo: 1.48 } },
  clink: { synth: clink, p: { count: 2, sp: 0.05, f: 660, dec: 0.22, vol: 0.05, tick: 0.17, pv: 5, echo: 0.22 } },
  click: { synth: click, p: { f: 5560, dec: 0.023, body: 0.86, bodyF: 160, vol: 0.16, echo: 0 } },
  // A rat and a beetle squashed on the table: kept quiet, under everything else.
  squeak: { synth: squeak, p: { count: 3, pitch: 3300, pv: 8, fall: 0.07, rise: 1.3, len: 0.075, sp: 0.03, wave: 1, flutter: 42, vol: 0.022, echo: 0.12 } },
  chirp: { synth: squeak, p: { count: 2, pitch: 5600, pv: 6, fall: 0.04, rise: 1.15, len: 0.035, sp: 0.025, wave: 0, flutter: 70, vol: 0.016, echo: 0.08 } },
} satisfies Record<string, { synth: Synth; p: Preset }>;

export type SoundId = keyof typeof SOUNDS;

export const DRONE: Preset = { root: 80.4, det: 0.1, fifth: 1.886, vol: 0.03, lp: 120, lfo: 0.07, lfoD: 120, wave: 1, wind: 0.26 };

/** The stone-hall echo every effect can send into (the lab's "Stone-hall echo", left as it was). */
export const HALL = { delay: 0.19, feedback: 0.32, lowpass: 1800, wet: 1 };
