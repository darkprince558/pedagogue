import "server-only";
import { findTopic, topicBySlug } from "@/content/topics";
import type { Topic } from "@/content/topics/types";
import { offlineListenerText, offlineStream } from "@/lib/offline";
import { isChild, type Persona } from "@/lib/persona";
import { config } from "../config";
import { detectManipulation, headerLine, ListenerOutputFilter, sanitizeHistory } from "../guardrails";
import { trimHistory, type ChatMessage } from "../history";
import { listenerSystemPrompt, refusalFor, type ListenerContext } from "../prompts";
import { engineName, streamText, type Engine } from "../providers/llm";

export type ListenerReply = { stream: ReadableStream<Uint8Array>; source: string };

/** Validates model output on the fly and closes as soon as the question is complete. */
export function listenerFilterStream(kid: boolean): TransformStream<string, string> {
  const f = new ListenerOutputFilter(kid);
  return new TransformStream<string, string>({
    transform(chunk, controller) {
      const out = f.push(chunk);
      if (out) controller.enqueue(out);
      if (f.complete) controller.terminate();
    },
    flush(controller) {
      const out = f.end();
      if (out) controller.enqueue(out);
    },
  });
}

/** What a full explanation of a library topic contains, so the model can notice what's missing. */
export function topicContext(persona: Persona): Pick<ListenerContext, "keyPoints" | "misconceptions"> {
  const t: Topic | null | undefined = persona.topic ? (topicBySlug(persona.topic) ?? findTopic(persona.topic)) : null;
  return t ? { keyPoints: t.keyPoints.map((k) => k.point), misconceptions: t.misconceptions.map((m) => m.wrong) } : {};
}

export async function listenerReply(
  provider: Engine | null,
  persona: Persona,
  messages: ChatMessage[],
  signal: AbortSignal,
  extra: { notes?: string; sketch?: string } = {},
): Promise<ListenerReply> {
  const last = messages[messages.length - 1].content;
  const manipulation = detectManipulation(last);
  const kid = isChild(persona);

  if (!provider) {
    const text = manipulation ? `${headerLine({ u: null, j: [], g: "Off-topic request" })}${refusalFor(persona)}` : offlineListenerText(persona, messages);
    return { stream: offlineStream(text), source: "offline" };
  }

  const history = sanitizeHistory(trimHistory(messages), kid);
  const upstream = await streamText(provider, listenerSystemPrompt(persona, manipulation, { ...topicContext(persona), notes: extra.notes, sketch: !!extra.sketch }), history, {
    maxTokens: config.llm.maxTokens.listener,
    signal,
    image: extra.sketch,
  });
  return { stream: upstream.pipeThrough(listenerFilterStream(kid)).pipeThrough(new TextEncoderStream()), source: engineName(provider) };
}
