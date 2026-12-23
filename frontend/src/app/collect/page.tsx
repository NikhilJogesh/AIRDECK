"use client";
import { useState, useRef, useEffect } from "react";
import { Tracker } from "../../lib/handTracker";
import { labels } from "../../lib/onnxClassifier";
import WebcamStage from "../../components/WebcamStage";
export default function Collect() {
  const [t] = useState(() => new Tracker()),
    video = useRef<HTMLVideoElement>(null);
  const [id, select] = useState(0),
    [held, hold] = useState(false),
    [, update] = useState(0);
  const [rows] = useState(() => labels.map(() => [] as string[]));
  useEffect(() => {
    t.dead = false;
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        hold(true);
      }
    };
    const up = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", up);
    const timer = setInterval(() => update((x) => x + 1), 100);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", up);
      t.stop();
    };
  }, [t]);
  useEffect(() => {
    t.sample = (h) => {
      if (held) rows[id].push([labels[id], ...h.features].join(","));
    };
  }, [id, held, t, rows]);
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          ["label", ...Array.from({ length: 63 }, (_, i) => "f" + i)].join(
            ",",
          ) +
            "\n" +
            rows.flat().join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "gestures_dataset.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <main className="flex h-screen w-screen overflow-hidden">
      <WebcamStage video={video} tracker={t} />
      <section className="deck collect">
        <h2>COLLECT</h2>
        <button
          disabled={!!t.camera || t.status === "CONNECTING"}
          onClick={() => t.run(video.current!)}
        >
          ENABLE CAMERA
        </button>
        <p>Show one hand. Hold SPACE to record.</p>
        {labels.map((l, i) => (
          <button
            className="row"
            key={l}
            aria-pressed={i === id}
            onClick={() => select(i)}
          >
            {l}
            <span>{rows[i].length}</span>
          </button>
        ))}
        <p>
          {held
            ? t.hands.length === 1
              ? "● RECORDING"
              : "SHOW ONE HAND"
            : "STANDBY"}
        </p>
        <button
          className="primary"
          disabled={!rows.some((a) => a.length)}
          onClick={download}
        >
          ↓ EXPORT CSV
        </button>
      </section>
    </main>
  );
}
