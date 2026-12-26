import { segmentMath } from "./segment";

interface Word {
  /** Lower-cased word without trailing punctuation. */
  w: string;
  raw: string;
  start: number;
  /** End of the word itself, before any punctuation. */
  end: number;
  /** Punctuation follows, so a formula can't run on past it. */
  stop: boolean;
}

const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINALS: Record<string, string> = {
  third: "3", fourth: "4", fifth: "5", sixth: "6", seventh: "7", eighth: "8", ninth: "9", tenth: "10", nth: "n",
};
const GREEK = new Set("alpha beta gamma delta theta lambda mu sigma omega phi rho tau epsilon".split(" "));
const FUNCS: Record<string, string> = {
  sine: "\\sin", cosine: "\\cos", tangent: "\\tan", secant: "\\sec", cosecant: "\\csc", cotangent: "\\cot",
  sin: "\\sin", cos: "\\cos", tan: "\\tan", log: "\\log", ln: "\\ln",
};
/** Letters that are nearly always maths when spoken next to an operator. */
const STRONG = new Set(["x", "y", "z", "n", "t"]);
/** "add x to the y axis" is not a power. */
const LABEL = /^(axis|axes|coordinate|coordinates|direction|value|values|side|plane|term|terms|position|component|shirt|ray|rays|factor|box)$/;
/** May follow "a squared" without turning "a" into the article. */
const JOINING = /^(is|equals|and|so|because|but|which|then|when|or|that|if|for|where|as|gives|means)$/;

interface Node {
  tex: string;
  /** Evidence gathered so far. */
  letters: number;
  strong: number;
  numbers: number;
  /** Something only said about maths: a power, a root, sine of. */
  special: number;
  ops: number;
  rel: number;
  atom?: boolean;
}

const leaf = (tex: string, extra: Partial<Node> = {}): Node => ({ tex, letters: 0, strong: 0, numbers: 0, special: 0, ops: 0, rel: 0, ...extra });
const join = (tex: string, parts: Node[], extra: Partial<Node> = {}): Node => {
  const n = leaf(tex);
  for (const p of [...parts, leaf("", extra)]) {
    for (const k of ["letters", "strong", "numbers", "special", "ops", "rel"] as const) n[k] += p[k];
  }
  return n;
};

class Reader {
  i: number;
  private depth = 0;
  constructor(all: Word[], start: number) {
    // Nobody speaks a longer formula, and the cap keeps repetitive transcripts cheap.
    this.words = all.length > start + 80 ? all.slice(0, start + 80) : all;
    this.i = start;
  }
  readonly words: Word[];
  /** The next words match, with no punctuation inside the phrase or just before it. */
  phrase(p: string): boolean {
    const want = p.split(" ");
    if (this.i > 0 && this.moved && this.words[this.i - 1].stop) return false;
    for (let k = 0; k < want.length; k++) {
      const t = this.words[this.i + k];
      if (!t || t.w !== want[k] || (k + 1 < want.length && t.stop)) return false;
    }
    this.i += want.length;
    this.moved = true;
    return true;
  }
  moved = false;
  any(...ps: string[]): boolean {
    return ps.some((p) => this.phrase(p));
  }
  next(): Word | null {
    if (this.moved && this.words[this.i - 1]?.stop) return null;
    return this.words[this.i] ?? null;
  }
  take() {
    this.i++;
    this.moved = true;
  }
  /** Runs f, undoing any reading if it finds nothing. */
  attempt<T>(f: () => T | null): T | null {
    const [i, moved] = [this.i, this.moved];
    const r = f();
    if (r === null) {
      this.i = i;
      this.moved = moved;
    }
    return r;
  }

  number(): Node | null {
    const t = this.next();
    if (!t) return null;
    if (/^\d+(\.\d+)?$/.test(t.w)) {
      this.take();
      return leaf(t.w, { numbers: 1, atom: true });
    }
    const ten = TENS.indexOf(t.w);
    const unit = UNITS.indexOf(t.w);
    if (ten < 0 && unit < 0) return null;
    this.take();
    let v = ten >= 0 ? (ten + 2) * 10 : unit;
    if (ten >= 0) {
      const u = UNITS.indexOf(this.next()?.w ?? "");
      if (u > 0 && u < 10) {
        v += u;
        this.take();
      }
    }
    let tex = String(v);
    const digits = this.attempt(() => {
      if (!this.phrase("point")) return null;
      let d = "";
      for (let k = 0; k < 8; k++) {
        const u = UNITS.indexOf(this.next()?.w ?? "");
        if (u < 0 || u > 9) break;
        d += u;
        this.take();
      }
      return d || null;
    });
    if (digits) tex += `.${digits}`;
    return leaf(tex, { numbers: 1, atom: true });
  }

  letter(): Node | null {
    const t = this.next();
    if (!t) return null;
    const after = t.stop ? undefined : this.words[this.i + 1];
    if (after && LABEL.test(after.w)) return null;
    if (t.w === "pi" || GREEK.has(t.w)) {
      this.take();
      return leaf(`\\${t.w}`, { letters: 1, strong: t.w === "theta" || t.w === "pi" ? 1 : 0, atom: true });
    }
    if (!/^[a-z]$/.test(t.w) || t.w === "i" || t.w === "o") return null;
    // "a" is the article unless what follows could only continue a formula.
    if (t.w === "a" && after && !this.continues(after.w)) return null;
    this.take();
    return leaf(t.raw, { letters: 1, strong: STRONG.has(t.w) ? 1 : 0, atom: true });
  }
  private continues(w: string): boolean {
    return /^(squared|cubed|plus|minus|times|over|equals|to|divided|is|and|or|all)$/.test(w) || (/^[b-hj-z]$/.test(w));
  }

  func(): Node | null {
    return this.attempt(() => {
      if (this.depth > 8) return null;
      // "minus the square root of", once a formula is under way.
      if (this.moved) this.phrase("the");
      const root = this.phrase("square root of") ? "\\sqrt" : this.phrase("cube root of") ? "\\sqrt[3]" : null;
      if (root) {
        const a = this.deeper((r) => r.factor());
        return a && join(`${root}{${a.tex}}`, [a], { special: 1 });
      }
      let name: string | null = null;
      if (this.any("natural log of", "natural logarithm of")) name = "\\ln";
      else {
        const t = this.next();
        if (!t || !Object.hasOwn(FUNCS, t.w) || t.stop) return null;
        name = FUNCS[t.w];
        const loose = /^(log|sin|tan|cos)$/.test(t.w);
        this.take();
        const squared = this.phrase("squared");
        if (squared) name += "^2";
        const of = this.phrase("of");
        if (!of && loose && t.w !== "cos" && t.w !== "sin" && t.w !== "tan") return null;
      }
      const a = this.deeper((r) => r.scaled());
      if (!a || (!a.strong && !a.numbers && !a.special && !a.tex.includes("\\"))) return null;
      return join(`${name} ${a.tex}`, [a], { special: 1 });
    });
  }
  private deeper(f: (r: Reader) => Node | null): Node | null {
    this.depth++;
    const n = f(this);
    this.depth--;
    return n;
  }
  /** "two x" or a single factor, as in the sine of two x. */
  scaled(): Node | null {
    const a = this.factor();
    if (!a || !a.atom || a.letters) return a;
    const b = this.attempt(() => this.letter());
    return b ? this.power(join(a.tex + gap(a.tex, b.tex) + b.tex, [a, b])) : a;
  }

  calculus(): Node | null {
    return this.attempt(() => {
      const d = (): string | null => {
        const t = this.next();
        const joined = t && /^d([a-z])$/.exec(t.w);
        if (joined) {
          this.take();
          return joined[1];
        }
        if (t?.w !== "d" || t.stop) return null;
        this.take();
        const v = this.next();
        if (!v || !(/^[a-z]$/.test(v.w) || GREEK.has(v.w))) return null;
        this.take();
        return GREEK.has(v.w) ? `\\${v.w}` : v.w;
      };
      if (this.any("integral of", "integral from")) {
        const bounded = this.words[this.i - 1].w === "from";
        let sign = "\\int";
        const used: Node[] = [];
        if (bounded) {
          const lo = this.signed();
          const hi = lo && this.phrase("to") ? this.signed() : null;
          if (!lo || !hi || !this.phrase("of")) return null;
          sign += `_{${lo.tex}}^{${hi.tex}}`;
          used.push(lo, hi);
        }
        const body = this.deeper((r) => r.sum(true));
        const v = body && this.attempt(d);
        return v ? join(`${sign} ${body.tex} \\, d${v}`, [...used, body], { special: 2 }) : null;
      }
      const y = this.attempt(() => {
        if (!this.any("d by", "d over")) return null;
        return d();
      });
      if (y) {
        this.phrase("of");
        const body = this.deeper((r) => r.product());
        return body && join(`\\frac{d}{d${y}} ${body.tex}`, [body], { special: 2 });
      }
      const top = d();
      if (!top) return null;
      this.any("by", "over");
      const bottom = d();
      return bottom && top !== bottom ? leaf(`\\frac{d${top}}{d${bottom}}`, { special: 2, letters: 2 }) : null;
    });
  }

  factor(): Node | null {
    const base = this.calculus() ?? this.func() ?? this.typed() ?? this.number() ?? this.letter();
    return base && this.power(base);
  }
  /** Already in symbols, such as 2x or x^2. */
  typed(): Node | null {
    const t = this.next();
    if (!t || !/^(\d+(\.\d+)?[a-z](\^\d)?|[a-z]\^\d)$/.test(t.w) || /^\d+[sthdm]$/.test(t.w)) return null;
    this.take();
    return leaf(t.raw, { letters: 1, numbers: 1, strong: /[xyznt]/.test(t.w) ? 1 : 0 });
  }

  power(base: Node): Node {
    const last = base.tex.endsWith("}") || /^\\(sin|cos|tan|log|ln)/.test(base.tex) ? null : base;
    if (!last) return base;
    if (this.phrase("squared")) return join(`${base.tex}^2`, [base], { special: 1 });
    if (this.phrase("cubed")) return join(`${base.tex}^3`, [base], { special: 1 });
    const e = this.attempt(() => {
      const raised = this.phrase("raised");
      if (!this.phrase("to the")) return null;
      if (this.any("power of", "power")) return this.signed();
      const t = this.next();
      if (t && Object.hasOwn(ORDINALS, t.w)) {
        this.take();
        this.phrase("power");
        return leaf(ORDINALS[t.w], { numbers: 1 });
      }
      const n = this.signed();
      if (!n) return null;
      if (this.phrase("power") || raised) return n;
      // "ten to the two" and "add x to the y" are too easily ordinary speech.
      const named = base.tex === "e" || (base.letters > 0 && (n.tex.startsWith("-") || (n.numbers > 0 && !n.letters) || n.tex === "n"));
      return named ? n : null;
    });
    return e ? join(`${base.tex}^{${e.tex}}`.replace(/\^\{(\w)\}$/, "^$1"), [base, e], { special: 1 }) : base;
  }
  /** An exponent or limit: optional minus, then a number and/or letter. */
  signed(): Node | null {
    return this.attempt(() => {
      const minus = this.any("minus", "negative");
      const a = this.number();
      const b = this.letter();
      if (!a && !b) return null;
      const parts = [a, b].filter((x): x is Node => x !== null);
      return join((minus ? "-" : "") + parts.map((p) => p.tex).join(""), parts);
    });
  }

  product(inIntegral = false): Node | null {
    let left = this.factor();
    if (!left) return null;
    for (;;) {
      if (inIntegral && /^d[a-z]?$/.test(this.next()?.w ?? "")) return left;
      const l: Node = left;
      const more: Node | null = this.attempt((): Node | null => {
        if (this.any("times", "multiplied by")) {
          const b = this.deeper((r) => r.factor());
          return b && join(`${l.tex} ${l.letters || b.letters ? "\\cdot" : "\\times"} ${b.tex}`, [l, b], { ops: 1 });
        }
        if (this.any("divided by", "over")) {
          const b = this.deeper((r) => r.scaled());
          return b && join(`\\frac{${l.tex}}{${b.tex}}`, [l, b], { ops: 1 });
        }
        // Side by side: two x, x sine of x, m a. Never two numbers.
        const b = this.factor();
        if (!b || (b.numbers > 0 && !b.letters && !b.special)) return null;
        return join(l.tex + gap(l.tex, b.tex) + b.tex, [l, b]);
      });
      if (!more) return left;
      left = more;
    }
  }

  sum(inIntegral = false): Node | null {
    if (this.depth > 8) return null;
    let left = this.attempt((): Node | null => {
      const minus = this.any("minus", "negative");
      const a = this.product(inIntegral);
      return a && (minus ? join(`-${a.tex}`, [a]) : a);
    });
    while (left) {
      const l: Node = left;
      const more: Node | null = this.attempt((): Node | null => {
        if (this.phrase("all over")) {
          const b = this.scaled();
          return b && join(`\\frac{${l.tex}}{${b.tex}}`, [l, b], { ops: 1 });
        }
        const op = this.phrase("plus or minus") ? "\\pm" : this.phrase("plus") ? "+" : this.phrase("minus") ? "-" : null;
        if (!op) return null;
        const b = this.product(inIntegral);
        return b && join(`${l.tex} ${op} ${b.tex}`, [l, b], { ops: 1 });
      });
      if (!more) break;
      left = more;
    }
    return left;
  }

  statement(): Node | null {
    let left = this.sum();
    while (left) {
      const l: Node = left;
      const more: Node | null = this.attempt((): Node | null => {
        const op = this.any("is less than or equal to", "less than or equal to") ? "\\le"
          : this.any("is greater than or equal to", "greater than or equal to") ? "\\ge"
            : this.any("is less than", "less than") ? "<"
              : this.any("is greater than", "greater than") ? ">"
                : this.any("is not equal to", "does not equal") ? "\\ne"
                  : this.any("equals", "is equal to", "equal to") ? "=" : null;
        const b = op && this.sum();
        return b ? join(`${l.tex} ${op} ${b.tex}`, [l, b], { rel: 1 }) : null;
      });
      if (!more) break;
      left = more;
    }
    return left;
  }
}

const gap = (a: string, b: string) => (/\\[a-z]+$/i.test(a) && /^[a-z]/i.test(b) ? " " : b.startsWith("\\") && !/^\\(frac|sqrt|pi|theta)/.test(b) ? " " : "");

function convincing(n: Node, words: Word[], start: number, end: number): boolean {
  const after = words[end - 1].stop ? undefined : words[end];
  if (words[start].w === "a" && !n.ops && !n.rel && after && !JOINING.test(after.w)) return false;
  // A dangling operator or relation means the formula was not understood to its end.
  if (after && /^(times|over|squared|cubed)$/.test(after.w)) return false;
  if (n.special) return n.letters > 0 || n.special > 1 || n.numbers > 0;
  if (n.strong && (n.ops || n.rel)) return true;
  if (n.rel && n.letters + n.numbers >= 3) return true;
  return false;
}

function convert(text: string): string {
  const words: Word[] = [];
  const re = /\S+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let raw = m[0];
    let from = m.index;
    const lead = /^["'([\u201c\u2018]+/.exec(raw)?.[0] ?? "";
    raw = raw.slice(lead.length);
    from += lead.length;
    let cut = raw.length;
    while (cut > 0 && ".,;:!?\"')]\u201d\u2019\u2026".includes(raw[cut - 1])) cut--;
    const word = raw.slice(0, cut);
    if (lead && words.length) words[words.length - 1].stop = true;
    words.push({ raw: word, w: word === "I" ? "I" : word.toLowerCase(), start: from, end: from + cut, stop: cut < raw.length });
  }
  let out = "";
  let done = 0;
  for (let i = 0; i < words.length; ) {
    const r = new Reader(words, i);
    const n = r.statement();
    if (n && convincing(n, words, i, r.i)) {
      out += `${text.slice(done, words[i].start)}$${n.tex}$`;
      done = words[r.i - 1].end;
      i = r.i;
    } else i++;
  }
  return out + text.slice(done);
}

/**
 * Turns maths spoken in English into $...$, only where the words leave little doubt. Existing
 * formulas are untouched.
 */
export function mathify(text: string): string {
  if (text.length > 20_000) return text;
  if (!/[$\\]/.test(text)) return convert(text);
  const parts = segmentMath(text);
  // Escapes and stray marks are the writer's own notation, so leave the text exactly as it was.
  if (parts.every((p) => p.type === "text")) return /\\|\$(?!\d)/.test(text) ? text : convert(text);
  let out = "";
  let at = 0;
  for (const p of parts) {
    if (p.type !== "text") {
      const i = text.indexOf(p.value, at);
      const open = Math.max(at, text.slice(at, i).search(/(\$\$|\$|\\\[|\\\()\s*$/) + at);
      const mark = /^(\$\$|\$|\\\[|\\\()/.exec(text.slice(open))?.[0] ?? "$";
      const end = text.indexOf({ "$$": "$$", $: "$", "\\[": "\\]", "\\(": "\\)" }[mark]!, i + p.value.length) + mark.length;
      out += text.slice(open, end);
      at = end;
    } else {
      const raw = text.startsWith(p.value, at);
      if (!raw) return text;
      out += convert(p.value);
      at += p.value.length;
    }
  }
  return out;
}
