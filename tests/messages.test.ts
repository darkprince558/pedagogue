import { beforeEach, describe, expect, it } from "vitest";
import { LIBRARY, TIERS } from "@/content/messages";
import { bannedHits } from "@/content/messages/banned";
import { pickLine, resetBags, tierFor } from "@/content/messages/picker";
import { COMBO_CONTEXTS, CONTEXTS, TIER_COMBOS, type MessageContext } from "@/content/messages/types";
import { crossTierDuplicates, validateTier } from "@/content/messages/validate";

describe.each(TIERS)("%s tier", (tier) => {
  it("passes uniqueness, minimum-count, length, variable and cheesiness checks", () => {
    expect(validateTier(tier, LIBRARY[tier])).toEqual([]);
  });
});

describe("library", () => {
  it("has no line shared between tiers", () => {
    expect(crossTierDuplicates(LIBRARY)).toEqual([]);
  });

  it("is a few thousand lines", () => {
    const total = TIERS.reduce(
      (s, t) =>
        s +
        Object.values(LIBRARY[t].base).reduce((a, l) => a + l.length, 0) +
        COMBO_CONTEXTS.reduce((a, c) => a + (LIBRARY[t].combos[TIER_COMBOS[t]]?.[c]?.length ?? 0), 0),
      0,
    );
    expect(total).toBeGreaterThanOrEqual(3000);
  });

  it("flags cheesy lines", () => {
    expect(bannedHits("You totally nailed it!!")).toContain("nailed it");
    expect(bannedHits("Great, let's go 🚀")).toContain("emoji");
    expect(bannedHits("Okay, I think I see it.")).toEqual([]);
  });
});

describe("pickLine", () => {
  beforeEach(() => resetBags());

  it("maps the persona sliders onto tiers and combos", () => {
    expect(tierFor({ ageIndex: 4, expertise: 0 })).toEqual({ tier: "six", combo: "matched" });
    expect(tierFor({ ageIndex: 4, expertise: 5 })).toEqual({ tier: "six", combo: "young-expert" });
    expect(tierFor({ ageIndex: 7, expertise: 0 })).toEqual({ tier: "middle", combo: "matched" });
    expect(tierFor({ ageIndex: 11, expertise: 3 })).toEqual({ tier: "high", combo: "matched" });
    expect(tierFor({ ageIndex: 12, expertise: 0 })).toEqual({ tier: "adult", combo: "older-novice" });
  });

  it("doesn't repeat a line until the bag is exhausted", () => {
    const ctx: MessageContext = "nextHint";
    const pool = LIBRARY.high.base[ctx];
    const seen = new Set(pool.map(() => pickLine({ tier: "high", combo: "matched" }, ctx)));
    expect(seen.size).toBe(pool.length);
    const next = pickLine({ tier: "high", combo: "matched" }, ctx);
    expect(pool).toContain(next);
  });

  it("prefers combo lines and falls back to the base tier", () => {
    const combo = LIBRARY.six.combos["young-expert"]!.following!;
    expect(combo).toContain(pickLine({ tier: "six", combo: "young-expert" }, "following"));
    expect(LIBRARY.six.base.nextHint).toContain(pickLine({ tier: "six", combo: "young-expert" }, "nextHint"));
  });

  it("fills variables and skips lines whose optional variables are missing", () => {
    for (let i = 0; i < 80; i++) {
      const line = pickLine({ tier: "adult", combo: "matched" }, "startHint");
      expect(line).not.toMatch(/\{topic\}/);
    }
    const flagged = pickLine({ tier: "middle", combo: "matched" }, "jargonFlagged", { terms: "osmosis" });
    expect(flagged).toContain("osmosis");
  });

  it("covers every context for every tier", () => {
    for (const tier of TIERS)
      for (const ctx of Object.keys(CONTEXTS) as MessageContext[]) {
        const line = pickLine({ tier, combo: "matched" }, ctx, { terms: "x", term: "x", n: 2, claim: "x", wpm: 170, range: "110–140", filler: "like", listener: "a 6-year-old", topic: "tides" });
        expect(line.length).toBeGreaterThan(0);
      }
  });
});
