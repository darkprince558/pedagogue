"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import type { AgeTier } from "@/lib/listener-profile";

export type Mood = "idle" | "listening" | "thinking" | "lost" | "partly" | "got";

/** Mood from how well the listener follows, 0-100. */
export const moodFor = (u: number | null): Mood => (u === null ? "idle" : u < 40 ? "lost" : u < 70 ? "partly" : "got");

type Build = { rx: number; ry: number; eyeR: number; eyeX: number; eyeY: number; lid: number; mouthY: number; browY: number };

/** Four builds. Small children are mostly eyes; teenagers can barely keep theirs open. */
const BUILDS: Record<AgeTier, Build> = {
  six: { rx: 72, ry: 66, eyeR: 13, eyeX: 29, eyeY: 4, lid: 0, mouthY: 30, browY: -22 },
  middle: { rx: 74, ry: 77, eyeR: 11, eyeX: 27, eyeY: -6, lid: 0, mouthY: 25, browY: -30 },
  high: { rx: 70, ry: 87, eyeR: 10, eyeX: 25, eyeY: -14, lid: 0.42, mouthY: 20, browY: -34 },
  adult: { rx: 76, ry: 90, eyeR: 9, eyeX: 27, eyeY: -18, lid: 0.12, mouthY: 20, browY: -40 },
};

const BASE = 218;

/** A slightly lopsided egg, wider at the bottom, so it sits on the ground like a person and not a ball. */
function bodyPath(b: Build): string {
  const cx = 120;
  const top = BASE - b.ry * 2;
  const mid = BASE - b.ry * 0.88;
  const { rx } = b;
  return [
    `M ${cx - 3} ${top}`,
    `C ${cx + rx * 0.62} ${top - 2}, ${cx + rx * 0.98} ${mid - b.ry * 0.52}, ${cx + rx} ${mid + 4}`,
    `C ${cx + rx * 1.03} ${mid + b.ry * 0.6}, ${cx + rx * 0.72} ${BASE}, ${cx + rx * 0.3} ${BASE}`,
    `L ${cx - rx * 0.34} ${BASE}`,
    `C ${cx - rx * 0.78} ${BASE}, ${cx - rx * 1.04} ${mid + b.ry * 0.56}, ${cx - rx} ${mid}`,
    `C ${cx - rx * 0.95} ${mid - b.ry * 0.58}, ${cx - rx * 0.6} ${top + 2}, ${cx - 3} ${top} Z`,
  ].join(" ");
}

function Hair({ tier, top }: { tier: AgeTier; top: number }) {
  const y = top;
  if (tier === "six") return <path d={`M116 ${y + 3} C110 ${y - 16}, 96 ${y - 20}, 97 ${y - 8} M118 ${y + 2} C121 ${y - 20}, 138 ${y - 24}, 135 ${y - 9}`} className="ls-line" />;
  if (tier === "middle")
    return <path d={`M92 ${y + 12} L84 ${y - 9} L103 ${y + 3} L107 ${y - 19} L121 ${y - 1} L136 ${y - 17} L139 ${y + 4} L157 ${y - 4} L149 ${y + 15}`} className="ls-hair" />;
  if (tier === "high")
    return (
      <path
        d={`M62 ${y + 57} C57 ${y + 8}, 96 ${y - 17}, 132 ${y - 9} C172 ${y - 1}, 186 ${y + 28}, 181 ${y + 56} C174 ${y + 36}, 160 ${y + 27}, 146 ${y + 26} C124 ${y + 46}, 92 ${y + 38}, 76 ${y + 41} C68 ${y + 45}, 65 ${y + 50}, 62 ${y + 57} Z`}
        className="ls-hair"
      />
    );
  return (
    <path
      d={`M60 ${y + 46} C62 ${y + 10}, 92 ${y - 10}, 126 ${y - 8} C160 ${y - 6}, 180 ${y + 18}, 181 ${y + 48} C172 ${y + 30}, 150 ${y + 22}, 100 ${y + 19} C82 ${y + 22}, 68 ${y + 32}, 60 ${y + 46} Z`}
      className="ls-hair"
    />
  );
}

const MOUTHS: Record<Mood, (y: number) => string> = {
  idle: (y) => `M108 ${y} Q120 ${y + 8} 132 ${y}`,
  listening: (y) => `M114 ${y + 2} a6 6.5 0 1 0 12 0 a6 6.5 0 1 0 -12 0`,
  thinking: (y) => `M113 ${y + 4} Q122 ${y - 3} 134 ${y + 1}`,
  lost: (y) => `M106 ${y + 5} q5 -7 10 -1 t10 0 t9 -2`,
  partly: (y) => `M109 ${y + 3} L131 ${y + 1}`,
  got: (y) => `M101 ${y - 3} Q120 ${y + 1} 139 ${y - 3} Q136 ${y + 20} 120 ${y + 20} Q104 ${y + 20} 101 ${y - 3} Z`,
};

/** Left and right brow: [lift, tilt in degrees]. Positive tilt raises the inner end. */
const BROWS: Record<Mood, [[number, number], [number, number]]> = {
  idle: [[0, 0], [0, 0]],
  listening: [[-5, 0], [-5, 0]],
  thinking: [[2, -8], [-8, -6]],
  lost: [[2, 14], [-11, -12]],
  partly: [[0, 6], [-5, -4]],
  got: [[-9, 0], [-9, 0]],
};

/**
 * The listener: one drawn character whose build comes from its age and whose face shows how well it follows.
 * Purely decorative (the words next to it carry the meaning), so it is hidden from assistive technology.
 */
export default function Listener({
  tier,
  glasses = false,
  mood,
  level,
  lookAt,
  className = "",
  still = false,
}: {
  tier: AgeTier;
  glasses?: boolean;
  mood: Mood;
  /** Live mic or typing level, 0-1. */
  level?: RefObject<number>;
  /** Fixed gaze, each axis -1..1. Without it the eyes follow the pointer. */
  lookAt?: { x: number; y: number };
  className?: string;
  /** No idle motion or pointer tracking, for small static uses. */
  still?: boolean;
}) {
  const root = useRef<SVGSVGElement>(null);
  const clip = useId();
  const b = BUILDS[tier];
  const cy = BASE - b.ry;
  const top = BASE - b.ry * 2;
  const body = bodyPath(b);
  const [lb, rb] = BROWS[mood];
  const gx = lookAt?.x;
  const gy = lookAt?.y;

  useEffect(() => {
    const el = root.current;
    if (!el || still) return;
    const set = (x: number, y: number) => {
      el.style.setProperty("--gx", `${(x * 5).toFixed(2)}px`);
      el.style.setProperty("--gy", `${(y * 4).toFixed(2)}px`);
    };
    if (gx !== undefined && gy !== undefined) {
      set(gx, gy);
      return;
    }
    set(0, 0);
    if (!matchMedia("(pointer: fine)").matches) return;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - r.left - r.width / 2) / 320;
      const dy = (e.clientY - r.top - r.height / 2) / 260;
      const d = Math.max(1, Math.hypot(dx, dy));
      set(dx / d, dy / d);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [gx, gy, still]);

  // The body swells a little with your voice; written straight to a CSS variable so React stays out of it.
  useEffect(() => {
    const el = root.current;
    if (!el || !level || mood !== "listening") return;
    let raf = 0;
    let v = 0;
    const tick = () => {
      const target = Math.sqrt(Math.max(0, Math.min(1, level.current ?? 0)));
      v += (target - v) * (target > v ? 0.35 : 0.12);
      el.style.setProperty("--lv", v.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--lv", "0");
    };
  }, [level, mood]);

  const eye = (side: -1 | 1) => {
    const x = 120 + side * b.eyeX;
    const y = cy + b.eyeY;
    return mood === "got" ? (
      <path key={side} d={`M${x - b.eyeR - 1} ${y + 3} Q${x} ${y - b.eyeR - 3} ${x + b.eyeR + 1} ${y + 3}`} className="ls-line" />
    ) : (
      <g key={side}>
        <g className="ls-gaze">
          <g className="ls-blink" style={{ transformOrigin: `${x}px ${y}px` }}>
            <ellipse cx={x} cy={y} rx={b.eyeR} ry={b.eyeR * 1.18} className="ls-ink" />
            <circle cx={x + b.eyeR * 0.34} cy={y - b.eyeR * 0.42} r={b.eyeR * 0.3} fill="#fff" />
          </g>
        </g>
        {b.lid > 0 && mood !== "listening" && mood !== "thinking" && (
          <path
            d={`M${x - b.eyeR - 5} ${y - b.eyeR * 2.1} h${b.eyeR * 2 + 10} V${y - b.eyeR * 1.18 + b.eyeR * 2.36 * b.lid} h${-(b.eyeR * 2 + 10)} Z`}
            className="ls-lid"
          />
        )}
        {b.lid > 0.3 && mood !== "listening" && mood !== "thinking" && (
          <path d={`M${x - b.eyeR - 3} ${y - b.eyeR * 1.18 + b.eyeR * 2.36 * b.lid} h${b.eyeR * 2 + 6}`} className="ls-line ls-thin" />
        )}
      </g>
    );
  };

  const brow = (side: -1 | 1, [lift, tilt]: [number, number]) => {
    const x = 120 + side * b.eyeX;
    const y = cy + b.browY;
    return (
      <path
        d={`M${x - 11} ${y + 1} Q${x} ${y - 5} ${x + 11} ${y + 1}`}
        className="ls-line ls-brow"
        style={{ transform: `translateY(${lift}px) rotate(${side === -1 ? -tilt : tilt}deg)`, transformOrigin: `${x}px ${y}px` }}
      />
    );
  };

  return (
    <svg ref={root} viewBox="0 0 240 240" aria-hidden className={`listener ${className}`} data-mood={mood} data-still={still || undefined}>
      <defs>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>
      <ellipse cx="122" cy="221" rx={b.rx * 0.86} ry="7" className="ls-shadow" />
      <g className="ls-hop">
        <g className="ls-tilt">
          <g className="ls-breathe">
            <path d={body} className="ls-body" />
            <g clipPath={`url(#${clip})`}>
              <path d={body} className="ls-shade" transform="translate(-15 -11)" />
            </g>
            <path d={body} className="ls-outline" />
            <g className="ls-face">
              {glasses && (
                <g className="ls-lens">
                  <circle cx={120 - b.eyeX} cy={cy + b.eyeY} r={b.eyeR + 9} />
                  <circle cx={120 + b.eyeX} cy={cy + b.eyeY} r={b.eyeR + 9} />
                </g>
              )}
              {eye(-1)}
              {eye(1)}
              {glasses && (
                <g className="ls-line ls-thin">
                  <circle cx={120 - b.eyeX} cy={cy + b.eyeY} r={b.eyeR + 9} />
                  <circle cx={120 + b.eyeX} cy={cy + b.eyeY} r={b.eyeR + 9} />
                  <path d={`M${120 - b.eyeX + b.eyeR + 9} ${cy + b.eyeY - 2} q${b.eyeX - b.eyeR - 9} -6 ${2 * (b.eyeX - b.eyeR - 9)} 0`} />
                </g>
              )}
              {(tier !== "high" || mood === "lost") && (
                <>
                  {brow(-1, lb)}
                  {brow(1, rb)}
                </>
              )}
              <path key={mood} d={MOUTHS[mood](cy + b.mouthY)} className={`ls-line ls-mouth ${mood === "got" ? "ls-open" : ""} ${mood === "listening" ? "ls-ink" : ""}`} />
              {mood === "got" && tier === "middle" && <path d={`M116 ${cy + b.mouthY - 1} v7 h8 v-7`} fill="#fff" className="ls-tooth" />}
            </g>
            <Hair tier={tier} top={top} />
          </g>
        </g>
      </g>
    </svg>
  );
}
