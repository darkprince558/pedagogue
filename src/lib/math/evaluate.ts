import { CannotCheck, type Expr, LIMITS } from "./ast";

/** A value with a running bound on its floating-point (or root-finding) error. */
export interface Val {
  v: number;
  e: number;
}
export type Env = Record<string, Val>;

export interface Mode {
  /** Read a bare "log" as natural log. */
  naturalLog?: boolean;
  /** Read trig arguments as degrees. */
  degrees?: boolean;
  /** Which branch of a plus-or-minus sign to take. */
  branch?: 1 | -1;
  /** Treat each written decimal as uncertain by one unit in its last place. */
  rounded?: boolean;
}

export class OutOfBudget extends CannotCheck {}

/** Counts work, so hostile input runs out of budget rather than time. */
export class Budget {
  private line = 0;
  private total = 0;
  spend(n = 1) {
    this.line += n;
    this.total += n;
    if (this.line > LIMITS.lineBudget || this.total > LIMITS.totalBudget) {
      throw new OutOfBudget("This step is too heavy to check");
    }
  }
  nextLine() {
    this.line = 0;
  }
}

const EPS = 2.3e-16;
const NONE: Val = { v: NaN, e: 0 };
const val = (v: number, e: number): Val => (Number.isFinite(v) && Number.isFinite(e) ? { v, e: e + EPS * Math.abs(v) } : NONE);

/** Sums and products of whole numbers carry no error, which keeps factorials and parity usable. */
const whole = (a: Val, b: Val, v: number) =>
  a.e === 0 && b.e === 0 && Number.isInteger(a.v) && Number.isInteger(b.v) && Math.abs(v) < 2 ** 53;

export type Order = "equal" | "less" | "more" | "unclear" | "undefined";

/** Compares two values, refusing to decide when the gap is within reach of rounding. */
export function compare(a: Val, b: Val): Order {
  if (Number.isNaN(a.v) || Number.isNaN(b.v)) return "undefined";
  const gap = Math.abs(a.v - b.v);
  const err = a.e + b.e;
  const big = Math.max(Math.abs(a.v), Math.abs(b.v));
  if (gap > 1e4 * err + 1e-7 * big) return a.v < b.v ? "less" : "more";
  if (gap <= 50 * err + 1e-12 * big && err <= 1e-5 * Math.max(1, big)) return "equal";
  return "unclear";
}

// Ten-point Gauss-Legendre rule.
const GL: [number, number][] = [
  [0.14887433898163122, 0.29552422471475287], [0.4333953941292472, 0.26926671930999635],
  [0.6794095682990244, 0.21908636251598204], [0.8650633666889845, 0.1494513491505806],
  [0.9739065285171717, 0.06667134430868814],
];

export class Evaluator {
  constructor(readonly budget: Budget, readonly mode: Mode = {}) {}

  with(mode: Mode): Evaluator {
    return new Evaluator(this.budget, { ...this.mode, ...mode });
  }

  run(e: Expr, env: Env): Val {
    this.budget.spend();
    switch (e.type) {
      case "num":
        if (this.mode.rounded && e.ulp) return { v: e.value, e: e.ulp };
        return { v: e.value, e: Number.isInteger(e.value) ? 0 : EPS * Math.abs(e.value) };
      case "var": return Object.hasOwn(env, e.name) ? env[e.name] : NONE;
      case "const":
        if (e.name === "deg") return this.mode.degrees ? { v: 1, e: 0 } : val(Math.PI / 180, 0);
        return val(e.name === "pi" ? Math.PI : Math.E, 0);
      case "neg": {
        const a = this.run(e.a, env);
        return { v: -a.v, e: a.e };
      }
      case "pm": {
        const a = this.run(e.a, env);
        return { v: a.v * e.sign * (this.mode.branch ?? 1), e: a.e };
      }
      case "add": {
        const a = this.run(e.a, env);
        const b = this.run(e.b, env);
        const v = a.v + b.v;
        return whole(a, b, v) ? { v, e: 0 } : val(v, a.e + b.e);
      }
      case "mul": {
        const a = this.run(e.a, env);
        const b = this.run(e.b, env);
        const v = a.v * b.v;
        if (v === 0 && a.v !== 0 && b.v !== 0) return NONE;
        return whole(a, b, v) ? { v, e: 0 } : val(v, Math.abs(a.v) * b.e + Math.abs(b.v) * a.e + a.e * b.e);
      }
      case "div": {
        const a = this.run(e.a, env);
        const b = this.run(e.b, env);
        const m = Math.abs(b.v);
        if (!(m > (this.mode.rounded ? 1.5 : 50) * b.e)) return NONE;
        const v = a.v / b.v;
        if (v === 0 && a.v !== 0) return NONE;
        return val(v, (a.e + Math.abs(v) * b.e) / (m - b.e));
      }
      case "pow": return this.pow(e, env);
      case "root": {
        const a = this.run(e.a, env);
        return root(a, e.n);
      }
      case "log": {
        const a = ln(this.run(e.a, env));
        const b = e.base ? ln(this.run(e.base, env)) : this.mode.naturalLog ? { v: 1, e: 0 } : val(Math.LN10, 0);
        if (!(Math.abs(b.v) > 50 * b.e)) return NONE;
        const v = a.v / b.v;
        return val(v, (a.e + Math.abs(v) * b.e) / Math.abs(b.v));
      }
      case "fn": return this.fn(e.name, this.run(e.a, env));
      case "int": return this.integrate(e, env);
      case "diff": throw new CannotCheck("I can't check this derivative yet");
    }
  }

  private pow(e: Expr & { type: "pow" }, env: Env): Val {
    const a = this.run(e.a, env);
    const b = this.run(e.b, env);
    if (Number.isNaN(a.v) || Number.isNaN(b.v)) return NONE;
    // (-8)^{1/3} is -2 at school, though not in floating point.
    if (a.v < 0 && e.b.type === "div" && e.b.a.type === "num" && e.b.b.type === "num") {
      const [p, q] = [e.b.a.value, e.b.b.value];
      if (Number.isInteger(p) && Number.isInteger(q) && q % 2 === 1 && q < 100) {
        const r = root(a, q);
        return val(r.v ** p, Math.abs(p * r.v ** (p - 1)) * r.e);
      }
    }
    if (a.v === 0 || Math.abs(a.v) <= 50 * a.e) {
      if (b.v <= 0 || (a.e > 0 && !Number.isInteger(b.v))) return a.v === 0 && a.e === 0 && b.v > 0 ? { v: 0, e: 0 } : NONE;
      return val(a.v ** b.v, (Math.abs(a.v) + a.e) ** b.v);
    }
    if (a.v < 0 && !Number.isInteger(b.v)) return NONE;
    const v = a.v ** b.v;
    if (v === 0) return NONE;
    const exact = Number.isInteger(a.v) && Number.isInteger(b.v) && a.e + b.e === 0 && Math.abs(v) < 2 ** 53 && b.v > 0;
    if (exact) return { v, e: 0 };
    return val(v, Math.abs(v) * (Math.abs(b.v / a.v) * a.e + Math.abs(Math.log(Math.abs(a.v))) * (b.e + EPS * Math.abs(b.v)) + 2 * EPS));
  }

  private fn(name: string, a: Val): Val {
    const x = a.v;
    if (Number.isNaN(x)) return NONE;
    const turn = this.mode.degrees ? Math.PI / 180 : 1;
    const trig = (): [number, number] => [x * turn, (a.e + EPS * Math.abs(x)) * turn];
    const back = (v: number, e: number) => val(v / turn, e / turn);
    switch (name) {
      case "sin": { const [t, d] = trig(); return val(Math.sin(t), d + EPS); }
      case "cos": { const [t, d] = trig(); return val(Math.cos(t), d + EPS); }
      case "tan": case "sec": case "csc": case "cot": {
        const [t, d0] = trig();
        const d = d0 + EPS;
        const s = Math.sin(t);
        const c = Math.cos(t);
        const [top, bottom] = name === "tan" ? [s, c] : name === "sec" ? [1, c] : name === "csc" ? [1, s] : [c, s];
        if (Math.abs(bottom) <= 50 * d) return NONE;
        const v = top / bottom;
        return val(v, d * (1 + Math.abs(v)) / Math.abs(bottom));
      }
      case "arcsin": case "arccos": {
        const c = Math.abs(x) > 1 && Math.abs(x) - 1 <= 50 * a.e ? Math.sign(x) : x;
        if (Math.abs(c) > 1) return NONE;
        const slope = Math.sqrt(Math.max(1 - c * c, 0));
        const e = slope > 1e-7 ? a.e / slope : Math.sqrt(2 * a.e);
        return back(name === "arcsin" ? Math.asin(c) : Math.acos(c), e + EPS);
      }
      case "arctan": return back(Math.atan(x), a.e + EPS);
      case "sinh": return val(Math.sinh(x), Math.cosh(x) * (a.e + EPS));
      case "cosh": return val(Math.cosh(x), Math.cosh(x) * (a.e + EPS));
      case "tanh": return val(Math.tanh(x), a.e + EPS);
      case "ln": return ln(a);
      case "exp": {
        const v = Math.exp(x);
        return v === 0 ? NONE : val(v, v * (a.e + EPS * Math.abs(x)));
      }
      case "abs": return { v: Math.abs(x), e: a.e };
      case "fact": {
        if (!Number.isInteger(x) || x < 0 || x > 170 || a.e > 0) return NONE;
        let v = 1;
        for (let k = 2; k <= x; k++) v *= k;
        return { v, e: x > 18 ? v * EPS * x : 0 };
      }
      default: return NONE;
    }
  }

  private integrate(e: Expr & { type: "int" }, env: Env): Val {
    if (!e.lo || !e.hi) throw new CannotCheck("I can't check this integral yet");
    const lo = this.run(e.lo, env);
    const hi = this.run(e.hi, env);
    if (Number.isNaN(lo.v) || Number.isNaN(hi.v)) return NONE;
    if (lo.v === hi.v) return { v: 0, e: 0 };
    const inner: Env = { ...env };
    let peak = 0;
    const panels = (n: number): Val => {
      // An off-centre split stops an odd singularity from cancelling itself out.
      const mid = lo.v + (hi.v - lo.v) * 0.41371;
      let total = 0;
      let err = 0;
      for (const [a, b] of [[lo.v, mid], [mid, hi.v]]) {
        const h = (b - a) / n / 2;
        for (let k = 0; k < n; k++) {
          const c = a + h * (2 * k + 1);
          for (const [x, w] of GL) {
            for (const s of [x, -x]) {
              inner[e.v] = { v: c + s * h, e: 0 };
              const f = this.run(e.a, inner);
              if (Number.isNaN(f.v)) return NONE;
              peak = Math.max(peak, Math.abs(f.v));
              total += w * h * f.v;
              err += Math.abs(w * h) * f.e;
            }
          }
        }
      }
      return val(total, err);
    };
    let last = panels(2);
    for (let n = 4; n <= 32; n *= 2) {
      const next = panels(n);
      if (Number.isNaN(next.v)) return NONE;
      const gap = Math.abs(next.v - last.v);
      if (gap <= 1e-10 * (Math.abs(next.v) + 1e-3 * peak * Math.abs(hi.v - lo.v))) {
        return val(next.v, next.e + gap + peak * (lo.e + hi.e));
      }
      last = next;
    }
    return NONE;
  }
}

function ln(a: Val): Val {
  if (!(a.v > 50 * a.e)) return NONE;
  return val(Math.log(a.v), a.e / a.v + EPS);
}

function root(a: Val, n: number): Val {
  const near = Math.abs(a.v) <= 50 * a.e;
  if (Number.isNaN(a.v) || (n % 2 === 0 && a.v < 0 && !near)) return NONE;
  if (near) return a.e === 0 ? { v: 0, e: 0 } : { v: 0, e: (51 * a.e) ** (1 / n) };
  const m = Math.abs(a.v);
  let r = n === 2 ? Math.sqrt(m) : n === 3 ? Math.cbrt(m) : m ** (1 / n);
  const whole = Math.round(r);
  if (whole ** n === m) r = whole;
  return val(Math.sign(a.v) * r, (r / (n * m)) * a.e);
}
