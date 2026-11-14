"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function getRecognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null;
}

// Gaps between recognition results longer than this count as pauses, not speaking time.
const MAX_GAP_MS = 2000;
const LEAD_IN_MS = 500;

export type Utterance = { text: string; durationMs: number | null };

export function useSpeechRecognition() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);

  const rec = useRef<Recognition | null>(null);
  const wantOn = useRef(false);
  const committed = useRef("");
  const sessionFinal = useRef("");
  const activeMs = useRef(0);
  const lastAt = useRef<number | null>(null);
  const resolveStop = useRef<((u: Utterance) => void) | null>(null);

  useEffect(() => {
    // Feature detection must run after hydration to avoid a server/client mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(!!getRecognitionCtor());
  }, []);

  const finish = useCallback(() => {
    const text = `${committed.current} ${sessionFinal.current}`.replace(/\s+/g, " ").trim();
    const durationMs = lastAt.current === null ? null : activeMs.current;
    setListening(false);
    setInterim("");
    resolveStop.current?.({ text, durationMs });
    resolveStop.current = null;
  }, []);

  const startSession = useCallback(() => {
    const run = () => {
      const Ctor = getRecognitionCtor();
      if (!Ctor) return;
      const r = new Ctor();
      r.continuous = true;
      r.interimResults = true;
      r.lang = navigator.language || "en-US";
      sessionFinal.current = "";

      r.onresult = (e) => {
        const now = performance.now();
        activeMs.current += lastAt.current === null ? LEAD_IN_MS : Math.min(now - lastAt.current, MAX_GAP_MS);
        lastAt.current = now;
        let fin = "";
        let tmp = "";
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) fin += res[0].transcript + " ";
          else tmp += res[0].transcript;
        }
        sessionFinal.current = fin;
        setFinalText(`${committed.current} ${fin}`.trim());
        setInterim(tmp);
      };
      r.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        setError(
          e.error === "not-allowed" ? "Microphone permission was denied." : `Speech recognition error: ${e.error}`,
        );
        wantOn.current = false;
      };
      r.onend = () => {
        // Chrome ends continuous sessions after silence; keep going until the user stops.
        committed.current = `${committed.current} ${sessionFinal.current}`.trim();
        sessionFinal.current = "";
        if (wantOn.current) {
          try {
            run();
            return;
          } catch {
            wantOn.current = false;
          }
        }
        finish();
      };
      rec.current = r;
      r.start();
    };
    run();
  }, [finish]);

  const start = useCallback(() => {
    if (wantOn.current) return;
    setError(null);
    committed.current = "";
    sessionFinal.current = "";
    activeMs.current = 0;
    lastAt.current = null;
    setFinalText("");
    setInterim("");
    wantOn.current = true;
    setListening(true);
    try {
      startSession();
    } catch {
      wantOn.current = false;
      setListening(false);
    }
  }, [startSession]);

  const stop = useCallback((): Promise<Utterance> => {
    wantOn.current = false;
    return new Promise((resolve) => {
      resolveStop.current = resolve;
      if (rec.current) rec.current.stop();
      else finish();
    });
  }, [finish]);

  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, finalText, interim, error, start, stop };
}

export function speak(text: string, opts: { pitch: number; rate: number }, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return onEnd?.();
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices().filter((v) => v.lang.startsWith("en"));
  u.voice =
    voices.find((v) => /Samantha|Google US English|Ava|Allison/.test(v.name)) ??
    voices.find((v) => v.default) ??
    voices[0] ??
    null;
  u.pitch = opts.pitch;
  u.rate = opts.rate;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  synth.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
