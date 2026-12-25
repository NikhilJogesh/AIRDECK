import { labels } from "./onnxClassifier";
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
