import { segmentMath } from "./segment";

const NAMES: Record<string, string> = {
  cdot: "times", times: "times", div: "divided by", pm: "plus or minus", mp: "minus or plus", "=": "equals", "+": "plus", "-": "minus",
  "/": "over", "*": "times", "<": "is less than", ">": "is greater than", lt: "is less than", gt: "is greater than",
  le: "is less than or equal to", leq: "is less than or equal to", ge: "is greater than or equal to", geq: "is greater than or equal to",
  ne: "is not equal to", neq: "is not equal to", approx: "is approximately", implies: "implies", Rightarrow: "implies", to: "tends to",
  rightarrow: "tends to", iff: "if and only if", therefore: "therefore", infty: "infinity", in: "in", partial: "partial", nabla: "del",
  sin: "sine of", cos: "cosine of", tan: "tangent of", sec: "secant of", csc: "cosecant of", cot: "cotangent of",
  arcsin: "inverse sine of", arccos: "inverse cosine of", arctan: "inverse tangent of", sinh: "hyperbolic sine of",
  cosh: "hyperbolic cosine of", tanh: "hyperbolic tangent of", ln: "natural log of", log: "log of", exp: "e to the power of",
  cdots: "and so on", ldots: "and so on", dots: "and so on", circ: "degrees", "!": "factorial", "%": "percent", "'": "prime",
  differentialD: "d", exponentialE: "e", imaginaryI: "i", placeholder: "blank", cup: "union", cap: "intersect", forall: "for all", exists: "there exists",
};
const SILENT = new Set(
  "left right mleft mright big Big bigg Bigg bigl bigr Bigl Bigr quad qquad displaystyle textstyle limits nolimits , ; : ! \\ hline".split(" "),
);
const FUNCTION = /^(arc)?(sin|cos|tan|sec|csc|cot)h?$|^(ln|log)$/;
const MAX = 4000;

class Speaker {
  i = 0;
  depth = 0;
  readonly t: string[];
  constructor(tex: string) {
    this.t = tex.slice(0, MAX).match(/\\[A-Za-z]+|\\.|\d+(?:\.\d+)?|\s+|[^\s]/g)?.filter((x) => x.trim()) ?? [];
  }
  /** One argument: a braced group, or a single token as LaTeX would take it. */
  arg(): string {
    if (this.t[this.i] === "{") {
      this.i++;
      const s = this.until("}");
      return s;
    }
    const t = this.t[this.i];
    if (t === undefined) return "";
    if (/^\d{2,}$/.test(t)) {
      this.t[this.i] = t.slice(1);
      return t[0];
    }
    return this.one();
  }
  raw(): string {
    if (this.t[this.i] !== "{") return this.t[this.i++] ?? "";
    let level = 0;
    let s = "";
    while (this.i < this.t.length) {
      const t = this.t[this.i++];
      if (t === "{" && level++ === 0) continue;
      if (t === "}" && --level === 0) break;
      s += t;
    }
    return s;
  }
  until(close?: string): string {
    if (++this.depth > 40) {
      this.i = this.t.length;
      return "";
    }
    const out: string[] = [];
    while (this.i < this.t.length) {
      if (this.t[this.i] === close) {
        this.i++;
        break;
      }
      const s = this.one();
      if (s) out.push(s);
    }
    this.depth--;
    return out.join(" ");
  }
  one(): string {
    const t = this.t[this.i++];
    if (t === "{") return this.until("}");
    if (t === "}" || t === "&" || t === "~") return "";
    if (t === "^") {
      const next = this.t[this.i];
      if (next === "\\circ" || (next === "{" && this.t[this.i + 1] === "\\circ")) {
        this.arg();
        return "degrees";
      }
      const e = this.arg();
      if (e === "2") return "squared";
      if (e === "3") return "cubed";
      return e === "prime" ? e : `to the power of ${e}`;
    }
    if (t === "_") return `sub ${this.arg()}`;
    if (t === "(" || t === "[") {
      const s = this.until(t === "(" ? ")" : "]");
      return /\s/.test(s) ? `open bracket ${s} close bracket` : s;
    }
    if (t === ")" || t === "]" || t === "|") return t === "|" ? "bar" : "";
    if (t[0] !== "\\") return Object.hasOwn(NAMES, t) ? NAMES[t] : t;
    const c = t.slice(1);
    if (SILENT.has(c)) {
      if ((c === "left" || c === "right") && this.t[this.i] === ".") this.i++;
      return "";
    }
    if (/^[dtc]?frac$/.test(c)) return this.frac();
    if (c === "sqrt") {
      let n = "2";
      if (this.t[this.i] === "[") {
        this.i++;
        n = this.until("]");
      }
      const a = this.arg();
      return `${n === "2" ? "the square root" : n === "3" ? "the cube root" : `the root of order ${n}`} of ${a}`;
    }
    if (c === "int" || c === "sum" || c === "prod" || c === "lim") {
      const word = { int: "the integral", sum: "the sum", prod: "the product", lim: "the limit" }[c];
      let [lo, hi] = ["", ""];
      for (let k = 0; k < 2; k++) {
        if (this.t[this.i] === "_") { this.i++; lo = this.arg(); }
        else if (this.t[this.i] === "^") { this.i++; hi = this.arg(); }
      }
      return `${word}${lo ? ` ${c === "lim" ? "as" : "from"} ${lo}` : ""}${hi ? ` to ${hi}` : ""} of`;
    }
    if (/^(text|textrm|mathrm|operatorname|mathbf|mathit|mathbb|mathcal|textbf)$/.test(c)) return this.raw().trim();
    if (/^(hat|vec|bar|overline|dot|tilde)$/.test(c)) return `${this.arg()} ${c === "overline" ? "bar" : c === "vec" ? "vector" : c}`;
    if (FUNCTION.test(c)) {
      const word = NAMES[c].replace(/ of$/, "");
      let extra = "";
      if (this.t[this.i] === "_") { this.i++; extra += ` base ${this.arg()}`; }
      if (this.t[this.i] === "^") {
        this.i++;
        const e = this.arg();
        if (e === "minus 1") return `inverse ${word}${extra} of`;
        extra += e === "2" ? " squared" : e === "3" ? " cubed" : ` to the power of ${e}`;
      }
      return `${word}${extra} of`;
    }
    if (Object.hasOwn(NAMES, c)) return NAMES[c];
    return /^[A-Za-z]+$/.test(c) ? c.replace(/^var/, "") : c;
  }
  frac(): string {
    const start = this.i;
    const [top, bottom] = [this.raw(), this.raw()];
    const d = /^d(\d|\^\d)?([a-zA-Z]?)$/.exec(top);
    const x = /^d([a-zA-Z])/.exec(bottom);
    if (d && x && !d[1]) return d[2] ? `d ${d[2]} by d ${x[1]}` : `d by d ${x[1]} of`;
    this.i = start;
    const a = this.arg();
    const b = this.arg();
    const long = (s: string) => /\s/.test(s);
    return `${a}${long(a) ? ", all" : ""} over ${b}${long(b) ? "," : ""}`;
  }
}

function speak(tex: string): string {
  return new Speaker(tex).until().replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/,$/, "").trim();
}

/** Rewrites every formula in a sentence as words, for reading aloud or for plain-text display. */
export function texToSpeech(text: string): string {
  return segmentMath(text).map((s) => (s.type === "text" ? s.value : speak(s.value))).join("");
}
