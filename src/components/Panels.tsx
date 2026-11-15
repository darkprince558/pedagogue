"use client";

import Link from "next/link";
import { signIn, signOut } from "next-auth/react";
import { useEffect, useRef, type ReactNode } from "react";
import { tierFor, useLine } from "@/content/messages";
import { coachingTips, type TurnMetrics } from "@/lib/metrics";
import { ADULT_INDEX, AGE_STOPS, EXPERTISE, ageLabel, targetGrade, type Persona } from "@/lib/persona";
import { ACCENTS, type Accent, type Settings } from "@/lib/settings";
import type { AppConfig, Summary, Turn } from "@/lib/types";
import { usePresence } from "@/lib/use-presence";
import { comprehensionColor } from "./Orb";
import { CloseIcon } from "./icons";

export function Popover({
  open,
  onClose,
  children,
  className = "",
  origin = "top center",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Where the popover grows from: the side its trigger sits on. */
  origin?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, state } = usePresence(open);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest("[data-popover-trigger]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!mounted) return null;
  return (
    <div
      ref={ref}
      data-state={state}
      style={{ ["--menu-origin" as string]: origin }}
      className={`menu absolute z-30 mt-2 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-black/5 bg-white/90 p-4 shadow-xl shadow-black/10 backdrop-blur-xl max-sm:fixed max-sm:left-[max(0.75rem,env(safe-area-inset-left))] max-sm:right-[max(0.75rem,env(safe-area-inset-right))] max-sm:top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem)] max-sm:mt-0 max-sm:translate-x-0 dark:border-white/10 dark:bg-zinc-900/90 dark:shadow-black/40 ${className}`}
    >
      {children}
    </div>
  );
}

/** Centre of the thumb at stop i, matching where the native range puts it (the thumb never overhangs the ends). */
const stopX = (i: number, max: number) => `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${i / max})`;

function Slider({
  label,
  value,
  display,
  max,
  onChange,
  ticks,
}: {
  label: string;
  value: number;
  display: string;
  max: number;
  onChange: (v: number) => void;
  /** Labelled stops by index; every stop still gets a tick mark. */
  ticks: Record<number, string>;
}) {
  const id = `slider-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div style={{ ["--p" as string]: value / max }}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <output htmlFor={id} className="truncate font-medium tabular-nums text-[var(--accent)]" aria-hidden>
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={display}
        className="mt-1 block w-full"
      />
      <div className="relative h-5 text-[11px] text-zinc-400 dark:text-zinc-500" aria-hidden>
        {Array.from({ length: max + 1 }, (_, i) => (
          <span
            key={i}
            className={`absolute top-0 h-1 w-px -translate-x-1/2 ${i === value ? "bg-[var(--accent)]" : "bg-current opacity-50"}`}
            style={{ left: stopX(i, max) }}
          />
        ))}
        {Object.entries(ticks).map(([i, t]) => {
          const n = Number(i);
          // End labels sit flush with the track ends so they line up with the label and value above.
          const shift = n === 0 ? "calc(var(--thumb) / -2)" : n === max ? "calc(var(--thumb) / 2 - 100%)" : "-50%";
          return (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(n)}
              className={`absolute top-1.5 whitespace-nowrap leading-none transition-colors hover:text-zinc-600 dark:hover:text-zinc-300 ${n === value ? "font-medium text-zinc-700 dark:text-zinc-200" : ""}`}
              style={{ left: stopX(n, max), transform: `translateX(${shift})` }}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const AGE_TICKS = Object.fromEntries(
  ["2", "6", "10", "14"].map((a) => [AGE_STOPS.indexOf(Number(a) as (typeof AGE_STOPS)[number]), a]).concat([[ADULT_INDEX, "Adult"]]),
);
const EXPERTISE_TICKS = Object.fromEntries(["None", "Middle", "High", "College", "STEM", "Expert"].map((t, i) => [i, t]));

export function PersonaControls({ persona, setPersona }: { persona: Persona; setPersona: (p: Partial<Persona>) => void }) {
  return (
    <div className="flex w-full flex-col gap-4 sm:w-[19rem] sm:gap-5">
      <Slider
        label="Listener age"
        value={persona.ageIndex}
        display={ageLabel(persona.ageIndex)}
        max={ADULT_INDEX}
        onChange={(ageIndex) => setPersona({ ageIndex })}
        ticks={AGE_TICKS}
      />
      <Slider
        label="Expertise"
        value={persona.expertise}
        display={EXPERTISE[persona.expertise].label}
        max={EXPERTISE.length - 1}
        onChange={(expertise) => setPersona({ expertise })}
        ticks={EXPERTISE_TICKS}
      />
      <input
        value={persona.topic}
        onChange={(e) => setPersona({ topic: e.target.value })}
        placeholder="Topic (optional), e.g. Bayes' theorem"
        className="min-h-11 w-full rounded-xl bg-black/[0.04] px-3 py-2 text-base outline-none sm:min-h-0 touch:min-h-11 sm:text-sm placeholder:text-zinc-400 focus:ring-2 focus:ring-[var(--accent)]/40 dark:bg-white/[0.06]"
      />
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/[0.04] p-1 text-sm dark:bg-white/[0.06]">
        {(["explain", "quiz"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setPersona({ mode: m })}
            className={`press min-h-11 rounded-lg sm:min-h-0 touch:min-h-11 sm:py-1.5 ${persona.mode === m ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500"}`}
          >
            {m === "explain" ? "Explain" : "Teach-back quiz"}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-xs leading-relaxed text-zinc-500">
        {persona.mode === "explain"
          ? "The listener asks one follow-up question at a time."
          : "The listener repeats back what it learned, sometimes wrongly. Correct it."}
      </p>
    </div>
  );
}

export function SettingsControls({
  settings,
  update,
  config,
  engine,
}: {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  config: AppConfig | null;
  engine: string;
}) {
  return (
    <div className="flex w-full flex-col gap-3 text-sm sm:w-72 sm:gap-4">
      <div>
        <div className="mb-1.5 font-medium">Appearance</div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/[0.04] p-1 dark:bg-white/[0.06]">
          {(["system", "light", "dark"] as const).map((t) => (
            <button
              key={t}
              onClick={() => update({ theme: t })}
              className={`press min-h-11 rounded-lg capitalize sm:min-h-0 touch:min-h-11 sm:py-1.5 ${settings.theme === t ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 font-medium">Accent</div>
        <div className="-mx-2 flex sm:mx-0 sm:gap-2 touch:-mx-2 touch:gap-0">
          {(Object.keys(ACCENTS) as Accent[]).map((a) => (
            <button key={a} onClick={() => update({ accent: a })} aria-label={a} className="press grid size-11 place-items-center sm:size-7 touch:size-11">
              <span
                className={`size-7 rounded-full transition ${settings.accent === a ? "ring-2 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900" : ""}`}
                style={{ backgroundColor: ACCENTS[a], ["--tw-ring-color" as string]: ACCENTS[a] }}
              />
            </button>
          ))}
        </div>
      </div>
      <Toggle label="Show live transcript" checked={settings.liveTranscript} onChange={(v) => update({ liveTranscript: v })} />
      <Toggle label="Read questions aloud" checked={settings.speak} onChange={(v) => update({ speak: v })} />
      <div className="space-y-1 border-t border-black/5 pt-3 text-xs text-zinc-500 dark:border-white/10">
        <div>
          Listener: {config?.llm ? (config.llm === "openai" ? "OpenAI" : "Anthropic") : "Demo (no API key)"}
        </div>
        <div>Speech: {{ deepgram: "Deepgram (streaming)", webspeech: "Browser speech", whisper: "Whisper", none: "Not available, type instead" }[engine]}</div>
        <div>Accounts: {config?.auth ? "Google sign-in" : "Not configured"}</div>
        <Link href="/privacy" className="inline-flex min-h-11 items-center text-[var(--accent)] hover:underline sm:min-h-0 touch:min-h-11 sm:pt-1">
          Privacy &amp; data retention
        </Link>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between sm:min-h-0 touch:min-h-11">
      <span>{label}</span>
      <button
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 rounded-full transition ${checked ? "bg-[var(--accent)]" : "bg-zinc-300 dark:bg-zinc-700"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export function AccountControls({ config }: { config: AppConfig | null }) {
  if (!config?.auth) {
    return (
      <p className="w-full text-sm text-zinc-500 sm:w-64">
        Google sign-in isn&apos;t configured on this server yet. Sessions aren&apos;t saved; everything stays in this tab.
      </p>
    );
  }
  if (!config.user) {
    return (
      <div className="flex w-full flex-col gap-3 text-sm sm:w-64">
        <p className="text-zinc-500">Sign in to save sessions and get a higher daily limit.</p>
        <button
          onClick={() => signIn("google")}
          className="press min-h-11 rounded-xl bg-zinc-900 font-medium sm:min-h-9 touch:min-h-11 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
        >
          Continue with Google
        </button>
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col gap-1 text-sm sm:w-64">
      <div className="mb-2">
        <div className="font-medium">{config.user.name}</div>
        <div className="text-xs text-zinc-500">{config.user.email}</div>
      </div>
      <Link href="/sessions" className="flex min-h-11 items-center rounded-lg px-2 hover:bg-black/5 sm:min-h-9 touch:min-h-11 dark:hover:bg-white/10">
        Saved sessions
      </Link>
      <button onClick={() => signOut()} className="press min-h-11 rounded-lg px-2 text-left hover:bg-black/5 sm:min-h-9 touch:min-h-11 dark:hover:bg-white/10">
        Sign out
      </button>
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  side = "right",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  side?: "right" | "center";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const { mounted, state } = usePresence(open);
  if (!mounted) return null;
  return (
    <div className={`fixed inset-0 z-40 flex ${state === "open" ? "" : "pointer-events-none"}`}>
      <div data-state={state} className="backdrop absolute inset-0 bg-black/20 backdrop-blur-sm dark:bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        data-state={state}
        className={
          side === "right"
            ? "drawer relative ml-auto flex h-full w-full max-w-md flex-col bg-white pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] shadow-2xl dark:bg-zinc-900"
            : "dialog relative m-auto flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[min(42rem,calc(100%-1.5rem))] flex-col rounded-3xl bg-white shadow-2xl dark:bg-zinc-900"
        }
      >
        <div className="flex items-center justify-between gap-2 pb-2 pl-5 pr-2 pt-3 sm:pl-6 sm:pr-4 sm:pt-4">
          <h2 className="truncate text-lg font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="press grid size-11 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-black/5 sm:size-9 touch:size-11 dark:hover:bg-white/10">
            <CloseIcon className="size-5" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 ${footer ? "pb-4" : "pb-6"}`}>{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-black/5 px-5 py-3 sm:px-6 dark:border-white/10">{footer}</div>
        )}
      </div>
    </div>
  );
}

export function highlight(text: string, terms: string[]) {
  if (!terms.length) return text;
  const escaped = [...terms].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp(`(${escaped.join("|")})`, "gi")).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded bg-amber-300/40 px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function MetricsLine({ m, voice }: { m: TurnMetrics; voice: boolean }) {
  const bits = [m.wpm !== null ? `${m.wpm} wpm` : voice ? "spoken" : "typed", `${m.fillers} filler${m.fillers === 1 ? "" : "s"}`, m.grade ? `grade ${m.grade}` : null].filter(Boolean);
  return <span>{bits.join(" · ")}</span>;
}

export function TranscriptList({ turns, persona }: { turns: Turn[]; persona: Persona }) {
  const grade = targetGrade(persona);
  const emptyLine = useLine(tierFor(persona), "transcriptEmpty");
  if (!turns.length) return <p className="text-sm text-zinc-500">{emptyLine}</p>;
  return (
    <ol className="flex flex-col gap-5">
      {turns.map((t) =>
        t.role === "user" ? (
          <li key={t.id}>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-400">You</div>
            <p className="text-[15px] leading-relaxed">{highlight(t.text, t.metrics.jargon)}</p>
            <div className="mt-1 text-xs text-zinc-500">
              <MetricsLine m={t.metrics} voice={t.voice} />
            </div>
            {coachingTips(t.metrics, grade).map((tip) => (
              <p key={tip} className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                {tip}
              </p>
            ))}
          </li>
        ) : (
          <li key={t.id}>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
              Listener
              {t.meta?.u != null && <span className="inline-block size-2 rounded-full" style={{ backgroundColor: comprehensionColor(t.meta.u) }} />}
            </div>
            <p className="text-[15px] font-medium leading-relaxed">{t.text}</p>
            {t.meta?.g && <p className="mt-1 text-xs text-zinc-500">Gap: {t.meta.g}</p>}
          </li>
        ),
      )}
    </ol>
  );
}

export type SessionStats = { turns: number; words: number; avgWpm: number | null; fillers: number; comprehension: number[] };

export function SummaryBody({
  summary,
  stats,
  error,
  saveState,
  loadingLabel = "Sharpening your explanation…",
}: {
  summary: Summary | null;
  stats: SessionStats;
  error: string | null;
  saveState: "saved" | "signed-out" | "unavailable" | "saving" | null;
  loadingLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-4 gap-1.5 text-center sm:gap-2">
        <Stat label="Turns" value={String(stats.turns)} />
        <Stat label="Avg pace" value={stats.avgWpm ? `${stats.avgWpm}` : "–"} unit={stats.avgWpm ? "wpm" : ""} />
        <Stat label="Fillers" value={String(stats.fillers)} />
        <Stat
          label="Understood"
          value={stats.comprehension.length ? `${stats.comprehension[stats.comprehension.length - 1]}%` : "–"}
        />
      </div>
      {stats.comprehension.length > 1 && (
        <div className="flex h-10 items-end gap-1">
          {stats.comprehension.map((u, i) => (
            <div key={i} className="flex-1 rounded-t" style={{ height: `${Math.max(8, u)}%`, backgroundColor: comprehensionColor(u) }} title={`${u}%`} />
          ))}
        </div>
      )}
      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300">{error}</p>}
      {!summary && !error && <p className="animate-pulse text-sm text-zinc-500">{loadingLabel}</p>}
      {summary && (
        <>
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">Your explanation, sharpened</h3>
            <p className="rounded-2xl bg-black/[0.03] p-4 text-[15px] leading-relaxed dark:bg-white/[0.05]">{summary.sharpened}</p>
            <button onClick={() => navigator.clipboard?.writeText(summary.sharpened)} className="-ml-2 mt-0.5 min-h-11 px-2 text-xs text-[var(--accent)] hover:underline sm:mt-1 sm:min-h-0 touch:min-h-11 sm:py-0.5">
              Copy
            </button>
          </section>
          <List title="What landed" items={summary.strengths} />
          <List title="Gaps to fill" items={summary.gaps} />
          {summary.jargon.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">Define or replace</h3>
              <div className="flex flex-wrap gap-1.5">
                {summary.jargon.map((j) => (
                  <span key={j} className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    {j}
                  </span>
                ))}
              </div>
            </section>
          )}
          {summary.nextStep && (
            <section>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-400">Practice next</h3>
              <p className="text-[15px]">{summary.nextStep}</p>
            </section>
          )}
        </>
      )}
      <p className="text-xs text-zinc-400">
        {saveState === "saved" && "Saved to your sessions."}
        {saveState === "saving" && "Saving…"}
        {saveState === "signed-out" && "Sign in with Google to save sessions."}
        {saveState === "unavailable" && "Sessions aren't saved on this server (sign-in not configured)."}
      </p>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">{title}</h3>
      <ul className="space-y-1.5 text-[15px]">
        {items.map((i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
            {i}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-2xl bg-black/[0.03] px-1 py-3 sm:px-2 dark:bg-white/[0.05]">
      <div className="text-lg font-semibold">
        {value} {unit && <span className="text-xs font-normal text-zinc-400">{unit}</span>}
      </div>
      <div className="text-[11px] text-zinc-500">{label}</div>
    </div>
  );
}
