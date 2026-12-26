import { describe, expect, it } from "vitest";
import { mathify, parseMath, segmentMath, texToSpeech } from "@/lib/math";
import { Budget, Evaluator } from "@/lib/math/evaluate";

const at = (src: string, vars: Record<string, number> = {}) => {
  const p = parseMath(src);
  if (!p.ok) throw new Error(p.reason);
  const env = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, { v, e: 0 }]));
  return new Evaluator(new Budget()).run(p.expr, env).v;
};

describe("parseMath", () => {
  it.each<[string, number, Record<string, number>?]>([
    ["\\frac12", 0.5],
    ["\\frac{1}{2}x", 2, { x: 4 }],
    ["2x^2+3", 21, { x: 3 }],
    ["2x^2 + 3", 21, { x: 3 }],
    ["-x^2", -9, { x: 3 }],
    ["{x}^23", 27, { x: 3 }],
    ["\\sqrt2 x", Math.SQRT2 * 3, { x: 3 }],
    ["\\sqrt[3]{27}", 3],
    ["\\sqrt{x+1}", 2, { x: 3 }],
    ["(a+b)/c", 2.5, { a: 2, b: 3, c: 2 }],
    ["\\left|x-5\\right|", 2, { x: 3 }],
    ["|x||y|", 6, { x: -2, y: 3 }],
    ["2|x|", 4, { x: -2 }],
    ["\\sin^2 x", Math.sin(1) ** 2, { x: 1 }],
    ["\\sin^{-1}x", Math.asin(0.5), { x: 0.5 }],
    ["\\sin 2x\\cos x", Math.sin(2) * Math.cos(1), { x: 1 }],
    ["2sinx", 2 * Math.sin(1), { x: 1 }],
    ["2pir", 2 * Math.PI * 3, { r: 3 }],
    ["\\log_{2}8", 3],
    ["\\log_28", 3],
    ["\\log 100", 2],
    ["\\ln e", 1],
    ["\\exp(0)", 1],
    ["e^{-t}", Math.exp(-2), { t: 2 }],
    ["\\exponentialE^{x}", Math.E, { x: 1 }],
    ["x_1+x_{12}", 5, { x_1: 2, x_12: 3 }],
    ["v_{max}^2", 9, { v_max: 3 }],
    ["3\\cdot4\\div2", 6],
    ["3\\times-2", -6],
    ["5!", 120],
    ["50\\%", 0.5],
    ["1,000+1", 1001],
    ["1.5\\times10^{3}", 1500],
    ["\\mathrm{vol}+1", 3, { vol: 2 }],
    ["\\left(2+3\\right)\\,4", 20],
    ["30^\\circ", Math.PI / 6],
    ["x\u00b2 \u2212 1", 8, { x: 3 }],
    ["$x+1$", 4, { x: 3 }],
    ["\\int_0^2 x\\,dx", 2],
    ["\\int_0^1\\frac{1}{1+x^2}dx", Math.PI / 4],
  ])("%s", (src, want, vars) => {
    expect(at(src, vars)).toBeCloseTo(want, 9);
  });

  it.each([
    ["x=2", ["="]], ["1<x\\le 3", ["<", "<="]], ["a=b=c", ["=", "="]], ["x \\geq 2", [">="]], ["x \\ne 2", ["!="]], ["x >= 2", [">="]],
  ])("reads the relations in %s", (src, ops) => {
    const p = parseMath(src);
    expect(p.ok && p.relation?.ops).toEqual(ops);
  });

  it("reads solution lists", () => {
    for (const s of ["x=2 or x=-3", "x=2, x=-3", "x=2, -3", "x=2\\text{ or }x=-3"]) {
      const p = parseMath(s);
      expect(p.ok && p.alternatives?.length, s).toBe(2);
      expect(p.ok && p.joiner, s).toBe("or");
    }
  });

  it("notices a leading equals sign and ambiguity", () => {
    expect(parseMath("= x+1")).toMatchObject({ ok: true, continues: "=" });
    expect(parseMath("1/2x")).toMatchObject({ ok: true, ambiguous: true });
    expect(parseMath("\\frac{1}{2}x")).not.toHaveProperty("ambiguous");
  });

  it.each([
    "", "   ", "x+", "(x", "x)", "\\frac{1}{\\placeholder{}}", "\\placeholder{}", "\\sum_{k=1}^n k", "\\lim_{x\\to0}x", "hello there world",
    "3\\text{ cm}", "\\begin{matrix}1\\end{matrix}", "(1,2)", "\\int x", "x\\in\\{1\\}", "\\infty", "f(x+h)", "1 2", "x =", "@", "()",
  ])("refuses %j with a reason", (src) => {
    const p = parseMath(src);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.reason.length).toBeGreaterThan(5);
  });
});

describe("segmentMath", () => {
  const T = (value: string) => ({ type: "text", value });
  const M = (value: string) => ({ type: "math", value });
  const D = (value: string) => ({ type: "display", value });
  it.each([
    ["plain words", [T("plain words")]],
    ["", []],
    ["so $x^2$ is big", [T("so "), M("x^2"), T(" is big")]],
    ["$a$$b$", [M("a"), M("b")]],
    ["$$x=1$$", [D("x=1")]],
    ["see \\(x\\) and \\[y\\]", [T("see "), M("x"), T(" and "), D("y")]],
    ["costs $5 and $6", [T("costs $5 and $6")]],
    ["$5-$6 each", [T("$5-$6 each")]],
    ["pay $5 for the $ sign", [T("pay $5 for the $ sign")]],
    ["it is \\$5 and $x$", [T("it is $5 and "), M("x")]],
    ["$5x$ is five x", [M("5x"), T(" is five x")]],
    ["$20 buys $n$ apples", [T("$20 buys "), M("n"), T(" apples")]],
    ["half done $x^2 +", [T("half done $x^2 +")]],
    ["half done $$x^2 +", [T("half done $$x^2 +")]],
    ["half done \\(x", [T("half done \\(x")]],
    ["ends in $", [T("ends in $")]],
    ["$x$ then $", [M("x"), T(" then $")]],
  ])("%j", (src, want) => {
    expect(segmentMath(src)).toEqual(want);
  });

  it("stays quick on long runs of dollar signs", () => {
    const t = performance.now();
    for (const s of ["$ a".repeat(50_000), "$a ".repeat(50_000), "\\(".repeat(50_000), "$$ ".repeat(50_001), "\\$".repeat(50_000)]) segmentMath(s);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe("mathify", () => {
  it.each([
    ["x squared plus two x equals five", "$x^2 + 2x = 5$"],
    ["So x squared plus two x equals five, right?", "So $x^2 + 2x = 5$, right?"],
    ["the integral of x squared d x", "the $\\int x^2 \\, dx$"],
    ["the integral of x squared dx is", "the $\\int x^2 \\, dx$ is"],
    ["integral from zero to one of x d x", "$\\int_{0}^{1} x \\, dx$"],
    ["d y d x", "$\\frac{dy}{dx}$"],
    ["dy dx equals two x", "$\\frac{dy}{dx} = 2x$"],
    ["d by d x of x cubed", "$\\frac{d}{dx} x^3$"],
    ["it's the square root of two.", "it's the $\\sqrt{2}$."],
    ["e to the minus t", "$e^{-t}$"],
    ["sine of theta", "$\\sin \\theta$"],
    ["one over n goes to zero", "$\\frac{1}{n}$ goes to zero"],
    ["a squared plus b squared equals c squared", "$a^2 + b^2 = c^2$"],
    ["f equals m a", "$f = ma$"],
    ["x is less than or equal to five", "$x \\le 5$"],
    ["x to the power of four", "$x^4$"],
    ["x to the fifth", "$x^5$"],
    ["x plus one all over two", "$\\frac{x + 1}{2}$"],
    ["x equals three point one four", "$x = 3.14$"],
    ["x equals twenty five", "$x = 25$"],
    ["two plus two equals four", "$2 + 2 = 4$"],
    ["we know $x^2$ and y squared", "we know $x^2$ and $y^2$"],
    ["it cost $5 and x plus one", "it cost $5 and $x + 1$"],
  ])("%s", (src, want) => {
    expect(mathify(src)).toBe(want);
  });

  it.each([
    "I plus my friend", "one of them", "a times when we met", "three times a day", "one over there", "I got an a plus on it",
    "move x to the y axis", "vitamin c plus d", "one plus one more", "two x boxes", "I have two or three over here", "she went over the top",
    "plan b is less than ideal", "the two of us", "ten to the two of us", "a squared off area", "the sign of the times", "log on to the site",
    "a tan of course", "it equals out", "x marks the spot", "he is five over par", "plus I like it", "the power of one", "minus the first part",
    "e to the left", "cost $5 and $6", "at least one times", "in the first one times were hard", "the derivative tells you the slope",
    "cells divide, and one becomes two", "I squared my shoulders", "the integral part of a team",
  ])("leaves %j alone", (src) => {
    expect(mathify(src)).toBe(src);
  });

  it("is quick on long and repetitive transcripts", () => {
    const t = performance.now();
    for (const s of ["square root of ", "x plus ", "the integral of ", "sine of sine of ", "minus ", "one over ", "two x "]) mathify(s.repeat(1200));
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe("texToSpeech", () => {
  it.each([
    ["What is $x^2$?", "What is x squared?"],
    ["$x^3+1$", "x cubed plus 1"],
    ["$x^{-1}$", "x to the power of minus 1"],
    ["$\\frac{1}{2}$", "1 over 2"],
    ["$\\frac{x+1}{2}=3$", "x plus 1, all over 2 equals 3"],
    ["$\\sqrt{2}$ and $\\sqrt[3]{x}$", "the square root of 2 and the cube root of x"],
    ["$\\sin^2\\theta$", "sine squared of theta"],
    ["$\\sin^{-1}x$", "inverse sine of x"],
    ["$\\frac{dy}{dx}$", "d y by d x"],
    ["$\\int_0^1 x\\,dx$", "the integral from 0 to 1 of x d x"],
    ["$x_1 \\le 4$", "x sub 1 is less than or equal to 4"],
    ["$\\log_2 x$", "log base 2 of x"],
    ["$30^\\circ$", "30 degrees"],
    ["It costs $5 today", "It costs $5 today"],
    ["$5\\text{ m}$", "5 m"],
  ])("%s", (src, want) => {
    expect(texToSpeech(src)).toBe(want);
  });

  it("survives nonsense", () => {
    for (const s of ["${{{{$", `$${"{".repeat(1500)}$`, "$\\frac$", "$^$", `$${"\\frac".repeat(300)}$`, "$\\constructor$"]) expect(() => texToSpeech(s)).not.toThrow();
  });
});
