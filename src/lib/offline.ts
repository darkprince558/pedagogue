import { heuristicJargon, words } from "./metrics";
import { isChild, targetGrade, type Persona } from "./persona";

/** Rule-based stand-in listener so the app is demoable without an API key. Same wire format as the LLM. */
export function offlineListenerText(p: Persona, history: { role: string; content: string }[]): string {
  const last = history[history.length - 1]?.content ?? "";
  const userTurns = history.filter((m) => m.role === "user").length;
  const jargon = heuristicJargon(last, targetGrade(p));
  const kid = isChild(p);
  const sentences = last
    .split(/(?<=[.!?])\s+|\s+(?:because|so|and then)\s+/i)
    .map((s) => s.trim().replace(/[.!?]+$/, ""))
    .filter((s) => s.split(/\s+/).length > 3 && s.split(/\s+/).length <= 16);
  const claim = sentences[sentences.length - 1];
  const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

  let q: string;
  if (p.mode === "quiz" && claim) q = kid ? `So ${lower(claim)}? Is that right?` : `Let me check: ${lower(claim)}. What would change if that weren't true?`;
  else if (jargon.length) q = kid ? `What does "${jargon[0]}" mean?` : `You lost me at "${jargon[0]}". What does that mean?`;
  else if (claim && userTurns % 2 === 1) q = kid ? `You said ${lower(claim)}. But why?` : `Why is it that ${lower(claim)}?`;
  else q = kid ? "Can you give me an example?" : "Could you give me a concrete example?";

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
