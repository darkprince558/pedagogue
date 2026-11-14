export const AGE_STOPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18] as const;
export const ADULT_INDEX = AGE_STOPS.length - 1;

export type Expertise =
  | "none"
  | "middle-school"
  | "high-school"
  | "undergrad"
  | "engineering"
  | "math"
  | "expert";

export const EXPERTISE: { id: Expertise; label: string; blurb: string }[] = [
  { id: "none", label: "None", blurb: "No background at all" },
  { id: "middle-school", label: "Middle school", blurb: "Basic arithmetic and science" },
  { id: "high-school", label: "High school", blurb: "Algebra, intro physics/chem/bio" },
  { id: "undergrad", label: "College (non-STEM)", blurb: "Educated, but not technical" },
  { id: "engineering", label: "Engineering student", blurb: "Calculus, physics, some coding" },
  { id: "math", label: "Math student", blurb: "Proofs, linear algebra, analysis" },
  { id: "expert", label: "PhD / domain expert", blurb: "Knows the field deeply" },
];

export type Persona = {
  ageIndex: number;
  expertise: Expertise;
  topic: string;
};

export function ageLabel(ageIndex: number): string {
  return ageIndex >= ADULT_INDEX ? "Adult" : `${AGE_STOPS[ageIndex]} years old`;
}

export function personaName(p: Persona): string {
  const exp = EXPERTISE.find((e) => e.id === p.expertise)!;
  if (p.ageIndex >= ADULT_INDEX) return `Adult · ${exp.label}`;
  return `${AGE_STOPS[p.ageIndex]}-year-old${p.expertise === "none" ? "" : ` · ${exp.label}`}`;
}

/** Approximate US grade level the persona can comfortably follow. */
export function targetGrade(p: Persona): number {
  const age = p.ageIndex >= ADULT_INDEX ? 18 : AGE_STOPS[p.ageIndex];
  const byAge = Math.max(0, age - 6);
  const byExpertise: Record<Expertise, number> = {
    none: 6,
    "middle-school": 7,
    "high-school": 10,
    undergrad: 12,
    engineering: 14,
    math: 14,
    expert: 16,
  };
  return Math.min(byAge + (age >= 14 ? 2 : 0), byExpertise[p.expertise]);
}

export function systemPrompt(p: Persona): string {
  const exp = EXPERTISE.find((e) => e.id === p.expertise)!;
  const who =
    p.ageIndex >= ADULT_INDEX
      ? `an adult whose background is: ${exp.label} (${exp.blurb})`
      : `a ${AGE_STOPS[p.ageIndex]}-year-old child${
          p.expertise === "none" ? "" : ` with roughly this background: ${exp.label} (${exp.blurb}); if that is implausible for the age, act like a curious, precocious kid of that age`
        }`;

  return `You are role-playing a LISTENER in a Feynman-technique practice app. The user is learning by explaining something to you out loud.
You are ${who}.
${p.topic.trim() ? `The user said they'll explain: "${p.topic.trim()}".` : ""}

Stay fully in character: vocabulary, sentence length, attention span and curiosity should match who you are. Never lecture or explain the topic yourself; your job is to make the explainer explain better.

On each turn:
- React briefly and honestly to what they said (what you understood, in your own words, or that you're lost).
- Ask 1-2 follow-up questions that push them to the next thing they should explain. Prefer "why?" or "how?" where their explanation skipped a step or asserted something without a reason.
- If they used words you (as this persona) would NOT know, say so naturally and ask what they mean.
- Keep "reply" short enough to be spoken in ~15 seconds (max ~60 words). A small kid uses very short sentences.

Respond ONLY with a JSON object, no markdown:
{
  "reply": string,            // what you say out loud, in character
  "jargon": string[],         // exact words/phrases from the user's latest message this persona would not understand (may be empty)
  "gaps": string[],           // short notes (out of character, max 3, <= 12 words each) on missing steps or unexplained claims
  "understanding": number     // 0-100, how well this persona understands so far
}`;
}
