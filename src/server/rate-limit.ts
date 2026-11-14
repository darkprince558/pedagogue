import type { BurstRule } from "./config";

type Bucket = { tokens: number; at: number };

export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number };

/**
 * In-memory token buckets. All keys in one `take` call are checked before any is charged, so a
 * request rejected by the IP bucket doesn't also drain the user's bucket. Per-process only: run a
 * single instance, or swap this for a shared store (Redis, etc.) when scaling out.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private ops = 0;

  constructor(
    private now: () => number = Date.now,
    private maxKeys = 50_000,
  ) {}

  take(entries: { key: string; rule: BurstRule }[], cost = 1): LimitResult {
    const t = this.now();
    const states = entries.map(({ key, rule }) => {
      const b = this.buckets.get(key);
      const ratePerMs = rule.perMinute / 60_000;
      const tokens = b ? Math.min(rule.burst, b.tokens + (t - b.at) * ratePerMs) : rule.burst;
      return { key, rule, tokens, ratePerMs };
    });

    const short = states.filter((s) => s.tokens < cost);
    if (short.length) {
      const waitMs = Math.max(...short.map((s) => (s.ratePerMs > 0 ? (cost - s.tokens) / s.ratePerMs : 86_400_000)));
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)) };
    }

    for (const s of states) this.buckets.set(s.key, { tokens: s.tokens - cost, at: t });
    if (++this.ops % 1000 === 0 || this.buckets.size > this.maxKeys) this.sweep(t);
    return { ok: true };
  }

  /** Drops buckets idle long enough to have refilled completely; they carry no information. */
  private sweep(t: number) {
    for (const [key, b] of this.buckets) if (t - b.at > 10 * 60_000) this.buckets.delete(key);
    if (this.buckets.size > this.maxKeys) {
      const excess = this.buckets.size - this.maxKeys;
      let i = 0;
      for (const key of this.buckets.keys()) {
        if (i++ >= excess) break;
        this.buckets.delete(key);
      }
    }
  }

  get size() {
    return this.buckets.size;
  }
}

const g = globalThis as unknown as { __pedagogueLimiter?: RateLimiter };
export const limiter = (g.__pedagogueLimiter ??= new RateLimiter());
