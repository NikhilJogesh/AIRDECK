import type { Tracker } from "../lib/handTracker";
export default function TelemetryHUD({ t }: { t: Tracker }) {
  return (
    <aside>
      <div className="row">
        <strong>LIVE</strong>
        <span>● {t.mode}</span>
        <span>{t.fps} FPS</span>
        <span>VISION {t.vision.toFixed(1)} ms</span>
        <span>ONNX {t.ms ? t.ms.toFixed(1) : "—"} ms</span>
      </div>
      <div className="row">
        {["Left", "Right"].map((side) => {
          const h = t.hands.find((a) => a.side === side),
            pct = Math.round((h?.confidence || 0) * 100);
          return (
            <div
              key={side}
              className={
                "gesture " + (h && h.label !== "NEUTRAL" ? "active" : "")
              }
            >
              <div className="row">
                {side.toUpperCase()} / {h?.label || "—"} <span>{pct}%</span>
              </div>
              <div className="bar">
                <div style={{ width: pct + "%" }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="row">
        <button aria-pressed={!t.filtered} onClick={() => (t.filtered = false)}>
          RAW
        </button>
        <button aria-pressed={t.filtered} onClick={() => (t.filtered = true)}>
          FILTERED
        </button>
        <svg viewBox="0 0 200 32" preserveAspectRatio="none" className="trace">
          {[0, 1].map((i) => (
            <polyline
              key={i}
              fill="none"
              stroke={Number(t.filtered) === i ? "black" : "#C4C5C7"}
              points={
                t.trace.length
                  ? t.trace
                      .map((a, j) => j * 2 + "," + (31 - 30 * a[i]))
                      .join(" ")
                  : "0,16 200,16"
              }
            />
          ))}
        </svg>
      </div>
    </aside>
  );
}
