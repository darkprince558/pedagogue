import { activeProvider, complete, offlineReply, parseReply, type ChatMessage } from "@/lib/llm";
import { heuristicJargon } from "@/lib/metrics";
import { ADULT_INDEX, AGE_STOPS, systemPrompt, targetGrade, type Persona } from "@/lib/persona";

export async function GET() {
  return Response.json({ provider: activeProvider() });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { persona: Persona; messages: ChatMessage[] };
  const messages = (body.messages ?? []).filter((m) => m.content?.trim()).slice(-20);
  const persona = body.persona;
  if (!persona || !messages.length || messages[messages.length - 1].role !== "user") {
    return Response.json({ error: "Expected persona and a trailing user message." }, { status: 400 });
  }

  const provider = activeProvider();
  if (!provider) {
    const last = messages[messages.length - 1].content;
    const isChild = persona.ageIndex < ADULT_INDEX && AGE_STOPS[persona.ageIndex] <= 12;
    return Response.json({ ...offlineReply(last, heuristicJargon(last, targetGrade(persona)), isChild), offline: true });
  }

  try {
    const raw = await complete(provider, systemPrompt(persona), messages);
    return Response.json({ ...parseReply(raw), provider });
  } catch (err) {
    console.error(err);
    return Response.json({ error: err instanceof Error ? err.message : "LLM request failed" }, { status: 502 });
  }
}
