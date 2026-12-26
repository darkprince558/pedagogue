import { describe, expect, it } from "vitest";
import { checkWork, type LineCheck, parseMath } from "@/lib/math";

/** Lines, then the expected status (and optional kind) of the last one. Earlier lines must not be "wrong". */
type Row = [lines: string[], status: LineCheck["status"], kind?: string];

const last = (lines: string[]) => {
  const r = checkWork(lines);
  expect(r).toHaveLength(lines.length);
  return r[r.length - 1];
};
const name = (r: Row) => `${r[0].join("  |  ")} -> ${r[1]} ${r[2] ?? ""}`;
const table = (rows: Row[]) => {
  for (const row of rows) {
    it(name(row), () => {
      const all = checkWork(row[0]);
      const got = all[all.length - 1];
      expect({ status: got.status, ...(row[2] ? { kind: got.kind } : {}) }).toEqual({ status: row[1], ...(row[2] ? { kind: row[2] } : {}) });
      for (const r of all.slice(0, -1)) expect(r.status).not.toBe("wrong");
      if (got.status === "wrong") expect(got.witness).toBeDefined();
    });
  }
};

describe("correct steps", () => {
  table([
    [["2x+3=7", "2x=4", "x=2"], "ok"],
    [["3(x-2)=2x+1", "3x-6=2x+1", "x=7"], "ok"],
    [["(x+3)^2", "x^2+6x+9", "x(x+6)+9"], "ok"],
    [["(x+3)^2=16", "x+3=\\pm4", "x=1 or x=-7"], "ok"],
    [["x^2-5x+6=0", "(x-2)(x-3)=0", "x=2, x=3"], "ok"],
    [["x^2-5x+6=0", "x = 2, 3"], "ok"],
    [["x^2=9", "x=\\pm 3"], "ok"],
    [["x^2+4x+4=0", "(x+2)^2=0", "x=-2"], "ok"],
    [["|x|=3", "x=3 \\text{ or } x=-3"], "ok"],
    [["F=ma", "a=\\frac{F}{m}"], "ok"],
    [["v^2=u^2+2as", "v^2-u^2=2as", "s=\\frac{v^2-u^2}{2a}"], "ok"],
    [["v=u+at", "t=\\frac{v-u}{a}"], "ok"],
    [["PV=nRT", "T=\\frac{PV}{nR}"], "ok"],
    [["ax^2+bx+c=0", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}"], "ok"],
    [["a^2+b^2=c^2", "c=\\sqrt{a^2+b^2}"], "ok", "positive-root"],
    [["E=\\frac12mv^2", "v=\\sqrt{\\frac{2E}{m}}"], "ok", "positive-root"],
    [["e^{2x}=5", "2x=\\ln 5", "x=\\frac{\\ln 5}{2}"], "ok"],
    [["2^x=8", "x=3"], "ok"],
    [["T=2\\pi\\sqrt{\\frac{L}{g}}", "T^2=4\\pi^2\\frac{L}{g}", "g=\\frac{4\\pi^2L}{T^2}"], "ok"],
    [["\\frac{1}{f}=\\frac1u+\\frac1v", "f=\\frac{uv}{u+v}"], "ok"],
    [["|x-2|<3", "-3<x-2<3", "-1<x<5"], "ok"],
    [["\\frac{(x+h)^2-x^2}{h}", "\\frac{2xh+h^2}{h}", "2x+h"], "ok"],
    [["3x+2y=12", "2x-y=1", "y=2x-1", "3x+2(2x-1)=12", "7x-2=12", "7x=14", "x=2", "y=2(2)-1", "y=3"], "ok"],
    [["\\log_2 x=5", "x=2^5", "x=32"], "ok"],
    [["\\frac{x^2-4}{x-2}", "\\frac{(x-2)(x+2)}{x-2}", "x+2"], "ok"],
    [["\\frac{x+3}{3}", "\\frac x3+1"], "ok"],
    [["\\sqrt{50}", "\\sqrt{25\\cdot2}", "5\\sqrt2"], "ok"],
    [["\\frac{1}{\\sqrt2}", "\\frac{\\sqrt2}{2}"], "ok"],
    [["\\sin^2x+\\cos^2x", "1"], "ok"],
    [["\\sin 2x", "2\\sin x\\cos x"], "ok"],
    [["\\ln(x^2)", "2\\ln x"], "ok", "domain"],
    [["5-(x-3)", "8-x"], "ok"],
    [["2(x+3)=2x+6=2x+4+2"], "start"],
    [["2(x+3)", "= 2x+6", "= 2x + 4 + 2"], "ok"],
    [["2(x+3)", "2(x+3) = 2x+6"], "ok"],
    [["y=(x+1)^2", "= x^2+2x+1", "y=x(x+2)+1"], "ok"],
    [["2+3 = 5 = 4+1"], "ok"],
    [["2x=4 \\implies x=2", "\\therefore x=2"], "ok"],
    [["2x+3=2x+5", "3=5"], "ok", "no-solution"],
    [["\\frac{n!}{(n-1)!}", "n"], "ok"],
    [["x^{\\frac13}=-2", "x=-8"], "ok"],
    [["\\frac{3}{4}+\\frac{1}{6}", "\\frac{9}{12}+\\frac{2}{12}", "\\frac{11}{12}"], "ok"],
    [["2x^2 + 3 = 5", "x^2 = 1", "x = 1 or x = -1"], "ok"],
    [["sqrt(x)", "x^(1/2)"], "ok"],
    [["1.6\\times10^{-19}\\cdot3", "4.8\\times10^{-19}"], "ok"],
    [["\\frac{x^{2}}{x^{5}}", "x^{-3}"], "ok"],
  ]);
});

describe("known slips are named", () => {
  table([
    [["(a+b)^2", "a^2+b^2"], "wrong", "dropped-cross-term"],
    [["(x-5)^2", "x^2-25"], "wrong", "dropped-cross-term"],
    [["(x-5)^2", "x^2+25"], "wrong", "dropped-cross-term"],
    [["y=(x+1)^2", "y=x^2+1"], "wrong", "dropped-cross-term"],
    [["a^2+b^2", "(a+b)^2"], "wrong", "dropped-cross-term"],
    [["3+(x+2)^2-x", "3+x^2+4-x"], "wrong", "dropped-cross-term"],
    [["5-(x-3)", "5-x-3"], "wrong", "sign-distribution"],
    [["7-2(x-3)", "7-2x-6"], "wrong", "sign-distribution"],
    [["2(x+3)", "2x+3"], "wrong", "partial-distribution"],
    [["\\sqrt{x^2+9}", "x+3"], "wrong", "split-root"],
    [["\\sqrt{a+b}", "\\sqrt a+\\sqrt b"], "wrong", "split-root"],
    [["a^2+b^2=c^2", "c=a+b"], "wrong", "split-root"],
    [["\\frac{1}{x+2}", "\\frac1x+\\frac12"], "wrong", "split-denominator"],
    [["\\frac{x+3}{x}", "3"], "wrong", "cancelled-term"],
    [["\\frac{x+6}{3}", "x+2"], "wrong", "cancelled-term"],
    [["\\frac{x+a}{x+b}", "\\frac{a}{b}"], "wrong", "cancelled-term"],
    [["\\ln(x+y)", "\\ln x+\\ln y"], "wrong", "split-log"],
    [["\\log(x+y)", "\\log x+\\log y"], "wrong", "split-log"],
    [["\\sin(x+y)", "\\sin x+\\sin y"], "wrong", "split-function"],
    [["e^{x+y}", "e^x+e^y"], "wrong", "split-exponent"],
    [["\\frac1x+\\frac1y", "\\frac{2}{x+y}"], "wrong", "added-denominators"],
    [["x^2\\cdot x^3", "x^6"], "wrong", "exponent-rule"],
    [["(x^2)^3", "x^5"], "wrong", "exponent-rule"],
    [["(2x)^2", "2x^2"], "wrong", "power-on-product"],
    [["(-3)^2", "-9"], "wrong", "sign-square"],
    [["3x+4", "7x"], "wrong", "unlike-terms"],
    [["2x^2+3x", "5x^3"], "wrong", "unlike-terms"],
    [["x^{-2}", "-x^2"], "wrong", "negative-exponent"],
    [["2^3", "6"], "wrong", "power-as-product"],
    [["2x+3=7", "2x=10"], "wrong", "moved-term-sign"],
    [["3x-5=x+7", "4x-5=7"], "wrong", "moved-term-sign"],
    [["2x+6=10", "x+6=5"], "wrong", "divided-one-term"],
    [["2x=6", "x=4"], "wrong", "wrong-inverse"],
    [["F=ma", "a=Fm"], "wrong", "wrong-inverse"],
    [["-2x<6", "x<-3"], "wrong", "inequality-flip"],
    [["-2x\\le 6", "x\\le-3"], "wrong", "inequality-flip"],
    [["x^2=9", "x=3"], "warn", "dropped-root"],
    [["(x+3)^2=16", "x+3=4"], "warn", "dropped-root"],
    [["x^2=5x", "x=5"], "warn", "lost-solution"],
    [["x^2=2x", "\\frac{x^2}{x}=2"], "warn", "lost-solution"],
    [["\\sqrt{x+2}=x", "x+2=x^2"], "warn", "extra-solution"],
    [["\\log x+\\log(x-3)=1", "x(x-3)=10"], "warn", "extra-solution"],
    [["\\sqrt{x^2}", "x"], "warn", "sign-assumption"],
    [["x\\le 3", "x<3"], "warn", "boundary"],
    [["x^2>4", "x>2"], "warn", "lost-solution"],
    [["(a+b)^2=a^2+b^2"], "warn", "dropped-cross-term"],
  ]);
});

describe("other wrong steps", () => {
  table([
    [["x=2+3", "x=6"], "wrong", "arithmetic"],
    [["2(x+3)=2x+6=2x+9"], "wrong"],
    [["2+3=6"], "wrong"],
    [["x^2=9", "x=2 or x=-3"], "wrong"],
    [["x^2=-4", "x=2"], "wrong"],
    [["x>3", "x>5"], "wrong"],
    [["0.1+0.2", "0.4"], "wrong"],
    [["ax^2+bx+c=0", "x=\\frac{b\\pm\\sqrt{b^2-4ac}}{2a}"], "wrong"],
    [["x-4", "4-x"], "wrong", "sign"],
  ]);
});

describe("calculus", () => {
  table([
    [["\\frac{d}{dx}(x^3)", "3x^2"], "ok"],
    [["\\frac{d}{dx}\\left(x^2 e^x\\right)", "2xe^x+x^2e^x", "xe^x(2+x)"], "ok"],
    [["\\frac{d}{dx}\\sin(x^2)", "2x\\cos(x^2)"], "ok"],
    [["\\frac{d}{dx}\\frac{\\sin x}{x}", "\\frac{x\\cos x-\\sin x}{x^2}"], "ok"],
    [["\\frac{d^2}{dx^2}(x^3)", "6x"], "ok"],
    [["\\frac{d}{dx}\\log x", "\\frac1x"], "ok", "natural-log"],
    [["y=x^2", "\\frac{dy}{dx}=2x"], "ok"],
    [["y=x^3", "\\frac{dy}{dx}=3x^2", "\\frac{d^2y}{dx^2}=6x"], "ok"],
    [["f(x)=x^3", "f'(x)=3x^2", "f''(x)=6x"], "ok"],
    [["d/dx (x^2)", "2x"], "ok"],
    [["\\frac{d}{dx}(x^3)", "3x^3"], "wrong", "power-rule"],
    [["\\frac{d}{dx}(x^3)", "x^2"], "wrong", "power-rule"],
    [["f(x)=x^3", "f'(x)=x^2"], "wrong", "power-rule"],
    [["\\frac{d}{dx}(3x+1)^5", "5(3x+1)^4"], "wrong", "chain-rule"],
    [["\\frac{d}{dx}\\sin(x^2)", "\\cos(x^2)"], "wrong", "chain-rule"],
    [["\\frac{d}{dx}(x^2\\sin x)", "2x\\cos x"], "wrong", "product-rule"],
    [["\\frac{d}{dx}\\cos x", "\\sin x"], "wrong", "trig-derivative"],
    [["\\frac{d}{dx}\\frac{x^2}{x+1}", "\\frac{2x}{1}"], "wrong", "quotient-rule"],
    [["\\int x^2dx", "\\frac{x^3}{3}+C"], "ok"],
    [["\\int x^2dx", "\\frac{x^3}{3}"], "warn", "missing-constant"],
    [["\\int x^2dx", "x^3+C"], "wrong", "integral-power-rule"],
    [["\\int x^2dx", "2x+C"], "wrong", "differentiated-instead"],
    [["\\int \\sin x\\,dx", "\\cos x + C"], "wrong", "sign"],
    [["\\int\\frac{dx}{x+1}", "\\ln|x+1|+C"], "ok"],
    [["\\int x\\cos x\\,dx", "x\\sin x-\\int\\sin x\\,dx", "x\\sin x+\\cos x+C"], "ok"],
    [["\\int(2x+4)\\,\\mathrm{d}x", "x^2+4x+2C", "x^2+4x+C"], "ok"],
    [["\\int_0^3x^2dx", "\\frac{3^3}{3}-0", "9"], "ok"],
    [["\\int_0^{\\pi}\\sin x\\,dx", "2"], "ok"],
    [["\\int_0^a x\\,dx", "\\frac{a^2}{2}"], "ok"],
    [["\\int_0^3x^2dx", "27"], "wrong"],
    [["\\int_{-1}^1\\frac1x dx", "0"], "unknown"],
  ]);
});

describe("things it must not accuse", () => {
  table([
    [["x^3", "3x^2"], "unknown", "unmarked-calculus"],
    [["\\frac13", "0.33"], "ok", "rounded"],
    [["\\frac23", "0.66"], "ok", "rounded"],
    [["x=\\sqrt2", "x=1.41"], "ok", "rounded"],
    [["7x=10", "x=1.43"], "ok", "rounded"],
    [["\\sqrt 2", "\\approx 1.4142"], "ok"],
    [["\\sin 30", "0.5"], "ok", "degrees"],
    [["\\sin\\theta=0.5", "\\theta=30"], "ok", "degrees"],
    [["\\sin\\theta=0.5", "\\theta=30^\\circ"], "ok"],
    [["\\sin x=\\frac12", "x=\\frac{\\pi}{6}"], "ok", "periodic"],
    [["1/2x", "\\frac{1}{2x}"], "unknown", "ambiguous"],
    [["x+y=5", "x-y=1", "2x=6"], "ok", "combined"],
    [["x+y=5", "x-y=1", "2x=6", "x=3", "y=2"], "ok"],
    [["y=2x+1", "y=3x-2", "2x+1=3x-2", "x=3", "y=7"], "ok"],
    [["2x+1", "7"], "unknown", "substitution"],
    [["x=3", "2x+1", "2(3)+1", "7"], "ok"],
    [["F=ma", "F=3\\cdot2"], "unknown", "substitution"],
    [["2x+1=7", "2(3)+1=7"], "ok", "arithmetic"],
    [["x^2+2x", "u"], "unknown", "new-variable"],
    [["x^2-x-6=0", "(x-3)(x+2)=0", "x=3", "x=-2"], "ok", "case"],
    [["x^2-x-6=0", "x-3=0", "x=3", "x+2=0", "x=-2"], "ok"],
    [["\\sqrt{x+2}=x", "x+2=x^2", "(x-2)(x+1)=0", "x=2 or x=-1", "x=2"], "ok", "rejected-root"],
    [["\\sqrt{-4}", "2i"], "unknown"],
    [["i^2", "-1"], "unknown"],
    [["x^2=2x", "x \\ne 0"], "start"],
    [["10^{20}+x-10^{20}", "0"], "unknown"],
    [["x+10^{-9}", "x"], "unknown"],
    [["\\left[x^2\\right]_0^3", "9"], "start"],
    [["x^2+1=0", "x^2=-1"], "ok"],
    [["2x+3=7", "x^2+x", "x=2"], "start"],
    [["2x=4", "", "3x=9"], "start"],
    [["2x=4", "I am not sure here", "x=5"], "unknown", "gap"],
    [["\\frac{x}{\\placeholder{}}"], "unknown", "unreadable"],
    [[""], "start"],
  ]);

  it("recovers when a wrong line is corrected", () => {
    const r = checkWork(["2x+3=7", "2x=10", "2x=4", "x=2"]);
    expect(r.map((x) => x.status)).toEqual(["start", "wrong", "ok", "ok"]);
  });

  it("marks a split into cases as fine once both cases appear", () => {
    const r = checkWork(["x^2-x-6=0", "x=3", "x=-2"]);
    expect(r.map((x) => x.status)).toEqual(["start", "ok", "ok"]);
  });

  it("keeps the first case as a warning while the second is missing", () => {
    expect(last(["x^2-x-6=0", "x=3"]).status).toBe("warn");
  });
});

describe("notes", () => {
  it("are short, plain and never give the right line away", () => {
    const work = [
      ["2x+3=7", "2x=10"], ["(x+3)^2", "x^2+9"], ["x^2=9", "x=3"], ["-2x<6", "x<-3"], ["\\int x^2dx", "x^3+C"], ["hello there world"],
      ["x+y=5", "x-y=1"], ["\\frac{d}{dx}x^3", "3x^3"], ["1/2x", "2x"], ["x=2+3", "x=6"], ["\\sqrt{x+2}=x", "x+2=x^2"], ["x>3", "x>5"],
    ];
    for (const w of work) {
      for (const { note } of checkWork(w)) {
        expect(note).not.toMatch(/[!\u2014]/);
        expect(note.split(/\s+/).length).toBeLessThanOrEqual(21);
      }
    }
    expect(last(["(x+3)^2", "x^2+9"]).note).not.toMatch(/6x/);
  });

  it("the witness really is a counterexample", () => {
    const w = last(["(x+3)^2", "x^2+9"]).witness!;
    expect(w.left).toBeCloseTo((w.vars.x + 3) ** 2);
    expect(w.right).toBeCloseTo(w.vars.x ** 2 + 9);
  });

  it("is deterministic", () => {
    const w = ["ax+b=c", "x=\\frac{c+b}{a}"];
    expect(checkWork(w)).toEqual(checkWork(w));
  });
});

// ---- random valid working ------------------------------------------------------------------------

type T = ["n", number] | ["v", string] | ["+" | "*" | "/" | "^", T, T];
const tex = (t: T): string => {
  if (t[0] === "n") return t[1] < 0 ? `(${t[1]})` : String(t[1]);
  if (t[0] === "v") return t[1];
  const [a, b] = [tex(t[1]), tex(t[2])];
  if (t[0] === "+") return `(${a}+${b})`;
  if (t[0] === "*") return `${a}\\cdot ${b}`;
  if (t[0] === "/") return `\\frac{${a}}{${b}}`;
  return `(${a})^{${b}}`;
};

function rng(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return (s >>> 8) % n;
  };
}

function gen(r: (n: number) => number, depth: number, vars: string[]): T {
  if (depth === 0 || r(5) === 0) return r(2) ? ["v", vars[r(vars.length)]] : ["n", r(12) - 3];
  switch (r(6)) {
    case 0: case 1: return ["+", gen(r, depth - 1, vars), gen(r, depth - 1, vars)];
    case 2: case 3: return ["*", gen(r, depth - 1, vars), gen(r, depth - 1, vars)];
    case 4: return ["/", gen(r, depth - 1, vars), ["+", ["v", vars[0]], ["n", r(5) + 1]]];
    default: return ["^", gen(r, depth - 1, vars), ["n", 2]];
  }
}

/** Applies true identities at random places. */
function rewrite(t: T, r: (n: number) => number): T {
  if (t[0] !== "n" && t[0] !== "v" && r(3)) {
    const a = rewrite(t[1], r);
    const b = t[0] === "^" ? t[2] : rewrite(t[2], r);
    t = [t[0], a, b];
  }
  switch (t[0]) {
    case "+": return r(2) ? ["+", t[2], t[1]] : t;
    case "*":
      if (t[2][0] === "+") return ["+", ["*", t[1], t[2][1]], ["*", t[1], t[2][2]]];
      return ["*", t[2], t[1]];
    case "/":
      if (t[1][0] === "+") return ["+", ["/", t[1][1], t[2]], ["/", t[1][2], t[2]]];
      return ["/", ["*", ["n", 3], t[1]], ["*", ["n", 3], t[2]]];
    case "^": {
      const b = t[1];
      if (b[0] === "+") return ["+", ["+", ["^", b[1], ["n", 2]], ["*", ["n", 2], ["*", b[1], b[2]]]], ["^", b[2], ["n", 2]]];
      return ["*", b, b];
    }
    case "n": return r(3) ? t : ["+", ["n", t[1] - 2], ["n", 2]];
    default: return r(4) ? t : ["*", ["n", 1], t];
  }
}

describe("random valid working is never called wrong", () => {
  it("expressions", () => {
    for (let s = 1; s <= 400; s++) {
      const r = rng(s * 7919);
      const vars = [["x"], ["x", "y"], ["a", "b", "c"]][s % 3];
      const t = gen(r, 3, vars);
      const u = rewrite(t, r);
      const lines = [tex(t), tex(u), tex(rewrite(u, r))];
      const got = checkWork(lines);
      expect(got.map((g) => g.status), lines.join("  |  ")).not.toContain("wrong");
      expect(got.map((g) => g.status), lines.join("  |  ")).not.toContain("warn");
    }
  });

  it("equations", () => {
    for (let s = 1; s <= 250; s++) {
      const r = rng(s * 104729);
      const vars = [["x"], ["x"], ["x", "y"]][s % 3];
      const [l, m] = [gen(r, 2, vars), gen(r, 2, vars)];
      // With no letters it is a claim about numbers, and may simply be false.
      if (!/[xy]/.test(tex(l) + tex(m))) continue;
      const extra = gen(r, 1, vars);
      const k: T = ["n", r(5) + 2];
      const steps: [T, T][] = [[l, m], [["+", l, extra], ["+", m, extra]], [["*", k, l], ["*", k, m]], [m, l], [rewrite(l, r), rewrite(m, r)]];
      for (const [a, b] of steps.slice(1)) {
        const lines = [`${tex(l)}=${tex(m)}`, `${tex(a)}=${tex(b)}`];
        const got = checkWork(lines);
        expect(got.map((g) => g.status), lines.join("  |  ")).not.toContain("wrong");
      }
    }
  });

  it("solving linear equations and inequalities", () => {
    for (let s = 1; s <= 150; s++) {
      const r = rng(s * 1299709);
      const a = r(9) + 1;
      const b = r(19) - 9;
      const c = r(19) - 9;
      const sign = (n: number) => (n < 0 ? `${n}` : `+${n}`);
      const eq = checkWork([`${a}x${sign(b)}=${c}`, `${a}x=${c - b}`, `x=\\frac{${c - b}}{${a}}`, `x=${((c - b) / a).toFixed(2)}`]);
      expect(eq.map((g) => g.status)).toEqual(["start", "ok", "ok", "ok"]);
      const bad = checkWork([`${a}x${sign(b)}=${c}`, `${a}x=${c - b + 1 + r(5)}`]);
      expect(bad[1].status).toBe("wrong");
      const ineq = checkWork([`-${a}x${sign(b)}<${c}`, `-${a}x<${c - b}`, `x>\\frac{${b - c}}{${a}}`]);
      expect(ineq.map((g) => g.status)).toEqual(["start", "ok", "ok"]);
      const flip = checkWork([`-${a}x<${c - b}`, `x<\\frac{${b - c}}{${a}}`]);
      expect(flip[1].kind).toBe("inequality-flip");
    }
  });

  it("factorised quadratics", () => {
    for (let s = 1; s <= 100; s++) {
      const r = rng(s * 15485863);
      const [p, q] = [r(19) - 9, r(19) - 9];
      const f = (n: number) => (n < 0 ? `(x+${-n})` : `(x-${n})`);
      const got = checkWork([`x^2+(${-p - q})x+(${p * q})=0`, `${f(p)}${f(q)}=0`, p === q ? `x=${p}` : `x=${p} or x=${q}`]);
      expect(got.map((g) => g.status), `${p} ${q}`).toEqual(["start", "ok", "ok"]);
    }
  });
});

describe("hostile input", () => {
  const cases: Record<string, string[]> = {
    "deep brackets": ["(".repeat(900), `${"(".repeat(400)}x${")".repeat(400)}`],
    "deep fractions": ["\\frac{1}{".repeat(100) + "x" + "}".repeat(100)],
    "long sums": [Array(240).fill("x").join("+"), Array(239).fill("x").join("+")],
    "stacked powers": ["9^{9^{9^{9^{9}}}}", "x^{x^{x^{x^x}}}", "x^{x^{x^{x^{x^2}}}}"],
    "nested derivatives": ["\\frac{d}{dx}(".repeat(20) + "\\sin(x)e^x\\ln x" + ")".repeat(20), "x"],
    "nested integrals": ["\\int_0^1 ".repeat(5) + "xyzuv\\,dx\\,dy\\,dz\\,du\\,dv", "1"],
    "inner integrals": ["\\int_0^1(".repeat(6) + "\\sin(xt)" + ")dx".repeat(6), "1"],
    "many letters": ["abcdefgh=1", "ab+cd+gh=2", "a=b+c+d+f+g+h+k"],
    "very long line": ["x".repeat(1_000_000), "x+".repeat(400) + "x"],
    "backslashes": ["\\".repeat(1000), "\\frac".repeat(180), "{".repeat(1000), "|".repeat(999), "-".repeat(999) + "x"],
    "arrows": ["\\implies".repeat(120), "=>".repeat(400), "x=1=>".repeat(150)],
    "object keys": ["\\constructor", "\\__proto__", "x_{constructor}=1", "\\toString x", "\\mathrm{constructor}=2"],
    "many heavy lines": Array(200).fill("\\sin(x^3)+\\cos(xy)-\\sqrt{x^2+y^2+1}=\\frac{x}{y+z}+ab"),
    "root soup": Array(60).fill(0).map((_, k) => `\\sin(${k + 1}x)\\cos(${k + 2}x)=\\frac{x}{${k + 3}}`),
  };
  for (const [label, lines] of Object.entries(cases)) {
    it(label, () => {
      const t = performance.now();
      const r = checkWork(lines);
      expect(r).toHaveLength(lines.length);
      expect(performance.now() - t).toBeLessThan(4000);
    });
  }

  it("copes with values that are not strings", () => {
    expect(() => checkWork([undefined, 3, null] as unknown as string[])).not.toThrow();
    expect(parseMath(undefined as unknown as string).ok).toBe(false);
  });

  it("never throws on random symbols", () => {
    const bits = ["x", "2", "+", "-", "=", "<", "(", ")", "{", "}", "^", "_", "\\frac", "\\sqrt", "\\int", "d", "/", "|", "\\sin", ",", "or", "!", "'", "\\pm", "[", "]", "\\log", "1.5", "\\left", "\\circ"];
    const r = rng(99);
    for (let k = 0; k < 1500; k++) {
      const make = () => Array.from({ length: r(12) + 1 }, () => bits[r(bits.length)]).join(r(2) ? "" : " ");
      expect(() => checkWork([make(), make()])).not.toThrow();
    }
  });
});
