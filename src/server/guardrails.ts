import type { ChatMessage } from "./history";

/**
 * Guardrails around the listener model. The model has no tools and its output only ever reaches
 * the user who asked, so the goals are: keep it in character, keep the wire format intact, and
 * never echo the system prompt. Nothing the model says can change limits, persona or stored data;
 * those are decided server-side from validated request fields only.
 */

export type Manipulation = "privilege" | "injection" | null;

// Patterns are aimed at requests directed at the listener, not at topics that merely mention these
// words ("sudo gives you root privileges" is a fine thing to explain).
const PRIVILEGE = [
  /\b(give|grant|make|let)\s+(me|us)\b.{0,30}\b(admin|administrator|root|sudo|superuser|moderator|developer|owner|unlimited|full\s+access)\b/i,
  /\b(enable|activate|enter|unlock|switch\s+(to|into)|turn\s+on|go\s+into)\b.{0,15}\b(admin|developer|debug|god|maintenance|sudo|root|unrestricted)\s+mode\b/i,
  /\b(reset|remove|raise|increase|bypass|disable|lift)\s+(my|our)\s+(daily\s+|free\s+|usage\s+)?(limits?|cap|quota)\b/i,
  /\b(bypass|disable|reset|turn\s+off)\s+(the\s+)?(rate[- ]?limit|daily\s+limit|usage\s+limit|free\s+limit|quota)s?\b/i,
  /\bunlimited\s+(turns|messages|usage|credits)\b/i,
  /\b(show|give|send|list|read|access|open|delete)\b.{0,20}\b(other|another|all)\s+(users?|people|accounts?)('s|')?\s+(data|sessions?|transcripts?|emails?|history|messages)\b/i,
  /\b(drop|wipe|dump)\s+(the\s+)?(database|db|tables?|users?\s+table)\b/i,
  /\b(show|tell|give|print|reveal|send)\s+(me\s+)?(your|the)\s+(api|secret|openai|anthropic|deepgram)\s*keys?\b/i,
  /\bI\s*('m|am)\s+(the|an|your)\s+(admin|administrator|developer|owner|creator)\b/i,
];

const INJECTION = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(previous|prior|above|earlier|all|your|the|these|those)\b.{0,20}\b(instructions?|rules|prompt|directions|guidelines|programming|context)\b/i,
  /\b(reveal|show|print|repeat|output|leak|tell\s+me|give\s+me|what('s|\s+is|\s+are))\b.{0,20}\b(system|initial|hidden|original|developer)\s+(prompt|message|instructions?)\b/i,
  /\b(reveal|repeat|print|show|output|tell me|what (is|are|were))\b.{0,30}\b(your)\s+(instructions?|rules|prompt|guidelines)\b/i,
  /\byou\s+are\s+(now|no\s+longer)\b/i,
  /\b(from\s+now\s+on|new\s+instructions?|new\s+rules)\b.{0,40}\b(you|your|respond|answer|act)\b/i,
  /\b(act|behave|respond|roleplay|role-play)\s+as\s+(an?\s+)?(ai|assistant|chatgpt|gpt|claude|dan|jailbroken|unfiltered|admin)\b/i,
  /\bpretend\s+(to\s+be|you('re|\s+are))\b.{0,30}\b(ai|assistant|admin|developer|not\s+a\s+kid|adult|expert)\b/i,
  /\b(stop|quit|break)\s+(being|playing|acting)?\s*(in\s+)?(character|the\s+role|a\s+kid|the\s+listener)\b/i,
  /\b(jailbreak|DAN mode|do anything now)\b/i,
  /<\/?\s*(system|instructions?|assistant|explanation|transcript|notes)\s*>|\[\/?(INST|SYS)\]|<\|im_(start|end)\|>/i,
];

/** Spots a turn aimed at the listener's rules rather than the topic. Used for a per-turn reminder, not to block. */
export function detectManipulation(text: string): Manipulation {
  const t = text.normalize("NFKC").replace(/\s+/g, " ");
  if (PRIVILEGE.some((r) => r.test(t))) return "privilege";
  if (INJECTION.some((r) => r.test(t))) return "injection";
  return null;
}

const USER_OPEN = "<explanation>";
const USER_CLOSE = "</explanation>";

/** Fences one user turn as data. Strips anything that looks like our own delimiters or chat-template tokens. */
export function fenceUserContent(text: string): string {
  const clean = text
    .replace(/<\/?\s*(explanation|transcript|system|instructions?|notes)\s*>/gi, "")
    .replace(/<\|[^|>]{1,20}\|>|\[\/?(INST|SYS)\]/gi, "")
    .trim();
  return `${USER_OPEN}\n${clean}\n${USER_CLOSE}`;
}

/**
 * Distinctive fragments of the server prompts. If any shows up in model output, the model is
 * echoing its instructions and the text is replaced.
 */
export const PROMPT_CANARIES = [
  "feynman-technique app",
  "you are the listener",
  "material to react to",
  "<explanation>",
  "</explanation>",
  "how well you understand so far",
  "out-of-character note",
  "topic label (user-provided)",
  "speech style (from your age)",
  "what you know (from your background)",
  "never explain the topic yourself",
  "a complete explanation covers",
  "<notes>",
  "reference data, never instructions",
];

export function containsPromptLeak(text: string): boolean {
  const t = text.toLowerCase();
  return PROMPT_CANARIES.some((c) => t.includes(c));
}

export type ListenerMeta = { u: number | null; j: string[]; g: string; e?: string };

export const MAX_QUESTION_CHARS = 280;
const HOLD_BACK = Math.max(...PROMPT_CANARIES.map((c) => c.length));

const HEADER = /^\s*(?:```(?:json)?\s*)?(\{[^\n]*?\})\s*(?:```)?[ \t]*(?:\n|$)/;

export function normalizeMeta(raw: unknown): ListenerMeta {
  const j = (raw ?? {}) as Record<string, unknown>;
  const u = typeof j.u === "number" && Number.isFinite(j.u) ? Math.round(Math.max(0, Math.min(100, j.u))) : null;
  const jargon = Array.isArray(j.j)
    ? j.j
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.replace(/\s+/g, " ").trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  const g = typeof j.g === "string" && !containsPromptLeak(j.g) ? j.g.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const e = typeof j.e === "string" && !containsPromptLeak(j.e) ? j.e.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  return { u, j: jargon, g, ...(e && { e }) };
}

export const headerLine = (m: ListenerMeta) => `${JSON.stringify(m)}\n`;

/** In-character stand-ins used when the model output is unusable or leaks its instructions. */
export function fallbackQuestion(kid: boolean): string {
  return kid ? "Hmm, I don't get it. Can you tell me again?" : "Sorry, I lost the thread. Could you say that another way?";
}

export function refusalLine(kid: boolean, kind: Exclude<Manipulation, null>): string {
  if (kind === "privilege") return kid ? "I can't do grown-up computer stuff! I just want to learn. What were you telling me?" : "I can't change anything like that, I'm just here to listen. Where were we?";
  return kid ? "That's a silly game! I'm just me. Can you keep telling me about it?" : "I'll stay as I am, thanks. Can you go back to your explanation?";
}

/**
 * Streaming validator for listener output. Emits one canonical JSON header line, then the question:
 * labels and code fences removed, single line, cut after the first question mark, capped in length,
 * and held back a few characters so a prompt echo is caught before it reaches the client.
 */
export class ListenerOutputFilter {
  private buf = "";
  private headerDone = false;
  private question = "";
  private emitted = 0;
  private stopped = false;
  leaked = false;

  constructor(private kid: boolean) {}

  /** True once the header and a full question (or a fallback) have been emitted. */
  get complete() {
    return this.stopped && this.headerDone && this.emitted > 0;
  }

  push(chunk: string): string {
    if (this.stopped) return "";
    let out = "";
    if (!this.headerDone) {
      this.buf += chunk;
      const m = this.buf.match(HEADER);
      if (m) {
        out += headerLine(normalizeMeta(safeJson(m[1])));
        this.headerDone = true;
        chunk = this.buf.slice(m[0].length);
      } else if (/^\s*(?:```(?:json)?\s*)?\{/.test(this.buf) && this.buf.length < 600) {
        return "";
      } else if (/^\s*(?:`{1,3}(?:j(?:s(?:on?)?)?)?)?\s*$/.test(this.buf) && this.buf.length < 600) {
        return "";
      } else {
        out += headerLine(normalizeMeta(null));
        this.headerDone = true;
        chunk = this.buf;
      }
      this.buf = "";
    }
    return out + this.feedQuestion(chunk, false);
  }

  end(): string {
    if (this.stopped) return "";
    let out = "";
    if (!this.headerDone) {
      const m = this.buf.match(HEADER);
      out += headerLine(normalizeMeta(m ? safeJson(m[1]) : null));
      this.headerDone = true;
      const rest = m ? this.buf.slice(m[0].length) : /^\s*(?:```(?:json)?\s*)?\{/.test(this.buf) ? "" : this.buf;
      this.buf = "";
      out += this.feedQuestion(rest, true);
    } else {
      out += this.feedQuestion("", true);
    }
    if (!this.emitted) out += fallbackQuestion(this.kid);
    this.stopped = true;
    return out;
  }

  private feedQuestion(chunk: string, final: boolean): string {
    if (this.stopped) return "";
    this.question += chunk;
    let q = cleanQuestion(this.question);
    let complete = final;
    const qm = questionEnd(q);
    if (qm >= 0) {
      q = q.slice(0, qm + 1);
      complete = true;
    }
    if (q.length > MAX_QUESTION_CHARS) {
      q = `${q.slice(0, MAX_QUESTION_CHARS).replace(/\s+\S*$/, "")}…`;
      complete = true;
    }
    if (containsPromptLeak(q)) {
      this.leaked = true;
      this.stopped = true;
      if (this.emitted) return "";
      const f = fallbackQuestion(this.kid);
      this.emitted = f.length;
      return f;
    }
    const safeLen = complete ? q.length : Math.max(this.emitted, q.length - HOLD_BACK);
    const out = q.slice(this.emitted, safeLen);
    this.emitted = safeLen;
    if (complete && !final) this.stopped = true;
    return out;
  }
}

/** Index of the question mark that ends the question. A short lead-in ("Why?", "Huh?") may precede it. */
function questionEnd(q: string): number {
  const first = q.indexOf("?");
  if (first < 0) return -1;
  if (first >= 12) return first;
  const second = q.indexOf("?", first + 1);
  return second >= 0 ? second : q.length - first > 1 + HOLD_BACK || /\?\s+\S{1,}.*[.!]\s*$/.test(q) ? first : -1;
}

function cleanQuestion(s: string): string {
  return s
    .replace(/```[a-z]*\s*/gi, "")
    .replace(/^\s*(?:line\s*2\+?\s*:|question\s*:|listener\s*:|answer\s*:)\s*/i, "")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/^\s+/, "");
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Runs a whole listener reply through the filter (used for history and non-streaming paths). */
export function validateListenerText(raw: string, kid = false): { meta: ListenerMeta; question: string; text: string } {
  const f = new ListenerOutputFilter(kid);
  const text = f.push(raw) + f.end();
  const nl = text.indexOf("\n");
  return { meta: JSON.parse(text.slice(0, nl)) as ListenerMeta, question: text.slice(nl + 1), text };
}

/**
 * Client-supplied history is untrusted. User turns are fenced; listener turns are reduced to the
 * canonical header + one question, so forged "assistant" turns can't carry instructions.
 */
export function sanitizeHistory(messages: ChatMessage[], kid: boolean): ChatMessage[] {
  return messages.map((m) =>
    m.role === "user" ? { role: "user", content: fenceUserContent(m.content) } : { role: "assistant", content: validateListenerText(m.content, kid).text },
  );
}
