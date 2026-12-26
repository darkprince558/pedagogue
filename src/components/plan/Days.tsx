import { DAY_MS } from "@/lib/notebook";
import { load, type PlanDay } from "@/lib/plan";

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** How much each day until the exam asks for. A long run-up is drawn a week to a bar. */
export default function Days({ days }: { days: PlanDay[] }) {
  if (!days.length) return null;
  const step = days.length > 45 ? 7 : 1;
  const bars = Array.from({ length: Math.ceil(days.length / step) }, (_, i) => {
    const part = days.slice(i * step, (i + 1) * step);
    return { at: part[0].at, first: part.reduce((n, d) => n + d.first.length, 0), again: part.reduce((n, d) => n + d.again.length, 0) };
  });
  const top = Math.max(4, ...bars.map((b) => b.first + b.again));
  const busiest = days.reduce((a, b) => (load(b) > load(a) ? b : a));
  const last = days[days.length - 1].at;
  return (
    <figure style={{ maxWidth: `${bars.length * 3.25}rem` }}>
      <div role="img" aria-label={`${days.length} days. The busiest is ${day(busiest.at)}, with ${load(busiest)} explanations.`} className="flex h-24 items-end gap-[3px]">
        {bars.map((b) => (
          <span key={b.at} title={`${step > 1 ? "Week from " : ""}${day(b.at)}: ${b.first} new, ${b.again} again`} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5">
            {b.again > 0 && <span className="w-full rounded-sm bg-pen/35" style={{ height: `${(b.again / top) * 100}%` }} />}
            {b.first > 0 && <span className="w-full rounded-sm bg-pen" style={{ height: `${(b.first / top) * 100}%` }} />}
            <span className="h-0.5 w-full shrink-0 bg-rule" />
          </span>
        ))}
      </div>
      <figcaption className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-sm text-soft">
        <span>Today{step > 1 && ", a week to a bar"}</span>
        <span className="flex gap-4">
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded-sm bg-pen" /> First time
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded-sm bg-pen/35" /> Again
          </span>
        </span>
        <span>{day(last + DAY_MS / 2)}</span>
      </figcaption>
    </figure>
  );
}
