import { describe, expect, it, vi } from "vitest";
import { buildRequest, completeText, extractJson, streamText } from "@/server/providers/llm";

const IMG = "data:image/jpeg;base64,AAAA";
const req = { system: "sys", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 100, stream: true };
const bodyOf = (r: { init: RequestInit }) => JSON.parse(String(r.init.body));

describe("request shape", () => {
  it("sends effort and no sampling parameters to current Claude models", () => {
    const b = bodyOf(buildRequest("anthropic", req));
    expect(b.model).toBe("claude-haiku-5-5");
    expect(b.output_config).toEqual({ effort: "low" });
    for (const k of ["temperature", "top_p", "top_k", "thinking"]) expect(b).not.toHaveProperty(k);
  });

  it("puts a drawing before the text of the last message, in each provider's shape", () => {
    const a = bodyOf(buildRequest("anthropic", { ...req, image: IMG })).messages.at(-1).content;
    expect(a[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } });
    expect(a[1]).toEqual({ type: "text", text: "hi" });
    const o = bodyOf(buildRequest("openai", { ...req, image: IMG })).messages.at(-1).content;
    expect(o[0].image_url.url).toBe(IMG);
  });
});

describe("responses that include thinking", () => {
  const sse = (events: object[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

  it("streams only the text blocks", async () => {
    vi.stubGlobal("fetch", async () =>
      sse([
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "secret" } },
        { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "abc" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Why" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "?" } },
      ]),
    );
    let out = "";
    const reader = (await streamText("anthropic", "s", req.messages)).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) out += r.value;
    expect(out).toBe("Why?");
    vi.unstubAllGlobals();
  });

  it("joins only the text blocks", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ content: [{ type: "thinking", thinking: "secret", signature: "x" }, { type: "text", text: "{}" }] }));
    expect(await completeText("anthropic", "s", req.messages)).toBe("{}");
    vi.unstubAllGlobals();
  });
});

describe("extractJson", () => {
  it("repairs LaTeX the model forgot to escape", () => {
    expect(extractJson<{ a: string }>(String.raw`{"a":"slope is $\frac{dy}{dx}$ and $\theta$"}`)?.a).toBe(String.raw`slope is $\frac{dy}{dx}$ and $\theta$`);
  });
  it("leaves properly escaped LaTeX alone", () => {
    expect(extractJson<{ a: string }>(JSON.stringify({ a: String.raw`$\frac{1}{2}$` }))?.a).toBe(String.raw`$\frac{1}{2}$`);
  });
});
