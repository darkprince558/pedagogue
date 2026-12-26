import { charge, guard, refundOnError } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { engineFor } from "@/server/own-ai";
import { SummaryBody } from "@/server/schemas";
import { summarize } from "@/server/services/summary";

export const POST = route(async (request) => {
  const [body, identity] = await Promise.all([readJson(request, SummaryBody), guard(request, "summary")]);
  const { engine, own } = await engineFor(request);
  const refund = engine && !own ? (await charge(request, identity, "summary", { llm: true })).refund : undefined;
  return json(await refundOnError(refund, () => summarize(engine, body.persona, body.messages, request.signal, body.notes)));
});
