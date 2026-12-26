"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { topicBySlug } from "@/content/topics";
import { haptic } from "@/lib/motion";
import { DAY_MS, newConcept, openEnds, recordAttempt, setNeedBy, toggleLooseEnd, type Concept } from "@/lib/notebook";
import { ADULT_INDEX, AGE_STOPS, DEFAULT_PERSONA, EXPERTISE, type Persona } from "@/lib/persona";
import { useSettings } from "@/lib/settings";
import { pickEngine, stopSpeaking, type Engine } from "@/lib/stt";
import { notesFor, saveNotes } from "@/lib/notes";
import type { AppConfig, Turn } from "@/lib/types";
import { useNotebook } from "@/lib/use-notebook";
import { Brand } from "../Brand";
import { BookIcon, SettingsIcon, TranscriptIcon } from "../icons";
import { Button, Drawer, IconButton, Popover } from "../ui";
import { SettingsPanel, TranscriptList } from "./Panels";
import Start from "./Start";
import Talk from "./Talk";
import WrapUp, { type WrapState } from "./WrapUp";
import { listenerName } from "./people";
import { openingLine, topicFor, useSession } from "./useSession";

type Phase = "start" | "talk" | "wrap";
type Draft = { persona: Persona; turns: Turn[]; predicted: number | null; notes: string; conceptId: string | null; at: number };

const PERSONA_KEY = "eb-persona";
const DRAFT_KEY = "pedagogue-draft";

/** What to say on the way back from signing in to an AI account. */
const AI_RESULT: Record<string, string> = {
  connected: "Connected. The listener now runs on your own AI account.",
  cancelled: "Sign-in was cancelled. You're on the built-in listener.",
  noplan: "You're signed in to ChatGPT, but it wasn't allowed to share your plan. Try again and accept that part.",
  failed: "That sign-in didn't go through. Try again in a moment.",
};

const read = <T,>(store: () => Storage, key: string): T | null => {
  try {
    return JSON.parse(store().getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: unknown) => {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full disk: carry on without it.
  }
};

/** `/app?topic=torque&age=8&level=0&concept=id`. Out-of-range values are ignored. */
function fromUrl(): { persona: Partial<Persona>; conceptId: string | null; notes: string; ai: string } {
  const q = new URLSearchParams(location.search);
  const persona: Partial<Persona> = {};
  const topic = q.get("topic")?.trim().slice(0, 120);
  if (topic) persona.topic = topicBySlug(topic)?.title ?? topic;
  const age = q.get("age");
  if (age === "adult") persona.ageIndex = ADULT_INDEX;
  else if (age && AGE_STOPS.some((a) => a === Number(age))) persona.ageIndex = AGE_STOPS.findIndex((a) => a === Number(age));
  const level = Number(q.get("level") ?? NaN);
  if (Number.isInteger(level) && level >= 0 && level < EXPERTISE.length) persona.expertise = level;
  // Notes travel in the fragment, which browsers never send to a server.
  const notes = new URLSearchParams(location.hash.slice(1)).get("notes")?.slice(0, 8000) ?? "";
  return { persona, conceptId: q.get("concept"), notes, ai: AI_RESULT[q.get("ai") ?? ""] ?? "" };
}

export default function Studio() {
  const [settings, updateSettings] = useSettings();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [engine, setEngine] = useState<Engine>("none");
  const [persona, setPersonaState] = useState<Persona>(DEFAULT_PERSONA);
  const [notes, setNotes] = useState("");
  const [phase, setPhase] = useState<Phase>("start");
  const [round, setRound] = useState(0);
  const [predicted, setPredicted] = useState<number | null>(null);
  const [wrap, setWrap] = useState<WrapState>({ status: "loading" });
  const [conceptId, setConceptId] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  // The concept as it was before this conversation, so wrapping up twice doesn't count as two attempts.
  const base = useRef<Concept | null>(null);
  const booted = useRef(false);
  /** Notes that came from this browser's store rather than being typed just now. */
  const loaded = useRef("");

  const { concepts, save, remove } = useNotebook(!!config?.user);
  const s = useSession({ persona, notes, config, engine, readAloud: settings.speak });
  const { reset, restore, summarize, setUsage, setNotice, turns, understood } = s;
  const concept = concepts.find((c) => c.id === conceptId) ?? null;

  const setPersona = useCallback((patch: Partial<Persona>) => {
    setPersonaState((p) => {
      const next = { ...p, ...patch };
      write(() => localStorage, PERSONA_KEY, { ...next, topic: "" });
      return next;
    });
  }, []);

  const begin = useCallback(
    (p: Persona, guess: number | null, c: Concept | null) => {
      setPredicted(guess);
      setConceptId(c?.id ?? null);
      base.current = c;
      const end = c ? openEnds(c)[0] : undefined;
      reset(end ? `Last time we got stuck here. ${end.text}` : openingLine(p, topicFor(p.topic)));
      setPhase("talk");
      window.scrollTo({ top: 0 });
    },
    [reset],
  );

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: AppConfig) => {
        setConfig(c);
        setUsage(c.usage);
        setEngine(pickEngine(c.stt));
      })
      .catch(() => setEngine(pickEngine({ deepgram: false, whisper: false })));
  }, [setUsage]);

  // Everything remembered from last time lives in the browser, so it is applied after hydration.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const url = fromUrl();
    const remembered = { ...DEFAULT_PERSONA, ...read<Persona>(() => localStorage, PERSONA_KEY), topic: "", ...url.persona };
    if (url.notes) setNotes(url.notes);
    if (url.ai) setAiResult(url.ai);
    if (location.search || location.hash) history.replaceState(null, "", location.pathname);
    const wanted = url.conceptId ? concepts.find((c) => c.id === url.conceptId) : null;
    const draft = read<Draft>(() => sessionStorage, DRAFT_KEY);
    if (wanted) {
      const p = { ...remembered, topic: wanted.title };
      setPersonaState(p);
      setConceptId(wanted.id);
      if (!url.notes) setNotes((loaded.current = notesFor(wanted.id)));
    } else if (!url.persona.topic && draft?.turns?.length && Date.now() - draft.at < DAY_MS) {
      setPersonaState(draft.persona);
      setPredicted(draft.predicted);
      setNotes(draft.notes);
      setConceptId(draft.conceptId);
      base.current = concepts.find((c) => c.id === draft.conceptId) ?? null;
      restore(draft.turns);
      setPhase("talk");
    } else setPersonaState(remembered);
    setRound((n) => n + 1);
  }, [concepts, restore]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // A refresh or a sign-in redirect shouldn't cost anyone their conversation.
  useEffect(() => {
    if (!booted.current) return;
    if (phase === "talk" && turns.some((t) => t.role === "user")) write(() => sessionStorage, DRAFT_KEY, { persona, turns, predicted, notes, conceptId, at: Date.now() } satisfies Draft);
    else if (phase === "start" || (phase === "wrap" && wrap.status === "ready")) write(() => sessionStorage, DRAFT_KEY, null);
  }, [phase, wrap.status, persona, turns, predicted, notes, conceptId]);

  /** Finds this topic in the notebook, whichever way it was typed. */
  const known = (title: string) => {
    const slug = topicFor(title)?.slug;
    return concepts.find((c) => c.title.toLowerCase() === title.trim().toLowerCase()) ?? concepts.find((c) => slug && c.topicSlug === slug) ?? null;
  };

  const wrapUp = async () => {
    setPhase("wrap");
    setWrap({ status: "loading" });
    window.scrollTo({ top: 0 });
    try {
      const summary = await summarize();
      const now = Date.now();
      const topic = s.topic ?? topicFor(s.said);
      const title = persona.topic || summary.title;
      const start = base.current ?? known(title) ?? newConcept(crypto.randomUUID(), topic?.title ?? title, topic?.slug ?? null, now);
      base.current = start;
      const covered = new Set(topic && s.progress ? topic.keyPoints.filter((k) => s.progress!.covered.includes(k.id)).flatMap((k) => Object.values(k.ask)) : []);
      const next = recordAttempt(
        // Anything they have now explained is no longer a loose end.
        { ...start, looseEnds: start.looseEnds.map((e) => (!e.closedAt && covered.has(e.text) ? { ...e, closedAt: now } : e)) },
        {
          id: crypto.randomUUID(),
          at: now,
          predicted,
          understood,
          words: s.said.split(/\s+/).filter(Boolean).length,
          listener: listenerName(persona),
          explanation: s.said,
        },
        summary.gaps.map((text) => ({ id: crypto.randomUUID(), text })),
      );
      save(next);
      if (notes !== loaded.current) saveNotes({ [next.id]: (loaded.current = notes) });
      setConceptId(next.id);
      setWrap({ status: "ready", summary });
      haptic("tap");
    } catch (e) {
      setWrap({ status: "error", message: e instanceof Error ? e.message : "That didn't load. Try again." });
    }
  };

  /** Brings along the notes kept for a topic. Notes typed for this conversation are never overwritten by nothing. */
  const pickNotes = (c: Concept | null) => {
    const stored = notesFor(c?.id);
    if (stored) setNotes(stored);
    else if (notes === loaded.current) setNotes("");
    loaded.current = stored;
  };

  const startOver = () => {
    reset(null);
    base.current = null;
    setConceptId(null);
    setPredicted(null);
    setNotes("");
    loaded.current = "";
    setPersona({ topic: "" });
    setPhase("start");
    setRound((n) => n + 1);
  };

  const talking = phase === "talk";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="relative flex items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <Brand />
        <div className="flex items-center">
          {talking && (
            <>
              <Button kind="plain" className="font-normal max-sm:hidden" onClick={startOver}>
                Start over
              </Button>
              {turns.length > 1 && (
                <IconButton label="What's been said" onClick={() => setTranscriptOpen(true)}>
                  <TranscriptIcon className="size-6" />
                </IconButton>
              )}
            </>
          )}
          <Link href="/notebook" aria-label="Notebook" title="Notebook" className="press grid size-11 place-items-center rounded-full text-soft hover:bg-ink/5 hover:text-ink">
            <BookIcon className="size-6" />
          </Link>
          <IconButton label="Settings" data-popover-trigger aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
            <SettingsIcon className="size-6" />
          </IconButton>
        </div>
        <Popover open={settingsOpen} onClose={() => setSettingsOpen(false)} className="right-4 top-12 sm:right-6" origin="top right">
          <SettingsPanel settings={settings} update={updateSettings} config={config} engine={s.dict.engine} />
          {talking && (
            <Button className="mt-4 w-full sm:hidden" onClick={() => (setSettingsOpen(false), startOver())}>
              Start over
            </Button>
          )}
        </Popover>
      </header>

      <main className="flex flex-1 flex-col">
        {aiResult && phase !== "wrap" && (
          <p role="status" className="pop-in mx-auto flex max-w-xl items-center gap-2 px-4 text-center">
            {aiResult}
            <Button kind="plain" onClick={() => setAiResult("")}>
              OK
            </Button>
          </p>
        )}
        {phase === "start" && (
          <Start
            key={round}
            look={settings.look}
            setLook={(look) => updateSettings({ look })}
            persona={persona}
            setPersona={(p) => {
              if (p.topic !== undefined) {
                setConceptId(null);
                pickNotes(known(p.topic));
              }
              setPersona(p);
            }}
            notes={notes}
            setNotes={setNotes}
            concepts={concepts}
            onBegin={(guess) => begin(persona, guess, concept ?? known(persona.topic))}
            onResume={(c) => {
              setConceptId(c.id);
              pickNotes(c);
              setPersona({ topic: c.title });
              setRound((n) => n + 1);
            }}
          />
        )}
        {talking && <Talk look={settings.look} s={s} persona={persona} config={config} showTranscript={settings.liveTranscript} onWrapUp={wrapUp} />}
        {phase === "wrap" && (
          <WrapUp
            look={settings.look}
            persona={persona}
            turns={turns}
            understood={understood}
            predicted={predicted}
            state={wrap}
            concept={concept}
            onRate={() => stopSpeaking()}
            onToggleEnd={(id) => {
              if (!concept) return;
              save(toggleLooseEnd(concept, id, Date.now()));
              haptic("tap");
            }}
            onNeedBy={(at) => concept && save(setNeedBy(concept, at, Date.now()))}
            onRetry={() => begin(persona, predicted, concept)}
            onReload={wrapUp}
            onNew={startOver}
            onBack={() => {
              // They changed their mind before seeing anything: drop the attempt that was just written.
              if (base.current?.attempts.length) save({ ...base.current, updatedAt: Date.now() });
              else if (conceptId) remove(conceptId);
              setNotice(null);
              setPhase("talk");
            }}
          />
        )}
      </main>

      <Drawer open={transcriptOpen} onClose={() => setTranscriptOpen(false)} title="So far">
        <TranscriptList turns={turns} persona={persona} />
      </Drawer>
    </div>
  );
}
