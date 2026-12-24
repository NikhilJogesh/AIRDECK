export const labels = [
  "PINCH_HOLD",
  "FIST",
  "OPEN_PALM",
  "PEACE_SIGN",
  "THUMB_UP",
  "WRIST_TWIST",
  "NEUTRAL",
];
export type Point = { x: number; y: number; z: number };
export function normalize(p: Point[]) {
  const w = p[0],
    m = p[9],
    d = Math.hypot(m.x - w.x, m.y - w.y, m.z - w.z) || 1;
  return p.flatMap((a) => [(a.x - w.x) / d, (a.y - w.y) / d, (a.z - w.z) / d]);
}
export function heuristic(x: number[]) {
  const dist = (a: number, b = 0) =>
    Math.hypot(...[0, 1, 2].map((i) => x[a * 3 + i] - x[b * 3 + i]));
  const [i, m, r, l] = [8, 12, 16, 20].map((j) => dist(j) > dist(j - 2) * 1.18);
  const id =
    dist(4, 8) < 0.32
      ? 0
      : !i && !m && !r && !l
        ? x[13] < x[16] - 0.28 && dist(4) > 1.05
          ? 4
          : 1
        : i && m && !r && !l
          ? 3
          : i && m && r && l
            ? Math.abs(x[27]) > 0.42
              ? 5
              : 2
            : 6;
  const margin =
    id === 0
      ? 0.32 - dist(4, 8)
      : Math.min(
          ...[8, 12, 16, 20].map((j) => Math.abs(dist(j) - 1.18 * dist(j - 2))),
        );
  return {
    label: labels[id],
    confidence: id === 6 ? 0.5 : Math.min(0.99, 0.6 + margin),
  };
}
export async function classifier() {
  try {
    if (!(await fetch("/api/assets").then((r) => r.json())).model) return null;
    const r = await fetch("/models/gesture_model.onnx");
    if (!r.ok) return null;
    const ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = location.origin + "/vision/";
    const net = await ort.InferenceSession.create(
      new Uint8Array(await r.arrayBuffer()),
    );
    return async (x: number[]) => {
      const out = await net.run({
        [net.inputNames[0]]: new ort.Tensor(
          "float32",
          Float32Array.from(x),
          [1, 63],
        ),
      });
      const a = Array.from(
          out[net.outputNames[net.outputNames.length - 1]].data as Float32Array,
        ),
        max = Math.max(...a);
      if (a.length !== 7 || !Number.isFinite(max)) throw Error();
      const sum = a.reduce((s, v) => s + Math.exp(v - max), 0);
      const probabilities =
        net.outputNames.length > 1 ? a : a.map((v) => Math.exp(v - max) / sum);
      return {
        probabilities,
        label: labels[a.indexOf(max)],
        confidence: probabilities[a.indexOf(max)],
      };
    };
  } catch {
    return null;
  }
}
