"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DAY_MS, nextDue, type Concept, type LooseEnd } from "@/lib/notebook";
import type { Persona } from "@/lib/persona";
import type { Look } from "@/lib/settings";
import type { Summary, Turn } from "@/lib/types";
import { moodFor } from "../Listener";
import MathText from "../MathText";
import { Button, ButtonLink, Tick } from "../ui";
import { RATINGS } from "./Start";
import Figure from "./Figure";
import { listenerName } from "./people";

export type WrapState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; summary: Summary };

export const inDays = (due: number, now: number) => {
  const d = Math.max(0, Math.round((due - now) / DAY_MS));
  return d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
};

/**
 * The end of a conversation. You judge yourself first, then see how the listener did, what to look at again,
 * and what is still open. The polished version stays folded: writing your own second version teaches more.
 */
export default function WrapUp({
  look,
  persona,
  turns,
  understood,
  predicted,
  state,
  concept,
  onRate,
  onToggleEnd,
  onNeedBy,
  onRetry,
  onReload,
  onNew,
  onBack,
}: {
  look: Look;
  persona: Persona;
  turns: Turn[];
  understood: number | null;
  predicted: number | null;
  state: WrapState;
  concept: Concept | null;
  onRate: (v: number) => void;
  onToggleEnd: (id: string) => void;
  onNeedBy: (at: number | null) => void;
  onRetry: () => void;
  onReload: () => void;
  onNew: () => void;
  onBack: () => void;
}) {
  const [rated, setRated] = useState<number | null>(null);
  const [now] = useState(() => Date.now());
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), [rated]);

  if (rated === null)
    return (
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center-safe px-4 pb-16 text-center">
        <Figure look={look} persona={persona} mood="idle" className="w-44" />
        <h1 ref={head} tabIndex={-1} className="mt-4 text-balance text-3xl font-bold tracking-tight outline-none sm:text-4xl">
          Before you look: how well did you explain it?
        </h1>
        <div className="mt-6 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4">
          {["Badly", "Shakily", "Mostly", "Clearly"].map((label, i) => (
            <Button
              key={label}
              className="min-h-14 text-lg"
              onClick={() => {
                setRated(RATINGS[i].value);
                onRate(RATINGS[i].value);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button kind="plain" className="mt-4" onClick={onBack}>
          Keep explaining
        </Button>
      </div>
    );

  if (state.status !== "ready")
    return (
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 pb-16 text-center" role="status">
        <Figure look={look} persona={persona} mood={state.status === "error" ? "lost" : "thinking"} className="w-44" />
        <p className="mt-4 text-xl">{state.status === "error" ? state.message : "Going back over what you said…"}</p>
        {state.status === "error" && (
          <Button kind="solid" className="mt-4" onClick={onReload}>
            Try again
          </Button>
        )}
      </div>
    );

  const { summary } = state;
  const spoken = turns.flatMap((t) => (t.role === "user" ? [t.metrics] : []));
  const paced = spoken.filter((m) => m.wpm !== null);
  const facts = [
    `${spoken.reduce((n, m) => n + m.wordCount, 0)} words over ${spoken.length} answer${spoken.length === 1 ? "" : "s"}`,
    paced.length ? `${Math.round(paced.reduce((n, m) => n + m.wpm!, 0) / paced.length)} words a minute` : null,
    paced.length ? `${spoken.reduce((n, m) => n + m.fillers, 0)} filler words` : null,
  ].filter(Boolean);
  const due = concept ? nextDue(concept.stage, concept.attempts.at(-1)?.at ?? now, concept.needBy) : null;
  // Whatever is still open, plus anything closed during this conversation so the tick stays visible.
  const lastAt = concept?.attempts.at(-1)?.at ?? now;
  const ends = concept?.looseEnds.filter((e) => !e.closedAt || e.closedAt >= lastAt) ?? [];
  const nothing = !summary.strengths.length && !ends.length && !summary.corrections?.length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-4 sm:px-6">
      <div className="flex items-end gap-4 sm:gap-6">
        <Figure look={look} persona={persona} mood={moodFor(understood)} className="w-28 shrink-0 sm:w-40" />
        <div className="min-w-0 pb-3">
          <h1 ref={head} tabIndex={-1} className="text-balance text-3xl font-bold leading-tight tracking-tight outline-none sm:text-4xl">
            {summary.title}
          </h1>
          <p className="mt-1 text-lg text-soft">{verdict(understood)}</p>
        </div>
      </div>

      {understood !== null && <Scale before={predicted} after={rated} listener={understood} who={listenerName(persona)} />}

      <div className="mt-8 grid gap-8">
        {!!summary.corrections?.length && (
          <Section title="Not quite right">
            {summary.corrections.map((c) => (
              <li key={c} className="border-l-4 border-red pl-4">
                <MathText>{c}</MathText>
              </li>
            ))}
          </Section>
        )}
        {ends.length > 0 && (
          <Section title="Loose ends" note="Tick one off once you can answer it. The rest wait in your notebook and come up first next time.">
            {ends.map((e) => (
              <EndItem key={e.id} end={e} onToggle={() => onToggleEnd(e.id)} />
            ))}
          </Section>
        )}
        {summary.strengths.length > 0 && (
          <Section title="What landed">
            {summary.strengths.map((g) => (
              <li key={g} className="flex gap-3">
                <Tick className="mt-1 size-5 shrink-0 text-[var(--good)]" />
                <MathText>{g}</MathText>
              </li>
            ))}
          </Section>
        )}
        {nothing && <p className="text-lg">This topic isn&apos;t in the built-in library, so there&apos;s no detailed feedback without an AI model connected. Your explanation is saved in your notebook.</p>}
      </div>

      <div className="mt-10 rounded-3xl bg-pad p-5 sm:p-7">
        <h2 className="text-2xl font-bold">Go again while it&apos;s fresh</h2>
        <p className="mt-1 text-lg">
          <MathText>{summary.nextStep || "Explain it once more from the top, starting with the first loose end."}</MathText>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button kind="solid" onClick={onRetry}>Explain it again</Button>
          <Button onClick={onNew}>Something new</Button>
          <ButtonLink href="/notebook" kind="plain">Open notebook</ButtonLink>
        </div>
      </div>

      {due && (
        <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 px-1 text-lg">
          <span>
            Comes back <strong>{inDays(due, now)}</strong>.
          </span>
          <label className="flex items-center gap-2 text-soft">
            Need it by a date?
            <input
              type="date"
              min={isoDay(now + DAY_MS)}
              value={concept?.needBy ? isoDay(concept.needBy) : ""}
              onChange={(e) => onNeedBy(e.target.value ? new Date(`${e.target.value}T12:00`).getTime() : null)}
              className="min-h-11 rounded-xl border-2 border-ink/60 bg-card px-3 text-base text-ink"
            />
          </label>
        </p>
      )}

      {summary.sharpened && (
        <details className="mt-6 rounded-3xl border-2 border-dashed border-rule px-5 py-1 open:pb-5">
          <summary className="flex min-h-12 cursor-pointer items-center text-lg font-semibold">
            Show a full version
          </summary>
          <p className="text-soft">Better after a second try: reading a good answer feels like knowing it, and that feeling fades fast.</p>
          <p className="mt-3 text-lg leading-relaxed">
            <MathText>{summary.sharpened}</MathText>
          </p>
        </details>
      )}
      <p className="mt-6 px-1 text-[15px] text-soft">
        {facts.join(", ")}.{summary.jargon.length > 0 && <> Words to define next time: {summary.jargon.join(", ")}.</>}{" "}
        <Link href="/science" className="underline underline-offset-4">How this works</Link>
      </p>
    </div>
  );
}

export function EndItem({ end, onToggle }: { end: LooseEnd; onToggle: () => void }) {
  const done = !!end.closedAt;
  return (
    <li>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
        <input type="checkbox" checked={done} onChange={onToggle} className="peer sr-only" />
        <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 peer-focus-visible:outline-3 peer-focus-visible:outline-pen ${done ? "border-[var(--good)] text-[var(--good)]" : "border-ink/60 bg-card"}`} aria-hidden>
          {done && <Tick className="size-5" />}
        </span>
        <span className={done ? "text-soft line-through decoration-2" : ""}>
          <MathText>{end.text}</MathText>
        </span>
      </label>
    </li>
  );
}

const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const verdict = (u: number | null) =>
  u === null ? "The listener heard you out." : u >= 85 ? "They could explain it back." : u >= 70 ? "They followed nearly all of it." : u >= 40 ? "They got part of the way." : "They're still lost, which tells you where to dig.";

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-bold">{title}</h2>
      {note && <p className="text-soft">{note}</p>}
      <ul className="mt-3 grid gap-3 text-lg leading-snug">{children}</ul>
    </section>
  );
}

/** Your two guesses and the listener's understanding on one ruler. */
function Scale({ before, after, listener, who }: { before: number | null; after: number; listener: number; who: string }) {
  const marks = [
    ...(before !== null ? [{ at: before, label: "Before you started", you: true }] : []),
    { at: after, label: "After explaining", you: true },
    { at: listener, label: who, you: false },
  ];
  const gap = after - listener;
  return (
    <figure className="mt-6">
      <ul className="grid gap-2">
        {marks.map((m) => (
          <li key={m.label} className="grid grid-cols-[8.5rem_1fr] items-center gap-3 sm:grid-cols-[11rem_1fr]">
            <span className={m.you ? "text-soft" : "font-bold"}>{m.label}</span>
            <span className="relative h-7 rounded-md bg-pad">
              <span className={`scale-bar absolute inset-y-0 left-0 rounded-md ${m.you ? "bg-pen/35" : "bg-pen"}`} style={{ width: `${Math.max(3, m.at)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-2 text-[15px] text-soft">
        {gap >= 25
          ? "You felt surer than the listener did. That's common, and the loose ends below are where it shows."
          : gap <= -25
            ? "They followed better than you expected."
            : "Your sense of how it went matches the listener's."}
      </figcaption>
    </figure>
  );
}
