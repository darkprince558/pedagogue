/**
 * How the two persona sliders combine. Pure and client-safe.
 *
 * Blend rule: AGE controls delivery (vocabulary, sentence length, tone, attention span, how they
 * ask); EXPERTISE controls content (what they already know, which terms are jargon to them, how
 * deep the question goes). Neither dimension overrides the other: a 5-year-old at PhD level is a
 * precocious kid asking deep questions in simple words; an adult with no background speaks like
 * an adult but needs every term explained.
 */

export type AgeTier = "six" | "middle" | "high" | "adult";
export type ExpertiseBand = "novice" | "informed" | "expert";
export type Combo = "matched" | "young-expert" | "older-novice";

export type ListenerProfile = {
  age: number;
  expertise: number;
  ageTier: AgeTier;
  expertiseBand: ExpertiseBand;
  combo: Combo;
};

/** Delivery tier from age in years: up to 6, 7-12, 13-17, 18+. */
export function ageTier(age: number): AgeTier {
  if (age <= 6) return "six";
  if (age <= 12) return "middle";
  if (age <= 17) return "high";
  return "adult";
}

/** Content band from the expertise slider (0-5): none/middle school, high school/college, STEM/PhD. */
export function expertiseBand(level: number): ExpertiseBand {
  if (level <= 1) return "novice";
  if (level <= 3) return "informed";
  return "expert";
}

/**
 * `young-expert`: knows more than their age suggests (any expert under 13, or informed at 6 or under).
 * `older-novice`: a teen or adult with no real background. Everything else is `matched`.
 */
export function comboOf(tier: AgeTier, band: ExpertiseBand): Combo {
  if ((band === "expert" && (tier === "six" || tier === "middle")) || (band === "informed" && tier === "six")) return "young-expert";
  if (band === "novice" && (tier === "high" || tier === "adult")) return "older-novice";
  return "matched";
}

export function listenerProfile(age: number, expertise: number): ListenerProfile {
  const tier = ageTier(age);
  const band = expertiseBand(expertise);
  return { age, expertise, ageTier: tier, expertiseBand: band, combo: comboOf(tier, band) };
}

const GRADE_BY_EXPERTISE = [6, 7, 10, 12, 14, 16] as const;

/**
 * Grade level at which words start counting as jargon for this listener. Domain knowledge is
 * content, so it follows expertise: an informed or expert listener knows the field's terms at any
 * age. Only novices fall back to their age's general vocabulary when that is lower.
 */
export function jargonGrade(age: number, expertise: number): number {
  const byExpertise = GRADE_BY_EXPERTISE[Math.max(0, Math.min(5, Math.round(expertise)))];
  if (expertiseBand(expertise) !== "novice") return byExpertise;
  const byAge = Math.max(0, age - 6) + (age >= 14 ? 2 : 0);
  return Math.min(byAge, byExpertise);
}
