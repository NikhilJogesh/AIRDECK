import { OneEuro } from "./oneEuroFilter";
import type { Deck } from "./audioEngine";
import type { Point } from "./onnxClassifier";
export type Hand = {
  p: Point[];
  side: string;
  label: string;
  confidence: number;
  features: number[];
};
export class Tracker {
  hands: Hand[] = [];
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
    this.status = "CONNECTING";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, frameRate: { ideal: 60 } },
      });
      if (this.dead) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.camera = stream;
      video.srcObject = stream;
      await video.play();
      if (this.dead) return;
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
        this.ms = data.ms;
        this.vision = data.vision;
        this.mode = data.mode;
        this.apply(data.hands, received, deck);
      };
      const tick = (t: number) => {
        if (this.dead) return;
        this.raf = requestAnimationFrame(tick);
        if (this.hands.length && t - received > 400) this.apply([], t, deck);
        if (busy || last === video.currentTime || video.readyState < 2) return;
        busy = true;
        last = video.currentTime;
        createImageBitmap(video)
          .then((frame) => {
            if (this.dead) frame.close();
            else worker.postMessage({ frame, t }, [frame]);
          })
          .catch(fail);
      };
      this.raf = requestAnimationFrame(tick);
    } catch {
      this.status = "CAMERA UNAVAILABLE";
    }
  }
  stop() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.camera?.getTracks().forEach((t) => t.stop());
    this.worker?.terminate();
  }
  apply(hands: Hand[], t: number, d?: Deck) {
    this.hands = hands;
    if (hands.length === 1) this.sample?.(hands[0]);
    if (!d) return;
    for (let i = 0; i < 2; i++) {
      const h = hands.find((a) => a.side === ["Left", "Right"][i]);
      const label = h && h.confidence >= 0.6 ? h.label : "";
      if (label !== this.pending[i]) {
        this.pending[i] = label;
        this.since[i] = t;
      }
      if (h && t - this.since[i] < 85) continue;
      const changed = this.states[i] !== label;
      this.states[i] = label;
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
