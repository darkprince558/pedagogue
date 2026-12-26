import "server-only";
import type { z } from "zod";
import { config, type BurstRule } from "./config";
import { UpstreamError } from "./providers/llm";
import { limiter } from "./rate-limit";

/** Errors whose message is safe to show the user. Anything else becomes a generic 500. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

/** Error body shape for every route: `error` is human-readable, `code` is for programs. */
export function errorResponse(e: ApiError): Response {
  return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: { ...NO_STORE, ...e.headers } });
}

export const json = (data: unknown, init: ResponseInit = {}) =>
  Response.json(data, { ...init, headers: { ...NO_STORE, ...(init.headers as Record<string, string> | undefined) } });

export function tooMany(retryAfterSec: number, code: "rate_limited" | "daily_limit" | "busy", message: string): ApiError {
  return new ApiError(429, code, message, { "Retry-After": String(retryAfterSec) });
}

/**
 * CSRF defence for cookie-authenticated mutations: the browser's Origin (or Sec-Fetch-Site when
 * Origin is absent) must be this site. Non-browser clients send neither and carry no ambient
 * cookies, so they are allowed through.
 */
export function assertSameOrigin(request: Request, allowed = config.security.allowedOrigins): void {
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("x-forwarded-host")?.split(",")[0].trim() || request.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {}
    if (originHost && (originHost === host || allowed.includes(origin.replace(/\/+$/, "")))) return;
    throw new ApiError(403, "bad_origin", "Cross-site request blocked.");
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new ApiError(403, "bad_origin", "Cross-site request blocked.");
}

/** Reads a JSON body with a hard byte cap (enforced while streaming, not just via Content-Length). */
export async function readJson<T extends z.ZodType>(request: Request, schema: T, maxBytes = config.input.maxBodyBytes): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Expected application/json.");
  }
  const text = await readText(request, maxBytes);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(400, "bad_json", "Request body is not valid JSON.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` at ${issue.path.join(".")}` : "";
    throw new ApiError(400, "invalid_request", `Invalid request${where}: ${issue?.message ?? "bad input"}`.slice(0, 200));
  }
  return parsed.data;
}

export function assertBodySize(request: Request, maxBytes: number): void {
  const len = Number(request.headers.get("content-length") ?? NaN);
  if (Number.isFinite(len) && len > maxBytes) throw new ApiError(413, "too_large", "Request is too large.");
}

export async function readText(request: Request, maxBytes: number): Promise<string> {
  assertBodySize(request, maxBytes);
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ApiError(413, "too_large", "Request is too large.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Burst limit for the caller and their IP (IP gets `ipFactor` times the allowance for shared NATs). */
export function rateLimit(name: string, rule: BurstRule, keys: { who: string; ip: string }): void {
  const f = config.limits.ipFactor;
  const entries = [{ key: `${name}:${keys.ip}`, rule: { burst: rule.burst * f, perMinute: rule.perMinute * f } }];
  if (keys.who !== keys.ip) entries.unshift({ key: `${name}:${keys.who}`, rule });
  const res = limiter.take(entries);
  if (!res.ok) throw tooMany(res.retryAfterSec, "rate_limited", "You're going a bit fast. Try again in a moment.");
}

type Handler<C> = (request: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler: same-origin check on mutations, and safe error responses. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, ctx) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") assertSameOrigin(request);
      return await handler(request, ctx);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err);
      if (request.signal.aborted) return new Response(null, { status: 499 });
      if (err instanceof UpstreamError) {
        // Their own account's errors can echo what they wrote, so those bodies stay out of the logs.
        const own = err.provider === "openrouter" || err.provider === "chatgpt";
        console.error(`[api] upstream ${err.message}`, own ? "" : err.detail);
        if (own && (err.status === 429 || err.status === 402 || err.status === 403)) {
          const who = err.provider === "chatgpt" ? "ChatGPT plan" : "OpenRouter account";
          return errorResponse(new ApiError(429, "own_ai_limit", `Your ${who} has no room for this right now. Try later, or disconnect it in Settings to use the built-in listener.`));
        }
        if (own && err.status === 401) return errorResponse(new ApiError(409, "own_ai_ended", "Your AI account didn't accept that. Disconnect it in Settings, then connect it again."));
        if (err.kind === "timeout") return errorResponse(new ApiError(504, "upstream_timeout", "The AI service took too long. Please try again."));
        if (err.status === 429) return errorResponse(new ApiError(503, "upstream_busy", "The AI service is busy. Try again in a few seconds.", { "Retry-After": "5" }));
        return errorResponse(new ApiError(502, "upstream_error", "Couldn't reach the AI service. Please try again."));
      }
      console.error(`[api] ${request.method} ${new URL(request.url).pathname}`, err);
      return errorResponse(new ApiError(500, "internal", "Something went wrong. Please try again."));
    }
  };
}
