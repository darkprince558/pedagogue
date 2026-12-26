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

export function newConcept(id: string, title: string, topicSlug: string | null, now: number): Concept {
  return { id, title: title.slice(0, 200), topicSlug, createdAt: now, updatedAt: now, dueAt: now, stage: 0, attempts: [], looseEnds: [] };
}

export function recordAttempt(c: Concept, attempt: Attempt, newEnds: { id: string; text: string }[]): Concept {
  const first = c.attempts.length === 0;
  // The first explanation always comes back the next day, however well it went.
  const stage = first ? 0 : nextStage(c.stage, attempt.understood);
  const seen = new Set(c.looseEnds.filter((e) => !e.closedAt).map((e) => e.text.toLowerCase()));
  const added = newEnds
    .filter((e) => e.text.trim() && !seen.has(e.text.trim().toLowerCase()))
    .map((e) => ({ id: e.id, text: e.text.trim().slice(0, 300), createdAt: attempt.at, closedAt: null }));
  return {
    ...c,
    stage,
    updatedAt: attempt.at,
    dueAt: attempt.at + INTERVAL_DAYS[stage] * DAY_MS,
    attempts: [...c.attempts, { ...attempt, explanation: attempt.explanation.slice(0, MAX_EXPLANATION) }].slice(-MAX_ATTEMPTS),
    looseEnds: [...c.looseEnds, ...added].slice(-MAX_LOOSE_ENDS),
  };
}

export function toggleLooseEnd(c: Concept, endId: string, now: number): Concept {
  return { ...c, updatedAt: now, looseEnds: c.looseEnds.map((e) => (e.id === endId ? { ...e, closedAt: e.closedAt ? null : now } : e)) };
}

export const isDue = (c: Concept, now: number) => c.dueAt <= now;
export const openEnds = (c: Concept) => c.looseEnds.filter((e) => !e.closedAt);

/** Combines two copies of a notebook; for each concept the most recently changed one wins. */
export function mergeNotebooks(a: Concept[], b: Concept[]): Concept[] {
  const byId = new Map<string, Concept>();
  for (const c of [...a, ...b]) {
    const have = byId.get(c.id);
    if (!have || c.updatedAt > have.updatedAt) byId.set(c.id, c);
  }
  return [...byId.values()].sort((x, y) => x.dueAt - y.dueAt);
}
