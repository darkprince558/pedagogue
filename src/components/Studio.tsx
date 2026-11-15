"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { pickLine, tierFor, useLine } from "@/content/messages";
import { Generation, normalize, type GenState } from "@/lib/listener-client";
import { analyze, words } from "@/lib/metrics";
import { DEFAULT_PERSONA, isChild, personaName, targetGrade, type Persona } from "@/lib/persona";
import { useSettings } from "@/lib/settings";
import { pickEngine, speak, stopSpeaking, useDictation, type Engine } from "@/lib/stt";
import type { AppConfig, Meta, Summary, Turn } from "@/lib/types";
import Composer from "./Composer";
import { haptic } from "@/lib/motion";
import Orb, { comprehensionColor, type OrbMode } from "./Orb";
import Thinking from "./Thinking";
import {
  AccountControls,
  MetricsLine,
  PersonaControls,
  Popover,
  SettingsControls,
  Sheet,
  SummaryBody,
  TranscriptList,
  type SessionStats,
} from "./Panels";
import { ChevronIcon, SettingsIcon, TranscriptIcon, UserIcon } from "./icons";

const uid = () => crypto.randomUUID();
const toMessages = (turns: Turn[]) =>
  turns.map((t) =>
    t.role === "user"
      ? { role: "user" as const, content: t.text }
      : { role: "assistant" as const, content: t.meta ? `${JSON.stringify(t.meta)}\n${t.text}` : t.text },
  );
const genKey = (historyLen: number, p: Persona, text: string) => `${historyLen}|${JSON.stringify(p)}|${normalize(text)}`;

export default function Studio() {
  const [settings, updateSettings] = useSettings();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [preferredEngine, setPreferredEngine] = useState<Engine>("none");
  const [persona, setPersonaState] = useState<Persona>(DEFAULT_PERSONA);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [live, setLive] = useState<GenState | null>(null);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // Seconds left on a short-term rate limit (429 without code "daily_limit"); counts down to zero.
  const [coolSecs, setCoolSecs] = useState(0);
  const cooling = coolSecs > 0;
  useEffect(() => {
    if (!coolSecs) return;
    const t = setTimeout(() => setCoolSecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [coolSecs]);
  const [finishing, setFinishing] = useState(false);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [panel, setPanel] = useState<"persona" | "settings" | "account" | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "signed-out" | "unavailable" | "saving" | null>(null);
  // Bumps on New session so the start-screen lines rotate.
  const [sessionNo, setSessionNo] = useState(0);

  const sessionId = useRef("");
  const spec = useRef<Generation | null>(null);
  const active = useRef<Generation | null>(null);
  const dict = useDictation(preferredEngine);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // The orb reads one stable level ref; it carries the mic level while listening and a decaying pulse per keystroke while typing.
  const orbLevel = useRef(0);
  const typingPulse = useRef(0);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: AppConfig) => {
        setConfig(c);
        setUsage(c.usage);
        setPreferredEngine(pickEngine(c.stt));
      })
      .catch(() => setPreferredEngine(pickEngine({ deepgram: false, whisper: false })));
    try {
      const saved = localStorage.getItem("eb-persona");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setPersonaState({ ...DEFAULT_PERSONA, ...JSON.parse(saved) });
    } catch {}
  }, []);

  const setPersona = (patch: Partial<Persona>) =>
    setPersonaState((p) => {
      const next = { ...p, ...patch };
      localStorage.setItem("eb-persona", JSON.stringify(next));
      return next;
    });

  const lastListener = [...turns].reverse().find((t): t is Extract<Turn, { role: "listener" }> => t.role === "listener");
  const lastUser = [...turns].reverse().find((t): t is Extract<Turn, { role: "user" }> => t.role === "user");
  const comprehension = live?.meta?.u ?? lastListener?.meta?.u ?? null;
  const asking = !!live && !live.done;
  const typing = !!draft.trim() && !asking;
  const mode: OrbMode = dict.listening || typing ? "listening" : asking || finishing || dict.transcribing ? "asking" : "idle";

  useEffect(() => {
    if (!dict.listening && !typing) {
      orbLevel.current = 0;
      return;
    }
    let raf = 0;
    const tick = () => {
      typingPulse.current *= 0.9;
      orbLevel.current = Math.max(dict.listening ? dict.level.current : 0, typingPulse.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dict.listening, dict.level, typing]);

  const save = useCallback(
    async (allTurns: Turn[], extra: { summary?: Summary } = {}) => {
      if (!config?.user || !allTurns.length) return null;
      sessionId.current ||= uid();
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId.current, title: extra.summary?.title ?? persona.topic ?? null, persona, turns: allTurns, ...extra }),
      }).catch(() => null);
      return res?.ok ? ((await res.json()) as { saved: boolean }) : null;
    },
    [config?.user, persona],
  );

  const commit = useCallback(
    (raw: string, durationMs: number | null, voice: boolean) => {
      const text = raw.trim();
      if (!text || asking || cooling) return;
      setNotice(null);
      stopSpeaking();
      const metrics = analyze(text, durationMs, targetGrade(persona));
      const userTurn: Turn = { id: uid(), role: "user", text, metrics, voice };
      const history = [...turns, userTurn];
      setTurns(history);

      const key = genKey(turns.length, persona, text);
      let g: Generation;
      if (spec.current && spec.current.key === key && !spec.current.state.error) {
        g = spec.current;
        // Pre-generated while the user talked: count it now that it's actually used.
        fetch("/api/usage", { method: "POST" })
          .then(async (r) => {
            const j = await r.json().catch(() => ({}));
            if (r.status === 429) {
              if (j.code === "daily_limit") setNotice("limit");
              else setCoolSecs(Math.min(120, Math.max(1, Math.ceil(Number(r.headers.get("Retry-After")) || 5))));
              return;
            }
            if (j.usage) setUsage(j.usage);
          })
          .catch(() => {});
      } else {
        spec.current?.abort();
        g = new Generation(key, { persona, messages: toMessages(history) });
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
          setNotice(s.limited ? "limit" : s.error);
          setTurns(turns);
          setDraft(text);
          return;
        }
        const meta: Meta | null = s.meta;
        const listenerTurn: Turn = { id: uid(), role: "listener", text: s.question, meta };
        const next: Turn[] = [
          ...history.map((t) =>
            t.id === userTurn.id && t.role === "user" && meta?.j.length
              ? { ...t, metrics: { ...t.metrics, jargon: mergeTerms(t.metrics.jargon, meta.j, t.text) } }
              : t,
          ),
          listenerTurn,
        ];
        setTurns(next);
        save(next);
        if (settings.speak) speak(s.question, isChild(persona) ? { pitch: 1.35, rate: 0.95 } : { pitch: 1, rate: 1 });
      });
    },
    [asking, cooling, persona, turns, save, settings.speak],
  );

  // Pre-generate the next question from what's been said so far whenever the speaker pauses.
  const liveText = `${dict.finalText} ${dict.interim}`.trim();
  useEffect(() => {
    if (!dict.listening || asking || words(liveText).length < 6) return;
    const t = setTimeout(() => {
      const key = genKey(turns.length, persona, liveText);
      if (spec.current?.key === key) return;
      spec.current?.abort();
      const messages = [...toMessages(turns), { role: "user" as const, content: liveText }];
      spec.current = new Generation(key, { persona, messages, speculative: true });
    }, 700);
    return () => clearTimeout(t);
  }, [liveText, dict.listening, asking, turns, persona]);

  const toggleMic = useCallback(async () => {
    if (dict.listening) {
      setFinishing(true);
      const u = await dict.stop();
      setFinishing(false);
      if (u.text) commit(u.text, u.durationMs, true);
      else setNotice(pickLine(tierFor(persona), "noSpeech"));
    } else {
      stopSpeaking();
      setNotice(null);
      dict.start();
    }
  }, [dict, commit, persona]);

  const sendDraft = useCallback(() => {
    if (!draft.trim() || asking || cooling) return;
    haptic("tap");
    commit(draft, null, false);
    setDraft("");
  }, [draft, asking, cooling, commit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable]") || summaryOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/" && !dict.listening) {
        e.preventDefault();
        composerRef.current?.focus();
        return;
      }
      if (e.code !== "Space" || el.closest("button")) return;
      e.preventDefault();
      if (dict.engine !== "none" && !asking && (!cooling || dict.listening)) toggleMic();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleMic, dict.engine, dict.listening, asking, cooling, summaryOpen]);

  /** Takes back the last exchange and puts the words back in the composer for another go. */
  function undoLast() {
    const i = turns.findLastIndex((t) => t.role === "user");
    if (i < 0 || asking) return;
    const userTurn = turns[i] as Extract<Turn, { role: "user" }>;
    spec.current?.abort();
    spec.current = null;
    stopSpeaking();
    setTurns(turns.slice(0, i));
    setDraft(userTurn.text);
    setNotice(null);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  async function endSession() {
    if (dict.listening) await dict.stop();
    setSummaryOpen(true);
    setSummary(null);
    setSummaryError(null);
    setSaveState(null);
    try {
      const res = await fetch("/api/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona, messages: toMessages(turns).map((m) => ({ ...m, content: m.content.replace(/^\{.*\}\n/, "") })) }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't summarize");
      setSummary(j);
      if (!config?.auth) setSaveState("unavailable");
      else if (!config.user) setSaveState("signed-out");
      else {
        setSaveState("saving");
        const r = await save(turns, { summary: j });
        setSaveState(r?.saved ? "saved" : null);
      }
    } catch (e) {
      setSummaryError((e as Error).message);
    }
  }

  function newSession() {
    spec.current?.abort();
    active.current?.abort();
    active.current = null;
    stopSpeaking();
    setTurns([]);
    setLive(null);
    setNotice(null);
    setSummaryOpen(false);
    setSessionNo((n) => n + 1);
    sessionId.current = "";
  }

  const stats: SessionStats = (() => {
    const ms = turns.flatMap((t) => (t.role === "user" ? [t.metrics] : []));
    const voiced = ms.filter((m) => m.wpm !== null);
    return {
      turns: ms.length,
      words: ms.reduce((s, m) => s + m.wordCount, 0),
      avgWpm: voiced.length ? Math.round(voiced.reduce((s, m) => s + m.wpm!, 0) / voiced.length) : null,
      fillers: ms.reduce((s, m) => s + m.fillers, 0),
      comprehension: turns.flatMap((t) => (t.role === "listener" && t.meta?.u != null ? [t.meta.u] : [])),
    };
  })();

  const question = live?.question || (asking ? "" : lastListener?.text ?? "");
  const remaining = usage ? usage.limit - usage.used : null;
  const micUnavailable = dict.engine === "none";

  // Age-tiered copy (src/content/messages): each line holds still until its context or refresh key changes.
  const sel = tierFor(persona);
  const topic = persona.topic.trim() || undefined;
  const name = personaName(persona);
  const listenerLabel = `${/^(8|adult)/i.test(name) ? "an" : "a"} ${name.toLowerCase()}`;
  const startLine = useLine(sel, persona.mode === "quiz" ? "quizStart" : "startHint", { topic }, sessionNo);
  const nextLine = useLine(sel, "nextHint", {}, turns.length);
  const stopLine = useLine(sel, "stopHint", {}, turns.length);
  const transcribingLine = useLine(sel, "transcribing", {}, turns.length);
  const listeningLine = useLine(sel, "listening", { topic }, turns.length);
  const thinkingLine = useLine(sel, "thinking", {}, turns.length);
  const micLine = useLine(sel, "micUnavailable");
  const titleLine = useLine(sel, "emptyTitle", {}, sessionNo);
  const bodyLine = useLine(sel, "emptyBody", { listener: listenerLabel, topic }, sessionNo);
  const capLine = useLine(sel, config?.auth && !config.user ? "capReachedSignIn" : "capReached", {}, notice === "limit");
  const capNearLine = useLine(sel, remaining === 1 ? "capLast" : "capNear", { n: remaining ?? undefined });
  const summaryLoadingLine = useLine(sel, "summaryLoading", {}, summaryOpen);

  let hint: React.ReactNode;
  if (dict.listening) hint = stopLine;
  else if (dict.transcribing) hint = transcribingLine;
  else if (asking || finishing) hint = "";
  else if (cooling) hint = `Slow down a sec · ready in ${coolSecs}s`;
  else if (typing)
    hint = (
      <>
        <span className="pointer-coarse:hidden">Return to send · Shift+Return for a new line</span>
        <span className="hidden pointer-coarse:inline">Tap the orb or Send to send</span>
      </>
    );
  else if (micUnavailable) hint = micLine;
  else
    hint = (
      <>
        {turns.length ? nextLine : startLine}
        <span className="hidden pointer-fine:inline">
          {" · "}
          <kbd className="font-sans">Space</kbd> to talk · <kbd className="font-sans">/</kbd> to type
        </span>
      </>
    );

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#fbfbfd] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-zinc-900 transition-colors dark:bg-black dark:text-zinc-100">
      {/* Equal side columns keep the persona chip on the true centre line; on phones the actions split two and two. */}
      <header className="relative z-20 grid grid-cols-[6.5rem_minmax(0,1fr)_6.5rem] items-center gap-1 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-2 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center justify-self-start">
          <div className="brand hidden items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight sm:flex" style={brandTint(mode, comprehension)}>
            <span className="brand-mark" aria-hidden />
            Pedagogue
          </div>
          <IconButton label="Transcript" onClick={() => setTranscriptOpen(true)} className="sm:hidden">
            <TranscriptIcon className="size-5" />
          </IconButton>
          {turns.length > 0 && (
            <button onClick={endSession} className="press min-h-11 rounded-full px-2 text-sm font-medium text-[var(--accent)] sm:hidden">
              Finish
            </button>
          )}
        </div>

        <div className="relative min-w-0 max-w-full justify-self-center">
          <button
            data-popover-trigger
            onClick={() => setPanel(panel === "persona" ? null : "persona")}
            className="press flex min-h-11 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full bg-black/[0.04] px-3.5 text-sm hover:bg-black/[0.07] sm:min-h-0 touch:min-h-11 sm:px-3.5 sm:py-1.5 dark:bg-white/[0.08] dark:hover:bg-white/[0.12]"
          >
            <span className="hidden text-zinc-500 sm:inline">Talking to</span>
            <span className="truncate font-medium">{personaName(persona)}</span>
            {persona.mode === "quiz" && <span className="shrink-0 rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-semibold uppercase text-white">Quiz</span>}
            <ChevronIcon className="size-3.5 shrink-0 text-zinc-400" />
          </button>
          <Popover open={panel === "persona"} onClose={() => setPanel(null)} className="left-1/2 -translate-x-1/2">
            <PersonaControls persona={persona} setPersona={setPersona} />
          </Popover>
        </div>

        <div className="flex items-center gap-0.5 justify-self-end sm:gap-1">
          {turns.length > 0 && (
            <button onClick={endSession} className="press hidden min-h-11 rounded-full px-3 text-sm font-medium sm:mr-1 sm:block sm:min-h-0 touch:min-h-11 sm:py-1.5 text-[var(--accent)] hover:bg-black/[0.04] dark:hover:bg-white/[0.08]">
              Finish
            </button>
          )}
          <IconButton label="Transcript" onClick={() => setTranscriptOpen(true)} className="max-sm:hidden">
            <TranscriptIcon className="size-5" />
          </IconButton>
          <div className="relative">
            <IconButton label="Settings" onClick={() => setPanel(panel === "settings" ? null : "settings")}>
              <SettingsIcon className="size-5" />
            </IconButton>
            <Popover open={panel === "settings"} onClose={() => setPanel(null)} className="right-0" origin="top right">
              <SettingsControls settings={settings} update={updateSettings} config={config} engine={dict.engine} />
            </Popover>
          </div>
          <div className="relative">
            <IconButton label="Account" onClick={() => setPanel(panel === "account" ? null : "account")}>
              {config?.user?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={config.user.image} alt="" className="size-6 rounded-full" />
              ) : (
                <UserIcon className="size-5" />
              )}
            </IconButton>
            <Popover open={panel === "account"} onClose={() => setPanel(null)} className="right-0" origin="top right">
              <AccountControls config={config} />
            </Popover>
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center justify-center-safe overflow-y-auto px-6 short:flex-row short:gap-10">
        <div className="orb-slot">
          <Orb
            mode={mode}
            comprehension={comprehension}
            level={orbLevel}
            onClick={typing && !dict.listening ? sendDraft : toggleMic}
            disabled={(micUnavailable && !typing) || asking || finishing || dict.transcribing || (cooling && !dict.listening)}
            label={dict.listening ? "Stop and send" : typing ? "Send" : "Start talking"}
          />
        </div>

        {/*
          Middle stage rule: one primary plane under the orb (idle / listening / thinking / question).
          Meta is quiet secondary. Composer collapses when unavailable. Errors sit in a toast below.
        */}
        <div className="stage">
          <div className="stage-primary" aria-live="polite">
            {dict.listening ? (
              settings.liveTranscript && liveText ? (
                <p className="line-clamp-3 text-lg leading-relaxed text-zinc-400 dark:text-zinc-500">
                  {dict.finalText} <span className="opacity-60">{dict.interim}</span>
                </p>
              ) : (
                <p className="text-lg text-zinc-400">{listeningLine}</p>
              )
            ) : finishing || (asking && !question) ? (
              <Thinking label={finishing ? transcribingLine : thinkingLine} utterance={finishing ? dict.finalText : lastUser?.text} />
            ) : question ? (
              <h1 className="text-balance text-[1.6rem] font-semibold leading-snug tracking-tight sm:text-4xl short:text-2xl">{question}</h1>
            ) : asking ? null : turns.length === 0 ? (
              <>
                <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl short:text-2xl">{titleLine}</h1>
                <p className="mt-2 max-w-md text-balance text-zinc-500">{bodyLine}</p>
              </>
            ) : null}
          </div>

          {!dict.listening && !asking && !finishing && lastUser && (
            <div className="stage-meta flex flex-col items-center gap-1">
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <MetricsLine m={lastUser.metrics} voice={lastUser.voice} />
                <button
                  onClick={undoLast}
                  className="-my-2 min-h-8 rounded-full px-2 text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline touch:min-h-11 dark:hover:text-zinc-200"
                >
                  Undo
                </button>
              </div>
              {(lastUser.metrics.jargon.length > 0 || lastListener?.meta?.g) && (
                <p className="line-clamp-1 max-w-md text-[11px] text-zinc-400/90 dark:text-zinc-500">
                  {lastUser.metrics.jargon.length > 0 && <>Unclear: {lastUser.metrics.jargon.slice(0, 3).join(", ")}</>}
                  {lastUser.metrics.jargon.length > 0 && lastListener?.meta?.g ? " · " : null}
                  {lastListener?.meta?.g ? <>Gap: {lastListener.meta.g}</> : null}
                </p>
              )}
            </div>
          )}

          {!dict.listening && !finishing && !(asking && !question) && (
            <div className="stage-input">
              <Composer
                value={draft}
                onChange={setDraft}
                onSubmit={sendDraft}
                onKeystroke={() => (typingPulse.current = Math.min(0.6, typingPulse.current + 0.3))}
                disabled={asking || cooling}
                inputRef={composerRef}
              />
            </div>
          )}

          {!(notice || dict.error) && !asking && !finishing && <p className="stage-hint">{hint}</p>}

          {(notice || dict.error) && (
            <p className="stage-toast" role="status">
              {notice === "limit" ? (
                capLine
              ) : (
                notice ?? dict.error
              )}
            </p>
          )}
        </div>
      </main>

      <footer className="relative z-10 flex flex-col items-center gap-1 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2 sm:pb-5">
        {remaining !== null && remaining <= Math.max(3, Math.round((usage?.limit ?? 0) * 0.2)) && remaining > 0 && (
          <p className="text-xs text-zinc-400">{capNearLine}</p>
        )}
        <Link href="/privacy" className="inline-flex min-h-11 items-center px-3 text-[11px] text-zinc-400 hover:text-zinc-600 sm:min-h-0 sm:py-1 touch:min-h-11 dark:hover:text-zinc-300">
          Privacy
        </Link>
      </footer>

      <Sheet open={transcriptOpen} onClose={() => setTranscriptOpen(false)} title="Transcript">
        <TranscriptList turns={turns} persona={persona} />
      </Sheet>

      <Sheet
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        title={summary?.title ?? "Session summary"}
        side="center"
        footer={
          <>
            <button onClick={() => setSummaryOpen(false)} className="press min-h-11 rounded-full px-4 text-sm hover:bg-black/5 sm:min-h-9 touch:min-h-11 dark:hover:bg-white/10">
              Keep explaining
            </button>
            <button onClick={newSession} className="press min-h-11 rounded-full bg-[var(--accent)] px-4 text-sm font-medium text-white sm:min-h-9 touch:min-h-11">
              New session
            </button>
          </>
        }
      >
        <SummaryBody summary={summary} stats={stats} error={summaryError} saveState={saveState} loadingLabel={summaryLoadingLine} />
      </Sheet>
    </div>
  );
}

/** Tints the header mark with the orb's current state colour; neutral glass when idle. */
function brandTint(mode: OrbMode, comprehension: number | null): React.CSSProperties | undefined {
  const tint =
    mode === "listening" ? "hsl(142 70% 48%)" : mode === "asking" ? "hsl(28 96% 56%)" : comprehension !== null ? comprehensionColor(comprehension) : null;
  return tint ? ({ "--mark-tint": tint } as React.CSSProperties) : undefined;
}

function IconButton({ label, onClick, children, className = "" }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      data-popover-trigger
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`${className} grid size-11 place-items-center rounded-full text-zinc-500 sm:size-9 touch:size-11 press hover:bg-black/[0.05] hover:text-zinc-800 dark:hover:bg-white/[0.08] dark:hover:text-zinc-200`}
    >
      {children}
    </button>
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
