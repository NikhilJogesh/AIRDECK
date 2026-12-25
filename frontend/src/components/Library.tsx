import { standalone, basePath } from "../lib/mode";
import { useState } from "react";
import { Player, request, type Track } from "../lib/queue";
export function clock(s: number) {
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}
export default function Library({
  p,
  queue,
  close,
}: {
  p: Player;
  queue: boolean;
  close: () => void;
}) {
  const [query, search] = useState(""),
    [sort, order] = useState("added"),
    [drag, move] = useState(-1);
  const q = p.q,
    up = q.up;
  const set = (up: string[]) => p.store.setState({ up });
  async function act(path: string, opts: RequestInit) {
    try {
      await request(path, opts);
      await p.refresh();
      return true;
    } catch (e) {
      p.error = String(e);
      return false;
    }
  }
  async function upload(files: File[]) {
    for (const f of files) {
      const body = new FormData();
      body.append("file", f);
      p.message = "Uploading " + f.name;
      await act("tracks", { method: "POST", body });
    }
    p.message = "";
  }
  const tracks = p.tracks
    .filter((t) =>
      (t.title + " " + t.artist).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : Number(b[sort as keyof Track] || 0) -
          Number(a[sort as keyof Track] || 0),
    );
  function actions(t: Track) {
    const path = "tracks/" + t.id;
    return (
      <div className="actions">
        {t.status === "ready" && (
          <>
            <button
              onClick={() => {
                void p.change(t.id);
                close();
              }}
            >
              ▶ Play
            </button>
            <button onClick={() => set([t.id, ...up])}>Play next</button>
            <button onClick={() => set([...up, t.id])}>+ Queue</button>
          </>
        )}
        {t.status === "failed" && (
          <button
            onClick={() => act("jobs/" + t.id + "/retry", { method: "POST" })}
          >
            Retry
          </button>
        )}
        {!standalone && t.id !== "demo" && (
          <>
            <button
              onClick={() => {
                const title = prompt("Track title", t.title)?.trim();
                if (title) {
                  const artist = prompt("Artist", t.artist);
                  if (artist !== null)
                    void act(path, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ title, artist }),
                    });
                }
              }}
            >
              Edit
            </button>
            <button
              disabled={
                q.current === t.id ||
                p.loading === t.id ||
                !["ready", "failed"].includes(t.status)
              }
              onClick={async () => {
                if (
                  confirm("Delete " + t.title + " and its local files?") &&
                  (await act(path, { method: "DELETE" }))
                )
                  p.store.setState({
                    up: up.filter((id) => id !== t.id),
                    history: q.history.filter((id) => id !== t.id),
                  });
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
    );
  }
  if (queue)
    return (
      <>
        <p>Now · {p.find(q.current)?.title}</p>
        <div className="actions">
          <button
            onClick={() => {
              const a = [...up];
              for (let i = a.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [a[i], a[j]] = [a[j], a[i]];
              }
              set(a);
            }}
          >
            Shuffle
          </button>
          <button
            onClick={() =>
              p.store.setState({
                repeat:
                  q.repeat === "off"
                    ? "track"
                    : q.repeat === "track"
                      ? "queue"
                      : "off",
              })
            }
          >
            Repeat · {q.repeat}
          </button>
          <button onClick={() => set([])}>Clear queue</button>
        </div>
        {!up.length && <p>Add tracks from the library.</p>}
        {up.map((id, i) => (
          <article
            className="row"
            key={i}
            draggable
            onDragStart={() => move(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag < 0) return;
              const a = [...up];
              a.splice(i, 0, ...a.splice(drag, 1));
              set(a);
              move(-1);
            }}
          >
            <span className="truncate">
              ≡ {i + 1} · {p.find(id)?.title || "Unavailable"}
            </span>
            <button
              onClick={() => {
                void p.change(id);
                close();
              }}
            >
              Play
            </button>
            <button onClick={() => set(up.filter((_, j) => j !== i))}>
              Remove
            </button>
          </article>
        ))}
        <h3>History</h3>
        {q.history
          .slice()
          .reverse()
          .map((id, i) => (
            <p key={i}>{p.find(id)?.title}</p>
          ))}
      </>
    );
  return (
    <>
      {!standalone && (
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void upload(Array.from(e.dataTransfer.files));
          }}
        >
          ↑ Add or drop MP3 / WAV files
          <input
            hidden
            multiple
            type="file"
            accept=".mp3,.wav"
            onChange={(e) => {
              void upload(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
      )}
      <div className="row">
        <input
          placeholder="Search title or artist"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select value={sort} onChange={(e) => order(e.target.value)}>
          {["added", "title", "bpm", "duration"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <p>
        {standalone
          ? "Three original synth tracks · generated on your device"
          : p.online
            ? (p.bytes / 1048576).toFixed(1) + " MB local"
            : "Server offline · demo available"}{" "}
        {p.message}
      </p>
      {tracks.map((t) => (
        <article key={t.id}>
          <b>{t.title}</b>
          <p>
            {t.artist} · {clock(t.duration)} · {t.bpm || "—"} BPM · {t.status}{" "}
            {t.error}
          </p>
          {actions(t)}
        </article>
      ))}
    </>
  );
}
