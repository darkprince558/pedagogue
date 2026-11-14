import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { RETENTION_DAYS } from "./retention";

const globalForDb = globalThis as unknown as { __ebDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (globalForDb.__ebDb) return globalForDb.__ebDb;
  const file = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "explain-back.db");
  mkdirSync(path.dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec(`
    PRAGMA journal_mode = WAL;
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
  `);
  globalForDb.__ebDb = d;
  purgeExpired(d);
  return d;
}

function purgeExpired(d: DatabaseSync) {
  const cutoff = Date.now() - RETENTION_DAYS * 86_400_000;
  d.prepare("DELETE FROM sessions WHERE updated_at < ?").run(cutoff);
  d.prepare("DELETE FROM usage WHERE day < ?").run(dayKey(Date.now() - 2 * 86_400_000));
}

const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export function getUsage(key: string): number {
  const row = db().prepare("SELECT count FROM usage WHERE key = ? AND day = ?").get(key, dayKey()) as { count: number } | undefined;
  return row?.count ?? 0;
}

export function incrementUsage(key: string): number {
  db()
    .prepare("INSERT INTO usage (key, day, count) VALUES (?, ?, 1) ON CONFLICT(key, day) DO UPDATE SET count = count + 1")
    .run(key, dayKey());
  return getUsage(key);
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

export function upsertSession(userId: string, s: { id: string; title?: string | null; persona: unknown; turns: unknown; summary?: unknown }) {
  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO sessions (id, user_id, title, persona, turns, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = COALESCE(excluded.title, title), persona = excluded.persona,
         turns = excluded.turns, summary = COALESCE(excluded.summary, summary), updated_at = excluded.updated_at
       WHERE user_id = excluded.user_id`,
    )
    .run(s.id, userId, s.title ?? null, JSON.stringify(s.persona), JSON.stringify(s.turns), s.summary ? JSON.stringify(s.summary) : null, now, now);
}

function parse(row: Record<string, unknown>): SavedSession {
  return {
    ...(row as unknown as SavedSession),
    persona: JSON.parse(row.persona as string),
    turns: JSON.parse(row.turns as string),
    summary: row.summary ? JSON.parse(row.summary as string) : null,
  };
}

export function listSessions(userId: string): SavedSession[] {
  return (
    db().prepare("SELECT * FROM sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100").all(userId) as Record<string, unknown>[]
  ).map(parse);
}

export function getSession(userId: string, id: string): SavedSession | null {
  const row = db().prepare("SELECT * FROM sessions WHERE user_id = ? AND id = ?").get(userId, id) as Record<string, unknown> | undefined;
  return row ? parse(row) : null;
}

export function deleteSession(userId: string, id: string) {
  db().prepare("DELETE FROM sessions WHERE user_id = ? AND id = ?").run(userId, id);
}

export function deleteAllSessions(userId: string) {
  db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
