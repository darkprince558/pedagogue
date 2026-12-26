import "server-only";
import { createHash } from "node:crypto";
import type { InStatement, Row } from "@libsql/client";
import { db, one, run } from "@/lib/db";
import type { Concept } from "@/lib/notebook";
import { config } from "./config";
import { ApiError } from "./http";

/**
 * The server copy of the notebook. The unit of sync is a whole concept: the newest `updatedAt` wins.
 * A deletion is stored as a tombstone with its own timestamp and follows the same rule, so a device
 * that was offline when a concept was deleted can't bring it back by syncing its old copy.
 */
export type NotebookState = {
  concepts: Concept[];
  /** Deleted elsewhere: drop local copies whose `updatedAt` is not newer than `at`. */
  deleted: { id: string; at: number }[];
  /** Set after "delete all my data": drop every local copy not changed since. */
  wipedAt: number | null;
};

const userHash = (userId: string) => createHash("sha256").update(`pedagogue:${userId}`).digest("hex");

const conceptOf = (row: Row) => JSON.parse(row.data as string) as Concept;

export async function readNotebook(userId: string): Promise<NotebookState> {
  const [rows, wipe] = await (
    await db()
  ).batch(
    [
      { sql: "SELECT id, data, deleted_at FROM notebook WHERE user_id = ? ORDER BY due_at", args: [userId] },
      { sql: "SELECT wiped_at FROM notebook_wipes WHERE user_hash = ?", args: [userHash(userId)] },
    ],
    "read",
  );
  const state: NotebookState = { concepts: [], deleted: [], wipedAt: wipe.rows[0] ? Number(wipe.rows[0].wiped_at) : null };
  for (const row of rows.rows) {
    if (row.deleted_at === null) state.concepts.push(conceptOf(row));
    else state.deleted.push({ id: row.id as string, at: Number(row.deleted_at) });
  }
  return state;
}

function upsert(userId: string, c: Concept, now: number, expectedUpdatedAt?: number | null): InStatement {
  // A device with a fast clock must not be able to win every future merge.
  const concept = { ...c, updatedAt: Math.min(c.updatedAt, now), createdAt: Math.min(c.createdAt, now) };
  const data = JSON.stringify(concept);
  // The guard also covers inserts, so a wiped notebook can't be refilled from a stale device.
  const args: InStatement = {
    sql: `INSERT INTO notebook (user_id, id, due_at, updated_at, deleted_at, data, bytes)
          SELECT ?1, ?2, ?3, ?4, NULL, ?5, ?6
          WHERE NOT EXISTS (SELECT 1 FROM notebook_wipes WHERE user_hash = ?7 AND wiped_at >= ?4)
          ON CONFLICT (user_id, id) DO UPDATE SET
            due_at = excluded.due_at, updated_at = excluded.updated_at, deleted_at = NULL, data = excluded.data, bytes = excluded.bytes
          WHERE ${expectedUpdatedAt === undefined ? "excluded.updated_at > notebook.updated_at" : "notebook.updated_at = ?8"}`,
    args: [userId, concept.id, concept.dueAt, concept.updatedAt, data, Buffer.byteLength(data), userHash(userId)],
  };
  if (expectedUpdatedAt !== undefined) (args.args as (number | null)[]).push(expectedUpdatedAt);
  return args;
}

async function assertRoom(userId: string, incoming: Concept[]): Promise<void> {
  const row = await one({
    sql: `SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes,
            SUM(CASE WHEN id IN (SELECT value FROM json_each(?2)) THEN 1 ELSE 0 END) AS known,
            SUM(CASE WHEN id IN (SELECT value FROM json_each(?2)) THEN bytes ELSE 0 END) AS known_bytes
          FROM notebook WHERE user_id = ?1`,
    args: [userId, JSON.stringify(incoming.map((c) => c.id))],
  });
  const count = Number(row?.n ?? 0) - Number(row?.known ?? 0) + incoming.length;
  const kept = Number(row?.bytes ?? 0) - Number(row?.known_bytes ?? 0);
  const added = incoming.reduce((sum, c) => sum + Buffer.byteLength(JSON.stringify(c)), 0);
  if (count > config.notebook.maxConcepts || kept + added > config.notebook.maxTotalBytes) {
    throw new ApiError(413, "notebook_full", "Your notebook is full. Delete some ideas to make room.");
  }
}

/** Merges a device's concepts in and returns the result. Newest `updatedAt` wins, for edits and deletions alike. */
export async function mergeNotebook(userId: string, incoming: Concept[], now = Date.now()): Promise<NotebookState> {
  if (incoming.length) {
    // The same id twice in one request: keep the newest.
    const byId = new Map<string, Concept>();
    for (const c of incoming) if ((byId.get(c.id)?.updatedAt ?? -1) < c.updatedAt) byId.set(c.id, c);
    const concepts = [...byId.values()];
    await assertRoom(userId, concepts);
    await (await db()).batch(
      concepts.map((c) => upsert(userId, c, now)),
      "write",
    );
  }
  return readNotebook(userId);
}

/** Leaves a tombstone, even for an id this server hasn't seen: another device may still hold it. */
export async function deleteConcept(userId: string, id: string, now = Date.now()): Promise<number> {
  const row = await one({
    sql: `INSERT INTO notebook (user_id, id, due_at, updated_at, deleted_at, data, bytes)
          SELECT ?1, ?2, NULL, ?3, ?3, NULL, 0
          WHERE EXISTS (SELECT 1 FROM notebook WHERE user_id = ?1 AND id = ?2)
             OR (SELECT COUNT(*) FROM notebook WHERE user_id = ?1) < ?4
          ON CONFLICT (user_id, id) DO UPDATE SET
            due_at = NULL, data = NULL, bytes = 0,
            deleted_at = MAX(excluded.deleted_at, notebook.updated_at), updated_at = MAX(excluded.updated_at, notebook.updated_at)
          RETURNING deleted_at`,
    args: [userId, id, now, config.notebook.maxConcepts],
  });
  return row ? Number(row.deleted_at) : now;
}

export async function getConcept(userId: string, id: string): Promise<Concept | null> {
  const row = await one({ sql: "SELECT data FROM notebook WHERE user_id = ? AND id = ? AND deleted_at IS NULL", args: [userId, id] });
  return row ? conceptOf(row) : null;
}

/** Same idea, by title or built-in topic, so explaining it twice doesn't create two entries. */
export async function findConcept(userId: string, title: string, topicSlug: string | null): Promise<Concept | null> {
  const row = await one({
    sql: `SELECT data FROM notebook WHERE user_id = ?1 AND deleted_at IS NULL
            AND (lower(json_extract(data, '$.title')) = lower(?2) OR (?3 IS NOT NULL AND json_extract(data, '$.topicSlug') = ?3))
          ORDER BY (json_extract(data, '$.topicSlug') IS ?3) DESC, updated_at DESC LIMIT 1`,
    args: [userId, title, topicSlug],
  });
  return row ? conceptOf(row) : null;
}

/** Due concepts, most overdue first, plus how many there are and when the next one comes up. */
export async function dueConcepts(userId: string, limit: number, now = Date.now()): Promise<{ due: Concept[]; total: number; next: Concept | null }> {
  const [due, count, next] = await (
    await db()
  ).batch(
    [
      { sql: "SELECT data FROM notebook WHERE user_id = ? AND deleted_at IS NULL AND due_at <= ? ORDER BY due_at LIMIT ?", args: [userId, now, limit] },
      { sql: "SELECT COUNT(*) AS n FROM notebook WHERE user_id = ? AND deleted_at IS NULL AND due_at <= ?", args: [userId, now] },
      { sql: "SELECT data FROM notebook WHERE user_id = ? AND deleted_at IS NULL AND due_at > ? ORDER BY due_at LIMIT 1", args: [userId, now] },
    ],
    "read",
  );
  return { due: due.rows.map(conceptOf), total: Number(count.rows[0].n), next: next.rows[0] ? conceptOf(next.rows[0]) : null };
}

/**
 * Applies a change to one concept without losing a concurrent edit: the write only lands if the
 * concept is still the version that was read, otherwise it is re-read and re-applied.
 * `change` gets the time to stamp, which is always later than the stored version.
 */
export async function editConcept(
  userId: string,
  load: () => Promise<Concept | null>,
  change: (current: Concept | null, at: number) => Concept | null,
): Promise<Concept | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await load();
    const at = Math.max(Date.now(), (current?.updatedAt ?? 0) + 1);
    const next = change(current, at);
    if (!next || next === current) return next;
    if (!current) await assertRoom(userId, [next]);
    const res = await run(upsert(userId, next, at, current?.updatedAt ?? null));
    if (res.rowsAffected > 0) return next;
  }
  throw new ApiError(409, "conflict", "That idea is being changed somewhere else right now. Please try again.");
}

/** Everything stored about an account. Copies on the user's own devices are told to go through `wipedAt`. */
export async function deleteAccountData(userId: string, now = Date.now()): Promise<void> {
  await (await db()).batch(
    [
      { sql: "DELETE FROM sessions WHERE user_id = ?", args: [userId] },
      { sql: "DELETE FROM notebook WHERE user_id = ?", args: [userId] },
      {
        sql: "INSERT INTO notebook_wipes (user_hash, wiped_at) VALUES (?, ?) ON CONFLICT (user_hash) DO UPDATE SET wiped_at = excluded.wiped_at",
        args: [userHash(userId), now],
      },
      { sql: "DELETE FROM oauth_tokens WHERE grant_id IN (SELECT id FROM oauth_grants WHERE user_id = ?)", args: [userId] },
      { sql: "DELETE FROM oauth_grants WHERE user_id = ?", args: [userId] },
      { sql: "DELETE FROM oauth_codes WHERE user_id = ?", args: [userId] },
    ],
    "write",
  );
}
