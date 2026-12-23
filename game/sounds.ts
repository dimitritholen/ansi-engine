import type { Synth, Tone } from 'ansi-engine';

const SOUNDS = {
  swing: [{ wave: 'noise', from: 900, to: 4200, length: 0.13, gain: 0.22, attack: 0.03 }],
  hit: [{ wave: 'noise', from: 5200, to: 300, length: 0.1, gain: 0.5 }, { wave: 'square', from: 240, to: 60, length: 0.09, gain: 0.2 }],
  bones: [0, 0.03, 0.07, 0.12].map((delay, i): Tone => ({ wave: 'triangle', from: 1500 - i * 260, to: 500, length: 0.06, gain: 0.3, delay })),
  cast: [{ wave: 'sawtooth', from: 180, to: 760, length: 0.22, gain: 0.16, low: 2400 }, { wave: 'noise', from: 400, to: 2600, length: 0.3, gain: 0.25, attack: 0.05 }],
  boom: [{ wave: 'noise', from: 3000, to: 60, length: 0.95, gain: 0.9 }, { wave: 'sine', from: 130, to: 28, length: 0.7, gain: 0.9 }],
  crash: [{ wave: 'noise', from: 1400, to: 50, length: 1.3, gain: 0.8, attack: 0.02 }, { wave: 'sine', from: 70, to: 24, length: 1, gain: 0.8 }],
  hurt: [{ wave: 'sawtooth', from: 320, to: 90, length: 0.2, gain: 0.3, low: 1800 }],
  dash: [{ wave: 'noise', from: 2600, to: 500, length: 0.18, gain: 0.3, attack: 0.02 }],
  heal: [523, 659, 784].map((from, i): Tone => ({ from, length: 0.09, gain: 0.12, delay: i * 0.06 })),
  empty: [{ from: 160, to: 110, length: 0.08, gain: 0.12 }],
  roar: [{ wave: 'sawtooth', from: 95, to: 38, length: 1.5, gain: 0.5, attack: 0.15, low: 900 }, { wave: 'noise', from: 900, to: 150, length: 1.4, gain: 0.5, attack: 0.2 }, { wave: 'square', from: 2100, to: 1200, length: 0.5, gain: 0.05 }],
  beam: [{ wave: 'sawtooth', from: 440, to: 420, length: 0.16, gain: 0.12, low: 3000 }, { wave: 'square', from: 111, length: 0.16, gain: 0.12 }],
  dial: [[697, 1209], [770, 1336], [852, 1477], [941, 1336], [697, 1477]].flatMap((pair, i) => pair.map((from): Tone => ({ wave: 'sine', from, length: 0.09, gain: 0.16, delay: i * 0.12 }))),
  connect: [{ wave: 'sine', from: 2100, length: 0.5, gain: 0.14 }, { wave: 'sine', from: 1200, length: 0.4, gain: 0.14, delay: 0.5 }, { wave: 'noise', from: 2400, to: 1800, length: 0.8, gain: 0.25, delay: 0.85 }],
  lost: [{ wave: 'sine', from: 425, length: 0.35, gain: 0.25 }, { wave: 'sine', from: 425, length: 0.35, gain: 0.25, delay: 0.55 }, { wave: 'sine', from: 425, length: 0.35, gain: 0.25, delay: 1.1 }],
} satisfies Record<string, Tone[]>;

export type Effect = keyof typeof SOUNDS;

const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const ROOTS = [33, 33, 36, 31];

export class Sounds {
  mood: 'calm' | 'fight' | 'boss' | 'none' = 'calm';
  private readonly synth: Synth;

  constructor(synth: Synth) {
    this.synth = synth;
    synth.loop(112, (n, at) => this.step(n, at));
  }

  play(name: Effect, gain = 1) {
    this.synth.play(name, SOUNDS[name], gain);
  }

  private step(n: number, at: number) {
    const { synth, mood } = this;
    if (mood === 'none') return;
    const root = ROOTS[(n >> 5) % 4] + (mood === 'boss' ? -2 : 0);
    const beat = n % 16;
    if (n % 32 === 0) synth.tone({ wave: 'sawtooth', from: hertz(root), length: 4.4, gain: 0.09, attack: 0.8, low: 260 }, at);
    if (mood === 'calm') {
      if ([0, 6, 11].includes(beat)) synth.tone({ wave: 'triangle', from: hertz(root + 24 + [0, 7, 15][beat % 3]), length: 0.9, gain: 0.05 }, at);
      return;
    }
    if ([0, 3, 6, 8, 11, 14].includes(beat)) synth.tone({ from: hertz(root + (beat === 14 ? 12 : 0)), length: 0.16, gain: 0.13, low: 700 }, at);
    if (beat % 4 === 0) synth.tone({ wave: 'sine', from: 120, to: 36, length: 0.2, gain: 0.42 }, at);
    if (beat % 8 === 4) synth.tone({ wave: 'noise', from: 3200, to: 900, length: 0.13, gain: 0.16 }, at);
    if (n % 2 === 0) synth.tone({ wave: 'noise', from: 9000, to: 7000, length: 0.03, gain: 0.05 }, at);
    if (mood === 'boss' || (n >> 4) % 2) synth.tone({ from: hertz(root + 24 + [0, 3, 7, 10, 12, 10, 7, 3][n % 8]), length: 0.08, gain: 0.035, low: 3400 }, at);
  }
}
