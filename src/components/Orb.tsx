"use client";

import { useEffect, useRef, type RefObject } from "react";

export type OrbMode = "idle" | "listening" | "asking" | "waiting";

/** Green when understood, sliding through yellow to red as comprehension drops. */
export function comprehensionColor(u: number): string {
  if (u >= 70) return "hsl(142 70% 48%)";
  // Most "lost" scores land in 20-60; spread that band over red→yellow so it reads apart from the orange "asking" state.
  const hue = Math.round(Math.min(1, Math.max(0, (u - 20) / 45)) * 55);
  return `hsl(${hue} 90% 55%)`;
}

export function orbColor(mode: OrbMode, comprehension: number | null): string {
  if (mode === "listening") return "hsl(142 70% 48%)";
  if (mode === "asking") return "hsl(28 96% 56%)";
  if (comprehension === null) return "var(--accent)";
  return comprehensionColor(comprehension);
}

export default function Orb({
  mode,
  comprehension,
  level,
  onClick,
  disabled,
  label,
}: {
  mode: OrbMode;
  comprehension: number | null;
  level: RefObject<number>;
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  const core = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLDivElement>(null);
  const color = orbColor(mode, comprehension);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const loop = (t: number) => {
      const secs = (t - t0) / 1000;
      // Slow idle breath; when listening, the voice level drives the swell.
      const breath = Math.sin(secs * (mode === "asking" ? 3.2 : 1.4)) * (mode === "asking" ? 0.035 : 0.02);
      const voice = mode === "listening" ? level.current * 0.28 : 0;
      const s = 1 + breath + voice;
      if (core.current) core.current.style.transform = `scale(${s})`;
      if (halo.current) {
        halo.current.style.transform = `scale(${1.05 + breath * 2 + voice * 1.8})`;
        halo.current.style.opacity = String(0.35 + voice * 1.6 + (mode === "asking" ? 0.15 : 0));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, level]);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="group relative grid size-56 place-items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent)]/40 disabled:cursor-not-allowed sm:size-64"
    >
      <div
        ref={halo}
        className="absolute inset-0 rounded-full blur-3xl transition-colors duration-700"
        style={{ backgroundColor: color }}
      />
      <div
        ref={core}
        className="relative size-40 rounded-full shadow-2xl transition-colors duration-700 will-change-transform sm:size-44"
        style={{ backgroundColor: color }}
      >
        <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_28%,rgba(255,255,255,0.75),rgba(255,255,255,0.12)_38%,transparent_60%)]" />
        <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_70%_80%,rgba(0,0,0,0.18),transparent_55%)]" />
        <div className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/30" />
      </div>
    </button>
  );
}
