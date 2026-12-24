import { useEffect, useRef } from "react";
import type { Deck } from "../lib/audioEngine";
import type { Tracker } from "../lib/handTracker";
export default function RibbonCanvas({
  deck,
  tracker,
}: {
  deck?: Deck;
  tracker: Tracker;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      g = c.getContext("2d")!,
      samples = new Float32Array(512);
    let id = 0,
      prev = performance.now(),
      count = 0;
    function draw(t: number) {
      id = requestAnimationFrame(draw);
      if (++count && t - prev > 500) {
        tracker.fps = Math.round((count * 1000) / (t - prev));
        count = 0;
        prev = t;
      }
      const w = innerWidth,
        h = innerHeight,
        s = devicePixelRatio;
      if (c.width !== Math.round(w * s) || c.height !== Math.round(h * s)) {
        c.width = w * s;
        c.height = h * s;
      }
      g.setTransform(s, 0, 0, s, 0, 0);
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        deck?.meters[i].getFloatTimeDomainData(samples);
        const amp = Math.sqrt(samples.reduce((a, b) => a + b * b, 0) / 512);
        const gain = deck?.nodes[i].gain.value ?? 1;
        const moving =
          tracker.motion &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (deck) {
          const peak = samples.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
          deck.levels[i] = {
            rms: amp,
            peak: Math.max(peak, deck.levels[i].peak * 0.94),
            line: Array.from(
              { length: 64 },
              (_, j) => j + "," + (8 - 8 * samples[j * 8]),
            ).join(" "),
          };
        }
        g.beginPath();
        for (const sign of [1, -1])
          for (let j = 0; j <= 320; j++) {
            const x = sign === 1 ? j / 320 : 1 - j / 320,
              f = (moving ? t : 0) * 0.00055 + i * 1.65;
            const envelope =
              x < 0.5 ? 0.052 + 0.095 * Math.sin(Math.PI * x * 2) ** 2 : 0.052;
            const y =
              0.49 +
              (moving
                ? samples[Math.floor(x * 511)] * [0.04, 0.11, 0.03, 0.06][i]
                : 0) +
              envelope *
                (0.67 * Math.sin(13 * x + f) + 0.27 * Math.sin(25 * x - f)) +
              (i - 1.5) * 0.011 +
              Math.min(0.024, amp * 0.06) * Math.sin(x * 80 + f);
            const width =
              (gain < 0.01
                ? 0.0007
                : 0.004 + 0.012 * gain + [0.04, 0.07, 0.09, 0.035][i] * amp) *
              (1 + 0.55 * Math.sin(17 * x - f)) *
              (1 + 0.55 * Math.max(0, Math.min(1, (0.5 - x) * 6)));
            g.lineTo(w * x, h * (y + sign * width));
          }
        g.closePath();
        g.fillStyle = i % 2 ? "#F7F5EE" : "#C4C5C7";
        g.fill();
        g.stroke();
      }
    }
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [deck, tracker]);
  return <canvas className="ribbons" ref={ref} />;
}
