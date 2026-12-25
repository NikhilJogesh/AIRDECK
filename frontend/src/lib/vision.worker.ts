import { standalone, basePath } from "../lib/mode";
import { HandLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { classifier } from "./loadModel";
import { normalize, heuristic } from "./onnxClassifier";
async function init() {
  const vision = await FilesetResolver.forVisionTasks(
    location.origin + basePath + "/vision",
  );
  const tracker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: location.origin + basePath + "/models/hand.task",
    },
    runningMode: "VIDEO",
    numHands: 2,
  });
  let predict = standalone ? null : await classifier();
  if (predict)
    try {
      await predict(Array(63).fill(0));
    } catch {
      predict = null;
    }
  self.onmessage = async ({ data: { frame, t, model } }) => {
    try {
      const allow = model !== "Heuristic";
      const start = performance.now();
      const result = tracker.detectForVideo(frame, t);
      const end = performance.now();
      const hands = [];
      for (const [i, p] of result.landmarks.entries()) {
        const features = normalize(p);
        let guess = heuristic(features);
        if (allow && predict)
          try {
            guess = await predict(features);
          } catch {
            predict = null;
          }
        hands.push({
          ...guess,
          p,
          features,
          side:
            result.handedness[i][0].categoryName === "Left" ? "Right" : "Left",
        });
      }
      self.postMessage({
        hands,
        vision: end - start,
        ms: allow && predict && hands.length ? performance.now() - end : 0,
        mode: allow && predict ? "ONNX" : "HEURISTIC",
      });
    } catch (e) {
      self.postMessage({ error: String(e) });
    } finally {
      frame.close();
    }
  };
  self.postMessage({ ready: true });
}
init().catch((e) => self.postMessage({ error: String(e) }));
