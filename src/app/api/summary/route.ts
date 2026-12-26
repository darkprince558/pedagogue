import { charge, guard, refundOnError } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { activeProvider } from "@/server/providers/llm";
import { SummaryBody } from "@/server/schemas";
import { summarize } from "@/server/services/summary";

export const POST = route(async (request) => {
  const [body, identity] = await Promise.all([readJson(request, SummaryBody), guard(request, "summary")]);
  const provider = activeProvider();
  const refund = provider ? (await charge(request, identity, "summary", { llm: true })).refund : undefined;
  return json(await refundOnError(refund, () => summarize(provider, body.persona, body.messages, request.signal, body.notes)));
});
