import { describe, expect, it } from "vitest";
import { DAY_MS, INTERVAL_DAYS, mergeNotebooks, newConcept, nextDue, openEnds, recordAttempt, setNeedBy, toggleLooseEnd, type Attempt } from "@/lib/notebook";

const T = 1_800_000_000_000;
const attempt = (at: number, understood: number | null): Attempt => ({ id: `a${at}`, at, predicted: 50, understood, words: 20, listener: "Adult", explanation: "…" });
const gap = (c: { dueAt: number }, at: number) => (c.dueAt - at) / DAY_MS;

describe("review schedule", () => {
  it("brings the first explanation back the next day, then waits longer each time it goes well", () => {
    let c = newConcept("1", "Torque", null, T);
    let at = T;
    const gaps: number[] = [];
    for (let i = 0; i < 4; i++) {
      c = recordAttempt(c, attempt(at, 90), []);
      gaps.push(gap(c, at));
      at = c.dueAt;
    }
    expect(gaps).toEqual([1, 3, 7, 16]);
  });

  it("starts again after a bad one and holds after a middling one", () => {
    const c = { ...recordAttempt(newConcept("1", "Torque", null, T), attempt(T, 90), []), stage: 3 };
    const later = T + 20 * DAY_MS;
    expect(gap(recordAttempt(c, attempt(later, 20), []), later)).toBe(1);
    expect(gap(recordAttempt(c, attempt(later, 55), []), later)).toBe(INTERVAL_DAYS[3]);
  });

  it("doesn't let repeated tries on one day push the next review further away", () => {
    let c = recordAttempt(newConcept("1", "Torque", null, T), attempt(T, 90), []);
    c = recordAttempt(c, attempt(T + 60_000, 95), []);
    c = recordAttempt(c, attempt(T + 120_000, 95), []);
    expect(c.stage).toBe(0);
  });

  it("fits reviews into the time before a deadline, never sooner than a day", () => {
    expect((nextDue(2, T, T + 20 * DAY_MS) - T) / DAY_MS).toBeCloseTo(5);
    // Settled topics take longer strides, and are left alone at the very end.
    expect((nextDue(5, T, T + 20 * DAY_MS) - T) / DAY_MS).toBeCloseTo(12);
    expect(nextDue(3, T, T + 3 * DAY_MS)).toBeGreaterThan(T + 3 * DAY_MS);
    expect((nextDue(2, T, T + 2 * DAY_MS) - T) / DAY_MS).toBe(1);
    // A deadline that has passed no longer counts.
    expect((nextDue(2, T, T - DAY_MS) - T) / DAY_MS).toBe(7);
    const c = { ...recordAttempt(newConcept("1", "Torque", null, T), attempt(T, 90), []), stage: 4 };
    expect(gap(setNeedBy(c, T + 10 * DAY_MS, T + 1), T)).toBeCloseTo(6);
  });
});

describe("loose ends", () => {
  it("adds new ones once and can close and reopen them", () => {
    let c = recordAttempt(newConcept("1", "Torque", null, T), attempt(T, 40), [{ id: "e1", text: "Why does distance matter?" }]);
    c = recordAttempt(c, attempt(T + DAY_MS, 40), [{ id: "e2", text: "why does distance matter? " }]);
    expect(openEnds(c)).toHaveLength(1);
    c = toggleLooseEnd(c, "e1", T);
    expect(openEnds(c)).toHaveLength(0);
    expect(openEnds(toggleLooseEnd(c, "e1", T))).toHaveLength(1);
  });
});

it("keeps the newer copy when two notebooks are merged", () => {
  const a = newConcept("1", "Old", null, T);
  const b = { ...a, title: "New", updatedAt: T + 1 };
  expect(mergeNotebooks([a], [b]).map((c) => c.title)).toEqual(["New"]);
  expect(mergeNotebooks([b], [a]).map((c) => c.title)).toEqual(["New"]);
});
