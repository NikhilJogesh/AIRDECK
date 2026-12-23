import test from "node:test";
import assert from "node:assert/strict";
import { normalize, heuristic } from "../src/lib/onnxClassifier";
import { bounds } from "../src/lib/audioEngine";
import { OneEuro } from "../src/lib/oneEuroFilter";
test("translation and scale invariance", () => {
  const p = Array.from({ length: 21 }, (_, i) => ({ x: i, y: 0, z: 0 }));
  assert.deepEqual(
    normalize(p),
    normalize(p.map(({ x }) => ({ x: x * 2 + 3, y: 2, z: 1 }))),
  );
  assert.equal(normalize(p).length, 63);
  assert.equal(heuristic(Array(63).fill(0)).label, "PINCH_HOLD");
});
test("loop snap", () => {
  const beats = Array.from({ length: 16 }, (_, i) => i / 2);
  assert.deepEqual(bounds(beats, 1, 2.3, 8), [2, 4]);
  assert.deepEqual(bounds(beats, 2, 7, 8), [4, 8]);
  assert.equal(bounds([0, 1], 1, 1, 2), null);
});
test("jitter reduction and reacquisition", () => {
  const f = new OneEuro();
  assert.equal(f.push(0.2, 500), 0.2);
  const y = f.push(0.3, 516);
  assert.ok(y > 0.2 && y < 0.3);
  assert.equal(f.push(0.8, 1000), 0.8);
});
