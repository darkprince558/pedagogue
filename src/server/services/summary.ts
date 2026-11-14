import "server-only";
import { heuristicJargon } from "@/lib/metrics";
import { targetGrade, type Persona } from "@/lib/persona";
import type { Summary } from "@/lib/types";
import { containsPromptLeak } from "../guardrails";
import type { ChatMessage } from "../history";
import { sanitizeTopic, summarySystemPrompt, summaryTranscript } from "../prompts";
import { completeText, extractJson, UpstreamError, type Provider } from "../providers/llm";

export function offlineSummary(persona: Persona, messages: ChatMessage[]): Summary {
  const userText = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ");
  return {
    title: sanitizeTopic(persona.topic) || "Your explanation",
    sharpened: userText.length > 600 ? `${userText.slice(0, 600)}…` : userText,
    strengths: ["You kept going and answered the listener's questions."],
    gaps: ["Demo mode: add an LLM API key to get a rewritten explanation and real gap analysis."],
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
    jargon: list(j.jargon, 8),
    nextStep: text(j.nextStep, 400),
  };
}

export async function summarize(provider: Provider | null, persona: Persona, messages: ChatMessage[], signal: AbortSignal): Promise<Summary> {
  if (!provider) return offlineSummary(persona, messages);
  const raw = await completeText(provider, summarySystemPrompt(persona), [{ role: "user", content: summaryTranscript(messages) }], { signal });
  const j = extractJson<Record<string, unknown>>(raw);
  if (!j) throw new UpstreamError(provider, "bad_response", null, "summary was not JSON");
  return repairSummary(j, persona);
}
