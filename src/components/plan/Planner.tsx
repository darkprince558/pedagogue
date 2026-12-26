"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { namedTopic } from "@/content/topics";
import { MAX_FOUND, cleanTitle, findTopicsIn, fromModel, type Found } from "@/lib/import/topics";
import { readFile, ReadError, toText, type Line } from "@/lib/import";
import { readText } from "@/lib/import/text";
import { newConcept, type Concept } from "@/lib/notebook";
import { saveNotes } from "@/lib/notes";
import { agenda, daysLeft, examNoon, learningDays, load, planFor, startOfDay } from "@/lib/plan";
import type { AppConfig } from "@/lib/types";
import { useNotebook } from "@/lib/use-notebook";
import { CloseIcon } from "../icons";
import { Button } from "../ui";
import Days from "./Days";
import FileDrop from "./FileDrop";

type Item = Found & { id: string; on: boolean; from: "file" | "typed" };
type Read = { id: string; name: string; lines: Line[]; error?: string };

const AI_CHARS = 60_000;
const FIELD = "min-h-12 rounded-xl border-2 border-ink/80 bg-card px-4 text-lg outline-none focus:border-pen";
const local = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const same = (a: Found, b: Found) => (a.topicSlug && a.topicSlug === b.topicSlug) || a.title.toLowerCase() === b.title.toLowerCase();

export default function Planner() {
  const router = useRouter();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [now, setNow] = useState(0);
  const { concepts, saveAll } = useNotebook(!!config?.user);
  const [files, setFiles] = useState<Read[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [reading, setReading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [exam, setExam] = useState("");
  const [date, setDate] = useState("");
  const [noDate, setNoDate] = useState(false);
  const ids = { typed: useId(), exam: useId(), date: useId() };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    fetch("/api/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => {});
  }, []);

  const add = (found: Found[], from: Item["from"]) =>
    setItems((have) => {
      const next = [...have];
      for (const f of found) if (next.length < MAX_FOUND && !next.some((x) => same(x, f))) next.push({ ...f, id: crypto.randomUUID(), on: true, from });
      return next;
    });

  const onFiles = async (chosen: File[]) => {
    setReading(true);
    setError(null);
    for (const file of chosen) {
      const read: Read = { id: crypto.randomUUID(), name: file.name, lines: [] };
      try {
        read.lines = await readFile(file);
        add(findTopicsIn(read.lines), "file");
      } catch (e) {
        read.error = e instanceof ReadError ? e.message : "That file wouldn't open.";
      }
      setFiles((fs) => [...fs, read]);
    }
    setReading(false);
  };

  /** A short list becomes topics as it is. Anything with real paragraphs in it is read like a file. */
  const addTyped = () => {
    const lines = readText(typed);
    if (!lines.length) return;
    if (lines.some((l) => l.heading || l.text.length > 90)) {
      setFiles((fs) => [...fs, { id: crypto.randomUUID(), name: "Pasted text", lines }]);
      add(findTopicsIn(lines), "file");
    } else
      add(
        lines.flatMap((l) => {
          const title = cleanTitle(l.text) ?? l.text.trim();
          return title ? [{ title, topicSlug: namedTopic(title)?.slug ?? null, notes: "" }] : [];
        }),
        "typed",
      );
    setTyped("");
  };

  const text = files.map((f) => toText(f.lines)).filter(Boolean).join("\n\n");
  const askAi = async () => {
    setAsking(true);
    setError(null);
    try {
      const r = await fetch("/api/topics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text.slice(0, AI_CHARS) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error);
      const found = fromModel(j.topics, text);
      if (!found.length) throw new Error("It didn't find any topics in there.");
      setItems((have) => have.filter((i) => i.from === "typed"));
      add(found, "file");
    } catch (e) {
      setError((e as Error).message || "That didn't work. Try again.");
    }
    setAsking(false);
  };

  const chosen = useMemo(() => items.filter((i) => i.on && i.title.trim()), [items]);
  const at = !noDate && date ? examNoon(date) : null;
  const left = at && now ? daysLeft(at, now) : 0;
  const ready = chosen.length > 0 && (noDate || left >= 1);

  /** The notebook entries this would make, reusing the ones that are already there. */
  const planned = useMemo(() => {
    if (!now) return [];
    const taken = new Set<string>();
    const topics = chosen.flatMap((i): Concept[] => {
      const have = concepts.find((c) => c.title.toLowerCase() === i.title.trim().toLowerCase()) ?? concepts.find((c) => i.topicSlug && c.topicSlug === i.topicSlug);
      const c = have ?? newConcept(i.id, i.title.trim(), i.topicSlug, now);
      if (taken.has(c.id)) return [];
      taken.add(c.id);
      return [c];
    });
    if (at && left >= 1) return planFor(topics, exam.trim() || "My exam", at, now);
    // Without a date: three new ones a day.
    let n = 0;
    return topics.filter((c) => !c.attempts.length).map((c) => ({ ...c, dueAt: startOfDay(now, Math.floor(n / 3)) + n++, updatedAt: now }));
  }, [chosen, concepts, now, at, left, exam]);
  const days = useMemo(() => (at ? agenda({ at, concepts: planned }, now) : []), [planned, at, now]);

  const make = () => {
    const notes: Record<string, string> = {};
    for (const i of chosen) {
      const c = planned.find((p) => p.id === i.id || (i.topicSlug && p.topicSlug === i.topicSlug) || p.title.toLowerCase() === i.title.trim().toLowerCase());
      if (c && i.notes) notes[c.id] = i.notes;
    }
    saveAll(planned);
    saveNotes(notes);
    router.push("/notebook");
  };

  const patch = (id: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const provider = config?.llm && { openai: "OpenAI", anthropic: "Anthropic", openrouter: "your OpenRouter account", chatgpt: "your ChatGPT account" }[config.llm];

  return (
    <div className="grid gap-12">
      <section>
        <h2 className="text-2xl font-bold">1. What do you have to know?</h2>
        <div className="mt-4">
          <FileDrop busy={reading} onFiles={onFiles}>
            <p className="mt-3 text-lg">Slides, notes, a syllabus, a past paper. Or drop them here.</p>
            <p className="mt-1 text-[15px] text-soft">PDF, PowerPoint, Word, text, or a Quizlet or Anki export. Files are read in your browser and not uploaded.</p>
          </FileDrop>
        </div>
        {files.length > 0 && (
          <ul className="mt-3 grid gap-1" aria-live="polite">
            {files.map((f) => (
              <li key={f.id} className={f.error ? "text-red" : "text-soft"}>
                <strong className="break-all">{f.name}</strong> {f.error}
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            addTyped();
          }}
        >
          <label htmlFor={ids.typed}>Or type topics, one to a line. Pasting a whole page of notes works too.</label>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <textarea id={ids.typed} value={typed} onChange={(e) => setTyped(e.target.value)} rows={typed.includes("\n") ? 5 : 2} className={`${FIELD} min-w-0 flex-1 basis-64 py-2.5`} />
            <Button type="submit" disabled={!typed.trim()}>
              Add
            </Button>
          </div>
        </form>
      </section>

      {(items.length > 0 || text) && (
        <section className="pop-in">
          <h2 className="text-2xl font-bold">2. Keep the ones that matter</h2>
          <p className="mt-1 text-lg text-soft">
            {items.length ? "Untick anything that isn't on the exam, and reword what reads oddly." : "Couldn't pick out any topics by their headings."}
          </p>
          <ul className="mt-3">
            {items.map((i) => (
              <li key={i.id} className="flex min-h-12 items-center gap-2 border-b-2 border-dashed border-rule">
                <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                  <input type="checkbox" checked={i.on} onChange={(e) => patch(i.id, { on: e.target.checked })} aria-label={`Include ${i.title}`} className="size-5 accent-(--accent)" />
                </label>
                <input
                  value={i.title}
                  maxLength={120}
                  aria-label="Topic name"
                  onChange={(e) => patch(i.id, { title: e.target.value, topicSlug: namedTopic(e.target.value)?.slug ?? null })}
                  className={`min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-lg outline-none focus:bg-pad ${i.on ? "" : "text-soft line-through"}`}
                />
                <button type="button" aria-label={`Remove ${i.title}`} onClick={() => setItems((xs) => xs.filter((x) => x.id !== i.id))} className="press grid size-11 shrink-0 place-items-center rounded-full text-soft hover:bg-ink/5">
                  <CloseIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {provider && text.length >= 20 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button disabled={asking} onClick={askAi}>
                {asking ? "Reading it…" : "Find topics with AI"}
              </Button>
              <p className="min-w-0 flex-1 basis-64 text-[15px] text-soft">
                Better for past papers and messy notes. Sends {text.length > AI_CHARS ? "the first 20 or so pages of the text" : "the text"} to {provider}, and replaces the list above.
              </p>
            </div>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="font-semibold text-red">
          {error}
        </p>
      )}

      {chosen.length > 0 && (
        <section className="pop-in">
          <h2 className="text-2xl font-bold">3. When is it?</h2>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div className="min-w-0 flex-1 basis-56">
              <label htmlFor={ids.exam}>What&apos;s it for?</label>
              <input id={ids.exam} value={exam} maxLength={80} disabled={noDate} onChange={(e) => setExam(e.target.value)} placeholder="Physics midterm" className={`${FIELD} mt-1 block w-full placeholder:text-soft/60 disabled:opacity-40`} />
            </div>
            <div>
              <label htmlFor={ids.date}>Exam date</label>
              <input id={ids.date} type="date" value={date} disabled={noDate} min={now ? local(startOfDay(now, 1)) : undefined} onChange={(e) => setDate(e.target.value)} className={`${FIELD} mt-1 block disabled:opacity-40`} />
            </div>
          </div>
          <label className="mt-2 flex min-h-11 w-fit cursor-pointer items-center gap-3">
            <input type="checkbox" checked={noDate} onChange={(e) => setNoDate(e.target.checked)} className="size-5 accent-(--accent)" />
            There&apos;s no exam, just add them to my notebook
          </label>
          {at !== null && left < 1 && <p className="mt-2 text-red">Pick a day after today.</p>}
          {at !== null && left >= 1 && (
            <div className="pop-in mt-4 rounded-3xl bg-pad p-5 sm:p-6">
              <p className="mb-4 text-lg" aria-live="polite">
                <Pace fresh={planned.filter((c) => !c.attempts.length).length} days={learningDays(at, now)} left={left} busiest={Math.max(0, ...days.map(load))} now={now} />
              </p>
              <Days days={days} />
            </div>
          )}
          <Button kind="solid" disabled={!ready} onClick={make} className="mt-6 min-h-14 px-8 text-lg">
            {noDate ? "Add to my notebook" : "Make the plan"}
          </Button>
        </section>
      )}
    </div>
  );
}

function Pace({ fresh, days, left, busiest, now }: { fresh: number; days: number; left: number; busiest: number; now: number }) {
  const until = new Date(startOfDay(now, days - 1)).toLocaleDateString(undefined, { day: "numeric", month: "long" });
  const rate = Math.ceil(fresh / days);
  const every = Math.floor(days / Math.max(1, fresh));
  return (
    <>
      <strong>
        {left === 1 ? "It's tomorrow. " : `${left} days. `}
        {fresh === 0
          ? "You've explained all of these before."
          : left <= 2 || days === 1
            ? `Explain ${fresh === 1 ? "it" : `all ${fresh}`} today.`
            : every >= 2
              ? `A new topic every ${every} days until ${until}.`
              : `${rate === 1 ? "One new topic" : `Up to ${rate} new topics`} a day until ${until}.`}
      </strong>{" "}
      {left > 2 && "Each one comes back a few times before the exam."}
      {busiest > 8 && ` The busiest day has ${busiest} explanations, which is a lot. Untick what you already know well, or start with what's worth most.`}
    </>
  );
}
