import { charge, guard, refundOnError } from "@/server/guard";
import { readJson, route, tooMany } from "@/server/http";
import { activeProvider } from "@/server/providers/llm";
import { hasRemaining, secondsUntilReset, subjectOf } from "@/server/quota";
import { ListenBody } from "@/server/schemas";
import { listenerReply } from "@/server/services/listener";

/**
 * Streams the listener's reply: one JSON header line, then the question.
 * Speculative requests (pre-generation while the user talks) draw from a separate, larger daily
 * budget and are refused once the turn cap is spent; adopting one charges a turn via /api/usage.
 */
export const POST = route(async (request) => {
  const [body, identity] = await Promise.all([readJson(request, ListenBody), guard(request, "listen")]);
  const provider = activeProvider();
  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  };

  let refund: (() => Promise<void>) | undefined;
  if (provider) {
    if (body.speculative) {
      if (!(await hasRemaining("turn", subjectOf(identity)))) throw tooMany(secondsUntilReset(), "daily_limit", "You've reached today's free limit.");
      ({ refund } = await charge(request, identity, "speculative", { llm: true }));
    } else {
      const charged = await charge(request, identity, "turn", { llm: true });
      refund = charged.refund;
      headers["X-Usage"] = `${charged.usage.used}/${charged.usage.limit}`;
    }
  }

  const reply = await refundOnError(refund, () => listenerReply(provider, body.persona, body.messages, request.signal, { notes: body.notes, sketch: body.sketch }));
  headers["X-Listener"] = reply.source;
  return new Response(reply.stream, { headers });
});
