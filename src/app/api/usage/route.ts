import { charge, guard } from "@/server/guard";
import { json, route } from "@/server/http";
import { activeProvider } from "@/server/providers/llm";

/** Counts an adopted speculative listener turn against the daily cap. */
export const POST = route(async (request) => {
  if (!activeProvider()) return json({ ok: true });
  const identity = await guard(request, "usage");
  const { usage } = await charge(request, identity, "turn", { llm: false });
  return json({ ok: true, usage });
});
