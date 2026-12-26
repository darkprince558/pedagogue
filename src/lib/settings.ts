"use client";

import { useEffect, useRef, useState } from "react";
import { ms, prefersReducedMotion, token } from "./motion";
import { ACCENTS, SETTINGS_KEY as KEY } from "./theme";

export { ACCENTS };
export type Accent = keyof typeof ACCENTS;
export type Theme = "system" | "light" | "dark";
/** How the listener appears: a drawn character, or the glowing orb. */
export type Look = "character" | "orb";
export type Settings = { look: Look; theme: Theme; accent: Accent; speak: boolean; liveTranscript: boolean };

const DEFAULTS: Settings = { look: "character", theme: "system", accent: "blue", speak: false, liveTranscript: true };

const resolveDark = (t: Theme) => t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

// The reveal grows from wherever the user last pressed (e.g. the theme toggle).
let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

function setDark(dark: boolean) {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.toggle("dark", dark);
  // Two frames: let the new theme paint with transitions frozen, then restore them.
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

function applyTheme(theme: Theme, animate: boolean) {
  const root = document.documentElement;
  const dark = resolveDark(theme);
  if (root.classList.contains("dark") === dark) return;

  const doc = document as ViewTransitionDoc;
  if (!animate || prefersReducedMotion()) return setDark(dark);

  if (!doc.startViewTransition) {
    root.classList.add("theme-fade");
    root.classList.toggle("dark", dark);
    setTimeout(() => root.classList.remove("theme-fade"), ms("--dur-theme") + 50);
    return;
  }

  const { x, y } = lastPointer ?? { x: innerWidth / 2, y: innerHeight / 2 };
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.setAttribute("data-theme-vt", "");
  const vt = doc.startViewTransition(() => setDark(dark));
  vt.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: ms("--dur-theme"), easing: token("--ease-glide"), pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {});
  vt.finished.finally(() => root.removeAttribute("data-theme-vt"));
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  // Until persisted settings are read, don't touch the theme: the <head> boot script already applied it.
  const [loaded, setLoaded] = useState(false);
  const firstApply = useRef(true);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    applyTheme(settings.theme, !firstApply.current);
    firstApply.current = false;
    document.documentElement.style.setProperty("--accent-base", ACCENTS[settings.accent] ?? ACCENTS.blue);
    if (settings.theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system", true);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings, loaded]);

  const update = (patch: Partial<Settings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });

  return [settings, update] as const;
}
