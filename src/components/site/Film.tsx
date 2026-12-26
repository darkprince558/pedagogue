"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../ui";

/** The film has no soundtrack. It plays only while on screen, and not at all for people who prefer less motion. */
export default function Film() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const paused = useRef(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting && !paused.current ? v.play().catch(() => {}) : v.pause()), { threshold: 0.4 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <figure>
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        poster="/film/poster.jpg"
        width={1920}
        height={1080}
        className="aspect-video w-full rounded-3xl border-[2.5px] border-ink/80 bg-pad"
        aria-label="A short silent film: a student explains the derivative to an eight-year-old, gets stuck, fixes it, and comes back to it before the exam."
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        <source src="/film/pedagogue.mp4" type="video/mp4" />
      </video>
      <figcaption className="mt-2 flex items-center justify-between text-soft">
        <span>Forty seconds, no sound.</span>
        <Button
          kind="plain"
          onClick={() => {
            const v = ref.current;
            if (!v) return;
            paused.current = playing;
            if (playing) v.pause();
            else void v.play();
          }}
        >
          {playing ? "Pause" : "Play"}
        </Button>
      </figcaption>
    </figure>
  );
}
