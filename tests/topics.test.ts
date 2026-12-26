import katex from "katex";
import { describe, expect, it } from "vitest";
import { findTopic, STRETCH, topicBySlug, TOPICS } from "@/content/topics";
import type { Topic, Voices } from "@/content/topics/types";
import { coverage, findMisconceptions } from "@/lib/coverage";

const each = TOPICS.map((t) => [t.slug, t] as const);

function questions(t: Topic): [string, string][] {
  const from = (where: string, x: Voices): [string, string][] => (["kid", "teen", "adult"] as const).map((k) => [`${t.slug}/${where}/${k}`, x[k]]);
  return [
    ...from("hook", t.hook),
    ...from("stretch", STRETCH[t.slug]),
    ...t.keyPoints.flatMap((k) => from(k.id, k.ask)),
    ...t.misconceptions.flatMap((m) => from(m.id, m.ask)),
  ];
}

function checkMath(where: string, text: string) {
  const parts = text.split("$");
  expect(parts.length % 2, `unbalanced $ in ${where}: ${text}`).toBe(1);
  parts.forEach((tex, i) => {
    if (i % 2) expect(() => katex.renderToString(tex, { throwOnError: true, strict: "error" }), `${where}: ${tex}`).not.toThrow();
  });
}

describe("topic library", () => {
  it("has 36 topics with the agreed spread and unique slugs", () => {
    const count = Object.fromEntries([...new Set(TOPICS.map((t) => t.subject))].map((s) => [s, TOPICS.filter((t) => t.subject === s).length]));
    expect(count).toEqual({ math: 10, statistics: 4, physics: 7, chemistry: 4, biology: 4, computing: 4, engineering: 3 });
    expect(new Set(TOPICS.map((t) => t.slug)).size).toBe(36);
    expect(Object.keys(STRETCH).sort()).toEqual(TOPICS.map((t) => t.slug).sort());
    expect(TOPICS.filter((t) => t.work).length).toBeGreaterThanOrEqual(8);
  });

  it("no two topics share a name", () => {
    const owner = new Map<string, string>();
    for (const t of TOPICS)
      for (const a of new Set([t.title.toLowerCase(), ...t.aliases])) {
        expect(owner.get(a), a).toBeUndefined();
        owner.set(a, t.slug);
      }
  });

  it.each(each)("%s: shape, ids and lowercase matchers", (_, t) => {
    expect(t.keyPoints.length).toBeGreaterThanOrEqual(4);
    expect(t.keyPoints.length).toBeLessThanOrEqual(6);
    expect(t.misconceptions.length).toBeGreaterThanOrEqual(1);
    expect(t.misconceptions.length).toBeLessThanOrEqual(3);
    const ids = [...t.keyPoints, ...t.misconceptions].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      // "Not covered yet: <label>" has to stay within ten words.
      expect(id.split("-").length, id).toBeLessThanOrEqual(7);
    }
    for (const s of [...t.aliases, ...t.keyPoints.flatMap((k) => k.keywords.flat())]) {
      expect(s).toBe(s.toLowerCase().trim());
      expect(s).not.toBe("");
    }
  });

  it.each(each)("%s: every question is short, single and clean", (_, t) => {
    const all = questions(t);
    expect(new Set(all.map(([, q]) => q)).size).toBe(all.length);
    for (const [where, q] of all) {
      expect(q.match(/\?/g)?.length, `${where}: ${q}`).toBe(1);
      expect(q.endsWith("?"), `${where}: ${q}`).toBe(true);
      expect(q.split(/\s+/).length, `${where}: ${q}`).toBeLessThan(25);
      expect(q, where).not.toMatch(/give me an example|example of/i);
      checkMath(where, q);
    }
  });

  it.each(each)("%s: maths renders", (_, t) => {
    for (const k of t.keyPoints) checkMath(k.id, k.point);
    for (const m of t.misconceptions) for (const s of [m.wrong, m.right]) checkMath(m.id, s);
    for (const line of t.work ?? []) checkMath("work", `$${line}$`);
  });

  it.each(each)("%s: patterns compile, catch the wrong idea and spare the right one", (_, t) => {
    const truths = [...t.keyPoints.map((k) => k.point), ...t.misconceptions.map((m) => m.right)];
    for (const m of t.misconceptions) {
      for (const d of m.detect) expect(() => new RegExp(d, "i")).not.toThrow();
      expect(findMisconceptions(t, m.wrong), m.wrong).toContain(m.id);
    }
    for (const s of truths) expect(findMisconceptions(t, s), s).toEqual([]);
  });

  it.each(each)("%s: stating a key point covers it", (_, t) => {
    const unmatched = t.keyPoints.filter((k) => !coverage(t, k.point).covered.includes(k.id)).map((k) => `${k.id}: ${k.point}`);
    expect(unmatched).toEqual([]);
  });
});

describe("findTopic", () => {
  it.each(each)("%s: found by title, slug and every alias", (slug, t) => {
    for (const name of [t.title, t.slug.replace(/-/g, " "), ...t.aliases]) expect(findTopic(name)?.slug, name).toBe(slug);
  });

  it.each([
    ["Derivatives!", "derivatives"],
    ["the chain rule in calculus", "chain-rule"],
    ["Big-O", "big-o"],
    ["Newton’s 3rd law: action and reaction", "newtons-third-law"],
    ["Le Châtelier's principle", "chemical-equilibrium"],
    ["The p-value is what you get when you assume nothing is going on", "p-values"],
    ["Backpropagation uses the chain rule to get gradients", "backpropagation"],
    ["So recursion is when a function calls itself", "recursion"],
  ])("%s", (text, slug) => expect(findTopic(text)?.slug).toBe(slug));

  it.each([
    [""],
    ["Volcanoes"],
    ["World War 2"],
    ["My speed limit was 50 and I had to stop"],
    ["Trust is an integral part of any friendship"],
    ["He threw another log on the fire"],
    ["Hash browns are made of potato"],
    ["In Linux, sudo gives you root privileges so you can install software."],
    ["Work gives me a lot of stress and I strain my back"],
    ["Plants use sunlight to make their own food every day."],
    ["My day was long and I went to the shop and then I talked to my mate who said something about entropy"],
  ])("unsure about: %s", (text) => expect(findTopic(text)).toBeNull());

  it("looks up slugs", () => {
    expect(topicBySlug("recursion")?.title).toBe("Recursion");
    expect(topicBySlug("nope")).toBeNull();
  });
});
