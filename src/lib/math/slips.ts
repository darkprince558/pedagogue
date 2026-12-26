import { add, div, type Expr, factorsOf, fn, mapChildren, mul, neg, num, pow, product, type RelOp, type Relation, some, sub, sum, termsOf } from "./ast";
import { type DiffSlip, lower } from "./calculus";

/** One plausible mistake: what the line would become if the student had made it. */
export interface Slip<T> {
  kind: string;
  to: T;
}

/** What to look at, never what the answer is. */
export const NOTES: Record<string, string> = {
  "dropped-cross-term": "Squaring a bracket multiplies every term by every term. Try writing the bracket out twice.",
  "split-root": "A root of a sum is not the sum of the roots. Look at how the root was split.",
  "split-denominator": "A sum underneath a fraction can't be split into separate fractions. Look at the denominator.",
  "split-log": "The log of a sum doesn't split into separate logs. Look at that log again.",
  "split-function": "That function was split across a sum, which it doesn't allow. Look at the bracket.",
  "split-exponent": "A sum in the exponent doesn't become a sum of powers. Look at the exponent.",
  "sign-distribution": "There is a minus in front of a bracket. Check the sign of every term inside it.",
  "partial-distribution": "The number outside the bracket multiplies everything inside. Check each term got its share.",
  "cancelled-term": "Only a factor of the whole top and whole bottom can cancel. Check what was crossed out.",
  "added-denominators": "These fractions were added straight across. Look at what the denominators need first.",
  "unlike-terms": "These terms aren't the same kind, so they can't be added into one. Look at their letters and powers.",
  "negative-exponent": "Look at what a negative exponent means. It doesn't make the value negative.",
  "exponent-rule": "Look at how the powers were combined here. Multiplying and raising follow different rules.",
  "power-as-product": "Check what the exponent means here. It counts repeated multiplication, not addition.",
  "power-on-product": "The power outside the bracket applies to everything inside. Check each factor.",
  "sign-square": "Check the sign when a negative is squared, and whether the minus is inside the bracket.",
  "moved-term-sign": "A term crossed the equals sign here. Check what happened to its sign.",
  "wrong-inverse": "Check which operation undoes the one next to the letter you are isolating.",
  "divided-one-term": "When you divide a side, every term on it gets divided. Check each one.",
  "one-side-only": "Something changed on one side only. Both sides need the same treatment.",
  "inequality-flip": "Look at the direction of the inequality, and at what you multiplied or divided by.",
  "power-rule": "Look at the power rule again. Check both the number in front and the new exponent.",
  "chain-rule": "There is a function inside a function here. Check that the inside was differentiated too.",
  "product-rule": "This is a product, so the derivative needs more than the two derivatives multiplied.",
  "quotient-rule": "This is a quotient. Check the order and signs in the quotient rule.",
  "trig-derivative": "Check the sign when differentiating that trig function.",
  "exponential-derivative": "The variable is in the exponent, so the power rule doesn't apply here.",
  "constant-derivative": "Look at the constant on its own. Ask how quickly it changes.",
};

const LIMIT = 160;

const splitters = (rebuild: (t: Expr) => Expr, list: Expr[]) => sum(list.map(rebuild));

/** Wrong rewrites of a single node. */
function at(e: Expr): Slip<Expr>[] {
  const out: Slip<Expr>[] = [];
  const put = (kind: string, to: Expr) => out.push({ kind, to });
  const bare = (t: Expr) => (t.type === "neg" ? t.a : t);

  switch (e.type) {
    case "pow": {
      const inside = termsOf(e.a);
      if (inside.length > 1) {
        const n = e.b;
        const root = n.type === "div";
        const kind = root ? "split-root" : n.type === "num" && n.value > 0 ? "dropped-cross-term" : "split-denominator";
        put(kind, splitters((t) => pow(t, n), inside));
        put(kind, splitters((t) => (t.type === "neg" ? neg(pow(t.a, n)) : pow(t, n)), inside));
      }
      const parts = factorsOf(e.a);
      if (parts.length > 1) {
        for (let k = 0; k < parts.length; k++) {
          const minus = parts[k].type === "num" && (parts[k] as { value: number }).value === -1;
          put(minus ? "sign-square" : "power-on-product", product(parts.map((p, j) => (j === k ? p : pow(p, e.b)))));
        }
      }
      if (e.b.type === "neg") {
        put("negative-exponent", neg(pow(e.a, e.b.a)));
        put("negative-exponent", neg(e));
      }
      if (e.a.type === "num" && e.a.value < 0) put("sign-square", neg(pow(num(-e.a.value), e.b)));
      if (e.a.type === "pow") put("exponent-rule", pow(e.a.a, add(e.a.b, e.b)));
      if (e.a.type === "div") {
        put("power-on-product", div(pow(e.a.a, e.b), e.a.b));
        put("power-on-product", div(e.a.a, pow(e.a.b, e.b)));
      }
      if (termsOf(e.b).length > 1) put("split-exponent", splitters((t) => pow(e.a, t), termsOf(e.b)));
      // 2^3 read as 2 times 3.
      if (e.b.type === "num") put("power-as-product", mul(e.a, e.b));
      break;
    }
    case "root": {
      const inside = termsOf(e.a);
      if (inside.length > 1) {
        const r = (t: Expr): Expr => (t.type === "neg" ? neg({ ...e, a: t.a }) : { ...e, a: t });
        put("split-root", splitters(r, inside));
      }
      const parts = factorsOf(e.a);
      if (parts.length > 1) {
        for (let k = 0; k < parts.length; k++) {
          put("power-on-product", product(parts.map((p, j): Expr => (j === k ? { ...e, a: p } : p))));
        }
      }
      break;
    }
    case "log":
    case "fn": {
      const inside = termsOf(e.a);
      if (inside.length > 1 && !(e.type === "fn" && e.name === "abs")) {
        const kind = e.type === "log" || e.name === "ln" ? "split-log" : e.name === "exp" ? "split-exponent" : "split-function";
        put(kind, splitters((t) => (t.type === "neg" ? neg({ ...e, a: t.a }) : { ...e, a: t }), inside));
      }
      break;
    }
    case "neg": {
      const inside = termsOf(e.a);
      if (inside.length > 1) {
        for (let k = 1; k < Math.min(inside.length, 5); k++) {
          put("sign-distribution", sum(inside.map((t, j) => (j >= k ? t : neg(t)))));
          put("sign-distribution", sum(inside.map((t, j) => (j === k ? t : neg(t)))));
        }
      }
      if (e.a.type === "pow") put("sign-square", e.a);
      break;
    }
    case "mul": {
      const parts = factorsOf(e);
      for (let k = 0; k < Math.min(parts.length, 6); k++) {
        const inside = termsOf(parts[k]);
        if (inside.length < 2) continue;
        const rest = product(parts.filter((_, j) => j !== k));
        for (let m = 0; m < Math.min(inside.length, 5); m++) {
          put("partial-distribution", sum(inside.map((t, j) => (j === m ? t : mul(rest, t)))));
        }
        put("partial-distribution", sum(inside.map((t, j) => (j === 0 ? mul(rest, t) : t))));
        for (let m = 1; m < Math.min(inside.length, 5); m++) {
          put("sign-distribution", sum(inside.map((t, j) => (j >= m ? neg(mul(rest, t)) : mul(rest, t)))));
        }
      }
      if (parts.length === 2) {
        const [p, q] = parts;
        if (p.type === "pow" && q.type === "pow") put("exponent-rule", pow(p.a, mul(p.b, q.b)));
        const [f, g] = [termsOf(p), termsOf(q)];
        // First and last terms only: (x + 2)(x + 3) as x^2 + 6.
        if (f.length === 2 && g.length === 2) put("dropped-cross-term", add(mul(f[0], g[0]), mul(f[1], g[1])));
      }
      break;
    }
    case "div": {
      const top = termsOf(e.a);
      const bottom = termsOf(e.b);
      if (bottom.length > 1) put("split-denominator", splitters((t) => (t.type === "neg" ? neg(div(e.a, t.a)) : div(e.a, t)), bottom));
      if (top.length > 1) {
        const factors = bottom.length > 1 ? [e.b] : [e.b, ...factorsOf(e.b)];
        for (const f of factors.slice(0, 5)) {
          const left = f === e.b ? num(1) : div(e.b, f);
          for (let k = 0; k < Math.min(top.length, 5); k++) {
            put("cancelled-term", div(sum(top.map((t, j) => (j === k ? div(t, f) : t))), left));
            put("cancelled-term", div(sum(top.filter((_, j) => j !== k)), left));
          }
        }
      }
      if (top.length > 1 && bottom.length > 1) {
        for (let i = 0; i < Math.min(top.length, 4); i++) {
          for (let j = 0; j < Math.min(bottom.length, 4); j++) {
            const rest = div(sum(top.filter((_, k) => k !== i)), sum(bottom.filter((_, k) => k !== j)));
            put("cancelled-term", rest);
            put("cancelled-term", add(div(bare(top[i]), bare(bottom[j])), rest));
          }
        }
      }
      break;
    }
    case "add": {
      const terms = termsOf(e);
      for (let i = 0; i < Math.min(terms.length, 5); i++) {
        for (let j = i + 1; j < Math.min(terms.length, 5); j++) {
          const split = (t: Expr) => {
            const all = factorsOf(t);
            const isNumber = (f: Expr) => f.type === "num";
            return [product(all.filter(isNumber)), product(all.filter((f) => !isNumber(f)))];
          };
          const [[c, r], [d, s]] = [split(terms[i]), split(terms[j])];
          put("unlike-terms", add(mul(add(c, d), mul(r, s)), sum(terms.filter((_, k) => k !== i && k !== j))));
          const parts = (t: Expr): [Expr, Expr] | null => {
            const m = bare(t);
            if (m.type !== "div") return null;
            return [t.type === "neg" ? neg(m.a) : m.a, m.b];
          };
          const [p, q] = [parts(terms[i]), parts(terms[j])];
          if (!p || !q) continue;
          const rest = sum(terms.filter((_, k) => k !== i && k !== j));
          put("added-denominators", add(rest, div(add(p[0], q[0]), add(p[1], q[1]))));
          put("added-denominators", add(rest, div(add(p[0], q[0]), mul(p[1], q[1]))));
        }
      }
      break;
    }
    default:
  }
  return out;
}

const DIFF_KINDS: [DiffSlip, string][] = [
  ["power-kept", "power-rule"], ["power-no-coefficient", "power-rule"], ["chain-rule", "chain-rule"],
  ["product-rule", "product-rule"], ["quotient-rule", "quotient-rule"], ["quotient-sign", "quotient-rule"],
  ["trig-sign", "trig-derivative"], ["exponential", "exponential-derivative"], ["constant-kept", "constant-derivative"],
];

/** Slips that also make sense backwards, when a student is factorising or combining. */
export const REVERSIBLE = /^(split-|dropped-cross-term|sign-distribution|partial-distribution|added-denominators)/;

/** Every expression reachable from `e` by one known mistake. */
export function exprSlips(e: Expr): Slip<Expr>[] {
  const out: Slip<Expr>[] = [];
  if (some(e, (n) => n.type === "diff")) {
    for (const [slip, kind] of DIFF_KINDS) {
      try {
        out.push({ kind, to: lower(e, slip) });
      } catch {
        // This slip doesn't apply here.
      }
    }
  }
  const walk = (n: Expr, wrap: (r: Expr) => Expr) => {
    if (out.length >= LIMIT) return;
    for (const s of at(n)) out.push({ kind: s.kind, to: wrap(s.to) });
    let index = 0;
    mapChildren(n, (c) => {
      const mine = index++;
      walk(c, (r) => {
        let k = 0;
        return wrap(mapChildren(n, (o) => (k++ === mine ? r : o)));
      });
      return c;
    });
  };
  walk(e, (r) => r);
  return out.slice(0, LIMIT);
}

export const FLIP: Record<RelOp, RelOp> = { "=": "=", "~": "~", "!=": "!=", "<": ">", ">": "<", "<=": ">=", ">=": "<=" };

/** Every two-sided relation reachable by one known mistake. */
export function relationSlips(r: Relation): Slip<Relation>[] {
  const [l, m] = r.exprs;
  const op = r.ops[0];
  const out: Slip<Relation>[] = [];
  const put = (kind: string, a: Expr, b: Expr) => out.push({ kind, to: { exprs: [a, b], ops: [op] } });
  const sides: [Expr, Expr, (x: Expr, y: Expr) => [Expr, Expr]][] = [
    [l, m, (x, y) => [x, y]],
    [m, l, (x, y) => [y, x]],
  ];
  for (const [a, b, order] of sides) {
    const terms = termsOf(a).slice(0, 8);
    if (terms.length > 1) {
      terms.forEach((t, k) => {
        const rest = sum(terms.filter((_, j) => j !== k));
        put("moved-term-sign", ...order(rest, add(b, t)));
        put("one-side-only", ...order(rest, b));
        const parts = factorsOf(t);
        for (const p of parts.filter((q) => q.type === "num" && Math.abs(q.value) > 1)) {
          const less = product(parts.filter((q) => q !== p));
          put("divided-one-term", ...order(add(less, rest), div(b, p)));
        }
      });
      const down = termsOf(b);
      if (down.length > 1) {
        for (const p of factorsOf(a).slice(0, 4)) {
          down.slice(0, 5).forEach((_, k) => put("divided-one-term", ...order(div(a, p), sum(down.map((t, j) => (j === k ? div(t, p) : t))))));
        }
      }
    } else {
      const parts = factorsOf(a);
      parts.slice(0, 6).forEach((p, k) => {
        const rest = product(parts.filter((_, j) => j !== k));
        if (parts.length > 1) {
          put("wrong-inverse", ...order(rest, sub(b, p)));
          put("wrong-inverse", ...order(rest, mul(b, p)));
          put("wrong-inverse", ...order(rest, div(p, b)));
          put("one-side-only", ...order(rest, b));
          const down = termsOf(b);
          if (down.length > 1) {
            down.slice(0, 5).forEach((_, i) => put("divided-one-term", ...order(rest, sum(down.map((t, j) => (j === i ? div(t, p) : t))))));
          }
        }
      });
      if (a.type === "div") {
        put("wrong-inverse", ...order(a.a, div(b, a.b)));
        put("wrong-inverse", ...order(a.a, add(b, a.b)));
        put("one-side-only", ...order(a.a, b));
      }
      if (a.type === "pow" && a.b.type === "num") {
        put("wrong-inverse", ...order(a.a, div(b, a.b)));
        put("one-side-only", ...order(a.a, b));
        const inside = termsOf(b);
        const n = a.b.value;
        if (inside.length > 1 && Number.isInteger(n) && n > 1) {
          put("split-root", ...order(a.a, splitters((t): Expr => (t.type === "neg" ? neg({ type: "root", a: t.a, n }) : { type: "root", a: t, n }), inside)));
        }
      }
      if (a.type === "root") {
        put("wrong-inverse", ...order(a.a, { ...a, a: b }));
        put("one-side-only", ...order(a.a, b));
        const inside = termsOf(b);
        if (inside.length > 1) put("dropped-cross-term", ...order(a.a, splitters((t) => pow(t, num(a.n)), inside)));
      }
      if (a.type === "fn" && a.name === "ln" && termsOf(b).length > 1) {
        put("split-exponent", ...order(a.a, splitters((t) => fn("exp", t), termsOf(b))));
      }
    }
    for (const s of exprSlips(a)) put(s.kind, ...order(s.to, b));
  }
  return out.slice(0, LIMIT * 2);
}
