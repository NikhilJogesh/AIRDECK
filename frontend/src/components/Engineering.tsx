import { labels } from "../lib/onnxClassifier";
import type { Tracker } from "../lib/handTracker";
import type { Deck } from "../lib/audioEngine";
export default function Engineering({ t, d }: { t: Tracker; d: Deck | null }) {
  const rows = t.readings;
  function exportLog(csv: boolean) {
    const rows = t.benchmark.length ? t.benchmark : t.readings;
    const a = document.createElement("a");
    a.download = "airdeck." + (csv ? "csv" : "json");
    a.href = URL.createObjectURL(
      new Blob([
        csv
          ? "time_ms,fps,vision_fps,vision_ms,onnx_ms\n" +
            rows.map((r) => r.join(",")).join("\n")
          : JSON.stringify({
              rows,
              model: t.mode,
              events: t.events,
              trace: t.trace,
            }),
      ]),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="diagnostics">
      <div className="row">
        <b>{t.mode}</b>
        <button
          onClick={() => {
            t.record = !t.record;
            if (t.record) t.benchmark = [];
          }}
        >
          {" "}
          {t.record ? "Stop benchmark" : "Start benchmark"}{" "}
        </button>
        <button onClick={() => exportLog(false)}>JSON ↓</button>
        <button onClick={() => exportLog(true)}>CSV ↓</button>
      </div>
      <p>
        {t.benchmark.length} saved · {rows.length} recent frames · Audio{" "}
        {d?.ctx.state || "off"} · Base latency{" "}
        {d ? (1000 * d.ctx.baseLatency).toFixed(1) + " ms" : "—"}
      </p>
      {["Render FPS", "Vision FPS", "Vision ms", "ONNX ms"].map((label, i) => {
        const a = rows
          .map((r) => r[i + 1])
          .filter(Boolean)
          .sort((a, b) => a - b);
        return (
          <div className="row" key={label}>
            {label}
            <span>
              P50 {a[Math.floor(a.length * 0.5)]?.toFixed(1) || "—"} · P95{" "}
              {a[Math.floor(a.length * 0.95)]?.toFixed(1) || "—"}
            </span>
          </div>
        );
      })}
      <p>Raw (silver) / One-Euro (black)</p>
      <svg viewBox="0 0 200 35" style={{ background: "white" }}>
        {[0, 1].map((i) => (
          <polyline
            key={i}
            fill="none"
            stroke={i ? "black" : "#c4c5c7"}
            points={t.trace
              .map((v, j) => j * 2 + "," + (33 - 31 * v[i]))
              .join(" ")}
          />
        ))}
      </svg>
      {t.hands.map((h, j) => (
        <div key={j}>
          {h.side} · {h.label} {Math.round(100 * h.confidence)}%
          {h.probabilities?.map((p, i) => (
            <div key={i} className="row">
              {labels[i]} <span>{(p * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>
      ))}
      <p>Swipe trajectory</p>
      <svg viewBox="0 0 200 42">
        <polyline
          fill="none"
          stroke="black"
          points={t.swipe.points
            .map((p) => p.x * 200 + "," + p.y * 42)
            .join(" ")}
        />
      </svg>
      <b>Gesture history</b>
      {t.events.map((e, i) => (
        <p key={i}>{e}</p>
      ))}
    </div>
  );
}
