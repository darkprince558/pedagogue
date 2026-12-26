/**
 * Study plans. A plan isn't stored on its own: it is the topics in the notebook that share an exam. First
 * explanations are spread over the first half of the time left, so each one has room to come back a few times
 * before the day, and reviews follow the notebook's usual spacing.
 */
import { DAY_MS, nextDue, nextStage, type Concept } from "./notebook";

export type Plan = {
  exam: string;
  /** Noon UTC on the day of the exam. */
  at: number;
  concepts: Concept[];
};
export type PlanDay = { at: number; first: Concept[]; again: Concept[] };

/** Midnight where the student is, `days` from now. */
export function startOfDay(t: number, days = 0): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Exam dates are stored as noon UTC on that date; this is midnight on the same date locally. */
export function examMidnight(at: number): number {
  const d = new Date(at);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
}
export const examNoon = (isoDate: string) => Date.parse(`${isoDate}T12:00:00Z`);

/** Whole days from today to the exam: 1 means it's tomorrow. */
export const daysLeft = (at: number, now: number) => Math.round((examMidnight(at) - startOfDay(now)) / DAY_MS);

/** How many days the first explanations are spread over. */
export const learningDays = (at: number, now: number) => Math.max(1, Math.ceil(daysLeft(at, now) / 2));

/** Gives every topic that hasn't been explained yet a day to do it, in the order given. */
export function spread(concepts: Concept[], at: number, now: number): Concept[] {
  const fresh = concepts.filter((c) => !c.attempts.length);
  const days = learningDays(at, now);
  const day = new Map(fresh.map((c, i) => [c.id, Math.floor((i * days) / fresh.length)]));
  return concepts.map((c, i) => {
    const d = day.get(c.id);
    // A millisecond apart, so a day's topics keep the order of the course.
    return d === undefined ? c : { ...c, dueAt: d === 0 ? now : startOfDay(now, d) + i, updatedAt: now };
  });
}

/** Puts topics into a plan. Ones that have been explained before keep their place on the ladder. */
export function planFor(concepts: Concept[], exam: string, at: number, now: number): Concept[] {
  const joined = concepts.map((c) => {
    const last = c.attempts.at(-1)?.at;
    return { ...c, exam, needBy: at, updatedAt: now, ...(last !== undefined && { dueAt: nextDue(c.stage, last, at) }) };
  });
  return spread(joined, at, now);
}

/** Every plan with topics in it, soonest exam first. */
export function plansIn(concepts: Concept[]): Plan[] {
  const plans = new Map<string, Plan>();
  for (const c of concepts) {
    if (!c.exam || !c.needBy) continue;
    const key = `${examMidnight(c.needBy)}|${c.exam.toLowerCase()}`;
    const plan = plans.get(key) ?? { exam: c.exam, at: c.needBy, concepts: [] };
    plan.concepts.push(c);
    plans.set(key, plan);
  }
  for (const p of plans.values()) p.concepts.sort((a, b) => a.dueAt - b.dueAt);
  return [...plans.values()].sort((a, b) => a.at - b.at);
}

/** What each day up to the exam asks for, if every explanation goes well. */
export function agenda(plan: Pick<Plan, "at" | "concepts">, now: number): PlanDay[] {
  const left = daysLeft(plan.at, now);
  const days: PlanDay[] = Array.from({ length: Math.max(0, left) }, (_, i) => ({ at: startOfDay(now, i), first: [], again: [] }));
  const index = (t: number) => Math.max(0, Math.round((startOfDay(t) - startOfDay(now)) / DAY_MS));
  for (const c of plan.concepts) {
    let { stage } = c;
    let explained = c.attempts.length;
    let t = Math.max(c.dueAt, now);
    for (let i = index(t); i < left; i = index(t)) {
      days[i][explained ? "again" : "first"].push(c);
      // The first explanation always comes back the next day; see recordAttempt.
      stage = explained ? nextStage(stage, 100) : 0;
      explained++;
      t = nextDue(stage, t, plan.at);
      if (index(t) <= i) t = startOfDay(now, i + 1);
    }
  }
  return days;
}

export const load = (d: PlanDay) => d.first.length + d.again.length;

/** Topics whose day to be explained for the first time has gone by. */
export const behind = (plan: Plan, now: number) => plan.concepts.filter((c) => !c.attempts.length && c.dueAt < startOfDay(now)).length;

const esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const icsDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};
/** Calendar files allow 75 bytes to a line; longer ones carry on after a line break and a space. */
function fold(line: string): string {
  const out: string[] = [];
  let row = "";
  let bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 73) {
      out.push(row);
      row = "";
      bytes = 0;
    }
    row += ch;
    bytes += n;
  }
  return [...out, row].join("\r\n ");
}

/** The plan as all-day events for any calendar app. */
export function toCalendar(plan: Plan, now: number, link: string): string {
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d+/g, "");
  const uid = `${icsDate(examMidnight(plan.at))}-${encodeURIComponent(plan.exam.toLowerCase())}`;
  const event = (id: string, day: number, title: string, text: string) => [
    "BEGIN:VEVENT",
    `UID:${id}-${uid}@pedagogue`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${icsDate(day)}`,
    `DTEND;VALUE=DATE:${icsDate(startOfDay(day, 1))}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(text)}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ];
  const days = agenda(plan, now).filter(load);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pedagogue//Study plan//EN",
    ...days.flatMap((d) => {
      const names = (label: string, cs: Concept[]) => (cs.length ? [`${label}: ${cs.map((c) => c.title).join(", ")}`] : []);
      const n = load(d);
      return event(icsDate(d.at), d.at, `Explain ${n} thing${n > 1 ? "s" : ""} for ${plan.exam}`, [...names("First time", d.first), ...names("Again", d.again), link].join("\n"));
    }),
    ...event("exam", examMidnight(plan.at), plan.exam, "Good luck."),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
