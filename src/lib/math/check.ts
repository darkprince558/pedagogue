import {
  CannotCheck, div, type Expr, LIMITS, mapChildren, neg, num, type RelOp, type Relation, some, sub, substitute, varsOf,
} from "./ast";
import { derive, deriveThroughIntegral, indefinite, lower, undividedAntiderivative } from "./calculus";
import { Budget, compare, type Env, Evaluator, type Mode, OutOfBudget, type Val } from "./evaluate";
import { hasType, parseMath, type ParsedMath } from "./parse";
import { exprSlips, FLIP, NOTES, relationSlips, REVERSIBLE } from "./slips";
import { solve } from "./solve";

export interface LineCheck {
  status: "start" | "ok" | "wrong" | "warn" | "unknown";
  note: string;
  kind?: string;
  /** Values that show the problem: both sides (or both lines) worked out at the same point. */
  witness?: { vars: Record<string, number>; left: number; right: number };
}
export interface CheckOptions {
  /** Seed for the sample points. The same input always gives the same output. */
  seed?: number;
}

type Witness = NonNullable<LineCheck["witness"]>;

/** Relations joined by "or" (or "and"), with every plus-or-minus already split in two. */
interface Rels {
  type: "rel";
  alts: Relation[];
  and: boolean;
  approx: boolean;
}
type Stmt = { type: "expr"; e: Expr; approx?: boolean } | Rels;
interface Entry {
  stmt: Stmt;
  line: number;
  ambiguous: boolean;
}

const OK: LineCheck = { status: "ok", note: "This follows from the line above." };
const NOT_EQUAL = "This isn't equal to the line before. Put the same numbers into both and compare.";
const NOT_FOLLOW = "This doesn't follow from the line before. Put the same value into both and compare.";

const unknown = (note: string, kind?: string): LineCheck => ({ status: "unknown", note, ...(kind ? { kind } : {}) });

// ---- sampling -------------------------------------------------------------------------------

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points to try, tidy positive ones first so that a counterexample is easy to check by hand. */
function samples(vars: string[], seed: number): Env[] {
  if (!vars.length) return [{}];
  const r = random(seed);
  const plans: [number, () => number][] = [
    [8, () => 2 + Math.floor(r() * 8)],
    [10, () => Math.floor(r() * 11) - 5],
    [10, () => Math.round((0.1 + r() * 4.9) * 100) / 100],
    [6, () => Math.round((0.02 + r() * 0.96) * 1000) / 1000],
    [14, () => Math.round((r() * 10 - 5) * 100) / 100],
    [4, () => Math.round((5 + r() * 45) * 10) / 10],
  ];
  const out: Env[] = [];
  for (const [n, pick] of plans) {
    for (let k = 0; k < n; k++) {
      const env: Env = {};
      const used = new Set<number>();
      for (const v of vars) {
        let x = pick();
        for (let t = 0; t < 4 && used.has(x); t++) x = pick();
        used.add(x);
        env[v] = { v: x + 0, e: 0 };
      }
      out.push(env);
    }
  }
  return out;
}

const plain = (env: Env) => {
  const vars: Record<string, number> = {};
  for (const k of Object.keys(env)) vars[k] = tidy(env[k].v);
  return vars;
};
const tidy = (x: number) => (x === 0 ? 0 : Number(x.toPrecision(10)));

// ---- comparing expressions --------------------------------------------------------------------

interface ExprResult {
  result: "equal" | "rounded" | "positive" | "sometimes" | "differ" | "unclear" | "undefined";
  /** One side is defined somewhere the other is not. */
  domain: boolean;
  witness?: Witness;
}

const union = (...es: Expr[]) => [...new Set(es.flatMap((e) => [...varsOf(e)]))].sort();
const hasDecimal = (...es: Expr[]) => es.some((e) => some(e, (n) => n.type === "num" && n.ulp !== undefined));

function compareExpr(a: Expr, b: Expr, ev: Evaluator, seed: number): ExprResult {
  const vars = union(a, b);
  let equal = 0;
  let equalPositive = 0;
  let unclear = 0;
  let domain = false;
  const bad: { env: Env; l: Val; r: Val; positive: boolean }[] = [];
  for (const env of samples(vars, seed)) {
    const l = ev.run(a, env);
    const r = ev.run(b, env);
    const positive = vars.every((v) => env[v].v > 0);
    const c = compare(l, r);
    if (c === "undefined") {
      if (Number.isNaN(l.v) !== Number.isNaN(r.v)) domain = true;
    } else if (c === "unclear") unclear++;
    else if (c === "equal") {
      equal++;
      if (positive) equalPositive++;
    } else bad.push({ env, l, r, positive });
  }
  if (!bad.length) {
    const enough = vars.length ? equal >= 4 : equal === 1;
    return { result: enough ? "equal" : equal + unclear > 0 ? "unclear" : "undefined", domain };
  }
  const first = bad[0];
  const witness: Witness = { vars: plain(first.env), left: tidy(first.l.v), right: tidy(first.r.v) };
  // Rounded decimals: accept anything inside one unit of the last written place.
  const newDecimal = hasDecimal(b);
  const whole = b.type === "num" && Number.isInteger(b.value) && hasDecimal(a);
  if (newDecimal || whole) {
    const loose = ev.with({ rounded: true });
    const fits = bad.every(({ env, l, r }) => {
      const reach = whole ? 0.5 : loose.run(b, env).e;
      return Math.abs(l.v - r.v) <= reach * (1 - 1e-6) && reach < Math.max(Math.abs(r.v), 1e-300) * 2;
    });
    if (fits) return { result: "rounded", domain, witness };
  }
  if ((newDecimal || hasDecimal(a)) && bad.every(({ l, r }) => Math.abs(l.v - r.v) < 0.01 * Math.max(Math.abs(l.v), Math.abs(r.v)))) {
    return { result: "unclear", domain, witness };
  }
  if (equalPositive >= 4 && bad.every((x) => !x.positive)) return { result: "positive", domain, witness };
  if (equal >= 6 && equal >= 0.3 * (equal + bad.length)) return { result: "sometimes", domain, witness };
  return { result: "differ", domain, witness };
}

const same = (r: ExprResult) => r.result === "equal" || r.result === "positive";

/** Names the slip that turns `a` into `b`, or `b` into `a` when the student was factorising. */
function nameExprSlip(raw: Expr, a: Expr, b: Expr, ev: Evaluator, seed: number): string | null {
  const vars = union(a, b);
  const quick = samples(vars, seed + 7).slice(18, 24);
  const hit = (from: Expr, target: Expr, reverse: boolean) => {
    for (const s of exprSlips(from)) {
      if (reverse && !REVERSIBLE.test(s.kind)) continue;
      try {
        const to = lower(s.to);
        if (quick.some((env) => ["less", "more"].includes(compare(ev.run(to, env), ev.run(target, env))))) continue;
        if (same(compareExpr(to, target, ev, seed))) return s.kind;
      } catch (e) {
        if (e instanceof OutOfBudget || !(e instanceof CannotCheck)) throw e;
      }
    }
    return null;
  };
  return hit(raw, b, false) ?? hit(b, a, true);
}

/** A hint at the shape of the gap when no known slip explains it. */
function describeGap(a: Expr, b: Expr, ev: Evaluator, seed: number): LineCheck {
  const vars = union(a, b);
  if (compareExpr(neg(a), b, ev, seed).result === "equal") {
    return { status: "wrong", kind: "sign", note: "The size is right but the sign has changed. Look for a lost minus." };
  }
  if (!vars.length) {
    return { status: "wrong", kind: "arithmetic", note: "These two don't come out to the same number. Recheck the arithmetic." };
  }
  if (compareExpr(sub(a, sub(b, num(0))), num(0), ev, seed).result === "differ") {
    const gaps = samples(vars, seed).map((env) => ev.run(sub(a, b), env)).filter((v) => !Number.isNaN(v.v));
    if (gaps.length > 4 && gaps.every((g) => compare(g, gaps[0]) === "equal")) {
      return { status: "wrong", kind: "constant-term", note: "The parts with letters match. Recheck the plain numbers." };
    }
    const ratios = samples(vars, seed).map((env) => ev.run(div(a, b), env)).filter((v) => !Number.isNaN(v.v));
    if (ratios.length > 4 && ratios.every((g) => compare(g, ratios[0]) === "equal")) {
      return { status: "wrong", kind: "factor", note: "This is out by a constant multiple. Look for a number that was dropped or added." };
    }
  }
  return { status: "wrong", kind: "not-equal", note: NOT_EQUAL };
}

const isConstantName = (v: string) => /^[CcKk](?:_\w+)?$/.test(v);

interface Ctx {
  ev: Evaluator;
  seed: number;
  known: Map<string, Expr>;
  /** Variable of an indefinite integral seen earlier in this working. */
  integral: string | null;
}

function resolvePm(e: Expr, branch: 1 | -1): Expr {
  if (e.type === "pm") {
    const a = resolvePm(e.a, branch);
    return e.sign * branch === 1 ? a : { type: "neg", a };
  }
  return mapChildren(e, (c) => resolvePm(c, branch));
}
const readings = (e: Expr): Expr[] => (hasType(e, "pm") ? [resolvePm(e, 1), resolvePm(e, -1)] : [e]);

/** Whether `b` is a correct rewrite of `a`. */
function stepExpr(a: Expr, b: Expr, ctx: Ctx, approx = false): LineCheck {
  const [ra, rb] = [readings(a), readings(b)];
  if (ra.length + rb.length > 2) {
    const eq = (x: Expr, y: Expr) => same(compareExpr(lower(x), lower(y), ctx.ev, ctx.seed));
    const covered = (xs: Expr[], ys: Expr[]) => xs.filter((x) => ys.some((y) => eq(x, y))).length;
    const [all, back] = [covered(ra, rb), covered(rb, ra)];
    if (all === ra.length && back === rb.length) return OK;
    if (all && back === rb.length) {
      return { status: "warn", kind: "dropped-root", note: "The line before had two values. Check whether one was left behind." };
    }
    if (back && all === ra.length) {
      return { status: "warn", kind: "extra-solution", note: "A root sign on its own means the positive root. Check where the plus or minus came from." };
    }
    return unknown("I can't match up the plus and minus cases here.", "plus-minus");
  }

  const { ev, seed } = ctx;
  const v = indefinite(a) ?? indefinite(b) ?? ctx.integral;
  if (v && (indefinite(a) || indefinite(b) || [...varsOf(a), ...varsOf(b)].some(isConstantName))) {
    return stepIntegral(a, b, v, ctx);
  }

  const [la, lb] = [lower(a), lower(b)];
  const c = compareExpr(la, lb, ev, seed);
  switch (c.result) {
    case "equal":
      if (c.domain && hasType(a, "div", "root", "log", "fn", "pow")) {
        return { status: "ok", kind: "domain", note: "Right wherever both lines are defined. Some values may need to be excluded." };
      }
      return OK;
    case "rounded": return { status: "ok", kind: "rounded", note: "Fine as a rounded value. Keep the exact form if you need it later." };
    case "positive":
      return { status: "warn", kind: "sign-assumption", note: "True when the values are positive. Check what happens for a negative one.", witness: c.witness };
    case "sometimes": return { status: "warn", kind: "sometimes", note: "This holds for some values but not for all of them.", witness: c.witness };
    case "unclear": return unknown("These are too close for me to call. It may just be rounding.", "too-close");
    case "undefined": return unknown("I couldn't find values where both lines make sense.", "undefined");
    default:
  }
  if (approx) return unknown("I can't judge how close an approximation needs to be.", "approximation");

  const [va, vb] = [varsOf(la), varsOf(lb)];
  if ([...vb].some((x) => !va.has(x))) return unknown("There is a new letter here, so I can't compare the two lines.", "new-variable");
  const slip = nameExprSlip(a, la, lb, ev, seed);
  if (slip) return { status: "wrong", kind: slip, note: NOTES[slip], witness: c.witness };
  for (const x of va) {
    try {
      if (!hasType(a, "diff") && (compareExpr(derive(la, x), lb, ev, seed).result === "equal" || (vb.has(x) && compareExpr(derive(lb, x), la, ev, seed).result === "equal"))) {
        return unknown("This looks like calculus on the line above. Write the d/dx or integral sign so the step is clear.", "unmarked-calculus");
      }
    } catch (e) {
      if (e instanceof OutOfBudget || !(e instanceof CannotCheck)) throw e;
    }
  }
  if (vb.size < va.size) {
    const put = new Map([...ctx.known].filter(([x]) => va.has(x)));
    if (put.size && same(compareExpr(substitute(la, put), substitute(lb, put), ev, seed))) {
      return { status: "ok", kind: "substituted", note: "Right, using the value found earlier." };
    }
    if (!vb.size || isSubstitution(la, lb, [...va].filter((x) => !vb.has(x)), ctx)) {
      return unknown("A letter has gone. If you put a value in, say which one and I can check it.", "substitution");
    }
  }
  return { ...describeGap(la, lb, ev, seed), witness: c.witness };
}

/** Whether one fixed value for the missing letter would make the two lines agree. */
function isSubstitution(a: Expr, b: Expr, gone: string[], ctx: Ctx): boolean {
  if (gone.length !== 1) return true;
  const [x] = gone;
  const envs = samples(union(a, b).filter((v) => v !== x), ctx.seed).slice(0, 5);
  const f = sub(a, b);
  const roots = solve((v) => ctx.ev.run(f, { ...envs[0], [x]: v }));
  if (!roots) return true;
  return roots.some((r) => envs.slice(1).every((env) => !["less", "more"].includes(compare(ctx.ev.run(a, { ...env, [x]: r }), ctx.ev.run(b, env)))));
}

function stepIntegral(a: Expr, b: Expr, v: string, ctx: Ctx): LineCheck {
  const { ev, seed } = ctx;
  const [la, lb] = [lower(a), lower(b)];
  const [da, db] = [deriveThroughIntegral(la, v), deriveThroughIntegral(lb, v)];
  if (union(da, db).some((x) => x !== v && !varsOf(la).has(x) && !isConstantName(x))) {
    return unknown("There is a new letter here, so I can't compare the two lines.", "new-variable");
  }
  const c = compareExpr(da, db, ev, seed);
  if (same(c) || c.result === "rounded") {
    const loose = (e: Expr) => indefinite(e) !== null || [...varsOf(e)].some(isConstantName);
    if (loose(a) && !loose(b)) {
      return { status: "warn", kind: "missing-constant", note: "This differentiates back correctly. An indefinite integral has a whole family of answers, though." };
    }
    return { status: "ok", note: "This differentiates back to the same thing." };
  }
  if (c.result !== "differ") return unknown("I can't check this integral yet.", "unsupported");
  const wrong = (kind: string, note: string): LineCheck => ({ status: "wrong", kind, note, witness: c.witness });
  if (indefinite(la) && !indefinite(lb)) {
    if (compareExpr(neg(da), db, ev, seed).result === "equal") {
      return wrong("sign", "Differentiate your answer. The size is right but the sign isn't.");
    }
    const undivided = undividedAntiderivative(da, v);
    if (undivided && same(compareExpr(undivided, db, ev, seed))) {
      return wrong("integral-power-rule", "The power went up, but check what else happens when you integrate a power.");
    }
    if (same(compareExpr(derive(derive(da, v), v), db, ev, seed))) {
      return wrong("differentiated-instead", "This looks differentiated rather than integrated. Check which way you are going.");
    }
  }
  return wrong("antiderivative", "Differentiate this line and compare it with what is inside the integral.");
}

// ---- comparing equations ------------------------------------------------------------------------

type Truth = "yes" | "no" | "undefined" | "unclear";

function linkTruth(op: RelOp, l: Val, r: Val): Truth {
  const c = compare(l, r);
  if (c === "undefined" || c === "unclear") return c;
  const t = op === "=" || op === "~" ? c === "equal"
    : op === "!=" ? c !== "equal"
      : op === "<" ? c === "less"
        : op === ">" ? c === "more"
          : op === "<=" ? c !== "more" : c !== "less";
  return t ? "yes" : "no";
}

function holds(s: Rels, env: Env, ev: Evaluator): Truth {
  const each = s.alts.map((r): Truth => {
    const vals = r.exprs.map((e) => ev.run(e, env));
    const links = r.ops.map((op, k) => linkTruth(op, vals[k], vals[k + 1]));
    return links.includes("no") ? "no" : links.includes("undefined") ? "undefined" : links.includes("unclear") ? "unclear" : "yes";
  });
  const [win, lose]: [Truth, Truth] = s.and ? ["no", "yes"] : ["yes", "no"];
  if (each.includes(win)) return win;
  if (each.includes("unclear")) return "unclear";
  if (each.includes("undefined")) return "undefined";
  return lose;
}

const relVars = (s: Rels) => union(...s.alts.flatMap((r) => r.exprs));
const relExprs = (s: Rels) => s.alts.flatMap((r) => r.exprs);

/** The other side, when the relation is already solved for `v`. */
function solvedFor(r: Relation, v?: string): { name: string; rhs: Expr } | null {
  if (r.exprs.length !== 2) return null;
  for (const [a, b] of [[r.exprs[0], r.exprs[1]], [r.exprs[1], r.exprs[0]]]) {
    if (a.type === "var" && (!v || a.name === v) && !varsOf(b).has(a.name)) return { name: a.name, rhs: b };
  }
  return null;
}

function hints(s: Rels): number[] {
  const out = new Set<number>();
  for (const e of relExprs(s)) some(e, (n) => (n.type === "num" && out.add(n.value).add(-n.value), false));
  return [...out].slice(0, 12);
}

/** Values of `v` that satisfy the statement with every other letter fixed. Null when that is everything. */
function solutions(s: Rels, v: string, env: Env, ev: Evaluator): Val[] | null {
  const out: Val[] = [];
  for (const r of s.alts) {
    const direct = solvedFor(r, v);
    let roots: Val[] | null;
    if (direct) {
      const x = ev.run(direct.rhs, env);
      roots = Number.isNaN(x.v) ? [] : [x];
    } else {
      const k = r.exprs.findIndex((e, j) => j + 1 < r.exprs.length && (varsOf(e).has(v) || varsOf(r.exprs[j + 1]).has(v)));
      if (k < 0) roots = [];
      else {
        const f = sub(r.exprs[k], r.exprs[k + 1]);
        roots = solve((x) => ev.run(f, { ...env, [v]: x }), hints(s));
      }
    }
    if (!roots) return null;
    for (const x of roots) {
      if (holds(s, { ...env, [v]: x }, ev) === "yes") out.push(x);
    }
  }
  return out;
}

interface EqResult {
  /** Points on the old line that the new one rejects, and the reverse. */
  missing: Env[];
  extra: Env[];
  /** As above, but because the other line is undefined there. */
  missingUndefined: Env[];
  extraUndefined: Env[];
  shared: Env[];
  infinite: boolean;
}

function compareSolutions(a: Rels, b: Rels, vars: string[], ev: Evaluator, seed: number): EqResult {
  const out: EqResult = { missing: [], extra: [], missingUndefined: [], extraUndefined: [], shared: [], infinite: false };
  const solved = [...b.alts, ...a.alts].map((r) => solvedFor(r)?.name).filter((v) => v !== undefined);
  for (const v of [...new Set([...solved, ...vars])].slice(0, 4)) {
    const others = vars.filter((x) => x !== v);
    const all = samples(others, seed + 3);
    const envs = others.length ? [...all.slice(0, 4), ...all.slice(18, 22), ...all.slice(34, 38)] : all;
    let useful = 0;
    for (const env of envs) {
      const [old, now] = [solutions(a, v, env, ev), solutions(b, v, env, ev)];
      if (!old || !now) {
        out.infinite = true;
        continue;
      }
      if (old.length || now.length) useful++;
      for (const x of old) {
        const p = { ...env, [v]: x };
        const t = holds(b, p, ev);
        if (t === "yes") out.shared.push(p);
        else if (t === "no") out.missing.push(p);
        else if (t === "undefined") out.missingUndefined.push(p);
      }
      for (const x of now) {
        const p = { ...env, [v]: x };
        const t = holds(a, p, ev);
        if (t === "yes") out.shared.push(p);
        else if (t === "no") out.extra.push(p);
        else if (t === "undefined") out.extraUndefined.push(p);
      }
      if (useful >= 4) break;
    }
  }
  return out;
}

const difference = (r: Relation) => sub(r.exprs[0], r.exprs[1]);
const single = (s: Rels) => (s.alts.length === 1 && s.alts[0].exprs.length === 2 ? s.alts[0] : null);

/** One equation is a constant multiple of the other. Only a yes means anything. */
function isMultiple(a: Relation, b: Relation, ev: Evaluator, seed: number): boolean {
  const [f, g] = [difference(a), difference(b)];
  const vars = union(f, g);
  if (!vars.length) return false;
  let ratio: Val | null = null;
  let n = 0;
  for (const env of samples(vars, seed + 5)) {
    const [x, y] = [ev.run(f, env), ev.run(g, env)];
    if (Number.isNaN(x.v) || Number.isNaN(y.v)) continue;
    const zero = [x, y].map((t) => compare(t, { v: 0, e: 0 }));
    if (zero[0] === "equal" || zero[1] === "equal") {
      if (zero[0] !== zero[1]) return false;
      n++;
      continue;
    }
    const q: Val = { v: x.v / y.v, e: (x.e + Math.abs(x.v / y.v) * y.e) / Math.abs(y.v) };
    if (ratio && compare(ratio, q) !== "equal") return false;
    ratio ??= q;
    n++;
  }
  return n >= 5;
}

/** The easiest point to check by hand: positive if possible, then short numbers. */
function tidiest(list: Env[]): Env {
  const cost = (p: Env) => Object.values(p).reduce((n, x) => n + String(tidy(x.v)).length + (x.v < 0 ? 20 : 0) + Math.abs(x.v) / 100, 0);
  return list.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

function witnessAt(s: Rels, env: Env, ev: Evaluator): Witness | undefined {
  // The side of the statement that fails, worked out at a point where the other line holds.
  for (const r of s.alts) {
    for (let k = 0; k < r.ops.length; k++) {
      const [l, m] = [ev.run(r.exprs[k], env), ev.run(r.exprs[k + 1], env)];
      if (linkTruth(r.ops[k], l, m) === "no") return { vars: plain(env), left: tidy(l.v), right: tidy(m.v) };
    }
  }
  return undefined;
}

function nameRelationSlip(a: Rels, b: Rels, vars: string[], ev: Evaluator, seed: number): string | null {
  const [from, to] = [single(a), single(b)];
  if (!from) return null;
  const fixed = b.alts.map((r) => (vars.length === 1 ? solvedFor(r, vars[0]) : null));
  const consts = fixed.every((x) => x && !varsOf(x.rhs).size) ? fixed.map((x) => ev.run(x!.rhs, {})) : null;
  const search = (src: Relation, target: Rels, targetRel: Relation | null, values: Val[] | null) => {
    for (const s of relationSlips(src)) {
      if (src !== from && !REVERSIBLE.test(s.kind)) continue;
      try {
        const cand: Rels = { type: "rel", and: false, approx: false, alts: [{ exprs: s.to.exprs.map((e) => lower(e)), ops: s.to.ops }] };
        if (values) {
          if (!values.every((x) => holds(cand, { [vars[0]]: x }, ev) === "yes")) continue;
          const back = solutions(cand, vars[0], {}, ev);
          if (back?.every((x) => holds(target, { [vars[0]]: x }, ev) === "yes")) return s.kind;
        } else if (targetRel && isMultiple(cand.alts[0], targetRel, ev, seed)) return s.kind;
        else if (targetRel && vars.length > 1 && solvedFor(targetRel)) {
          const [p, q] = [solvedFor(targetRel)!, solvedFor(cand.alts[0], solvedFor(targetRel)!.name)];
          if (q && same(compareExpr(q.rhs, p.rhs, ev, seed))) return s.kind;
        }
      } catch (e) {
        if (e instanceof OutOfBudget || !(e instanceof CannotCheck)) throw e;
      }
    }
    return null;
  };
  return search(from, b, to, consts) ?? (to ? search(to, a, from, null) : null);
}

const lowerRels = (s: Rels): Rels => ({ ...s, alts: s.alts.map((r) => ({ ...r, exprs: r.exprs.map((e) => lower(e)) })) });
const isEquation = (s: Rels) => s.alts.every((r) => r.ops.every((o) => o === "="));
const isInequality = (s: Rels) => s.alts.every((r) => r.ops.every((o) => o !== "=" && o !== "!=" && o !== "~"));
const TRIG = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);
const usesTrig = (s: Rels) => relExprs(s).some((e) => some(e, (n) => n.type === "fn" && TRIG.has(n.name)));

interface EqStep extends LineCheck {
  /** Old solutions the new line drops, kept so that a later line can pick them up. */
  dropped?: Env[];
}

/** Whether `rawB` has the same solutions as `rawA`. `given` is true when A may be one of several given equations. */
function stepEquation(rawA: Rels, rawB: Rels, ctx: Ctx, given: boolean): EqStep {
  const { ev, seed } = ctx;
  if (rawA.and || rawB.and) return unknown("I can't check several equations at once yet.", "system");

  const [ya, yb] = [rawA, rawB].map((s) => (single(s) ? solvedFor(single(s)!) : null));
  if (ya && yb) {
    if (ya.name === yb.name) {
      const r = stepExpr(ya.rhs, yb.rhs, ctx, rawB.approx);
      // Two different formulas for y may simply be two given equations.
      if (r.status === "wrong" && given && varsOf(ya.rhs).size && r.kind && !NOTES[r.kind]) return separate(r.witness);
      return r;
    }
    const d = derivativeOf(ya, yb.name);
    if (d) return stepExpr(d, yb.rhs, ctx, rawB.approx);
  }
  if ([...relExprs(rawA), ...relExprs(rawB)].some((e) => indefinite(e))) return unknown("I can't check an equation with this kind of integral yet.", "unsupported");

  const [a, b] = [lowerRels(rawA), lowerRels(rawB)];
  const [va, vb] = [relVars(a), relVars(b)];
  const [ra, rb] = [single(a), single(b)];
  if (!vb.length) return stepNumeric(a, b, va, ctx);
  if (ra && rb && isMultiple(ra, rb, ev, seed)) return OK;
  if (vb.some((x) => !va.includes(x))) return unknown("There is a new letter here, so I can't compare the two lines.", "new-variable");
  if (va.length > 6) return unknown("There are too many letters here for me to check.", "too-many-letters");

  const r = compareSolutions(a, b, va, ev, seed);
  const decimals = hasDecimal(...relExprs(b)) || hasDecimal(...relExprs(a));
  const fit = decimals && r.missing.length + r.extra.length > 0 ? roundingFit(a, b, r, va, ev) : "no";
  if (fit === "rounded") return { status: "ok", kind: "rounded", note: "Fine as a rounded value. Keep the exact form if you need it later." };
  if (fit === "near") return unknown("These are too close for me to call. It may just be rounding.", "too-close");
  const lost = r.missing.length > 0;
  const gained = r.extra.length > 0;
  const shares = r.shared.length > 0;
  if (!lost && !gained) {
    if (r.infinite && !shares) return unknown("I can't pin down the solutions here.", "unclear");
    if (r.missingUndefined.length && shares) return lostNote(r.missingUndefined, r, a, b, ctx, va);
    if (r.extraUndefined.length && shares) return extraNote();
    if (!shares) return unknown("I couldn't find any solutions to compare.", "no-solutions");
    return OK;
  }

  if (rawB.approx) return unknown("I can't judge how close an approximation needs to be.", "approximation");

  if (vb.length < va.length) {
    const put = new Map([...ctx.known].filter(([x]) => va.includes(x) && relVars(b).join() !== x));
    if (put.size) {
      const into = (s: Rels): Rels => ({ ...s, alts: s.alts.map((q) => ({ ...q, exprs: q.exprs.map((e) => substitute(e, put)) })) });
      const [pa, pb] = [into(a), into(b)];
      const left = relVars(pa);
      if (left.length) {
        const [qa, qb] = [single(pa), single(pb)];
        const again = compareSolutions(pa, pb, left, ev, seed);
        if ((qa && qb && isMultiple(qa, qb, ev, seed)) || (again.shared.length && !again.missing.length && !again.extra.length)) {
          return { status: "ok", kind: "substituted", note: "Right, using the value found earlier." };
        }
      }
    }
    return unknown("A letter has gone. If you put a value in, say which one and I can check it.", "substitution");
  }

  if (lost && !gained && shares) return lostNote(r.missing, r, a, b, ctx, va);
  if (gained && !lost && (shares || relExprs(a).some((e) => hasType(e, "root", "log", "fn", "div")))) {
    if (va.length > 1 && shares && r.extra.every((p) => va.some((v) => p[v].v < 0))) {
      return { status: "ok", kind: "positive-values", note: "Fine as long as these quantities are positive." };
    }
    return { ...extraNote(), witness: witnessAt(a, tidiest(r.extra), ev) };
  }

  const witness = lost ? witnessAt(b, tidiest(r.missing), ev) : witnessAt(a, tidiest(r.extra), ev);
  if (!witness) return unknown("I can't check this step.", "unclear");
  const slip = nameRelationSlip(rawA, b, va, ev, seed);
  if (slip) return { status: "wrong", kind: slip, note: NOTES[slip], witness };
  if (va.length > 1 && given && !isRearrangement(a, b, va)) return separate(witness);
  return { status: "wrong", kind: "not-equivalent", note: NOT_FOLLOW, witness };
}

const separate = (witness?: Witness): LineCheck => ({
  status: "warn",
  kind: "separate-equation",
  note: "This doesn't match the line before. That's fine if it is a second equation you were given.",
  ...(witness ? { witness } : {}),
});

/**
 * Whether the second line can only be an attempt to rearrange the first, rather than another given
 * equation: both are formulas such as F = ma, or it is solved using a root, a quotient or a
 * plus-or-minus.
 */
function isRearrangement(a: Rels, b: Rels, vars: string[]): boolean {
  if (vars.length < 3) return false;
  if ([...relExprs(a), ...relExprs(b)].every((e) => !hasType(e, "add"))) return true;
  const solved = b.alts.map((r) => solvedFor(r));
  return solved.every((s) => s !== null) &&
    (b.alts.length > 1 || some(solved[0]!.rhs, (n) => n.type === "root" || (n.type === "div" && varsOf(n.b).size > 0)));
}

const extraNote = (): LineCheck => ({
  status: "warn",
  kind: "extra-solution",
  note: "This allows a solution the line before doesn't. Test each one in the original.",
});

function lostNote(dropped: Env[], r: EqResult, a: Rels, b: Rels, ctx: Ctx, vars: string[]): EqStep {
  if (usesTrig(a) || usesTrig(b)) {
    return { status: "ok", kind: "periodic", note: "That works. Trig equations usually have more solutions, so check the range you were given." };
  }
  if (vars.length > 1 && dropped.every((p) => vars.some((v) => p[v].v < 0)) && r.shared.length) {
    return { status: "ok", kind: "positive-root", note: "This takes the positive root. Be ready to say why the negative one is ruled out." };
  }
  const mirrored = vars.length === 1 && dropped.every((p) => p[vars[0]].v !== 0 && r.shared.some((q) => Math.abs(q[vars[0]].v + p[vars[0]].v) < 1e-6 * Math.abs(p[vars[0]].v)));
  const witness = witnessAt(b, tidiest(dropped), ctx.ev);
  const [from, to] = [single(a), single(b)];
  const squared = to && { ...to, exprs: to.exprs.map((e): Expr => ({ type: "pow", a: e, b: num(2) })) };
  const rooted = from && squared && isMultiple(from, squared, ctx.ev, ctx.seed);
  return mirrored || rooted
    ? { status: "warn", kind: "dropped-root", note: "What you have works, but a square has two roots. Check whether one was left behind.", dropped }
    : {
      status: "warn", kind: "lost-solution", dropped,
      note: "What you have works, but a solution has gone missing. Check whether you divided by something that could be zero.",
      ...(witness && vars.length > 1 ? { witness } : {}),
    };
}

function stepNumeric(a: Rels, b: Rels, va: string[], ctx: Ctx): LineCheck {
  const t = holds(b, {}, ctx.ev);
  if (t === "yes") return { status: "ok", kind: "arithmetic", note: "The arithmetic on this line holds." };
  if (t !== "no") return unknown("I can't work out both sides of this line.", "undefined");
  const near = b.alts.length === 1 && b.alts[0].exprs.length === 2 && stepExpr(b.alts[0].exprs[0], b.alts[0].exprs[1], ctx);
  if (near && near.status !== "wrong") return near;
  const witness = witnessAt(b, {}, ctx.ev);
  if (va.length === 1) {
    const roots = solutions(a, va[0], {}, ctx.ev);
    if (roots && !roots.length) return { status: "ok", kind: "no-solution", note: "This can never be true. Say what that tells you about the original equation." };
    const [f] = a.alts;
    if (roots && f.exprs.length === 2 && ctx.known.has(va[0])) {
      return { status: "warn", kind: "check-fails", note: "The two sides don't match, so that value doesn't fit. Recheck the solution or the original.", witness };
    }
  }
  return { status: "wrong", kind: "false-statement", note: "The two sides of this line aren't equal. Work each one out separately.", witness };
}

function roundingFit(a: Rels, b: Rels, r: EqResult, vars: string[], ev: Evaluator): "rounded" | "near" | "no" {
  const loose = ev.with({ rounded: true });
  const solved = b.alts.map((x) => solvedFor(x));
  if (solved.every((x) => x !== null)) {
    const fits = (p: Env, side: "old" | "new") => solved.some((s) => {
      const c = loose.run(s!.rhs, p);
      const whole = s!.rhs.type === "num" && Number.isInteger(s!.rhs.value) && hasDecimal(...relExprs(a));
      const reach = (whole ? 0.5 : c.e) * (1 - 1e-6);
      if (!(reach > 0) || Number.isNaN(c.v)) return false;
      if (side === "old") return Math.abs(p[s!.name].v - c.v) <= reach;
      return r.missing.concat(r.shared).some((q) => vars.every((v) => (v === s!.name ? Math.abs(q[v].v - p[v].v) <= reach : q[v].v === p[v].v)));
    });
    const [missing, extra] = [r.missing.filter((p) => !fits(p, "old")), r.extra.filter((p) => !fits(p, "new"))];
    if (!missing.length && !extra.length) return "rounded";
    // Some match once rounded; what is left is judged as usual.
    r.shared.push(...r.missing.filter((p) => !missing.includes(p)));
    r.missing = missing;
    r.extra = extra;
  }
  if (vars.length > 1 && solved.every((x) => x === null)) return "near";
  const close = (p: Env, list: Env[]) => list.some((q) => vars.every((v) => Math.abs(p[v].v - q[v].v) <= 0.01 * Math.max(Math.abs(p[v].v), Math.abs(q[v].v))));
  return r.missing.every((p) => close(p, r.extra)) && r.extra.every((p) => close(p, r.missing)) ? "near" : "no";
}

/** The derivative a line such as y' = ... or dy/dx = ... claims, given y = `from`. */
function derivativeOf(from: { name: string; rhs: Expr }, name: string): Expr | null {
  const call = /^(\w+)('*)\((\w+)\)$/;
  const [f, g] = [call.exec(from.name), call.exec(name)];
  if (f && g && f[1] === g[1] && f[3] === g[3] && g[2].length > f[2].length && !/^\d/.test(f[3])) {
    return { type: "diff", a: from.rhs, v: f[3], order: g[2].length - f[2].length };
  }
  const free = [...varsOf(from.rhs)];
  if (new RegExp("^'{1,3}$").test(name.slice(from.name.length)) && name.startsWith(from.name) && !name.includes("(")) {
    const v = free.length === 1 ? free[0] : ["x", "t"].find((x) => free.includes(x));
    return v ? { type: "diff", a: from.rhs, v, order: name.length - from.name.length } : null;
  }
  const leib = /^d(\d?)(.+)\/d(.+)$/;
  const [p, q] = [leib.exec(from.name), leib.exec(name)];
  const base = p ? p[2] : f ? f[1] : from.name;
  if (q && q[2] === base && (!p || p[3] === q[3])) {
    const order = Number(q[1] || 1) - (p ? Number(p[1] || 1) : 0);
    if (order > 0) return { type: "diff", a: from.rhs, v: q[3], order };
  }
  return null;
}

/** Whether an equation is one earlier equation plus a multiple of another, as in elimination. */
function isCombination(target: Rels, pool: Rels[], ev: Evaluator, seed: number): boolean {
  const t = single(target);
  const rows = pool.flatMap((s) => single(s) ?? []);
  if (!t || rows.length < 2) return false;
  const usable = [t, ...rows].every((r) => r.exprs.every((e) => !indefinite(e)));
  if (!usable) return false;
  const g = difference(t);
  const f = rows.map(difference);
  const vars = union(g, ...f);
  if (vars.length < 2) return false;
  const envs = samples(vars, seed + 11);
  for (let i = 0; i < f.length; i++) {
    for (let j = i + 1; j < f.length; j++) {
      const at = envs.map((env) => [f[i], f[j], g].map((e) => ev.run(e, env))).filter((r) => r.every((x) => !Number.isNaN(x.v)));
      if (at.length < 8) continue;
      const [[p, q, u], [r, s, w]] = at;
      const det = p.v * s.v - q.v * r.v;
      if (Math.abs(det) < 1e-6) continue;
      const [m, n] = [(u.v * s.v - q.v * w.v) / det, (p.v * w.v - u.v * r.v) / det];
      if (Math.abs(m) < 1e-9 || Math.abs(n) < 1e-9) continue;
      const fits = ([x, y, z]: Val[]) => Math.abs(m * x.v + n * y.v - z.v) <= 1e-8 * (Math.abs(m * x.v) + Math.abs(n * y.v) + Math.abs(z.v) + 1e-9);
      if (at.every(fits)) return true;
    }
  }
  return false;
}

// ---- comparing inequalities ------------------------------------------------------------------------

function stepInequality(rawA: Rels, rawB: Rels, ctx: Ctx): LineCheck {
  const { ev, seed } = ctx;
  const [a, b] = [lowerRels(rawA), lowerRels(rawB)];
  const [va, vb] = [relVars(a), relVars(b)];
  if (!vb.length) return stepNumeric(a, b, va, ctx);
  if (vb.some((x) => !va.includes(x))) return unknown("There is a new letter here, so I can't compare the two lines.", "new-variable");
  if (vb.length < va.length) return unknown("A letter has gone. If you put a value in, say which one and I can check it.", "substitution");

  const one = va.length === 1 ? va[0] : null;
  const edges: Env[] = [];
  let points = samples(va, seed);
  if (one) {
    const xs = new Set<number>();
    for (const s of [a, b]) {
      for (const r of s.alts) {
        r.ops.forEach((_, k) => {
          const f = sub(r.exprs[k], r.exprs[k + 1]);
          for (const x of (varsOf(f).size && solve((t) => ev.run(f, { [one]: t }), hints(s))) || []) {
            edges.push({ [one]: x });
            const step = Math.max(0.01, Math.abs(x.v) * 0.01);
            xs.add(x.v - step).add(x.v + step).add(x.v - 50 * step).add(x.v + 50 * step);
          }
        });
      }
    }
    const sorted = [...edges].map((p) => p[one].v).sort((p, q) => p - q);
    for (let k = 0; k + 1 < sorted.length; k++) xs.add((sorted[k] + sorted[k + 1]) / 2);
    points = [...points, ...[...xs].slice(0, 200).map((x) => ({ [one]: { v: x, e: 0 } }))].sort((p, q) => p[one].v - q[one].v);
  }

  const scan = (s: Rels, t: Rels) => {
    const out = { same: 0, lost: [] as Env[], gained: [] as Env[], flips: [0, 0] };
    const prev: (Truth | null)[] = [null, null];
    for (const p of points) {
      const now = [holds(s, p, ev), holds(t, p, ev)];
      if (now.some((x) => x !== "yes" && x !== "no")) continue;
      now.forEach((x, k) => {
        if (prev[k] && prev[k] !== x) out.flips[k]++;
        prev[k] = x;
      });
      if (now[0] === now[1]) out.same++;
      else (now[0] === "yes" ? out.lost : out.gained).push(p);
    }
    return out;
  };
  const m = scan(a, b);
  const atEdge = (p: Env) => one !== null && edges.some((q) => Math.abs(q[one].v - p[one].v) <= 1e-9 * Math.max(1, Math.abs(p[one].v)));
  const boundary: LineCheck = { status: "warn", kind: "boundary", note: "The range matches. Check whether the end value itself should be included." };
  if (m.same >= 4 && m.lost.length + m.gained.length > 0 && [...m.lost, ...m.gained].every(atEdge)) return boundary;
  if (!m.lost.length && !m.gained.length) {
    if (m.same < 4) return unknown("I couldn't find values where both lines make sense.", "undefined");
    const edge = edges.find((p) => {
      const t = [holds(a, p, ev), holds(b, p, ev)];
      return t.includes("yes") && t.includes("no");
    });
    if (edge) return boundary;
    return OK;
  }
  if (hasDecimal(...relExprs(a), ...relExprs(b)) && one && [...m.lost, ...m.gained].length <= 6 &&
    [...m.lost, ...m.gained].every((p) => edges.some((q) => Math.abs(q[one].v - p[one].v) <= 0.015 * Math.abs(q[one].v)))) {
    return unknown("These are too close for me to call. It may just be rounding.", "too-close");
  }
  const witness = m.lost.length ? witnessAt(b, tidiest(m.lost), ev) : witnessAt(a, tidiest(m.gained), ev);
  if (!witness) return unknown("I can't check this step.", "unclear");
  const flipped: Rels = { ...b, alts: b.alts.map((r) => ({ ...r, ops: r.ops.map((o) => FLIP[o]) })) };
  const f = scan(a, flipped);
  if (f.same >= 4 && [...f.lost, ...f.gained].every(atEdge)) {
    return { status: "wrong", kind: "inequality-flip", note: NOTES["inequality-flip"], witness };
  }
  const rays = m.flips[0] <= 1 && m.flips[1] <= 1;
  const gainNote: LineCheck = { status: "warn", kind: "extra-solution", note: "This allows values the line before ruled out. Check the end of the range.", witness };
  if (!rays && !m.lost.length) return gainNote;
  if (!rays && !m.gained.length) return { status: "warn", kind: "lost-solution", note: "Everything here works, but part of the range has gone missing.", witness };
  const from = single(rawA);
  if (from) {
    for (const s of relationSlips(from)) {
      try {
        const cand: Rels = { ...a, alts: [{ exprs: s.to.exprs.map((e) => lower(e)), ops: s.to.ops }] };
        if (points.some((p, k) => k % 5 === 0 && [holds(cand, p, ev), holds(b, p, ev)].sort().join() === "no,yes")) continue;
        const c = scan(cand, b);
        if (c.same >= 4 && !c.lost.length && !c.gained.length) return { status: "wrong", kind: s.kind, note: NOTES[s.kind], witness };
      } catch (e) {
        if (e instanceof OutOfBudget || !(e instanceof CannotCheck)) throw e;
      }
    }
  }
  if (!m.lost.length) return gainNote;
  return { status: "wrong", kind: "not-equivalent", note: NOT_FOLLOW, witness };
}

// ---- lines ---------------------------------------------------------------------------------------

const noTilde = (r: Relation): Relation => ({ ...r, ops: r.ops.map((o) => (o === "~" ? "=" : o)) });

function toStatement(p: ParsedMath): Stmt {
  if (!p.relation) return { type: "expr", e: p.expr };
  const rels = p.alternatives ?? [p.relation];
  const alts = rels.flatMap((r) => {
    if (!r.exprs.some((e) => hasType(e, "pm"))) return [r];
    return ([1, -1] as const).map((s) => ({ ...r, exprs: r.exprs.map((e) => resolvePm(e, s)) }));
  });
  return { type: "rel", alts: alts.map(noTilde), and: p.joiner === "and", approx: rels.some((r) => r.ops.includes("~")) };
}

const RANK: Record<LineCheck["status"], number> = { start: 0, ok: 1, unknown: 2, warn: 3, wrong: 4 };
const worst = (list: LineCheck[]) => list.reduce((a, b) => (RANK[b.status] > RANK[a.status] ? b : a));

/** Checks the later links of a = b = c, where each must be a rewrite of the one before. */
function links(exprs: Expr[], from: number, ctx: Ctx, approx: boolean): LineCheck[] {
  const out: LineCheck[] = [];
  for (let k = from; k + 1 < exprs.length; k++) out.push(stepExpr(exprs[k], exprs[k + 1], ctx, approx));
  return out;
}

/** Judges a relation that has nothing before it to follow from. */
function alone(s: Rels, ctx: Ctx, note: string): LineCheck {
  const start: LineCheck = { status: "start", note };
  if (s.and || s.alts.length !== 1 || !s.alts[0].ops.every((o) => o === "=")) {
    const v = relVars(s);
    if (!v.length && holds(lowerRels(s), {}, ctx.ev) === "no") return stepNumeric(s, lowerRels(s), [], ctx);
    return start;
  }
  const { exprs } = s.alts[0];
  if (!union(...exprs).length || exprs.some((e) => hasType(e, "diff") || indefinite(e))) return worst([start, ...links(exprs, exprs[0].type === "var" ? 1 : 0, ctx, s.approx)]);
  const later = links(exprs, 1, ctx, s.approx).filter((r) => r.status === "wrong" || r.status === "warn");
  if (later.length) return worst(later);
  if (exprs.length === 2 && exprs[0].type !== "var") {
    const [l, r] = exprs.map((e) => lower(e));
    if (compareExpr(l, r, ctx.ev, ctx.seed).result === "equal") return { status: "ok", kind: "identity", note: "The two sides are equal for every value." };
    const slip = varsOf(l).size && varsOf(r).size ? nameExprSlip(exprs[0], l, r, ctx.ev, ctx.seed) : null;
    // As a rewrite this is a slip, but it could also be an equation someone was asked to solve.
    if (slip) return { status: "warn", kind: slip, note: NOTES[slip], witness: compareExpr(l, r, ctx.ev, ctx.seed).witness };
  }
  return start;
}

const lastSide = (s: Stmt): Expr | null => {
  if (s.type === "expr") return s.e;
  return s.alts.length === 1 ? s.alts[0].exprs[s.alts[0].exprs.length - 1] : null;
};

/** The verdict on `b` given that `a` came before it. */
function step(a: Stmt, b: Stmt, ctx: Ctx, given: boolean): EqStep {
  if (b.type === "expr") {
    if (a.type === "expr") return stepExpr(a.e, b.e, ctx);
    const side = lastSide(a);
    if (side) {
      const r = stepExpr(side, b.e, ctx);
      if (r.status === "ok") return r;
    }
    return { status: "start", note: "New expression. I'll check from here." };
  }
  const chain = b.alts.length === 1 && b.alts[0].ops.every((o) => o === "=") ? b.alts[0].exprs : null;
  if (a.type === "expr") {
    if (chain) {
      // "2(x+3) = 2x + 6" under "2(x+3)" is working on that expression, not an equation to solve.
      const first = same(compareExprSafe(a.e, chain[0], ctx));
      if (first) return worst([OK, ...links(chain, 0, ctx, b.approx)]);
    }
    return alone(b, ctx, "New statement. I'll check from here.");
  }
  if (b.alts.some((r) => r.ops.includes("!="))) return { status: "start", note: "Noted. I'll check the next line against the one above." };
  if (a.alts.some((r) => r.ops.includes("!="))) return alone(b, ctx, "New statement. I'll check from here.");
  if (isInequality(a) && isInequality(b)) return stepInequality(a, b, ctx);
  if (!isEquation(a) || !isEquation(b)) return unknown("One line is an equation and the other isn't, so I can't compare them.", "mixed");
  const later = chain && chain.length > 2 ? links(chain, 1, ctx, b.approx).filter((r) => r.status === "wrong" || r.status === "warn") : [];
  if (later.length) return worst(later);
  const short = (s: Rels): Rels => (s.alts.length === 1 && s.alts[0].exprs.length > 2 && s.alts[0].exprs[0].type === "var"
    ? { ...s, alts: [{ exprs: [s.alts[0].exprs[0], s.alts[0].exprs[s.alts[0].exprs.length - 1]], ops: ["="] }] } : s);
  return stepEquation(short(a), short(b), ctx, given);
}

function compareExprSafe(a: Expr, b: Expr, ctx: Ctx): ExprResult {
  if ([a, b].some((e) => indefinite(e) || hasType(e, "pm"))) {
    return { result: JSON.stringify(a) === JSON.stringify(b) ? "equal" : "differ", domain: false };
  }
  return compareExpr(lower(a), lower(b), ctx.ev, ctx.seed);
}

const stmtExprs = (s: Stmt) => (s.type === "expr" ? [s.e] : relExprs(s));

/** Splits "2x = 4 \implies x = 2" into its steps. */
const splitSteps = (line: string) =>
  line.slice(0, LIMITS.chars + 1)
    .split(/\\(?:implies|Rightarrow|Longrightarrow|iff|Leftrightarrow|Longleftrightarrow)(?![A-Za-z])|=>|\u21d2|\u21d4/)
    .map((s) => s.trim()).filter(Boolean);

/**
 * Checks each line of working against the one before it.
 *
 * "wrong" is only ever returned with a point where the two lines measurably disagree. Everything
 * short of that is "warn" or "unknown". A blank line starts a fresh piece of working.
 */
export function checkWork(lines: string[], opts: CheckOptions = {}): LineCheck[] {
  const seed = Math.trunc(opts.seed ?? 20) || 20;
  const budget = new Budget();
  const results: LineCheck[] = [];
  let prev: Entry | null = null;
  let history: Entry[] = [];
  let known = new Map<string, Expr>();
  let integral: string | null = null;
  let gap = false;
  let prevStarts = true;
  let several = false;
  let open: { from: Entry; at: number; left: Env[] } | null = null;

  const reset = () => {
    prev = null;
    history = [];
    known = new Map();
    integral = null;
    gap = false;
    several = false;
    open = null;
  };

  const attempt = (f: () => EqStep): EqStep => {
    try {
      return f();
    } catch (e) {
      if (e instanceof OutOfBudget) return unknown("This step is too heavy for me to check.", "too-heavy");
      if (e instanceof CannotCheck) return unknown(`${e.message}.`, "unsupported");
      if (e instanceof RangeError) return unknown("This step is too heavy for me to check.", "too-heavy");
      throw e;
    }
  };

  /** Tries the usual reading, then the other conventions a student may be using. */
  const judge = (a: Stmt | null, b: Stmt, given: boolean): EqStep => {
    const exprs = [...(a ? stmtExprs(a) : []), ...stmtExprs(b)];
    const run = (mode: Mode) => attempt(() => {
      const ctx: Ctx = { ev: new Evaluator(budget, mode), seed, known, integral };
      if (a) return step(a, b, ctx, given);
      return b.type === "expr" ? { status: "start", note: "Starting point." } : alone(b, ctx, "Starting point.");
    });
    const first = run({});
    if (first.status === "ok" || first.status === "start") return first;
    if (exprs.some((e) => some(e, (n) => n.type === "log" && !n.base))) {
      const r = run({ naturalLog: true });
      if (r.status === "ok" || r.status === "start") return { ...r, kind: "natural-log", note: "Right if log means the natural log here." };
    }
    if (exprs.some((e) => some(e, (n) => n.type === "fn" && /^(arc)?(sin|cos|tan)$/.test(n.name)))) {
      const r = run({ degrees: true });
      if (r.status === "ok") return { ...r, kind: "degrees", note: "Right in degrees. Say so if that is what you are using." };
    }
    if (exprs.some((e) => varsOf(e).has("i")) && first.status !== "unknown") {
      return unknown("I can't check complex numbers yet.", "complex");
    }
    return first;
  };

  const oneStep = (src: string, line: number): LineCheck => {
    const p = parseMath(src);
    if (!p.ok) {
      gap = true;
      return unknown(`${p.reason}, so I can't check it.`, "unreadable");
    }
    let stmt = toStatement(p);
    let result: EqStep;
    const before = prev as Entry | null;
    const ambiguous = !!p.ambiguous || !!before?.ambiguous;

    if (p.continues && before && lastSide(before.stmt)) {
      const from = lastSide(before.stmt)!;
      const exprs = p.relation ? p.relation.exprs : [p.expr];
      const ops: RelOp[] = [p.continues, ...(p.relation?.ops ?? [])];
      const equality = ops.every((o) => o === "=" || o === "~");
      const approx = ops.includes("~");
      result = equality ? judgeLinks([from, ...exprs], approx) : unknown("I can only follow a chain of equals signs here.", "mixed");
      const end = exprs[exprs.length - 1];
      if (before.stmt.type === "expr") stmt = { type: "expr", e: end };
      else {
        const r = before.stmt.alts[0];
        stmt = { ...before.stmt, alts: [{ ...r, exprs: [...r.exprs.slice(0, -1), end] }] };
      }
    } else {
      result = judge(before?.stmt ?? null, stmt, prevStarts || several);
      // A line may follow from something further up, such as a corrected step.
      if (before && (result.status === "wrong" || result.status === "unknown" || result.kind === "separate-equation")) {
        for (const e of history.slice(-7, -1).reverse()) {
          const again = judge(e.stmt, stmt, true);
          if (again.status === "ok" && again.kind !== "arithmetic") {
            result = { ...again, kind: "earlier-line", note: `This follows from line ${e.line + 1}.` };
            break;
          }
        }
      }
      if (stmt.type === "rel" && isEquation(stmt) && ["wrong", "unknown", "warn"].includes(result.status)) {
        const target = stmt;
        const pool = history.slice(-5).flatMap((e) => (e.stmt.type === "rel" && isEquation(e.stmt) ? [e.stmt] : []));
        const combined = attempt(() => (isCombination(lowerRels(target), pool.map(lowerRels), new Evaluator(budget), seed)
          ? { status: "ok", kind: "combined", note: "This follows from combining two of the lines above." } : result));
        if (combined.status === "ok") result = combined;
      }
      result = settle(result, stmt, line);
    }

    if (ambiguous && (result.status === "wrong" || result.status === "warn")) {
      result = unknown("This can be read two ways. Add brackets and I can check it.", "ambiguous");
    }
    if (gap && before && result.status !== "ok" && result.status !== "start") {
      result = unknown("I couldn't read the line above, so I can't compare this one.", "gap");
    }
    remember(stmt, line, !!p.ambiguous, result);
    const { dropped: _dropped, ...clean } = result;
    void _dropped;
    return clean;
  };

  const judgeLinks = (exprs: Expr[], approx: boolean): LineCheck => {
    const each: LineCheck[] = [];
    for (let k = 0; k + 1 < exprs.length; k++) {
      each.push(judge({ type: "expr", e: exprs[k] }, { type: "expr", e: exprs[k + 1] }, false));
      if (approx && each[k].status === "wrong") each[k] = unknown("I can't judge how close an approximation needs to be.", "approximation");
    }
    return worst(each);
  };

  /** Case splits and rejected roots, which look like errors when each line is seen alone. */
  const settle = (r: EqStep, stmt: Stmt, line: number): EqStep => {
    if (stmt.type !== "rel") return r;
    const ev = new Evaluator(budget);
    const truth = (s: Stmt, env: Env): Truth => {
      try {
        return s.type === "rel" ? holds(lowerRels(s), env, ev) : "unclear";
      } catch {
        return "unclear";
      }
    };
    if (r.dropped && prev) {
      const dropped = r.dropped;
      const rejected = dropped.every((p) => history.some((e) => ["no", "undefined"].includes(truth(e.stmt, p))));
      if (rejected) return { status: "ok", kind: "rejected-root", note: "Good, that value doesn't fit the original." };
      open ??= { from: prev, at: line, left: dropped };
      return r;
    }
    if (open && (r.status === "wrong" || r.status === "unknown")) {
      const { from } = open;
      const again = judge(from.stmt, stmt, false);
      if (again.dropped || again.status === "ok") {
        open.left = open.left.filter((p) => truth(stmt, p) !== "yes");
        if (!open.left.length) {
          results[open.at] = { status: "ok", kind: "case", note: "One of the solutions. The rest come further down." };
        }
        return { status: "ok", kind: "case", note: `Another solution of line ${from.line + 1}.` };
      }
    }
    return r;
  };

  const remember = (stmt: Stmt, line: number, ambiguous: boolean, r: LineCheck) => {
    // A side condition such as x \ne 2 isn't a step.
    if (stmt.type === "rel" && stmt.alts.some((x) => x.ops.includes("!=")) && prev) return;
    // A numeric check such as 2(3) + 1 = 7 isn't what the next line builds on.
    if (stmt.type === "rel" && r.kind === "arithmetic" && prev && !relVars(stmt).length && known.size) return;
    prev = { stmt, line, ambiguous };
    history.push(prev);
    prevStarts = r.status === "start" || r.kind === "separate-equation" || r.kind === "new-variable" || (r.status === "unknown" && gap);
    if (r.kind === "separate-equation") several = true;
    gap = false;
    for (const e of stmtExprs(stmt)) integral = indefinite(e) ?? integral;
    if (stmt.type === "rel" && stmt.alts.length === 1 && r.status !== "wrong") {
      const s = solvedFor(stmt.alts[0]);
      if (s && !varsOf(s.rhs).size) known.set(s.name, s.rhs);
    }
  };

  lines.slice(0, LIMITS.lines).forEach((line, k) => {
    budget.nextLine();
    if (typeof line !== "string" || !line.trim()) {
      reset();
      prevStarts = true;
      results.push({ status: "start", note: "" });
      return;
    }
    const steps = splitSteps(line);
    if (!steps.length || steps.length > 8) {
      gap = true;
      results.push(unknown(steps.length ? "There is too much on this line to check." : "There is nothing here to read.", "unreadable"));
      return;
    }
    results.push(worst(steps.map((s) => oneStep(s, k))));
  });
  while (results.length < lines.length) results.push(unknown("I can only check the first 60 lines.", "too-long"));
  return results;
}
