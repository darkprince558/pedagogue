import { describe, expect, it } from "vitest";
import { DAY_MS, newConcept, parseNotebook, recordAttempt, setNeedBy, type Concept } from "@/lib/notebook";
import { agenda, behind, daysLeft, examMidnight, examNoon, learningDays, load, planFor, plansIn, spread, startOfDay, toCalendar } from "@/lib/plan";

const NOW = new Date(2027, 2, 1, 15, 30).getTime();
const topics = (n: number) => Array.from({ length: n }, (_, i) => newConcept(`t${i}`, `Topic ${i}`, null, NOW));
const explained = (c: Concept, at: number, understood = 90) => recordAttempt(c, { id: `a${at}`, at, predicted: 50, understood, words: 50, listener: "Adult", explanation: "…" }, []);
const dayOf = (t: number) => Math.round((startOfDay(t) - startOfDay(NOW)) / DAY_MS);

describe("study plans", () => {
  it("counts days on the calendar, not in hours", () => {
    expect(daysLeft(examNoon("2027-03-02"), NOW)).toBe(1);
    expect(daysLeft(examNoon("2027-03-01"), NOW)).toBe(0);
    expect(daysLeft(examNoon("2027-03-19"), NOW)).toBe(18);
  });

  it("spreads first explanations over the first half of the time, in course order", () => {
    const plan = planFor(topics(12), "Physics", examNoon("2027-03-19"), NOW);
    expect(plan.map((c) => dayOf(c.dueAt))).toEqual([0, 0, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8]);
    expect(plan.every((c, i) => !i || c.dueAt > plan[i - 1].dueAt || dayOf(c.dueAt) === 0)).toBe(true);
  });

  it("does everything today when the exam is tomorrow", () => {
    expect(new Set(planFor(topics(5), "Quiz", examNoon("2027-03-02"), NOW).map((c) => dayOf(c.dueAt)))).toEqual(new Set([0]));
  });

  it("schedules nothing on or after the exam, each topic once a day at most, and returns to every topic", () => {
    for (const [n, date] of [[1, "2027-03-02"], [4, "2027-03-05"], [12, "2027-03-19"], [40, "2027-04-20"], [30, "2027-12-01"]] as const) {
      const at = examNoon(date);
      const days = agenda({ at, concepts: planFor(topics(n), "X", at, NOW) }, NOW);
      expect(days).toHaveLength(daysLeft(at, NOW));
      expect(days.at(-1)!.at).toBeLessThan(examMidnight(at));
      const times = new Map<string, number>();
      for (const d of days) {
        const ids = [...d.first, ...d.again].map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
        ids.forEach((id) => times.set(id, (times.get(id) ?? 0) + 1));
      }
      expect(times.size).toBe(n);
      expect(days.flatMap((d) => d.first)).toHaveLength(n);
      if (days.length > 7) expect(Math.min(...times.values())).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the ladder of topics explained before, and pulls their next review inside the plan", () => {
    const old = explained({ ...newConcept("o", "Old", null, NOW), stage: 4 }, NOW - 2 * DAY_MS);
    const [c] = planFor([old], "X", examNoon("2027-03-11"), NOW);
    expect(c.stage).toBe(old.stage);
    expect(c.dueAt).toBeLessThan(examMidnight(examNoon("2027-03-11")));
  });

  it("notices missed days and shares the rest out again without touching what's done", () => {
    const at = examNoon("2027-03-19");
    const plan = planFor(topics(6), "X", at, NOW);
    const later = NOW + 4 * DAY_MS;
    const mixed = [explained(plan[0], NOW), ...plan.slice(1)];
    expect(behind(plansIn(mixed)[0], later)).toBe(2);
    const again = spread(mixed, at, later);
    expect(again[0]).toEqual(mixed[0]);
    expect(behind(plansIn(again)[0], later)).toBe(0);
    expect(Math.max(...again.slice(1).map((c) => c.dueAt))).toBeLessThan(startOfDay(later, learningDays(at, later)));
  });

  it("groups by exam, and a topic given its own date leaves the plan", () => {
    const at = examNoon("2027-03-19");
    const all = [...planFor(topics(2), "Physics", at, NOW), ...planFor([newConcept("z", "Z", null, NOW)], "Maths", examNoon("2027-03-10"), NOW)];
    expect(plansIn(all).map((p) => [p.exam, p.concepts.length])).toEqual([["Maths", 1], ["Physics", 2]]);
    expect(setNeedBy(all[0], at, NOW).exam).toBe("Physics");
    expect(setNeedBy(all[0], at + 3 * DAY_MS, NOW).exam).toBeNull();
    expect(explained(all[0], NOW).exam).toBe("Physics");
  });

  it("writes a calendar other apps can read", () => {
    const at = examNoon("2027-03-19");
    const cs = planFor([newConcept("a", "Gauss; flux, and é".repeat(6), null, NOW), ...topics(4)], "Physics, part 1", at, NOW);
    const ics = toCalendar({ exam: "Physics, part 1", at, concepts: cs }, NOW, "https://x.test/notebook");
    const lines = ics.split("\r\n");
    expect(lines.every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    const flat = ics.replace(/\r\n /g, "");
    const events = agenda({ at, concepts: cs }, NOW).filter(load).length + 1;
    expect(flat.match(/BEGIN:VEVENT/g)).toHaveLength(events);
    expect(new Set(flat.match(/^UID:.*$/gm)).size).toBe(events);
    expect(flat).toContain("SUMMARY:Physics\\, part 1");
    expect(flat).toContain("DTSTART;VALUE=DATE:20270319\r\nDTEND;VALUE=DATE:20270320");
  });
});

describe("restoring a downloaded notebook", () => {
  it("round-trips, and drops what isn't a topic", () => {
    const c = explained(planFor(topics(1), "X", examNoon("2027-03-19"), NOW)[0], NOW);
    expect(parseNotebook(JSON.stringify([c, null, 3, { id: "x" }, { ...c, id: "<b>" }]))).toEqual([c]);
    expect(parseNotebook("nope")).toBeNull();
    expect(parseNotebook('{"a":1}')).toBeNull();
  });
});
