import "server-only";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Provider = "openai" | "anthropic";

export function activeProvider(): Provider | null {
  const forced = process.env.LLM_PROVIDER?.toLowerCase();
  if (forced === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (forced === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

const openaiModel = () => process.env.OPENAI_MODEL ?? "gpt-4o-mini";
const anthropicModel = () => process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5";

async function request(provider: Provider, system: string, messages: ChatMessage[], stream: boolean, maxTokens: number, signal?: AbortSignal) {
  const res =
    provider === "openai"
      ? await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/chat/completions`, {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({
            model: openaiModel(),
            stream,
            max_tokens: maxTokens,
            temperature: 0.7,
            messages: [{ role: "system", content: system }, ...messages],
          }),
        })
      : await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.ANTHROPIC_API_KEY!,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({ model: anthropicModel(), stream, max_tokens: maxTokens, system, messages }),
        });
  if (!res.ok) throw new Error(`${provider} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

/** Streams plain text deltas from either provider's SSE format. */
export async function streamText(
  provider: Provider,
  system: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const res = await request(provider, system, messages, true, 200, signal);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buf = "";

  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const j = JSON.parse(data);
          const delta =
            provider === "openai" ? j.choices?.[0]?.delta?.content : j.type === "content_block_delta" ? j.delta?.text : undefined;
          if (delta) controller.enqueue(encoder.encode(delta));
        } catch {
          // ignore keep-alives and partial frames
        }
      }
    },
    cancel() {
      reader.cancel();
    },
  });
}

export async function completeText(provider: Provider, system: string, messages: ChatMessage[], maxTokens = 900): Promise<string> {
  const res = await request(provider, system, messages, false, maxTokens);
  const data = await res.json();
  if (provider === "openai") return data.choices?.[0]?.message?.content ?? "";
  return data.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
}

export function extractJson<T>(raw: string): T | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(m ? m[0] : raw) as T;
  } catch {
    return null;
  }
}
