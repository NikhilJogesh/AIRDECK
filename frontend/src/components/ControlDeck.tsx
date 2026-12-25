import { standalone, basePath } from "../lib/mode";
import { useEffect, useState } from "react";
import { Deck, stems } from "../lib/audioEngine";
import type { Tracker } from "../lib/handTracker";
import { Player, defaults } from "../lib/queue";
import Library, { clock } from "./Library";
import Engineering from "./Engineering";
import TelemetryHUD from "./TelemetryHUD";
export default function ControlDeck({
  deck: d,
  init,
  tracker: t,
  retry,
}: {
  deck: Deck | null;
  init: () => Deck;
  tracker: Tracker;
  retry: () => void;
}) {
  const [p] = useState(() => new Player(init));
  const [panel, show] = useState("");
  const [devices, list] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (panel === "Settings")
      navigator.mediaDevices
        ?.enumerateDevices()
        .then((a) => list(a.filter((x) => x.kind === "videoinput")))
        .catch(() => list([]));
  }, [panel]);
  const q = p.q;
  function open(name: string) {
    if (panel === "Guide") localStorage.setItem("airdeck-welcome", "1");
    show(name);
    window.history.replaceState(
      null,
      "",
      basePath + (name === "Engineering" ? "/engineering/" : "/"),
    );
  }
  function full() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
  useEffect(() => {
    void p.store.persist.rehydrate();
    if (location.pathname.replace(/\/$/, "") === basePath + "/engineering")
      show("Engineering");
    void p.refresh();
    const timer = standalone
      ? undefined
      : setInterval(() => void p.refresh(), 3500);
    const guide = () => show("Guide");
    window.addEventListener("guide", guide);
    if (
      standalone &&
      !localStorage.getItem("airdeck-welcome") &&
      !location.pathname.includes("engineering")
    )
      guide();
    const sync = () => {
      const q = p.q;
      t.cameraEnabled = q.camera;
      t.device = q.device;
      t.confidence = q.confidence;
      t.model = q.model;
      t.mirror = q.mirror;
      t.quality = q.quality;
      t.enabled = q.enabled;
      t.swipes = q.swipe;
      t.motion = q.motion;
    };
    sync();
    const unsub = p.store.subscribe(sync);
    t.navigate = (step) => p.navigate(step);
    return () => {
      clearInterval(timer);
      window.removeEventListener("guide", guide);
      unsub();
    };
  }, [p, t]);
  useEffect(() => {
    const timer = d ? setInterval(() => p.tick(d), 35) : undefined;
    function keys(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat
      )
        return;
      const k = e.key.toLowerCase();
      if (panel === "Guide" && k !== "escape") return;
      if (k === "escape") open("");
      else if (k === "b" || k === "q" || k === "e")
        open(k === "b" ? "Library" : k === "q" ? "Queue" : "Engineering");
      else if (k === "f") full();
      else if (k === "g") p.store.setState({ enabled: !p.q.enabled });
      else if (k === " ") {
        e.preventDefault();
        p.play();
      } else if (k === "arrowright" || k === "arrowleft") {
        const dir = k === "arrowright" ? 1 : -1;
        if (e.shiftKey) p.navigate(dir);
        else if (d?.duration) d.seek(d.position() + dir * 5);
      } else if (k === "l") d?.toggle(1);
      else if (k === "r") d?.reset();
      else if (d && /^[1-4]$/.test(k)) {
        const i = +k - 1;
        d.muted[i] = !d.muted[i];
        d.mix();
      }
    }
    window.addEventListener("keydown", keys);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", keys);
    };
  }, [d, p, panel]);
  function begin(camera: boolean) {
    p.store.setState({ camera, enabled: true });
    if (d && !!t.camera !== camera) retry();
    open("");
    if (!d?.playing) p.play();
  }
  const track = p.find(q.current),
    pos = d?.position() || 0,
    duration = d?.duration || track?.duration || 0;
  return (
    <section className="deck performance">
      <nav className="row">
        {["Library", "Queue", "Engineering", "Settings"].map((name) => (
          <button key={name} onClick={() => open(name)}>
            {name}
            {name === "Queue" ? " " + q.up.length : ""}
          </button>
        ))}
        <button aria-label="Fullscreen" onClick={full}>
          ⛶
        </button>
      </nav>
      <div className="row">
        <button className="song truncate" onClick={() => open("Library")}>
          {p.loading ? "Loading…" : track?.title || "Select track"} ↗
        </button>
        <span>{track?.artist.slice(0, 18)}</span>
        <b>{Math.round(d?.bpm ?? track?.bpm ?? 0) || "—"} BPM</b>
      </div>
      <label className="timeline">
        <svg viewBox="0 0 512 32" preserveAspectRatio="none">
          {d?.beats.map((v, i) => (
            <path
              key={"b" + i}
              stroke="black"
              strokeWidth={0.6}
              d={"M" + (v / duration) * 512 + " 0v" + (i % 4 ? 4 : 9)}
            />
          ))}
          {p.next && duration > 0 && (
            <rect
              x={512 * Math.max(0, 1 - q.fade / duration)}
              width={512 * Math.min(1, q.fade / duration)}
              y={1}
              height={30}
              fill="none"
              stroke="black"
              strokeDasharray="3 3"
            />
          )}
          {p.peaks.map((a, i) => (
            <path
              key={i}
              stroke={i / p.peaks.length < pos / duration ? "black" : "white"}
              d={"M" + i + " " + (16 - 15 * a) + "v" + 30 * a}
            />
          ))}
        </svg>
        {d?.range && (
          <span
            style={{
              left: (d.range[0] / duration) * 100 + "%",
              width: ((d.range[1] - d.range[0]) / duration) * 100 + "%",
            }}
          />
        )}
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={duration}
          step={0.01}
          value={pos}
          disabled={!d?.duration}
          onChange={(e) => d?.seek(+e.target.value)}
        />
      </label>
      <div className="row">
        <span>{clock(pos)}</span>
        <button
          disabled={!q.history.length}
          aria-label="Previous song"
          onClick={() => p.navigate(-1)}
        >
          ◀◀
        </button>
        <button className="primary" onClick={() => p.play()}>
          {!p.loaded ? "▶ START AIRDECK" : d?.playing ? "Ⅱ PAUSE" : "▶ PLAY"}
        </button>
        <button
          aria-label="Next song"
          disabled={!p.next}
          onClick={() => p.navigate(1)}
        >
          ▶▶
        </button>
        <span>{clock(duration)}</span>
      </div>
      <div className="row">
        <h2>STEMS</h2>
        <span>↻ LOOP</span>
        {[0.25, 0.5, 1, 2, 4, 8].map((n, i) => (
          <button
            key={n}
            disabled={!d?.beats.length}
            aria-label={n + " bar loop"}
            aria-pressed={d?.loop === n}
            onClick={() => d?.toggle(n)}
          >
            {["¼", "½", "1", "2", "4", "8"][i]}
          </button>
        ))}
      </div>
      <div className="strips">
        {stems.map((s, i) => {
          const gain = d?.gains[i] ?? 1,
            m = d?.levels[i];
          return (
            <div className="strip" key={s}>
              <b>{s}</b>
              <svg viewBox="0 0 64 16">
                <polyline
                  points={m?.line || "0,8 64,8"}
                  fill="none"
                  stroke="black"
                />
              </svg>
              <div className="fader">
                <input
                  type="range"
                  aria-label={s}
                  min={0}
                  max={150}
                  value={Math.round(gain * 100)}
                  disabled={!d?.duration}
                  onDoubleClick={() => {
                    if (d) {
                      d.gains[i] = 1;
                      d.mix();
                    }
                  }}
                  onChange={(e) => {
                    if (d) {
                      d.gains[i] = +e.target.value / 100;
                      d.mix();
                    }
                  }}
                />
                <div className="vu">
                  <div
                    style={{ height: Math.min(100, (m?.rms || 0) * 240) + "%" }}
                  />
                  <i
                    style={{ bottom: Math.min(99, (m?.peak || 0) * 100) + "%" }}
                  />
                </div>
              </div>
              <span>{Math.round(100 * gain)}%</span>
              <small>
                {gain ? (20 * Math.log10(gain)).toFixed(1) : "−∞"} dB
              </small>
              <div className="row">
                {(["muted", "isolated"] as const).map((k, j) => (
                  <button
                    key={k}
                    aria-label={(j ? "Solo " : "Mute ") + s}
                    aria-pressed={!!d?.[k][i]}
                    disabled={!d}
                    onClick={() => {
                      if (d) {
                        d[k][i] = !d[k][i];
                        d.mix();
                      }
                    }}
                  >
                    {j ? "S" : "M"}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row fx">
        {["Filter", "Reverb", "Master"].map((name, i) => (
          <label key={name}>
            {name}
            <input
              type="range"
              min={0}
              max={100}
              disabled={!d}
              value={Math.round(
                100 *
                  ([d?.cutoff, d?.space, d?.volume.gain.value][i] ??
                    [0.5, 0, 1][i]),
              )}
              onChange={(e) => {
                const v = +e.target.value / 100;
                if (d) {
                  if (i === 0) d.sweep(v);
                  else if (i === 1) d.verb(v);
                  else d.volume.gain.value = v;
                }
              }}
            />
          </label>
        ))}
        <button onClick={() => d?.reset()}>Reset</button>
      </div>
      <button className="truncate" onClick={() => open("Queue")}>
        {d?.transition()
          ? "Crossfade · " + d.transition().toFixed(1) + " s → " + track?.title
          : "Up next / " + (p.find(p.next)?.title || "Open queue")}
      </button>
      <TelemetryHUD t={t} />
      {panel && (
        <section className="panel">
          <div className="row">
            <h2>{panel === "Engineering" ? "ENGINE" : panel.toUpperCase()}</h2>
            <button onClick={() => open("")}>Close ×</button>
          </div>
          {panel === "Guide" ? (
            <div className="intro">
              <p>01 / MIX IN YOUR BROWSER</p>
              <h3>
                Four stems.
                <br />
                Two hands.
              </h3>
              <p>
                Start with three original electronic tracks. Drag a fader, press
                M to mute a stem or S to solo it. Use the arrows beside Play to
                crossfade.
              </p>
              <div className="poses">
                <b>LEFT HAND</b>
                <b>RIGHT HAND</b>
                <span>Pinch · Solo vocals</span>
                <span>Palm ↕ Bass</span>
                <span>Fist · Cut drums</span>
                <span>Tilt · Reverb</span>
                <span>Palm ↕ Filter</span>
                <span>Thumb up · Reset</span>
                <span>Peace · Loop</span>
                <span>Swipes · Settings</span>
              </div>
              <button className="primary" onClick={() => begin(false)}>
                ▶ Play without camera
              </button>
              <button onClick={() => begin(true)}>
                Start with hand tracking ↗
              </button>
              <p>
                Camera frames stay on this device. If access is denied, the
                mixer still works. Reopen this guide from How to play.
              </p>
            </div>
          ) : panel === "Engineering" ? (
            <Engineering t={t} d={d} />
          ) : panel === "Settings" ? (
            <>
              <label>
                Crossfade{" "}
                <select
                  value={q.fade}
                  onChange={(e) => p.store.setState({ fade: +e.target.value })}
                >
                  {[0, 2, 4, 8, 12].map((s) => (
                    <option key={s} value={s}>
                      {s} seconds
                    </option>
                  ))}
                </select>
              </label>
              <button
                aria-pressed={q.camera}
                onClick={() => {
                  p.store.setState({ camera: !q.camera });
                  if (d) retry();
                }}
              >
                Camera · {q.camera ? "On" : "Off"}
              </button>
              <label>
                Camera source{" "}
                <select
                  value={q.device}
                  onChange={(e) => {
                    p.store.setState({ device: e.target.value });
                    if (d) retry();
                  }}
                >
                  <option value="">Default</option>
                  {devices
                    .filter((a) => a.deviceId)
                    .map((a, i) => (
                      <option key={a.deviceId} value={a.deviceId}>
                        {a.label || "Camera " + (i + 1)}
                      </option>
                    ))}
                </select>
              </label>
              <button
                aria-pressed={q.mirror}
                onClick={() => p.store.setState({ mirror: !q.mirror })}
              >
                Mirror camera · {q.mirror ? "On" : "Off"}
              </button>
              <label>
                Classifier{" "}
                <select
                  value={q.model}
                  onChange={(e) => p.store.setState({ model: e.target.value })}
                >
                  <option>Auto</option>
                  <option>Heuristic</option>
                  {!standalone && <option>ONNX</option>}
                </select>{" "}
                · {t.mode} active
              </label>
              <label>
                Minimum confidence {Math.round(q.confidence * 100)}%{" "}
                <input
                  type="range"
                  min={0.5}
                  max={0.95}
                  step={0.05}
                  value={q.confidence}
                  onChange={(e) =>
                    p.store.setState({ confidence: +e.target.value })
                  }
                />
              </label>
              <label>
                Vision FPS limit{" "}
                <select
                  value={q.quality}
                  onChange={(e) =>
                    p.store.setState({ quality: +e.target.value })
                  }
                >
                  <option>60</option>
                  <option>30</option>
                  <option>15</option>
                </select>
              </label>
              {(["enabled", "swipe", "motion"] as const).map((key, i) => (
                <button
                  key={key}
                  aria-pressed={q[key]}
                  onClick={() => p.store.setState({ [key]: !q[key] })}
                >
                  {
                    [
                      "Gesture controls",
                      "Swipe navigation",
                      "Animated ribbons",
                    ][i]
                  }{" "}
                  · {q[key] ? "On" : "Off"}
                </button>
              ))}
              <button
                onClick={() => {
                  init();
                  if (d) retry();
                }}
              >
                Restart camera
              </button>
              <button
                onClick={() =>
                  p.store.setState({
                    camera: !standalone,
                    device: "",
                    confidence: 0.6,
                    model: "Auto",
                    mirror: true,
                    quality: 60,
                    fade: defaults.fade,
                    swipe: false,
                    enabled: true,
                    motion: true,
                  })
                }
              >
                Restore defaults
              </button>
              <p>
                Left hand · Pinch for vocals, fist to mute drums, open palm for
                filter, peace for loop.
              </p>
              <p>
                Right hand · Open palm for bass, twist for reverb, thumb up to
                reset. Swipe left for next or right for previous when enabled.
              </p>
              <p>
                Space plays or pauses. Shift + arrows changes songs. Arrows
                seek. 1–4 mute. L loops. R resets. B library. Q queue. E
                engineering. G gestures. F fullscreen.
              </p>
            </>
          ) : (
            <Library p={p} queue={panel === "Queue"} close={() => open("")} />
          )}
        </section>
      )}
      {p.error && (
        <button className="notice" onClick={() => (p.error = "")}>
          {p.error} ×
        </button>
      )}
    </section>
  );
}
