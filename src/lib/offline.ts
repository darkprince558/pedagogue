import { findTopic, STRETCH } from "@/content/topics";
import type { Topic, Voices } from "@/content/topics/types";
import { findMisconceptions, label, pointsMade, squash, tidy } from "./coverage";
import type { AgeTier, ListenerProfile } from "./listener-profile";
import { heuristicJargon, words } from "./metrics";
import { profileOf, targetGrade, type Persona } from "./persona";

/** Rule-based listener for when no model is configured. Same wire format as the LLM: a JSON header line, then one question. */

type Message = { role: string; content: string };
type Reply = { u: number; g: string; q: string };
/** A possible question and its gap note. */
type Candidate = { q: string; g: string };

const VOICE: Record<AgeTier, keyof Voices> = { six: "kid", middle: "kid", high: "teen", adult: "adult" };

type Phrases = {
  jargon: (term: string) => string;
  why: (claim: string) => string;
  deep: (claim: string) => string;
  examples: string[];
  /** Coming back to a key point they were asked about and still haven't made. */
  revisit: ((label: string) => string)[];
  /** In quiz mode: playing an idea back for them to confirm or correct. */
  playback: (idea: string) => string;
  /** When there is nothing left to cover. */
  wrapUp: string[];
};

/** Phrasing by age tier (delivery). Which kind of question is asked comes from expertise (content). */
const KID_REVISIT = [(l: string) => `I still don't get ${l}. Can you say it a different way?`, (l: string) => `Can we go back to ${l}?`];
const KID_WRAP_UP = [
  "What bit was the hardest for you to learn?",
  "If you told my little cousin, what would you say first?",
  "What do people always get wrong about it?",
  "What's the coolest thing you can do with it?",
];
const PHRASES: Record<AgeTier, Phrases> = {
  six: {
    jargon: (t) => `What's "${t}"?`,
    why: (c) => `You said ${c}. Why?`,
    deep: (c) => `But how do you know ${c}?`,
    examples: ["Can you show me with a toy or something?", "What would it look like if I drew it?", "Does that happen at my house too?"],
    revisit: KID_REVISIT,
    playback: (i) => `So ${i}, is that right?`,
    wrapUp: KID_WRAP_UP,
  },
  middle: {
    jargon: (t) => `What does "${t}" mean?`,
    why: (c) => `You said ${c}. But why?`,
    deep: (c) => `How do we know ${c}, and what if it was different?`,
    examples: ["When would I ever see that happen?", "What would I notice if I tried it myself?", "What's it a bit like, that I'd already know?"],
    revisit: KID_REVISIT,
    playback: (i) => `So ${i}, is that right?`,
    wrapUp: KID_WRAP_UP,
  },
  high: {
    jargon: (t) => `Wait, what's "${t}"?`,
    why: (c) => `Okay, but why is it that ${c}?`,
    deep: (c) => `How do we actually know ${c}, and is there a case where it breaks?`,
    examples: ["What does that look like with actual numbers or a real situation?", "Where would I run into this outside class?", "What would happen if you left that part out?"],
    revisit: [(l) => `Can we go back to ${l}?`, (l) => `I'm still fuzzy on ${l}. How else could you put it?`],
    playback: (i) => `Let me check: ${i}. Did I get that right?`,
    wrapUp: [
      "Which part tripped you up when you first learned this?",
      "If you had one line on a cheat sheet for this, what would it say?",
      "What's the mistake everyone makes with this in an exam?",
      "Where would this stop working?",
    ],
  },
  adult: {
    jargon: (t) => `You lost me at "${t}". What does that mean?`,
    why: (c) => `Why is it that ${c}?`,
    deep: (c) => `What's the evidence that ${c}, and where does it break down?`,
    examples: ["What would that look like in a situation I might actually be in?", "What could I compare that to from everyday life?", "What would go differently if that weren't the case?"],
    revisit: [(l) => `Could we return to ${l}?`, (l) => `I still can't picture ${l}. How else might you put it?`],
    playback: (i) => `Let me play that back: ${i}. Have I got it right?`,
    wrapUp: [
      "Which part took you longest to understand yourself?",
      "If I remember only one sentence of this, which should it be?",
      "What do people most often get wrong about this?",
      "What would you study next to go deeper?",
    ],
  },
};

const NAMED = /^(Newton|Bayes|Taylor|Maclaurin|Young|Gibbs|Lenz|Faraday|Darwin|Le Ch)/;
const lowerFirst = (s: string) => (/^(A |[A-Z][a-z])/.test(s) && !NAMED.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export function offlineListenerText(p: Persona, messages: Message[]): string {
  const history = messages.map((m) => ({ ...m, content: tidy(m.content) }));
  const said = history.filter((m) => m.role === "user").map((m) => m.content);
  const last = history[history.length - 1]?.content ?? "";
  const askedText = squash(history.filter((m) => m.role !== "user").map((m) => m.content).join("\n"));
  const asked = (q: string) => askedText.includes(squash(q));
  const jargon = heuristicJargon(last, targetGrade(p));

  const topic = findTopic(p.topic) ?? firstTopic(said);
  const ctx: Context = { p, history, profile: profileOf(p), said, last, jargon, asked, lastAsked: squash(history.findLast((m) => m.role !== "user")?.content ?? "") };
  // The topic's own name isn't jargon: it's what they came to explain.
  const j = topic ? jargon.filter((w) => findTopic(w) !== topic) : jargon;
  const { u, g, q } = topic ? topicReply(topic, ctx) : genericReply(ctx);
  return `${JSON.stringify({ u, j: j.slice(0, 4), g })}\n${q}`;
}

type Context = {
  p: Persona;
  history: Message[];
  profile: ListenerProfile;
  said: string[];
  last: string;
  jargon: string[];
  asked: (q: string) => boolean;
  lastAsked: string;
};

/** The first turn that is clearly about a topic decides, so a later aside can't switch it. */
function firstTopic(turns: string[]): Topic | null {
  for (const t of turns) {
    const topic = findTopic(t);
    if (topic) return topic;
  }
  return null;
}

/** First question not asked yet. The last resort carries the turn number, so it can't repeat either. */
function fresh(candidates: Candidate[], ctx: Context): Candidate {
  return candidates.find((c) => !ctx.asked(c.q)) ?? { q: `Let's go once more, round ${ctx.said.length}. How would you explain it from the top?`, g: "" };
}

const AGREES = /^\W*(yes|yep|yeah|yup|correct|exactly|right|that's right|sure|true|you got it|perfect)\b/i;

function topicReply(topic: Topic, ctx: Context): Reply {
  const { profile, said, last, asked } = ctx;
  const voice = VOICE[profile.ageTier];
  const phrase = PHRASES[profile.ageTier];
  const made = pointsMade(topic, ctx.history);
  const everBelieved = findMisconceptions(topic, said.join("\n"));
  const latest = findMisconceptions(topic, last);
  // The same question in another voice still counts as asked, in case the listener changed mid-session.
  const wasAsked = (ask: Voices) => asked(ask.kid) || asked(ask.teen) || asked(ask.adult);
  const quiz = ctx.p.mode === "quiz";
  const idea = (s: string) => phrase.playback(lowerFirst(s.replace(/\.$/, "")));

  // In quiz mode the listener says wrong things on purpose; agreeing with one is a miss.
  const fooledBy = quiz && AGREES.test(last) ? topic.misconceptions.filter((m) => ctx.lastAsked.includes(squash(idea(m.wrong)))).map((m) => m.id) : [];
  const wrongNow = new Set([...latest, ...fooledBy]);
  const believed = [...wrongNow, ...everBelieved.filter((id) => !wrongNow.has(id))];

  const candidates: Candidate[] = [];
  for (const id of believed) {
    const m = topic.misconceptions.find((x) => x.id === id);
    if (m && !wasAsked(m.ask)) candidates.push({ q: m.ask[voice], g: `Worth a second look: ${label(id)}` });
  }

  if (quiz) {
    const right = topic.keyPoints.filter((k) => made.has(k.id)).map((k) => k.point);
    const wrong = topic.misconceptions.filter((m) => !everBelieved.includes(m.id)).map((m) => m.wrong);
    // Alternate, so they can't just say yes every time.
    const order = said.length % 2 ? [...right.slice(0, 1), ...wrong, ...right.slice(1)] : [...wrong, ...right];
    for (const s of order) candidates.push({ q: idea(s), g: "Check that playback carefully" });
  }

  const missing = topic.keyPoints.filter((k) => !made.has(k.id));
  const note = (id: string) => `Not covered yet: ${label(id)}`;
  for (const k of missing) if (!wasAsked(k.ask)) candidates.push({ q: k.ask[voice], g: note(k.id) });
  // Asked twice and still stuck: change the subject for a moment before trying a third time.
  const [again, ...later] = phrase.revisit;
  for (const k of missing) candidates.push({ q: again(label(k.id)), g: note(k.id) });
  const stretch = STRETCH[topic.slug];
  if (stretch && !wasAsked(stretch)) candidates.push({ q: stretch[voice], g: "" });
  for (const ask of later) for (const k of missing) candidates.push({ q: ask(label(k.id)), g: note(k.id) });
  for (const q of phrase.wrapUp) candidates.push({ q, g: "" });

  const share = made.size / topic.keyPoints.length;
  const u = Math.max(8, Math.round(15 + 80 * share) - (wrongNow.size ? 12 : 0));
  return { u, ...fresh(candidates, ctx) };
}

/** Whole statements from the last turn that can be quoted back, latest first. */
function claimsIn(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+|\s+(?:because|so|and then)\s+/i)
    .filter((s) => !s.includes("?"))
    .map((s) => s.trim().replace(/[.!]+$/, "").replace(/^(?:(?:and|but|so|well|because|um|uh|okay|ok)\b,?\s*)+/i, ""))
    .filter((s) => s.split(/\s+/).length > 3 && s.split(/\s+/).length <= 16)
    .filter((s) => !/^(i (don't|do not|can't|forget|forgot)|i'm not sure|not sure|idk|no idea)\b/i.test(s.replace(/’/g, "'")))
    .map(lowerFirst)
    .reverse();
}

function genericReply(ctx: Context): Reply {
  const { p, profile, said, last, jargon } = ctx;
  const phrase = PHRASES[profile.ageTier];
  const claims = claimsIn(last);
  const why = claims.map((c) => ({ q: phrase.why(c), g: "The reason behind that claim is missing" }));
  const deep = claims.map((c) => ({ q: phrase.deep(c), g: "Evidence and limits not covered yet" }));
  const examples = phrase.examples.map((q) => ({ q, g: "Still abstract, nothing concrete to picture yet" }));

  const candidates: Candidate[] = [];
  if (p.mode === "quiz") for (const c of claims) candidates.push({ q: phrase.playback(c), g: "Check that playback carefully" });
  for (const t of jargon) candidates.push({ q: phrase.jargon(t), g: `Used without explaining: ${t.slice(0, 40)}` });
  if (profile.expertiseBand === "expert") candidates.push(...deep, ...why, ...examples);
  else if (profile.expertiseBand === "informed" || said.length % 2 === 1) candidates.push(...why, ...examples, ...deep);
  else candidates.push(...examples, ...why, ...deep);
  for (const q of phrase.wrapUp) candidates.push({ q, g: "" });

  const wc = words(last).length;
  const u = Math.max(10, Math.min(90, 35 + Math.min(wc, 60) - jargon.length * 15 + said.length * 5));
  return { u, ...fresh(candidates, ctx) };
}

export function offlineStream(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const chunks = text.match(/[\s\S]{1,6}/g) ?? [];
  let i = 0;
  return new ReadableStream({
    async pull(controller) {
      if (i >= chunks.length) return controller.close();
      await new Promise((r) => setTimeout(r, i === 0 ? 250 : 18));
      controller.enqueue(enc.encode(chunks[i++]));
    },
  });
}
