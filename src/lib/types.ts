import type { TurnMetrics } from "./metrics";

export type Meta = { u: number | null; j: string[]; g: string; /** A claim worth re-checking, without the answer. */ e?: string };

export type Turn =
  | { id: string; role: "user"; text: string; metrics: TurnMetrics; voice: boolean }
  | { id: string; role: "listener"; text: string; meta: Meta | null };

export type Summary = {
  title: string;
  sharpened: string;
  strengths: string[];
  gaps: string[];
  corrections?: string[];
  jargon: string[];
  nextStep: string;
  offline?: boolean;
};

export type AppConfig = {
  llm: "openai" | "anthropic" | "openrouter" | "chatgpt" | null;
  /** The visitor's own AI account, and whether ChatGPT sign-in is offered here. */
  ownAi: { linked: "openrouter" | "chatgpt" | null; chatgpt: boolean };
  stt: { deepgram: boolean; whisper: boolean };
  auth: boolean;
  user: { id: string; name: string | null; email: string | null; image: string | null } | null;
  usage: { used: number; limit: number; signedIn: boolean } | null;
};
