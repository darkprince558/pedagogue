"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { TOPICS } from "@/content/topics";
import { ACCEPT, readFile, ReadError } from "@/lib/import";
import { notesAbout } from "@/lib/import/topics";
import { isDue, openEnds, type Concept } from "@/lib/notebook";
import type { Persona } from "@/lib/persona";
import type { Look } from "@/lib/settings";
import Listener from "../Listener";
import Orb from "../Orb";
import { Button } from "../ui";
import { LookPicker, PersonaSliders } from "./Panels";
import { aListener, figureOf, listenerName, PRESETS, presetOf } from "./people";

/** Self-ratings, asked before anyone explains anything. */
export const RATINGS = [
  { value: 10, label: "Barely" },
  { value: 35, label: "Shakily" },
  { value: 65, label: "Mostly" },
  { value: 90, label: "Easily" },
];

const pick = <T,>(xs: T[], n: number, seed: number) => {
  const step = Math.max(1, Math.floor(xs.length / n));
  return Array.from({ length: Math.min(n, xs.length) }, (_, i) => xs[(i * step + seed) % xs.length]);
};

const quiet = { current: 0 };

export default function Start({
  look,
  setLook,
  persona,
  setPersona,
  notes,
  setNotes,
  concepts,
  onBegin,
  onResume,
}: {
  look: Look;
  setLook: (l: Look) => void;
  persona: Persona;
  setPersona: (p: Partial<Persona>) => void;
  notes: string;
  setNotes: (s: string) => void;
  concepts: Concept[];
  onBegin: (predicted: number | null) => void;
  onResume: (c: Concept) => void;
}) {
  const [text, setText] = useState(persona.topic);
  const [step, setStep] = useState<"topic" | "rate" | "prepare">(persona.topic ? "rate" : "topic");
  const [tuning, setTuning] = useState(false);
  const [fileError, setFileError] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  // Set after mount: the page is prerendered, and "today" only means something in the browser.
  const [now, setNow] = useState(0);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(Date.now()), []);
  const listId = useId();

  const q = text.trim().toLowerCase();
  const matches = useMemo(() => (q.length < 2 ? [] : TOPICS.filter((t) => [t.title.toLowerCase(), ...t.aliases].some((a) => a.includes(q))).slice(0, 5)), [q]);
  const ideas = useMemo(() => pick(TOPICS, 5, Math.floor(now / 86_400_000) % 7), [now]);
  const due = concepts.filter((c) => now > 0 && isDue(c, now)).slice(0, 3);
  const preset = presetOf(persona);

  const choose = (topic: string) => {
    if (!topic.trim()) return;
    setText(topic);
    setPersona({ topic: topic.trim() });
    setStep("rate");
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center-safe px-4 pb-10 pt-2">
      {step === "topic" && <LookPicker look={look} setLook={setLook} className="mb-4 w-56" />}
      {/* Same height for both looks, so the switch stays under your finger. */}
      <div className="flex min-h-[10.75rem] w-full flex-col items-center justify-end sm:min-h-[12.75rem]">
        {look === "orb" && <Orb mode="idle" comprehension={null} level={quiet} className="w-32 sm:w-40" />}
        <fieldset className="w-full">
          <legend className="sr-only">Who are you explaining it to?</legend>
          <div className="mx-auto flex max-w-2xl items-end justify-center">
            {PRESETS.map((p) => {
              const on = preset?.id === p.id;
              return (
                <label key={p.id} className="group flex min-w-0 flex-1 cursor-pointer flex-col items-center text-center">
                  <input type="radio" name="listener" className="peer sr-only" checked={on} onChange={() => setPersona({ ageIndex: p.ageIndex, expertise: p.expertise })} />
                  {look === "character" && <span
                    className={`block w-[min(9.5rem,24vw)] origin-bottom rounded-3xl transition duration-300 ease-out peer-focus-visible:ring-4 peer-focus-visible:ring-pen/50 ${on ? "scale-105" : "scale-[0.8] opacity-45 saturate-[0.35] group-hover:scale-[0.86] group-hover:opacity-90 group-hover:saturate-100"}`}
                  >
                    <Listener {...figureOf(p)} mood="idle" still={!on} />
                  </span>}
                  <span className={`whitespace-nowrap text-sm leading-tight sm:text-base ${look === "orb" ? "grid min-h-11 place-items-center rounded-full px-2 peer-focus-visible:outline-3 peer-focus-visible:outline-pen sm:px-4" : "-mt-1"} ${on ? `font-bold ${look === "orb" ? "bg-pad" : ""}` : "text-soft"}`}>{p.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
      <p className="mt-1 min-h-6 text-center text-soft">
        {preset ? preset.note : `${listenerName(persona)}.`}{" "}
        <button type="button" onClick={() => setTuning((v) => !v)} aria-expanded={tuning} className="min-h-8 underline decoration-rule decoration-2 underline-offset-4 hover:text-ink">
          {tuning ? "Done" : "Adjust"}
        </button>
      </p>
      {tuning && (
        <div className="pop-in mt-3 w-full max-w-md rounded-2xl border-2 border-ink/80 bg-card p-5">
          <PersonaSliders persona={persona} setPersona={setPersona} />
        </div>
      )}

      {step === "topic" && (
        <form
          className="pop-in mt-7 w-full max-w-xl"
          onSubmit={(e) => {
            e.preventDefault();
            choose(text);
          }}
        >
          <label htmlFor="topic" className="block text-center text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">
            What do you want to explain?
          </label>
          <div className="relative mt-5">
            <input
              id="topic"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={120}
              autoComplete="off"
              enterKeyHint="next"
              placeholder="Eigenvectors, torque, p-values…"
              aria-controls={listId}
              className="h-16 w-full rounded-2xl border-[2.5px] border-ink/80 bg-card pl-5 pr-28 text-xl outline-none placeholder:text-soft/60 focus:border-pen"
            />
            <Button kind="solid" type="submit" disabled={!q} className="absolute right-2.5 top-2">
              Next
            </Button>
          </div>
          <div id={listId} className={`mt-4 flex min-h-11 flex-wrap justify-center gap-2 transition-opacity duration-300 ${now ? "" : "opacity-0"}`} aria-live="polite">
            {q.length >= 2
              ? matches.map((t) => <Chip key={t.slug} onClick={() => choose(t.title)}>{t.title}</Chip>)
              : ideas.map((t) => <Chip key={t.slug} onClick={() => choose(t.title)}>{t.title}</Chip>)}
          </div>
          {!q && due.length > 0 && (
            <div className="mt-8 border-t-2 border-dashed border-rule pt-5">
              <h2 className="font-bold">{due.some((c) => c.attempts.length) ? "Ready to explain again" : "Planned for today"}</h2>
              <ul className="mt-1">
                {due.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => onResume(c)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left hover:bg-pad">
                      <span className="min-w-0 truncate text-lg">{c.title}</span>
                      <span className="shrink-0 text-soft">{openEnds(c).length ? `${openEnds(c).length} loose end${openEnds(c).length > 1 ? "s" : ""}` : c.attempts.length ? "from memory" : c.exam ? `for ${c.exam}` : "new"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!q && (
            <p className="mt-6 text-center text-soft">
              Exam coming up?{" "}
              <Link href="/plan" className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-pen decoration-2 underline-offset-4">
                Make a plan from your notes
              </Link>
            </p>
          )}
        </form>
      )}

      {step === "rate" && (
        <div className="pop-in mt-7 w-full max-w-xl text-center">
          <h1 className="text-balance text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">{persona.topic}</h1>
          <p className="mt-3 text-lg">How well could you explain why it works, right now, without notes?</p>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {RATINGS.map((r) => (
              <Button key={r.value} onClick={() => onBegin(r.value)} className="min-h-14 text-lg">
                {r.label}
              </Button>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-x-1">
            <Button kind="plain" onClick={() => setStep("topic")}>Change topic</Button>
            <Button kind="plain" onClick={() => setShowNotes((v) => !v)}>{notes ? "Edit my notes" : "Add my notes"}</Button>
            <Button kind="plain" onClick={() => setStep("prepare")}>I haven&apos;t learned it yet</Button>
          </div>
          {showNotes && (
            <div className="pop-in mt-2 text-left">
              <label htmlFor="notes" className="text-[15px] text-soft">
                Paste or open your lecture notes. The listener uses them to notice what you leave out, and won&apos;t read them back to you.
              </label>
              <input
                type="file"
                accept={ACCEPT}
                aria-label="Open notes from a file"
                className="mt-2 block w-full text-[15px] text-soft file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border-2 file:border-solid file:border-ink/80 file:bg-card file:px-4 file:font-semibold file:text-ink"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setFileError("");
                  try {
                    setNotes(notesAbout(await readFile(file), persona.topic));
                  } catch (err) {
                    setFileError(err instanceof ReadError ? err.message : "That file wouldn't open.");
                  }
                }}
              />
              {fileError && <p role="alert" className="mt-1 text-red">{fileError}</p>}
              <textarea id="notes" value={notes} maxLength={8000} onChange={(e) => setNotes(e.target.value)} rows={5} className="mt-2 w-full rounded-xl border-2 border-ink/80 bg-card p-3 outline-none focus:border-pen" />
            </div>
          )}
        </div>
      )}

      {step === "prepare" && (
        <div className="pop-in mt-7 w-full max-w-xl text-center">
          <h1 className="text-balance text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">Read up first, with {aListener(persona)} in mind.</h1>
          <p className="mx-auto mt-3 max-w-md text-lg">
            Go through your notes or textbook as if you have to teach this in ten minutes. Look for the part they&apos;ll ask about. Close the book, then come back.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button kind="solid" onClick={() => setStep("rate")}>I&apos;ve read it, let&apos;s go</Button>
            <Button kind="plain" onClick={() => setStep("topic")}>Pick something else</Button>
          </div>
          <p className="mt-6 text-[15px] text-soft">
            People learn more when they study expecting to teach. <Link href="/science" className="underline underline-offset-4">Here&apos;s the research.</Link>
          </p>
        </div>
      )}
    </div>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press min-h-11 rounded-full bg-pad px-4 text-[17px] hover:bg-rule/70">
      {children}
    </button>
  );
}
