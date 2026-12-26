"use client";

import { useState } from "react";
import type { Topic } from "@/content/topics/types";
import Listener from "../Listener";
import MathText from "../MathText";

const WHO = [
  { id: "kid", name: "Eight-year-old", tier: "middle", bg: "#ffd23f", informal: 100, line: "You can't hide behind jargon with this one." },
  { id: "teen", name: "Teenager", tier: "high", bg: "#ff9f7a", informal: 40, line: "You have to get to the point, and it had better matter." },
  { id: "adult", name: "Adult", tier: "adult", bg: "#9fd3ae", informal: 0, line: "You have to say how you know." },
] as const;

/** The same idea, asked about by three different people. */
export default function Ages({ topic }: { topic: Topic }) {
  const [i, setI] = useState(0);
  const w = WHO[i];
  const questions = [topic.hook[w.id], ...topic.keyPoints.slice(0, 2).map((k) => k.ask[w.id])];
  return (
    <div className="text-[#1b2330] transition-colors duration-500" style={{ backgroundColor: w.bg }}>
      <div className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
        <h2 className="max-w-2xl text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">One idea. Different person, different questions.</h2>
        <fieldset className="mt-6 flex flex-wrap gap-2">
          <legend className="sr-only">Listener</legend>
          {WHO.map((x, k) => (
            <label key={x.id} className="cursor-pointer">
              <input type="radio" name="who" className="peer sr-only" checked={k === i} onChange={() => setI(k)} />
              <span className="press grid min-h-11 place-items-center rounded-full border-2 border-[#1b2330] px-5 text-lg font-semibold peer-checked:bg-[#1b2330] peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1b2330]">{x.name}</span>
            </label>
          ))}
        </fieldset>
        <div className="mt-8 grid items-end gap-6 md:grid-cols-[1fr_20rem]">
          <div className="pb-8 md:pb-16">
            <ul key={w.id} className="grid gap-5" aria-live="polite">
              {questions.map((q, k) => (
                <li key={q} className={`voice pop-in ${k === 0 ? "text-4xl sm:text-5xl" : "text-2xl opacity-80 sm:text-3xl"}`} style={{ ["--informal" as string]: w.informal, animationDelay: `${k * 90}ms` }}>
                  <MathText>{q}</MathText>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-lg font-semibold">{w.line}</p>
          </div>
          <Listener tier={w.tier} mood="partly" className="ls-plain mx-auto -mb-2 w-60 md:w-full" />
        </div>
      </div>
    </div>
  );
}
