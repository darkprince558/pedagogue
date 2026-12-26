"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickLine, tierFor } from "@/content/messages";
import { findTopic, topicBySlug } from "@/content/topics";
import type { Topic } from "@/content/topics/types";
import { conversationCoverage } from "@/lib/coverage";
import { Generation, normalize, type GenState } from "@/lib/listener-client";
import { mathify, texToSpeech } from "@/lib/math";
import { analyze, words } from "@/lib/metrics";
import { isChild, profileOf, targetGrade, type Persona } from "@/lib/persona";
import { speak, stopSpeaking, useDictation, type Engine } from "@/lib/stt";
import type { AppConfig, Meta, Summary, Turn } from "@/lib/types";

export type Answer = { text: string; sketch?: string; durationMs?: number | null; voice?: boolean };

const uid = () => crypto.randomUUID();
const toMessages = (turns: Turn[]) =>
  turns.map((t) =>
    t.role === "user" ? { role: "user" as const, content: t.text } : { role: "assistant" as const, content: t.meta ? `${JSON.stringify(t.meta)}\n${t.text}` : t.text },
  );
const genKey = (historyLen: number, p: Persona, text: string) => `${historyLen}|${JSON.stringify(p)}|${normalize(text)}`;

export const voiceOf = (p: Persona) => {
  const tier = profileOf(p).ageTier;
  return tier === "adult" ? "adult" : tier === "high" ? "teen" : "kid";
};

/** The listener opens the conversation, so you always start by answering a real question. */
export function openingLine(persona: Persona, topic: Topic | null): string {
  if (topic) return topic.hook[voiceOf(persona)];
  const t = persona.topic.trim();
  return { kid: `What's ${t}?`, teen: `Okay, so what actually is ${t}?`, adult: `I've heard of ${t}, but how does it work?` }[voiceOf(persona)];
}

export const topicFor = (text: string): Topic | null => (text.trim() ? (topicBySlug(text.trim()) ?? findTopic(text)) : null) ?? null;

/** One conversation: turns, the reply being streamed, dictation, progress and limits. */
export function useSession({ persona, notes, config, engine, readAloud }: { persona: Persona; notes: string; config: AppConfig | null; engine: Engine; readAloud: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [live, setLive] = useState<GenState | null>(null);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [coolSecs, setCoolSecs] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const sessionId = useRef("");
  const spec = useRef<Generation | null>(null);
  const active = useRef<Generation | null>(null);
  const dict = useDictation(engine);

  useEffect(() => {
    if (!coolSecs) return;
    const t = setTimeout(() => setCoolSecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [coolSecs]);

  const topic = useMemo(() => topicFor(persona.topic), [persona.topic]);
  const said = useMemo(() => turns.flatMap((t) => (t.role === "user" ? [t.text] : [])).join("\n"), [turns]);
  const history = useMemo(() => turns.map((t) => ({ role: t.role, content: t.text })), [turns]);
  const progress = useMemo(() => (topic ? conversationCoverage(topic, history) : null), [topic, history]);

  // Did the latest answer land an idea that wasn't there before? Worth a better face, even if there's a long way to go.
  const gained = useMemo(() => {
    if (!topic || !progress) return false;
    const latest = history.findLastIndex((t) => t.role === "user");
    return latest >= 0 && progress.covered.length > conversationCoverage(topic, history.slice(0, latest)).covered.length;
  }, [topic, progress, history]);

  const lastListener = turns.findLast((t): t is Extract<Turn, { role: "listener" }> => t.role === "listener");
  const lastUser = turns.findLast((t): t is Extract<Turn, { role: "user" }> => t.role === "user");
  const understood = live?.meta?.u ?? turns.reduce<number | null>((u, t) => (t.role === "listener" ? (t.meta?.u ?? u) : u), null);
  const asking = !!live && !live.done;
  const cooling = coolSecs > 0;
  const question = live?.question || (asking ? "" : (lastListener?.text ?? ""));

  const save = useCallback(
    async (all: Turn[], summary?: Summary) => {
      if (!config?.user || !all.length) return;
      sessionId.current ||= uid();
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId.current, title: summary?.title ?? (persona.topic || null), persona, turns: all, summary }),
      }).catch(() => null);
    },
    [config?.user, persona],
  );

  const commit = useCallback(
    ({ text: raw, sketch, durationMs = null, voice = false }: Answer) => {
      const text = raw.trim() || (sketch ? "Here's a drawing of it." : "");
      if (!text || asking || cooling) return;
      setNotice(null);
      stopSpeaking();
      const userTurn: Turn = { id: uid(), role: "user", text, metrics: analyze(text, durationMs, targetGrade(persona)), voice };
      const history = [...turns, userTurn];
      setTurns(history);

      const key = genKey(turns.length, persona, text);
      let g: Generation;
      if (!sketch && spec.current?.key === key && !spec.current.state.error) {
        // Already written while they were talking: count it now that it's used.
        g = spec.current;
        fetch("/api/usage", { method: "POST" })
          .then(async (r) => {
            const j = await r.json().catch(() => ({}));
            if (r.status === 429) {
              if (j.code === "daily_limit") setNotice("limit");
              else setCoolSecs(Math.min(120, Math.max(1, Math.ceil(Number(r.headers.get("Retry-After")) || 5))));
            } else if (j.usage) setUsage(j.usage);
          })
          .catch(() => {});
      } else {
        spec.current?.abort();
        g = new Generation(key, { persona, messages: toMessages(history), ...(notes && { notes }), ...(sketch && { sketch }) });
      }
      spec.current = null;
      active.current = g;

      let finished = false;
      g.subscribe((s) => {
        if (active.current !== g || finished) return;
        if (s.usage) {
          const [used, limit] = s.usage.split("/").map(Number);
          setUsage({ used, limit });
        }
        if (!s.done) return setLive(s);
        finished = true;
        active.current = null;
        setLive(null);
        if (s.error) {
          // Nothing they said is lost: it goes back where it can be sent again.
          setNotice(s.limited ? "limit" : s.error);
          setTurns(turns);
          setDraft(text);
          return;
        }
        const meta: Meta | null = s.meta;
        const next: Turn[] = [...history, { id: uid(), role: "listener", text: s.question, meta }];
        setTurns(next);
        void save(next);
        if (readAloud) speak(texToSpeech(s.question), isChild(persona) ? { pitch: 1.35, rate: 0.95 } : { pitch: 1, rate: 1 });
      });
    },
    [asking, cooling, persona, notes, turns, save, readAloud],
  );

  const own = !!config?.ownAi?.linked;
  // Write the next question ahead of time whenever the speaker pauses.
  const liveText = `${dict.finalText} ${dict.interim}`.trim();
  useEffect(() => {
    // On someone's own AI account every request uses up their allowance, so don't guess ahead.
    if (own || !dict.listening || asking || words(liveText).length < 6) return;
    const t = setTimeout(() => {
      const text = mathify(liveText);
      const key = genKey(turns.length, persona, text);
      if (spec.current?.key === key) return;
      spec.current?.abort();
      spec.current = new Generation(key, { persona, messages: [...toMessages(turns), { role: "user" as const, content: text }], speculative: true, ...(notes && { notes }) });
    }, 700);
    return () => clearTimeout(t);
  }, [liveText, dict.listening, asking, turns, persona, notes, own]);

  const { listening, start: startMic, stop: stopMic } = dict;
  /** `wrap` lets the caller add typed or drawn work to what was just said. */
  const toggleMic = useCallback(
    async (wrap: (spoken: string) => Omit<Answer, "durationMs" | "voice">) => {
      if (!listening) {
        stopSpeaking();
        setNotice(null);
        void startMic();
        return false;
      }
      setStopping(true);
      const u = await stopMic();
      setStopping(false);
      if (!u.text) {
        setNotice(pickLine(tierFor(persona), "noSpeech"));
        return false;
      }
      commit({ ...wrap(mathify(u.text)), durationMs: u.durationMs, voice: true });
      return true;
    },
    [listening, startMic, stopMic, commit, persona],
  );

  /** Takes back the last answer and puts the words back to edit. */
  const undo = useCallback(() => {
    const i = turns.findLastIndex((t) => t.role === "user");
    const t = turns[i];
    if (!t || t.role !== "user" || asking) return;
    spec.current?.abort();
    spec.current = null;
    stopSpeaking();
    setTurns(turns.slice(0, i));
    setDraft(t.text);
    setNotice(null);
  }, [turns, asking]);

  const reset = useCallback((first: string | null) => {
    spec.current?.abort();
    active.current?.abort();
    spec.current = active.current = null;
    stopSpeaking();
    setTurns(first ? [{ id: uid(), role: "listener", text: first, meta: null }] : []);
    setLive(null);
    setDraft("");
    setNotice(null);
    sessionId.current = "";
  }, []);

  const restore = useCallback((saved: Turn[]) => setTurns(saved), []);

  const summarize = useCallback(async (): Promise<Summary> => {
    const res = await fetch("/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ persona, messages: toMessages(turns).map((m) => ({ ...m, content: m.content.replace(/^\{.*\}\n/, "") })), ...(notes && { notes }) }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error ?? "That didn't load. Try again.");
    void save(turns, j);
    return j as Summary;
  }, [persona, turns, notes, save]);

  return { turns, live, draft, setDraft, notice, setNotice, coolSecs, cooling, stopping, usage, setUsage, dict, liveText, topic, said, progress, gained, lastListener, lastUser, understood, asking, question, commit, toggleMic, undo, reset, restore, summarize };
}

export type Session = ReturnType<typeof useSession>;
