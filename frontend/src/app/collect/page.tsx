"use client";
import { useState, useRef, useEffect } from "react";
import { get, set } from "idb-keyval";
import { Tracker } from "../../lib/handTracker";
import { labels } from "../../lib/onnxClassifier";
import WebcamStage from "../../components/WebcamStage";
type Batch = {
  id: string;
  session: string;
  participant: string;
  lighting: string;
  distance: string;
  orientation: string;
  label: string;
  frames: number[][];
};
const guides = [
  "Touch thumb to index finger",
  "Curl all fingers",
  "Spread fingers upright",
  "Extend index and middle",
  "Fist with thumb raised",
  "Tilt open hand sideways",
  "Relax the fingers",
];
const key = "airdeck-sessions-v2";
export default function Collect() {
  const [t] = useState(() => new Tracker()),
    video = useRef<HTMLVideoElement>(null);
  const [id, select] = useState(0),
    [held, hold] = useState(false),
    [, update] = useState(0);
  const [batches, save] = useState<Batch[]>([]),
    [ready, enable] = useState(false),
    [error, warn] = useState("");
  const [session, change] = useState(""),
    [meta, edit] = useState({
      participant: "P01",
      lighting: "daylight",
      distance: "near",
      orientation: "front",
    });
  const current = useRef<Batch | null>(null);
  useEffect(() => {
    t.dead = false;
    get<Batch[]>(key)
      .then((data) => {
        const last = data?.at(-1);
        if (last) {
          save(data!);
          const { participant, lighting, distance, orientation } = last;
          edit({ participant, lighting, distance, orientation });
        }
        change(last?.session || crypto.randomUUID());
        enable(true);
      })
      .catch(() => warn("Storage unavailable"));
    const timer = setInterval(() => update((n) => n + 1), 100);
    return () => {
      clearInterval(timer);
      t.stop();
    };
  }, [t]);
  useEffect(() => {
    if (ready)
      set(key, batches).catch(() =>
        warn("Could not save locally. Export now."),
      );
  }, [ready, batches]);
  useEffect(() => {
    t.sample = (h) => {
      if (
        current.current &&
        h.features.every(Number.isFinite) &&
        Math.hypot(...h.features.slice(27, 30)) > 0.99
      )
        current.current.frames.push(h.features);
    };
    function down(e: KeyboardEvent) {
      if (e.code !== "Space" || e.target instanceof HTMLInputElement || !ready)
        return;
      e.preventDefault();
      if (e.repeat || current.current || !meta.participant.trim()) return;
      current.current = {
        ...meta,
        label: labels[id],
        id: crypto.randomUUID(),
        session,
        frames: [],
      };
      hold(true);
    }
    function up(e: Event) {
      if (e instanceof KeyboardEvent && e.code !== "Space") return;
      const batch = current.current;
      current.current = null;
      hold(false);
      if (batch?.frames.length) save((old) => [...old, batch]);
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", up);
    };
  }, [id, meta, ready, session, t]);
  function download() {
    const fields = [
      "label",
      "session",
      "participant",
      "lighting",
      "distance",
      "orientation",
      "id",
    ] as const;
    const csv = [
      [...fields, ...Array.from({ length: 63 }, (_, i) => "f" + i)].join(","),
      ...batches.flatMap((b) =>
        b.frames.map((f) => [...fields.map((k) => b[k]), ...f].join(",")),
      ),
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "gestures_dataset.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const counts = labels.map(
    (label) =>
      batches
        .filter((b) => b.label === label)
        .reduce((a, b) => a + b.frames.length, 0) +
      (current.current?.label === label ? current.current.frames.length : 0),
  );
  return (
    <main className="flex h-screen w-screen overflow-hidden">
      <WebcamStage tracker={t} video={video} />
      <section className="deck collect">
        <div className="row">
          <h2>COLLECT</h2>
          <button
            disabled={!!t.camera || t.status === "CONNECTING"}
            onClick={() => t.run(video.current!)}
          >
            ENABLE CAMERA
          </button>
        </div>
        <div className="row">
          Session {session.slice(0, 6)} ·{" "}
          {new Set([...batches.map((b) => b.session), session]).size} / 3+
          <button disabled={held} onClick={() => change(crypto.randomUUID())}>
            New session
          </button>
        </div>
        <div className="fields">
          {Object.entries(meta).map(([k, v]) => (
            <label key={k}>
              {k}
              <input
                disabled={held}
                value={v}
                onChange={(e) =>
                  edit({
                    ...meta,
                    [k]: e.target.value.replace(/[^a-zA-Z0-9 _]/g, ""),
                  })
                }
              />
            </label>
          ))}
        </div>
        <p>
          Show one hand. Hold SPACE to record. Vary conditions between sessions.
        </p>
        {labels.map((label, i) => (
          <button
            key={label}
            disabled={held}
            aria-pressed={id === i}
            className="row"
            onClick={() => select(i)}
          >
            {label}
            <span>
              {batches
                .filter((b) => b.session === session && b.label === label)
                .reduce((n, b) => n + b.frames.length, 0)}{" "}
              here · {counts[i]} / 250
            </span>
          </button>
        ))}
        <p>
          {guides[id]} ·{" "}
          {held
            ? t.hands.length === 1
              ? "● RECORDING"
              : "SHOW ONE HAND"
            : "STANDBY"}{" "}
          {error}
        </p>
        <div className="row">
          <button
            disabled={held || !batches.length}
            onClick={() => save(batches.slice(0, -1))}
          >
            Undo take
          </button>
          <button
            disabled={held}
            onClick={() => {
              if (confirm("Delete this pose in this session?"))
                save(
                  batches.filter(
                    (b) => b.session !== session || b.label !== labels[id],
                  ),
                );
            }}
          >
            Clear pose
          </button>
          <button disabled={held || !batches.length} onClick={download}>
            ↓ EXPORT CSV ({counts.reduce((a, b) => a + b, 0)})
          </button>
        </div>
      </section>
    </main>
  );
}
