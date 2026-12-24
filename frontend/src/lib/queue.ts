import { createStore } from "zustand/vanilla";
import { persist } from "zustand/middleware";
import type { Deck } from "./audioEngine";
export const api = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export type Track = {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  duration: number;
  status: string;
  stems: Record<string, string>;
  beats: number[];
  error?: string;
};
export async function request(path: string, opts?: RequestInit) {
  const r = await fetch(api + "/api/" + path, opts);
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.detail || "Library unavailable",
    );
  return r.json();
}
export const demo: Track = {
  id: "demo",
  title: "Demo / 01",
  artist: "AIRDECK",
  bpm: 120,
  duration: 16,
  status: "ready",
  beats: [],
  stems: {},
};
export const defaults = {
  current: "demo",
  history: [] as string[],
  up: [] as string[],
  repeat: "off",
  fade: 4,
  swipe: false,
  enabled: true,
  motion: true,
  camera: true,
  device: "",
  confidence: 0.6,
  model: "Auto",
  mirror: true,
  quality: 60,
};
export function makeStore() {
  return createStore(
    persist(() => ({ ...defaults }), {
      name: "airdeck-queue-v2",
      skipHydration: true,
    }),
  );
}
type Prepared = Awaited<ReturnType<Deck["prepare"]>>;
export class Player {
  store = makeStore();
  tracks = [demo];
  error = "";
  message = "";
  loading = "";
  loaded = "";
  online = false;
  bytes = 0;
  peaks: number[] = [];
  serial = 0;
  failed = "";
  pending?: { id: string; promise: Promise<Prepared> };
  constructor(public audio: () => Deck) {}
  get q() {
    return this.store.getState();
  }
  find(id: string) {
    return this.tracks.find((t) => t.id === id);
  }
  get next() {
    return (
      this.q.up.find((id) => this.find(id)?.status === "ready") ||
      (this.q.repeat === "queue"
        ? this.q.history.find((id) => this.find(id)?.status === "ready") ||
          this.q.current
        : "")
    );
  }
  async refresh() {
    try {
      const tracks: Track[] = await request("tracks");
      this.tracks = [demo, ...tracks];
      this.online = true;
      this.bytes = (await request("storage")).bytes;
    } catch {
      this.online = false;
    }
  }
  prepare(id: string) {
    if (this.pending?.id === id) return this.pending.promise;
    const t = this.find(id);
    if (t?.status !== "ready") throw Error("Track unavailable");
    const meta =
      id === "demo"
        ? undefined
        : {
            ...t,
            stems: Object.fromEntries(
              Object.entries(t.stems).map(([k, v]) => [
                k,
                new URL(v, api).href,
              ]),
            ),
          };
    const promise = this.audio().prepare(undefined, meta);
    this.pending = { id, promise };
    return promise;
  }
  async change(
    id: string,
    kind: "pick" | "next" | "prev" | "repeat" | "start" = "pick",
  ) {
    if (!id || this.loading === id) return;
    const n = ++this.serial,
      d = this.audio();
    this.loading = id;
    this.error = "";
    try {
      const item = await this.prepare(id);
      if (n !== this.serial) return;
      const { current, history, up } = this.q;
      const previous = kind === "prev";
      let future = [...up],
        past = [...history];
      if (previous) {
        past.pop();
        future.unshift(current);
      } else if (kind !== "start" && kind !== "repeat") {
        if (this.loaded) past.push(current);
        if (
          kind === "next" &&
          !future.includes(id) &&
          this.q.repeat === "queue"
        ) {
          future = past;
          past = [];
        }
        const i = future.indexOf(id);
        if (i >= 0) future.splice(i, 1);
      }
      d.activate(
        item,
        this.q.fade,
        d.playing || kind === "start" || !this.loaded,
      );
      this.loaded = id;
      this.failed = "";
      this.pending = undefined;
      this.store.setState({
        current: id,
        history: past.slice(-200),
        up: future,
      });
      this.peaks = [];
      if (id !== "demo")
        request("tracks/" + id + "/waveform")
          .then((a) => {
            if (n === this.serial) this.peaks = a;
          })
          .catch(() => {});
    } catch (e) {
      if (n === this.serial) {
        this.error = "Track failed · retry from library";
        this.failed = id;
        this.pending = undefined;
      }
    } finally {
      if (n === this.serial) this.loading = "";
    }
  }
  navigate(step: number) {
    const id = step > 0 ? this.next : this.q.history.at(-1);
    if (id) void this.change(id, step > 0 ? "next" : "prev");
  }
  play() {
    const d = this.audio();
    if (!this.loaded) return void this.change(this.q.current, "start");
    if (d.playing) d.pause();
    else d.play();
  }
  tick(d: Deck) {
    if (!d.playing || d.loop || this.loading || d.transition()) return;
    const left = d.duration - d.position();
    const dest =
      this.q.repeat === "track" || (!this.next && this.loaded === "demo")
        ? this.loaded
        : this.next;
    if (this.pending && this.pending.id !== dest) this.pending = undefined;
    if (dest && dest !== this.failed) {
      const duration = this.find(dest)?.duration || 0;
      const fits =
        (duration + d.duration) * d.ctx.sampleRate * 32 < 512 * 1024 * 1024;
      if (
        dest === this.loaded &&
        left <= 0.06 &&
        (this.q.repeat === "track" || !this.q.up.length)
      ) {
        d.seek(0);
        return;
      }
      if (
        dest !== this.loaded &&
        fits &&
        left < 15 + this.q.fade &&
        !this.pending
      ) {
        this.prepare(dest).catch(() => {
          if (this.pending?.id === dest) {
            this.pending = undefined;
            this.failed = dest;
            this.error = "Preload failed";
          }
        });
      }
      if (
        (dest !== this.loaded ||
          (this.q.up.length && this.q.repeat !== "track")) &&
        left <=
          (fits
            ? Math.min(this.q.fade, duration / 2, d.duration / 2) + 0.04
            : 0.01)
      ) {
        if (!fits) {
          d.pause();
          d.buffers = [];
          d.duration = 0;
          this.loaded = "";
        }
        void this.change(dest, "next");
        return;
      }
    }
    if (left <= 0) d.pause();
  }
}
