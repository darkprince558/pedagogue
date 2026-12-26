export interface MathSegment {
  type: "text" | "math" | "display";
  value: string;
}

/** Longest stretch treated as one formula, which also bounds the search for a closing mark. */
const MAX_SPAN = 2000;

/** Number, then an ordinary word: "$5 for the $" is money, "$5 x$" is not. */
const MONEY = /^\d[\d,.]*(?:\s*[-\u2013]\s*|\s+)(?![a-z]*\\)[A-Za-z]{2,}\s/;

/**
 * Splits prose into text and formulas. An opening mark with no partner, as happens at the end of a
 * streamed reply, is left as text, so nothing the writer typed is ever lost.
 */
export function segmentMath(text: string): MathSegment[] {
  const out: MathSegment[] = [];
  let buf = "";
  const math = (type: "math" | "display", value: string) => {
    if (buf) out.push({ type: "text", value: buf });
    buf = "";
    out.push({ type, value: value.trim() });
  };
  const missing = new Set<string>();
  /** Next unescaped `mark`, or -1. Remembers a miss so that repeated openers stay cheap. */
  const find = (mark: string, from: number): number => {
    if (missing.has(mark)) return -1;
    for (let at = text.indexOf(mark, from); ; at = text.indexOf(mark, at + 1)) {
      if (at < 0) {
        missing.add(mark);
        return -1;
      }
      if (at - from > MAX_SPAN) return -1;
      if (mark[0] === "\\" || text[at - 1] !== "\\") return at;
    }
  };
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const pair = c + (text[i + 1] ?? "");
    if (pair === "\\$") {
      buf += "$";
      i += 2;
      continue;
    }
    if (pair === "$$" || pair === "\\[" || pair === "\\(") {
      const close = pair === "$$" ? "$$" : pair === "\\[" ? "\\]" : "\\)";
      const end = find(close, i + 2);
      if (end > 0 && text.slice(i + 2, end).trim()) {
        math(pair === "\\(" ? "math" : "display", text.slice(i + 2, end));
        i = end + 2;
      } else {
        buf += pair;
        i += 2;
      }
      continue;
    }
    if (c === "$") {
      const end = /\s/.test(text[i + 1] ?? " ") ? -1 : find("$", i + 1);
      const body = end > 0 ? text.slice(i + 1, end) : "";
      const valid = body !== "" && !/\s$/.test(body) && !/\d/.test(text[end + 1] ?? "") && !/\n\s*\n/.test(body) && !MONEY.test(body);
      if (valid) {
        math("math", body);
        i = end + 1;
        continue;
      }
    }
    buf += c;
    i++;
  }
  if (buf) out.push({ type: "text", value: buf });
  return out;
}
