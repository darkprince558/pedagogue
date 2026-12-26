import { charge, guard, refundOnError } from "@/server/guard";
import { ApiError, readJson, route, tooMany } from "@/server/http";
import { engineFor } from "@/server/own-ai";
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
  const { engine, own } = await engineFor(request);
  // Guessing ahead would spend several requests of their own allowance per answer.
  if (own && body.speculative) throw new ApiError(409, "no_speculation", "Not available with your own AI account.");
  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  };

  let refund: (() => Promise<void>) | undefined;
  if (engine && !own) {
    if (body.speculative) {
      if (!(await hasRemaining("turn", subjectOf(identity)))) throw tooMany(secondsUntilReset(), "daily_limit", "You've reached today's free limit.");
      ({ refund } = await charge(request, identity, "speculative", { llm: true }));
    } else {
      const charged = await charge(request, identity, "turn", { llm: true });
      refund = charged.refund;
      headers["X-Usage"] = `${charged.usage.used}/${charged.usage.limit}`;
    }
  }

  const reply = await refundOnError(refund, () => listenerReply(engine, body.persona, body.messages, request.signal, { notes: body.notes, sketch: body.sketch }));
  headers["X-Listener"] = reply.source;
  return new Response(reply.stream, { headers });
});
