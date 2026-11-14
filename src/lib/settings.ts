"use client";

import { useEffect, useState } from "react";
import { ACCENTS, SETTINGS_KEY as KEY } from "./theme";

export { ACCENTS };
export type Accent = keyof typeof ACCENTS;
export type Theme = "system" | "light" | "dark";
export type Settings = { theme: Theme; accent: Accent; speak: boolean; liveTranscript: boolean };

const DEFAULTS: Settings = { theme: "system", accent: "indigo", speak: false, liveTranscript: true };

function apply(s: Settings) {
  const root = document.documentElement;
  const dark = s.theme === "dark" || (s.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  root.style.setProperty("--accent", ACCENTS[s.accent]);
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

  useEffect(() => {
    try {
      // Read persisted settings after hydration; the boot script already applied theme visually.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
    } catch {}
  }, []);

  useEffect(() => {
    apply(settings);
    if (settings.theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply(settings);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings]);

  const update = (patch: Partial<Settings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });

  return [settings, update] as const;
}
