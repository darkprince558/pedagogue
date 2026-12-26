"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Engine = "deepgram" | "webspeech" | "whisper" | "none";
export type Utterance = { text: string; durationMs: number | null };

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type DgWord = { start: number; end: number };

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null;
}

export function pickEngine(cfg: { deepgram: boolean; whisper: boolean }): Engine {
  const canRecord = typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices;
  if (cfg.deepgram && canRecord && "WebSocket" in window) return "deepgram";
  if (recognitionCtor()) return "webspeech";
  if (cfg.whisper && canRecord) return "whisper";
  return "none";
}

// Pauses longer than this between words count as thinking time, not speaking time.
const MAX_GAP_MS = 2000;

/** Speaking time from word timestamps (seconds), with long pauses capped. */
function speakingMs(words: DgWord[]): number | null {
  if (!words.length) return null;
  let total = (words[words.length - 1].end - words[words.length - 1].start) * 1000;
  for (let i = 0; i < words.length - 1; i++) total += Math.min((words[i + 1].start - words[i].start) * 1000, MAX_GAP_MS);
  return total;
}

/**
 * Microphone dictation with three interchangeable engines:
 * Deepgram (streaming over WebSocket), browser Web Speech (zero-key), and Whisper (record, then transcribe).
 * `level` is a ref (0..1) updated every frame for the listener, kept out of React state to avoid re-renders.
 */
export function useDictation(preferred: Engine) {
  const [engine, setEngine] = useState<Engine>(preferred);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const level = useRef(0);

  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const voicedMs = useRef(0);
  const finish = useRef<(() => Promise<Utterance>) | null>(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setEngine(preferred), [preferred]);

  const startLevel = useCallback((s: MediaStream) => {
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(s).connect(analyser);
    audioCtx.current = ctx;
    const buf = new Uint8Array(analyser.fftSize);
    let last = performance.now();
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      if (rms > 0.035) voicedMs.current += now - last;
      last = now;
      level.current = level.current * 0.75 + Math.min(1, rms * 5) * 0.25;
      raf.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  const releaseMic = useCallback(() => {
    cancelAnimationFrame(raf.current);
    level.current = 0;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const startWebSpeech = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) throw new Error("Speech recognition isn't supported in this browser.");
    let wantOn = true;
    let committed = "";
    let sessionFinal = "";
    let active = 0;
    let lastAt: number | null = null;
    let rec: Recognition;
    let resolveEnd: (() => void) | null = null;

    const run = () => {
      rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = navigator.language || "en-US";
      sessionFinal = "";
      rec.onresult = (e) => {
        const now = performance.now();
        active += lastAt === null ? 500 : Math.min(now - lastAt, MAX_GAP_MS);
        lastAt = now;
        let fin = "";
        let tmp = "";
        for (let i = 0; i < e.results.length; i++) {
          if (e.results[i].isFinal) fin += e.results[i][0].transcript + " ";
          else tmp += e.results[i][0].transcript;
        }
        sessionFinal = fin;
        setFinalText(`${committed} ${fin}`.trim());
        setInterim(tmp);
      };
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        setError(e.error === "not-allowed" ? "Microphone permission was denied." : `Speech recognition error: ${e.error}`);
        wantOn = false;
      };
      rec.onend = () => {
        // Chrome ends continuous sessions after silence; keep going until the user stops.
        committed = `${committed} ${sessionFinal}`.trim();
        sessionFinal = "";
        if (wantOn) {
          try {
            return run();
          } catch {
            wantOn = false;
          }
        }
        resolveEnd?.();
      };
      rec.start();
    };
    run();

    finish.current = () =>
      new Promise((resolve) => {
        wantOn = false;
        const done = () => resolve({ text: committed.replace(/\s+/g, " ").trim(), durationMs: lastAt === null ? null : active });
        resolveEnd = done;
        rec.stop();
        setTimeout(() => {
          committed = `${committed} ${sessionFinal}`.trim();
          done();
        }, 1500);
      });
  }, []);

  const startDeepgram = useCallback(async (s: MediaStream) => {
    const tok = await fetch("/api/stt/token", { method: "POST" }).then((r) => (r.ok ? r.json() : Promise.reject(r)));
    const params = new URLSearchParams({
      model: "nova-3",
      smart_format: "true",
      interim_results: "true",
      endpointing: "300",
      language: process.env.NEXT_PUBLIC_DEEPGRAM_LANGUAGE ?? "en",
    });
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ["bearer", tok.token]);
    const finals: string[] = [];
    const words: DgWord[] = [];
    let pending = "";
    let closed: () => void = () => {};
    const closedP = new Promise<void>((r) => (closed = r));

    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("Could not connect to Deepgram"));
      setTimeout(() => reject(new Error("Deepgram connection timed out")), 5000);
    });
    ws.onclose = () => closed();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string);
      if (msg.type !== "Results") return;
      const alt = msg.channel?.alternatives?.[0];
      if (!alt) return;
      if (msg.is_final) {
        if (alt.transcript) finals.push(alt.transcript);
        words.push(...(alt.words ?? []));
        pending = "";
        setFinalText(finals.join(" "));
        setInterim("");
      } else {
        pending = alt.transcript;
        setInterim(alt.transcript);
      }
    };

    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size && ws.readyState === WebSocket.OPEN) ws.send(e.data);
    };
    recorder.start(250);

    finish.current = async () => {
      if (recorder.state !== "inactive") {
        await new Promise<void>((r) => {
          recorder.onstop = () => r();
          recorder.stop();
        });
      }
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "CloseStream" }));
      await Promise.race([closedP, new Promise((r) => setTimeout(r, 2500))]);
      ws.close();
      const text = [...finals, pending].join(" ").replace(/\s+/g, " ").trim();
      return { text, durationMs: speakingMs(words) };
    };
  }, []);

  const startWhisper = useCallback((s: MediaStream) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(s);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.start(1000);
    finish.current = async () => {
      await new Promise<void>((r) => {
        recorder.onstop = () => r();
        recorder.stop();
      });
      setTranscribing(true);
      try {
        const form = new FormData();
        form.append("audio", new Blob(chunks, { type: recorder.mimeType }));
        const res = await fetch("/api/stt/whisper", { method: "POST", body: form });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "Transcription failed");
        return { text: String(j.text ?? "").trim(), durationMs: voicedMs.current || null };
      } finally {
        setTranscribing(false);
      }
    };
  }, []);

  const start = useCallback(async () => {
    if (listening || engine === "none") return;
    setError(null);
    setFinalText("");
    setInterim("");
    voicedMs.current = 0;
    setListening(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      startLevel(s);
      if (engine === "deepgram") {
        try {
          await startDeepgram(s);
        } catch (e) {
          console.warn("Deepgram unavailable, falling back", e);
          if (recognitionCtor()) {
            setEngine("webspeech");
            startWebSpeech();
          } else {
            setEngine("whisper");
            startWhisper(s);
          }
        }
      } else if (engine === "webspeech") startWebSpeech();
      else startWhisper(s);
    } catch (e) {
      const err = e as Error;
      // Web Speech can still work without the level meter if getUserMedia alone fails.
      if (engine === "webspeech" && err.name !== "NotAllowedError") {
        try {
          startWebSpeech();
          return;
        } catch {}
      }
      releaseMic();
      setListening(false);
      setError(err.name === "NotAllowedError" ? "Microphone permission was denied." : err.message || "Could not start the microphone.");
    }
  }, [engine, listening, releaseMic, startDeepgram, startLevel, startWebSpeech, startWhisper]);

  const stop = useCallback(async (): Promise<Utterance> => {
    const f = finish.current;
    finish.current = null;
    setListening(false);
    try {
      return f ? await f() : { text: "", durationMs: null };
    } catch (e) {
      setError((e as Error).message);
      return { text: "", durationMs: null };
    } finally {
      releaseMic();
      setInterim("");
    }
  }, [releaseMic]);

  useEffect(() => releaseMic, [releaseMic]);

  return { engine, listening, transcribing, finalText, interim, error, level, start, stop };
}

export function speak(text: string, opts: { pitch: number; rate: number }) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices().filter((v) => v.lang.startsWith("en"));
  u.voice = voices.find((v) => /Samantha|Google US English|Ava|Allison/.test(v.name)) ?? voices.find((v) => v.default) ?? voices[0] ?? null;
  u.pitch = opts.pitch;
  u.rate = opts.rate;
  synth.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
