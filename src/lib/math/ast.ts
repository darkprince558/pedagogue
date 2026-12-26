/** Expression tree shared by the parser, the evaluator and the checker. */
export type FnName =
  | "sin" | "cos" | "tan" | "sec" | "csc" | "cot"
  | "arcsin" | "arccos" | "arctan"
  | "sinh" | "cosh" | "tanh"
  | "ln" | "exp" | "abs" | "fact";

export type Expr =
  /** `ulp` is the size of the last written decimal place, for spotting rounding. */
  | { type: "num"; value: number; ulp?: number }
  | { type: "var"; name: string }
  | { type: "const"; name: "pi" | "e" | "deg" }
  | { type: "neg"; a: Expr }
  | { type: "add"; a: Expr; b: Expr }
  | { type: "mul"; a: Expr; b: Expr }
  | { type: "div"; a: Expr; b: Expr }
  | { type: "pow"; a: Expr; b: Expr }
  | { type: "root"; a: Expr; n: number }
  | { type: "fn"; name: FnName; a: Expr }
  /** No base means the student wrote a bare "log", which is 10 or e depending on the course. */
  | { type: "log"; a: Expr; base?: Expr }
  /** The two readings of a plus-or-minus sign; `sign` is -1 for minus-or-plus. */
  | { type: "pm"; a: Expr; sign: 1 | -1 }
  | { type: "diff"; a: Expr; v: string; order: number }
  | { type: "int"; a: Expr; v: string; lo?: Expr; hi?: Expr };

export type RelOp = "=" | "<" | ">" | "<=" | ">=" | "!=" | "~";

/** `exprs[0] ops[0] exprs[1] ops[1] ...` */
export interface Relation {
  exprs: Expr[];
  ops: RelOp[];
}

export const LIMITS = {
  chars: 1000,
  depth: 60,
  nodes: 500,
  lines: 60,
  /** Node visits allowed for one line, and for a whole call. */
  lineBudget: 2_500_000,
  totalBudget: 12_000_000,
} as const;

/** Something we honestly cannot check. Never leaves this folder. */
export class CannotCheck extends Error {}

export const num = (value: number): Expr => ({ type: "num", value });
export const variable = (name: string): Expr => ({ type: "var", name });

const isNum = (e: Expr, v: number) => e.type === "num" && e.value === v;

export function neg(a: Expr): Expr {
  if (a.type === "num" && a.value === 0) return a;
  return a.type === "neg" ? a.a : { type: "neg", a };
}
export function add(a: Expr, b: Expr): Expr {
  if (isNum(a, 0)) return b;
  if (isNum(b, 0)) return a;
  return { type: "add", a, b };
}
export const sub = (a: Expr, b: Expr): Expr => add(a, neg(b));
export function mul(a: Expr, b: Expr): Expr {
  if (isNum(a, 0) || isNum(b, 0)) return num(0);
  if (isNum(a, 1)) return b;
  if (isNum(b, 1)) return a;
  return { type: "mul", a, b };
}
export function div(a: Expr, b: Expr): Expr {
  if (isNum(b, 1)) return a;
  return { type: "div", a, b };
}
export function pow(a: Expr, b: Expr): Expr {
  if (isNum(b, 1)) return a;
  return { type: "pow", a, b };
}
export const fn = (name: FnName, a: Expr): Expr => ({ type: "fn", name, a });
export const sum = (list: Expr[]): Expr => list.reduce(add, num(0));
export const product = (list: Expr[]): Expr => list.reduce(mul, num(1));

export function children(e: Expr): Expr[] {
  switch (e.type) {
    case "num": case "var": case "const": return [];
    case "add": case "mul": case "div": case "pow": return [e.a, e.b];
    case "log": return e.base ? [e.a, e.base] : [e.a];
    case "int": return [e.a, ...(e.lo ? [e.lo] : []), ...(e.hi ? [e.hi] : [])];
    default: return [e.a];
  }
}

/** Same node with its children passed through `f`. */
export function mapChildren(e: Expr, f: (c: Expr) => Expr): Expr {
  switch (e.type) {
    case "num": case "var": case "const": return e;
    case "add": case "mul": case "div": case "pow": return { ...e, a: f(e.a), b: f(e.b) };
    case "log": return e.base ? { ...e, a: f(e.a), base: f(e.base) } : { ...e, a: f(e.a) };
    case "int": return { ...e, a: f(e.a), ...(e.lo ? { lo: f(e.lo) } : {}), ...(e.hi ? { hi: f(e.hi) } : {}) };
    default: return { ...e, a: f(e.a) };
  }
}

const sizeMemo = new WeakMap<Expr, number>();
/** Node count as a tree. Derivatives share nodes, so this is memoised rather than walked. */
export function size(e: Expr): number {
  let n = sizeMemo.get(e);
  if (n === undefined) {
    n = 1;
    for (const c of children(e)) n += size(c);
    sizeMemo.set(e, n);
  }
  return n;
}

const varMemo = new WeakMap<Expr, ReadonlySet<string>>();
/** Free variables. The variable of a definite integral is not free. */
export function varsOf(e: Expr): ReadonlySet<string> {
  let s = varMemo.get(e);
  if (!s) {
    const out = new Set<string>();
    if (e.type === "var") out.add(e.name);
    else if (e.type === "int") {
      for (const v of varsOf(e.a)) if (v !== e.v || !e.lo) out.add(v);
      if (!e.lo) out.add(e.v);
      if (e.lo) for (const v of varsOf(e.lo)) out.add(v);
      if (e.hi) for (const v of varsOf(e.hi)) out.add(v);
    } else for (const c of children(e)) for (const v of varsOf(c)) out.add(v);
    s = out;
    varMemo.set(e, s);
  }
  return s;
}

/** Whether any node satisfies the test. Only for trees straight from the parser. */
export function some(e: Expr, test: (n: Expr) => boolean): boolean {
  return test(e) || children(e).some((c) => some(c, test));
}

/** Signed terms of a sum: a - (b + c) gives [a, -(b + c)]. */
export function termsOf(e: Expr): Expr[] {
  if (e.type === "add") return [...termsOf(e.a), ...termsOf(e.b)];
  return [e];
}

/** Factors of a product, with a leading minus given as -1. */
export function factorsOf(e: Expr): Expr[] {
  if (e.type === "mul") return [...factorsOf(e.a), ...factorsOf(e.b)];
  if (e.type === "neg") return [num(-1), ...factorsOf(e.a)];
  return [e];
}

export function substitute(e: Expr, values: ReadonlyMap<string, Expr>): Expr {
  if (e.type === "var") return values.get(e.name) ?? e;
  if ((e.type === "diff" || e.type === "int") && values.has(e.v)) {
    throw new CannotCheck("A value went into a derivative or integral");
  }
  return mapChildren(e, (c) => substitute(c, values));
}
