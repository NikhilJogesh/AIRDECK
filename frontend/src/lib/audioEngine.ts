export const stems = ["vocals", "drums", "bass", "other"] as const;
export type Meta = {
  beats?: number[];
  bpm?: number;
  stems?: Record<string, string>;
};
export function bounds(
  beats: number[],
  bars: number,
  pos: number,
  duration: number,
) {
  const n = 4 * bars;
  for (let i = beats.length - 1; i >= 0; i--) {
    if (i % n || beats[i] > pos) continue;
    const end = beats[i + n] ?? (i + n === beats.length ? duration : Infinity);
    if (end <= duration && end > beats[i]) return [beats[i], end];
  }
  return null;
}
function synth(ctx: AudioContext, preset = 0, bpm = 120, beats = 32) {
  const sr = 44100;
  const buffers = stems.map(() =>
    ctx.createBuffer(1, Math.round(((beats * 60) / bpm) * sr), sr),
  );
  const [pad, drums, bass, lead] = buffers.map((b) => b.getChannelData(0));
  const wave = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);
  for (let i = 0; i < pad.length; i++) {
    const t = ((i / sr) * bpm) / 120,
      k = t % 0.5,
      h = t % 0.25,
      b = t % 2,
      f =
        ([
          [55, 43.654, 65.406, 49],
          [48.999, 58.27, 43.654, 51.913],
          [41.203, 61.735, 55, 65.406],
        ][preset][Math.floor(t / 2) % 4] *
          120) /
        bpm;
    const phrase = [
      [8, 12, 16, 12, 9, 8, 6, 12],
      [12, 0, 15, 0, 8, 0, 9, 0],
      [8, 16, 0, 9, 12, 0, 16, 6],
    ][preset];
    const noise = Math.random() * 2 - 1;
    drums[i] =
      (preset === 1 && t % 1 >= 0.5 ? 0 : 0.54) *
        wave(48, k + 0.22 * (1 - Math.exp(-30 * k))) *
        Math.exp(-10 * k) +
      noise *
        (0.14 * Math.exp(-75 * h) +
          (t % 1 >= 0.5 ? 0.31 * Math.exp(-21 * k) : 0));
    bass[i] =
      0.32 *
      (wave(f, h) + 0.22 * wave(f * 2, h)) *
      Math.min(1, h * 80) *
      Math.exp(-5 * h);
    pad[i] =
      0.061 *
      (wave(f * 4, b) + wave(f * 6, b) + wave(8.01 * f, b)) *
      Math.sin((Math.PI * b) / 2);
    lead[i] =
      0.14 *
      wave(f * phrase[Math.floor(b * 4)], h) *
      Math.min(1, h * 250) *
      Math.exp(-14 * h);
  }
  return buffers;
}
export class Deck {
  ctx = new AudioContext();
  volume = this.ctx.createGain();
  master = this.ctx.createDynamicsCompressor();
  cutoff = 0.5;
  space = 0;
  muted = stems.map(() => false);
  isolated = stems.map(() => false);
  fadeEnd = 0;
  fadeStart = 0;
  outgoing: AudioBufferSourceNode[] = [];
  envelopes: GainNode[] = [];
  levels = stems.map(() => ({ rms: 0, peak: 0, line: "" }));
  transition() {
    return Math.max(0, this.fadeEnd - this.ctx.currentTime);
  }
  finishFade() {
    this.outgoing.forEach((s) => {
      s.stop();
      s.disconnect();
    });
    this.outgoing = [];
    this.envelopes.forEach((g) => {
      g.gain.cancelScheduledValues(0);
      g.gain.value = 1;
    });
    this.fadeEnd = 0;
  }
  filter = this.ctx.createBiquadFilter();
  wet = this.ctx.createGain();
  dry = this.ctx.createGain();
  nodes = stems.map(() => this.ctx.createGain());
  meters = this.nodes.map((n) => {
    const m = this.ctx.createAnalyser();
    n.connect(m);
    return m;
  });
  gains = [1, 1, 1, 1];
  solo = false;
  mute = false;
  playing = false;
  loop = 0;
  bpm = 120;
  beats: number[] = [];
  buffers: AudioBuffer[] = [];
  sources: AudioBufferSourceNode[] = [];
  start = 0;
  offset = 0;
  duration = 0;
  range: number[] | null = null;
  constructor() {
    const c = this.ctx,
      reverb = c.createConvolver(),
      ir = c.createBuffer(2, c.sampleRate * 2, c.sampleRate);
    for (let j = 0; j < 2; j++) {
      const a = ir.getChannelData(j);
      for (let i = 0; i < a.length; i++)
        a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 3;
    }
    reverb.buffer = ir;
    this.meters.forEach((m) => {
      m.fftSize = 512;
      m.connect(this.filter);
    });
    const master = this.volume;
    this.master.threshold.value = -2;
    this.master.knee.value = 0;
    this.master.ratio.value = 20;
    this.master.attack.value = 0.002;
    this.filter.connect(this.dry).connect(master);
    this.filter.connect(reverb).connect(this.wet).connect(master);
    master.connect(this.master).connect(c.destination);
    this.wet.gain.value = 0;
    this.filter.frequency.value = 20000;
  }
  async preset(index: number, bpm: number) {
    return {
      data: synth(this.ctx, index, bpm, 64),
      meta: { bpm },
      name: "Studio",
    };
  }
  async prepare(base = "/demo-tracks", meta?: Meta) {
    let data: AudioBuffer[],
      name = "Split demo";
    try {
      const assets = meta
        ? null
        : await fetch("/api/assets").then((r) => r.json());
      const m: Meta =
        meta ??
        (assets.metadata
          ? await fetch(base + "/metadata.json").then((r) => r.json())
          : {});
      if (!meta) m.stems = assets.stems;
      if (!stems.every((s) => m.stems?.[s])) throw Error("Incomplete demo");
      const decode = async (url: string) => {
        const r = await fetch(url);
        if (!r.ok) throw Error(url);
        return this.ctx.decodeAudioData(await r.arrayBuffer());
      };
      data = await Promise.all(
        stems.map((s) =>
          decode(new URL(m.stems![s], location.origin + "/").href),
        ),
      );
      meta = m;
    } catch (e) {
      if (meta) throw e;
      data = synth(this.ctx);
      name = "Pulse 120";
    }
    return { data, meta, name };
  }
  activate(
    prepared: Awaited<ReturnType<Deck["prepare"]>>,
    seconds: number,
    run: boolean,
  ) {
    const { data, meta } = prepared;
    this.finishFade();
    const remaining = this.range ? Infinity : this.duration - this.position();
    const fade =
      this.playing && run
        ? Math.max(
            0,
            Math.min(
              seconds,
              remaining - 0.03,
              ...data.map((b) => b.duration / 2),
            ),
          )
        : 0;
    const at = this.ctx.currentTime + 0.025;
    if (fade > 0.01) {
      this.outgoing = this.sources;
      this.outgoing.forEach((s, i) => {
        const g = this.envelopes[i];
        g.disconnect();
        const frozen = this.ctx.createGain();
        frozen.gain.value = this.nodes[i].gain.value;
        g.connect(frozen).connect(this.filter);
        g.gain.setValueCurveAtTime(curve(false), at, fade);
        s.stop(at + fade);
        s.onended = () => {
          s.disconnect();
          g.disconnect();
          frozen.disconnect();
          this.outgoing = this.outgoing.filter((q) => q !== s);
        };
      });
      this.fadeEnd = at + fade;
      this.fadeStart = at;
    } else this.pause();
    this.playing = false;
    this.sources = [];
    this.offset = 0;
    this.range = null;
    this.loop = 0;
    this.buffers = data;
    this.duration = Math.min(...data.map((b) => b.duration));
    this.bpm = meta?.bpm ?? 120;
    this.beats =
      meta?.beats ??
      Array.from(
        { length: Math.ceil((this.duration * this.bpm) / 60) },
        (_, i) => (i * 60) / this.bpm,
      );
    this.resetMix();
    if (run) this.play(at, fade);
  }
  seek(v: number) {
    const playing = this.playing;
    this.pause();
    this.range = null;
    this.loop = 0;
    this.offset = Math.max(0, Math.min(this.duration - 0.001, v));
    if (playing) this.play();
  }
  position() {
    let p =
      this.offset +
      (this.playing ? Math.max(0, this.ctx.currentTime - this.start) : 0);
    if (this.range && p >= this.range[1])
      p =
        this.range[0] + ((p - this.range[0]) % (this.range[1] - this.range[0]));
    return Math.min(p, this.duration);
  }
  play(at = this.ctx.currentTime + 0.025, fade = 0) {
    if (!this.duration || this.playing) return;
    void this.ctx.resume();
    this.start = at;
    if (this.offset >= this.duration) this.offset = 0;
    this.envelopes = [];
    this.sources = this.buffers.map((b, i) => {
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      const g = this.ctx.createGain();
      this.envelopes.push(g);
      s.connect(g).connect(this.nodes[i]);
      if (fade > 0.01) g.gain.setValueCurveAtTime(curve(true), at, fade);
      s.loop = !!this.range;
      s.loopStart = this.range?.[0] ?? 0;
      s.loopEnd = this.range?.[1] ?? this.duration;
      s.start(this.start, this.offset);
      return s;
    });
    this.playing = true;
  }
  pause() {
    this.finishFade();
    this.offset = this.position();
    this.sources.forEach((s) => {
      s.stop();
      s.disconnect();
    });
    this.sources = [];
    this.envelopes.forEach((g) => g.disconnect());
    this.envelopes = [];
    this.playing = false;
  }
  toggle(n: number) {
    const pos = this.position(),
      range =
        n && this.loop !== n ? bounds(this.beats, n, pos, this.duration) : null;
    this.offset = pos;
    this.start = this.ctx.currentTime;
    this.loop = range ? n : 0;
    this.range = range;
    if (range && pos >= range[1]) {
      const running = this.playing;
      this.pause();
      this.offset = range[0];
      if (running) this.play();
    } else
      this.sources.forEach((s) => {
        s.loop = !!range;
        s.loopStart = range?.[0] ?? 0;
        s.loopEnd = range?.[1] ?? this.duration;
      });
  }
  mix() {
    this.nodes.forEach((node, i) =>
      node.gain.setTargetAtTime(
        this.muted[i] ||
          (this.isolated.some(Boolean) && !this.isolated[i]) ||
          (this.mute && i === 1)
          ? 0
          : this.gains[i] * (this.solo && i ? 0.15 : 1),
        this.ctx.currentTime,
        0.006,
      ),
    );
  }
  sweep(v: number) {
    this.cutoff = v;
    this.filter.type = v > 0.5 ? "highpass" : "lowpass";
    this.filter.frequency.setTargetAtTime(
      v > 0.5 ? 20 * 500 ** (2 * v - 1) : 90 * 222 ** (2 * v),
      this.ctx.currentTime,
      0.012,
    );
  }
  verb(v: number) {
    this.space = v;
    this.wet.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
    this.dry.gain.setTargetAtTime(1 - v, this.ctx.currentTime, 0.01);
  }
  resetMix() {
    this.muted.fill(false);
    this.isolated.fill(false);
    this.toggle(0);
    this.solo = this.mute = false;
    this.gains.fill(1);
    this.mix();
  }
  reset() {
    this.resetMix();
    this.volume.gain.value = 1;
    this.verb(0);
    this.sweep(0.5);
  }
}

export function curve(incoming: boolean) {
  return Float32Array.from({ length: 129 }, (_, i) =>
    Math.sin(((incoming ? i : 128 - i) * Math.PI) / 256),
  );
}
