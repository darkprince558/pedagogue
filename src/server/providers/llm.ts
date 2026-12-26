import "server-only";
import { config, secrets } from "../config";
import type { ChatMessage } from "../history";
import { CHATGPT_API } from "../own-ai/chatgpt";

export type Provider = "openai" | "anthropic";
/** Someone's own AI account, used for their requests only. */
export type OwnEngine = { kind: "openrouter" | "chatgpt"; token: string; model: string };
export type Engine = Provider | OwnEngine;
export const engineName = (e: Engine) => (typeof e === "string" ? e : e.kind);

export function activeProvider(): Provider | null {
  const forced = config.llm.forcedProvider;
  if (forced === "openai" && secrets.openaiKey) return "openai";
  if (forced === "anthropic" && secrets.anthropicKey) return "anthropic";
  if (secrets.openaiKey) return "openai";
  if (secrets.anthropicKey) return "anthropic";
  return null;
}

/** Upstream failure. `detail` is for server logs only; never send it to the client. */
export class UpstreamError extends Error {
  constructor(
    readonly provider: string,
    readonly kind: "timeout" | "http" | "network" | "bad_response",
    readonly status: number | null,
    readonly detail = "",
  ) {
    super(`${provider} ${kind}${status ? ` ${status}` : ""}`);
  }
  get retryable() {
    return this.kind === "network" || this.kind === "timeout" || (this.status !== null && (this.status === 408 || this.status === 409 || this.status === 429 || this.status >= 500));
  }
}

type Req = { system: string; messages: ChatMessage[]; maxTokens: number; stream: boolean; /** Data URL shown with the last user message. */ image?: string };

/** Claude models that still take `temperature` and don't know `output_config.effort`. */
const LEGACY_CLAUDE = /^claude-(haiku-4|sonnet-4-5|opus-4-[0-5]|3)/;

/** Puts the drawing in front of the last message's text, in the provider's own shape. */
function withImage(messages: ChatMessage[], image: string | undefined, provider: Provider | "openrouter" | "chatgpt"): unknown[] {
  if (!image) return messages;
  const [, mediaType, data] = image.match(/^data:(image\/[a-z]+);base64,(.+)$/) ?? [];
  if (!data) return messages;
  const last = messages[messages.length - 1];
  const block =
    provider !== "anthropic"
      ? { type: "image_url", image_url: { url: image, detail: "low" } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data } };
  return [...messages.slice(0, -1), { role: last.role, content: [block, { type: "text", text: last.content }] }];
}

export function buildRequest(engine: Engine, r: Req): { url: string; init: RequestInit } {
  if (typeof engine !== "string") return ownRequest(engine, r);
  const provider = engine;
  if (provider === "openai") {
    return {
      url: `${config.llm.openai.baseUrl}/chat/completions`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secrets.openaiKey}` },
        body: JSON.stringify({
          model: config.llm.openai.model,
          stream: r.stream,
          max_tokens: r.maxTokens,
          temperature: config.llm.temperature,
          messages: [{ role: "system", content: r.system }, ...withImage(r.messages, r.image, provider)],
        }),
      },
    };
  }
  return {
    url: `${config.llm.anthropic.baseUrl}/messages`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": secrets.anthropicKey!, "anthropic-version": config.llm.anthropic.version },
      body: JSON.stringify({
        model: config.llm.anthropic.model,
        stream: r.stream,
        max_tokens: r.maxTokens,
        // Current models reject sampling parameters and think by default; effort is the lever for both speed and depth.
        ...(LEGACY_CLAUDE.test(config.llm.anthropic.model) ? { temperature: config.llm.temperature } : { output_config: { effort: config.llm.anthropic.effort } }),
        system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }],
        messages: withImage(r.messages, r.image, provider),
      }),
    },
  };
}

function ownRequest(e: OwnEngine, r: Req): { url: string; init: RequestInit } {
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${e.token}` };
  if (e.kind === "openrouter")
    return {
      url: `${config.ownAi.openrouterUrl}/api/v1/chat/completions`,
      init: {
        method: "POST",
        redirect: "error",
        headers: { ...headers, "X-Title": "Pedagogue" },
        body: JSON.stringify({
          model: e.model,
          stream: r.stream,
          max_tokens: r.maxTokens,
          messages: [{ role: "system", content: r.system }, ...withImage(r.messages, r.image, "openrouter")],
        }),
      },
    };
  // Plan usage only works on the Responses API, streamed and unstored. It takes no output limit or drawings.
  return {
    url: `${CHATGPT_API}/responses`,
    init: {
      method: "POST",
      redirect: "error",
      headers: { ...headers, Accept: "text/event-stream" },
      body: JSON.stringify({ model: e.model, instructions: r.system, input: r.messages, store: false, stream: true }),
    },
  };
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

/**
 * Sends with a time-to-headers limit and retries transient failures. Only the connection phase is
 * retried; once a body starts streaming, failures surface to the caller.
 */
export async function fetchWithRetry(
  provider: string,
  url: string,
  init: RequestInit,
  opts: { signal: AbortSignal; headerTimeoutMs: number; retries: number; fetchImpl?: typeof fetch },
): Promise<Response> {
  const doFetch = opts.fetchImpl ?? fetch;
  for (let attempt = 0; ; attempt++) {
    // Only the wait for headers is timed here; the body stays bound to the caller's signal.
    const attemptAc = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => ((timedOut = true), attemptAc.abort()), opts.headerTimeoutMs);
    const signal = AbortSignal.any([opts.signal, attemptAc.signal]);
    let err: UpstreamError;
    try {
      const res = await doFetch(url, { ...init, signal });
      clearTimeout(timer);
      if (res.ok) return res;
      const text = await res.text().catch(() => "");
      err = new UpstreamError(provider, "http", res.status, text.slice(0, 500));
    } catch (e) {
      clearTimeout(timer);
      if (opts.signal.aborted) throw opts.signal.reason ?? e;
      err = timedOut ? new UpstreamError(provider, "timeout", null) : new UpstreamError(provider, "network", null, String(e));
    }
    if (attempt >= opts.retries || !err.retryable) throw err;
    await sleep(250 * 2 ** attempt + Math.random() * 100, opts.signal);
  }
}

function linkedController(external: AbortSignal | undefined, totalMs: number) {
  const ac = new AbortController();
  const total = setTimeout(() => ac.abort(new UpstreamError("llm", "timeout", null, "total")), totalMs);
  const onAbort = () => ac.abort(external?.reason);
  external?.addEventListener("abort", onAbort, { once: true });
  const done = () => {
    clearTimeout(total);
    external?.removeEventListener("abort", onAbort);
  };
  if (external?.aborted) ac.abort(external.reason);
  return { ac, done };
}

type Frame = { type?: string; delta?: unknown; choices?: { delta?: { content?: unknown } }[]; error?: { code?: unknown }; code?: unknown; response?: { error?: { code?: unknown } } };

function deltaOf(name: string, j: Frame): unknown {
  if (name === "anthropic") return j.type === "content_block_delta" ? (j.delta as { text?: unknown } | undefined)?.text : undefined;
  if (name !== "chatgpt") return j.choices?.[0]?.delta?.content;
  if (j.type === "response.failed" || j.type === "error") {
    const code = String(j.response?.error?.code ?? j.error?.code ?? j.code ?? "failed").slice(0, 80);
    throw new UpstreamError(name, "http", /limit/.test(code) ? 429 : 502, code);
  }
  return j.type === "response.output_text.delta" ? j.delta : undefined;
}

/** Extracts text deltas from either provider's SSE frames. */
export function sseDeltas(name: string) {
  let buf = "";
  return (chunk: string, flush = false): string => {
    buf += chunk;
    const lines = buf.split("\n");
    buf = flush ? "" : (lines.pop() ?? "");
    let out = "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const d = deltaOf(name, JSON.parse(data) as Frame);
        if (typeof d === "string") out += d;
      } catch (e) {
        if (e instanceof UpstreamError) throw e;
        // keep-alives and partial frames
      }
    }
    return out;
  };
}

/**
 * Streams plain-text deltas. Resolves once the provider has accepted the request (so errors before
 * the first byte become proper HTTP errors), then enforces idle and total timeouts on the body.
 */
export async function streamText(
  engine: Engine,
  system: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; signal?: AbortSignal; image?: string } = {},
): Promise<ReadableStream<string>> {
  const provider = engineName(engine);
  const { timeouts, maxTokens } = config.llm;
  // Every attempt can count against someone's own allowance, so theirs are never retried.
  const retries = typeof engine === "string" ? config.llm.retries : 0;
  const { ac, done } = linkedController(opts.signal, timeouts.totalMs);
  const { url, init } = buildRequest(engine, { system, messages, maxTokens: opts.maxTokens ?? maxTokens.listener, stream: true, image: opts.image });
  let res: Response;
  try {
    res = await fetchWithRetry(provider, url, init, { signal: ac.signal, headerTimeoutMs: timeouts.firstByteMs, retries });
  } catch (e) {
    done();
    throw e;
  }
  if (!res.body) {
    done();
    throw new UpstreamError(provider, "bad_response", res.status, "no body");
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const parse = sseDeltas(provider);
  let idle: ReturnType<typeof setTimeout> | undefined;
  const armIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(() => ac.abort(new UpstreamError(provider, "timeout", null, "idle")), timeouts.idleMs);
  };
  const finish = () => {
    clearTimeout(idle);
    done();
  };
  armIdle();

  return new ReadableStream<string>({
    async pull(controller) {
      try {
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) {
            const tail = parse("", true);
            if (tail) controller.enqueue(tail);
            finish();
            return controller.close();
          }
          armIdle();
          const text = parse(value);
          if (text) return controller.enqueue(text);
        }
      } catch (e) {
        finish();
        controller.error(ac.signal.reason instanceof UpstreamError ? ac.signal.reason : e);
      }
    },
    cancel(reason) {
      finish();
      ac.abort(reason);
      return reader.cancel(reason).catch(() => {});
    },
  });
}

export async function completeText(
  engine: Engine,
  system: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; signal?: AbortSignal } = {},
): Promise<string> {
  const provider = engineName(engine);
  const { timeouts, maxTokens } = config.llm;
  if (provider === "chatgpt") {
    let out = "";
    const reader = (await streamText(engine, system, messages, opts)).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) out += r.value;
    return out;
  }
  const retries = typeof engine === "string" ? config.llm.retries : 0;
  const { ac, done } = linkedController(opts.signal, timeouts.totalMs);
  try {
    const { url, init } = buildRequest(engine, { system, messages, maxTokens: opts.maxTokens ?? maxTokens.summary, stream: false });
    const res = await fetchWithRetry(provider, url, init, { signal: ac.signal, headerTimeoutMs: timeouts.totalMs, retries });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data) throw new UpstreamError(provider, "bad_response", res.status);
    if (provider !== "anthropic") return String((data.choices as { message?: { content?: string } }[] | undefined)?.[0]?.message?.content ?? "");
    return ((data.content as { text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join("");
  } catch (e) {
    if (ac.signal.reason instanceof UpstreamError) throw ac.signal.reason;
    throw e;
  } finally {
    done();
  }
}

/** Models sometimes forget to escape LaTeX inside JSON, and `\frac` or `\theta` then parse as control characters. */
const escapeTex = (s: string) => s.replace(/\$[^$\n]{1,400}\$/g, (m) => m.replace(/(?<!\\)\\(?=[A-Za-z]{2}|[{}|,;!])/g, "\\\\"));

export function extractJson<T>(raw: string): T | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(escapeTex(m ? m[0] : raw)) as T;
  } catch {
    return null;
  }
}
