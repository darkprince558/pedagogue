import { ADULT_INDEX, ageLabel, EXPERTISE, profileOf, type Persona } from "@/lib/persona";

export type Preset = { id: string; name: string; note: string; ageIndex: number; expertise: number };

export const PRESETS: Preset[] = [
  { id: "kid", name: "Eight-year-old", note: "Asks why. Then asks why again.", ageIndex: 6, expertise: 0 },
  { id: "teen", name: "Teenager", note: "Not convinced. Wants the point.", ageIndex: 11, expertise: 1 },
  { id: "adult", name: "Adult", note: "Smart, but new to this.", ageIndex: ADULT_INDEX, expertise: 0 },
  { id: "prof", name: "Professor", note: "Knows the field. Checks every step.", ageIndex: ADULT_INDEX, expertise: 5 },
];

export const presetOf = (p: Persona) => PRESETS.find((x) => x.ageIndex === p.ageIndex && x.expertise === p.expertise) ?? null;

export function listenerName(p: Persona): string {
  const preset = presetOf(p);
  if (preset) return preset.name;
  const age = p.ageIndex >= ADULT_INDEX ? "Adult" : `${ageLabel(p.ageIndex).split(" ")[0]}-year-old`;
  return p.expertise ? `${age}, ${EXPERTISE[p.expertise].label.toLowerCase()}` : age;
}

/** "an eight-year-old", "a teenager". */
export function aListener(p: Persona): string {
  const n = listenerName(p).toLowerCase();
  return `${/^(a|e|8|18)/.test(n) ? "an" : "a"} ${n}`;
}

export const figureOf = (p: Pick<Persona, "ageIndex" | "expertise">) => ({ tier: profileOf(p as Persona).ageTier, glasses: p.expertise >= 4 });

/** How loose the handwriting is, by age tier. */
export const informality = { six: 100, middle: 72, high: 34, adult: 0 } as const;
