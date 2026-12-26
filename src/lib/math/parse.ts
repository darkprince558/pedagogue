import { type Expr, type FnName, LIMITS, type RelOp, type Relation, num, size, some, variable } from "./ast";

export interface ParsedMath {
  ok: true;
  /** The whole expression, or the leftmost side when there is a relation. */
  expr: Expr;
  relation?: Relation;
  /** Every relation on the line when there is more than one, e.g. "x = 2 or x = -3". */
  alternatives?: Relation[];
  joiner?: "or" | "and";
  /** Set when the line opens with a relation sign and so carries on from the line above. */
  continues?: RelOp;
  /** The notation has two common readings, e.g. 1/2x, so nothing should be called wrong. */
  ambiguous?: boolean;
}
export type ParseResult = ParsedMath | { ok: false; reason: string };

type Tok = { k: "num" | "id" | "cmd" | "sym"; s: string; sp: boolean };

class ParseError extends Error {}
const fail = (reason: string): never => {
  throw new ParseError(reason);
};

const FN: Record<string, FnName> = {
  sin: "sin", cos: "cos", tan: "tan", sec: "sec", csc: "csc", cosec: "csc", cot: "cot",
  arcsin: "arcsin", arccos: "arccos", arctan: "arctan", asin: "arcsin", acos: "arccos", atan: "arctan",
  sinh: "sinh", cosh: "cosh", tanh: "tanh", ln: "ln", exp: "exp", abs: "abs",
};
const INVERSE: Partial<Record<FnName, FnName>> = { sin: "arcsin", cos: "arccos", tan: "arctan" };
const GREEK = new Set(
  ("alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi rho sigma tau " +
    "upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Sigma Upsilon Phi Psi Omega ell hbar").split(" "),
);
/** Words that may sit inside a run of letters, as in "2sinx" or "2pir". Longest first. */
const EMBEDDED = [
  "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "asin", "acos", "atan", "cosec", "sqrt", "cbrt", "theta",
  "sin", "cos", "tan", "sec", "csc", "cot", "log", "exp", "abs", "ln", "pi",
];
/** Not "at", "as" or "us", which are products in v = u + at and friends. */
const PROSE = new Set("the is of so if to we let for are not has had was but can all now get you add both this that with when from".split(" "));
const RELS: Record<string, RelOp> = {
  "=": "=", "<": "<", ">": ">", "<=": "<=", ">=": ">=", "!=": "!=", "~": "~",
  lt: "<", gt: ">", le: "<=", leq: "<=", leqslant: "<=", ge: ">=", geq: ">=", geqslant: ">=",
  ne: "!=", neq: "!=", approx: "~", approxeq: "~", simeq: "~",
};
const DROP = new Set(
  ("left right mleft mright big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr quad qquad displaystyle " +
    "textstyle limits nolimits thinspace medspace thickspace enspace , ; : ! >").split(" "),
);
const PREFIX = new Set(
  "implies Rightarrow Longrightarrow longrightarrow rightarrow to therefore because iff Leftrightarrow Longleftrightarrow".split(" "),
);
const UNICODE: [RegExp, string][] = [
  [/[\u2212\u2013]/g, "-"], [/\u00d7/g, "\\times "], [/\u00f7/g, "\\div "], [/[\u00b7\u22c5]/g, "\\cdot "],
  [/\u00b2/g, "^{2}"], [/\u00b3/g, "^{3}"], [/\u2264/g, "\\le "], [/\u2265/g, "\\ge "], [/\u2260/g, "\\ne "],
  [/\u2248/g, "\\approx "], [/\u03c0/g, "\\pi "], [/\u03b8/g, "\\theta "], [/\u222b/g, "\\int "], [/\u221e/g, "\\infty "],
  [/\u00b1/g, "\\pm "], [/\u2213/g, "\\mp "], [/[\u21d2\u2192]/g, "\\implies "], [/\u2234/g, "\\therefore "],
  [/\u221a/g, "\\sqrt "], [/\u00b0/g, "^\\circ "], [/[\u2018\u2019\u2032]/g, "'"],
];

function letters(run: string, sp: boolean, next: string, out: Tok[], flag: () => void) {
  const push = (k: Tok["k"], s: string) => out.push({ k, s, sp: sp && s.length > 0 });
  if (run === "or" || run === "and") return push("sym", run);
  if (GREEK.has(run)) return push("cmd", run);
  if (run === "inf" || run === "infinity") return push("cmd", "infty");
  if (PROSE.has(run.toLowerCase())) fail("There are words on this line");
  let loose = 0;
  for (let i = 0; i < run.length; ) {
    const word = EMBEDDED.find((w) => run.startsWith(w, i));
    if (word) {
      if (/^a(sin|cos|tan)$/.test(word) && (run !== word || next !== "(")) flag();
      push("cmd", word);
      i += word.length;
      sp = false;
    } else {
      push("id", run[i]);
      loose++;
      i++;
      sp = false;
    }
  }
  if (loose >= 4 && run.length >= 4) fail("There are words on this line");
}

function tokenize(src: string, flag: () => void): Tok[] {
  let s = src;
  for (const [re, to] of UNICODE) s = s.replace(re, to);
  const out: Tok[] = [];
  let sp = false;
  const push = (k: Tok["k"], v: string) => {
    out.push({ k, s: v, sp });
    sp = false;
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c <= " " || c === "\u00a0" || c === "&") {
      sp = true;
      i++;
      continue;
    }
    if (c >= "0" && c <= "9" || (c === "." && /\d/.test(s[i + 1] ?? ""))) {
      const grouped = /^\d{1,3}(?:(?:,|\{,\})\d{3})+(?!\d)(?:\.\d+)?/.exec(s.slice(i, i + 60));
      const plain = /^\d*\.?\d*/.exec(s.slice(i, i + 60));
      const text = (grouped ?? plain)![0];
      if (grouped && !text.includes("{")) flag();
      // "2e-3" could be scientific notation or 2e - 3.
      if (/^[eE][-+]?\d/.test(s.slice(i + text.length, i + text.length + 3))) flag();
      push("num", text.replace(/[,{}]/g, ""));
      i += text.length;
      continue;
    }
    if (c === "\\") {
      const name = /^\\([A-Za-z]+|.)/.exec(s.slice(i, i + 40))?.[1] ?? fail("Unfinished command");
      i += name.length + 1;
      if (DROP.has(name) || name === " ") {
        if (s[i] === "." && (name === "left" || name === "right")) fail("One-sided brackets");
        sp = true;
        continue;
      }
      if (name === "mathrm" || name === "operatorname" || name === "text" || name === "textrm" || name === "mathit" || name === "mathbf") {
        const m = /^\s*\{([^{}]{0,40})\}/.exec(s.slice(i, i + 60));
        if (!m) fail("Unfinished text");
        const word = m![1].trim();
        i += m![0].length;
        if (word === "or" || word === "and") push("sym", word);
        else if (word === "" || word === "so") sp = true;
        else if (name === "text" || name === "textrm") fail("There are words on this line");
        else if (Object.hasOwn(FN, word) || word === "log") push("cmd", word);
        else if (/^[A-Za-z]+$/.test(word)) push("id", word);
        else fail("There are words on this line");
        continue;
      }
      const alias: Record<string, string> = {
        dfrac: "frac", tfrac: "frac", cfrac: "frac", lbrack: "[", rbrack: "]", lparen: "(", rparen: ")",
        lvert: "|", rvert: "|", vert: "|", mid: "|", "{": "(", "}": ")", lbrace: "(", rbrace: ")",
        differentialD: "d", exponentialE: "e", imaginaryI: "i", "%": "%", lor: "or", vee: "or", land: "and", wedge: "and",
        cdot: "*", times: "*", ast: "*", div: "div", prime: "'", colon: ":", degree: "circ",
      };
      const a = Object.hasOwn(alias, name) ? alias[name] : name;
      if (a.length === 1 && /[a-z]/.test(a)) push("id", a);
      else if (a.length > 1 && a !== "or" && a !== "and") push("cmd", a);
      else push("sym", a);
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      const run = /^[A-Za-z]+/.exec(s.slice(i))![0];
      letters(run, sp, s[i + run.length] ?? "", out, flag);
      sp = false;
      i += run.length;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "!=") {
      push("sym", two);
      i += 2;
    } else if (two === "**") {
      push("sym", "^");
      i += 2;
    } else if (two === "+-") {
      push("cmd", "pm");
      i += 2;
    } else if (two === "->" || two === "=>") {
      push("cmd", "implies");
      i += 2;
    } else if ("+-*/^_(){}[]|=<>,;!%'~".includes(c)) {
      push("sym", c);
      i++;
    } else fail("There is a symbol here I can't read");
  }
  return out;
}

const isLit = (e: Expr): e is Expr & { type: "num" } => e.type === "num" && Number.isInteger(e.value);

class Parser {
  i = 0;
  depth = 0;
  bars = 0;
  ambiguous = false;
  /** Innermost open integral; `v` is filled in once its dx has been read. */
  integral: { v: string | null; level: number } | null = null;
  level = 0;

  constructor(readonly t: Tok[]) {}

  peek(o = 0): Tok | undefined {
    return this.t[this.i + o];
  }
  is(s: string, o = 0): boolean {
    const t = this.peek(o);
    return t !== undefined && t.s === s && (t.k === "sym" || t.k === "cmd");
  }
  eat(s: string): boolean {
    if (!this.is(s)) return false;
    this.i++;
    return true;
  }
  need(s: string) {
    if (!this.eat(s)) fail(s === ")" || s === "}" || s === "]" ? "A bracket is not closed" : `Expected ${s}`);
  }
  nested<T>(f: () => T): T {
    if (++this.depth > LIMITS.depth) fail("This is nested too deeply");
    const r = f();
    this.depth--;
    return r;
  }

  sum(): Expr {
    return this.nested(() => {
      let left = this.signed();
      for (;;) {
        if (this.integral?.v && this.integral.level === this.level) return left;
        if (this.eat("+")) left = { type: "add", a: left, b: this.signed() };
        else if (this.eat("-")) left = { type: "add", a: left, b: { type: "neg", a: this.signed() } };
        else if (this.eat("pm")) left = { type: "add", a: left, b: { type: "pm", a: this.signed(), sign: 1 } };
        else if (this.eat("mp")) left = { type: "add", a: left, b: { type: "pm", a: this.signed(), sign: -1 } };
        else return left;
      }
    });
  }

  /** Reads leading signs, then whatever `body` reads. */
  signs(body: () => Expr): Expr {
    let minus = false;
    let pm: 0 | 1 | -1 = 0;
    for (;;) {
      if (this.eat("-")) minus = !minus;
      else if (this.eat("pm")) pm = 1;
      else if (this.eat("mp")) pm = -1;
      else if (!this.eat("+")) break;
    }
    let e = body();
    if (pm) e = { type: "pm", a: e, sign: pm };
    return minus ? { type: "neg", a: e } : e;
  }
  signed(): Expr {
    return this.signs(() => this.product());
  }

  /** Whether the next token can start a factor, which makes it an implicit product. */
  startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.k === "num" || t.k === "id") return true;
    if (t.k === "sym") return t.s === "(" || t.s === "[" || t.s === "{" || (t.s === "|" && this.bars === 0);
    return !Object.hasOwn(RELS, t.s) && !PREFIX.has(t.s) && !["div", "pm", "mp", "circ", "cdots", "ldots", "dots"].includes(t.s);
  }

  isDx(): boolean {
    const d = this.peek();
    const x = this.peek(1);
    return this.integral !== null && this.integral.v === null && d?.k === "id" && d.s === "d" && x !== undefined &&
      (x.k === "id" || (x.k === "cmd" && GREEK.has(x.s)));
  }

  product(): Expr {
    let left = this.factorOrDx();
    let slash = false;
    for (;;) {
      if (this.integral?.v && this.integral.level === this.level) return left;
      if (this.eat("*")) {
        left = { type: "mul", a: left, b: this.signs(() => this.factorOrDx()) };
        slash = false;
      } else if (this.is("/") || this.is("div")) {
        this.i++;
        left = { type: "div", a: left, b: this.signs(() => this.factor()) };
        slash = true;
      } else if (this.isDx()) {
        left = { type: "mul", a: left, b: this.factorOrDx() };
      } else if (this.startsFactor()) {
        if (slash) this.ambiguous = true;
        const prevNum = this.t[this.i - 1]?.k === "num";
        const next = this.peek()!;
        if (prevNum && next.k === "num" && !this.afterExponent) fail("Two numbers sit side by side");
        const b = this.factor();
        // 2\frac{1}{3} is normally a mixed number, but can be a product.
        if (isLit(left) && prevNum && b.type === "div" && isLit(b.a) && isLit(b.b) && next.s === "frac") {
          this.ambiguous = true;
          left = { type: "add", a: left, b };
        } else left = { type: "mul", a: left, b };
      } else return left;
    }
  }

  factorOrDx(): Expr {
    if (!this.isDx()) return this.factor();
    this.i++;
    this.integral!.v = this.name();
    return num(1);
  }

  afterExponent = false;

  factor(): Expr {
    let e = this.primary();
    this.afterExponent = false;
    let raised = false;
    for (;;) {
      if (this.is("^")) {
        if (this.is("circ", 1)) {
          this.i += 2;
          e = { type: "mul", a: e, b: { type: "const", name: "deg" } };
          continue;
        }
        if (this.is("{", 1) && this.is("circ", 2) && this.is("}", 3)) {
          this.i += 4;
          e = { type: "mul", a: e, b: { type: "const", name: "deg" } };
          continue;
        }
        this.i++;
        if (raised) this.ambiguous = true;
        raised = true;
        e = { type: "pow", a: e, b: this.exponent() };
        this.afterExponent = this.t[this.i - 1]?.k === "num";
      } else if (this.is("!") && !this.is("=", 1)) {
        this.i++;
        e = { type: "fn", name: "fact", a: e };
      } else if (this.eat("%")) e = { type: "div", a: e, b: num(100) };
      else return e;
    }
  }

  exponent(): Expr {
    if (this.is("{") || this.is("(")) return this.group();
    return this.signs(() => {
      const t = this.peek();
      if (t?.k === "num" && t.s.length > 1) this.ambiguous = true;
      if (t?.k === "num" && t.s.length > 1 && this.latex) return this.single();
      return this.primary();
    });
  }

  latex = false;

  /** One LaTeX argument: a braced group or a single character. */
  arg(): Expr {
    if (this.is("{")) return this.group();
    return this.single();
  }
  single(): Expr {
    const t = this.peek();
    if (t?.k === "num" && t.s.length > 1 && /\d/.test(t.s[0])) {
      this.t[this.i] = { ...t, s: t.s.slice(1), sp: false };
      return num(Number(t.s[0]));
    }
    return this.primary();
  }

  group(): Expr {
    const open = this.peek()?.s;
    const close = open === "(" ? ")" : open === "[" ? "]" : open === "{" ? "}" : fail("Something is missing here");
    this.i++;
    if (this.is(close)) fail("There is an empty space to fill in");
    const bars = this.bars;
    this.bars = 0;
    this.level++;
    const e = this.sum();
    this.level--;
    this.bars = bars;
    this.need(close);
    return e;
  }

  /** A variable's name, including any subscript. */
  name(): string {
    const t = this.peek();
    if (!t || !(t.k === "id" || (t.k === "cmd" && GREEK.has(t.s)))) return fail("Expected a letter");
    this.i++;
    let n = t.s;
    if (this.eat("_")) {
      if (this.eat("{")) {
        let text = "";
        while (this.i < this.t.length && !this.is("}")) text += this.t[this.i++].s;
        this.need("}");
        n += `_${text}`;
      } else {
        const s = this.peek() ?? fail("A subscript is missing");
        this.i++;
        if (s.k === "num" && s.s.length > 1) {
          n += `_${s.s[0]}`;
          this.t[--this.i] = { ...s, s: s.s.slice(1) };
        } else if (s.k === "num" || s.k === "id" || GREEK.has(s.s)) n += `_${s.s}`;
        else fail("I can't read that subscript");
      }
    }
    return n;
  }

  primary(): Expr {
    return this.nested(() => {
      const t = this.peek() ?? fail("Something is missing at the end");
      if (t.k === "num") {
        this.i++;
        const value = Number(t.s);
        if (!Number.isFinite(value)) fail("I can't read that number");
        const dot = t.s.indexOf(".");
        const places = dot < 0 ? 0 : t.s.length - dot - 1;
        return places > 0 ? { type: "num", value, ulp: 10 ** -places } : num(value);
      }
      if (t.s === "(" || t.s === "[" || t.s === "{") return this.group();
      if (t.k === "sym" && t.s === "|") {
        this.i++;
        const bars = this.bars;
        this.bars = 1;
        const a = this.sum();
        this.need("|");
        this.bars = bars;
        return { type: "fn", name: "abs", a };
      }
      if (t.k === "id" || GREEK.has(t.s)) return this.letter();
      if (t.k === "cmd") return this.command(t.s);
      return fail("Something is missing or out of place");
    });
  }

  letter(): Expr {
    const t = this.peek()!;
    const bare = !this.is("_", 1);
    // ASCII d/dx and dy/dx.
    if (t.s === "d" && bare) {
      const plainId = (o: number) => this.peek(o)?.k === "id";
      if (this.is("/", 1) && this.peek(2)?.s === "d" && plainId(3)) {
        this.i += 3;
        return this.derivative(this.name(), 1);
      }
      if (plainId(1) && this.is("/", 2) && this.peek(3)?.s === "d" && plainId(4)) {
        const y = this.peek(1)!.s;
        this.i += 4;
        return variable(`d${y}/d${this.name()}`);
      }
    }
    if (t.s === "e" && bare && !this.is("'", 1)) {
      this.i++;
      return { type: "const", name: "e" };
    }
    let n = this.name();
    while (this.is("'") || (this.is("^") && this.is("'", 1)) || (this.is("^") && this.is("{", 1) && this.is("'", 2))) {
      if (this.eat("'")) n += "'";
      else if (this.is("'", 1)) {
        this.i += 2;
        n += "'";
      } else {
        this.i += 2;
        while (this.eat("'")) n += "'";
        this.need("}");
      }
    }
    // f(x) names a function's value; h(a + b) is far more likely a product.
    if (this.is("(") && /^[fghyFGH]'*$/.test(n)) {
      const inner = this.peek(1);
      const simple = this.is(")", 2) && inner && (inner.k === "id" || GREEK.has(inner.s) || (inner.k === "num" && /^[fF]|'/.test(n)));
      if (simple && !(/^[yFGH]/.test(n) && !/^[xt]$/.test(inner.s))) {
        this.i += 3;
        return variable(`${n}(${inner.s})`);
      }
      if (/^f|'/.test(n)) fail("I can't check function notation like this");
    }
    return variable(n);
  }

  command(c: string): Expr {
    this.i++;
    if (c === "pi") return { type: "const", name: "pi" };
    if (c === "frac") return this.frac();
    if (c === "sqrt" || c === "cbrt") {
      let n = c === "cbrt" ? 3 : 2;
      if (this.latex && this.is("[")) {
        const idx = this.group();
        if (!isLit(idx) || idx.value < 2 || idx.value > 99) return fail("I can only read whole-number roots");
        n = idx.value;
      }
      return { type: "root", n, a: this.is("(") ? this.group() : this.arg() };
    }
    if (c === "int") return this.int();
    if (c === "log") {
      let base: Expr | undefined;
      if (this.eat("_")) base = this.arg();
      return this.call((a) => ({ type: "log", a, ...(base ? { base } : {}) }));
    }
    if (Object.hasOwn(FN, c)) {
      const name = FN[c];
      return this.call((a) => ({ type: "fn", name, a }), INVERSE[name]);
    }
    if (c === "placeholder") return fail("There is an empty box to fill in");
    if (c === "infty") return fail("I can't check infinity yet");
    return fail(`I can't check \\${c} yet`);
  }

  /** The argument (and any power) after a function name. */
  call(make: (a: Expr) => Expr, inverse?: FnName): Expr {
    let power: Expr | null = null;
    if (this.eat("^")) {
      power = this.exponent();
      const minusOne = power.type === "neg" && power.a.type === "num" && power.a.value === 1;
      if (minusOne) {
        power = null;
        if (!inverse) return fail("I can't tell what the -1 means here");
        const f = inverse;
        make = (a) => ({ type: "fn", name: f, a });
      }
    }
    let a: Expr;
    if (this.is("(") || this.is("{") || this.is("[")) {
      a = this.group();
      if (this.is("^") && !power) this.ambiguous = true;
    } else if (this.is("|")) a = this.primary();
    else {
      a = this.signs(() => {
        let left = this.factor();
        for (;;) {
          const t = this.peek();
          const more = t && !this.isDx() &&
            (t.k === "num" || t.k === "id" || GREEK.has(t.s) || t.s === "pi" || t.s === "frac" || t.s === "sqrt");
          if (!more) return left;
          if (t.k === "num" && !this.afterExponent) fail("Two numbers sit side by side");
          left = { type: "mul", a: left, b: this.factor() };
        }
      });
      if (this.is("/") || this.is("*") || this.is("(")) this.ambiguous = true;
    }
    const e = make(a);
    return power ? { type: "pow", a: e, b: power } : e;
  }

  frac(): Expr {
    // \frac{d}{dx}, \frac{d^2}{dx^2}, \frac{dy}{dx}, \frac{d^2y}{dx^2}
    const start = this.i;
    if (this.eat("{") && this.peek()?.s === "d" && this.peek()?.k === "id") {
      this.i++;
      const order = this.order();
      const y = this.is("}") ? "" : this.tryName();
      if (y !== null && this.eat("}") && this.eat("{") && this.peek()?.s === "d") {
        this.i++;
        const x = this.tryName();
        if (x && this.order() === order && this.eat("}")) {
          return y ? variable(order === 1 ? `d${y}/d${x}` : `d${order}${y}/d${x}`) : this.derivative(x, order);
        }
      }
    }
    this.i = start;
    const a = this.arg();
    return { type: "div", a, b: this.arg() };
  }
  tryName(): string | null {
    const t = this.peek();
    return t && (t.k === "id" || GREEK.has(t.s)) ? this.name() : null;
  }
  order(): number {
    if (!this.is("^")) return 1;
    const save = this.i;
    this.i++;
    const braced = this.eat("{");
    const t = this.peek();
    if (t?.k === "num" && /^[1-4]$/.test(t.s)) {
      this.i++;
      if (!braced || this.eat("}")) return Number(t.s);
    }
    this.i = save;
    return -1;
  }

  derivative(v: string, order: number): Expr {
    const bracketed = this.is("(") || this.is("[") || this.is("{");
    const a = bracketed ? this.factor() : this.signs(() => this.product());
    if (bracketed ? this.startsFactor() : this.is("+") || this.is("-")) this.ambiguous = true;
    return { type: "diff", a, v, order };
  }

  int(): Expr {
    let lo: Expr | undefined;
    let hi: Expr | undefined;
    for (let k = 0; k < 2; k++) {
      if (!lo && this.eat("_")) lo = this.bound();
      else if (!hi && this.eat("^")) hi = this.bound();
    }
    if (!lo !== !hi) fail("This integral is missing a limit");
    const outer = this.integral;
    const own: { v: string | null; level: number } = { v: null, level: this.level };
    this.integral = own;
    const a = this.sum();
    this.integral = outer;
    const v = own.v ?? fail("This integral needs a dx");
    return { type: "int", a, v, ...(lo && hi ? { lo, hi } : {}) };
  }
  bound(): Expr {
    const outer = this.integral;
    this.integral = null;
    const e = this.is("{") ? this.group() : this.signs(() => this.single());
    this.integral = outer;
    return e;
  }

  relation(first?: Expr): Relation {
    const exprs = [first ?? this.sum()];
    const ops: RelOp[] = [];
    for (;;) {
      const t = this.peek();
      if (!t || t.k === "num" || t.k === "id" || !Object.hasOwn(RELS, t.s)) return { exprs, ops };
      this.i++;
      ops.push(RELS[t.s]);
      exprs.push(this.sum());
    }
  }
}

/** Reads one line of maths, either LaTeX or plain typing. Never throws. */
export function parseMath(input: string): ParseResult {
  try {
    if (typeof input !== "string") return { ok: false, reason: "There is nothing here to read" };
    if (input.length > LIMITS.chars) return { ok: false, reason: "This line is too long to check" };
    let src = input.trim();
    const wrapped = /^(?:\$\$([\s\S]*)\$\$|\$([^$]*)\$|\\\[([\s\S]*)\\\]|\\\(([\s\S]*)\\\))$/.exec(src);
    if (wrapped) src = (wrapped[1] ?? wrapped[2] ?? wrapped[3] ?? wrapped[4] ?? "").trim();
    src = src.replace(/^(?:so|then|thus|hence|therefore|let|given|now)\b[\s,:]*/i, "").replace(/(?<=[^\s.])[.;,]$/, "");
    let flagged = false;
    const toks = tokenize(src, () => (flagged = true));
    const p = new Parser(toks);
    p.latex = /[\\{]/.test(src);
    while (p.peek()?.k === "cmd" && PREFIX.has(p.peek()!.s)) p.i++;
    if (!p.peek()) return { ok: false, reason: "There is nothing here to read" };

    let continues: RelOp | undefined;
    const lead = p.peek()!;
    if (lead.k !== "id" && lead.k !== "num" && Object.hasOwn(RELS, lead.s)) {
      continues = RELS[lead.s];
      p.i++;
    }
    const rels = [p.relation()];
    let joiner: "or" | "and" | undefined;
    while (p.peek()) {
      let word: "or" | "and" | "," | undefined;
      if (p.eat("or")) word = "or";
      else if (p.eat("and")) word = "and";
      else if (p.eat(",") || p.eat(";")) word = p.eat("or") ? "or" : p.eat("and") ? "and" : ",";
      else if (p.is(")") || p.is("]") || p.is("}")) fail("There is a closing bracket with no partner");
      else if (p.peek()!.k === "cmd" && PREFIX.has(p.peek()!.s)) fail("There is more than one step on this line");
      else fail("Something is out of place on this line");
      const prev = rels[rels.length - 1];
      if (!prev.ops.length) fail("I can't check a list like this");
      let next = p.relation();
      // "x = 2 or 3" and "x = 2, 3"
      if (!next.ops.length) {
        if (prev.exprs[0].type !== "var" || prev.ops[0] !== "=" || word === "and") fail("I can't check a list like this");
        next = { exprs: [prev.exprs[0], next.exprs[0]], ops: ["="] };
      }
      const sameSolved = [prev, next].every((r) => r.ops[0] === "=" && r.exprs[0].type === "var") &&
        (prev.exprs[0] as { name: string }).name === (next.exprs[0] as { name: string }).name;
      const j = word === "," ? (sameSolved ? "or" : "and") : word === "and" && sameSolved ? "or" : word!;
      if (joiner && joiner !== j) fail("I can't check a list like this");
      joiner = j;
      rels.push(next);
      if (rels.length > 12) fail("There is too much on this line to check");
    }
    if (continues && rels.length > 1) fail("Something is out of place on this line");
    const total = rels.reduce((n, r) => n + r.exprs.reduce((m, e) => m + size(e), 0), 0);
    if (total > LIMITS.nodes) return { ok: false, reason: "This line is too long to check" };
    const first = rels[0];
    return {
      ok: true,
      expr: first.exprs[0],
      ...(first.ops.length ? { relation: first } : {}),
      ...(rels.length > 1 ? { alternatives: rels, joiner } : {}),
      ...(continues ? { continues } : {}),
      ...(p.ambiguous || flagged ? { ambiguous: true } : {}),
    };
  } catch (e) {
    if (e instanceof ParseError) return { ok: false, reason: e.message };
    if (e instanceof RangeError) return { ok: false, reason: "This line is too long to check" };
    throw e;
  }
}

export const hasType = (e: Expr, ...types: Expr["type"][]) => some(e, (n) => types.includes(n.type));
