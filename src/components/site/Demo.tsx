"use client";

import { useMemo, useRef, useState } from "react";
import { TOPICS, topicBySlug } from "@/content/topics";
import type { Topic } from "@/content/topics/types";
import { conversationCoverage } from "@/lib/coverage";
import Listener, { type Mood } from "../Listener";
import MathText from "../MathText";
import { Button, Tick } from "../ui";

const WANTED = ["newtons-third-law", "derivatives", "p-values", "recursion"];

/**
 * The real thing, in miniature. It runs in the page with the built-in topic library: no model, no account, no network.
 */
export default function Demo() {
  const topics = useMemo(() => {
    const found = WANTED.flatMap((s) => topicBySlug(s) ?? []);
    return [...found, ...TOPICS.filter((t) => !found.includes(t))].slice(0, 4);
  }, []);
  const [topic, setTopic] = useState<Topic>(topics[0]);
  const [said, setSaid] = useState<{ role: string; content: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [asked, setAsked] = useState<string[]>([]);
  const level = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);

  const c = conversationCoverage(topic, said);
  const total = topic.keyPoints.length;
  const wrong = topic.misconceptions.find((m) => c.misconceptions.includes(m.id) && !asked.includes(m.id));
  const missing = topic.keyPoints.filter((k) => c.missing.includes(k.id));
  const ask = missing.find((k) => !asked.includes(k.id)) ?? missing[0];
  const question = !said.length ? topic.hook.kid : wrong ? wrong.ask.kid : ask ? ask.ask.kid : "Ohh. I get it now!";
  const done = said.length > 0 && !missing.length;
  const mood: Mood = thinking ? "thinking" : draft.trim() ? "listening" : !said.length ? "idle" : done ? "got" : wrong || !c.covered.length ? "lost" : "partly";

  const pick = (t: Topic) => {
    setTopic(t);
    setSaid([]);
    setAsked([]);
    setDraft("");
  };
  const send = () => {
    const text = draft.trim();
    if (!text || thinking) return;
    if (said.length) setAsked((a) => [...a, ...(wrong ? [wrong.id] : ask ? [ask.id] : [])]);
    setSaid((s) => [...s, { role: "listener", content: question }, { role: "user", content: text }]);
    setDraft("");
    setThinking(true);
    setTimeout(() => {
      setThinking(false);
      input.current?.focus({ preventScroll: true });
    }, 700);
  };

  return (
    <div>
      <div className="grid items-end gap-x-4 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] sm:gap-x-8">
        <Listener tier="middle" mood={mood} level={level} lookAt={draft ? { x: 0.8, y: 0.8 } : undefined} className="-mb-1 w-40 sm:w-full" />
        <div className="sm:pb-4">
          <div className="bubble px-6 py-5 max-sm:before:hidden sm:px-8 sm:py-7">
            <p key={`${topic.slug}${said.length}${thinking}`} className="voice pop-in min-h-[1.2em] text-[1.9rem] sm:text-[2.6rem]" style={{ ["--informal" as string]: 85 }} aria-live="polite">
              {thinking ? "Hmm…" : <MathText>{question}</MathText>}
            </p>
          </div>
          <form
            className="mt-3 flex items-end gap-2 rounded-3xl border-[2.5px] border-ink bg-card p-2 focus-within:border-pen"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              ref={input}
              rows={2}
              value={draft}
              maxLength={600}
              onChange={(e) => {
                setDraft(e.target.value);
                level.current = 0.4;
                setTimeout(() => (level.current = 0), 120);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              aria-label={`Explain ${topic.title} to an eight-year-old`}
              placeholder={said.length ? "Try again…" : "Go on, tell them…"}
              className="block w-full resize-none bg-transparent px-3 py-2 text-xl outline-none placeholder:text-soft/70"
            />
            <Button kind="solid" type="submit" disabled={!draft.trim() || thinking}>
              Say it
            </Button>
          </form>
        </div>
      </div>
      <div className="mt-4 flex min-h-11 flex-wrap items-center gap-2">
        {said.length ? (
          <>
            <span className="flex gap-1.5" aria-hidden>
              {topic.keyPoints.map((k, i) => (
                <span key={k.id} className={`grid size-7 place-items-center rounded-full border-2 bg-card ${i < c.covered.length ? "border-[var(--good)] text-[var(--good)]" : "border-dashed border-soft/60"}`}>
                  {i < c.covered.length && <Tick className="size-5" />}
                </span>
              ))}
            </span>
            <span className="font-semibold" role="status">
              {c.covered.length} of {total} ideas landed
            </span>
            <Button kind="plain" onClick={() => pick(topics[(topics.indexOf(topic) + 1) % topics.length])}>
              Try another
            </Button>
          </>
        ) : (
          topics.map((t) => (
            <button key={t.slug} type="button" aria-pressed={t === topic} onClick={() => pick(t)} className="press min-h-11 rounded-full border-2 border-ink/80 bg-card px-4 text-[17px] aria-pressed:bg-ink aria-pressed:text-paper">
              {t.title}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
