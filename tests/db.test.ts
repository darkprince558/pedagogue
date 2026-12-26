import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { afterEach, describe, expect, it } from "vitest";
import { consumeQuota, db, getSession, getUsages, listSessions, migrate, purgeExpired, refundQuota, run, upsertSession } from "@/lib/db";
import { MIGRATIONS } from "@/lib/migrations";

const dirs: string[] = [];
const tempFile = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "pedagogue db-"));
  dirs.push(dir);
  return path.join(dir, "test.db");
};
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("migrations", () => {
  it("adopts a database made before migrations existed, keeping its data", async () => {
    const url = pathToFileURL(tempFile()).href;
    const old = createClient({ url });
    await old.executeMultiple(`
      CREATE TABLE usage (key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (key, day));
      CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, persona TEXT NOT NULL, turns TEXT NOT NULL,
        summary TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE INDEX sessions_user ON sessions (user_id, updated_at DESC);
      INSERT INTO sessions VALUES ('s1', 'u', 'Tides', '{}', '[]', NULL, 1, 2);`);
    await migrate(old);
    await migrate(old);
    expect((await old.execute("SELECT title FROM sessions")).rows[0].title).toBe("Tides");
    expect((await old.execute("SELECT version FROM schema_migrations")).rows.map((r) => r.version)).toEqual(MIGRATIONS.map((m) => m.version));
    old.close();
  });

  it("is safe when two instances start at once", async () => {
    const url = pathToFileURL(tempFile()).href;
    const a = createClient({ url, timeout: 2000 });
    const b = createClient({ url, timeout: 2000 });
    await Promise.all([migrate(a), migrate(b)]);
    expect(Number((await a.execute("SELECT COUNT(*) AS n FROM schema_migrations")).rows[0].n)).toBe(MIGRATIONS.length);
    a.close();
    b.close();
  });
});

describe("quota storage", () => {
  it("never goes over the limit under concurrency", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeQuota([{ key: "race", limit: 5 }, { key: "race-ip", limit: 0 }])));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(await getUsages(["race", "race-ip", "never"])).toEqual([5, 5, 0]);
  });

  it("says which counter was full and charges none of them", async () => {
    await consumeQuota([{ key: "full", limit: 1 }]);
    expect(await consumeQuota([{ key: "roomy", limit: 9 }, { key: "full", limit: 1 }])).toEqual({ ok: false, key: "full", count: 1 });
    expect(await getUsages(["roomy"])).toEqual([0]);
  });

  it("refunds without going below zero", async () => {
    await consumeQuota([{ key: "r", limit: 3 }]);
    await refundQuota(["r"]);
    await refundQuota(["r"]);
    expect(await getUsages(["r"])).toEqual([0]);
  });
});

describe("sessions", () => {
  const s = (id: string) => ({ id, title: id, persona: { a: 1 }, turns: [] });

  it("round-trips, and another user can neither read nor overwrite one", async () => {
    expect(await upsertSession("alice", s("mine"))).toBe(true);
    expect(await upsertSession("bob", { ...s("mine"), title: "stolen" })).toBe(false);
    expect(await getSession("bob", "mine")).toBeNull();
    expect(await getSession("alice", "mine")).toMatchObject({ title: "mine", persona: { a: 1 }, summary: null });
    const [item] = await listSessions("alice");
    expect(Object.getPrototypeOf(item)).toBe(Object.prototype);
  });

  it("purges what is past its retention", async () => {
    await upsertSession("carol", s("old"));
    await run("UPDATE sessions SET updated_at = 1 WHERE id = 'old'");
    await purgeExpired(await db());
    expect(await listSessions("carol")).toEqual([]);
  });
});
