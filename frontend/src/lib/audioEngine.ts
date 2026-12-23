export const stems = ["vocals", "drums", "bass", "other"] as const;
type Meta = { beats?: number[]; bpm?: number; stems?: Record<string, string> };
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
function synth(ctx: AudioContext) {
  const sr = 44100;
  const buffers = stems.map(() => ctx.createBuffer(1, 16 * sr, sr));
  const [pad, drums, bass, lead] = buffers.map((b) => b.getChannelData(0));
  const wave = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);
  for (let i = 0; i < pad.length; i++) {
    const t = i / sr,
      k = t % 0.5,
      h = t % 0.25,
      b = t % 2,
      f = [55, 43.654, 65.406, 49][Math.floor(t / 2) % 4];
    const noise = Math.random() * 2 - 1;
    drums[i] =
      0.54 * wave(48, k + 0.22 * (1 - Math.exp(-30 * k))) * Math.exp(-10 * k) +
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
      wave(f * [8, 12, 16, 12, 9, 8, 6, 12][Math.floor(b * 4)], h) *
      Math.min(1, h * 250) *
      Math.exp(-14 * h);
  }
  return buffers;
}
export class Deck {
  ctx = new AudioContext();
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
    const master = c.createDynamicsCompressor();
    this.filter.connect(this.dry).connect(master);
    this.filter.connect(reverb).connect(this.wet).connect(master);
    master.connect(c.destination);
    this.wet.gain.value = 0;
    this.filter.frequency.value = 20000;
  }
  async load(base = "/demo-tracks", meta?: Meta) {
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
    this.pause();
    this.buffers = data;
    this.offset = 0;
    this.duration = Math.min(...data.map((b) => b.duration));
    this.bpm = meta?.bpm || 120;
    this.beats = meta?.beats?.length
      ? meta.beats
      : Array.from(
          { length: Math.ceil((this.duration * this.bpm) / 60) },
          (_, i) => (i * 60) / this.bpm,
        );
    this.reset();
    return name;
  }
  position() {
    let p =
      this.offset +
      (this.playing ? Math.max(0, this.ctx.currentTime - this.start) : 0);
    if (this.range && p >= this.range[1])
      p =
        this.range[0] + ((p - this.range[0]) % (this.range[1] - this.range[0]));
    return p % (this.duration || 1);
  }
  play() {
    if (!this.duration || this.playing) return;
    void this.ctx.resume();
    this.start = this.ctx.currentTime + 0.025;
    this.sources = this.buffers.map((b, i) => {
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.nodes[i]);
      s.loop = true;
      s.loopStart = this.range?.[0] ?? 0;
      s.loopEnd = this.range?.[1] ?? this.duration;
      s.start(this.start, this.offset);
      return s;
    });
    this.playing = true;
  }
  pause() {
    this.offset = this.position();
    this.sources.forEach((s) => {
      s.stop();
      s.disconnect();
    });
    this.sources = [];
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
        s.loopStart = range?.[0] ?? 0;
        s.loopEnd = range?.[1] ?? this.duration;
      });
  }
  mix() {
    this.nodes.forEach((node, i) =>
      node.gain.setTargetAtTime(
        this.mute && i === 1 ? 0 : this.gains[i] * (this.solo && i ? 0.15 : 1),
        this.ctx.currentTime,
        0.006,
      ),
    );
  }
  sweep(v: number) {
    this.filter.type = v > 0.5 ? "highpass" : "lowpass";
    this.filter.frequency.setTargetAtTime(
      v > 0.5 ? 20 * 500 ** (2 * v - 1) : 90 * 222 ** (2 * v),
      this.ctx.currentTime,
      0.012,
    );
  }
  verb(v: number) {
    this.wet.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
    this.dry.gain.setTargetAtTime(1 - v, this.ctx.currentTime, 0.01);
  }
  reset() {
    this.toggle(0);
    this.solo = this.mute = false;
    this.gains.fill(1);
    this.mix();
    this.verb(0);
    this.sweep(0.5);
  }
}
