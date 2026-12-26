import { charge, guard, refundOnError } from "@/server/guard";
import { ApiError, json, readJson, route } from "@/server/http";
import { engineFor } from "@/server/own-ai";
import { TopicsBody } from "@/server/schemas";
import { pickTopics } from "@/server/services/topics";

/** Picks the topics out of someone's course material. The text is passed on to the AI and not kept. */
export const POST = route(async (request) => {
  const [body, identity] = await Promise.all([readJson(request, TopicsBody), guard(request, "summary")]);
  const { engine, own } = await engineFor(request);
  if (!engine) throw new ApiError(409, "no_model", "No AI model is connected here.");
  const refund = own ? undefined : (await charge(request, identity, "summary", { llm: true })).refund;
  return json({ topics: await refundOnError(refund, () => pickTopics(engine, body.text, request.signal)) });
});
