import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "@/server/config";

const globalForDb = globalThis as unknown as { __ebDb?: DatabaseSync; __ebPurgedAt?: number };
const PURGE_EVERY_MS = 60 * 60 * 1000;

export function db(): DatabaseSync {
  let d = globalForDb.__ebDb;
  if (!d) {
    const file = config.db.path;
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    d = new DatabaseSync(file);
    d.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 2000;
      CREATE TABLE IF NOT EXISTS usage (
        key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (key, day)
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT,
        persona TEXT NOT NULL, turns TEXT NOT NULL, summary TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS sessions_updated ON sessions (updated_at);
    `);
    globalForDb.__ebDb = d;
  }
  // Long-running servers purge hourly, not just at boot, so retention holds without restarts.
  if (Date.now() - (globalForDb.__ebPurgedAt ?? 0) > PURGE_EVERY_MS) {
    globalForDb.__ebPurgedAt = Date.now();
    purgeExpired(d);
  }
  return d;
}

function purgeExpired(d: DatabaseSync) {
  const cutoff = Date.now() - config.retention.sessionDays * 86_400_000;
  d.prepare("DELETE FROM sessions WHERE updated_at < ?").run(cutoff);
  d.prepare("DELETE FROM usage WHERE day < ?").run(dayKey(Date.now() - config.retention.usageDays * 86_400_000));
}

/** UTC calendar day; daily caps reset at 00:00 UTC. */
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export function getUsage(key: string, day = dayKey()): number {
  const row = db().prepare("SELECT count FROM usage WHERE key = ? AND day = ?").get(key, day) as { count: number } | undefined;
  return row?.count ?? 0;
}

export type QuotaCheck = { key: string; limit: number };
export type QuotaResult = { ok: true; counts: number[] } | { ok: false; key: string; count: number };

/**
 * Atomically increments every counter, or none of them if any is already at its limit.
 * A limit of 0 means unlimited.
 */
export function consumeQuota(checks: QuotaCheck[], day = dayKey()): QuotaResult {
  const d = db();
  const select = d.prepare("SELECT count FROM usage WHERE key = ? AND day = ?");
  const bump = d.prepare(
    "INSERT INTO usage (key, day, count) VALUES (?, ?, 1) ON CONFLICT(key, day) DO UPDATE SET count = count + 1 RETURNING count",
  );
  d.exec("BEGIN IMMEDIATE");
  try {
    for (const c of checks) {
      const count = (select.get(c.key, day) as { count: number } | undefined)?.count ?? 0;
      if (c.limit > 0 && count >= c.limit) {
        d.exec("ROLLBACK");
        return { ok: false, key: c.key, count };
      }
    }
    const counts = checks.map((c) => (bump.get(c.key, day) as { count: number }).count);
    d.exec("COMMIT");
    return { ok: true, counts };
  } catch (err) {
    try {
      d.exec("ROLLBACK");
    } catch {}
    throw err;
  }
}

/** Undoes a `consumeQuota` (e.g. the upstream call failed before anything was delivered). */
export function refundQuota(keys: string[], day = dayKey()): void {
  const stmt = db().prepare("UPDATE usage SET count = MAX(0, count - 1) WHERE key = ? AND day = ?");
  for (const key of keys) stmt.run(key, day);
}

export type SavedSession = {
  id: string;
  title: string | null;
  persona: unknown;
  turns: unknown;
  summary: unknown;
  created_at: number;
  updated_at: number;
};

export type SessionListItem = Pick<SavedSession, "id" | "title" | "created_at" | "updated_at">;

/** Returns false when the id already belongs to another user (nothing is written). */
export function upsertSession(
  userId: string,
  s: { id: string; title?: string | null; persona: unknown; turns: unknown; summary?: unknown },
): boolean {
  const now = Date.now();
  const res = db()
    .prepare(
      `INSERT INTO sessions (id, user_id, title, persona, turns, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = COALESCE(excluded.title, title), persona = excluded.persona,
         turns = excluded.turns, summary = COALESCE(excluded.summary, summary), updated_at = excluded.updated_at
       WHERE user_id = excluded.user_id`,
    )
    .run(s.id, userId, s.title ?? null, JSON.stringify(s.persona), JSON.stringify(s.turns), s.summary ? JSON.stringify(s.summary) : null, now, now);
  return Number(res.changes) > 0;
}

function parse(row: Record<string, unknown>): SavedSession {
  return {
    ...(row as unknown as SavedSession),
    persona: JSON.parse(row.persona as string),
    turns: JSON.parse(row.turns as string),
    summary: row.summary ? JSON.parse(row.summary as string) : null,
  };
}

export function listSessions(userId: string, limit = 100): SessionListItem[] {
  return db()
    .prepare("SELECT id, title, created_at, updated_at FROM sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?")
    .all(userId, limit) as SessionListItem[];
}

export function getSession(userId: string, id: string): SavedSession | null {
  const row = db().prepare("SELECT * FROM sessions WHERE user_id = ? AND id = ?").get(userId, id) as Record<string, unknown> | undefined;
  return row ? parse(row) : null;
}

export function deleteSession(userId: string, id: string): boolean {
  return Number(db().prepare("DELETE FROM sessions WHERE user_id = ? AND id = ?").run(userId, id).changes) > 0;
}

export function deleteAllSessions(userId: string): number {
  return Number(db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId).changes);
}
