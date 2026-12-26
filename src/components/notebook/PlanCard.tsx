"use client";

import { useState } from "react";
import { DAY_MS, type Concept } from "@/lib/notebook";
import { download } from "@/lib/download";
import { agenda, behind, daysLeft, examMidnight, examNoon, planFor, spread, startOfDay, toCalendar, type Plan } from "@/lib/plan";
import Days from "../plan/Days";
import { Button } from "../ui";

/** One exam: how far along you are, what each day holds, and ways to change it. */
export default function PlanCard({ plan, now, onSave, onRemove }: { plan: Plan; now: number; onSave: (cs: Concept[]) => void; onRemove: (ids: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  const [dropping, setDropping] = useState(false);
  const left = daysLeft(plan.at, now);
  const started = plan.concepts.filter((c) => c.attempts.length);
  const waiting = plan.concepts.filter((c) => !c.attempts.length);
  const late = behind(plan, now);
  const on = new Date(examMidnight(plan.at)).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const over = left <= 0;

  /** Topics that were explained stay in the notebook on their own; the rest go. */
  const drop = () => {
    onSave(started.map((c) => ({ ...c, exam: null, needBy: null, updatedAt: Date.now() })));
    onRemove(waiting.map((c) => c.id));
  };

  return (
    <article className="rounded-3xl bg-pad p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="min-w-0 break-words text-2xl font-bold">{plan.exam}</h2>
        <p className="text-lg">
          {left > 1 ? `${left} days left` : left === 1 ? "Tomorrow" : left === 0 ? "Today. Good luck." : "Done"}
          <span className="text-soft">, {on}</span>
        </p>
      </div>
      <p className="mt-1 text-soft">
        {started.length} of {plan.concepts.length} explained at least once
      </p>
      {!over && (
        <div className="mt-4">
          <Days days={agenda(plan, now)} />
        </div>
      )}
      {late > 0 && !over && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-56">
            {late === 1 ? "One topic has slipped past its day." : `${late} topics have slipped past their day.`} That&apos;s fine. Share them out over the time that&apos;s left?
          </p>
          <Button onClick={() => onSave(spread(plan.concepts, plan.at, Date.now()))}>Spread them out</Button>
        </div>
      )}
      <div className="-mx-3 mt-3 flex flex-wrap items-center">
        {!over && (
          <>
            <Button kind="plain" onClick={() => download("pedagogue-plan.ics", "text/calendar", toCalendar(plan, now, `${location.origin}/notebook`))}>
              Add to my calendar
            </Button>
            <Button kind="plain" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
              Change the date
            </Button>
          </>
        )}
        <Button kind="plain" aria-expanded={dropping} onClick={() => (over && !waiting.length ? drop() : setDropping((v) => !v))}>
          {over ? "Put this away" : "Drop this plan"}
        </Button>
      </div>
      {editing && (
        <label className="pop-in mt-2 flex flex-wrap items-center gap-2">
          It&apos;s on
          <input
            type="date"
            defaultValue={new Date(plan.at).toISOString().slice(0, 10)}
            min={new Date(startOfDay(now, 1) + DAY_MS / 2).toISOString().slice(0, 10)}
            onChange={(e) => {
              const at = e.target.value ? examNoon(e.target.value) : NaN;
              if (daysLeft(at, now) >= 1) onSave(planFor(plan.concepts, plan.exam, at, Date.now()));
            }}
            className="min-h-11 rounded-xl border-2 border-ink/60 bg-card px-3"
          />
        </label>
      )}
      {dropping && (
        <div className="pop-in mt-2 flex flex-wrap items-center gap-x-2">
          <p>
            {started.length > 0 && "What you've explained stays in your notebook. "}
            {waiting.length > 0 && `${waiting.length} topic${waiting.length > 1 ? "s" : ""} you haven't started will be removed.`}
          </p>
          <Button kind="plain" className="text-red" onClick={drop}>
            {over ? "Put it away" : "Drop it"}
          </Button>
          <Button kind="plain" onClick={() => setDropping(false)}>
            Keep
          </Button>
        </div>
      )}
    </article>
  );
}
