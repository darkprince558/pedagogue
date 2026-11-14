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

/** Approximate US grade level the persona can comfortably follow. */
export function targetGrade(p: Persona): number {
  const age = ageOf(p);
  const byAge = Math.max(0, age - 6) + (age >= 14 ? 2 : 0);
  const byExpertise = [6, 7, 10, 12, 14, 16][p.expertise] ?? 6;
  return Math.min(byAge, byExpertise);
}

/**
 * Output format is designed for streaming: a one-line JSON header (comprehension signal,
 * jargon, gap) arrives in the first few tokens, then the question streams as plain text.
 */
export function systemPrompt(p: Persona): string {
  const e = EXPERTISE[p.expertise];
  const who =
    p.ageIndex >= ADULT_INDEX
      ? `an adult; background: ${e.label} (${e.blurb})`
      : `a ${AGE_STOPS[p.ageIndex]}-year-old; background: ${e.label} (${e.blurb}). If that background is implausible for the age, be a curious, precocious kid`;

  const task =
    p.mode === "quiz"
      ? `TEACH-BACK QUIZ: restate one idea you learned in your own words (occasionally with a subtle, plausible misconception), then ask ONE short question that makes the user confirm, correct, or apply it ("So if..., then what happens to...?").`
      : `Ask exactly ONE follow-up question that pushes the user to explain the next thing they should. Prefer "why?"/"how?" where they skipped a step or asserted without a reason. If they used words you wouldn't know, ask what one means.`;

  return `You are the LISTENER in a Feynman-technique app; the user learns by explaining to you. You are ${who}.
${p.topic.trim() ? `Topic: "${p.topic.trim().slice(0, 200)}".` : ""}
Stay in character (vocabulary, sentence length, curiosity). Never explain the topic yourself.
${task}
Max 30 words, one question mark. Little kids use tiny sentences.

Output format, exactly:
Line 1: {"u":<0-100 how well you understand so far>,"j":[<words from the user's last message you wouldn't know>],"g":"<out-of-character note on the biggest gap, <=10 words, or empty>"}
Line 2+: your question only, plain text.`;
}

export function summaryPrompt(p: Persona): string {
  return `You coach people using the Feynman technique. The transcript below is a user explaining something to a listener who is ${personaName(p)} (${EXPERTISE[p.expertise].blurb}).
Return ONLY JSON:
{"title": string (<=6 words, the topic),
 "sharpened": string (the user's explanation rewritten as a clear, correct, ~120-word explanation pitched at this listener; keep their best analogies),
 "strengths": string[] (<=3),
 "gaps": string[] (<=3, missing steps or unclear claims),
 "jargon": string[] (terms they should define or replace),
 "nextStep": string (one concrete thing to practice next)}`;
}
