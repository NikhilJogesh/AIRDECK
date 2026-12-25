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
