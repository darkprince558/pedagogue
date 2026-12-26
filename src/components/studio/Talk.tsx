"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { tierFor, useLine } from "@/content/messages";
import { profileOf, type Persona } from "@/lib/persona";
import type { Look } from "@/lib/settings";
import type { AppConfig } from "@/lib/types";
import { moodFor, type Mood } from "../Listener";
import MathText from "../MathText";
import { MicIcon, PencilIcon, StopIcon } from "../icons";
import { Button, Tick } from "../ui";
import MathPad, { newLine, type WorkLine } from "./MathPad";
import SketchPad from "./SketchPad";
import Figure from "./Figure";
import { informality } from "./people";
import type { Session } from "./useSession";

export default function Talk({ look, s, persona, config, showTranscript, onWrapUp }: { look: Look; s: Session; persona: Persona; config: AppConfig | null; showTranscript: boolean; onWrapUp: () => void }) {
  const { dict } = s;
  const [work, setWork] = useState<WorkLine[] | null>(null);
  const [sketching, setSketching] = useState(false);
  const [sketch, setSketch] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const level = useRef(0);
  const pulse = useRef(0);

  const { ageTier } = profileOf(persona);
  const sel = tierFor(persona);
  const answers = s.turns.filter((t) => t.role === "user").length;
  const meta = s.lastListener?.meta;
  const busy = s.asking || s.stopping || dict.transcribing;
  const typing = !!s.draft.trim() && !busy;
  const feels = s.gained && s.understood !== null ? Math.max(s.understood, 45) : s.understood;
  const mood: Mood = dict.listening || typing ? "listening" : busy ? "thinking" : moodFor(feels);

  const reactionCtx = (feels ?? 0) >= 70 ? "following" : (feels ?? 0) >= 40 ? "partlyFollowing" : "notFollowing";
  const reactionLine = useLine(sel, reactionCtx, {}, s.turns.length);
  const reaction = s.understood === null ? "" : reactionLine;
  const thinking = useLine(sel, "thinking", {}, s.turns.length);
  const listening = useLine(sel, "listening", {}, s.turns.length);
  const capLine = useLine(sel, config?.auth && !config.user ? "capReachedSignIn" : "capReached", {}, s.notice === "limit");

  // Voice level while the mic is on; a soft pulse per keystroke otherwise.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      pulse.current *= 0.88;
      level.current = Math.max(dict.listening ? dict.level.current : 0, pulse.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dict.listening, dict.level]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [s.draft, dict.listening]);

  // Ready to type as soon as they've asked, without raising the keyboard on a phone.
  useEffect(() => {
    if (!busy && !dict.listening && !work && matchMedia("(pointer: fine)").matches) box.current?.focus({ preventScroll: true });
  }, [busy, dict.listening, work]);

  const filled = work?.filter((l) => l.tex.trim()) ?? [];
  const hasAnswer = !!s.draft.trim() || filled.length > 0 || !!sketch;

  const compose = useCallback(
    (spoken: string) => {
      const lines = work?.filter((l) => l.tex.trim()) ?? [];
      const text = [s.draft.trim(), spoken, lines.length ? `My working:\n${lines.map((l) => `$${l.tex}$`).join("\n")}` : ""].filter(Boolean).join("\n");
      return { text, ...(sketch && { sketch }) };
    },
    [s.draft, work, sketch],
  );
  const clear = () => {
    s.setDraft("");
    setWork(null);
    setSketch(null);
    setSketching(false);
  };
  const send = () => {
    if (!hasAnswer || busy || s.cooling || dict.listening) return;
    s.commit(compose(""));
    clear();
  };
  const talk = async () => {
    if (busy || (s.cooling && !dict.listening)) return;
    if (await s.toggleMic(compose)) clear();
  };

  // Space talks and / types, whenever the keyboard isn't already in use.
  const keys = useRef({ talk });
  useEffect(() => {
    keys.current = { talk };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, button, a, math-field, dialog, [contenteditable]")) return;
      if (e.key === "/") {
        e.preventDefault();
        box.current?.focus();
      } else if (e.code === "Space") {
        e.preventDefault();
        void keys.current.talk();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const noMic = dict.engine === "none";
  const done = !!s.topic && s.progress?.missing.length === 0;
  // With the maths or drawing pad open, the listener steps back so the pad and Send fit on one screen.
  const compact = !!work || sketching;
  // The orb gets the middle of the stage to itself, with the question underneath.
  const stage = look === "orb" && !compact;
  const long = compact || s.question.length > 110;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center-safe px-4 pb-5 pt-1 sm:px-6">
      <div className={`grid items-end gap-x-6 ${stage ? "justify-items-center" : compact ? "sm:grid-cols-[7.5rem_minmax(0,1fr)]" : "sm:grid-cols-[13rem_minmax(0,1fr)]"}`}>
        <div className={stage ? "" : "flex items-end gap-3 sm:block"}>
          <Figure
            look={look}
            persona={persona}
            orb={noMic ? undefined : { onClick: talk, disabled: busy || (s.cooling && !dict.listening), label: dict.listening ? "Done talking" : "Tap to talk" }}
            mood={mood} level={level} lookAt={dict.listening ? { x: 0, y: 0.1 } : typing ? { x: 0.7, y: 0.9 } : undefined} className={`shrink-0 ${stage ? "w-40 sm:w-52" : `sm:w-full ${compact ? "w-16" : "w-28"}`}`} />
          <p className={`min-w-0 flex-1 pb-3 text-soft sm:hidden ${stage ? "hidden" : ""}`}>{dict.listening ? listening : busy ? "" : reaction}</p>
        </div>
        <div className={`mb-3 mt-2 min-w-0 sm:mt-0 ${stage ? "w-full text-center" : ""} ${compact ? "sm:mb-4" : "sm:mb-9"}`}>
          <p className={`mb-2 min-h-6 text-soft ${stage ? "" : "hidden pl-2 sm:block"}`}>{dict.listening ? listening : busy ? "" : reaction}</p>
          <div className={`bubble ${look === "orb" ? "before:hidden" : ""} px-5 max-sm:before:hidden sm:px-7 ${compact ? "py-3" : "py-4 sm:py-6"}`} style={{ ["--informal" as string]: informality[ageTier] }}>
            {busy && !s.question ? (
              <p className="voice flex min-h-9 items-center gap-3 text-xl text-soft" role="status">
                <Dots />
                {thinking}
              </p>
            ) : (
              <h1 key={s.turns.length} aria-live="polite" className={`voice pop-in min-h-9 ${long ? compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-[1.75rem]" : "text-[1.7rem] sm:text-4xl"}`}>
                <MathText>{s.question}</MathText>
              </h1>
            )}
          </div>
        </div>
      </div>

      <Progress s={s} answers={answers} brief={compact} />

      <div className="rounded-3xl border-[2.5px] border-ink/80 bg-card p-2.5 transition-colors focus-within:border-pen sm:p-3">
        {dict.listening ? (
          <div className="min-h-24 max-h-52 overflow-y-auto px-3 py-2 text-xl leading-relaxed" aria-live="off">
            {showTranscript && s.liveText ? (
              <>
                {dict.finalText} <span className="text-soft">{dict.interim}</span>
              </>
            ) : (
              <span className="text-soft">Go ahead, I&apos;m listening.</span>
            )}
          </div>
        ) : (
          <textarea
            ref={box}
            value={s.draft}
            onChange={(e) => {
              s.setDraft(e.target.value);
              pulse.current = Math.min(0.6, pulse.current + 0.3);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              } else if (e.key === "Escape") e.currentTarget.blur();
            }}
            disabled={busy}
            rows={work ? 1 : 2}
            maxLength={8000}
            enterKeyHint="send"
            spellCheck
            aria-label="Your explanation"
            placeholder={answers ? "Answer in your own words…" : "Explain it in your own words…"}
            className={`block ${work ? "min-h-11" : "min-h-20"} w-full resize-none bg-transparent px-3 py-2 text-xl leading-relaxed outline-none placeholder:text-soft/70 disabled:opacity-50`}
          />
        )}
        {/\$[^$]+\$/.test(s.draft) && !dict.listening && (
          <p className="mx-3 mb-2 border-t border-dashed border-rule pt-2 text-lg">
            <MathText>{s.draft}</MathText>
          </p>
        )}
        {work && <MathPad lines={work} onChange={setWork} className="mb-2" />}
        {sketching && (
          <div className="pop-in">
            <SketchPad onChange={setSketch} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!noMic && (
            <Button kind={dict.listening || !hasAnswer ? "solid" : "line"} onClick={talk} disabled={busy || (s.cooling && !dict.listening)} aria-pressed={dict.listening} className="max-sm:px-4">
              {dict.listening ? <StopIcon className="size-5" /> : <MicIcon className="size-5" />}
              {dict.listening ? "Done talking" : "Talk"}
            </Button>
          )}
          {!dict.listening && (
            <>
              <Button kind="plain" aria-pressed={!!work} disabled={busy} onClick={() => setWork(work ? null : [newLine()])}>
                <span className="font-hand text-lg leading-none">√x</span>
                {work ? "Close maths" : "Maths"}
              </Button>
              {config?.llm && config.llm !== "chatgpt" && (
                <Button
                  kind="plain"
                  aria-pressed={sketching}
                  disabled={busy}
                  onClick={() => {
                    setSketching(!sketching);
                    setSketch(null);
                  }}
                >
                  <PencilIcon className="size-5" />
                  {sketching ? "Discard" : "Draw"}
                </Button>
              )}
              <Button kind={hasAnswer ? "solid" : "line"} className="ml-auto" disabled={!hasAnswer || busy || s.cooling} onClick={send}>
                Send
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-2 text-[15px] text-soft">
        {s.notice || dict.error ? (
          <p role="alert" className="font-semibold text-red">
            {s.notice === "limit" ? capLine : (s.notice ?? dict.error)}
            {s.notice === "limit" && (
              <>
                {" "}
                <Link href="/connect#own-ai" className="font-semibold underline underline-offset-4">
                  Carry on with your own AI
                </Link>
              </>
            )}
          </p>
        ) : s.cooling ? (
          <p>Catching my breath. Ready in {s.coolSecs}s.</p>
        ) : meta?.e && !busy ? (
          <p className="pop-in text-red">
            <strong>Worth a second look:</strong> <MathText>{meta.e}</MathText>
          </p>
        ) : noMic && !answers ? (
          <p>This browser can&apos;t take dictation, so type instead.</p>
        ) : (
          <p className="hidden pointer-fine:block">{dict.listening ? "Press Space when you're done" : "Enter to send, Shift+Enter for a new line"}</p>
        )}
        <span className="ml-auto flex">
          {answers > 0 && !busy && !dict.listening && (
            <>
              <Button kind="plain" className="font-normal" onClick={s.undo}>
                Take that back
              </Button>
              <Button kind={done || answers >= 3 ? "line" : "plain"} className={done ? "pop-in border-[var(--good)]" : ""} onClick={onWrapUp}>
                {done ? "They've got it. Wrap up" : "Wrap up"}
              </Button>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

/** For library topics, one mark per idea that a full explanation needs; it fills in when the idea lands. */
function Progress({ s, answers, brief }: { s: Session; answers: number; brief: boolean }) {
  const { topic, progress } = s;
  const covered = topic && progress ? topic.keyPoints.filter((k) => progress.covered.includes(k.id)) : [];
  // Which ideas had landed before the latest answer, so only the new one is announced.
  const [before, setBefore] = useState<{ n: number; ids: string[] }>({ n: 0, ids: [] });
  const ids = covered.map((k) => k.id);
  const [current, setCurrent] = useState<{ n: number; ids: string[] }>({ n: 0, ids: [] });
  if (current.n !== answers) {
    setBefore(answers > current.n ? current : { n: 0, ids: [] });
    setCurrent({ n: answers, ids });
  }
  if (!topic || !answers) return <div className="h-2" />;
  const fresh = covered.filter((k) => !before.ids.includes(k.id));
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-2" role="status">
      <span className="flex gap-1.5" aria-hidden>
        {topic.keyPoints.map((k, i) => (
          <span key={k.id} className={`grid size-7 place-items-center rounded-full border-2 ${i < covered.length ? "border-[var(--good)] text-[var(--good)]" : "border-dashed border-soft/50"}`}>
            {i < covered.length && <Tick className="size-5" />}
          </span>
        ))}
      </span>
      <span className="font-semibold">
        {covered.length} of {topic.keyPoints.length} ideas landed
      </span>
      {fresh.length > 0 && !brief && (
        <p key={answers} className="pop-in w-full text-[var(--good)]">
          <MathText>{fresh[0].point}</MathText>
        </p>
      )}
    </div>
  );
}

function Dots() {
  return (
    <span className="flex gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-2 rounded-full bg-current motion-safe:animate-bounce" style={{ animationDelay: `${i * 130}ms` }} />
      ))}
    </span>
  );
}
