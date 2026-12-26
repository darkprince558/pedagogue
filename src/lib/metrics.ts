const FILLERS = [
  "you know",
  "i mean",
  "kind of",
  "sort of",
  "um",
  "uh",
  "uhm",
  "erm",
  "hmm",
  "like",
  "basically",
  "actually",
  "literally",
  "so yeah",
];

// Words that look long but nearly everyone knows; don't count them as jargon.
const COMMON_LONG = new Set([
  "everything", "everybody", "everyone", "something", "somebody", "anything", "important",
  "different", "basically", "actually", "literally", "probably", "interesting", "understand",
  "remember", "together", "beautiful", "family", "another", "already", "usually", "really",
  "especially", "definitely", "information", "computer", "example", "animal", "anybody",
  "whatever", "television", "hamburger", "dinosaur", "electricity", "telephone",
  "speedometer", "thermometer", "calculator", "temperature", "bicycle", "motorcycle", "helicopter",
  "microwave", "refrigerator", "elevator", "difference", "opposite", "happening", "happened", "suddenly",
  "gradually", "eventually", "imagine", "exactly", "finally", "completely", "immediately", "yesterday",
  "tomorrow", "however", "whenever", "wherever", "direction", "position", "question", "necessary",
  "possible", "impossible", "ordinary", "continue", "similar", "separate", "obviously", "generally",
]);

export function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "")
    .match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

export function countFillers(text: string): { total: number; top: [string, number][] } {
  const t = ` ${words(text).join(" ")} `;
  const counts = new Map<string, number>();
  for (const f of FILLERS) {
    const n = t.split(` ${f} `).length - 1;
    if (n) counts.set(f, n);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { total: top.reduce((s, [, n]) => s + n, 0), top };
}

/** Flesch-Kincaid grade level. Speech has no punctuation, so cap sentence length estimates. */
export function gradeLevel(text: string): number {
  const ws = words(text);
  if (ws.length < 8) return 0;
  const punctuated = (text.match(/[.!?]+/g) ?? []).length;
  const sentences = Math.max(punctuated, Math.ceil(ws.length / 18), 1);
  const syl = ws.reduce((s, w) => s + syllables(w), 0);
  const g = 0.39 * (ws.length / sentences) + 11.8 * (syl / ws.length) - 15.59;
  return Math.max(0, Math.round(g * 10) / 10);
}

/** Heuristic jargon: long, multi-syllable or technical-looking words. The LLM refines this per persona. */
export function heuristicJargon(text: string, grade: number): string[] {
  // Grade 14+ means a STEM or domain-expert listener, who knows long field terms.
  const minSyl = grade <= 3 ? 3 : grade <= 8 ? 4 : grade < 14 ? 5 : 7;
  const found = new Set<string>();
  for (const raw of text.match(/[A-Za-z][A-Za-z0-9'-]*/g) ?? []) {
    const w = raw.toLowerCase();
    if (COMMON_LONG.has(w)) continue;
    const acronym = /^[A-Z]{2,6}s?$/.test(raw) && grade < 14;
    const technical = /(tion|ism|ity|ology|ometry|ivity|ential|ization|aic|ase|ide)$/.test(w) && w.length > 8;
    if (acronym || syllables(w) >= minSyl || (technical && grade < 12)) found.add(raw);
  }
  return [...found];
}

export type TurnMetrics = {
  wordCount: number;
  wpm: number | null;
  fillers: number;
  fillerTop: [string, number][];
  grade: number;
  jargon: string[];
};

export function analyze(text: string, durationMs: number | null, personaGrade: number): TurnMetrics {
  const ws = words(text);
  const f = countFillers(text);
  const minutes = durationMs ? durationMs / 60000 : 0;
  return {
    wordCount: ws.length,
    wpm: minutes > 0.04 && ws.length >= 5 ? Math.round(ws.length / minutes) : null,
    fillers: f.total,
    fillerTop: f.top,
    grade: gradeLevel(text),
    jargon: heuristicJargon(text, personaGrade),
  };
}

/** Comfortable speaking pace range for a listener of this grade level. */
export function paceRange(personaGrade: number): [number, number] {
  if (personaGrade <= 2) return [90, 120];
  if (personaGrade <= 6) return [110, 140];
  return [120, 165];
}

export function coachingTips(m: TurnMetrics, personaGrade: number): string[] {
  const tips: string[] = [];
  const [lo, hi] = paceRange(personaGrade);
  if (m.wpm !== null) {
    if (m.wpm > hi) tips.push(`Slow down: ${m.wpm} wpm is fast for this listener (aim ${lo}–${hi}).`);
    else if (m.wpm < lo - 25) tips.push(`You can pick up the pace a bit (${m.wpm} wpm, aim ${lo}–${hi}).`);
  }
  const fillerRate = m.wordCount ? m.fillers / m.wordCount : 0;
  if (m.fillers >= 3 || fillerRate > 0.06)
    tips.push(`${m.fillers} filler word${m.fillers === 1 ? "" : "s"}${m.fillerTop[0] ? ` (mostly "${m.fillerTop[0][0]}")` : ""}. Try pausing instead.`);
  if (m.grade > personaGrade + 2)
    tips.push(
      `Reading level ~grade ${m.grade}; this listener follows ${personaGrade ? `~grade ${personaGrade}` : "very simple words"}. Use shorter words and sentences.`,
    );
  if (m.jargon.length) tips.push(`Possible jargon: ${m.jargon.slice(0, 4).join(", ")}. Define it or swap for everyday words.`);
  return tips;
}
