import { phrasePositions, phraseTokens, textTokens } from "@/lib/coverage";
import { BIOLOGY } from "./biology";
import { CHEMISTRY } from "./chemistry";
import { COMPUTING } from "./computing";
import { ENGINEERING } from "./engineering";
import { MATH } from "./math";
import { PHYSICS } from "./physics";
import { STATISTICS } from "./statistics";
import type { Topic } from "./types";

export { STRETCH } from "./stretch";
export type * from "./types";

export const TOPICS: Topic[] = [...MATH, ...STATISTICS, ...PHYSICS, ...CHEMISTRY, ...BIOLOGY, ...COMPUTING, ...ENGINEERING];

const bySlug = new Map(TOPICS.map((t) => [t.slug, t]));

export function topicBySlug(slug: string): Topic | null {
  return bySlug.get(slug) ?? null;
}

/** Everyday words too: these count only when they are the whole topic label, not when they turn up in a sentence. */
const AMBIGUOUS = new Set([
  "limit", "limits", "log", "logs", "vector", "vectors", "integration", "eigen", "relativity", "induction", "buffer", "buffers",
  "gibbs", "mole", "moles", "darwin", "adaptation", "recursive", "stress", "strain", "leverage", "volts", "pid", "feedback loop", "base case",
]);

const key = (text: string) => phraseTokens(text).join(" ");

const NAMES = TOPICS.map((topic) => {
  const names = [topic.title, topic.slug.replace(/-/g, " "), ...topic.aliases];
  return {
    topic,
    exact: new Set(names.map(key)),
    phrases: [...new Set(names.filter((n) => !AMBIGUOUS.has(n.toLowerCase())).map(key))].map((k) => k.split(" ")),
  };
});

/** The library topic a title is the name of, not merely related to. */
export function namedTopic(title: string): Topic | null {
  const label = key(title);
  return (label && NAMES.find((n) => n.exact.has(label))?.topic) || null;
}

/** Longer texts must name the topic this early, or name it twice, to count as being about it. */
const EARLY_WORDS = 12;
const LABEL_WORDS = 8;

/** The topic a label or an explanation is about, or null when it isn't clear. */
export function findTopic(text: string): Topic | null {
  const words = tokensOf(text);
  if (!words.length) return null;
  const label = words.join(" ");
  const exact = NAMES.find((n) => n.exact.has(label));
  if (exact) return exact.topic;

  const hits = NAMES.flatMap(({ topic, phrases }) => {
    const at = new Set(phrases.flatMap((p) => phrasePositions(words, p)));
    if (!at.size) return [];
    const first = Math.min(...at);
    return words.length <= LABEL_WORDS || first < EARLY_WORDS || at.size > 1 ? [{ topic, first, count: at.size }] : [];
  });
  if (!hits.length) return null;
  const earliest = Math.min(...hits.map((h) => h.first));
  const score = (h: (typeof hits)[number]) => Math.min(h.count, 4) + (h.first === earliest ? 2 : 0);
  const [best, next] = hits.sort((a, b) => score(b) - score(a));
  return next && score(next) === score(best) ? null : best.topic;
}

function tokensOf(text: string): string[] {
  // "integral" is also an ordinary adjective ("an integral part of").
  return textTokens(text.slice(0, 4000).replace(/\bintegral (part|role|component|member)\b/gi, "$1"));
}

/** Library topics a long text talks about, most often named first. */
export function mentionedTopics(text: string): { topic: Topic; count: number }[] {
  const words = textTokens(text);
  const at = new Map<string, number[]>();
  words.forEach((w, i) => (at.get(w)?.push(i) ?? at.set(w, [i])));
  return NAMES.flatMap(({ topic, phrases }) => {
    const hits = new Set(phrases.flatMap(([first, ...rest]) => (at.get(first) ?? []).filter((i) => rest.every((w, k) => words[i + k + 1] === w))));
    return hits.size ? [{ topic, count: hits.size }] : [];
  }).sort((a, b) => b.count - a.count);
}
