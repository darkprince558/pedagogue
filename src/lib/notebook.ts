/**
 * The notebook: every idea you've explained, and when to explain it again. Pure and client-safe;
 * the same shapes are stored in the browser and, for signed-in users, on the server.
 */

export type LooseEnd = { id: string; text: string; createdAt: number; closedAt: number | null };

export type Attempt = {
  id: string;
  at: number;
  /** How well they thought they knew it before starting, 0-100. */
  predicted: number | null;
  /** How well the listener followed by the end, 0-100. */
  understood: number | null;
  words: number;
  /** Who they explained it to, e.g. "8-year-old". */
  listener: string;
  /** What they said, joined. */
  explanation: string;
};

export type Concept = {
  id: string;
  title: string;
  topicSlug: string | null;
  createdAt: number;
  updatedAt: number;
  dueAt: number;
  /** Index into INTERVAL_DAYS. */
  stage: number;
  /** When they need to know it (an exam, a talk). Reviews are fitted into the time that is left. */
  needBy?: number | null;
  /** The study plan it belongs to, by the name of the exam. Goes with `needBy`. */
  exam?: string | null;
  attempts: Attempt[];
  looseEnds: LooseEnd[];
};

/** Expanding gaps between explanations, in days. */
export const INTERVAL_DAYS = [1, 3, 7, 16, 35, 75] as const;
export const DAY_MS = 86_400_000;

const MAX_ATTEMPTS = 40;
const MAX_LOOSE_ENDS = 30;
const MAX_EXPLANATION = 6_000;

/** Followed well: wait longer. Followed partly: same gap again. Lost: back to tomorrow. */
export function nextStage(stage: number, understood: number | null): number {
  if (understood === null) return stage;
  if (understood >= 70) return Math.min(stage + 1, INTERVAL_DAYS.length - 1);
  return understood >= 40 ? stage : 0;
}

/** Reviews that went well before a topic counts as settled. */
const SETTLED = 3;

/**
 * When to explain it again. The best gap grows with how long you need to remember, so a deadline caps the
 * ladder at a share of the time left: about a third of it inside two weeks, less when it is further off
 * (after Cepeda et al., 2008). Once it has come back well three times, one or two more looks on the way to the
 * day are enough; packing everything into the last week would crowd out the topics that still need it.
 */
export function nextDue(stage: number, now: number, needBy?: number | null): number {
  const ladder = INTERVAL_DAYS[stage] * DAY_MS;
  const left = (needBy ?? 0) - now;
  if (left <= DAY_MS) return now + ladder;
  if (stage >= SETTLED) {
    const gap = Math.min(ladder, left * 0.6);
    // Too close to the day to be worth another round: leave it until after.
    return left - gap < 1.5 * DAY_MS ? now + left + ladder : now + gap;
  }
  const share = left <= 14 * DAY_MS ? 0.35 : left <= 60 * DAY_MS ? 0.25 : 0.15;
  return now + Math.min(ladder, Math.max(DAY_MS, left * share));
}

const sameDay = (a: number, b?: number | null) => !!b && Math.floor(a / DAY_MS) === Math.floor(b / DAY_MS);

export function setNeedBy(c: Concept, needBy: number | null, now: number): Concept {
  const last = c.attempts.at(-1)?.at;
  // A topic with a date of its own has left its study plan.
  const exam = needBy !== null && sameDay(needBy, c.needBy) ? c.exam : null;
  return { ...c, needBy, ...(c.exam && { exam }), updatedAt: now, dueAt: last === undefined ? c.dueAt : nextDue(c.stage, last, needBy) };
}

export function newConcept(id: string, title: string, topicSlug: string | null, now: number): Concept {
  return { id, title: title.slice(0, 200), topicSlug, createdAt: now, updatedAt: now, dueAt: now, stage: 0, attempts: [], looseEnds: [] };
}

export function recordAttempt(c: Concept, attempt: Attempt, newEnds: { id: string; text: string }[]): Concept {
  const first = c.attempts.length === 0;
  // The first explanation always comes back the next day, however well it went.
  // Going again the same day is practice, not a review: it can move the topic back but not further ahead.
  const sameDay = !first && attempt.at - c.attempts[c.attempts.length - 1].at < DAY_MS / 2;
  const next = nextStage(c.stage, attempt.understood);
  const stage = first ? 0 : sameDay ? Math.min(c.stage, next) : next;
  const seen = new Set(c.looseEnds.filter((e) => !e.closedAt).map((e) => e.text.toLowerCase()));
  const added = newEnds
    .filter((e) => e.text.trim() && !seen.has(e.text.trim().toLowerCase()))
    .map((e) => ({ id: e.id, text: e.text.trim().slice(0, 300), createdAt: attempt.at, closedAt: null }));
  return {
    ...c,
    stage,
    updatedAt: attempt.at,
    dueAt: nextDue(stage, attempt.at, c.needBy),
    attempts: [...c.attempts, { ...attempt, explanation: attempt.explanation.slice(0, MAX_EXPLANATION) }].slice(-MAX_ATTEMPTS),
    looseEnds: [...c.looseEnds, ...added].slice(-MAX_LOOSE_ENDS),
  };
}

export function toggleLooseEnd(c: Concept, endId: string, now: number): Concept {
  return { ...c, updatedAt: now, looseEnds: c.looseEnds.map((e) => (e.id === endId ? { ...e, closedAt: e.closedAt ? null : now } : e)) };
}

export const isDue = (c: Concept, now: number) => c.dueAt <= now;
export const openEnds = (c: Concept) => c.looseEnds.filter((e) => !e.closedAt);

/** Reads a file made by "Download my notebook". Anything that isn't a whole topic is left out. */
export function parseNotebook(json: string): Concept[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
  const pct = (x: unknown) => (num(x) ? Math.min(100, x) : null);
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const objects = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is Record<string, unknown> => !!v && typeof v === "object") : []);
  const id = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_:.-]{1,64}$/.test(x);
  return objects(raw).flatMap((c): Concept[] => {
    if (!id(c.id) || !str(c.title, 200).trim() || !num(c.createdAt) || !num(c.updatedAt) || !num(c.dueAt)) return [];
    return [
      {
        id: c.id,
        title: str(c.title, 200),
        topicSlug: str(c.topicSlug, 100) || null,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        dueAt: c.dueAt,
        stage: num(c.stage) ? Math.min(Math.floor(c.stage), INTERVAL_DAYS.length - 1) : 0,
        needBy: num(c.needBy) ? c.needBy : null,
        exam: str(c.exam, 80) || null,
        attempts: objects(c.attempts)
          .filter((a) => id(a.id) && num(a.at))
          .slice(-MAX_ATTEMPTS)
          .map((a) => ({ id: a.id as string, at: a.at as number, predicted: pct(a.predicted), understood: pct(a.understood), words: num(a.words) ? Math.min(1_000_000, Math.floor(a.words)) : 0, listener: str(a.listener, 100), explanation: str(a.explanation, MAX_EXPLANATION) })),
        looseEnds: objects(c.looseEnds)
          .filter((e) => id(e.id) && num(e.createdAt))
          .slice(-MAX_LOOSE_ENDS)
          .map((e) => ({ id: e.id as string, text: str(e.text, 300), createdAt: e.createdAt as number, closedAt: num(e.closedAt) ? e.closedAt : null })),
      },
    ];
  });
}

/** Combines two copies of a notebook; for each concept the most recently changed one wins. */
export function mergeNotebooks(a: Concept[], b: Concept[]): Concept[] {
  const byId = new Map<string, Concept>();
  for (const c of [...a, ...b]) {
    const have = byId.get(c.id);
    if (!have || c.updatedAt > have.updatedAt) byId.set(c.id, c);
  }
  return [...byId.values()].sort((x, y) => x.dueAt - y.dueAt);
}
