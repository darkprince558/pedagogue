import { jargonGrade, listenerProfile, type ListenerProfile } from "./listener-profile";

export const AGE_STOPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18] as const;
export const ADULT_INDEX = AGE_STOPS.length - 1;

export const EXPERTISE = [
  { label: "No background", short: "none", blurb: "knows nothing about the subject" },
  { label: "Middle school", short: "middle school", blurb: "basic arithmetic and everyday science" },
  { label: "High school", short: "high school", blurb: "algebra, intro physics, chemistry and biology" },
  { label: "College student", short: "college", blurb: "educated but not a specialist in this subject" },
  { label: "Engineering / math major", short: "STEM major", blurb: "calculus, linear algebra, physics, some coding and proofs" },
  { label: "PhD / domain expert", short: "expert", blurb: "deep expertise in this exact field; will probe rigor and edge cases" },
] as const;

export type Mode = "explain" | "quiz";

export type Persona = {
  ageIndex: number;
  expertise: number;
  topic: string;
  mode: Mode;
};

export const DEFAULT_PERSONA: Persona = { ageIndex: 6, expertise: 0, topic: "", mode: "explain" };

export function ageOf(p: Persona): number {
  return p.ageIndex >= ADULT_INDEX ? 30 : AGE_STOPS[p.ageIndex];
}

export function ageLabel(ageIndex: number): string {
  return ageIndex >= ADULT_INDEX ? "Adult" : `${AGE_STOPS[ageIndex]} years old`;
}

export function personaName(p: Persona): string {
  const who = p.ageIndex >= ADULT_INDEX ? "Adult" : `${AGE_STOPS[p.ageIndex]}-year-old`;
  return p.expertise === 0 ? who : `${who} · ${EXPERTISE[p.expertise].label}`;
}

export function isChild(p: Persona): boolean {
  return ageOf(p) <= 12;
}

export function profileOf(p: Persona): ListenerProfile {
  return listenerProfile(ageOf(p), p.expertise);
}

/** Grade level of vocabulary the persona already knows; see `jargonGrade` for the blend rule. */
export function targetGrade(p: Persona): number {
  return jargonGrade(ageOf(p), p.expertise);
}
