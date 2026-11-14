export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ListenerReply = {
  reply: string;
  jargon: string[];
  gaps: string[];
  understanding: number | null;
};

export type Provider = "openai" | "anthropic";

export function activeProvider(): Provider | null {
  const forced = process.env.LLM_PROVIDER?.toLowerCase();
  if (forced === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (forced === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

export async function complete(provider: Provider, system: string, messages: ChatMessage[]): Promise<string> {
  if (provider === "openai") {
    const res = await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, ...messages],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? "";
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5",
      max_tokens: 600,
      system,
      messages,
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return data.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
}

export function parseReply(raw: string): ListenerReply {
  const match = raw.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(match ? match[0] : raw);
    return {
      reply: String(j.reply ?? "").trim() || "Hmm, can you say that another way?",
      jargon: Array.isArray(j.jargon) ? j.jargon.map(String).slice(0, 8) : [],
      gaps: Array.isArray(j.gaps) ? j.gaps.map(String).slice(0, 3) : [],
      understanding: typeof j.understanding === "number" ? Math.max(0, Math.min(100, j.understanding)) : null,
    };
  } catch {
    return { reply: raw.trim() || "Hmm, can you say that another way?", jargon: [], gaps: [], understanding: null };
  }
}

/** Rule-based stand-in listener so the app is usable without an API key. */
export function offlineReply(text: string, jargon: string[], isChild: boolean): ListenerReply {
  const sentences = text.split(/(?<=[.!?])\s+|\s+(?:because|so|and then)\s+/i).filter((s) => s.trim().split(/\s+/).length > 3);
  const claim = sentences[sentences.length - 1]?.trim().replace(/[.!?]+$/, "");
  const parts: string[] = [];
  if (jargon.length) {
    parts.push(isChild ? `What's "${jargon[0]}"? I don't know that word.` : `You lost me at "${jargon[0]}". What does that mean?`);
  }
  if (claim && claim.split(/\s+/).length <= 18) {
    parts.push(isChild ? `You said ${lowerFirst(claim)}. But why?` : `Why is it that ${lowerFirst(claim)}?`);
  } else {
    parts.push(isChild ? "Why? Can you say it with smaller words?" : "Can you walk me through why that works, step by step?");
  }
  if (!jargon.length) parts.push(isChild ? "Can you give me an example?" : "Could you give a concrete example?");
  return {
    reply: parts.join(" "),
    jargon,
    gaps: ["Offline demo listener: add an API key for real feedback."],
    understanding: null,
  };
}

function lowerFirst(s: string) {
  return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
