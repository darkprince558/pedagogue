import type { AgeTier } from "./listener-profile";
import { heuristicJargon, words } from "./metrics";
import { profileOf, targetGrade, type Persona } from "./persona";

type Kind = "jargon" | "why" | "deep" | "example";

/** Phrasing by age tier (delivery). Which kind of question is asked comes from expertise (content). */
const PHRASES: Record<AgeTier, Record<Kind, (x: string) => string>> = {
  six: {
    jargon: (t) => `What's "${t}"?`,
    why: (c) => `You said ${c}. Why?`,
    deep: (c) => `How do you know ${c}? What if it didn't?`,
    example: () => "Can you show me with a toy or something?",
  },
  middle: {
    jargon: (t) => `What does "${t}" mean?`,
    why: (c) => `You said ${c}. But why?`,
    deep: (c) => `How do we know ${c}? What if it was different?`,
    example: () => "Can you give me an example?",
  },
  high: {
    jargon: (t) => `Wait, what's "${t}"?`,
    why: (c) => `Okay, but why is it that ${c}?`,
    deep: (c) => `How do we actually know ${c}? Is there a case where it breaks?`,
    example: () => "Got an example?",
  },
  adult: {
    jargon: (t) => `You lost me at "${t}". What does that mean?`,
    why: (c) => `Why is it that ${c}?`,
    deep: (c) => `What's the evidence that ${c}, and where does it break down?`,
    example: () => "Could you give me a concrete example?",
  },
};

/** Rule-based stand-in listener so the app is demoable without an API key. Same wire format as the LLM. */
export function offlineListenerText(p: Persona, history: { role: string; content: string }[]): string {
  const last = history[history.length - 1]?.content ?? "";
  const userTurns = history.filter((m) => m.role === "user").length;
  const profile = profileOf(p);
  const jargon = heuristicJargon(last, targetGrade(p));
  const phrase = PHRASES[profile.ageTier];
  const kid = profile.ageTier === "six" || profile.ageTier === "middle";
  const sentences = last
    .split(/(?<=[.!?])\s+|\s+(?:because|so|and then)\s+/i)
    .map((s) => s.trim().replace(/[.!?]+$/, ""))
    .filter((s) => s.split(/\s+/).length > 3 && s.split(/\s+/).length <= 16);
  const claim = sentences[sentences.length - 1];
  const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

  let q: string;
  if (p.mode === "quiz" && claim) q = kid ? `So ${lower(claim)}? Is that right?` : `Let me check: ${lower(claim)}. What would change if that weren't true?`;
  else if (jargon.length) q = phrase.jargon(jargon[0]);
  else if (claim && profile.expertiseBand === "expert") q = phrase.deep(lower(claim));
  else if (claim && (profile.expertiseBand === "informed" || userTurns % 2 === 1)) q = phrase.why(lower(claim));
  else q = phrase.example("");

  const wc = words(last).length;
  const u = Math.max(10, Math.min(90, 35 + Math.min(wc, 60) - jargon.length * 15 + userTurns * 5));
  const header = { u, j: jargon.slice(0, 4), g: "Demo listener: add an API key for real feedback" };
  return `${JSON.stringify(header)}\n${q}`;
}

export function offlineStream(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const chunks = text.match(/[\s\S]{1,6}/g) ?? [];
  let i = 0;
  return new ReadableStream({
    async pull(controller) {
      if (i >= chunks.length) return controller.close();
      await new Promise((r) => setTimeout(r, i === 0 ? 250 : 18));
      controller.enqueue(enc.encode(chunks[i++]));
    },
  });
}
