"use client";

import Link from "next/link";
import { useId } from "react";
import { signIn, signOut } from "next-auth/react";
import { coachingTips } from "@/lib/metrics";
import { ADULT_INDEX, AGE_STOPS, EXPERTISE, ageLabel, targetGrade, type Persona } from "@/lib/persona";
import { ACCENTS, type Accent, type Look, type Settings } from "@/lib/settings";
import type { AppConfig, Turn } from "@/lib/types";
import MathText from "../MathText";
import { OWN_AI } from "../site/OwnAi";
import { Button, Toggle } from "../ui";

function Slider({ label, value, display, max, ends, onChange }: { label: string; value: number; display: string; max: number; ends: [string, string]; onChange: (v: number) => void }) {
  const id = `slider-${label.toLowerCase()}`;
  return (
    <div style={{ ["--p" as string]: value / max }}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="truncate font-bold" aria-hidden>
          {display}
        </output>
      </div>
      <input id={id} type="range" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={display} className="mt-1 block w-full" />
      <div className="flex justify-between text-sm text-soft" aria-hidden>
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}

export function PersonaSliders({ persona, setPersona }: { persona: Persona; setPersona: (p: Partial<Persona>) => void }) {
  return (
    <div className="flex flex-col gap-5">
      <Slider label="Age" value={persona.ageIndex} display={ageLabel(persona.ageIndex)} max={ADULT_INDEX} ends={[String(AGE_STOPS[0]), "Adult"]} onChange={(ageIndex) => setPersona({ ageIndex })} />
      <Slider label="Knows already" value={persona.expertise} display={EXPERTISE[persona.expertise].label} max={EXPERTISE.length - 1} ends={["Nothing", "Everything"]} onChange={(expertise) => setPersona({ expertise })} />
      <Toggle label="Let them get it wrong" hint="They repeat it back with mistakes, and you correct them." checked={persona.mode === "quiz"} onChange={(v) => setPersona({ mode: v ? "quiz" : "explain" })} />
    </div>
  );
}

const SPEECH: Record<string, string> = {
  deepgram: "Speech is turned into text by Deepgram.",
  webspeech: "Speech is turned into text by your browser.",
  whisper: "Speech is turned into text by Whisper.",
  none: "This browser can't take dictation. You can type instead.",
};

/** Character or orb. On the start screen, and in settings for changing it mid-conversation. */
export function LookPicker({ look, setLook, className = "" }: { look: Look; setLook: (l: Look) => void; className?: string }) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className="sr-only">How the listener looks</legend>
      <div className="grid grid-cols-2 gap-1 rounded-full bg-ink/8 p-1">
        {(["character", "orb"] as const).map((l) => (
          <label key={l} className="cursor-pointer">
            <input type="radio" name={name} className="peer sr-only" checked={look === l} onChange={() => setLook(l)} />
            <span className="grid min-h-10 place-items-center rounded-full px-4 capitalize text-soft peer-checked:bg-card peer-checked:font-bold peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-pen">{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsPanel({ settings, update, config, engine }: { settings: Settings; update: (p: Partial<Settings>) => void; config: AppConfig | null; engine: string }) {
  return (
    <div className="flex w-full flex-col gap-4 sm:w-80">
      <div>
        <div aria-hidden className="mb-2 font-bold">Listener</div>
        <LookPicker look={settings.look} setLook={(look) => update({ look })} />
      </div>
      <fieldset>
        <legend className="mb-2 font-bold">Paper</legend>
        <div className="grid grid-cols-3 gap-1 rounded-full bg-ink/8 p-1">
          {(["system", "light", "dark"] as const).map((t) => (
            <label key={t} className="cursor-pointer">
              <input type="radio" name="theme" className="peer sr-only" checked={settings.theme === t} onChange={() => update({ theme: t })} />
              <span className="grid min-h-10 place-items-center rounded-full capitalize text-soft peer-checked:bg-card peer-checked:font-bold peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-pen">{t === "system" ? "Auto" : t}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1 font-bold">Pen</legend>
        <div className="-mx-1.5 flex">
          {(Object.keys(ACCENTS) as Accent[]).map((a) => (
            <label key={a} className="grid size-11 cursor-pointer place-items-center" title={a}>
              <input type="radio" name="pen" aria-label={a} className="peer sr-only" checked={settings.accent === a} onChange={() => update({ accent: a })} />
              <span className="size-7 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-[3px] peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-pen" style={{ backgroundColor: ACCENTS[a], ["--tw-ring-color" as string]: ACCENTS[a] }} />
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <Toggle label="Show words as I talk" checked={settings.liveTranscript} onChange={(v) => update({ liveTranscript: v })} />
        <Toggle label="Read questions aloud" checked={settings.speak} onChange={(v) => update({ speak: v })} />
      </div>
      <div className="border-t-2 border-dashed border-rule pt-3">
        <Account config={config} />
      </div>
      <p>
        {config?.ownAi?.linked ? `Running on your ${OWN_AI[config.ownAi.linked]}. ` : ""}
        <Link href="/connect#own-ai" className="underline underline-offset-4">
          {config?.ownAi?.linked ? "Change" : "Use your own AI account"}
        </Link>
      </p>
      <p className="text-sm text-soft">
        {config && !config.llm && "No AI model is connected here, so the listener follows a script for the built-in topics. "}
        {SPEECH[engine]}{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          Privacy
        </Link>
      </p>
    </div>
  );
}

function Account({ config }: { config: AppConfig | null }) {
  if (!config?.auth) return <p className="text-soft">Your notebook is saved in this browser.</p>;
  if (!config.user)
    return (
      <>
        <p className="mb-3 text-soft">Your notebook is saved in this browser. Sign in to have it on every device.</p>
        <Button className="w-full" onClick={() => signIn("google", { redirectTo: "/app" })}>
          Sign in with Google
        </Button>
      </>
    );
  return (
    <div>
      <div className="font-bold">{config.user.name}</div>
      <div className="truncate text-sm text-soft">{config.user.email}</div>
      <div className="-mx-3 mt-1 flex flex-wrap">
        <Link href="/sessions" className="inline-flex min-h-11 items-center rounded-full px-3 text-soft hover:bg-ink/5 hover:text-ink">
          Past conversations
        </Link>
        <Button kind="plain" className="font-normal" onClick={() => signOut({ redirectTo: "/" })}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

export function highlight(text: string, terms: string[]) {
  if (!terms.length) return <MathText>{text}</MathText>;
  const escaped = [...terms].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp(`(${escaped.join("|")})`, "gi")).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="marker text-inherit" title="They may not know this word">
        {part}
      </mark>
    ) : (
      <MathText key={i}>{part}</MathText>
    ),
  );
}

export function TranscriptList({ turns, persona }: { turns: Turn[]; persona: Persona }) {
  const grade = targetGrade(persona);
  return (
    <ol className="flex flex-col gap-6">
      {turns.map((t) =>
        t.role === "listener" ? (
          <li key={t.id}>
            <p className="voice text-xl" style={{ ["--informal" as string]: 40 }}>
              <span className="sr-only">Listener: </span>
              <MathText>{t.text}</MathText>
            </p>
          </li>
        ) : (
          <li key={t.id} className="border-l-[3px] border-pen pl-4">
            <p className="whitespace-pre-line text-lg leading-relaxed">
              <span className="sr-only">You: </span>
              {highlight(t.text, t.text.includes("$") ? [] : t.metrics.jargon)}
            </p>
            {coachingTips(t.metrics, grade).map((tip) => (
              <p key={tip} className="mt-1 text-[15px] text-soft">
                {tip}
              </p>
            ))}
          </li>
        ),
      )}
    </ol>
  );
}
