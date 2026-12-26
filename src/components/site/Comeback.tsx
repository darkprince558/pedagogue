"use client";

import { useState } from "react";
import { DAY_MS, INTERVAL_DAYS, nextDue } from "@/lib/notebook";

/** The real scheduler, run forward on a pretend topic that goes well each time. */
function plan(examIn: number): number[] {
  const days: number[] = [0];
  let t = 0;
  for (let i = 0; i < 12; i++) {
    t = nextDue(Math.min(i, INTERVAL_DAYS.length - 1), t * DAY_MS + 1, examIn * DAY_MS + 1) / DAY_MS;
    if (t >= examIn - 0.9) break;
    days.push(Math.round(t));
  }
  return [...new Set(days)];
}

export default function Comeback() {
  const [exam, setExam] = useState(21);
  const days = plan(exam);
  return (
    <div>
      <label htmlFor="exam" className="flex flex-wrap items-baseline justify-between gap-2 text-xl">
        <span>
          Exam in <strong>{exam} days</strong>
        </span>
        <span className="text-soft">{days.length} explanations</span>
      </label>
      <input id="exam" type="range" min={5} max={60} value={exam} onChange={(e) => setExam(Number(e.target.value))} style={{ ["--p" as string]: (exam - 5) / 55 }} className="mt-2 block w-full" />
      <div className="relative mt-8 h-24" aria-label={`Explain it on days ${days.join(", ")}, then the exam on day ${exam}`} role="img">
        <div className="absolute inset-x-0 top-5 h-[3px] rounded bg-ink/80" />
        {days.map((d) => (
          <span key={d} className="absolute top-0 -translate-x-1/2 text-center transition-[left] duration-300" style={{ left: `${2 + (d / exam) * 94}%` }}>
            <span className="mx-auto block h-11 w-[5px] rounded bg-pen" />
            <span className="mt-1 block text-sm text-soft">{d === 0 ? "Today" : d === 1 ? "" : d}</span>
          </span>
        ))}
        <span className="absolute right-0 top-0 text-right">
          <svg viewBox="0 0 24 24" className="ml-auto size-11 text-red" aria-hidden>
            <path d="M5 5 L19 19 M19 5 L5 19" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
          </svg>
          <span className="mt-1 block text-sm font-bold">Exam</span>
        </span>
      </div>
    </div>
  );
}
