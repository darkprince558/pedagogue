import "server-only";
import { offlineListenerText, offlineStream } from "@/lib/offline";
import { isChild, type Persona } from "@/lib/persona";
import { config } from "../config";
import { detectManipulation, headerLine, ListenerOutputFilter, sanitizeHistory } from "../guardrails";
import { trimHistory, type ChatMessage } from "../history";
import { listenerSystemPrompt, refusalFor } from "../prompts";
import { streamText, type Provider } from "../providers/llm";

export type ListenerReply = { stream: ReadableStream<Uint8Array>; source: Provider | "offline" };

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

export async function listenerReply(
  provider: Provider | null,
  persona: Persona,
  messages: ChatMessage[],
  signal: AbortSignal,
): Promise<ListenerReply> {
  const last = messages[messages.length - 1].content;
  const manipulation = detectManipulation(last);
  const kid = isChild(persona);

  if (!provider) {
    const text = manipulation ? `${headerLine({ u: null, j: [], g: "Off-topic request" })}${refusalFor(persona)}` : offlineListenerText(persona, messages);
    return { stream: offlineStream(text), source: "offline" };
  }

  const history = sanitizeHistory(trimHistory(messages), kid);
  const upstream = await streamText(provider, listenerSystemPrompt(persona, manipulation), history, {
    maxTokens: config.llm.maxTokens.listener,
    signal,
  });
  return { stream: upstream.pipeThrough(listenerFilterStream(kid)).pipeThrough(new TextEncoderStream()), source: provider };
}
