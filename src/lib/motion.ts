"use client";

import "@/styles/motion.css";

const FALLBACK = {
  "--ease-spring": "cubic-bezier(0.32, 0.72, 0, 1)",
  "--ease-out": "cubic-bezier(0.22, 1, 0.36, 1)",
  "--dur-theme": "560ms",
} as const;

type Token =
  | keyof typeof FALLBACK
  | "--ease-in-out"
  | "--ease-pop"
  | "--spring-open"
  | "--spring-sheet"
  | "--spring-close"
  | "--dur-spring-open"
  | "--dur-spring-sheet"
  | "--dur-spring-close"
  | "--dur-press"
  | "--dur-fast"
  | "--dur-base"
  | "--dur-slow";

/** Reads a motion token from src/styles/motion.css so JS-driven animation shares the CSS timing. */
export function token(name: Token): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || (FALLBACK as Record<string, string>)[name] || "";
}

export function ms(name: Token): number {
  const v = token(name);
  return v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const PATTERNS = {
  tap: 8,
  start: 14,
  stop: [10, 50, 10],
  success: [8, 60, 16],
  warning: [24, 60, 24],
} as const;

/** Light haptics on phones that support it (Android Chrome); a no-op elsewhere, including desktop and iOS Safari. */
export function haptic(kind: keyof typeof PATTERNS = "tap") {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  if (!matchMedia("(pointer: coarse)").matches) return;
  try {
    navigator.vibrate(PATTERNS[kind] as number | number[]);
  } catch {}
}
