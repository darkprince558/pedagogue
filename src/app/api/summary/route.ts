import { activeProvider, completeText, extractJson, type ChatMessage } from "@/lib/llm";
import { heuristicJargon } from "@/lib/metrics";
import { DEFAULT_PERSONA, summaryPrompt, targetGrade, type Persona } from "@/lib/persona";
import type { Summary } from "@/lib/types";

export async function POST(request: Request) {
  const body = (await request.json()) as { persona?: Persona; messages?: ChatMessage[] };
  const persona = { ...DEFAULT_PERSONA, ...body.persona };
  const messages = (body.messages ?? []).filter((m) => m.content?.trim());
  if (!messages.some((m) => m.role === "user")) return Response.json({ error: "Nothing to summarize yet." }, { status: 400 });

  const transcript = messages.map((m) => `${m.role === "user" ? "EXPLAINER" : "LISTENER"}: ${m.content}`).join("\n");
  const provider = activeProvider();

  if (!provider) {
    const userText = messages.filter((m) => m.role === "user").map((m) => m.content).join(" ");
    const summary: Summary = {
      title: persona.topic || "Your explanation",
      sharpened: userText.length > 600 ? `${userText.slice(0, 600)}…` : userText,
      strengths: ["You kept going and answered the listener's questions."],
      gaps: ["Demo mode: add an LLM API key to get a rewritten explanation and real gap analysis."],
      jargon: heuristicJargon(userText, targetGrade(persona)).slice(0, 8),
      nextStep: "Explain it again in half the words, with one concrete example.",
      offline: true,
    };
    return Response.json(summary);
  }

  try {
    const raw = await completeText(provider, summaryPrompt(persona), [{ role: "user", content: transcript.slice(-24000) }]);
    const j = extractJson<Partial<Summary>>(raw);
    if (!j) throw new Error("Model did not return JSON");
    const list = (x: unknown) => (Array.isArray(x) ? x.map(String).slice(0, 8) : []);
    return Response.json({
      title: String(j.title ?? persona.topic ?? "Your explanation"),
      sharpened: String(j.sharpened ?? ""),
      strengths: list(j.strengths),
      gaps: list(j.gaps),
      jargon: list(j.jargon),
      nextStep: String(j.nextStep ?? ""),
    } satisfies Summary);
  } catch (err) {
    console.error(err);
    return Response.json({ error: err instanceof Error ? err.message : "Summary failed" }, { status: 502 });
  }
}
