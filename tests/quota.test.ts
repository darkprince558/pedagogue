import { describe, expect, it } from "vitest";
import { getUsage } from "@/lib/db";
import { consume, hasRemaining, quotaChecks, readUsage, secondsUntilReset } from "@/server/quota";

// vitest.config.ts: FREE_DAILY_TURNS=3, SIGNED_IN_DAILY_TURNS=5, ANON_IP_MULTIPLIER=2 (IP cap 6).
let n = 0;
const fresh = () => `10.0.0.${++n}`;

describe("daily soft cap", () => {
  it("counts anonymous turns per cookie and stops at the cap", async () => {
    const s = { userId: null, anonId: "a-1", ip: fresh() };
    for (let i = 1; i <= 3; i++) {
      const r = await consume("turn", s, { llm: true });
      expect(r.ok && r.usage.used).toBe(i);
    }
    const r = await consume("turn", s, { llm: true });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.scope).toBe("daily");
      expect(r.retryAfterSec).toBeGreaterThan(0);
    }
    expect(await hasRemaining("turn", s)).toBe(false);
  });

  it("can't be reset by clearing cookies: the IP cap still applies", async () => {
    const ip = fresh();
    let ok = 0;
    for (let cookie = 0; cookie < 10; cookie++) {
      const s = { userId: null, anonId: `cookie-${ip}-${cookie}`, ip };
      while ((await consume("turn", s, { llm: true })).ok) ok++;
    }
    expect(ok).toBe(6);
  });

  it("cookieless requests are capped by IP alone", async () => {
    const s = { userId: null, anonId: null, ip: fresh() };
    let ok = 0;
    while ((await consume("turn", s, { llm: true })).ok) ok++;
    expect(ok).toBe(6);
  });

  it("signed-in users get their own, larger cap independent of IP", async () => {
    const ip = fresh();
    const anon = { userId: null, anonId: null, ip };
    while ((await consume("turn", anon, { llm: true })).ok);
    const user = { userId: "google:123", anonId: null, ip };
    let ok = 0;
    while ((await consume("turn", user, { llm: true })).ok) ok++;
    expect(ok).toBe(5);
    expect(await readUsage(user)).toEqual({ used: 5, limit: 5, signedIn: true });
  });

  it("a refused call doesn't charge any counter", async () => {
    const ip = fresh();
    while ((await consume("turn", { userId: null, anonId: null, ip }, { llm: true })).ok);
    expect((await consume("turn", { userId: null, anonId: "a-y", ip }, { llm: true })).ok).toBe(false);
    expect(await getUsage("turn:a:a-y")).toBe(0);
    expect(await getUsage(`turn:ip:${ip}`)).toBe(6);
  });

  it("buckets are separate (speculative calls don't spend turns)", async () => {
    const s = { userId: null, anonId: "a-spec", ip: fresh() };
    await consume("speculative", s, { llm: true });
    expect((await readUsage(s)).used).toBe(0);
    expect(quotaChecks("speculative", s).map((c) => c.limit)).toEqual([6, 12]);
  });

  it("refund gives the unit back (once) when the paid call fails", async () => {
    const s = { userId: null, anonId: "a-refund", ip: fresh() };
    const r = await consume("turn", s, { llm: true });
    expect(r.ok).toBe(true);
    if (r.ok) {
      await r.refund();
      await r.refund();
    }
    expect((await readUsage(s)).used).toBe(0);
  });

  it("resets at UTC midnight", async () => {
    expect(secondsUntilReset(Date.UTC(2026, 0, 1, 23, 59, 30))).toBe(30);
  });
});
