import { describe, expect, it } from "vitest";
import { RateLimiter } from "@/server/rate-limit";

const rule = { burst: 3, perMinute: 6 };

describe("RateLimiter", () => {
  it("allows a burst, then refuses with a Retry-After", () => {
    const t = 0;
    const rl = new RateLimiter(() => t);
    for (let i = 0; i < 3; i++) expect(rl.take([{ key: "a", rule }]).ok).toBe(true);
    const r = rl.take([{ key: "a", rule }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterSec).toBe(10);
  });

  it("refills at the sustained rate", () => {
    let t = 0;
    const rl = new RateLimiter(() => t);
    for (let i = 0; i < 3; i++) rl.take([{ key: "a", rule }]);
    t += 10_000;
    expect(rl.take([{ key: "a", rule }]).ok).toBe(true);
    expect(rl.take([{ key: "a", rule }]).ok).toBe(false);
  });

  it("checks every key before charging any", () => {
    const t = 0;
    const rl = new RateLimiter(() => t);
    const ip = { key: "ip", rule: { burst: 1, perMinute: 1 } };
    expect(rl.take([{ key: "user", rule }, ip]).ok).toBe(true);
    expect(rl.take([{ key: "user", rule }, ip]).ok).toBe(false);
    // The rejected call must not have drained the user's bucket.
    expect(rl.take([{ key: "user", rule }]).ok).toBe(true);
    expect(rl.take([{ key: "user", rule }]).ok).toBe(true);
    expect(rl.take([{ key: "user", rule }]).ok).toBe(false);
  });

  it("keys are independent (new cookie does not reset a shared IP bucket)", () => {
    const rl = new RateLimiter(() => 0);
    const ip = { key: "ip:1.2.3.4", rule: { burst: 2, perMinute: 2 } };
    expect(rl.take([{ key: "a:one", rule }, ip]).ok).toBe(true);
    expect(rl.take([{ key: "a:two", rule }, ip]).ok).toBe(true);
    expect(rl.take([{ key: "a:three", rule }, ip]).ok).toBe(false);
  });

  it("bounds memory", () => {
    let t = 0;
    const rl = new RateLimiter(() => t, 100);
    for (let i = 0; i < 1000; i++) rl.take([{ key: `k${i}`, rule }]);
    expect(rl.size).toBeLessThanOrEqual(101);
    t += 11 * 60_000;
    for (let i = 0; i < 1000; i++) rl.take([{ key: `x${i}`, rule }]);
    expect(rl.size).toBeLessThanOrEqual(101);
  });
});
