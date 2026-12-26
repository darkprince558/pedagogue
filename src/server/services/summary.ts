import "server-only";
import { findTopic, topicBySlug } from "@/content/topics";
import { conversationCoverage } from "@/lib/coverage";
import { heuristicJargon } from "@/lib/metrics";
import { ageOf, targetGrade, type Persona } from "@/lib/persona";
import type { Summary } from "@/lib/types";
import { containsPromptLeak } from "../guardrails";
import type { ChatMessage } from "../history";
import { sanitizeTopic, summarySystemPrompt, summaryTranscript } from "../prompts";
import { topicContext } from "./listener";
import { completeText, engineName, extractJson, UpstreamError, type Engine } from "../providers/llm";

export function offlineSummary(persona: Persona, messages: ChatMessage[]): Summary {
  const userText = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ");
  const topic = topicBySlug(persona.topic) ?? findTopic(persona.topic || userText);
  if (topic) {
    // The library knows what a full explanation contains, so gaps are real even without a model.
    const c = conversationCoverage(topic, messages);
    const voice = ageOf(persona) <= 12 ? "teen" : "adult";
    return {
      title: topic.title,
      sharpened: topic.keyPoints.map((k) => k.point).join(" "),
      strengths: topic.keyPoints.filter((k) => c.covered.includes(k.id)).map((k) => k.point).slice(0, 3),
      gaps: topic.keyPoints.filter((k) => c.missing.includes(k.id)).map((k) => k.ask[voice]).slice(0, 3),
      corrections: topic.misconceptions.filter((m) => c.misconceptions.includes(m.id)).map((m) => m.right),
      jargon: heuristicJargon(userText, targetGrade(persona)).slice(0, 5),
      nextStep: "Explain it again from the top without looking at anything, and start with the first loose end.",
      offline: true,
    };
  }
  return {
    title: sanitizeTopic(persona.topic) || "Your explanation",
    sharpened: "",
    strengths: [],
    gaps: [],
    jargon: heuristicJargon(userText, targetGrade(persona)).slice(0, 8),
    nextStep: "Explain it again in half the words, with one concrete example.",
    offline: true,
  };
}

const text = (x: unknown, max: number) => {
  const s = typeof x === "string" ? x.trim() : "";
  return containsPromptLeak(s) ? "" : s.slice(0, max);
};
const list = (x: unknown, n: number) =>
  (Array.isArray(x) ? x : [])
    .map((v) => text(v, 300))
    .filter(Boolean)
    .slice(0, n);

/** Repairs a model summary into the Summary shape with length caps; drops anything echoing the prompt. */
export function repairSummary(raw: unknown, persona: Persona): Summary {
  const j = (raw ?? {}) as Record<string, unknown>;
  return {
    title: text(j.title, 80) || sanitizeTopic(persona.topic) || "Your explanation",
    sharpened: text(j.sharpened, 2000),
    strengths: list(j.strengths, 3),
    gaps: list(j.gaps, 3),
    corrections: list(j.corrections, 3),
    jargon: list(j.jargon, 8),
    nextStep: text(j.nextStep, 400),
  };
}

export async function summarize(provider: Engine | null, persona: Persona, messages: ChatMessage[], signal: AbortSignal, notes?: string): Promise<Summary> {
  if (!provider) return offlineSummary(persona, messages);
  const raw = await completeText(provider, summarySystemPrompt(persona, { keyPoints: topicContext(persona).keyPoints, notes }), [{ role: "user", content: summaryTranscript(messages) }], { signal });
  const j = extractJson<Record<string, unknown>>(raw);
  if (!j) throw new UpstreamError(engineName(provider), "bad_response", null, "summary was not JSON");
  return repairSummary(j, persona);
}
