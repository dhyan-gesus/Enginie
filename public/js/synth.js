// Computer-generated reference sounds. They stand in for real recordings until enough are
// collected. Engines are built from their real firing angles, and engine-driven faults run
// at the speed of the part that causes them, so they change with the engine underneath.

import { bankGaps, engineById, ENGINES, pulseBoost } from './data/engines.js';
import { biquad, SAMPLE_RATE } from './features.js';

const TAU = Math.PI * 2;

function makeRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, range: (low, high) => low + (high - low) * next() };
}

function rms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length) || 1;
}

function noiseBand(n, r, type, hz, q, level) {
  const white = new Float32Array(n);
  for (let i = 0; i < n; i++) white[i] = r.next() * 2 - 1;
  const filtered = biquad(white, type, hz, q);
  const gain = level / rms(filtered);
  for (let i = 0; i < n; i++) filtered[i] *= gain;
  return filtered;
}

function mix(out, source, gain = 1) {
  for (let i = 0; i < out.length; i++) out[i] += source[i] * gain;
  return out;
}

function shape(samples, gainAt) {
  for (let i = 0; i < samples.length; i++) samples[i] *= gainAt(i / SAMPLE_RATE);
  return samples;
}

/**
 * What one exhaust pulse sounds like coming out of each bank's pipe. The vehicle's own variation
 * is shared by both banks, so they differ only as much as `bankSpread` says. Otherwise a
 * perfectly even inline 6 would gain a false beat from its two banks not matching.
 */
function pulseKernels(r, { resonances, rasp, bankSpread = 0 }) {
  const length = Math.floor(0.05 * SAMPLE_RATE);
  const shared = resonances.map((hz, index) => ({
    hz: hz * r.range(0.96, 1.04),
    decay: [0.018, 0.009, 0.004][index],
    level: [1, 0.55, 0.28][index],
  }));
  const grit = new Float32Array(length);
  for (let i = 0; i < length; i++) grit[i] = r.next() * 2 - 1;

  return [-bankSpread, bankSpread].map((detune) => {
    const kernel = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const t = i / SAMPLE_RATE;
      let value = rasp * Math.exp(-t / 0.006) * grit[i];
      for (const part of shared) {
        value += part.level * Math.exp(-t / part.decay) * Math.sin(TAU * part.hz * (1 + detune) * t);
      }
      kernel[i] = value;
    }
    return kernel;
  });
}

/**
 * A running engine. Each cylinder sends a pulse down its own bank's pipe at its real crank
 * angle, so evenness, lope and warble all come from the firing pattern.
 * `misfire` leaves out one cylinder's pulses, the way a real misfire does.
 */
function engineRun(n, r, engine, { rpm, level = 1, misfire = false } = {}) {
  const { firing, tract } = engine;
  const out = new Float32Array(n);
  const kernels = pulseKernels(r, tract);
  const bankGain = [1 - (tract.bankSpread ?? 0), 1 + (tract.bankSpread ?? 0)];
  const cylinderGain = firing.map(() => 1 + (tract.mistune ?? 0) * (r.next() * 2 - 1));
  const missing = Math.floor(r.next() * firing.length);

  const gaps = bankGaps(firing);
  const wanderHz = r.range(0.2, 0.5);
  const wanderPhase = r.next() * TAU;
  const degreesPerSecond = rpm * 6;
  const duration = n / SAMPLE_RATE;
  const clatter = tract.clatter ?? 0;
  const clatterHz = r.range(1500, 2800);

  for (let cycle = 0, cycleStart = -r.next() * 0.1; cycleStart < duration; cycle++) {
    firing.forEach((cylinder, index) => {
      if (misfire && index === missing && r.next() < 0.85) return;
      const speed = degreesPerSecond * (1 + 0.012 * Math.sin(TAU * wanderHz * cycleStart + wanderPhase));
      // Real combustion varies from one firing to the next, in both timing and strength.
      const jitter = r.range(-3.5, 3.5);
      const time = cycleStart + (cylinder.at + (cylinder.delay ?? 0) + jitter) / speed;
      if (time < 0 || time >= duration) return;

      const at = Math.floor(time * SAMPLE_RATE);
      const kernel = kernels[cylinder.bank];
      const boost = pulseBoost(tract, gaps[index]);
      const gain = 0.5 * level * cylinderGain[index] * bankGain[cylinder.bank] * boost * r.range(0.78, 1.22);
      const length = Math.min(kernel.length, n - at);
      for (let i = 0; i < length; i++) out[at + i] += gain * kernel[i];

      if (clatter > 0) {
        addClick(out, at, { hz: clatterHz * r.range(0.9, 1.1), decay: 0.004, amp: clatter * level, noisy: 0.6 }, r);
      }
    });
    cycleStart += 720 / degreesPerSecond;
  }

  // Valves, fans, belts and pumps under everything, because no engine is only exhaust pulses.
  // These levels were set so that the result matches the overall balance of real phone
  // recordings of running engines, which are far noisier than the exhaust alone.
  mix(out, noiseBand(n, r, 'bandpass', r.range(350, 700), 0.45, 0.075 * level));
  mix(out, noiseBand(n, r, 'bandpass', r.range(1500, 2600), 0.5, 0.035 * level));
  mix(out, noiseBand(n, r, 'highpass', 3500, 0.7, 0.012 * level));
  return mix(out, noiseBand(n, r, 'lowpass', 300, 0.7, 0.05 * level));
}

/**
 * What a phone hears. Phone microphones cut deep bass and lift the speech range, so a recording
 * of a V8 has far less low end than the V8 itself. Reference sounds pass through this so
 * they can be compared fairly with what a phone actually records.
 */
function phoneMicrophone(samples, r) {
  const cutoff = r.range(120, 200);
  const thin = biquad(biquad(samples, 'highpass', cutoff, 0.7), 'highpass', cutoff, 0.7);
  const presence = biquad(thin, 'bandpass', r.range(2000, 3500), 0.6);
  return mix(thin, presence, r.range(0.3, 0.8));
}

/** A sustained pitch with optional overtones and a little natural wobble. */
function tone(n, r, { hz, partials = [1], wobbleHz = 0, wobble = 0, sweep = 0 }) {
  const out = new Float32Array(n);
  let phase = r.next() * TAU;
  for (let i = 0; i < n; i++) {
    const progress = i / n;
    const current = hz * (1 + sweep * progress) * (1 + wobble * Math.sin((TAU * wobbleHz * i) / SAMPLE_RATE));
    phase += (TAU * current) / SAMPLE_RATE;
    let value = 0;
    for (let p = 0; p < partials.length; p++) value += partials[p] * Math.sin(phase * (p + 1));
    out[i] = value;
  }
  return out;
}

function addClick(out, at, { hz, decay, amp, noisy = 0 }, r) {
  const length = Math.min(Math.ceil(decay * SAMPLE_RATE * 7), out.length - at);
  for (let i = 0; i < length; i++) {
    const time = i / SAMPLE_RATE;
    const envelope = amp * Math.exp(-time / decay);
    const body = Math.sin(TAU * hz * time);
    out[at + i] += envelope * ((1 - noisy) * body + noisy * (r.next() * 2 - 1));
  }
}

/** Calls back at a steady rate, nudged by jitter (a fraction of the gap between hits). */
function everyBeat(n, r, rate, jitter, hit) {
  let time = r.next() / rate;
  const duration = n / SAMPLE_RATE;
  for (let index = 0; time < duration; index++) {
    hit(Math.floor(time * SAMPLE_RATE), index);
    time += (1 / rate) * (1 + jitter * (r.next() * 2 - 1));
  }
}

function clickTrain(out, r, rate, jitter, click) {
  everyBeat(out.length, r, rate, jitter, (at) => addClick(out, at, click, r));
  return out;
}

/** Gain that jumps up at each beat and then dies away. */
function burstEnvelope(n, r, rate, jitter, decay) {
  const envelope = new Float32Array(n);
  everyBeat(n, r, rate, jitter, (at) => {
    const length = Math.min(Math.ceil(decay * SAMPLE_RATE * 6), n - at);
    for (let i = 0; i < length; i++) {
      envelope[at + i] = Math.max(envelope[at + i], Math.exp(-i / SAMPLE_RATE / decay));
    }
  });
  return envelope;
}

const smoothGate = (time, rate, duty) => {
  const position = (time * rate) % 1;
  if (position > duty) return 0;
  return Math.sin((Math.PI * position) / duty) ** 0.5;
};

const roadNoise = (n, r, level) => noiseBand(n, r, 'lowpass', 350, 0.7, level);

/** A rate tied to the engine: 1 is once per crank turn, 0.5 is once per camshaft turn. */
const order = (rpm, multiple) => (rpm / 60) * multiple;

// Each recipe gets the sample count, a random source, the engine and its speed.
const RECIPES = {
  // Engine

  'healthy-engine': (n, r, engine, rpm) => engineRun(n, r, engine, { rpm }),

  'rod-knock': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.45 }),
    r,
    order(rpm, 1),
    0.01,
    { hz: r.range(250, 450), decay: 0.018, amp: 1, noisy: 0.25 },
  ),

  'piston-slap': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.6 }),
    r,
    order(rpm, 1),
    0.02,
    { hz: r.range(800, 1400), decay: 0.009, amp: 0.45, noisy: 0.5 },
  ),

  'lifter-tick': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.65 }),
    r,
    order(rpm, 0.5),
    0.01,
    { hz: r.range(3000, 6000), decay: 0.005, amp: 0.5, noisy: 0.3 },
  ),

  'engine-misfire': (n, r, engine, rpm) => engineRun(n, r, engine, { rpm, misfire: true }),

  'spark-knock': (n, r, engine) => {
    const rpm = r.range(1800, 2600);
    const out = engineRun(n, r, engine, { rpm, level: 0.7 });
    const pingHz = r.range(5500, 7800);
    const firesPerSecond = order(rpm, engine.cylinders / 2);
    everyBeat(n, r, firesPerSecond, 0.02, (at) => {
      if (r.next() < 0.35) addClick(out, at, { hz: pingHz, decay: 0.003, amp: 0.4, noisy: 0.25 }, r);
    });
    return out;
  },

  'timing-chain-rattle': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.6 }),
    r,
    order(rpm, r.range(2.5, 3.8)),
    0.5,
    { hz: r.range(1200, 2600), decay: 0.004, amp: 0.55, noisy: 0.5 },
  ),

  'vacuum-leak': (n, r, engine, rpm) => mix(
    engineRun(n, r, engine, { rpm, level: 0.75 }),
    noiseBand(n, r, 'highpass', r.range(2500, 4000), 0.7, 0.1),
  ),

  'diesel-injector-knock': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.7 }),
    r,
    order(rpm, 0.5),
    0.01,
    { hz: r.range(1500, 3000), decay: 0.009, amp: 0.9, noisy: 0.45 },
  ),

  'engine-mount': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    // One heavy thud each time the load changes, such as shifting into drive and back.
    const thud = { hz: r.range(80, 180), decay: 0.04, amp: 1.2, noisy: 0.15 };
    everyBeat(n, r, r.range(0.4, 0.7), 0.3, (at) => addClick(out, at, thud, r));
    return out;
  },

  // Boosted air escaping under load: a hiss that swells as the turbo spools up, with a whistle on top.
  'boost-leak': (n, r, engine) => {
    const rpm = r.range(2200, 3200);
    const out = engineRun(n, r, engine, { rpm, level: 0.75 });
    const hiss = noiseBand(n, r, 'highpass', r.range(1800, 3000), 0.7, 0.14);
    const whistle = tone(n, r, { hz: r.range(2500, 4500), partials: [1, 0.15], wobbleHz: r.range(2, 5), wobble: 0.01, sweep: 0.25 });
    const spool = (t) => Math.min(1, 0.15 + t / 2.2);
    shape(hiss, spool);
    shape(whistle, spool);
    return mix(mix(out, hiss), whistle, 0.1);
  },

  // A cold start: the engine catches, and the dry cam phaser buzzes for a second or so until oil reaches it.
  'vvt-rattle': (n, r, engine, rpm) => {
    const fast = rpm * 1.25;
    const start = r.range(0.2, 0.35);
    const length = r.range(1.2, 1.8);
    const out = engineRun(n, r, engine, { rpm: fast, level: 0.65 });
    shape(out, (t) => (t < start ? 0 : Math.min(1, (t - start) / 0.08)));
    const rattle = new Float32Array(n);
    clickTrain(rattle, r, order(fast, 0.5) * r.range(6, 10), 0.4, { hz: r.range(1500, 3500), decay: 0.003, amp: 0.6, noisy: 0.6 });
    shape(rattle, (t) => (t < start ? 0 : Math.max(0, 1 - (t - start) / length) ** 0.7));
    return mix(out, rattle);
  },

  // Engine off and hot: steam hissing from the cap, and coolant bubbling in fits and starts.
  'boiling-coolant': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 300, 0.7, 0.01);
    const hiss = noiseBand(n, r, 'highpass', r.range(2500, 4500), 0.7, 0.1);
    shape(hiss, (t) => 0.6 + 0.4 * Math.sin(TAU * 0.4 * t));
    everyBeat(n, r, r.range(8, 14), 0.9, (at) => {
      addClick(out, at, { hz: r.range(150, 450), decay: r.range(0.01, 0.03), amp: r.range(0.2, 0.6), noisy: 0.15 }, r);
    });
    return mix(out, hiss);
  },

  // Idling: gas escaping past the gasket puffs once a cycle, and bubbles rise in the coolant tank.
  'head-gasket': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const puff = { hz: r.range(800, 1600), decay: 0.008, amp: 0.35, noisy: 0.8 };
    everyBeat(n, r, order(rpm, 0.5), 0.05, (at) => addClick(out, at, puff, r));
    everyBeat(n, r, r.range(4, 7), 0.7, (at) => addClick(out, at, { hz: r.range(200, 500), decay: 0.02, amp: 0.3, noisy: 0.1 }, r));
    return out;
  },

  // Starved of oil, the top of the engine clatters unevenly, louder than a single worn lifter.
  'low-oil': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    everyBeat(n, r, order(rpm, engine.cylinders / 2), 0.3, (at) => {
      addClick(out, at, { hz: r.range(2500, 5000), decay: 0.0025, amp: r.range(0.3, 0.8), noisy: 0.35 }, r);
    });
    return out;
  },

  // A thin whistle over the idle, wavering slightly with each firing.
  'pcv-valve': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.55 });
    const whistle = tone(n, r, { hz: r.range(1200, 3500), partials: [1, 0.15], wobbleHz: order(rpm, engine.cylinders / 2), wobble: 0.01 });
    shape(whistle, (t) => 0.7 + 0.3 * Math.sin(TAU * 0.3 * t));
    return mix(mix(out, whistle, 0.06), noiseBand(n, r, 'bandpass', r.range(2000, 3000), 1, 0.03));
  },

  // A worn tensioner whines in step with the engine, and the belt ticks as it passes.
  'timing-belt': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const whine = tone(n, r, { hz: order(rpm, 1) * r.range(40, 70), partials: [1, 0.3, 0.15], wobbleHz: order(rpm, 1), wobble: 0.01 });
    clickTrain(out, r, order(rpm, 1) * r.range(0.3, 0.6), 0.05, { hz: r.range(1500, 3000), decay: 0.002, amp: 0.25, noisy: 0.5 });
    return mix(out, whine, 0.08);
  },

  // The idle drifts up and back down every second or two, as if someone were blipping the throttle.
  'hunting-idle': (n, r, engine, rpm) => {
    const low = engineRun(n, r, engine, { rpm, level: 0.8 });
    const high = engineRun(n, r, engine, { rpm: rpm * 1.35, level: 0.9 });
    const rate = r.range(0.5, 0.8);
    const up = (t) => 0.5 + 0.5 * Math.sin(TAU * rate * t);
    shape(low, (t) => 1 - up(t));
    shape(high, up);
    return mix(low, high);
  },

  // One cylinder's gas escaping past the plug: a sharp puff on every firing of that cylinder.
  'loose-spark-plug': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 1.3, level: 0.6 });
    const puff = { hz: r.range(1500, 3500), decay: 0.004, amp: 0.6, noisy: 0.8 };
    everyBeat(n, r, order(rpm * 1.3, 0.5), 0.03, (at) => addClick(out, at, puff, r));
    return out;
  },

  // Off boost, the loose wastegate flap chatters with the exhaust pulses.
  'wastegate-rattle': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    everyBeat(n, r, order(rpm, engine.cylinders / 2), 0.2, (at) => {
      addClick(out, at, { hz: r.range(1500, 3500), decay: 0.002, amp: r.range(0.2, 0.45), noisy: 0.5 }, r);
    });
    return out;
  },

  // Accelerating: the engine strains through a blocked filter with a sucking rush and a faint whistle.
  'air-filter': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 2.2, level: 0.7 });
    const pull = (t) => Math.min(1, 0.3 + t / 2);
    const rush = noiseBand(n, r, 'bandpass', r.range(400, 900), 0.5, 0.25);
    const whistle = tone(n, r, { hz: r.range(1500, 2500), partials: [1, 0.2], sweep: 0.2 });
    shape(rush, pull);
    shape(whistle, pull);
    return mix(mix(out, rush), whistle, 0.05);
  },

  // Exhaust

  'exhaust-leak': (n, r, engine, rpm) => {
    const puffs = noiseBand(n, r, 'bandpass', r.range(900, 1800), 0.8, 0.5);
    const envelope = burstEnvelope(n, r, order(rpm, 0.5), 0.02, 0.025);
    for (let i = 0; i < n; i++) puffs[i] *= envelope[i];
    return mix(engineRun(n, r, engine, { rpm, level: 0.7 }), puffs);
  },

  'muffler-hole': (n, r, engine, rpm) => {
    const firingHz = order(rpm, engine.cylinders / 2);
    const roar = noiseBand(n, r, 'bandpass', r.range(160, 360), 0.45, 0.32);
    shape(roar, (t) => 0.7 + 0.3 * Math.sin(TAU * firingHz * t));
    return mix(engineRun(n, r, engine, { rpm, level: 1.1 }), roar);
  },

  'heat-shield-rattle': (n, r, engine, rpm) => {
    const buzzHz = order(rpm, engine.cylinders / 2) * r.range(1.6, 2.2);
    const burstHz = r.range(1, 2.5);
    const tin = noiseBand(n, r, 'bandpass', r.range(2500, 4500), 1.5, 0.28);
    shape(tin, (t) => (Math.sin(TAU * buzzHz * t) > 0.2 ? 1 : 0.05) * smoothGate(t, burstHz, 0.6));
    return mix(engineRun(n, r, engine, { rpm, level: 0.7 }), tin);
  },

  'catalytic-rattle': (n, r, engine, rpm) => {
    const rattle = new Float32Array(n);
    clickTrain(rattle, r, r.range(45, 85), 0.6, { hz: r.range(2500, 5000), decay: 0.0025, amp: 0.5, noisy: 0.75 });
    const burstHz = r.range(0.6, 1.4);
    shape(rattle, (t) => smoothGate(t, burstHz, 0.7));
    return mix(engineRun(n, r, engine, { rpm, level: 0.65 }), rattle);
  },

  // A loose pipe knocks the body as the engine rocks, then bounces once.
  'exhaust-hanger': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.55 });
    const clunk = { hz: r.range(90, 200), decay: 0.035, amp: 1.1, noisy: 0.2 };
    const tin = { hz: r.range(1200, 2400), decay: 0.01, amp: 0.45, noisy: 0.5 };
    everyBeat(n, r, r.range(0.6, 1.2), 0.4, (at) => {
      addClick(out, at, clunk, r);
      addClick(out, at, tin, r);
      const bounce = at + Math.floor(r.range(0.06, 0.12) * SAMPLE_RATE);
      if (bounce < n) addClick(out, bounce, { ...clunk, amp: 0.5 }, r);
    });
    return out;
  },

  // Revs, then lifting off: the engine note drops and the exhaust pops and crackles for a moment.
  'exhaust-popping': (n, r, engine) => {
    const out = engineRun(n, r, engine, { rpm: r.range(2500, 3200), level: 0.7 });
    const lift = r.range(1, 1.4);
    shape(out, (t) => (t < lift ? 1 : 0.4));
    const pop = { hz: r.range(80, 200), decay: 0.02, amp: 1.2, noisy: 0.7 };
    everyBeat(n, r, r.range(5, 9), 0.8, (at) => {
      const t = at / SAMPLE_RATE;
      const size = r.range(0.4, 1);
      if (t > lift && t < lift + 1.8 && r.next() < 0.7) addClick(out, at, { ...pop, amp: pop.amp * size }, r);
    });
    return out;
  },

  // Gas blowing through cracked braid, pulsing with each firing, and the loose braid buzzing.
  'flex-pipe': (n, r, engine, rpm) => {
    const fast = rpm * 1.6;
    const out = engineRun(n, r, engine, { rpm: fast, level: 0.6 });
    const blow = noiseBand(n, r, 'bandpass', r.range(600, 1600), 0.5, 0.3);
    const firing = order(fast, engine.cylinders / 2);
    shape(blow, (t) => 0.4 + 0.6 * smoothGate(t, firing, 0.5));
    const braid = new Float32Array(n);
    clickTrain(braid, r, r.range(15, 25), 0.5, { hz: r.range(2000, 4000), decay: 0.002, amp: 0.2, noisy: 0.6 });
    return mix(mix(out, blow), braid);
  },

  // Cruising in a high gear: a low boom at the firing rate fills the cabin.
  'exhaust-drone': (n, r, engine, rpm) => {
    const cruise = rpm * 2.4;
    const out = engineRun(n, r, engine, { rpm: cruise, level: 0.5 });
    const boom = tone(n, r, { hz: order(cruise, engine.cylinders / 2), partials: [1, 0.3], wobbleHz: 0.3, wobble: 0.01 });
    return mix(mix(out, boom, 0.3), roadNoise(n, r, 0.1));
  },

  // The engine is choked: a rushing hiss under the car that grows as the revs climb.
  'clogged-catalytic': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 2, level: 0.5 });
    const hiss = noiseBand(n, r, 'highpass', r.range(1800, 2800), 0.7, 0.15);
    shape(hiss, (t) => 0.3 + 0.7 * Math.min(1, t / 3));
    return mix(out, hiss);
  },

  // Belts and accessories

  'slipping-belt': (n, r, engine, rpm) => {
    const chirpHz = r.range(3, 6);
    const squeal = tone(n, r, {
      hz: r.range(1700, 2900),
      partials: [1, 0.5, 0.25],
      wobbleHz: r.range(5, 11),
      wobble: 0.006,
    });
    shape(squeal, (t) => smoothGate(t, chirpHz, 0.55));
    return mix(engineRun(n, r, engine, { rpm, level: 0.6 }), squeal, 0.4);
  },

  'pulley-bearing': (n, r, engine, rpm) => {
    const pulleyHz = order(rpm, r.range(2.4, 3.6));
    const dry = noiseBand(n, r, 'bandpass', r.range(1200, 2600), 1.2, 0.2);
    shape(dry, (t) => 0.55 + 0.45 * Math.sin(TAU * pulleyHz * t));
    const squeak = tone(n, r, { hz: r.range(3200, 4600), wobbleHz: pulleyHz, wobble: 0.01 });
    shape(squeak, (t) => 0.5 + 0.5 * Math.sin(TAU * pulleyHz * t));
    return mix(mix(engineRun(n, r, engine, { rpm, level: 0.7 }), dry), squeak, 0.05);
  },

  'alternator-whine': (n, r, engine, rpm) => {
    const whine = tone(n, r, {
      hz: order(rpm, r.range(2.5, 3)) * 36,
      partials: [1, 0.45, 0.3, 0.15],
      wobbleHz: 0.4,
      wobble: 0.006,
    });
    const rumble = noiseBand(n, r, 'bandpass', r.range(500, 900), 0.9, 0.04);
    return mix(mix(engineRun(n, r, engine, { rpm, level: 0.7 }), whine, 0.14), rumble);
  },

  'water-pump': (n, r, engine, rpm) => {
    const pumpHz = order(rpm, r.range(1, 1.4));
    const grind = noiseBand(n, r, 'bandpass', r.range(700, 1500), 0.9, 0.2);
    const rough = noiseBand(n, r, 'lowpass', 60, 0.7, 0.35);
    for (let i = 0; i < n; i++) {
      grind[i] *= Math.max(0.15, 0.65 + rough[i]) * (0.75 + 0.25 * Math.sin((TAU * pumpHz * i) / SAMPLE_RATE));
    }
    return mix(engineRun(n, r, engine, { rpm, level: 0.75 }), grind);
  },

  'power-steering-whine': (n, r, engine, rpm) => {
    const whine = tone(n, r, {
      hz: r.range(500, 1100),
      partials: [1, 0.4, 0.15],
      wobbleHz: r.range(0.5, 1.5),
      wobble: 0.003,
    });
    return mix(engineRun(n, r, engine, { rpm, level: 0.7 }), whine, 0.22);
  },

  'ac-compressor': (n, r, engine, rpm) => {
    const clatter = new Float32Array(n);
    clickTrain(clatter, r, order(rpm, r.range(0.8, 1.2)), 0.2, { hz: r.range(800, 1900), decay: 0.012, amp: 0.45, noisy: 0.55 });
    const cycleHz = r.range(0.3, 0.7);
    shape(clatter, (t) => (smoothGate(t, cycleHz, 0.75) > 0 ? 1 : 0.1));
    return mix(engineRun(n, r, engine, { rpm, level: 0.75 }), clatter);
  },

  'turbo-whine': (n, r, engine) => {
    const rpm = r.range(1800, 2800);
    const siren = tone(n, r, { hz: r.range(5500, 8200), partials: [1, 0.12], wobbleHz: r.range(0.6, 1.4), wobble: 0.03, sweep: 0.08 });
    return mix(engineRun(n, r, engine, { rpm, level: 0.75 }), siren, 0.16);
  },

  'fuel-pump-whine': (n, r) => {
    const whine = tone(n, r, { hz: r.range(1500, 3000), partials: [1, 0.3], wobbleHz: r.range(3, 7), wobble: 0.004 });
    return mix(noiseBand(n, r, 'lowpass', 1800, 0.7, 0.012), whine, 0.35);
  },

  // The fan's rush and blade tone, a worn bearing whining on top, and a blade brushing the shroud once a turn.
  'radiator-fan': (n, r) => {
    const turnHz = r.range(35, 50);
    const rush = noiseBand(n, r, 'bandpass', r.range(400, 900), 0.5, 0.2);
    const blades = tone(n, r, { hz: turnHz * 7, partials: [1, 0.5, 0.25], wobbleHz: 0.4, wobble: 0.01 });
    const bearing = tone(n, r, { hz: r.range(1800, 3200), partials: [1, 0.3], wobbleHz: r.range(3, 7), wobble: 0.02 });
    const out = mix(mix(mix(rush, blades, 0.1), bearing, 0.05), noiseBand(n, r, 'lowpass', 250, 0.7, 0.04));
    return clickTrain(out, r, turnHz, 0.05, { hz: r.range(2500, 4500), decay: 0.0015, amp: 0.25, noisy: 0.5 });
  },

  // A seized fan clutch: a jet-like rush with a blade tone, swelling as the engine is revved and falling back.
  'fan-clutch-roar': (n, r, engine) => {
    const out = engineRun(n, r, engine, { rpm: r.range(1800, 2400), level: 0.5 });
    const rev = (t) => 0.3 + 0.7 * Math.min(1, Math.max(0, (t - 0.6) / 1.4)) * (t < 3.2 ? 1 : Math.max(0, 1 - (t - 3.2) / 0.8));
    const roar = noiseBand(n, r, 'bandpass', r.range(500, 900), 0.4, 0.35);
    const blades = tone(n, r, { hz: r.range(120, 200), partials: [1, 0.5, 0.3], sweep: 0.3 });
    shape(roar, rev);
    shape(blades, rev);
    return mix(mix(out, roar), blades, 0.08);
  },

  // With the A/C on and the system low: the compressor clutch clicks in and out every couple of seconds.
  'low-refrigerant': (n, r) => {
    const out = noiseBand(n, r, 'bandpass', r.range(400, 800), 0.5, 0.06);
    const click = { hz: r.range(1500, 3000), decay: 0.005, amp: 0.9, noisy: 0.35 };
    everyBeat(n, r, r.range(0.6, 0.9), 0.15, (at) => addClick(out, at, click, r));
    return mix(out, noiseBand(n, r, 'bandpass', r.range(3000, 6000), 0.7, 0.03));
  },

  // Starting system

  'starter-clicking': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 2000, 0.7, 0.004);
    const click = { hz: r.range(1000, 3500), decay: 0.006, amp: 1, noisy: 0.5 };
    const thunk = { hz: r.range(120, 220), decay: 0.012, amp: 0.6, noisy: 0 };
    everyBeat(n, r, r.range(8, 14), 0.03, (at) => {
      addClick(out, at, click, r);
      addClick(out, at, thunk, r);
    });
    return out;
  },

  'starter-grind': (n, r) => {
    const grind = noiseBand(n, r, 'bandpass', r.range(1400, 3200), 0.7, 0.3);
    const rough = noiseBand(n, r, 'lowpass', r.range(50, 110), 0.7, 0.45);
    for (let i = 0; i < n; i++) grind[i] *= Math.max(0.1, 0.65 + rough[i]);
    const motor = tone(n, r, { hz: r.range(160, 320), partials: [1, 0.6, 0.4, 0.2], wobbleHz: 9, wobble: 0.02 });
    return mix(grind, motor, 0.12);
  },

  // The starter slows and strains on each compression stroke, then the engine never fires.
  'cranks-no-start': (n, r) => {
    const pulseHz = r.range(4, 8);
    const motor = tone(n, r, { hz: r.range(180, 320), partials: [1, 0.6, 0.4, 0.25], wobbleHz: pulseHz, wobble: 0.06 });
    shape(motor, (t) => 0.45 + 0.55 * Math.sin(Math.PI * pulseHz * t) ** 2);
    const chuff = noiseBand(n, r, 'lowpass', r.range(250, 500), 0.7, 0.5);
    shape(chuff, (t) => Math.sin(Math.PI * pulseHz * t) ** 8);
    return mix(chuff, motor, 0.25);
  },

  // The starter labours: slow, heavy compression strokes, with the motor's whine sagging on each one.
  'slow-crank': (n, r) => {
    const strokeHz = r.range(3, 4.5);
    const start = r.range(0.2, 0.4);
    const load = (t) => (t < start ? 0 : (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(TAU * strokeHz * (t - start)))) * Math.min(1, (t - start) / 0.05));
    const motor = tone(n, r, { hz: r.range(140, 220), partials: [1, 0.6, 0.4, 0.25], wobbleHz: strokeHz, wobble: 0.1, sweep: -0.1 });
    const gears = noiseBand(n, r, 'bandpass', r.range(800, 1600), 0.8, 0.12);
    const heave = noiseBand(n, r, 'lowpass', r.range(80, 140), 0.7, 0.25);
    shape(motor, load);
    shape(gears, load);
    shape(heave, (t) => (t < start ? 0 : (0.5 + 0.5 * Math.sin(TAU * strokeHz * (t - start) + Math.PI)) ** 2));
    return mix(mix(mix(noiseBand(n, r, 'lowpass', 300, 0.7, 0.02), motor, 0.25), gears), heave);
  },

  // The engine runs, but the starter is still spinning with it: a high whine and a grinding edge.
  'starter-stays-engaged': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const whine = tone(n, r, { hz: r.range(1500, 3000), partials: [1, 0.35, 0.15], wobbleHz: r.range(4, 9), wobble: 0.015 });
    const grind = noiseBand(n, r, 'bandpass', r.range(1500, 3500), 1, 0.12);
    shape(grind, (t) => 0.6 + 0.4 * Math.sin(TAU * 13 * t));
    return mix(mix(out, whine, 0.12), grind);
  },

  // Over bumps, a loose battery thumps in its tray.
  'loose-battery': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, r.range(0.8, 1.4), 0.6, (at) => addClick(out, at, { hz: r.range(100, 300), decay: 0.02, amp: 0.7, noisy: 0.3 }, r));
    return out;
  },

  // Brakes

  'worn-brake-pads': (n, r, engine) => {
    const wheelHz = r.range(2, 4);
    const squeal = tone(n, r, { hz: r.range(3200, 5200), partials: [1, 0.2], wobbleHz: r.range(4, 8), wobble: 0.004 });
    shape(squeal, (t) => 0.35 + 0.65 * Math.sin(Math.PI * wheelHz * t) ** 2);
    return mix(mix(roadNoise(n, r, 0.05), engineRun(n, r, engine, { rpm: 900, level: 0.08 })), squeal, 0.7);
  },

  'brake-grinding': (n, r, engine) => {
    const out = noiseBand(n, r, 'bandpass', r.range(1400, 2400), 0.5, 0.3);
    const rough = noiseBand(n, r, 'lowpass', r.range(30, 80), 0.7, 0.5);
    const wheelHz = r.range(2, 4);
    for (let i = 0; i < n; i++) {
      const wheel = 0.6 + 0.4 * Math.sin((TAU * wheelHz * i) / SAMPLE_RATE);
      out[i] *= Math.max(0.1, 0.6 + rough[i]) * wheel;
    }
    return mix(mix(out, roadNoise(n, r, 0.05)), engineRun(n, r, engine, { rpm: 900, level: 0.08 }));
  },

  // A quiet cabin, then a hiss when the pedal goes down that fades as it settles, and another as it's let up.
  'brake-booster-leak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.03);
    const hiss = noiseBand(n, r, 'bandpass', r.range(2500, 5000), 0.6, 0.25);
    const press = r.range(0.3, 0.8);
    const release = press + r.range(1.6, 2.4);
    shape(hiss, (t) => {
      if (t < press) return 0;
      if (t < release) return 0.1 + 0.9 * Math.exp(-(t - press) / 0.5);
      return 0.8 * Math.exp(-(t - release) / 0.3);
    });
    return mix(out, hiss);
  },

  // A trapped stone scrapes the disc for part of every wheel turn.
  'stone-in-brake': (n, r) => {
    const wheelHz = r.range(5, 9);
    const scrape = noiseBand(n, r, 'bandpass', r.range(3000, 5500), 2, 0.3);
    const squeal = tone(n, r, { hz: r.range(4000, 6500), partials: [1, 0.3], wobbleHz: r.range(6, 12), wobble: 0.02 });
    shape(scrape, (t) => smoothGate(t, wheelHz, 0.45));
    shape(squeal, (t) => smoothGate(t, wheelHz, 0.3));
    return mix(mix(roadNoise(n, r, 0.08), scrape), squeal, 0.12);
  },

  // Braking: a rub that swells once per wheel turn as the thick part of the disc comes round, slowing as the car does.
  'warped-discs': (n, r) => {
    const wheelHz = r.range(5, 8);
    const brake = r.range(0.3, 0.6);
    const turn = (t) => wheelHz * (t - 0.06 * t * t);
    const pulse = (t) => (t < brake ? 0 : Math.min(1, (t - brake) / 0.2) * (0.5 + 0.5 * Math.sin(TAU * turn(t))) ** 2);
    const rub = noiseBand(n, r, 'bandpass', r.range(400, 1100), 0.6, 0.25);
    const judder = noiseBand(n, r, 'lowpass', r.range(60, 120), 0.7, 0.3);
    shape(rub, pulse);
    shape(judder, pulse);
    return mix(mix(roadNoise(n, r, 0.08), rub), judder);
  },

  // A pad that never lets go: a steady rub and a faint squeal, swelling slightly once per wheel turn.
  'sticking-caliper': (n, r) => {
    const wheelHz = r.range(6, 10);
    const rub = noiseBand(n, r, 'bandpass', r.range(1200, 3500), 0.7, 0.18);
    const squeal = tone(n, r, { hz: r.range(2500, 5000), partials: [1, 0.2], wobbleHz: wheelHz, wobble: 0.004 });
    shape(rub, (t) => 0.75 + 0.25 * Math.sin(TAU * wheelHz * t));
    shape(squeal, (t) => 0.5 + 0.5 * Math.sin(TAU * wheelHz * t + 1));
    return mix(mix(roadNoise(n, r, 0.1), rub), squeal, 0.05);
  },

  // A thin plate brushing the disc: a light, tinny scrape and ring on part of every turn.
  'dust-shield': (n, r) => {
    const wheelHz = r.range(6, 10);
    const scrape = noiseBand(n, r, 'bandpass', r.range(3500, 6500), 2.5, 0.12);
    const ring = tone(n, r, { hz: r.range(2000, 3500), partials: [1, 0, 0.4, 0, 0.2] });
    shape(scrape, (t) => smoothGate(t, wheelHz, 0.3));
    shape(ring, (t) => smoothGate(t, wheelHz, 0.2));
    return mix(mix(roadNoise(n, r, 0.1), scrape), ring, 0.03);
  },

  // Loose pads clatter on a rough road, then go quiet when the brake is touched.
  'brake-pad-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.12);
    const press = r.range(2.4, 2.8);
    const rattle = { hz: r.range(1200, 2800), decay: 0.003, amp: 0.45, noisy: 0.5 };
    everyBeat(n, r, r.range(10, 18), 0.8, (at) => {
      const size = r.range(0.3, 1);
      if (at / SAMPLE_RATE < press) addClick(out, at, { ...rattle, amp: rattle.amp * size }, r);
    });
    return out;
  },

  // Braking: the shoes groan in the drum, swelling once a wheel turn, with a dry scrape over it.
  'rear-drum-brakes': (n, r) => {
    const wheelHz = r.range(4, 7);
    const brake = r.range(0.3, 0.6);
    const on = (t) => (t < brake ? 0 : Math.min(1, (t - brake) / 0.25));
    const groan = noiseBand(n, r, 'bandpass', r.range(250, 600), 1.2, 0.25);
    const scrape = noiseBand(n, r, 'bandpass', r.range(1200, 2400), 0.8, 0.12);
    shape(groan, (t) => on(t) * (0.6 + 0.4 * Math.sin(TAU * wheelHz * (t - 0.05 * t * t))));
    shape(scrape, on);
    return mix(mix(roadNoise(n, r, 0.08), groan), scrape);
  },

  // Gentle braking: a pure, high squeal that fades as the pedal goes down harder.
  'glazed-brake-pads': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    const brake = r.range(0.3, 0.6);
    const squeal = tone(n, r, { hz: r.range(3000, 7000), partials: [1, 0.2], wobbleHz: r.range(4, 9), wobble: 0.006 });
    shape(squeal, (t) => (t < brake ? 0 : Math.min(1, (t - brake) / 0.15) * Math.max(0.15, 1 - (t - brake) / 4)));
    return mix(out, squeal, 0.12);
  },

  // Driving with the rear brakes partly on: a steady rub that swells with each rear wheel turn.
  'handbrake-drag': (n, r) => {
    const wheelHz = r.range(5, 9);
    const rub = noiseBand(n, r, 'bandpass', r.range(600, 2500), 0.7, 0.18);
    shape(rub, (t) => 0.7 + 0.3 * Math.sin(TAU * wheelHz * t));
    const squeal = tone(n, r, { hz: r.range(2000, 4000), partials: [1, 0.2], wobbleHz: wheelHz, wobble: 0.004 });
    return mix(mix(roadNoise(n, r, 0.1), rub), squeal, 0.03);
  },

  // The brake pedal, pressed and released three times: a dry squeak each way.
  'brake-pedal-squeak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.02);
    const squeak = tone(n, r, { hz: r.range(800, 1600), partials: [1, 0.5, 0.25], wobbleHz: r.range(25, 40), wobble: 0.06 });
    const press = r.range(0.4, 0.7);
    const strokes = [press, press + r.range(1.2, 1.5), press + r.range(2.5, 2.9)];
    const length = r.range(0.3, 0.45);
    shape(squeak, (t) => {
      for (const from of strokes) if (t > from && t < from + length) return Math.sin((Math.PI * (t - from)) / length);
      return 0;
    });
    return mix(out, squeak, 0.25);
  },

  // A heavy clunk from the wheel as the brakes bite, and another as they let go.
  'loose-caliper': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    const clunk = { hz: r.range(100, 220), decay: 0.03, amp: 1, noisy: 0.3 };
    const brake = r.range(0.6, 1);
    addClick(out, Math.floor(brake * SAMPLE_RATE), clunk, r);
    addClick(out, Math.floor((brake + r.range(1.8, 2.3)) * SAMPLE_RATE), { ...clunk, amp: 0.7 }, r);
    return out;
  },

  // Wheels and suspension

  'wheel-bearing': (n, r) => {
    const beatHz = r.range(0.8, 2.2);
    const drone = tone(n, r, { hz: r.range(110, 260), partials: [1, 0.6, 0.3], wobbleHz: r.range(0.3, 0.8), wobble: 0.01 });
    shape(drone, (t) => 0.55 + 0.45 * Math.sin(TAU * beatHz * t));
    return mix(roadNoise(n, r, 0.12), drone, 0.35);
  },

  'tire-cupping': (n, r) => {
    const wheelHz = r.range(4, 9);
    const road = noiseBand(n, r, 'bandpass', r.range(350, 700), 0.5, 0.3);
    shape(road, (t) => 0.5 + 0.5 * Math.sin(TAU * wheelHz * t));
    return mix(roadNoise(n, r, 0.1), road);
  },

  'cv-joint': (n, r, engine) => clickTrain(
    mix(roadNoise(n, r, 0.05), engineRun(n, r, engine, { rpm: 1100, level: 0.12 })),
    r,
    r.range(2, 4),
    0.03,
    { hz: r.range(1500, 3000), decay: 0.008, amp: 1, noisy: 0.4 },
  ),

  'suspension-clunk': (n, r) => {
    const out = roadNoise(n, r, 0.06);
    const clunk = { hz: r.range(110, 300), decay: 0.028, amp: 1, noisy: 0.2 };
    everyBeat(n, r, r.range(0.7, 1.6), 0.45, (at) => addClick(out, at, clunk, r));
    return out;
  },

  'loose-wheel': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    const metallic = { hz: r.range(900, 2000), decay: 0.014, amp: 0.8, noisy: 0.3 };
    const thud = { hz: r.range(90, 170), decay: 0.02, amp: 0.5, noisy: 0.1 };
    everyBeat(n, r, r.range(2.5, 5), 0.06, (at) => {
      addClick(out, at, metallic, r);
      addClick(out, at, thud, r);
    });
    return out;
  },

  'suspension-creak': (n, r) => {
    // Rubber sticking and slipping: a fast run of tiny ticks each time the suspension moves.
    const creak = new Float32Array(n);
    clickTrain(creak, r, r.range(35, 70), 0.25, { hz: r.range(400, 900), decay: 0.004, amp: 0.5, noisy: 0.35 });
    const bumpHz = r.range(0.5, 0.9);
    shape(creak, (t) => smoothGate(t, bumpHz, 0.5));
    return mix(roadNoise(n, r, 0.05), creak);
  },

  // Turning the wheel winds the spring up in creaks, then it lets go with a clunk.
  'strut-mount': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 500, 0.7, 0.02);
    const creak = new Float32Array(n);
    clickTrain(creak, r, r.range(30, 55), 0.3, { hz: r.range(300, 700), decay: 0.006, amp: 0.45, noisy: 0.3 });
    const turnHz = r.range(0.45, 0.7);
    shape(creak, (t) => smoothGate(t, turnHz, 0.5));
    mix(out, creak);
    const clunk = { hz: r.range(120, 260), decay: 0.03, amp: 0.9, noisy: 0.2 };
    for (let k = 0; (k + 0.5) / turnHz < n / SAMPLE_RATE; k++) {
      addClick(out, Math.floor(((k + 0.5) / turnHz) * SAMPLE_RATE), clunk, r);
    }
    return out;
  },

  // Small bumps come unevenly, and each one knocks the rack once or twice.
  'steering-rack-knock': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const knock = { hz: r.range(150, 320), decay: 0.015, amp: 0.8, noisy: 0.35 };
    everyBeat(n, r, r.range(2, 4), 0.6, (at) => {
      addClick(out, at, knock, r);
      const again = at + Math.floor(0.03 * SAMPLE_RATE);
      if (r.next() < 0.5 && again < n) addClick(out, again, { ...knock, amp: 0.5 }, r);
    });
    return out;
  },

  // One tap on the road for every turn of the wheel.
  'nail-in-tire': (n, r) => clickTrain(
    roadNoise(n, r, 0.1),
    r,
    r.range(5, 9),
    0.01,
    { hz: r.range(1500, 3000), decay: 0.004, amp: 0.7, noisy: 0.5 },
  ),

  // Each small bump knocks the worn link twice: once as the wheel rises and once as it drops.
  'sway-bar-link': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const tap = { hz: r.range(400, 900), decay: 0.008, amp: 0.6, noisy: 0.4 };
    everyBeat(n, r, r.range(2.5, 4), 0.7, (at) => {
      addClick(out, at, tap, r);
      const again = at + Math.floor(r.range(0.05, 0.09) * SAMPLE_RATE);
      if (again < n) addClick(out, again, { ...tap, amp: 0.4 }, r);
    });
    return out;
  },

  // A hollow thud on each bump, then softer ones as the body keeps bouncing.
  'worn-shocks': (n, r) => {
    const out = roadNoise(n, r, 0.12);
    const thud = { hz: r.range(70, 140), decay: 0.05, amp: 1, noisy: 0.25 };
    everyBeat(n, r, r.range(0.7, 1.1), 0.4, (at) => {
      addClick(out, at, thud, r);
      const bounce = r.range(0.45, 0.6);
      for (let k = 1; k < 3; k++) {
        const again = at + Math.floor(k * bounce * SAMPLE_RATE);
        if (again < n) addClick(out, again, { ...thud, amp: 0.45 / k }, r);
      }
    });
    return out;
  },

  // The broken coil ends meet: a clunk with a ringing twang after it.
  'broken-spring': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, r.range(0.8, 1.3), 0.5, (at) => {
      addClick(out, at, { hz: r.range(120, 240), decay: 0.025, amp: 0.8, noisy: 0.3 }, r);
      addClick(out, at, { hz: r.range(1200, 2600), decay: 0.06, amp: 0.25, noisy: 0.05 }, r);
    });
    return out;
  },

  // A loose plastic cover chatters a few times on every turn of the wheel.
  'wheel-cover-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const rattle = { hz: r.range(1500, 3500), decay: 0.003, amp: 0.4, noisy: 0.6 };
    everyBeat(n, r, r.range(6, 10), 0.15, (at) => {
      const hits = 2 + Math.floor(r.next() * 3);
      for (let h = 0; h < hits; h++) {
        const when = at + Math.floor(h * r.range(0.008, 0.02) * SAMPLE_RATE);
        if (when < n) addClick(out, when, { ...rattle, amp: rattle.amp * r.range(0.4, 1) }, r);
      }
    });
    return out;
  },

  // A flat tire: a heavy thump and a flap of rubber on every turn, over a loud rumble.
  'flat-tire': (n, r) => {
    const out = roadNoise(n, r, 0.18);
    const thump = { hz: r.range(50, 110), decay: 0.04, amp: 1, noisy: 0.3 };
    const flap = { hz: r.range(300, 700), decay: 0.01, amp: 0.35, noisy: 0.6 };
    everyBeat(n, r, r.range(4, 7), 0.04, (at) => {
      addClick(out, at, thump, r);
      addClick(out, Math.min(n - 1, at + Math.floor(0.02 * SAMPLE_RATE)), flap, r);
    });
    return out;
  },

  // A lump in the tread: one thump per turn, with a low wobble in time with it.
  'tire-separation': (n, r) => {
    const wheelHz = r.range(7, 11);
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, wheelHz, 0.02, (at) => addClick(out, at, { hz: r.range(60, 130), decay: 0.03, amp: 0.9, noisy: 0.25 }, r));
    const wobble = noiseBand(n, r, 'lowpass', 120, 0.7, 0.2);
    shape(wobble, (t) => 0.5 + 0.5 * Math.sin(TAU * wheelHz * t));
    return mix(out, wobble);
  },

  // After a bump the body bounces a few times, and the dry bushes squeak on each bounce.
  'leaf-spring-squeak': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    const bounce = r.range(1.2, 1.7);
    const squeak = tone(n, r, { hz: r.range(600, 1400), partials: [1, 0.5, 0.3], wobbleHz: r.range(20, 35), wobble: 0.05 });
    shape(squeak, (t) => smoothGate(t, bounce, 0.35) * Math.exp(-t / 3));
    return mix(out, squeak, 0.25);
  },

  // Turning at low speed: a light knock each time the wheel changes direction, and the steering motor whirring.
  'eps-column-knock': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.03);
    const turn = r.range(0.8, 1.2);
    const motor = tone(n, r, { hz: r.range(200, 400), partials: [1, 0.4], wobbleHz: 2, wobble: 0.03 });
    shape(motor, (t) => smoothGate(t, 1 / turn, 0.8));
    mix(out, motor, 0.04);
    const knock = { hz: r.range(300, 800), decay: 0.012, amp: 0.6, noisy: 0.3 };
    for (let k = 0; k * turn < n / SAMPLE_RATE; k++) addClick(out, Math.floor((k * turn + 0.05) * SAMPLE_RATE), knock, r);
    return out;
  },

  // Low-speed turns and bumps: a dull clunk at the wheel now and then.
  'tie-rod-end': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, r.range(1.2, 2), 0.5, (at) => addClick(out, at, { hz: r.range(150, 350), decay: 0.02, amp: 0.8, noisy: 0.35 }, r));
    return out;
  },

  // At speed, a loose plastic tray flaps in the wind and scrapes the road now and then.
  'loose-undertray': (n, r) => {
    const out = roadNoise(n, r, 0.15);
    const flap = burstEnvelope(n, r, r.range(8, 14), 0.5, 0.015);
    const flutter = noiseBand(n, r, 'bandpass', r.range(300, 700), 0.6, 0.25);
    for (let i = 0; i < n; i++) flutter[i] *= flap[i];
    const scrape = noiseBand(n, r, 'bandpass', r.range(1500, 3500), 0.6, 0.15);
    shape(scrape, (t) => smoothGate(t, r.range(0.4, 0.6), 0.25));
    return mix(mix(out, flutter), scrape);
  },

  // Turning the wheel one way and back while parked: a dry creak on each turn.
  'steering-column-creak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.015);
    const creak = tone(n, r, { hz: r.range(400, 900), partials: [1, 0.5, 0.3], wobbleHz: r.range(15, 30), wobble: 0.07 });
    shape(creak, (t) => smoothGate(t, r.range(0.45, 0.6), 0.55));
    return mix(out, creak, 0.2);
  },

  // Transmission and axle

  'transmission-whine': (n, r, engine) => {
    const whine = tone(n, r, { hz: r.range(450, 1200), partials: [1, 0.35, 0.2], wobbleHz: 0.5, wobble: 0.002, sweep: r.range(0.25, 0.5) });
    return mix(mix(roadNoise(n, r, 0.08), engineRun(n, r, engine, { rpm: 1800, level: 0.25 })), whine, 0.3);
  },

  'differential-howl': (n, r) => {
    const beatHz = r.range(0.4, 1);
    const howl = tone(n, r, { hz: r.range(260, 700), partials: [1, 0.3], wobbleHz: r.range(0.4, 0.9), wobble: 0.006 });
    shape(howl, (t) => 0.7 + 0.3 * Math.sin(TAU * beatHz * t));
    return mix(roadNoise(n, r, 0.12), howl, 0.3);
  },

  'u-joint': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    // A dry joint chirps once per driveshaft turn, and the slack clunks as the drive takes up.
    const chirp = tone(n, r, { hz: r.range(1800, 3200), partials: [1, 0.35], wobbleHz: r.range(4, 8), wobble: 0.01 });
    const shaftHz = r.range(3, 6);
    shape(chirp, (t) => smoothGate(t, shaftHz, 0.25));
    mix(out, chirp, 0.18);
    addClick(out, Math.floor(r.range(0.2, 0.5) * n), { hz: r.range(90, 200), decay: 0.035, amp: 1, noisy: 0.2 }, r);
    return out;
  },

  // The pedal goes down partway through, and the bearing whirrs until it comes back up.
  'clutch-release-bearing': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const whirr = tone(n, r, { hz: r.range(1400, 2800), partials: [1, 0.4, 0.2], wobbleHz: r.range(3, 8), wobble: 0.01 });
    const grit = noiseBand(n, r, 'bandpass', r.range(1500, 3000), 1.2, 0.06);
    const down = r.range(0.6, 1.2);
    const up = down + r.range(1.8, 2.4);
    const pedal = (t) => (t < down || t > up ? 0 : Math.min(1, (t - down) / 0.1, (up - t) / 0.1));
    shape(whirr, pedal);
    shape(grit, pedal);
    return mix(mix(out, whirr, 0.16), grit);
  },

  // A growl in neutral that stops when the clutch is pressed, because the shaft stops turning.
  'gearbox-input-bearing': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const shaftHz = order(rpm, 1);
    const growl = noiseBand(n, r, 'bandpass', r.range(400, 900), 0.8, 0.22);
    const hum = tone(n, r, { hz: shaftHz * r.range(18, 30), partials: [1, 0.5, 0.25], wobbleHz: 0.5, wobble: 0.004 });
    const down = r.range(2.2, 2.8);
    const clutch = (t) => (t < down ? 1 : Math.max(0, 1 - (t - down) / 0.15));
    shape(growl, (t) => (0.7 + 0.3 * Math.sin(TAU * shaftHz * t)) * clutch(t));
    shape(hum, clutch);
    return mix(mix(out, growl), hum, 0.08);
  },

  // One or two crunches as the lever goes into gear.
  'gear-grind': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 1.4, level: 0.55 });
    const crunch = noiseBand(n, r, 'bandpass', r.range(1500, 3200), 0.7, 0.45);
    const rough = noiseBand(n, r, 'lowpass', r.range(40, 90), 0.7, 0.5);
    const first = r.range(0.8, 1.4);
    const second = first + r.range(1.2, 1.8);
    const length = r.range(0.25, 0.5);
    const burst = (t, from) => (t < from || t > from + length ? 0 : Math.sin((Math.PI * (t - from)) / length));
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      crunch[i] *= Math.max(burst(t, first), 0.7 * burst(t, second)) * Math.max(0.1, 0.7 + rough[i]);
    }
    return mix(out, crunch);
  },

  // A metal rattle at idle, in time with the firing, that stops while the clutch is pressed.
  'dual-mass-flywheel': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const rattle = new Float32Array(n);
    const tap = { hz: r.range(600, 1400), decay: 0.006, amp: 0.55, noisy: 0.45 };
    everyBeat(n, r, order(rpm, engine.cylinders / 2), 0.25, (at) => {
      addClick(rattle, at, tap, r);
      const again = at + Math.floor(r.range(0.008, 0.02) * SAMPLE_RATE);
      if (again < n && r.next() < 0.7) addClick(rattle, again, { ...tap, amp: 0.35 }, r);
    });
    const down = r.range(2.2, 2.6);
    const up = down + r.range(0.8, 1.1);
    shape(rattle, (t) => (t > down && t < up ? 0.05 : 1));
    return mix(out, rattle);
  },

  // A dry pivot squeaks on the way down and again on the way up, with the engine off.
  'clutch-pedal-squeak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.02);
    const squeak = tone(n, r, { hz: r.range(700, 1400), partials: [1, 0.5, 0.25], wobbleHz: r.range(25, 40), wobble: 0.06 });
    const press = r.range(0.4, 0.7);
    const strokes = [press, press + r.range(1.3, 1.7), press + r.range(2.6, 3)];
    const length = r.range(0.35, 0.5);
    shape(squeak, (t) => {
      for (const from of strokes) if (t > from && t < from + length) return Math.sin((Math.PI * (t - from)) / length);
      return 0;
    });
    return mix(out, squeak, 0.25);
  },

  // A knock at crank speed at idle, which quietens once the gearbox is put in drive.
  'cracked-flexplate': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const knock = new Float32Array(n);
    clickTrain(knock, r, order(rpm, 1), 0.1, { hz: r.range(500, 1500), decay: 0.01, amp: 0.7, noisy: 0.4 });
    const drive = r.range(2.2, 2.6);
    shape(knock, (t) => (t < drive ? 1 : 0.25));
    return mix(out, knock);
  },

  // On the accelerator: a clunk, then a shudder while pulling, then another clunk on lifting off.
  'inner-cv-joint': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const press = r.range(0.4, 0.7);
    const lift = press + r.range(2, 2.4);
    const clunk = { hz: r.range(100, 220), decay: 0.03, amp: 1, noisy: 0.3 };
    addClick(out, Math.floor(press * SAMPLE_RATE), clunk, r);
    addClick(out, Math.min(n - 1, Math.floor(lift * SAMPLE_RATE)), { ...clunk, amp: 0.8 }, r);
    const shudder = noiseBand(n, r, 'lowpass', 120, 0.7, 0.35);
    const rate = r.range(15, 25);
    shape(shudder, (t) => (t > press && t < lift ? (0.5 + 0.5 * Math.sin(TAU * rate * t)) * Math.min(1, (t - press) / 0.4) : 0));
    return mix(out, shudder);
  },

  // The lever buzzes with the engine, then stops when a hand rests on it.
  'gear-lever-rattle': (n, r, engine, rpm) => {
    const fast = rpm * 1.8;
    const out = engineRun(n, r, engine, { rpm: fast, level: 0.5 });
    const buzz = new Float32Array(n);
    clickTrain(buzz, r, order(fast, engine.cylinders / 2), 0.05, { hz: r.range(800, 1800), decay: 0.003, amp: 0.4, noisy: 0.5 });
    const held = r.range(2.5, 3);
    shape(buzz, (t) => (t < held ? 1 : 0.05));
    return mix(out, buzz);
  },

  // A CVT pulling away: a smooth whine that climbs steadily, with no gear changes.
  'cvt-whine': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const whine = tone(n, r, { hz: r.range(600, 1100), partials: [1, 0.4, 0.2], sweep: 0.6, wobbleHz: 0.5, wobble: 0.004 });
    shape(whine, (t) => Math.min(1, 0.3 + t / 2));
    return mix(out, whine, 0.12);
  },

  // A clunk as the car pulls away, then a rumble from the middle that pulses with the shaft.
  'prop-shaft-bearing': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    addClick(out, Math.floor(r.range(0.2, 0.4) * SAMPLE_RATE), { hz: r.range(80, 180), decay: 0.03, amp: 0.9, noisy: 0.3 }, r);
    const rumble = noiseBand(n, r, 'lowpass', r.range(120, 200), 0.7, 0.3);
    const shaftHz = r.range(20, 35);
    shape(rumble, (t) => Math.min(1, t / 1.5) * (0.6 + 0.4 * Math.sin(TAU * shaftHz * t)));
    return mix(out, rumble);
  },

  // Heating and cabin

  'blower-motor': (n, r) => {
    const air = noiseBand(n, r, 'bandpass', r.range(700, 1400), 0.4, 0.12);
    const motor = tone(n, r, { hz: r.range(150, 320), partials: [1, 0.5, 0.35, 0.2], wobbleHz: r.range(0.3, 0.8), wobble: 0.004 });
    const debris = new Float32Array(n);
    clickTrain(debris, r, r.range(15, 30), 0.05, { hz: r.range(2000, 4000), decay: 0.002, amp: 0.25, noisy: 0.5 });
    return mix(mix(air, motor, 0.12), debris);
  },

  'blend-door-actuator': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 1500, 0.7, 0.01);
    const click = { hz: r.range(2000, 4000), decay: 0.003, amp: 0.7, noisy: 0.4 };
    const tap = { hz: r.range(300, 600), decay: 0.006, amp: 0.3, noisy: 0.2 };
    everyBeat(n, r, r.range(3, 7), 0.05, (at) => {
      addClick(out, at, click, r);
      addClick(out, at, tap, r);
    });
    return out;
  },

  'dash-rattle': (n, r) => {
    const rattle = new Float32Array(n);
    clickTrain(rattle, r, r.range(25, 50), 0.5, { hz: r.range(1500, 4000), decay: 0.002, amp: 0.5, noisy: 0.6 });
    const burstHz = r.range(0.8, 1.8);
    shape(rattle, (t) => smoothGate(t, burstHz, 0.35));
    return mix(roadNoise(n, r, 0.1), rattle);
  },

  'wind-whistle': (n, r) => {
    const gustHz = r.range(0.15, 0.4);
    const rush = noiseBand(n, r, 'bandpass', r.range(500, 1000), 0.5, 0.15);
    const whistle = tone(n, r, { hz: r.range(1500, 4000), partials: [1, 0.1], wobbleHz: r.range(0.5, 2), wobble: 0.01 });
    shape(whistle, (t) => 0.4 + 0.6 * Math.sin(TAU * gustHz * t) ** 2);
    return mix(mix(roadNoise(n, r, 0.1), rush), whistle, 0.12);
  },

  // Bubbles: short tones that rise in pitch as they pop, in uneven little clusters.
  'air-in-coolant': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 600, 0.7, 0.015);
    everyBeat(n, r, r.range(5, 9), 0.8, (at) => {
      const bubbles = 1 + Math.floor(r.next() * 3);
      for (let b = 0; b < bubbles; b++) {
        const start = at + Math.floor(r.range(0, 0.05) * SAMPLE_RATE);
        const hz = r.range(250, 700);
        const decay = r.range(0.01, 0.025);
        const amp = r.range(0.3, 0.8);
        const length = Math.min(Math.ceil(decay * 6 * SAMPLE_RATE), n - start);
        let phase = 0;
        for (let i = 0; i < length; i++) {
          const t = i / SAMPLE_RATE;
          phase += (TAU * hz * (1 + 4 * t)) / SAMPLE_RATE;
          out[start + i] += amp * Math.exp(-t / decay) * Math.sin(phase);
        }
      }
    });
    return out;
  },

  // The window motor runs, the worn regulator grinds as the glass moves, and a broken pulley clicks.
  'window-regulator': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.02);
    const from = r.range(0.3, 0.6);
    const to = from + r.range(2.4, 3);
    const travel = (t) => (t < from || t > to ? 0 : Math.min(1, (t - from) / 0.08, (to - t) / 0.08));
    const motor = tone(n, r, { hz: r.range(250, 400), partials: [1, 0.5, 0.3, 0.2], wobbleHz: 3, wobble: 0.03, sweep: -0.1 });
    const grind = noiseBand(n, r, 'bandpass', r.range(800, 1800), 0.8, 0.2);
    shape(motor, travel);
    shape(grind, (t) => travel(t) * (0.5 + 0.5 * Math.sin(TAU * 7 * t)));
    mix(mix(out, motor, 0.12), grind);
    const click = { hz: r.range(1500, 3000), decay: 0.004, amp: 0.5, noisy: 0.4 };
    everyBeat(n, r, r.range(3, 5), 0.3, (at) => {
      if (travel(at / SAMPLE_RATE) > 0.5) addClick(out, at, click, r);
    });
    return out;
  },

  // Rubber that sticks and slips across the glass: a fast judder and a squeak on every sweep.
  'wiper-chatter': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 500, 0.7, 0.03);
    const stroke = r.range(0.8, 1);
    const moving = (t) => {
      const position = (t / stroke) % 1;
      return position < 0.85 ? Math.sin((Math.PI * position) / 0.85) : 0;
    };
    const chatter = new Float32Array(n);
    clickTrain(chatter, r, r.range(18, 30), 0.25, { hz: r.range(300, 700), decay: 0.006, amp: 0.6, noisy: 0.3 });
    const squeak = tone(n, r, { hz: r.range(1200, 2400), partials: [1, 0.4], wobbleHz: 9, wobble: 0.03 });
    shape(chatter, moving);
    shape(squeak, (t) => moving(t) ** 2);
    return mix(mix(out, chatter), squeak, 0.06);
  },

  // The indicator's tick and tock, about twice as fast as normal.
  'indicator-fast': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.02);
    const rate = r.range(2.6, 3.2);
    const tick = { hz: r.range(2500, 4000), decay: 0.003, amp: 0.8, noisy: 0.3 };
    const tock = { hz: r.range(1500, 2500), decay: 0.003, amp: 0.6, noisy: 0.3 };
    everyBeat(n, r, rate, 0.01, (at) => {
      addClick(out, at, tick, r);
      const off = at + Math.floor((0.5 / rate) * SAMPLE_RATE);
      if (off < n) addClick(out, off, tock, r);
    });
    return out;
  },

  // The fan on high, straining through a packed filter: a rush with a thin whistle on top.
  'cabin-filter': (n, r) => {
    const rush = noiseBand(n, r, 'bandpass', r.range(500, 1100), 0.5, 0.22);
    const whistle = tone(n, r, { hz: r.range(1200, 2600), partials: [1, 0.2], wobbleHz: r.range(0.5, 1.5), wobble: 0.01 });
    const motor = tone(n, r, { hz: r.range(150, 260), partials: [1, 0.5], wobbleHz: 0.4, wobble: 0.004 });
    return mix(mix(rush, whistle, 0.07), motor, 0.03);
  },

  // Over broken road, loose things in the boot rattle and thump.
  'boot-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.12);
    everyBeat(n, r, r.range(1.5, 2.5), 0.6, (at) => {
      addClick(out, at, { hz: r.range(120, 260), decay: 0.02, amp: 0.6, noisy: 0.3 }, r);
      const hits = 2 + Math.floor(r.next() * 4);
      for (let h = 1; h <= hits; h++) {
        const when = at + Math.floor(h * r.range(0.02, 0.05) * SAMPLE_RATE);
        if (when < n) addClick(out, when, { hz: r.range(800, 2000), decay: 0.004, amp: r.range(0.15, 0.4), noisy: 0.5 }, r);
      }
    });
    return out;
  },

  // Locking twice: each time the tired motor buzzes and clicks without quite finishing.
  'door-lock-actuator': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.01);
    for (const from of [r.range(0.4, 0.7), r.range(2.2, 2.6)]) {
      const length = r.range(0.3, 0.5);
      const at = Math.floor(from * SAMPLE_RATE);
      const motor = tone(Math.floor(length * SAMPLE_RATE), r, { hz: r.range(200, 400), partials: [1, 0.6, 0.4], wobbleHz: 30, wobble: 0.05 });
      for (let i = 0; i < motor.length && at + i < n; i++) out[at + i] += 0.25 * motor[i];
      clickTrain(out.subarray(at, Math.min(n, at + motor.length)), r, r.range(15, 25), 0.3, { hz: r.range(1500, 3000), decay: 0.002, amp: 0.4, noisy: 0.4 });
    }
    return out;
  },

  // The door swings open with a slow creak, and later shuts with a thud.
  'door-hinge-creak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.008);
    const open = r.range(0.3, 0.5);
    const length = r.range(0.7, 1);
    const creak = tone(n, r, { hz: r.range(300, 700), partials: [1, 0.6, 0.4, 0.2], wobbleHz: r.range(18, 30), wobble: 0.08, sweep: 0.3 });
    shape(creak, (t) => (t < open || t > open + length ? 0 : Math.sin((Math.PI * (t - open)) / length)));
    mix(out, creak, 0.2);
    addClick(out, Math.floor(r.range(3, 3.4) * SAMPLE_RATE), { hz: r.range(60, 120), decay: 0.05, amp: 1, noisy: 0.4 }, r);
    return out;
  },

  // The wiper motor hums, and a worn joint knocks at each end of every sweep.
  'wiper-linkage': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 500, 0.7, 0.02);
    mix(out, tone(n, r, { hz: r.range(80, 140), partials: [1, 0.5, 0.3], wobbleHz: 1, wobble: 0.02 }), 0.04);
    const half = r.range(0.45, 0.55);
    const knock = { hz: r.range(200, 600), decay: 0.015, amp: 0.7, noisy: 0.35 };
    for (let k = 1; k * half < n / SAMPLE_RATE; k++) addClick(out, Math.floor(k * half * SAMPLE_RATE), knock, r);
    return out;
  },

  // Each bump makes a dry seat rail squeak.
  'seat-squeak': (n, r) => {
    const out = roadNoise(n, r, 0.08);
    const squeak = tone(n, r, { hz: r.range(700, 1500), partials: [1, 0.4], wobbleHz: r.range(20, 35), wobble: 0.06 });
    const bumps = burstEnvelope(n, r, r.range(0.8, 1.2), 0.4, 0.15);
    for (let i = 0; i < n; i++) squeak[i] *= bumps[i];
    return mix(out, squeak, 0.15);
  },

  // Overhead, the sunroof glass ticks and rattles in its frame over rough road.
  'sunroof-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, r.range(4, 8), 0.7, (at) => {
      addClick(out, at, { hz: r.range(1500, 4000), decay: 0.003, amp: r.range(0.2, 0.5), noisy: 0.5 }, r);
    });
    return out;
  },

  // Braking, and the water trapped in the door surges forward and back.
  'water-in-door': (n, r) => {
    const out = roadNoise(n, r, 0.05);
    const slosh = noiseBand(n, r, 'bandpass', r.range(150, 400), 0.9, 0.3);
    const stop = r.range(0.5, 0.9);
    const waveHz = r.range(2, 3);
    shape(slosh, (t) => (t < stop ? 0 : Math.exp(-(t - stop) / 0.9) * (0.5 + 0.5 * Math.sin(TAU * waveHz * (t - stop))) ** 2));
    return mix(out, slosh);
  },

  // Over bumps, the bonnet knocks on its catch.
  'bonnet-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    everyBeat(n, r, r.range(1.5, 2.5), 0.5, (at) => {
      addClick(out, at, { hz: r.range(300, 900), decay: 0.008, amp: 0.6, noisy: 0.4 }, r);
      const again = at + Math.floor(r.range(0.02, 0.04) * SAMPLE_RATE);
      if (again < n) addClick(out, again, { hz: r.range(300, 900), decay: 0.006, amp: 0.3, noisy: 0.4 }, r);
    });
    return out;
  },

  // A loose bumper buzzes and chatters in the airflow.
  'bumper-rattle': (n, r) => {
    const out = roadNoise(n, r, 0.12);
    const buzz = burstEnvelope(n, r, r.range(6, 12), 0.6, 0.01);
    const plastic = noiseBand(n, r, 'bandpass', r.range(1000, 2500), 0.8, 0.2);
    for (let i = 0; i < n; i++) plastic[i] *= buzz[i];
    return mix(out, plastic);
  },

  // Normal sounds

  'hot-exhaust-ticking': (n, r) => {
    // Engine off: near silence, and sparse ticks of different sizes as the metal cools.
    const out = noiseBand(n, r, 'lowpass', 1200, 0.7, 0.004);
    everyBeat(n, r, r.range(2, 4), 0.9, (at) => {
      addClick(out, at, { hz: r.range(2500, 7000), decay: 0.002, amp: r.range(0.2, 1), noisy: 0.3 }, r);
    });
    return out;
  },

  'fan-after-shutoff': (n, r) => {
    const rush = noiseBand(n, r, 'bandpass', r.range(400, 900), 0.5, 0.2);
    const blades = tone(n, r, { hz: r.range(120, 300), partials: [1, 0.4, 0.2], wobbleHz: 0.3, wobble: 0.005 });
    const motor = tone(n, r, { hz: r.range(900, 1800), wobbleHz: 0.5, wobble: 0.003 });
    return mix(mix(rush, blades, 0.1), motor, 0.02);
  },

  'injector-tick': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.7 }),
    r,
    order(rpm, engine.cylinders / 2),
    0.005,
    { hz: r.range(4000, 7000), decay: 0.0015, amp: 0.35, noisy: 0.2 },
  ),

  'abs-self-test': (n, r) => {
    const out = roadNoise(n, r, 0.06);
    // Once, about a second in: the pump runs briefly, with a valve click at each end.
    const from = Math.floor(r.range(0.25, 0.4) * n);
    const length = Math.floor(r.range(0.4, 0.8) * SAMPLE_RATE);
    const pump = tone(length, r, { hz: r.range(100, 180), partials: [1, 0.7, 0.5, 0.35, 0.2], wobbleHz: 12, wobble: 0.03 });
    for (let i = 0; i < length && from + i < n; i++) {
      const fade = Math.min(1, i / 400, (length - i) / 400);
      out[from + i] += 0.5 * fade * pump[i];
    }
    const valve = { hz: r.range(1500, 3000), decay: 0.003, amp: 0.6, noisy: 0.4 };
    addClick(out, from, valve, r);
    addClick(out, Math.min(n - 1, from + length), valve, r);
    return out;
  },

  // The pads wipe the rust off, so each turn of the wheel scrapes a little more quietly.
  'rusty-brakes': (n, r) => {
    const wheelHz = r.range(2, 4);
    const scrape = noiseBand(n, r, 'bandpass', r.range(1200, 2600), 0.6, 0.22);
    shape(scrape, (t) => (0.6 + 0.4 * Math.sin(TAU * wheelHz * t)) * Math.exp(-t / 2.5));
    return mix(roadNoise(n, r, 0.06), scrape);
  },
  // Boost, then lifting off: the engine quietens, the valve lets out a whoosh, and the turbo's whistle falls away.
  'turbo-blow-off': (n, r, engine) => {
    const out = engineRun(n, r, engine, { rpm: r.range(2500, 3300), level: 0.7 });
    const lift = r.range(1.2, 1.6);
    shape(out, (t) => (t < lift ? 1 : 0.55));
    const whoosh = noiseBand(n, r, 'bandpass', r.range(1500, 3500), 0.5, 0.3);
    shape(whoosh, (t) => (t < lift ? 0 : Math.min(1, (t - lift) / 0.02) * Math.exp(-(t - lift) / 0.18)));
    const whistle = tone(n, r, { hz: r.range(3000, 5000), partials: [1, 0.1], sweep: -0.6 });
    shape(whistle, (t) => (t < lift ? 0.25 : 0.25 * Math.exp(-(t - lift) / 0.6)));
    return mix(mix(out, whoosh), whistle, 0.04);
  },

  // The car stops, and the fuel surges forward and back a few times before it settles.
  'fuel-slosh': (n, r) => {
    const out = roadNoise(n, r, 0.05);
    const slosh = noiseBand(n, r, 'bandpass', r.range(200, 450), 0.9, 0.3);
    const stop = r.range(0.4, 0.8);
    const waveHz = r.range(1.4, 2.2);
    shape(slosh, (t) => (t < stop ? 0 : Math.exp(-(t - stop) / 1.2) * (0.5 + 0.5 * Math.sin(TAU * waveHz * (t - stop))) ** 2));
    return mix(out, slosh);
  },
  // Reversing: straight-cut gears sing, rising as the car picks up speed.
  'reverse-gear-whine': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 1.3, level: 0.55 });
    const whine = tone(n, r, { hz: r.range(500, 900), partials: [1, 0.4, 0.2], sweep: 0.35, wobbleHz: 0.6, wobble: 0.005 });
    shape(whine, (t) => Math.min(1, t / 0.6));
    return mix(out, whine, 0.12);
  },

  // One click as the compressor clutch pulls in, and the engine note dips slightly under the load.
  'ac-clutch-click': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.55 });
    const at = Math.floor(r.range(1.2, 1.8) * SAMPLE_RATE);
    shape(out, (t) => (t * SAMPLE_RATE > at ? 0.92 : 1));
    addClick(out, at, { hz: r.range(1500, 3000), decay: 0.006, amp: 1.2, noisy: 0.35 }, r);
    addClick(out, Math.min(n - 1, at + Math.floor(0.004 * SAMPLE_RATE)), { hz: r.range(400, 800), decay: 0.01, amp: 0.6, noisy: 0.2 }, r);
    return out;
  },

  // Key on, engine off: the pump in the tank hums for two or three seconds and stops.
  'fuel-pump-prime': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 300, 0.7, 0.01);
    const from = r.range(0.3, 0.5);
    const to = from + r.range(2, 2.6);
    const on = (t) => (t < from || t > to ? 0 : Math.min(1, (t - from) / 0.05, (to - t) / 0.15));
    const pump = tone(n, r, { hz: r.range(140, 260), partials: [1, 0.6, 0.4, 0.3, 0.2], wobbleHz: r.range(6, 12), wobble: 0.01 });
    const whine = tone(n, r, { hz: r.range(1500, 3000), wobbleHz: 3, wobble: 0.004 });
    shape(pump, on);
    shape(whine, on);
    return mix(mix(out, pump, 0.12), whine, 0.02);
  },

  // Switched off: refrigerant hisses through the valve as the pressures even out, with a gurgle or two.
  'ac-hiss-off': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 300, 0.7, 0.008);
    const stop = r.range(0.3, 0.5);
    const hiss = noiseBand(n, r, 'bandpass', r.range(3000, 6000), 0.5, 0.25);
    shape(hiss, (t) => (t < stop ? 0 : Math.min(1, (t - stop) / 0.1) * Math.exp(-(t - stop) / 1.8)));
    const gulp = { hz: r.range(300, 600), decay: 0.02, amp: 0.15, noisy: 0.1 };
    everyBeat(n, r, r.range(3, 6), 0.8, (at) => {
      const t = at / SAMPLE_RATE;
      if (t > stop + 0.3 && t < stop + 1.5) addClick(out, at, gulp, r);
    });
    return mix(out, hiss);
  },
  // Tire hum on a smooth road, then the same speed on rough concrete: louder and rougher.
  'road-noise': (n, r) => {
    const out = noiseBand(n, r, 'bandpass', r.range(600, 1100), 0.5, 0.25);
    const change = r.range(1.6, 2.2);
    shape(out, (t) => 0.5 + 0.5 * Math.min(1, Math.max(0, (t - change) / 0.3)));
    return mix(out, roadNoise(n, r, 0.12));
  },

  // Rolling slowly after reversing: one light click as the pads shift in the caliper.
  'brake-pad-shift': (n, r) => {
    const out = roadNoise(n, r, 0.04);
    const at = Math.floor(r.range(1, 1.5) * SAMPLE_RATE);
    addClick(out, at, { hz: r.range(1000, 2000), decay: 0.004, amp: 0.8, noisy: 0.4 }, r);
    addClick(out, at, { hz: r.range(150, 300), decay: 0.015, amp: 0.4, noisy: 0.2 }, r);
    return out;
  },

  // The door opens, and the AMT's pump whirrs for a couple of seconds, with a click at each end.
  'amt-actuator': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 300, 0.7, 0.008);
    const from = r.range(0.4, 0.6);
    const to = from + r.range(1.6, 2.2);
    const on = (t) => (t < from || t > to ? 0 : Math.min(1, (t - from) / 0.05, (to - t) / 0.1));
    const pump = tone(n, r, { hz: r.range(400, 900), partials: [1, 0.5, 0.3], wobbleHz: r.range(8, 15), wobble: 0.02 });
    shape(pump, on);
    mix(out, pump, 0.1);
    const click = { hz: r.range(1500, 2500), decay: 0.003, amp: 0.5, noisy: 0.3 };
    addClick(out, Math.floor(from * SAMPLE_RATE), click, r);
    addClick(out, Math.min(n - 1, Math.floor(to * SAMPLE_RATE)), click, r);
    return out;
  },

  // A cold engine idling fast and a little loud, easing down as it warms.
  'cold-start-idle': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 1.45, level: 0.8 });
    return shape(out, (t) => 1 - 0.05 * t);
  },
  // A hard stop on a wet road: the ABS pump buzzes and its valves chatter while the pedal pulses.
  'abs-working': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const from = r.range(0.4, 0.7);
    const to = from + r.range(1.6, 2.2);
    const on = (t) => (t < from || t > to ? 0 : 1);
    const pump = tone(n, r, { hz: r.range(100, 180), partials: [1, 0.7, 0.5, 0.35], wobbleHz: 14, wobble: 0.04 });
    shape(pump, on);
    mix(out, pump, 0.2);
    everyBeat(n, r, r.range(12, 18), 0.1, (at) => {
      if (on(at / SAMPLE_RATE)) addClick(out, at, { hz: r.range(1200, 2500), decay: 0.003, amp: 0.4, noisy: 0.4 }, r);
    });
    return out;
  },

  // Holding the wheel at full lock: the power steering pump groans until the wheel comes back.
  'power-steering-full-lock': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.55 });
    const groan = tone(n, r, { hz: r.range(300, 600), partials: [1, 0.6, 0.4, 0.2], wobbleHz: r.range(3, 7), wobble: 0.03 });
    const from = r.range(0.8, 1.2);
    const to = from + r.range(1.4, 1.8);
    shape(groan, (t) => (t < from || t > to ? 0 : Math.min(1, (t - from) / 0.15, (to - t) / 0.15)));
    return mix(out, groan, 0.12);
  },

  // Creeping round a painted car park floor: the tires squeal as they twist.
  'tire-squeal-floors': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.03);
    const squeal = tone(n, r, { hz: r.range(800, 1600), partials: [1, 0.5, 0.3], wobbleHz: r.range(8, 14), wobble: 0.04 });
    shape(squeal, (t) => smoothGate(t, r.range(0.5, 0.7), 0.6));
    return mix(out, squeal, 0.15);
  },

  // A diesel regenerating its filter: the idle sits a little high and the fan rushes.
  'dpf-regen': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 1.25, level: 0.7 });
    return mix(out, noiseBand(n, r, 'bandpass', r.range(400, 900), 0.5, 0.2));
  },

  // A cold diesel: the usual combustion knock, louder until the engine warms up.
  'diesel-cold-clatter': (n, r, engine, rpm) => {
    const fast = rpm * 1.15;
    const out = engineRun(n, r, engine, { rpm: fast, level: 0.8 });
    const knock = new Float32Array(n);
    clickTrain(knock, r, order(fast, engine.cylinders / 2), 0.04, { hz: r.range(1500, 2800), decay: 0.004, amp: 0.5, noisy: 0.6 });
    return mix(out, knock);
  },

  // Accelerating on a turbo engine: a soft whistle rising with the boost, nothing more.
  'turbo-whistle-normal': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 2, level: 0.7 });
    const whistle = tone(n, r, { hz: r.range(3000, 5000), partials: [1, 0.1], sweep: 0.5 });
    shape(whistle, (t) => Math.min(1, t / 2));
    return mix(out, whistle, 0.025);
  },

  // Stopped at the lights in silence, then a short starter whirr and the engine runs again.
  'stop-start': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.7 });
    const restart = r.range(1.2, 1.6);
    shape(out, (t) => (t < restart + 0.35 ? 0 : Math.min(1, (t - restart - 0.35) / 0.1)));
    const whirr = tone(n, r, { hz: r.range(150, 250), partials: [1, 0.6, 0.4], wobbleHz: 9, wobble: 0.08 });
    shape(whirr, (t) => (t < restart || t > restart + 0.4 ? 0 : 1));
    return mix(mix(out, whirr, 0.3), noiseBand(n, r, 'lowpass', 300, 0.7, 0.01));
  },

  // Rolling backwards slowly and stopping: one short squeak from the brakes.
  'reverse-brake-squeak': (n, r) => {
    const out = roadNoise(n, r, 0.04);
    const squeak = tone(n, r, { hz: r.range(1500, 3000), partials: [1, 0.3], wobbleHz: r.range(5, 10), wobble: 0.02 });
    const at = r.range(1.4, 2);
    const length = r.range(0.4, 0.7);
    shape(squeak, (t) => (t < at || t > at + length ? 0 : Math.sin((Math.PI * (t - at)) / length)));
    return mix(out, squeak, 0.1);
  },

  // Standing behind the car: the parking sensors' faint, fast ticking.
  'parking-sensor-tick': (n, r) => clickTrain(
    noiseBand(n, r, 'lowpass', 400, 0.7, 0.01),
    r,
    r.range(15, 25),
    0.02,
    { hz: r.range(3000, 6000), decay: 0.001, amp: 0.3, noisy: 0.3 },
  ),

  // Leaving park on a slope: one solid clunk as the car settles onto its brakes.
  'park-pawl-clunk': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 400, 0.7, 0.02);
    addClick(out, Math.floor(r.range(1.2, 1.8) * SAMPLE_RATE), { hz: r.range(80, 160), decay: 0.04, amp: 1, noisy: 0.3 }, r);
    return out;
  },

  // An electric car pulling away: a synthetic hum rising with speed, then fading out above town speed.
  'ev-warning-hum': (n, r) => {
    const out = roadNoise(n, r, 0.05);
    shape(out, (t) => 0.4 + 0.6 * Math.min(1, t / 3));
    const hum = tone(n, r, { hz: r.range(300, 500), partials: [1, 0.5, 0.33, 0.25], sweep: 0.5, wobbleHz: 0.8, wobble: 0.01 });
    shape(hum, (t) => Math.min(1, t / 0.3) * Math.max(0, Math.min(1, (3.4 - t) / 0.8)));
    return mix(out, hum, 0.12);
  },

  // Added sounds. Each one follows the description of its fault.

  // After switching off: drips of coolant sizzle on the hot exhaust.
  'coolant-leak': (n, r) => {
    const out = noiseBand(n, r, 'highpass', r.range(2500, 4000), 0.7, 0.05);
    everyBeat(n, r, r.range(1.5, 3), 0.6, (at) => {
      const length = Math.min(Math.floor(r.range(0.15, 0.4) * SAMPLE_RATE), n - at);
      if (length < 64) return;
      const sizzle = noiseBand(length, r, 'bandpass', r.range(3000, 6000), 0.8, 0.5);
      for (let i = 0; i < length; i++) out[at + i] += sizzle[i] * Math.exp(-i / (0.12 * SAMPLE_RATE));
    });
    return out;
  },

  // A sticking valve upsets the idle: the engine lumps and stumbles, with puffs of soot.
  'egr-valve': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.7, misfire: true });
    const lump = noiseBand(n, r, 'lowpass', 2, 0.7, 0.25);
    for (let i = 0; i < n; i++) out[i] *= Math.max(0.4, 1 + lump[i]);
    const puff = { hz: r.range(500, 1100), decay: 0.012, amp: 0.4, noisy: 0.8 };
    everyBeat(n, r, order(rpm, 0.25), 0.4, (at) => addClick(out, at, puff, r));
    const rattle = new Float32Array(n);
    clickTrain(rattle, r, r.range(18, 30), 0.5, { hz: r.range(1200, 2500), decay: 0.002, amp: 0.15, noisy: 0.6 });
    return mix(out, rattle);
  },

  // Revving up with boost hissing away, then a flutter as the throttle closes.
  'diverter-valve': (n, r, engine, rpm) => {
    const lift = r.range(2, 2.4);
    const out = engineRun(n, r, engine, { rpm: rpm * 2.4, level: 0.6 });
    shape(out, (t) => (t < lift ? 0.5 + (0.5 * t) / lift : Math.max(0.35, 1 - (t - lift) * 0.8)));
    const hiss = noiseBand(n, r, 'highpass', r.range(2500, 4000), 0.7, 0.12);
    shape(hiss, (t) => (t < lift ? t / lift : 0));
    const flutter = noiseBand(n, r, 'bandpass', r.range(250, 600), 0.6, 0.5);
    const flutterHz = r.range(12, 20);
    shape(flutter, (t) => (t < lift ? 0 : Math.exp(-(t - lift) / 0.35) * smoothGate(t, flutterHz, 0.5)));
    return mix(mix(out, hiss), flutter);
  },

  // Accelerating: air rushes through the crack with a raspy roar and a thin whistle.
  'intake-resonator': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 2.5, level: 0.3 });
    const pull = (t) => Math.min(1, 0.25 + t / 1.5);
    const roar = noiseBand(n, r, 'bandpass', r.range(180, 450), 0.5, 0.6);
    const rasp = noiseBand(n, r, 'bandpass', r.range(1200, 2200), 0.7, 0.12);
    const whistle = tone(n, r, { hz: r.range(2200, 3200), partials: [1, 0.15], sweep: 0.25 });
    shape(roar, pull);
    shape(rasp, pull);
    shape(whistle, pull);
    return mix(mix(mix(out, roar), rasp), whistle, 0.04);
  },

  // Under load, sharp uneven snaps as the spark jumps, over a stumbling engine.
  'ignition-coil-arcing': (n, r, engine, rpm) => {
    const speed = rpm * 1.6;
    const out = engineRun(n, r, engine, { rpm: speed, level: 0.7, misfire: true });
    everyBeat(n, r, order(speed, 0.5) * r.range(0.4, 0.7), 0.6, (at) => {
      addClick(out, at, { hz: r.range(3000, 5000), decay: 0.0012, amp: r.range(0.5, 0.9), noisy: 0.85 }, r);
    });
    return out;
  },

  // A small solenoid ticking at its own pace, whatever the engine is doing.
  'purge-valve': (n, r, engine, rpm) => clickTrain(
    engineRun(n, r, engine, { rpm, level: 0.5 }),
    r,
    r.range(8, 14),
    0.01,
    { hz: r.range(1800, 3200), decay: 0.003, amp: 0.55, noisy: 0.35 },
  ),

  // Gas escaping past one injector: a chuff once per cycle of that cylinder.
  'injector-seal': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.7 });
    const chuff = noiseBand(n, r, 'bandpass', r.range(600, 1400), 0.7, 0.45);
    const envelope = burstEnvelope(n, r, order(rpm, 0.5), 0.02, 0.03);
    for (let i = 0; i < n; i++) chuff[i] *= envelope[i];
    return mix(out, chuff);
  },

  // High-pressure gas: a steady jet hiss, engine off.
  'cng-leak': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 500, 0.7, 0.01);
    const hiss = noiseBand(n, r, 'highpass', r.range(3000, 5000), 0.7, 0.25);
    shape(hiss, (t) => 0.85 + 0.15 * Math.sin(TAU * 0.3 * t));
    const jet = noiseBand(n, r, 'bandpass', r.range(5000, 7000), 2, 0.08);
    return mix(mix(out, hiss), jet);
  },

  // The tensioner arm bounces with the engine pulses and chatters, in waves as the belt flaps.
  'belt-tensioner': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm, level: 0.6 });
    const rattle = new Float32Array(n);
    everyBeat(n, r, order(rpm, engine.cylinders / 2), 0.25, (at) => {
      addClick(rattle, at, { hz: r.range(900, 2200), decay: 0.004, amp: r.range(0.25, 0.55), noisy: 0.5 }, r);
    });
    const flapHz = r.range(0.6, 1.4);
    shape(rattle, (t) => 0.45 + 0.55 * Math.abs(Math.sin(Math.PI * flapHz * t)));
    return mix(out, rattle);
  },

  // A wobbling crankshaft pulley: a once-per-turn rattle and sway, with the belt chirping.
  'harmonic-balancer': (n, r, engine, rpm) => {
    const crankHz = order(rpm, 1);
    const out = engineRun(n, r, engine, { rpm, level: 0.7 });
    shape(out, (t) => 0.8 + 0.2 * Math.sin(TAU * crankHz * t));
    clickTrain(out, r, crankHz, 0.08, { hz: r.range(300, 700), decay: 0.01, amp: 0.5, noisy: 0.4 });
    const chirp = tone(n, r, { hz: r.range(1800, 2800), partials: [1, 0.4] });
    shape(chirp, (t) => smoothGate(t, crankHz / 4, 0.25));
    return mix(out, chirp, 0.08);
  },

  // The fan spins up and a blade flicks its cover once a turn.
  'fan-blade-hitting': (n, r) => {
    const air = noiseBand(n, r, 'bandpass', r.range(500, 1000), 0.5, 0.15);
    const motor = tone(n, r, { hz: r.range(120, 200), partials: [1, 0.4] });
    const ticks = new Float32Array(n);
    clickTrain(ticks, r, r.range(25, 45), 0.03, { hz: r.range(1500, 3500), decay: 0.0025, amp: 0.5, noisy: 0.5 });
    const spinUp = (t) => Math.min(1, 0.2 + t / 1.2);
    shape(air, spinUp);
    shape(motor, spinUp);
    shape(ticks, spinUp);
    return mix(mix(air, motor, 0.05), ticks);
  },

  // A rough bearing spinning at about three times engine speed: a gritty growl.
  'alternator-bearing': (n, r, engine, rpm) => {
    const spinHz = order(rpm, r.range(2.5, 3));
    const growl = noiseBand(n, r, 'bandpass', r.range(1500, 3000), 1, 0.22);
    const rough = noiseBand(n, r, 'lowpass', 40, 0.7, 0.4);
    for (let i = 0; i < n; i++) {
      growl[i] *= Math.max(0.2, 0.7 + rough[i]) * (0.8 + 0.2 * Math.sin((TAU * spinHz * i) / SAMPLE_RATE));
    }
    const rumble = noiseBand(n, r, 'bandpass', r.range(250, 450), 0.8, 0.12);
    return mix(mix(engineRun(n, r, engine, { rpm, level: 0.7 }), growl), rumble);
  },

  // Bursts of fast relay chatter from a fuse box.
  'relay-clicking': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 1200, 0.7, 0.008);
    const chatter = new Float32Array(n);
    clickTrain(chatter, r, r.range(5, 9), 0.1, { hz: r.range(2500, 4500), decay: 0.002, amp: 0.8, noisy: 0.5 });
    const burstHz = r.range(0.3, 0.45);
    shape(chatter, (t) => (smoothGate(t, burstHz, 0.8) > 0 ? 1 : 0));
    return mix(out, chatter);
  },

  // Fizzing: a soft hiss full of tiny bubble pops.
  'battery-boiling': (n, r) => {
    const out = noiseBand(n, r, 'highpass', r.range(3000, 4500), 0.7, 0.06);
    const pops = new Float32Array(n);
    clickTrain(pops, r, r.range(40, 90), 0.9, { hz: r.range(1500, 4000), decay: 0.0015, amp: 0.35, noisy: 0.3 });
    return mix(out, pops);
  },

  // The starter whirrs up freely: no cranking beat, just a rising whine, then it winds down.
  'starter-spins': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 800, 0.7, 0.01);
    const on = r.range(0.4, 0.6);
    const off = r.range(2.6, 3.2);
    const whine = tone(n, r, { hz: r.range(500, 800), partials: [1, 0.5, 0.3], sweep: 0.6 });
    shape(whine, (t) => (t < on ? 0 : t < off ? Math.min(1, (t - on) / 0.15) : Math.exp(-(t - off) / 0.25)));
    mix(out, whine, 0.3);
    const grind = noiseBand(n, r, 'bandpass', r.range(1500, 3000), 0.8, 0.4);
    shape(grind, (t) => (t >= on && t < on + 0.12 ? 1 : 0));
    return mix(out, grind);
  },

  // Turning at low speed: a dry creak as the joint moves, and now and then a clunk.
  'ball-joint': (n, r) => {
    const out = roadNoise(n, r, 0.03);
    const creak = new Float32Array(n);
    clickTrain(creak, r, r.range(20, 40), 0.5, { hz: r.range(250, 600), decay: 0.005, amp: 0.5, noisy: 0.65 });
    const moveHz = r.range(0.4, 0.7);
    shape(creak, (t) => smoothGate(t, moveHz, 0.55));
    mix(out, creak);
    const clunk = { hz: r.range(100, 220), decay: 0.03, amp: 0.8, noisy: 0.2 };
    everyBeat(n, r, r.range(0.4, 0.8), 0.4, (at) => addClick(out, at, clunk, r));
    return out;
  },

  // One clunk as you brake, another as you pull away.
  'control-arm-bushing': (n, r) => {
    const out = roadNoise(n, r, 0.05);
    shape(out, (t) => 0.4 + 0.3 * Math.sin((Math.PI * t) / 2));
    const clunk = { hz: r.range(90, 200), decay: 0.035, amp: 1, noisy: 0.15 };
    for (const at of [r.range(0.5, 0.9), r.range(2.3, 2.8)]) addClick(out, Math.floor(at * SAMPLE_RATE), clunk, r);
    return out;
  },

  // Small bumps knock the shock against the body, sometimes twice.
  'rear-shock-mount': (n, r) => {
    const out = roadNoise(n, r, 0.06);
    const knock = { hz: r.range(180, 450), decay: 0.01, amp: 0.8, noisy: 0.55 };
    const echo = { ...knock, amp: 0.4 };
    everyBeat(n, r, r.range(2, 4), 0.5, (at) => {
      addClick(out, at, knock, r);
      if (r.next() < 0.5) addClick(out, Math.min(n - 1, at + Math.floor(r.range(0.04, 0.08) * SAMPLE_RATE)), echo, r);
    });
    return out;
  },

  // The compressor hums, stops, and the leaking air spring hisses on.
  'air-suspension': (n, r) => {
    const hum = tone(n, r, { hz: r.range(90, 140), partials: [1, 0.6, 0.4, 0.2], wobbleHz: r.range(8, 14), wobble: 0.02 });
    const stop = r.range(1.8, 2.2);
    shape(hum, (t) => (t < stop ? Math.min(1, t / 0.2) : 0));
    const hiss = noiseBand(n, r, 'highpass', r.range(2000, 3500), 0.7, 0.18);
    shape(hiss, (t) => (t < stop ? 0.15 : 1));
    return mix(mix(noiseBand(n, r, 'lowpass', 600, 0.7, 0.01), hum, 0.05), hiss);
  },

  // Turning the wheel: a scratchy rub inside it, with small clicks.
  'clock-spring': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 900, 0.7, 0.01);
    const turnHz = r.range(0.4, 0.6);
    const rub = noiseBand(n, r, 'bandpass', r.range(1500, 3000), 0.9, 0.04);
    shape(rub, (t) => smoothGate(t, turnHz, 0.6));
    mix(out, rub);
    const tick = { hz: r.range(2500, 4000), decay: 0.0018, amp: 0.45, noisy: 0.4 };
    everyBeat(n, r, r.range(4, 8), 0.4, (at) => {
      if (smoothGate(at / SAMPLE_RATE, turnHz, 0.6) > 0.2) addClick(out, at, tick, r);
    });
    return out;
  },

  // A heavier road hum, then the soft tire squeals through a gentle turn.
  'low-tire-pressure': (n, r) => {
    const out = roadNoise(n, r, 0.12);
    mix(out, noiseBand(n, r, 'bandpass', r.range(250, 450), 0.6, 0.08));
    const squeal = tone(n, r, { hz: r.range(700, 1100), partials: [1, 0.5, 0.2], wobbleHz: r.range(4, 8), wobble: 0.02 });
    const start = r.range(0.5, 0.8);
    shape(squeal, (t) => (t < start ? 0 : Math.min(1, (t - start) / 0.3) * Math.max(0, Math.min(1, (3.8 - t) / 0.4))));
    return mix(out, squeal, 0.2);
  },

  // On full lock, the tire brushes the liner once a turn of the wheel.
  'tire-rubbing': (n, r) => {
    const out = roadNoise(n, r, 0.06);
    const wheelHz = r.range(2.5, 4.5);
    const rub = noiseBand(n, r, 'bandpass', r.range(600, 1400), 0.6, 0.3);
    shape(rub, (t) => (0.55 + 0.45 * Math.sin(TAU * wheelHz * t)) * Math.min(1, 0.3 + t));
    return mix(out, rub);
  },

  // The revs flare up and keep climbing while the car barely gains speed.
  'slipping-clutch': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 3, level: 0.7 });
    shape(out, (t) => 0.5 + 0.5 * Math.min(1, t / 1.5));
    const flare = tone(n, r, { hz: order(rpm * 2, engine.cylinders / 2), partials: [1, 0.5, 0.3], sweep: 0.8 });
    shape(flare, (t) => Math.min(1, t / 0.8));
    const roar = noiseBand(n, r, 'bandpass', r.range(150, 400), 0.5, 0.35);
    shape(roar, (t) => 0.4 + 0.6 * Math.min(1, t / 1.5));
    return mix(mix(out, roar), flare, 0.03);
  },

  // A clunk and click as the drive takes up, pulling away and again on a change of direction.
  'loose-axle-nut': (n, r) => {
    const out = roadNoise(n, r, 0.05);
    shape(out, (t) => Math.min(1, 0.3 + t / 3));
    const clunk = { hz: r.range(120, 260), decay: 0.025, amp: 1, noisy: 0.2 };
    const click = { hz: r.range(1500, 2800), decay: 0.006, amp: 0.5, noisy: 0.3 };
    for (const at of [r.range(0.3, 0.6), r.range(2.4, 2.8)]) {
      const i = Math.floor(at * SAMPLE_RATE);
      addClick(out, i, clunk, r);
      addClick(out, i + Math.floor(0.03 * SAMPLE_RATE), click, r);
    }
    return out;
  },

  // A gear and chain whine from under the middle, rising with road speed.
  'transfer-case': (n, r) => {
    const out = roadNoise(n, r, 0.1);
    const whine = tone(n, r, { hz: r.range(400, 700), partials: [1, 0.4, 0.2], sweep: 0.3, wobbleHz: 0.5, wobble: 0.005 });
    const growl = noiseBand(n, r, 'bandpass', r.range(250, 500), 0.9, 0.08);
    return mix(mix(out, whine, 0.1), growl);
  },

  // The fan blows, and water sloshes and gurgles behind the dashboard on each turn.
  'blocked-ac-drain': (n, r) => {
    const out = noiseBand(n, r, 'bandpass', r.range(700, 1300), 0.4, 0.06);
    const slosh = noiseBand(n, r, 'bandpass', r.range(200, 450), 1.2, 0.35);
    const turnHz = r.range(0.35, 0.6);
    shape(slosh, (t) => smoothGate(t, turnHz, 0.4));
    mix(out, slosh);
    const bubble = { hz: r.range(400, 900), decay: 0.01, amp: 0.25, noisy: 0.1 };
    everyBeat(n, r, r.range(5, 10), 0.7, (at) => {
      if (smoothGate(at / SAMPLE_RATE, turnHz, 0.4) > 0.3) addClick(out, at, bubble, r);
    });
    return out;
  },

  // Rubbery squeaks as the body flexes over bumps.
  'door-seal-squeak': (n, r) => {
    const out = roadNoise(n, r, 0.07);
    everyBeat(n, r, r.range(0.8, 1.5), 0.4, (at) => {
      const length = Math.min(Math.floor(r.range(0.12, 0.25) * SAMPLE_RATE), n - at);
      if (length < 64) return;
      const squeak = tone(length, r, { hz: r.range(900, 1600), partials: [1, 0.5, 0.25], wobbleHz: r.range(20, 40), wobble: 0.05 });
      for (let i = 0; i < length; i++) out[at + i] += 0.12 * squeak[i] * Math.sin((Math.PI * i) / length);
    });
    return out;
  },

  // The washer pump buzzes for a couple of seconds with nothing to pump.
  'washer-pump': (n, r) => {
    const out = noiseBand(n, r, 'lowpass', 800, 0.7, 0.01);
    const on = r.range(0.5, 0.8);
    const off = on + r.range(1.8, 2.4);
    const pump = tone(n, r, { hz: r.range(250, 450), partials: [1, 0.6, 0.4, 0.25], wobbleHz: r.range(15, 30), wobble: 0.01 });
    shape(pump, (t) => (t < on || t > off ? 0 : Math.min(1, (t - on) / 0.05, (off - t) / 0.05)));
    const buzz = noiseBand(n, r, 'bandpass', r.range(1500, 2500), 1, 0.05);
    shape(buzz, (t) => (t < on || t > off ? 0 : 1));
    return mix(mix(out, pump, 0.15), buzz);
  },

  // The engine jumps to high revs and holds them while the road noise rises with speed.
  'cvt-drone': (n, r, engine, rpm) => {
    const out = engineRun(n, r, engine, { rpm: rpm * 3.5, level: 0.5 });
    mix(out, noiseBand(n, r, 'bandpass', r.range(150, 400), 0.5, 0.35));
    shape(out, (t) => Math.min(1, 0.4 + t / 0.5));
    const road = roadNoise(n, r, 0.08);
    shape(road, (t) => 0.2 + (0.8 * t) / 4);
    return mix(out, road);
  },

  // An electric car speeding up and slowing down: a faint whine that follows the speed.
  'ev-motor-whine': (n, r) => {
    const out = roadNoise(n, r, 0.06);
    const seconds = n / SAMPLE_RATE;
    shape(out, (t) => 0.4 + 0.6 * Math.sin((Math.PI * t) / seconds));
    const base = r.range(500, 800);
    const whine = new Float32Array(n);
    let phase = r.next() * TAU;
    for (let i = 0; i < n; i++) {
      const speed = Math.sin((Math.PI * i) / n);
      phase += (TAU * base * (0.4 + 1.6 * speed)) / SAMPLE_RATE;
      whine[i] = (Math.sin(phase) + 0.3 * Math.sin(phase * 2)) * (0.3 + 0.7 * speed);
    }
    return mix(out, whine, 0.08);
  },
};

export const hasSound = (id) => id in RECIPES;

// Faults that sound the same whatever engine is fitted, so they only need a few takes.
const ENGINE_INDEPENDENT = new Set([
  'fuel-pump-whine', 'starter-clicking', 'starter-grind', 'cranks-no-start', 'wheel-bearing', 'tire-cupping',
  'suspension-clunk', 'loose-wheel', 'differential-howl', 'suspension-creak', 'u-joint',
  'blower-motor', 'blend-door-actuator', 'dash-rattle', 'wind-whistle', 'hot-exhaust-ticking',
  'fan-after-shutoff', 'abs-self-test', 'brake-booster-leak', 'stone-in-brake', 'strut-mount',
  'steering-rack-knock', 'nail-in-tire', 'air-in-coolant', 'rusty-brakes', 'radiator-fan', 'slow-crank',
  'warped-discs', 'sticking-caliper', 'dust-shield', 'sway-bar-link', 'worn-shocks', 'broken-spring',
  'wheel-cover-rattle', 'clutch-pedal-squeak', 'window-regulator', 'wiper-chatter', 'fuel-slosh',
  'brake-pad-rattle', 'rear-drum-brakes', 'flat-tire', 'tire-separation', 'leaf-spring-squeak', 'indicator-fast',
  'cabin-filter', 'fuel-pump-prime', 'ac-hiss-off', 'boiling-coolant', 'inner-cv-joint', 'eps-column-knock',
  'tie-rod-end', 'glazed-brake-pads', 'handbrake-drag', 'boot-rattle', 'door-lock-actuator', 'door-hinge-creak',
  'wiper-linkage', 'road-noise', 'brake-pad-shift', 'amt-actuator', 'low-refrigerant', 'loose-battery',
  'brake-pedal-squeak', 'loose-caliper', 'loose-undertray', 'steering-column-creak', 'cvt-whine', 'prop-shaft-bearing',
  'seat-squeak', 'sunroof-rattle', 'water-in-door', 'bonnet-rattle', 'bumper-rattle', 'abs-working', 'tire-squeal-floors',
  'reverse-brake-squeak', 'parking-sensor-tick', 'park-pawl-clunk', 'ev-warning-hum',
  'coolant-leak', 'cng-leak', 'fan-blade-hitting', 'relay-clicking', 'battery-boiling', 'starter-spins',
  'ball-joint', 'control-arm-bushing', 'rear-shock-mount', 'air-suspension', 'clock-spring', 'low-tire-pressure',
  'tire-rubbing', 'loose-axle-nut', 'transfer-case', 'blocked-ac-drain', 'door-seal-squeak', 'washer-pump',
  'ev-motor-whine',
]);
export const dependsOnEngine = (id) => !ENGINE_INDEPENDENT.has(id);

function normalize(samples, peakTarget = 0.8) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak > 0) for (let i = 0; i < samples.length; i++) samples[i] *= peakTarget / peak;
  return samples;
}

/**
 * Generates one take of a fault's sound at SAMPLE_RATE, on a chosen engine or a random one.
 * By default it's heard through a phone, to compare with recordings. Pass `throughPhone: false`
 * for the full sound, with its bass intact, when it's for people to listen to.
 */
export function synthesize(id, { seed = 1, duration = 4, engine: engineId = null, rpm = null, throughPhone = true } = {}) {
  const recipe = RECIPES[id];
  if (!recipe) throw new Error(`No sound recipe for "${id}"`);
  const n = Math.floor(duration * SAMPLE_RATE);
  const r = makeRandom(seed);
  const engine = engineById(engineId) ?? ENGINES[Math.floor(r.next() * ENGINES.length)];
  const speed = rpm ?? r.range(...engine.idle);
  const sound = recipe(n, r, engine, speed);
  return normalize(throughPhone ? phoneMicrophone(sound, r) : sound);
}

const DIESEL_EXAMPLES = new Set(['diesel-injector-knock', 'dpf-regen', 'diesel-cold-clatter']);

/** The engine a listening example plays on: the person's engine if we know it, or an inline 4. */
export function exampleEngine(id, engine = null) {
  const onlyDiesel = DIESEL_EXAMPLES.has(id);
  return onlyDiesel && !engineById(engine)?.diesel ? 'diesel4' : engine ?? 'i4';
}

/**
 * A listening example of a fault. The sound database's picture of each fault is drawn from this
 * same take on the default engine, so the bars on screen are the sound you hear.
 */
export function simulatedTake(id, engine = null) {
  return synthesize(id, { seed: 11, duration: 4, engine: exampleEngine(id, engine), throughPhone: false });
}

/** Roughens a clean sound the way a phone microphone would: other noise, uneven tone, lower level. */
export function simulateRecording(samples, seed, { noiseDb = -24 } = {}) {
  const r = makeRandom(seed);
  const n = samples.length;
  const level = rms(samples) * 10 ** (noiseDb / 20);
  const out = Float32Array.from(samples);
  mix(out, noiseBand(n, r, 'lowpass', 800, 0.7, level * 0.8));
  mix(out, noiseBand(n, r, 'highpass', 1000, 0.7, level * 0.3));

  const toned = biquad(out, 'highpass', r.range(50, 160), 0.7);
  const brightness = r.range(-0.3, 0.3);
  const smooth = biquad(toned, 'lowpass', 3000, 0.7);
  const gain = r.range(0.2, 0.9);
  for (let i = 0; i < n; i++) {
    out[i] = gain * (toned[i] + brightness * (toned[i] - smooth[i]));
  }
  return normalize(out, gain);
}
