import "server-only";
import { consumeQuota, dayKey, getUsage, refundQuota, type QuotaCheck } from "@/lib/db";
import { config } from "./config";
import type { Identity } from "./identity";

export type QuotaBucket = keyof typeof config.limits.daily;
export type UsageState = { used: number; limit: number; signedIn: boolean };

export type Subject = { userId: string | null; anonId: string | null; ip: string };

export const subjectOf = (identity: Identity): Subject => ({
  userId: identity.user?.id ?? null,
  anonId: identity.anonId,
  ip: identity.ip,
});

/**
 * Signed-in users are counted per account. Anonymous browsers are counted per cookie *and* per IP,
 * so clearing cookies (or sending none) can't reset the allowance.
 */
export function quotaChecks(bucket: QuotaBucket, s: Subject, limits = config.limits.daily[bucket]): QuotaCheck[] {
  if (s.userId) return [{ key: `${bucket}:u:${s.userId}`, limit: limits.user }];
  const checks: QuotaCheck[] = [{ key: `${bucket}:ip:${s.ip}`, limit: limits.ip }];
  if (s.anonId) checks.unshift({ key: `${bucket}:a:${s.anonId}`, limit: limits.anon });
  return checks;
}

const GLOBAL_LLM_KEY = "global:llm";

export type ConsumeResult =
  | { ok: true; usage: UsageState; refund: () => void }
  | { ok: false; scope: "daily" | "global"; retryAfterSec: number };

/** Counts one unit against a daily bucket. `llm` calls also count toward the server-wide ceiling. */
export function consume(bucket: QuotaBucket, s: Subject, opts: { llm: boolean }): ConsumeResult {
  const own = quotaChecks(bucket, s);
  const global = opts.llm && config.limits.globalDailyLlmCalls > 0 ? [{ key: GLOBAL_LLM_KEY, limit: config.limits.globalDailyLlmCalls }] : [];
  const checks = [...own, ...global];
  const day = dayKey();
  const res = consumeQuota(checks, day);
  if (!res.ok) return { ok: false, scope: res.key === GLOBAL_LLM_KEY ? "global" : "daily", retryAfterSec: secondsUntilReset() };
  let refunded = false;
  const refund = () => {
    if (refunded) return;
    refunded = true;
    refundQuota(
      checks.map((c) => c.key),
      day,
    );
  };
  return { ok: true, usage: usageFrom(bucket, s, own, res.counts.slice(0, own.length)), refund };
}

/** Read-only view of the turn allowance for the UI. */
export function readUsage(s: Subject, bucket: QuotaBucket = "turn"): UsageState {
  const checks = quotaChecks(bucket, s);
  const day = dayKey();
  return usageFrom(bucket, s, checks, checks.map((c) => getUsage(c.key, day)));
}

export function hasRemaining(bucket: QuotaBucket, s: Subject): boolean {
  const u = readUsage(s, bucket);
  return u.limit === 0 || u.used < u.limit;
}

/** Reports the tightest of the subject's counters as used/limit of the headline (account or cookie) limit. */
function usageFrom(bucket: QuotaBucket, s: Subject, checks: QuotaCheck[], counts: number[]): UsageState {
  const limits = config.limits.daily[bucket];
  const limit = s.userId ? limits.user : limits.anon;
  const remaining = Math.min(...checks.map((c, i) => (c.limit > 0 ? c.limit - counts[i] : Infinity)));
  const used = Number.isFinite(remaining) ? Math.max(0, Math.min(limit, limit - remaining)) : 0;
  return { used, limit, signedIn: !!s.userId };
}

export function secondsUntilReset(now = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now) / 1000));
}
