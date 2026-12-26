import "server-only";
import path from "node:path";
import { z } from "zod";

/**
 * Every backend tunable lives here. Values are read once from the environment at startup;
 * see .env.example for the variable names. Secrets are kept in `secrets` and must never be
 * returned from a route or imported into client code (this module is server-only).
 */

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const int = (fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z.preprocess(blankToUndefined, z.coerce.number().int().min(min).max(max)).catch(fallback);
const str = (fallback: string) => z.string().trim().min(1).catch(fallback).default(fallback);
const optional = z
  .string()
  .trim()
  .transform((s) => s || undefined)
  .optional();

const Env = z.object({
  OPENAI_API_KEY: optional,
  ANTHROPIC_API_KEY: optional,
  DEEPGRAM_API_KEY: optional,
  LLM_PROVIDER: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.enum(["openai", "anthropic"]).optional()).catch(undefined),
  OPENAI_MODEL: str("gpt-4o-mini"),
  ANTHROPIC_MODEL: str("claude-haiku-5-5"),
  ANTHROPIC_EFFORT: z.enum(["low", "medium", "high"]).catch("low").default("low"),
  OPENAI_BASE_URL: z.url().catch("https://api.openai.com/v1").default("https://api.openai.com/v1"),
  WHISPER_MODEL: str("whisper-1"),
  OPENAI_SIGNIN_CLIENT_ID: optional,
  OPENAI_SIGNIN_MODEL: optional,
  OPENROUTER_URL: z.url().catch("https://openrouter.ai").default("https://openrouter.ai"),
  OPENROUTER_MODEL: str("openrouter/free"),

  LLM_LISTENER_MAX_TOKENS: int(1200, 16, 8000),
  LLM_SUMMARY_MAX_TOKENS: int(4000, 64, 16_000),
  LLM_FIRST_BYTE_TIMEOUT_MS: int(15_000, 1000),
  LLM_IDLE_TIMEOUT_MS: int(20_000, 1000),
  LLM_TOTAL_TIMEOUT_MS: int(60_000, 1000),
  LLM_RETRIES: int(1, 0, 3),
  DEEPGRAM_TOKEN_TTL_SECONDS: int(30, 5, 600),
  DEEPGRAM_TIMEOUT_MS: int(8_000, 1000),
  WHISPER_TIMEOUT_MS: int(60_000, 1000),
  WHISPER_MAX_BYTES: int(24 * 1024 * 1024, 1024, 25 * 1024 * 1024),

  FREE_DAILY_TURNS: int(30),
  SIGNED_IN_DAILY_TURNS: int(100),
  SPECULATIVE_MULTIPLIER: int(4, 1, 20),
  FREE_DAILY_SUMMARIES: int(10),
  SIGNED_IN_DAILY_SUMMARIES: int(40),
  FREE_DAILY_STT: int(60),
  SIGNED_IN_DAILY_STT: int(200),
  ANON_IP_MULTIPLIER: int(3, 1, 100),
  GLOBAL_DAILY_LLM_CALLS: int(20_000),

  MAX_BODY_BYTES: int(512 * 1024, 1024),
  MAX_MESSAGES: int(400, 2),
  MAX_MESSAGE_CHARS: int(12_000, 100),
  HISTORY_CHAR_BUDGET: int(24_000, 1000),
  SUMMARY_TRANSCRIPT_CHARS: int(24_000, 1000),

  SESSION_RETENTION_DAYS: int(90, 1),
  DATABASE_PATH: optional,
  DATABASE_URL: optional,
  DATABASE_AUTH_TOKEN: optional,

  PUBLIC_URL: optional,
  AUTH_URL: optional,
  AUTH_SECRET: optional,

  TRUST_PROXY_HOPS: int(0, 0, 10),
  ALLOWED_ORIGINS: z.string().optional().catch(undefined),
});

const env = Env.parse(process.env);

export const secrets = {
  openaiKey: env.OPENAI_API_KEY,
  anthropicKey: env.ANTHROPIC_API_KEY,
  deepgramKey: env.DEEPGRAM_API_KEY,
  authSecret: env.AUTH_SECRET,
} as const;

/** Daily budget per identity. `ip` applies to anonymous traffic only (cookie clearing can't reset it). */
type DailyBudget = { anon: number; user: number; ip: number };
const budget = (anon: number, user: number): DailyBudget => ({ anon, user, ip: anon * env.ANON_IP_MULTIPLIER });

/** Token bucket: `burst` requests at once, refilled at `perMinute`. */
export type BurstRule = { burst: number; perMinute: number };

function publicOrigin(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    console.error(`[config] PUBLIC_URL / AUTH_URL is not a valid URL: ${url}`);
    return undefined;
  }
}

export const config = {
  llm: {
    forcedProvider: env.LLM_PROVIDER,
    openai: { model: env.OPENAI_MODEL, baseUrl: env.OPENAI_BASE_URL.replace(/\/+$/, "") },
    anthropic: { model: env.ANTHROPIC_MODEL, effort: env.ANTHROPIC_EFFORT, baseUrl: "https://api.anthropic.com/v1", version: "2023-06-01" },
    temperature: 0.7,
    maxTokens: { listener: env.LLM_LISTENER_MAX_TOKENS, summary: env.LLM_SUMMARY_MAX_TOKENS },
    timeouts: {
      firstByteMs: env.LLM_FIRST_BYTE_TIMEOUT_MS,
      idleMs: env.LLM_IDLE_TIMEOUT_MS,
      totalMs: env.LLM_TOTAL_TIMEOUT_MS,
    },
    retries: env.LLM_RETRIES,
  },
  /** People running the listener on their own AI account instead of the server's key. */
  ownAi: {
    chatgptClientId: env.OPENAI_SIGNIN_CLIENT_ID,
    chatgptModel: env.OPENAI_SIGNIN_MODEL,
    openrouterUrl: env.OPENROUTER_URL.replace(/\/+$/, ""),
    openrouterModel: env.OPENROUTER_MODEL,
  },
  stt: {
    deepgram: { grantUrl: "https://api.deepgram.com/v1/auth/grant", tokenTtlSeconds: env.DEEPGRAM_TOKEN_TTL_SECONDS, timeoutMs: env.DEEPGRAM_TIMEOUT_MS },
    whisper: { model: env.WHISPER_MODEL, maxBytes: env.WHISPER_MAX_BYTES, timeoutMs: env.WHISPER_TIMEOUT_MS },
  },
  limits: {
    daily: {
      turn: budget(env.FREE_DAILY_TURNS, env.SIGNED_IN_DAILY_TURNS),
      speculative: budget(env.FREE_DAILY_TURNS * env.SPECULATIVE_MULTIPLIER, env.SIGNED_IN_DAILY_TURNS * env.SPECULATIVE_MULTIPLIER),
      summary: budget(env.FREE_DAILY_SUMMARIES, env.SIGNED_IN_DAILY_SUMMARIES),
      stt: budget(env.FREE_DAILY_STT, env.SIGNED_IN_DAILY_STT),
    },
    /** Server-wide ceiling on paid LLM calls per UTC day (0 disables). Last line of defence against spend. */
    globalDailyLlmCalls: env.GLOBAL_DAILY_LLM_CALLS,
    /** Per identity (user or anonymous cookie). Per-IP rules are `ipFactor` times larger to allow shared NAT. */
    burst: {
      listen: { burst: 8, perMinute: 30 },
      summary: { burst: 3, perMinute: 6 },
      sttToken: { burst: 4, perMinute: 12 },
      whisper: { burst: 4, perMinute: 12 },
      usage: { burst: 10, perMinute: 30 },
      sessions: { burst: 20, perMinute: 60 },
      notebook: { burst: 20, perMinute: 60 },
      account: { burst: 5, perMinute: 10 },
      tokens: { burst: 20, perMinute: 30 },
      // The connector's per-IP rules are generous: a hosted assistant's users all arrive from a few shared addresses.
      mcp: { burst: 100, perMinute: 400 },
      mcpUser: { burst: 30, perMinute: 60 },
      // Tools that can keep a CPU busy for a second on hostile input.
      mcpHeavy: { burst: 10, perMinute: 60 },
      oauthRegister: { burst: 10, perMinute: 20 },
      oauthToken: { burst: 50, perMinute: 200 },
      oauthConsent: { burst: 20, perMinute: 30 },
    } satisfies Record<string, BurstRule>,
    ipFactor: 3,
  },
  input: {
    maxBodyBytes: env.MAX_BODY_BYTES,
    maxSessionBodyBytes: 1024 * 1024,
    maxNotebookBodyBytes: 8 * 1024 * 1024,
    maxMcpBodyBytes: 256 * 1024,
    maxMessages: env.MAX_MESSAGES,
    maxMessageChars: env.MAX_MESSAGE_CHARS,
    maxTopicChars: 120,
    maxNotesChars: 8_000,
    /** Text of imported files sent for picking out topics. */
    maxImportChars: 60_000,
    maxSketchChars: 400_000,
    maxTurns: 500,
    /** Listener history sent upstream: first `keepFirst` messages plus as many recent ones as fit. */
    history: { charBudget: env.HISTORY_CHAR_BUDGET, keepFirst: 2, maxMessages: 60 },
    summaryTranscriptChars: env.SUMMARY_TRANSCRIPT_CHARS,
  },
  retention: { sessionDays: env.SESSION_RETENTION_DAYS, usageDays: 2, tombstoneDays: 365, aiLinkDays: 90, oauthClientDays: 180 },
  /** Per account. `batch` is the most concepts one PUT may carry. */
  notebook: { maxConcepts: 2000, maxTotalBytes: 16 * 1024 * 1024, batch: 2000 },
  oauth: {
    accessTtlSec: 60 * 60,
    refreshTtlDays: 60,
    codeTtlSec: 60,
    consentTtlSec: 10 * 60,
    /** A refresh token presented again this soon after rotation is a race or a retry: refused, but not treated as theft. */
    refreshRaceMs: 10_000,
    maxPersonalTokens: 10,
    /** New app registrations accepted per day, server-wide. */
    dailyRegistrations: 5000,
  },
  db: { url: env.DATABASE_URL, authToken: env.DATABASE_AUTH_TOKEN, path: env.DATABASE_PATH ?? path.join(process.cwd(), "data", "explain-back.db") },
  /** Canonical origin, e.g. https://pedagogue.app. Used for connector URLs and token audiences. */
  publicUrl: publicOrigin(env.PUBLIC_URL ?? env.AUTH_URL),
  security: {
    /** Number of reverse proxies in front of the app that append to X-Forwarded-For. 0 = exposed directly. */
    trustProxyHops: env.TRUST_PROXY_HOPS,
    /** Extra origins allowed to call mutating API routes, besides the request's own host. */
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    anonCookie: "eb_anon",
    anonCookieMaxAge: 60 * 60 * 24 * 365,
  },
} as const;

export type Config = typeof config;
