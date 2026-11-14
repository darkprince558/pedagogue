import "server-only";
import { config, secrets } from "../config";
import type { ChatMessage } from "../history";

export type Provider = "openai" | "anthropic";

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

type Req = { system: string; messages: ChatMessage[]; maxTokens: number; stream: boolean };

function buildRequest(provider: Provider, r: Req): { url: string; init: RequestInit } {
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
          messages: [{ role: "system", content: r.system }, ...r.messages],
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
        temperature: config.llm.temperature,
        system: r.system,
        messages: r.messages,
      }),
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

/** Extracts text deltas from either provider's SSE frames. */
export function sseDeltas(provider: Provider) {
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
        const j = JSON.parse(data);
        const d = provider === "openai" ? j.choices?.[0]?.delta?.content : j.type === "content_block_delta" ? j.delta?.text : undefined;
        if (typeof d === "string") out += d;
      } catch {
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
  provider: Provider,
  system: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; signal?: AbortSignal } = {},
): Promise<ReadableStream<string>> {
  const { timeouts, retries, maxTokens } = config.llm;
  const { ac, done } = linkedController(opts.signal, timeouts.totalMs);
  const { url, init } = buildRequest(provider, { system, messages, maxTokens: opts.maxTokens ?? maxTokens.listener, stream: true });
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
  provider: Provider,
  system: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; signal?: AbortSignal } = {},
): Promise<string> {
  const { timeouts, retries, maxTokens } = config.llm;
  const { ac, done } = linkedController(opts.signal, timeouts.totalMs);
  try {
    const { url, init } = buildRequest(provider, { system, messages, maxTokens: opts.maxTokens ?? maxTokens.summary, stream: false });
    const res = await fetchWithRetry(provider, url, init, { signal: ac.signal, headerTimeoutMs: timeouts.totalMs, retries });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data) throw new UpstreamError(provider, "bad_response", res.status);
    if (provider === "openai") return String((data.choices as { message?: { content?: string } }[] | undefined)?.[0]?.message?.content ?? "");
    return ((data.content as { text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join("");
  } catch (e) {
    if (ac.signal.reason instanceof UpstreamError) throw ac.signal.reason;
    throw e;
  } finally {
    done();
  }
}

export function extractJson<T>(raw: string): T | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(m ? m[0] : raw) as T;
  } catch {
    return null;
  }
}
