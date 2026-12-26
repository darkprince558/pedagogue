import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client, type InStatement, type Row } from "@libsql/client";
import { config } from "@/server/config";
import { MIGRATIONS } from "./migrations";

/**
 * One libSQL client for the process: a local SQLite file by default, or Turso / any libSQL server
 * when DATABASE_URL is set. Remote databases cost a round trip per call, so anything that has to be
 * atomic is written as a single statement or a single `batch`, never an open transaction.
 */

const g = globalThis as unknown as { __pedagogueDb?: Promise<Client>; __pedagoguePurgedAt?: number };
const PURGE_EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 86_400_000;

async function open(): Promise<Client> {
  const { url, authToken, path: file } = config.db;
  let client: Client;
  if (url) {
    client = createClient({ url, authToken });
  } else if (file === ":memory:") {
    client = createClient({ url: ":memory:" });
  } else {
    const abs = path.resolve(file);
    mkdirSync(path.dirname(abs), { recursive: true });
    client = createClient({ url: `file:${abs.split(path.sep).map(encodeURIComponent).join("/")}`, timeout: 5000 });
    // Persisted in the file, so once is enough for every pooled connection.
    await client.execute("PRAGMA journal_mode = WAL");
  }
  await migrate(client);
  return client;
}

/** Applies pending migrations. Each is one atomic batch; two instances racing is safe because the version row is unique. */
export async function migrate(client: Client): Promise<void> {
  await client.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)");
  for (const m of MIGRATIONS) {
    if ((await currentVersion(client)) >= m.version) continue;
    try {
      await client.batch(
        [{ sql: "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", args: [m.version, Date.now()] }, ...m.statements],
        "write",
      );
    } catch (err) {
      if ((await currentVersion(client)) < m.version) throw err;
    }
  }
}

async function currentVersion(client: Client): Promise<number> {
  const { rows } = await client.execute("SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations");
  return Number(rows[0].v);
}

export async function db(): Promise<Client> {
  const pending = (g.__pedagogueDb ??= open());
  let client: Client;
  try {
    client = await pending;
  } catch (err) {
    // Don't cache a failed connection: the next request should try again.
    if (g.__pedagogueDb === pending) g.__pedagogueDb = undefined;
    throw err;
  }
  // Long-running servers purge hourly, not just at boot, so retention holds without restarts.
  if (Date.now() - (g.__pedagoguePurgedAt ?? 0) > PURGE_EVERY_MS) {
    g.__pedagoguePurgedAt = Date.now();
    void purgeExpired(client).catch((err) => console.error("[db] purge failed", err));
  }
  return client;
}

/** Deletes everything past its retention period. */
export async function purgeExpired(client: Client, now = Date.now()): Promise<void> {
  const { retention } = config;
  await client.batch(
    [
      { sql: "DELETE FROM sessions WHERE updated_at < ?", args: [now - retention.sessionDays * DAY_MS] },
      { sql: "DELETE FROM usage WHERE day < ?", args: [dayKey(now - retention.usageDays * DAY_MS)] },
      { sql: "DELETE FROM notebook WHERE deleted_at < ?", args: [now - retention.tombstoneDays * DAY_MS] },
      { sql: "DELETE FROM notebook_wipes WHERE wiped_at < ?", args: [now - retention.tombstoneDays * DAY_MS] },
      { sql: "DELETE FROM ai_links WHERE used_at < ?", args: [now - retention.aiLinkDays * DAY_MS] },
      { sql: "DELETE FROM oauth_codes WHERE expires_at < ?", args: [now - DAY_MS] },
      // Rotated and expired tokens stay for a while: a replayed refresh token has to be recognised to be punished.
      { sql: "DELETE FROM oauth_tokens WHERE expires_at < ?", args: [now - DAY_MS] },
      {
        sql: "DELETE FROM oauth_grants WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = oauth_grants.id)",
        args: [now - DAY_MS],
      },
      // Apps that registered but never finished signing in, and apps nobody has used for a long time.
      {
        sql: `DELETE FROM oauth_clients WHERE COALESCE(last_used_at, created_at + ?) < ?
              AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = oauth_clients.id)`,
        args: [7 * DAY_MS - retention.oauthClientDays * DAY_MS, now - retention.oauthClientDays * DAY_MS],
      },
    ],
    "write",
  );
}

export async function run(stmt: InStatement) {
  return (await db()).execute(stmt);
}

export const one = async (stmt: InStatement): Promise<Row | null> => (await run(stmt)).rows[0] ?? null;

/** UTC calendar day; daily caps reset at 00:00 UTC. */
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Counts for several counters in one indexed read. */
export async function getUsages(keys: string[], day = dayKey()): Promise<number[]> {
  if (!keys.length) return [];
  const { rows } = await run({ sql: `SELECT key, count FROM usage WHERE day = ? AND key IN (${keys.map(() => "?").join(", ")})`, args: [day, ...keys] });
  const counts = new Map(rows.map((r) => [r.key as string, Number(r.count)]));
  return keys.map((k) => counts.get(k) ?? 0);
}

export async function getUsage(key: string, day = dayKey()): Promise<number> {
  return (await getUsages([key], day))[0];
}

export type QuotaCheck = { key: string; limit: number };
export type QuotaResult = { ok: true; counts: number[] } | { ok: false; key: string; count: number };

/**
 * Atomically increments every counter, or none of them if any is already at its limit.
 * A limit of 0 means unlimited. One statement, so it is a single round trip and can't interleave.
 */
export async function consumeQuota(checks: QuotaCheck[], day = dayKey()): Promise<QuotaResult> {
  if (!checks.length) return { ok: true, counts: [] };
  const { rows } = await run({
    sql: `WITH c AS (SELECT json_extract(value, '$.key') AS k, json_extract(value, '$.limit') AS l FROM json_each(?1))
          INSERT INTO usage (key, day, count)
          SELECT k, ?2, 1 FROM c
          WHERE NOT EXISTS (SELECT 1 FROM c AS f JOIN usage u ON u.key = f.k AND u.day = ?2 WHERE f.l > 0 AND u.count >= f.l)
          ON CONFLICT (key, day) DO UPDATE SET count = count + 1
          RETURNING key, count`,
    args: [JSON.stringify(checks), day],
  });
  if (rows.length) {
    const counts = new Map(rows.map((r) => [r.key as string, Number(r.count)]));
    return { ok: true, counts: checks.map((c) => counts.get(c.key) ?? 0) };
  }
  const counts = await getUsages(
    checks.map((c) => c.key),
    day,
  );
  const i = Math.max(
    0,
    checks.findIndex((c, n) => c.limit > 0 && counts[n] >= c.limit),
  );
  return { ok: false, key: checks[i].key, count: counts[i] };
}

/** Undoes a `consumeQuota` (e.g. the upstream call failed before anything was delivered). */
export async function refundQuota(keys: string[], day = dayKey()): Promise<void> {
  if (!keys.length) return;
  await run({
    sql: `UPDATE usage SET count = MAX(0, count - 1) WHERE day = ? AND key IN (${keys.map(() => "?").join(", ")})`,
    args: [day, ...keys],
  });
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
export async function upsertSession(
  userId: string,
  s: { id: string; title?: string | null; persona: unknown; turns: unknown; summary?: unknown },
): Promise<boolean> {
  const now = Date.now();
  const res = await run({
    sql: `INSERT INTO sessions (id, user_id, title, persona, turns, summary, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET title = COALESCE(excluded.title, title), persona = excluded.persona,
            turns = excluded.turns, summary = COALESCE(excluded.summary, summary), updated_at = excluded.updated_at
          WHERE user_id = excluded.user_id`,
    args: [s.id, userId, s.title ?? null, JSON.stringify(s.persona), JSON.stringify(s.turns), s.summary ? JSON.stringify(s.summary) : null, now, now],
  });
  return res.rowsAffected > 0;
}

// Rows are copied into plain objects: driver rows aren't serialisable across the server/client boundary.
const listItem = (row: Row): SessionListItem => ({
  id: row.id as string,
  title: row.title as string | null,
  created_at: Number(row.created_at),
  updated_at: Number(row.updated_at),
});

export async function listSessions(userId: string, limit = 100): Promise<SessionListItem[]> {
  const { rows } = await run({
    sql: "SELECT id, title, created_at, updated_at FROM sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?",
    args: [userId, limit],
  });
  return rows.map(listItem);
}

export async function getSession(userId: string, id: string): Promise<SavedSession | null> {
  const row = await one({ sql: "SELECT * FROM sessions WHERE user_id = ? AND id = ?", args: [userId, id] });
  if (!row) return null;
  return {
    ...listItem(row),
    persona: JSON.parse(row.persona as string),
    turns: JSON.parse(row.turns as string),
    summary: row.summary ? JSON.parse(row.summary as string) : null,
  };
}

export async function deleteSession(userId: string, id: string): Promise<boolean> {
  return (await run({ sql: "DELETE FROM sessions WHERE user_id = ? AND id = ?", args: [userId, id] })).rowsAffected > 0;
}

export async function deleteAllSessions(userId: string): Promise<number> {
  return (await run({ sql: "DELETE FROM sessions WHERE user_id = ?", args: [userId] })).rowsAffected;
}
