import { Swipe } from "./swipe";
import { OneEuro } from "./oneEuroFilter";
import type { Deck } from "./audioEngine";
import type { Point } from "./onnxClassifier";
export type Hand = {
  p: Point[];
  side: string;
  label: string;
  confidence: number;
  features: number[];
  probabilities?: number[];
};
export class Tracker {
  hands: Hand[] = [];
  enabled = true;
  cameraEnabled = true;
  device = "";
  confidence = 0.6;
  model = "Auto";
  mirror = true;
  quality = 60;
  generation = 0;
  swipes = false;
  swipe = new Swipe();
  navigate?: (step: number) => void;
  visionFPS = 0;
  last = 0;
  frames = 0;
  motion = true;
  readings: number[][] = [];
  events: string[] = [];
  record = false;
  benchmark: number[][] = [];
  log(s: string) {
    this.events.unshift(new Date().toLocaleTimeString() + " " + s);
    this.events.length = Math.min(50, this.events.length);
  }
  vision = 0;
  ms = 0;
  fps = 0;
  mode = "HEURISTIC";
  status = "CAMERA OFF";
  filtered = true;
  trace: number[][] = [];
  filters = [new OneEuro(), new OneEuro(), new OneEuro()];
  states = ["", ""];
  pending = ["", ""];
  since = [0, 0];
  camera?: MediaStream;
  worker?: Worker;
  raf = 0;
  dead = false;
  sample?: (h: Hand) => void;
  async run(video: HTMLVideoElement, deck?: Deck) {
    const token = ++this.generation;
    if (!this.cameraEnabled) return;
    this.status = "CONNECTING";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: this.device ? { exact: this.device } : undefined,
          width: 640,
          height: 480,
          frameRate: { ideal: 60 },
        },
      });
      if (token !== this.generation || this.dead) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.camera = stream;
      video.srcObject = stream;
      await video.play();
      if (token !== this.generation || this.dead) return;
      const worker = (this.worker = new Worker(
        new URL("./vision.worker.ts", import.meta.url),
      ));
      let busy = true,
        last = -1,
        received = performance.now();
      const fail = (e: unknown) => {
        console.error(e);
        this.status = "TRACKING ERROR";
        busy = true;
        this.apply([], performance.now(), deck);
      };
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(data.error);
        busy = false;
        this.status = "LIVE";
        received = performance.now();
        if (data.ready) return;
        this.frames++;
        if (received - this.last >= 1000) {
          this.visionFPS = Math.round(
            (this.frames * 1000) / (received - this.last),
          );
          this.last = received;
          this.frames = 0;
        }
        this.ms = data.ms;
        this.vision = data.vision;
        this.mode = data.mode;
        this.apply(data.hands, received, deck);
        this.readings.push([
          received,
          this.fps,
          this.visionFPS,
          this.vision,
          this.ms,
        ]);
        if (this.record && this.benchmark.length < 120000)
          this.benchmark.push(this.readings[this.readings.length - 1]);
        if (this.readings.length > 300)
          this.readings.splice(0, this.readings.length - 300);
      };
      const tick = (t: number) => {
        if (token !== this.generation || this.dead) return;
        this.raf = requestAnimationFrame(tick);
        if (this.hands.length && t - received > 400) this.apply([], t, deck);
        if (t - received < 1000 / this.quality - 1 && this.quality < 60) return;
        if (busy || last === video.currentTime || video.readyState < 2) return;
        busy = true;
        last = video.currentTime;
        createImageBitmap(video)
          .then((frame) => {
            if (token !== this.generation || this.dead) frame.close();
            else worker.postMessage({ frame, t, model: this.model }, [frame]);
          })
          .catch(fail);
      };
      this.raf = requestAnimationFrame(tick);
    } catch {
      this.status = "CAMERA UNAVAILABLE";
    }
  }
  stop() {
    this.generation++;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.camera?.getTracks().forEach((t) => t.stop());
    this.worker?.terminate();
    this.camera = undefined;
    this.status = "CAMERA OFF";
    this.hands = [];
  }
  apply(hands: Hand[], t: number, d?: Deck) {
    this.hands = hands;
    if (hands.length === 1) this.sample?.(hands[0]);
    if (!d) return;
    if (!this.enabled) hands = [];
    for (let i = 0; i < 2; i++) {
      const h = hands.find((a) => a.side === ["Left", "Right"][i]);
      const label = h && h.confidence >= this.confidence ? h.label : "";
      if (label !== this.pending[i]) {
        this.pending[i] = label;
        this.since[i] = t;
      }
      if (h && t - this.since[i] < 85) continue;
      if (i) {
        const direction = this.swipe.feed(
          this.mirror ? 1 - (h?.p[9].x || 0) : h?.p[9].x || 0,
          h?.p[9].y || 0,
          t,
          !!(this.swipes && h && label === "OPEN_PALM" && h.confidence >= 0.7),
        );
        if (direction) {
          this.log(direction > 0 ? "Next track" : "Previous track");
          this.navigate?.(direction);
        }
        if (this.swipe.moving || this.swipe.locked) continue;
      }
      const changed = this.states[i] !== label;
      this.states[i] = label;
      if (changed && label) this.log((i ? "Right " : "Left ") + label);
      if (!i && changed) {
        d.solo = label === "PINCH_HOLD";
        d.mute = label === "FIST";
        d.mix();
        if (label === "PEACE_SIGN") d.toggle(1);
      }
      if (i && changed && label === "THUMB_UP") {
        d.reset();
        continue;
      }
      const twist = i && label === "WRIST_TWIST";
      if (!h || (!twist && label !== "OPEN_PALM")) continue;
      const x = Math.min(
        1,
        Math.max(
          0,
          twist
            ? 0.5 + Math.atan2(h.features[27], -h.features[28]) / Math.PI
            : 1 - h.p[9].y,
        ),
      );
      const y = this.filters[twist ? 2 : i].push(x, t),
        v = this.filtered ? y : x;
      this.trace.push([x, y]);
      if (this.trace.length > 100) this.trace.shift();
      if (twist) d.verb(v);
      else if (i) {
        d.gains[2] = v * 1.5;
        d.mix();
      } else d.sweep(v);
    }
  }
}
