import { describe, expect, it } from "vitest";
import { ageTier, expertiseBand, jargonGrade, listenerProfile } from "@/lib/listener-profile";

describe("listener profile", () => {
  it("tiers ages", () => {
    expect([2, 5, 6, 7, 9, 12, 13, 16, 17, 18, 30].map(ageTier)).toEqual(["six", "six", "six", "middle", "middle", "middle", "high", "high", "high", "adult", "adult"]);
  });

  it("bands expertise", () => {
    expect([0, 1, 2, 3, 4, 5].map(expertiseBand)).toEqual(["novice", "novice", "informed", "informed", "expert", "expert"]);
  });

  it.each([
    [5, 5, "young-expert"],
    [9, 4, "young-expert"],
    [5, 2, "young-expert"],
    [9, 2, "matched"],
    [5, 0, "matched"],
    [16, 3, "matched"],
    [16, 0, "older-novice"],
    [30, 0, "older-novice"],
    [30, 1, "older-novice"],
    [30, 5, "matched"],
  ] as const)("age %i, expertise %i is %s", (age, expertise, combo) => {
    expect(listenerProfile(age, expertise).combo).toBe(combo);
  });

  it("jargon follows expertise, not min(age, expertise), once the listener knows the field", () => {
    expect(jargonGrade(5, 5)).toBe(16);
    expect(jargonGrade(30, 0)).toBe(6);
    expect(jargonGrade(5, 0)).toBe(0);
    expect(jargonGrade(9, 2)).toBe(10);
    expect(jargonGrade(9, 1)).toBe(3);
  });
});
