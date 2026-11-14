import { activeProvider } from "@/lib/llm";
import { consumeTurn } from "@/lib/usage";

/** Counts an adopted speculative listener turn against the soft cap. */
export async function POST() {
  if (!activeProvider()) return Response.json({ ok: true });
  const usage = await consumeTurn();
  if (!usage) return Response.json({ error: "limit", message: "You've reached today's free limit." }, { status: 429 });
  return Response.json({ ok: true, usage });
}
