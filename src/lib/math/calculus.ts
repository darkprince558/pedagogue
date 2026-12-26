import { add, CannotCheck, div, type Expr, fn, mapChildren, mul, neg, num, pow, size, some, sub, termsOf, varsOf } from "./ast";

/** Ways students commonly differentiate wrongly. Used only to recognise a slip, never as an answer. */
export type DiffSlip =
  | "power-kept" | "power-no-coefficient" | "chain-rule" | "product-rule" | "quotient-rule" | "quotient-sign"
  | "trig-sign" | "exponential" | "constant-kept";

const MAX_TREE = 6000;

/** Symbolic derivative with respect to `x`. Everything else is held constant. */
export function derive(e: Expr, x: string, slip?: DiffSlip): Expr {
  if (some(e, (n) => n.type === "var" && n.name !== x && (/['(/]/.test(n.name) || (n.name === "y" && x === "x")))) {
    throw new CannotCheck("I can't check a derivative of a named function yet");
  }
  const d = (n: Expr): Expr => {
    const r = step(n);
    if (size(r) > MAX_TREE) throw new CannotCheck("This derivative is too big to check");
    return r;
  };
  const chain = (outer: Expr, inner: Expr) => (slip === "chain-rule" ? outer : mul(outer, d(inner)));
  const step = (n: Expr): Expr => {
    if (!varsOf(n).has(x)) return slip === "constant-kept" && n.type === "num" ? n : num(0);
    switch (n.type) {
      case "var": return num(1);
      case "neg": return neg(d(n.a));
      case "add": return add(d(n.a), d(n.b));
      case "pm": return { ...n, a: d(n.a) };
      case "mul":
        if (!varsOf(n.a).has(x)) return mul(n.a, d(n.b));
        if (!varsOf(n.b).has(x)) return mul(d(n.a), n.b);
        if (slip === "product-rule") return mul(d(n.a), d(n.b));
        return add(mul(d(n.a), n.b), mul(n.a, d(n.b)));
      case "div": {
        if (!varsOf(n.b).has(x)) return div(d(n.a), n.b);
        if (slip === "quotient-rule") return div(d(n.a), d(n.b));
        const top = mul(d(n.a), n.b);
        const bottom = mul(n.a, d(n.b));
        return div(slip === "quotient-sign" ? add(top, bottom) : sub(top, bottom), pow(n.b, num(2)));
      }
      case "pow":
        if (!varsOf(n.b).has(x)) {
          const down = n.b.type === "num" ? num(n.b.value - 1) : sub(n.b, num(1));
          if (slip === "power-kept") return mul(mul(n.b, n), d(n.a));
          if (slip === "power-no-coefficient") return mul(pow(n.a, down), d(n.a));
          return chain(mul(n.b, pow(n.a, down)), n.a);
        }
        if (!varsOf(n.a).has(x)) {
          if (slip === "exponential") return mul(mul(n.b, pow(n.a, sub(n.b, num(1)))), d(n.b));
          return chain(mul(n, fn("ln", n.a)), n.b);
        }
        return mul(n, add(mul(d(n.b), fn("ln", n.a)), div(mul(n.b, d(n.a)), n.a)));
      case "root":
        return chain(div(num(1), mul(num(n.n), pow(n, num(n.n - 1)))), n.a);
      case "log": {
        if (n.base && varsOf(n.base).has(x)) return d(div(fn("ln", n.a), fn("ln", n.base)));
        // log_b(e) / u, which stays right whether a bare log means 10 or e.
        const scale: Expr = { ...n, a: { type: "const", name: "e" } };
        return chain(div(scale, n.a), n.a);
      }
      case "fn": return chain(outer(n.name, n.a, n), n.a);
      default: throw new CannotCheck("I can't check this derivative yet");
    }
  };
  const flip = slip === "trig-sign";
  const outer = (name: string, u: Expr, whole: Expr): Expr => {
    const one = num(1);
    const sq = (a: Expr) => pow(a, num(2));
    switch (name) {
      case "sin": return flip ? neg(fn("cos", u)) : fn("cos", u);
      case "cos": return flip ? fn("sin", u) : neg(fn("sin", u));
      case "tan": return sq(fn("sec", u));
      case "sec": return mul(whole, fn("tan", u));
      case "csc": return neg(mul(whole, fn("cot", u)));
      case "cot": return neg(sq(fn("csc", u)));
      case "arcsin": return div(one, { type: "root", n: 2, a: sub(one, sq(u)) });
      case "arccos": return neg(div(one, { type: "root", n: 2, a: sub(one, sq(u)) }));
      case "arctan": return div(one, add(one, sq(u)));
      case "sinh": return fn("cosh", u);
      case "cosh": return fn("sinh", u);
      case "tanh": return sub(one, sq(whole));
      case "ln": return div(one, u);
      case "exp": return whole;
      case "abs": return div(u, whole);
      default: throw new CannotCheck("I can't check this derivative yet");
    }
  };
  return d(e);
}

/** Replaces d/dx notation with the worked-out derivative. */
export function lower(e: Expr, slip?: DiffSlip): Expr {
  const r = mapChildren(e, (c) => lower(c, slip));
  if (r.type !== "diff") return r;
  let out = r.a;
  for (let k = 0; k < r.order; k++) out = derive(out, r.v, slip);
  return out;
}

export const indefinite = (e: Expr): string | null => {
  let v: string | null = null;
  some(e, (n) => {
    if (n.type === "int" && !n.lo) v = n.v;
    return v !== null;
  });
  return v;
};

/**
 * Derivative of an expression that may hold indefinite integrals, so two antiderivatives can be
 * compared whatever constant they carry. Sound only where the integrals enter linearly.
 */
export function deriveThroughIntegral(e: Expr, x: string): Expr {
  if (!indefinite(e)) return derive(e, x);
  switch (e.type) {
    case "int":
      if (e.v !== x || indefinite(e.a)) break;
      return e.a;
    case "neg": return neg(deriveThroughIntegral(e.a, x));
    case "add": return add(deriveThroughIntegral(e.a, x), deriveThroughIntegral(e.b, x));
    case "mul":
      if (!varsOf(e.a).has(x) && !indefinite(e.a)) return mul(e.a, deriveThroughIntegral(e.b, x));
      if (!varsOf(e.b).has(x) && !indefinite(e.b)) return mul(deriveThroughIntegral(e.a, x), e.b);
      break;
    case "div":
      if (!varsOf(e.b).has(x) && !indefinite(e.b)) return div(deriveThroughIntegral(e.a, x), e.b);
      break;
    default:
  }
  throw new CannotCheck("I can't check this integral yet");
}

/** The derivative of what a student gets by raising each power without dividing by the new one. */
export function undividedAntiderivative(e: Expr, x: string): Expr | null {
  let out: Expr = num(0);
  for (const t of termsOf(e)) {
    let power = 0;
    const walk = (n: Expr): boolean => {
      if (!varsOf(n).has(x)) return true;
      if (n.type === "var") power += 1;
      else if (n.type === "pow" && n.a.type === "var" && n.b.type === "num") power += n.b.value;
      else if (n.type === "mul") return walk(n.a) && walk(n.b);
      else if (n.type === "neg") return walk(n.a);
      else if (n.type === "div") return !varsOf(n.b).has(x) && walk(n.a);
      else return false;
      return true;
    };
    if (!walk(t)) return null;
    out = add(out, mul(num(power + 1), t));
  }
  return out;
}
