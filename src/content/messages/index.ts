/**
 * Age-tiered UI copy. Tiers come from the listener's age (delivery: voice, vocabulary, sentence length);
 * combos come from age × expertise (content: a young expert asks deep things in simple words, an older
 * novice is a grown-up who is openly new to the topic). See listener-profile.ts for the mapping:
 *
 *   age ≤ 6 → six · 7–12 → middle · 13–17 → high · 18+ (the "Adult" stop) → adult
 *   young-expert: under 13 at STEM/PhD expertise, or 6 and under at high-school/college
 *   older-novice: 13+ with no background or middle-school expertise
 *
 * Use `useLine` in components (SSR-safe) and `pickLine` in event handlers.
 */
import adult from "./adult";
import high from "./high";
import middle from "./middle";
import six from "./six";
import type { AgeTier, TierLibrary } from "./types";

export const TIERS = ["six", "middle", "high", "adult"] as const satisfies readonly AgeTier[];

export const LIBRARY: Record<AgeTier, TierLibrary> = { six, middle, high, adult };

export { pickLine, tierFor, type LineSelector } from "./picker";
export { useLine } from "./use-line";
export type { LineVars, MessageContext } from "./types";
