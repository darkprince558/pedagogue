"use client";

import { useEffect, useRef, useState } from "react";
import { download } from "@/lib/download";
import { DAY_MS, isDue, openEnds, parseNotebook, setNeedBy, toggleLooseEnd, type Concept } from "@/lib/notebook";
import { plansIn } from "@/lib/plan";
import type { AppConfig } from "@/lib/types";
import { useNotebook } from "@/lib/use-notebook";
import Listener from "../Listener";
import MathText from "../MathText";
import { EndItem, inDays } from "../studio/WrapUp";
import { ChevronIcon } from "../icons";
import { Button, ButtonLink } from "../ui";
import PlanCard from "./PlanCard";

export default function Notebook() {
  const [user, setUser] = useState<AppConfig["user"]>(null);
  // Null until mounted: the notebook is in the browser, so the server can't know what's in it.
  const [now, setNow] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const { concepts, save, saveAll, restore, remove } = useNotebook(!!user);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: AppConfig) => setUser(c.user))
      .catch(() => {});
  }, []);
  if (now === null) return <div className="min-h-96" />;

  const due = concepts.filter((c) => isDue(c, now));
  const later = concepts.filter((c) => !isDue(c, now)).sort((a, b) => a.dueAt - b.dueAt);

  if (!concepts.length)
    return (
      <div className="flex flex-col items-center py-10 text-center">
        <Listener tier="middle" mood="idle" className="w-48" />
        <p className="mt-4 max-w-md text-xl">Nothing here yet. Explain one thing, and it&apos;ll come back here when it&apos;s time to try it again.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/app" kind="solid">
            Explain something
          </ButtonLink>
          <ButtonLink href="/plan">Plan for an exam</ButtonLink>
        </div>
        <div className="mt-6">
          <Restore onRestore={restore} />
        </div>
      </div>
    );

  const plans = plansIn(concepts);
  const row = (c: Concept) => <Row key={c.id} c={c} now={now} onSave={save} onRemove={remove} />;
  return (
    <>
      {plans.length > 0 && (
        <div className="mb-12 grid grid-cols-[minmax(0,1fr)] gap-4">
          {plans.map((p) => (
            <PlanCard key={`${p.exam}|${p.at}`} plan={p} now={now} onSave={saveAll} onRemove={(ids) => ids.forEach(remove)} />
          ))}
        </div>
      )}
      <section>
        <h2 className="text-2xl font-bold">Today</h2>
        {due.length ? <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">{due.map(row)}</ul> : <p className="mt-2 text-lg text-soft">You&apos;re clear. {later[0] && <>Next up is {later[0].title}, {inDays(later[0].dueAt, now)}.</>}</p>}
      </section>
      {later.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-bold">Later</h2>
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">{(all ? later : later.slice(0, 5)).map(row)}</ul>
          {later.length > 5 && (
            <Button kind="plain" className="mt-2" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `Show all ${later.length}`}
            </Button>
          )}
        </section>
      )}
      <div className="mt-12 flex flex-wrap items-center gap-3">
        <ButtonLink href="/app" kind="solid">
          Explain something new
        </ButtonLink>
        <ButtonLink href="/plan">Plan for an exam</ButtonLink>
        <Button kind="plain" onClick={() => download("pedagogue-notebook.json", "application/json", JSON.stringify(concepts, null, 2))}>
          Download my notebook
        </Button>
        <Restore onRestore={restore} />
      </div>
    </>
  );
}

/** Brings back a notebook saved with "Download my notebook", say from another computer. */
function Restore({ onRestore }: { onRestore: (cs: Concept[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState("");
  return (
    <span className="flex flex-wrap items-center">
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Choose a downloaded notebook"
        tabIndex={-1}
        className="sr-only"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const found = parseNotebook(await file.text());
          if (found?.length) onRestore(found);
          setSaid(found?.length ? `Brought in ${found.length} topic${found.length > 1 ? "s" : ""}.` : "That isn't a notebook downloaded from here.");
        }}
      />
      <Button kind="plain" onClick={() => input.current?.click()}>
        Restore a download
      </Button>
      <span role="status" className="px-3 text-soft">
        {said}
      </span>
    </span>
  );
}

function Row({ c, now, onSave, onRemove }: { c: Concept; now: number; onSave: (c: Concept) => void; onRemove: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const due = isDue(c, now);
  const ends = openEnds(c);
  const last = c.attempts.at(-1);
  return (
    <li className={`rounded-3xl border-2 bg-card ${due ? "border-ink/80" : "border-rule"}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:px-6">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="truncate text-xl font-bold">{c.title}</h3>
          <p className="text-soft">
            {c.attempts.length ? (due ? "Ready now" : `Comes back ${inDays(c.dueAt, now)}`) : due ? "Not explained yet" : `First go ${inDays(c.dueAt, now)}`}
            {ends.length > 0 && `, ${ends.length} loose end${ends.length > 1 ? "s" : ""}`}
          </p>
        </div>
        <History c={c} />
        <div className="flex items-center gap-1">
          <ButtonLink href={`/app?concept=${encodeURIComponent(c.id)}`} kind={due ? "solid" : "line"}>
            {last ? "Explain again" : "Explain it"}
          </ButtonLink>
          <button type="button" aria-expanded={open} aria-label={`Details for ${c.title}`} onClick={() => setOpen((v) => !v)} className="press grid size-11 place-items-center rounded-full text-soft hover:bg-ink/5">
            <ChevronIcon className={`size-5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>
      {open && (
        <div className="pop-in border-t-2 border-dashed border-rule p-4 text-lg sm:px-6">
          {c.looseEnds.length > 0 && (
            <>
              <h4 className="font-bold">Loose ends</h4>
              <ul className="mb-4 mt-1">
                {[...ends, ...c.looseEnds.filter((e) => e.closedAt)].map((e) => (
                  <EndItem key={e.id} end={e} onToggle={() => onSave(toggleLooseEnd(c, e.id, Date.now()))} />
                ))}
              </ul>
            </>
          )}
          {last && (
            <details className="mb-4">
              <summary className="min-h-11 cursor-pointer py-2 font-bold">What you said last time</summary>
              <p className="whitespace-pre-line leading-relaxed">
                <MathText>{last.explanation}</MathText>
              </p>
            </details>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex flex-wrap items-center gap-2 text-soft">
              {c.exam ? "Give it its own date" : "Need it by"}
              <input
                type="date"
                min={new Date(now + DAY_MS).toISOString().slice(0, 10)}
                value={c.needBy ? new Date(c.needBy).toISOString().slice(0, 10) : ""}
                onChange={(e) => onSave(setNeedBy(c, e.target.value ? new Date(`${e.target.value}T12:00Z`).getTime() : null, Date.now()))}
                className="min-h-11 rounded-xl border-2 border-ink/60 bg-card px-3 text-base text-ink"
              />
            </label>
            {asking ? (
              <span className="flex items-center gap-1">
                Remove it for good?
                <Button kind="plain" className="text-red" onClick={() => onRemove(c.id)}>
                  Remove
                </Button>
                <Button kind="plain" onClick={() => setAsking(false)}>
                  Keep
                </Button>
              </span>
            ) : (
              <Button kind="plain" onClick={() => setAsking(true)}>
                Remove
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** How well the listener followed each time, oldest first. */
function History({ c }: { c: Concept }) {
  const pts = c.attempts.filter((a) => a.understood !== null).slice(-8);
  if (!pts.length) return null;
  const said = pts.map((a) => `${a.understood}%`).join(", ");
  return (
    <span role="img" aria-label={`How well the listener followed: ${said}`} title={said} className="flex h-9 items-end gap-1">
      {pts.map((a, i) => (
        <span key={a.id} className="flex h-full w-2.5 items-end overflow-hidden rounded-sm bg-pad">
          <span className={`w-full ${i === pts.length - 1 ? "bg-pen" : "bg-pen/40"}`} style={{ height: `${Math.max(8, a.understood!)}%` }} />
        </span>
      ))}
    </span>
  );
}
