import { useState } from "react";
import { Deck, stems } from "../lib/audioEngine";
import type { Tracker } from "../lib/handTracker";
import TelemetryHUD from "./TelemetryHUD";
const api = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export default function ControlDeck({
  deck: d,
  init,
  tracker,
}: {
  deck: Deck | null;
  init: () => Deck;
  tracker: Tracker;
}) {
  const [name, title] = useState("Demo / 01"),
    [busy, set] = useState(false),
    [message, msg] = useState("");
  async function load(file?: File) {
    const engine = init();
    set(true);
    msg(file ? "SEPARATING…" : "LOADING…");
    try {
      if (file) {
        const body = new FormData();
        body.append("file", file);
        const r = await fetch(api + "/api/process-track", {
          method: "POST",
          body,
        });
        if (!r.ok) throw Error();
        const meta = await r.json();
        for (const key in meta.stems)
          meta.stems[key] = new URL(meta.stems[key], api).href;
        await engine.load(api, meta);
        title(file.name);
      } else title(await engine.load());
      msg("");
      engine.play();
    } catch {
      msg("UPLOAD FAILED · CHECK FILE / SERVER");
    } finally {
      set(false);
    }
  }
  return (
    <section className="deck">
      <div className="upper">
        <div className="row">
          <button
            className="primary"
            disabled={busy && !d?.duration}
            onClick={() =>
              !d?.duration ? load() : d.playing ? d.pause() : d.play()
            }
          >
            {d?.playing
              ? "Ⅱ PAUSE"
              : d?.duration
                ? "▶ PLAY"
                : "▶ START AIRDECK"}
          </button>
          <button disabled={busy} onClick={() => load()}>
            DEMO
          </button>
          <label className="upload">
            ↑ UPLOAD
            <input
              hidden
              type="file"
              accept=".mp3,.wav"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) load(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="row track">
          <span className="truncate">{message || name}</span>
          <span>{(d?.position() || 0).toFixed(1)} s</span>
          <span>{Math.round(d?.bpm || 120)} BPM</span>
        </div>
        <div className="row">
          <h2>STEMS</h2>
          <span>↻ LOOP</span>
          {[1, 2].map((i) => (
            <button
              key={i}
              disabled={!d?.duration}
              aria-pressed={d?.loop === i}
              onClick={() => d?.toggle(i)}
            >
              {i} BAR
            </button>
          ))}
          <button onClick={() => d?.reset()}>RESET</button>
        </div>
        <div className="channels">
          {stems.map((s, i) => (
            <label key={s}>
              <span>
                0{i + 1} / {s}
              </span>
              <input
                type="range"
                min="0"
                max="150"
                disabled={!d?.duration}
                value={Math.round((d?.gains[i] ?? 1) * 100)}
                onChange={(e) => {
                  if (d) {
                    d.gains[i] = +e.target.value / 100;
                    d.mix();
                  }
                }}
              />
              <b>{Math.round((d?.nodes[i].gain.value ?? 1) * 100)}%</b>
            </label>
          ))}
        </div>
      </div>
      <div className="lower">
        <div className="guide">
          {[
            [
              "LEFT",
              "Pinch · Solo vocals",
              "Fist · Cut drums",
              "Palm ↕ Filter",
              "Peace · Loop",
            ],
            ["RIGHT", "Palm ↕ Bass", "Twist · Reverb", "Thumb up · Reset"],
          ].map((a) => (
            <div key={a[0]}>
              <b>{a[0]}</b>
              {a.slice(1).map((v) => (
                <span key={v}>{v}</span>
              ))}
            </div>
          ))}
        </div>
        <TelemetryHUD t={tracker} />
      </div>
    </section>
  );
}
