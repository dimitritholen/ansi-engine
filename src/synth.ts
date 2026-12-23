export interface Tone {
  wave?: OscillatorType | 'noise';
  from?: number;
  to?: number;
  length?: number;
  gain?: number;
  attack?: number;
  low?: number;
  delay?: number;
}

export class Synth {
  muted = false;
  private context?: AudioContext;
  private out?: GainNode;
  private noise?: AudioBuffer;
  private timer = 0;
  private readonly heard = new Map<string, number>();

  unlock() {
    if (this.context) return void this.context.resume();
    const c = (this.context = new AudioContext());
    this.out = new GainNode(c, { gain: this.muted ? 0 : 0.7 });
    this.out.connect(new DynamicsCompressorNode(c, { threshold: -14, ratio: 9, attack: 0.003, release: 0.18 })).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    document.addEventListener('visibilitychange', () => void (document.hidden ? c.suspend() : c.resume()));
  }

  mute(on = !this.muted) {
    this.muted = on;
    if (this.context) this.out?.gain.setTargetAtTime(on ? 0 : 0.7, this.context.currentTime, 0.03);
  }

  play(name: string, tones: Tone[], gain = 1) {
    const now = this.context?.currentTime ?? 0;
    if (now - (this.heard.get(name) ?? -1) < 0.045) return;
    this.heard.set(name, now);
    for (const tone of tones) this.tone({ ...tone, gain: (tone.gain ?? 0.3) * gain });
  }

  tone({ wave = 'square', from = 220, to = from, length = 0.2, gain = 0.3, attack = 0.003, low = 12000, delay = 0 }: Tone, at?: number) {
    const { context: c, out } = this;
    if (!c || !out || c.state !== 'running') return;
    const start = (at ?? c.currentTime) + delay;
    const level = new GainNode(c, { gain: 0 });
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(gain, start + attack);
    level.gain.exponentialRampToValueAtTime(0.0008, start + Math.max(length, attack + 0.01));
    const filter = new BiquadFilterNode(c, { type: 'lowpass', frequency: low });
    filter.connect(level).connect(out);
    let source: AudioScheduledSourceNode;
    if (wave === 'noise') {
      source = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true });
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(to, 30), start + length);
    } else {
      const o = (source = new OscillatorNode(c, { type: wave, frequency: from }));
      o.frequency.setValueAtTime(from, start);
      o.frequency.exponentialRampToValueAtTime(Math.max(to, 20), start + length);
    }
    source.connect(filter);
    source.start(start);
    source.stop(start + length + 0.05);
  }

  loop(bpm: number, step: (n: number, at: number) => void) {
    clearInterval(this.timer);
    let n = 0;
    let next = 0;
    this.timer = window.setInterval(() => {
      const c = this.context;
      if (!c || c.state !== 'running') return;
      if (next < c.currentTime) next = c.currentTime + 0.05;
      for (; next < c.currentTime + 0.2; next += 15 / bpm) step(n++, next);
    }, 60);
  }
}
