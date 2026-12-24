"use client";
import { useEffect, useState, useRef } from "react";
import { Deck } from "../lib/audioEngine";
import { Tracker } from "../lib/handTracker";
import WebcamStage from "../components/WebcamStage";
import ControlDeck from "../components/ControlDeck";
import RibbonCanvas from "../components/RibbonCanvas";
export default function Page() {
  const [t] = useState(() => new Tracker()),
    video = useRef<HTMLVideoElement>(null),
    audio = useRef<Deck | null>(null);
  const [, refresh] = useState(0);
  useEffect(() => {
    t.dead = false;
    const timer = setInterval(() => refresh((n) => n + 1), 80);
    return () => {
      clearInterval(timer);
      t.stop();
      void audio.current?.ctx.close();
    };
  }, [t]);
  function init() {
    if (!audio.current) {
      const d = (audio.current = new Deck());
      void d.ctx.resume();
      void t.run(video.current!, d);
    }
    return audio.current;
  }
  return (
    <main className="flex h-screen w-screen overflow-hidden">
      <WebcamStage tracker={t} video={video} />
      <ControlDeck
        retry={() => {
          t.apply([], performance.now(), audio.current ?? undefined);
          t.stop();
          t.dead = false;
          void t.run(video.current!, audio.current!);
        }}
        tracker={t}
        deck={audio.current}
        init={init}
      />
      <RibbonCanvas tracker={t} deck={audio.current ?? undefined} />
    </main>
  );
}
