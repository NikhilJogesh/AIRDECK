import { standalone, basePath } from "../lib/mode";
import { useEffect, useRef } from "react";
import type { Tracker } from "../lib/handTracker";
export default function WebcamStage({
  tracker,
  video,
}: {
  tracker: Tracker;
  video: React.RefObject<HTMLVideoElement | null>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      g = c.getContext("2d")!;
    let id = 0;
    function draw() {
      id = requestAnimationFrame(draw);
      const v = video.current!;
      const w = c.clientWidth,
        h = c.clientHeight,
        s = devicePixelRatio;
      if (c.width !== Math.round(w * s) || c.height !== Math.round(h * s)) {
        c.width = w * s;
        c.height = h * s;
      }
      g.setTransform(s, 0, 0, s, 0, 0);
      g.clearRect(0, 0, w, h);
      const scale = Math.max(w / v.videoWidth, h / v.videoHeight);
      for (const hand of tracker.hands) {
        g.lineCap = g.lineJoin = "round";
        for (const width of [15, 13]) {
          g.strokeStyle =
            width === 15
              ? "black"
              : hand.side === "Left"
                ? "#F7F5EE"
                : "#C4C5C7";
          g.lineWidth = width;
          for (const chain of [
            [0, 1, 2, 3, 4],
            [0, 5, 6, 7, 8],
            [5, 9, 10, 11, 12],
            [9, 13, 14, 15, 16],
            [13, 17, 18, 19, 20],
            [17, 0],
          ]) {
            g.beginPath();
            for (const j of chain) {
              const p = hand.p[j];
              g.lineTo(
                w / 2 +
                  (tracker.mirror ? 1 : -1) *
                    (0.5 - p.x) *
                    v.videoWidth *
                    scale,
                h / 2 + (p.y - 0.5) * v.videoHeight * scale,
              );
            }
            g.stroke();
          }
        }
      }
    }
    draw();
    return () => cancelAnimationFrame(id);
  }, [tracker, video]);
  return (
    <section className="stage">
      <video
        style={{ transform: tracker.mirror ? "scaleX(-1)" : "none" }}
        muted
        playsInline
        ref={video}
      />
      {!tracker.camera && (
        <div className="disc">
          <div>
            AD
            <br />
            01
          </div>
        </div>
      )}
      <canvas ref={ref} />
      {tracker.status === "LIVE" && !tracker.hands.length && (
        <span className="aim">[ Show a hand ]</span>
      )}
      <div className="topline">
        <span>● {tracker.status}</span>
        <span>CAM 01 · {tracker.mirror ? "MIRROR" : "DIRECT"}</span>
      </div>
      <h1 className={tracker.camera ? "smallLogo" : ""}>AIRDECK</h1>
      {tracker.hands.map((h, i) => (
        <span
          key={i}
          className="tag"
          style={{
            left:
              Math.min(
                75,
                Math.max(5, 100 * (tracker.mirror ? 1 - h.p[0].x : h.p[0].x)),
              ) + "%",
            top: Math.min(85, 100 * h.p[0].y) + "%",
          }}
        >
          {h.label}
        </span>
      ))}
      <div className="footer">
        <span>✳ &nbsp; GESTURE MIXER</span>
        {standalone ? (
          <button
            className="guideButton"
            onClick={() => window.dispatchEvent(new Event("guide"))}
          >
            How to play ↗
          </button>
        ) : (
          <a href={tracker.sample ? "/" : "/collect"}>
            {tracker.sample ? "BACK TO DECK" : "COLLECT DATA"} ↗
          </a>
        )}
      </div>
    </section>
  );
}
