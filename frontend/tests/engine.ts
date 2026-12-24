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
import { curve } from "../src/lib/audioEngine";
import { Swipe } from "../src/lib/swipe";
test("equal power through entire crossfade", () => {
  const a = curve(false),
    b = curve(true);
  for (let i = 0; i < a.length; i++)
    assert.ok(Math.abs(a[i] ** 2 + b[i] ** 2 - 1) < 1e-6);
  assert.equal(a[0], 1);
  assert.equal(b[0], 0);
});
test("swipe directions, vertical rejection and cooldown", () => {
  const swipe = new Swipe();
  function slide(time: number, dir: number, vertical = 0) {
    let result = 0;
    for (let i = 0; i <= 10; i++)
      result += swipe.feed(
        0.5 + dir * i * 0.03,
        0.5 + vertical * i,
        time + i * 25,
        true,
      );
    swipe.feed(0, 0, time + 260, false);
    return result;
  }
  assert.equal(slide(0, -1), 1);
  assert.equal(slide(400, 1), 0);
  assert.equal(slide(3000, 1, 0.025), 0);
  assert.equal(slide(4000, 1), -1);
});
