import type { Meta } from "./types";

export type GenState = {
  question: string;
  meta: Meta | null;
  raw: string;
  done: boolean;
  error: string | null;
  limited: boolean;
  offline: boolean;
  usage: string | null;
};

const HEADER = /^\s*(?:```(?:json)?\s*)?(\{[^\n]*?\})\s*(?:```)?[ \t]*\n?/;

export function parseListener(raw: string): { meta: Meta | null; question: string } {
  const m = raw.match(HEADER);
  if (m) {
    let meta: Meta | null = null;
    try {
      const j = JSON.parse(m[1]);
      meta = {
        u: typeof j.u === "number" ? Math.max(0, Math.min(100, j.u)) : null,
        j: Array.isArray(j.j) ? j.j.map(String).slice(0, 6) : [],
        g: typeof j.g === "string" ? j.g : "",
        ...(typeof j.e === "string" && j.e && { e: j.e }),
      };
    } catch {
      // malformed header: still show the question
    }
    return { meta, question: clean(raw.slice(m[0].length)) };
  }
  if (/^\s*(?:```(?:json)?\s*)?\{/.test(raw)) return { meta: null, question: "" };
  return { meta: null, question: clean(raw) };
}

const clean = (s: string) => s.replace(/^\s*(?:line 2\+?:|question:)\s*/i, "").replace(/```\s*$/, "").trim();

export const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** One streaming listener request. Subscribers get every partial state, so a speculative
 * generation can be adopted mid-stream without restarting it. */
export class Generation {
  state: GenState = { question: "", meta: null, raw: "", done: false, error: null, limited: false, offline: false, usage: null };
  private subs = new Set<(s: GenState) => void>();
  private ac = new AbortController();

  constructor(
    readonly key: string,
    body: unknown,
  ) {
    this.run(body);
  }

  subscribe(fn: (s: GenState) => void) {
    this.subs.add(fn);
    fn(this.state);
    return () => this.subs.delete(fn);
  }

  abort() {
    this.ac.abort();
    this.subs.clear();
  }

  private set(patch: Partial<GenState>) {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((fn) => fn(this.state));
  }

  private async run(body: unknown) {
    try {
      const res = await fetch("/api/listen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: this.ac.signal,
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return this.set({ done: true, limited: j.code === "daily_limit", error: j.error ?? `Request failed (${res.status})` });
      }
      this.set({ offline: res.headers.get("X-Listener") === "offline", usage: res.headers.get("X-Usage") });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let raw = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        raw += dec.decode(value, { stream: true });
        this.set({ raw, ...parseListener(raw) });
      }
      const final = parseListener(raw);
      this.set({ raw, ...final, question: final.question || "Hmm, can you say that another way?", done: true });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      this.set({ done: true, error: (e as Error).message || "Network error" });
    }
  }
}
