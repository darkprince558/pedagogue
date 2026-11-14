"use client";

import { useEffect, useRef, useState } from "react";
import { analyze, coachingTips, paceRange, type TurnMetrics } from "@/lib/metrics";
import {
  ADULT_INDEX,
  AGE_STOPS,
  EXPERTISE,
  ageLabel,
  personaName,
  targetGrade,
  type Expertise,
  type Persona,
} from "@/lib/persona";
import { speak, stopSpeaking, useSpeechRecognition } from "@/lib/speech";

type Turn =
  | { id: string; kind: "user"; text: string; metrics: TurnMetrics; voice: boolean }
  | { id: string; kind: "listener"; text: string; jargon: string[]; gaps: string[]; offline?: boolean }
  | { id: string; kind: "note"; text: string };

const uid = () => Math.random().toString(36).slice(2, 10);

export default function Studio() {
  const [persona, setPersona] = useState<Persona>({ ageIndex: 6, expertise: "none", topic: "" });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [provider, setProvider] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [understanding, setUnderstanding] = useState<number | null>(null);
  const [showPanel, setShowPanel] = useState(false);

  const speech = useSpeechRecognition();
  const scroller = useRef<HTMLDivElement>(null);
  const grade = targetGrade(persona);
  const isChild = persona.ageIndex < ADULT_INDEX && AGE_STOPS[persona.ageIndex] <= 12;

  useEffect(() => {
    fetch("/api/listen")
      .then((r) => r.json())
      .then((d) => setProvider(d.provider ?? null))
      .catch(() => setProvider(null));
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking, speech.finalText, speech.interim]);

  const lastPersonaKey = useRef(personaName(persona));
  useEffect(() => {
    const key = personaName(persona);
    if (key === lastPersonaKey.current) return;
    lastPersonaKey.current = key;
    const t = setTimeout(() => {
      setTurns((prev) =>
        prev.length && prev[prev.length - 1].kind === "note"
          ? [...prev.slice(0, -1), { id: uid(), kind: "note", text: `Listener is now: ${key}` }]
          : prev.length
            ? [...prev, { id: uid(), kind: "note", text: `Listener is now: ${key}` }]
            : prev,
      );
    }, 400);
    return () => clearTimeout(t);
  }, [persona]);

  async function send(text: string, durationMs: number | null, voice: boolean) {
    const clean = text.trim();
    if (!clean || thinking) return;
    setError(null);
    stopSpeaking();
    const metrics = analyze(clean, durationMs, grade);
    const userTurn: Turn = { id: uid(), kind: "user", text: clean, metrics, voice };
    const next = [...turns, userTurn];
    setTurns(next);
    setDraft("");
    setThinking(true);
    try {
      const messages = next
        .filter((t) => t.kind !== "note")
        .map((t) => ({ role: t.kind === "user" ? "user" : "assistant", content: t.text }));
      const res = await fetch("/api/listen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona, messages }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      const llmJargon: string[] = data.jargon ?? [];
      setTurns((prev) => [
        ...prev.map((t) =>
          t.id === userTurn.id && t.kind === "user"
            ? { ...t, metrics: { ...t.metrics, jargon: mergeTerms(t.metrics.jargon, llmJargon, t.text) } }
            : t,
        ),
        { id: uid(), kind: "listener", text: data.reply, jargon: llmJargon, gaps: data.gaps ?? [], offline: data.offline },
      ]);
      if (typeof data.understanding === "number") setUnderstanding(data.understanding);
      if (voiceOn) {
        setSpeaking(true);
        speak(data.reply, isChild ? { pitch: 1.35, rate: 0.95 } : { pitch: 1, rate: 1 }, () => setSpeaking(false));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setThinking(false);
    }
  }

  async function toggleMic() {
    if (speech.listening) {
      const u = await speech.stop();
      if (u.text) send(u.text, u.durationMs, true);
    } else {
      stopSpeaking();
      setSpeaking(false);
      speech.start();
    }
  }

  function reset() {
    stopSpeaking();
    setSpeaking(false);
    setTurns([]);
    setUnderstanding(null);
    setError(null);
  }

  const userTurns = turns.filter((t): t is Extract<Turn, { kind: "user" }> => t.kind === "user");
  const last = userTurns[userTurns.length - 1]?.metrics;
  const session = summarize(userTurns.map((t) => t.metrics));
  const tips = last ? coachingTips(last, grade) : [];

  return (
    <div className="flex h-dvh flex-col bg-[radial-gradient(ellipse_at_top,_var(--color-indigo-50),_white_60%)] text-slate-800">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200/70 bg-white/70 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-sm font-bold text-white shadow-sm">
            Eb
          </div>
          <div>
            <h1 className="text-[15px] font-semibold leading-tight">Explain Back</h1>
            <p className="text-xs text-slate-500">Learn by explaining it to someone else</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ProviderPill provider={provider} />
          <button
            onClick={() => setShowPanel((s) => !s)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 lg:hidden"
          >
            {showPanel ? "Close" : "Listener"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          className={`${showPanel ? "flex" : "hidden"} absolute inset-x-0 top-[61px] bottom-0 z-20 flex-col gap-4 overflow-y-auto bg-white p-5 lg:static lg:flex lg:w-[340px] lg:border-r lg:border-slate-200/70 lg:bg-white/50`}
        >
          <ListenerPanel persona={persona} setPersona={setPersona} grade={grade} understanding={understanding} />
          <CoachPanel last={last} session={session} tips={tips} grade={grade} />
          <div className="mt-auto flex items-center justify-between pt-2 text-sm">
            <label className="flex cursor-pointer items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={voiceOn}
                onChange={(e) => {
                  setVoiceOn(e.target.checked);
                  if (!e.target.checked) stopSpeaking();
                }}
                className="accent-indigo-600"
              />
              Speak replies aloud
            </label>
            <button onClick={reset} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700">
              New session
            </button>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div ref={scroller} className="flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-3xl flex-col gap-4 px-5 py-8">
              {turns.length === 0 && !speech.listening && <EmptyState persona={persona} />}
              {turns.map((t) =>
                t.kind === "note" ? (
                  <div key={t.id} className="self-center rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">
                    {t.text}
                  </div>
                ) : t.kind === "user" ? (
                  <UserBubble key={t.id} turn={t} grade={grade} />
                ) : (
                  <ListenerBubble key={t.id} turn={t} persona={persona} />
                ),
              )}
              {speech.listening && (
                <div className="max-w-[85%] self-end rounded-2xl rounded-br-md border border-dashed border-indigo-300 bg-white px-4 py-3 text-[15px] leading-relaxed">
                  {speech.finalText || speech.interim ? (
                    <>
                      <span>{speech.finalText} </span>
                      <span className="text-slate-400">{speech.interim}</span>
                    </>
                  ) : (
                    <span className="text-slate-400">Listening… start explaining.</span>
                  )}
                </div>
              )}
              {thinking && (
                <div className="flex items-center gap-2 self-start rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200/70">
                  <Dots />
                </div>
              )}
              {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
            </div>
          </div>

          <Composer
            draft={draft}
            setDraft={setDraft}
            onSend={() => send(draft, null, false)}
            onMic={toggleMic}
            listening={speech.listening}
            micSupported={speech.supported}
            micError={speech.error}
            busy={thinking}
            speaking={speaking}
            onStopSpeaking={() => {
              stopSpeaking();
              setSpeaking(false);
            }}
          />
        </main>
      </div>
    </div>
  );
}

function mergeTerms(a: string[], b: string[], text: string): string[] {
  const seen = new Map<string, string>();
  for (const t of [...b, ...a]) {
    const k = t.toLowerCase();
    if (!seen.has(k) && text.toLowerCase().includes(k)) seen.set(k, t);
  }
  return [...seen.values()];
}

function summarize(ms: TurnMetrics[]) {
  const voiced = ms.filter((m) => m.wpm !== null);
  const words = ms.reduce((s, m) => s + m.wordCount, 0);
  return {
    turns: ms.length,
    words,
    avgWpm: voiced.length ? Math.round(voiced.reduce((s, m) => s + m.wpm!, 0) / voiced.length) : null,
    fillers: ms.reduce((s, m) => s + m.fillers, 0),
    jargon: [...new Set(ms.flatMap((m) => m.jargon.map((j) => j.toLowerCase())))],
  };
}

function ProviderPill({ provider }: { provider: string | null | undefined }) {
  if (provider === undefined) return null;
  return provider ? (
    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
      AI: {provider === "openai" ? "OpenAI" : "Anthropic"}
    </span>
  ) : (
    <span
      title="No OPENAI_API_KEY or ANTHROPIC_API_KEY found. Add one to .env.local and restart for real AI replies."
      className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200"
    >
      Demo mode · no API key
    </span>
  );
}

function ListenerPanel({
  persona,
  setPersona,
  grade,
  understanding,
}: {
  persona: Persona;
  setPersona: (fn: (p: Persona) => Persona) => void;
  grade: number;
  understanding: number | null;
}) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
      <div className="mb-4 flex items-center gap-3">
        <Avatar persona={persona} />
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Your listener</div>
          <div className="truncate font-medium">{personaName(persona)}</div>
        </div>
      </div>

      <label className="mb-1 flex items-baseline justify-between text-sm font-medium text-slate-700">
        Age <span className="font-normal text-indigo-600">{ageLabel(persona.ageIndex)}</span>
      </label>
      <input
        type="range"
        min={0}
        max={ADULT_INDEX}
        value={persona.ageIndex}
        onChange={(e) => setPersona((p) => ({ ...p, ageIndex: Number(e.target.value) }))}
        className="w-full accent-indigo-600"
        aria-label="Listener age"
      />
      <div className="mb-4 flex justify-between text-[11px] text-slate-400">
        <span>2</span>
        <span>6</span>
        <span>10</span>
        <span>16</span>
        <span>Adult</span>
      </div>

      <div className="mb-1.5 text-sm font-medium text-slate-700">Expertise</div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {EXPERTISE.map((e) => (
          <button
            key={e.id}
            title={e.blurb}
            onClick={() => setPersona((p) => ({ ...p, expertise: e.id as Expertise }))}
            className={`rounded-full px-2.5 py-1 text-xs transition ${
              persona.expertise === e.id
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {e.label}
          </button>
        ))}
      </div>

      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="topic">
        What are you explaining? <span className="font-normal text-slate-400">(optional)</span>
      </label>
      <input
        id="topic"
        value={persona.topic}
        onChange={(e) => setPersona((p) => ({ ...p, topic: e.target.value }))}
        placeholder="e.g. Bayes' theorem, my capstone project"
        className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
      />

      <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
        <span>Follows ~grade {grade} language</span>
        {understanding !== null && <span>Understands {understanding}%</span>}
      </div>
      {understanding !== null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-500 transition-all duration-700"
            style={{ width: `${understanding}%` }}
          />
        </div>
      )}
    </section>
  );
}

function Avatar({ persona }: { persona: Persona }) {
  const age = persona.ageIndex >= ADULT_INDEX ? 30 : AGE_STOPS[persona.ageIndex];
  const size = age <= 4 ? "size-9 text-sm" : age <= 10 ? "size-10" : "size-11";
  const label = persona.ageIndex >= ADULT_INDEX ? "A" : String(age);
  return (
    <div
      className={`${size} grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-300 via-rose-300 to-violet-400 font-semibold text-white shadow-inner transition-all`}
    >
      {label}
    </div>
  );
}

function CoachPanel({
  last,
  session,
  tips,
  grade,
}: {
  last: TurnMetrics | undefined;
  session: ReturnType<typeof summarize>;
  tips: string[];
  grade: number;
}) {
  const [lo, hi] = paceRange(grade);
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
      <div className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-400">Coaching · last turn</div>
      {!last ? (
        <p className="text-sm text-slate-500">Pace, filler words, jargon and reading level show up here after you explain something.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Stat
              label="Pace"
              value={last.wpm !== null ? `${last.wpm}` : "–"}
              unit={last.wpm !== null ? "wpm" : "typed"}
              tone={last.wpm === null ? "neutral" : last.wpm > hi || last.wpm < lo - 25 ? "warn" : "good"}
              hint={`Aim ${lo}–${hi}`}
            />
            <Stat label="Fillers" value={String(last.fillers)} tone={last.fillers >= 3 ? "warn" : "good"} hint="um, like, so…" />
            <Stat
              label="Reading level"
              value={last.grade ? `${last.grade}` : "–"}
              unit="grade"
              tone={last.grade > grade + 2 ? "warn" : "good"}
              hint={`Listener ~${grade}`}
            />
            <Stat label="Jargon" value={String(last.jargon.length)} tone={last.jargon.length ? "warn" : "good"} hint="terms flagged" />
          </div>
          {tips.length > 0 ? (
            <ul className="mt-3 space-y-1.5 text-[13px] leading-snug text-slate-600">
              {tips.map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-400" />
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-emerald-700">Nice: clear, well-paced and pitched at the right level.</p>
          )}
          <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
            Session: {session.turns} turn{session.turns === 1 ? "" : "s"} · {session.words} words
            {session.avgWpm !== null && ` · avg ${session.avgWpm} wpm`} · {session.fillers} fillers · {session.jargon.length} jargon terms
          </div>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  unit,
  hint,
  tone,
}: {
  label: string;
  value: string;
  unit?: string;
  hint: string;
  tone: "good" | "warn" | "neutral";
}) {
  const color = tone === "warn" ? "text-amber-600" : tone === "good" ? "text-emerald-600" : "text-slate-400";
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold leading-tight ${color}`}>
        {value} {unit && <span className="text-xs font-normal text-slate-400">{unit}</span>}
      </div>
      <div className="text-[11px] text-slate-400">{hint}</div>
    </div>
  );
}

function highlight(text: string, terms: string[]) {
  if (!terms.length) return text;
  const escaped = [...terms].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-amber-200/60 px-0.5 text-inherit" title="This listener may not know this term">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function UserBubble({ turn, grade }: { turn: Extract<Turn, { kind: "user" }>; grade: number }) {
  const m = turn.metrics;
  const [, hi] = paceRange(grade);
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1 self-end">
      <div className="rounded-2xl rounded-br-md bg-indigo-600 px-4 py-3 text-[15px] leading-relaxed text-white shadow-sm [&_mark]:bg-amber-300/90 [&_mark]:text-slate-900">
        {highlight(turn.text, m.jargon)}
      </div>
      <div className="flex gap-2 pr-1 text-[11px] text-slate-400">
        <span>{turn.voice ? "spoken" : "typed"}</span>
        {m.wpm !== null && <span className={m.wpm > hi ? "text-amber-600" : ""}>{m.wpm} wpm</span>}
        {m.fillers > 0 && <span>{m.fillers} filler{m.fillers === 1 ? "" : "s"}</span>}
        {m.grade > 0 && <span>grade {m.grade}</span>}
      </div>
    </div>
  );
}

function ListenerBubble({ turn, persona }: { turn: Extract<Turn, { kind: "listener" }>; persona: Persona }) {
  return (
    <div className="flex max-w-[85%] gap-3 self-start">
      <Avatar persona={persona} />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="rounded-2xl rounded-tl-md bg-white px-4 py-3 text-[15px] leading-relaxed shadow-sm ring-1 ring-slate-200/70">
          {turn.text}
        </div>
        {(turn.jargon.length > 0 || turn.gaps.length > 0) && (
          <div className="flex flex-col gap-1.5 pl-1">
            {turn.jargon.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400">Didn&apos;t get:</span>
                {turn.jargon.map((j) => (
                  <span key={j} className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700 ring-1 ring-amber-200">
                    {j}
                  </span>
                ))}
              </div>
            )}
            {turn.gaps.map((g) => (
              <div key={g} className="text-xs text-slate-500">
                <span className="text-violet-500">Gap:</span> {g}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyState({ persona }: { persona: Persona }) {
  return (
    <div className="mx-auto mt-10 max-w-md text-center">
      <div className="mx-auto mb-5 grid size-16 place-items-center rounded-full bg-gradient-to-br from-indigo-100 to-violet-100">
        <MicIcon className="size-7 text-indigo-500" />
      </div>
      <h2 className="text-xl font-semibold tracking-tight">Explain something to your listener</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">
        You&apos;re talking to a <span className="font-medium text-slate-700">{personaName(persona).toLowerCase()}</span>. Tap the mic
        and explain a topic, project, or formula. They&apos;ll ask &ldquo;why?&rdquo;, flag words they don&apos;t know, and you&apos;ll get
        pacing tips as you go.
      </p>
    </div>
  );
}

function Composer(props: {
  draft: string;
  setDraft: (s: string) => void;
  onSend: () => void;
  onMic: () => void;
  listening: boolean;
  micSupported: boolean;
  micError: string | null;
  busy: boolean;
  speaking: boolean;
  onStopSpeaking: () => void;
}) {
  const { draft, setDraft, onSend, onMic, listening, micSupported, micError, busy, speaking, onStopSpeaking } = props;
  return (
    <div className="border-t border-slate-200/70 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-end gap-3 px-5 py-4">
        <button
          onClick={onMic}
          disabled={!micSupported || busy}
          aria-label={listening ? "Stop and send" : "Start speaking"}
          title={micSupported ? (listening ? "Stop and send" : "Start speaking") : "Speech recognition isn't supported in this browser (try Chrome, Edge or Safari)"}
          className={`relative grid size-14 shrink-0 place-items-center rounded-full text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
            listening ? "bg-rose-500 hover:bg-rose-600" : "bg-indigo-600 hover:bg-indigo-700"
          }`}
        >
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-rose-400/50" />}
          {listening ? <span className="relative size-4 rounded-sm bg-white" /> : <MicIcon className="relative size-6" />}
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSend();
                }
              }}
              rows={1}
              placeholder={listening ? "Listening… tap the red button when you're done" : "Or type your explanation…"}
              className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none placeholder:text-slate-400 [field-sizing:content]"
            />
            <button
              onClick={onSend}
              disabled={!draft.trim() || busy}
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-30"
            >
              Send
            </button>
          </div>
          <div className="flex h-4 items-center justify-between px-1 text-[11px] text-slate-400">
            <span className={micError ? "text-rose-600" : ""}>
              {micError ??
                (!micSupported
                  ? "Voice input needs Chrome, Edge or Safari. Typing works everywhere."
                  : listening
                    ? "Speak naturally. Your pace is measured while you talk."
                    : "Tap the mic to talk. Enter to send, Shift+Enter for a new line.")}
            </span>
            {speaking && (
              <button onClick={onStopSpeaking} className="text-indigo-600 hover:underline">
                Stop voice
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
    </svg>
  );
}

function Dots() {
  return (
    <div className="flex gap-1">
      {[0, 150, 300].map((d) => (
        <span key={d} className="size-2 animate-bounce rounded-full bg-slate-300" style={{ animationDelay: `${d}ms` }} />
      ))}
    </div>
  );
}
