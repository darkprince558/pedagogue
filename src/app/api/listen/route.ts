import { activeProvider, streamText, type ChatMessage } from "@/lib/llm";
import { offlineListenerText, offlineStream } from "@/lib/offline";
import { DEFAULT_PERSONA, systemPrompt, type Persona } from "@/lib/persona";
import { consumeTurn } from "@/lib/usage";

const MAX_MESSAGES = 60;

export async function POST(request: Request) {
  const body = (await request.json()) as { persona?: Persona; messages?: ChatMessage[]; speculative?: boolean };
  const persona = { ...DEFAULT_PERSONA, ...body.persona };
  const all = (body.messages ?? []).filter((m) => m.content?.trim());
  if (!all.length || all[all.length - 1].role !== "user") {
    return Response.json({ error: "Expected a trailing user message." }, { status: 400 });
  }
  // Keep the opening of the session plus the most recent turns so memory survives long sessions.
  const messages = all.length > MAX_MESSAGES ? [...all.slice(0, 4), ...all.slice(-(MAX_MESSAGES - 4))] : all;

  const provider = activeProvider();
  const headers: Record<string, string> = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

  // Speculative requests (pre-generation while the user is talking) are only counted if adopted, via /api/usage.
  if (provider && !body.speculative) {
    const usage = await consumeTurn();
    if (!usage) return Response.json({ error: "limit", message: "You've reached today's free limit." }, { status: 429 });
    headers["X-Usage"] = `${usage.used}/${usage.limit}`;
  }

  if (!provider) {
    headers["X-Listener"] = "offline";
    return new Response(offlineStream(offlineListenerText(persona, messages)), { headers });
  }

  try {
    const stream = await streamText(provider, systemPrompt(persona), messages, request.signal);
    headers["X-Listener"] = provider;
    return new Response(stream, { headers });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "llm", message: err instanceof Error ? err.message : "LLM request failed" }, { status: 502 });
  }
}
