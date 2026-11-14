"use client";

import { useEffect, useRef, type RefObject } from "react";
import {
  breathCurve,
  clamp01,
  critical,
  easeInCubic,
  easeOutCubic,
  hslToRgb,
  mixRgb,
  noise,
  oklabToRgb,
  rgba,
  rgbToOklab,
  smoothed,
  type Vec3,
} from "@/lib/orb-motion";
import { haptic } from "@/lib/motion";

export type OrbMode = "idle" | "listening" | "asking" | "waiting";

const GREEN: Vec3 = [142, 70, 48];
const ORANGE: Vec3 = [28, 96, 56];

function oklch(rgb: Vec3): Vec3 {
  const [L, a, b] = rgbToOklab(rgb);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

/**
 * Green when understood, a yellow band when shaky, red when lost. Hues 15-40 are deliberately
 * skipped: that is the orange reserved for "asking", so the two states can never look alike.
 */
function comprehensionHsl(u: number): Vec3 {
  if (u >= 70) return GREEN;
  if (u >= 45) return [Math.round(46 + ((u - 45) / 25) * 10), 92, 52];
  return [Math.round(clamp01(u / 45) * 12), 85, 54];
}

// Idle with no signal yet is neutral glass; the accent colour is for UI chrome only.
const NEUTRAL_LIGHT: Vec3 = [0.86, 0.87, 0.9];
const NEUTRAL_DARK: Vec3 = [0.46, 0.48, 0.52];
// Long enough to register as "asking" even when a reply streams back almost instantly.
const MIN_ASKING_S = 0.7;

export function comprehensionColor(u: number): string {
  const [h, s, l] = comprehensionHsl(u);
  return `hsl(${h} ${s}% ${l}%)`;
}

type Ring = { born: number; life: number; strength: number; kind: "ripple" | "bloom" | "pull" };
type Mote = { born: number; life: number; angle: number; dist: number; size: number; swirl: number };

// Per-state motion: breath period (s) and depth, surface wobble, glow.
const PROFILE = {
  idle: { period: 5.6, depth: 0.026, wobble: 0.006, glow: 0.32 },
  listening: { period: 3.8, depth: 0.012, wobble: 0.012, glow: 0.38 },
  asking: { period: 2.4, depth: 0.03, wobble: 0.009, glow: 0.42 },
} as const;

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
  const canvas = useRef<HTMLCanvasElement>(null);
  // Props flow into the long-lived render loop through refs so state changes never restart it (no phase jumps).
  const modeRef = useRef(mode);
  const compRef = useRef(comprehension);
  useEffect(() => {
    modeRef.current = mode;
    compRef.current = comprehension;
  }, [mode, comprehension]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;

    const reduceMq = matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reduceMq.matches;
    const onReduce = () => (reduced = reduceMq.matches);
    reduceMq.addEventListener("change", onReduce);

    let cssSize = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cssSize = el.clientWidth;
      el.width = Math.round(cssSize * dpr);
      el.height = Math.round(cssSize * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let dark = document.documentElement.classList.contains("dark");

    const targetLch = (m: "idle" | "listening" | "asking"): Vec3 => {
      const u = compRef.current;
      if (m === "listening") return oklch(hslToRgb(...GREEN));
      if (m === "asking") return oklch(hslToRgb(...ORANGE));
      if (u === null) return oklch(dark ? NEUTRAL_DARK : NEUTRAL_LIGHT);
      return oklch(hslToRgb(...comprehensionHsl(u)));
    };
    const color = targetLch(modeRef.current === "waiting" ? "asking" : modeRef.current).map((c) => smoothed(c));
    // Follow theme flips immediately and land on the new glass tone at once, so the orb matches the reveal.
    const themeObserver = new MutationObserver(() => {
      const next = document.documentElement.classList.contains("dark");
      if (next === dark) return;
      dark = next;
      if (modeRef.current !== "idle" || compRef.current !== null) return;
      targetLch("idle").forEach((v, i) => {
        color[i].x = v;
        color[i].v = 0;
      });
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    let askUntil = 0;
    let prevRaw = modeRef.current;

    const lvl = smoothed();
    const lvlSlow = smoothed();
    const scale = smoothed(1);
    const depth = smoothed(PROFILE.idle.depth);
    const wobble = smoothed(PROFILE.idle.wobble);
    const glow = smoothed(PROFILE.idle.glow);
    const tension = smoothed();
    const askMix = smoothed();
    const listenMix = smoothed();

    let phase = 0;
    let time = 0;
    let last = performance.now();
    let lastRipple = -10;
    let lastPull = -10;
    let moteAcc = 0;
    let prevMode = modeRef.current;
    let prevGreen = compRef.current !== null && compRef.current >= 70;
    const rings: Ring[] = [];
    const motes: Mote[] = [];
    let raf = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      time += dt;
      const raw = modeRef.current === "waiting" ? "asking" : modeRef.current;
      if (raw === "asking" && prevRaw !== "asking") askUntil = time + MIN_ASKING_S;
      prevRaw = raw;
      const m = raw === "idle" && time < askUntil ? "asking" : raw;
      const u = compRef.current;
      const prof = PROFILE[m];
      const motion = reduced ? 0 : 1;

      // Asymmetric level envelope: fast attack, slower release, on a perceptual curve.
      const rawLevel = m === "listening" ? Math.sqrt(clamp01(level.current ?? 0)) : 0;
      critical(lvl, rawLevel, rawLevel > lvl.x ? 22 : 7, dt);
      critical(lvlSlow, lvl.x, 3, dt);

      // Blend in OKLCh along the shortest hue arc (no muddy midpoints), fast enough to land on
      // each state's colour within ~0.3 s. Greys have no meaningful hue, so hue only moves with chroma.
      const t = targetLch(m);
      if (t[1] < 0.02 && color[1].x > 0.03) t[2] = color[2].x;
      else if (t[1] >= 0.02 && color[1].x < 0.02) color[2].x = t[2];
      while (t[2] - color[2].x > Math.PI) t[2] -= Math.PI * 2;
      while (t[2] - color[2].x < -Math.PI) t[2] += Math.PI * 2;
      color.forEach((c, i) => {
        if (reduced) {
          c.x = t[i];
          c.v = 0;
        } else critical(c, t[i], 12, dt);
      });

      const tensionTarget = m === "idle" && u !== null && u < 70 ? clamp01((70 - u) / 50) : 0;
      critical(tension, tensionTarget, 2.5, dt);
      critical(askMix, m === "asking" ? 1 : 0, 3.5, dt);
      critical(listenMix, m === "listening" ? 1 : 0, 4, dt);
      critical(depth, prof.depth * motion, 2, dt);
      critical(wobble, (prof.wobble + lvl.x * 0.03) * motion, 6, dt);
      critical(glow, prof.glow + lvl.x * 0.35, 5, dt);

      // Integrate phase so period changes between states never jump the breath.
      phase += dt / prof.period;
      const breath = breathCurve(phase);
      const jitter = tension.x * motion * 0.008 * (noise(time * 9) - 0.5);
      const voice = lvl.x * (reduced ? 0.04 : 0.2);
      critical(scale, 1 + depth.x * (breath - 0.35) + voice + jitter, 15, dt);

      // State-change accents.
      if (m !== prevMode && m === "listening" && motion) rings.push({ born: time, life: 1.4, strength: 0.7, kind: "ripple" });
      const isGreen = m === "idle" && u !== null && u >= 70;
      if (isGreen && !prevGreen && motion) rings.push({ born: time, life: 1.8, strength: 1, kind: "bloom" });
      prevMode = m;
      prevGreen = isGreen;

      if (motion && m === "listening") {
        // Ripples on voice onsets, plus a slow heartbeat so it feels live during silence.
        const onset = lvl.x - lvlSlow.x;
        const gap = time - lastRipple;
        if ((onset > 0.06 && gap > 0.22) || (lvl.x > 0.08 && gap > 0.9) || gap > 2.4) {
          rings.push({ born: time, life: 1.7, strength: clamp01(0.25 + onset * 4 + lvl.x * 0.6), kind: "ripple" });
          lastRipple = time;
        }
      }
      if (motion && m === "asking") {
        if (time - lastPull > 1.15) {
          rings.push({ born: time, life: 1.3, strength: 1, kind: "pull" });
          lastPull = time;
        }
        moteAcc += dt * 16;
        while (moteAcc >= 1 && motes.length < 36) {
          moteAcc -= 1;
          motes.push({
            born: time,
            life: 1.2 + Math.random() * 0.6,
            angle: Math.random() * Math.PI * 2,
            dist: 1.9 + Math.random() * 0.45,
            size: 0.7 + Math.random() * 1.1,
            swirl: (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4),
          });
        }
      } else moteAcc = 0;

      // ---- render ----
      const W = el.width;
      const c = W / 2;
      const R = W * 0.188 * scale.x;
      const [L, C, H] = [color[0].x, color[1].x, color[2].x];
      const rgb = oklabToRgb([L, C * Math.cos(H), C * Math.sin(H)]);
      const light = mixRgb(rgb, [1, 1, 1], 0.55);
      const deep = mixRgb(rgb, [0, 0, 0], 0.28);
      ctx.clearRect(0, 0, W, W);

      // Glow: soft radial bloom; flickers gently (smooth noise, not random jumps) under tension.
      const flicker = 1 - tension.x * motion * 0.4 * noise(time * 7.3) - tension.x * motion * 0.15 * noise(time * 23.1);
      const pulse = askMix.x * motion * 0.12 * breath;
      const neutral = 1 - clamp01(C / 0.08);
      const glowA = (glow.x + pulse) * flicker * (dark ? 1.15 : 0.85) * (1 - 0.55 * neutral);
      const g = ctx.createRadialGradient(c, c, R * 0.6, c, c, R * 2.25);
      g.addColorStop(0, rgba(rgb, glowA));
      g.addColorStop(0.45, rgba(rgb, glowA * 0.35));
      g.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, W);

      // Rings: outward ripples (talking), inward pulls (asking), one bloom when understanding lands.
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        const p = (time - r.born) / r.life;
        if (p >= 1) {
          rings.splice(i, 1);
          continue;
        }
        let radius: number, alpha: number, width: number;
        if (r.kind === "pull") {
          const e = easeInCubic(p);
          radius = R * (2.05 - 1.0 * e);
          alpha = Math.sin(Math.PI * p) * 0.32;
          width = (0.8 + 1.4 * e) * dpr;
        } else if (r.kind === "bloom") {
          const e = easeOutCubic(p);
          radius = R * (1.02 + 1.0 * e);
          alpha = (1 - p) ** 2 * 0.45;
          width = (10 * (1 - e) + 1) * dpr;
        } else {
          const e = easeOutCubic(p);
          radius = R * (1.02 + 1.25 * e);
          alpha = (1 - p) ** 2 * (0.25 + 0.4 * r.strength);
          width = ((1 + 2.2 * r.strength) * (1 - p) + 0.5) * dpr;
        }
        ctx.beginPath();
        ctx.arc(c, c, radius, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(r.kind === "bloom" ? rgb : light, alpha * (dark ? 1 : 1.25));
        ctx.lineWidth = width;
        ctx.stroke();
      }

      // Motes drift inward with a slight swirl and sink into the surface.
      for (let i = motes.length - 1; i >= 0; i--) {
        const mo = motes[i];
        const p = (time - mo.born) / mo.life;
        if (p >= 1) {
          motes.splice(i, 1);
          continue;
        }
        const e = easeInCubic(p);
        const d = R * (mo.dist - (mo.dist - 1.0) * e);
        const a = mo.angle + mo.swirl * e;
        const alpha = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.75 * askMix.x;
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, mo.size * dpr * (1 - 0.4 * e), 0, Math.PI * 2);
        ctx.fillStyle = rgba(dark ? light : rgb, alpha);
        ctx.fill();
      }

      // Body: a softly deforming blob. Low harmonics swell with the voice; high harmonics tremble under tension.
      const N = 96;
      const wob = wobble.x;
      const trem = tension.x * motion * 0.014;
      ctx.beginPath();
      const pts: [number, number][] = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const k =
          wob * (0.55 * Math.sin(3 * a + time * 1.3) + 0.3 * Math.sin(4 * a - time * 1.9 + 1.7) + 0.15 * Math.sin(5 * a + time * 2.6 + 0.4)) +
          trem * (Math.sin(9 * a + time * 14) * (0.5 + noise(time * 5 + i * 0.07)) + 0.5 * Math.sin(13 * a - time * 19));
        pts.push([c + Math.cos(a) * R * (1 + k), c + Math.sin(a) * R * (1 + k)]);
      }
      for (let i = 0; i <= N; i++) {
        const [x0, y0] = pts[i % N];
        const [x1, y1] = pts[(i + 1) % N];
        const mx = (x0 + x1) / 2;
        const my = (y0 + y1) / 2;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(x0, y0, mx, my);
      }
      ctx.closePath();

      const body = ctx.createRadialGradient(c - R * 0.38, c - R * 0.42, R * 0.05, c, c, R * 1.05);
      body.addColorStop(0, rgba(light, 1));
      body.addColorStop(0.42, rgba(rgb, 1));
      body.addColorStop(1, rgba(deep, 1));
      ctx.fillStyle = body;
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Rim light from below-right.
      const rim = ctx.createRadialGradient(c + R * 0.55, c + R * 0.75, 0, c + R * 0.55, c + R * 0.75, R * 0.9);
      rim.addColorStop(0, rgba(mixRgb(rgb, [1, 1, 1], 0.3), 0.35));
      rim.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = rim;
      ctx.fillRect(0, 0, W, W);
      // Shimmer: a soft sheen sweeping across the surface while the listener composes its question.
      if (askMix.x > 0.01 && motion) {
        const sweep = ((time * 0.55) % 1.6) - 0.3;
        const x = c - R + sweep * 2 * R;
        const sh = ctx.createLinearGradient(x - R * 0.5, c - R, x + R * 0.5, c + R);
        sh.addColorStop(0, "rgba(255,255,255,0)");
        sh.addColorStop(0.5, `rgba(255,255,255,${(0.22 * askMix.x).toFixed(3)})`);
        sh.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sh;
        ctx.fillRect(0, 0, W, W);
      }
      ctx.restore();

      // Specular highlight.
      const spec = ctx.createRadialGradient(c - R * 0.36, c - R * 0.42, 0, c - R * 0.36, c - R * 0.42, R * 0.55);
      spec.addColorStop(0, "rgba(255,255,255,0.55)");
      spec.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = spec;
      ctx.beginPath();
      ctx.arc(c - R * 0.36, c - R * 0.42, R * 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeObserver.disconnect();
      reduceMq.removeEventListener("change", onReduce);
    };
  }, [level]);

  return (
    <button
      type="button"
      onClick={() => {
        haptic(modeRef.current === "listening" ? "stop" : "start");
        onClick();
      }}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="group relative grid size-56 place-items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent)]/40 disabled:cursor-not-allowed sm:size-64"
    >
      <canvas
        ref={canvas}
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 size-[190%] -translate-x-1/2 -translate-y-1/2 transition-[scale] duration-(--dur-base) ease-(--ease-out) group-hover:scale-[1.015] group-active:scale-[0.97] group-active:duration-(--dur-press) group-active:ease-(--ease-out) group-disabled:scale-100"
      />
    </button>
  );
}
