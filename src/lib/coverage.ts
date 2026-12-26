import type { KeyPoint, Topic } from "@/content/topics/types";

/**
 * Which key points an explanation has made, and which known misconceptions it repeats. Pure and
 * client-safe. It would rather miss a point than credit one that wasn't made: every keyword group
 * has to land within one stretch of speech, and negated, questioned or "I don't know" phrases don't count.
 */
export type Coverage = { covered: string[]; missing: string[]; misconceptions: string[] };

/** All keyword groups must land within this many words of each other. */
const WINDOW = 45;
/** A negator this many words before a phrase cancels it. */
const NEGATION_REACH = 3;

const DROPPED = new Set(["a", "an", "the", "um", "uh", "uhm", "erm", "hmm", "basically", "actually", "really", "very", "just", "simply", "literally", "exactly", "also", "so", "like"]);
const NEGATORS = new Set(["not", "never", "no", "without", "neither", "nor"]);
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const IRREGULAR: Record<string, string> = {
  is: "be", are: "be", was: "be", were: "be", been: "be", being: "be", has: "have", had: "have", having: "have",
  does: "do", did: "do", doing: "do", done: "do", goes: "go", going: "go", went: "go", gone: "go", got: "get",
  took: "take", taken: "take", fell: "fall", fallen: "fall", kept: "keep", lost: "lose", made: "make", broke: "break",
  broken: "break", held: "hold", gave: "give", given: "given", grew: "grow", grown: "grow", ran: "run", came: "come",
  halves: "half", matrices: "matrix", axes: "axis", vertices: "vertex", children: "child", babies: "baby", bayes: "bayes",
};
const SYMBOLS: Record<string, string> = {
  "∫": "integral", "√": "square root", "∞": "infinity", "δ": "delta", "λ": "lambda", "σ": "sigma", "θ": "theta", "τ": "tau",
  "π": "pi", "γ": "gamma", "ε": "epsilon", "φ": "phi", "×": "times", "·": "times", "÷": "over", "≠": "not equal",
};

/** Reduces a word to a shared stem ("changes", "changing", "changed" all agree). Not a dictionary form. */
function stem(w: string): string {
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.length < 3 || w === "off" || NUMBERS.includes(w) || !/^[a-z]+$/.test(w)) return w;
  let s = w;
  if (s.length > 3) s = stripEnding(s);
  if (s.length > 2 && s.endsWith("e")) s = s.slice(0, -1);
  return s.replace(/([^aeiou])\1$/, "$1");
}

function stripEnding(w: string): string {
  let s = w;
  if (/(ss|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (/ie[sd]$/.test(s) && s.length > 4) s = `${s.slice(0, -3)}y`;
  else if (/[^siu]s$/.test(s)) s = s.slice(0, -1);
  if (/[aeiouy].*ing$/.test(s) && /[aeiouy]/.test(s.slice(0, -3))) s = s.slice(0, -3);
  else if (/[^e]ed$/.test(s) && /[aeiouy]/.test(s.slice(0, -2))) s = s.slice(0, -2);
  return s;
}

function expandContractions(t: string): string {
  return t
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\bcan'?t\b|\bcannot\b/g, "can not")
    .replace(/\bwon't\b/g, "will not")
    .replace(/\b(is|are|was|were|do|does|did|has|have|had|would|could|should|must)n'?t\b/g, "$1 not")
    .replace(/\b(it|that|there|here|what|he|she)'s\b/g, "$1 is")
    .replace(/'re\b/g, " are")
    .replace(/\bi'm\b/g, "i am")
    .replace(/'(s|ll|ve|d)\b|(?<=s)'/g, "");
}

/** Written maths, LaTeX and spoken maths all come out as the same words. */
function spokenMaths(t: string): string {
  return t
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, " square root $1 ")
    .replace(/\\mid\b|(?<=\bp\(\s*[^()]{1,12})\|/g, " given ")
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1 over $2")
    .replace(/\\(?:cdot|times)\b/g, " times ")
    .replace(/\\(?:left|right|quad|text|mathrm|,)/g, " ")
    .replace(/\\(?:sqrt)\b/g, " square root ")
    .replace(/\\lim\b/g, " limit ")
    .replace(/\\int\b/g, " integral ")
    .replace(/[∫√∞δλσθτπγεφ×·÷≠]/g, (c) => ` ${SYMBOLS[c]} `)
    .replace(/\^\s*\{?\s*2\s*\}?(?!\d)|²/g, " squared ")
    .replace(/\^\s*\{?\s*3\s*\}?(?!\d)|³/g, " cubed ")
    .replace(/\^/g, " to the ")
    .replace(/\b(n|k|\d+)!/g, "$1 factorial ")
    .replace(/</g, " less than ")
    .replace(/>/g, " more than ")
    .replace(/[−–]/g, "-")
    .replace(/(?<=\b[a-z\d]|\))\s*-\s*(?=[a-z\d]\b|[a-z]?\()/g, " minus ")
    .replace(/(^|[\s(=+*/{])-(?=[\da-z(\\])/g, "$1 minus ")
    .replace(/\+/g, " plus ")
    .replace(/\*/g, " times ")
    .replace(/%/g, " percent ")
    .replace(/(?<=\b\w{1,2}|\d|[)\]}])\s*\/\s*(?=[(\w[{\\])/g, " over ")
    .replace(/\bto the power(?: of)?\b/g, "to the")
    .replace(/\bdivided by\b/g, "over")
    .replace(/\bmultiplied by\b/g, "times")
    .replace(/=|\b(?:is|are|be) equal to\b|\bequals?(?: to)?\b/g, " equal ");
}

/** `hard`: a phrase can't run across it (sentence end). `soft`: negation doesn't carry over it. */
type Token = { w: string; hard: boolean; soft: boolean };

function tokenize(text: string): Token[] {
  let t = expandContractions(tidy(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
  t = spokenMaths(t)
    .replace(/\bnot (only|just|merely)\b/g, " ")
    .replace(/\bno matter\b/g, "matter")
    .replace(/\b(?:you know|i mean|kind of|sort of)\b(?! (?:what|how|why))/g, " ");
  const out: Token[] = [];
  let hard = false;
  let soft = false;
  for (const m of t.matchAll(/\d+(?:\.\d+)?|\.\d+|[a-z]+|[.!?;\n]|[,:]/g)) {
    const raw = m[0];
    if (/^[.!?;\n]$/.test(raw)) hard = soft = true;
    else if (raw === "," || raw === ":") soft = true;
    else if (raw === "but" || raw === "instead" || raw === "because") {
      soft = true;
      out.push({ w: raw, hard, soft });
      hard = false;
    } else if (!DROPPED.has(raw)) {
      const n = /^\d+$/.test(raw) ? NUMBERS[Number(raw)] : undefined;
      out.push({ w: stem(n ?? (raw.startsWith(".") ? `0${raw}` : raw)), hard, soft });
      hard = soft = false;
    }
  }
  return out;
}

const phraseCache = new Map<string, string[]>();

/** Normalised words of a text, as compared by `coverage` and `findTopic`. */
export function textTokens(text: string): string[] {
  return tokenize(text).map((t) => t.w);
}

/** `textTokens` for phrases from the topic library; cached, so don't pass learners' text. */
export function phraseTokens(phrase: string): string[] {
  let p = phraseCache.get(phrase);
  if (!p) phraseCache.set(phrase, (p = textTokens(phrase)));
  return p;
}

/** Start positions of `phrase` in `text`, on whole (stemmed) words. */
export function phrasePositions(text: string[], phrase: string[]): number[] {
  const hits: number[] = [];
  if (!phrase.length) return hits;
  for (let i = 0; i + phrase.length <= text.length; i++) if (phrase.every((w, k) => text[i + k] === w)) hits.push(i);
  return hits;
}

function negated(tokens: Token[], at: number, spent: Set<number>): boolean {
  for (let i = at, seen = 0; i > 0 && seen < NEGATION_REACH; seen++) {
    if (tokens[i].soft || tokens[i].hard) return false;
    i--;
    if (NEGATORS.has(tokens[i].w) && !spent.has(i)) return true;
  }
  return false;
}

/** For each keyword group, where in the text it is asserted. */
function groupHits(tokens: Token[], groups: string[][]): number[][] {
  const text = tokens.map((t) => t.w);
  const found = groups.map((group) =>
    group.flatMap((phrase) => {
      const p = phraseTokens(phrase);
      return phrasePositions(text, p)
        .filter((i) => !tokens.slice(i + 1, i + p.length).some((t) => t.hard))
        .map((i) => ({ i, not: p.findIndex((w) => NEGATORS.has(w)) }));
    }),
  );
  // In "doesn't change direction" the "not" belongs to "not change", so it doesn't cancel "direction".
  const spent = new Set(found.flat().filter((h) => h.not >= 0).map((h) => h.i + h.not));
  return found.map((hits) => hits.filter((h) => h.not >= 0 || !negated(tokens, h.i, spent)).map((h) => h.i));
}

function withinReach(groups: number[][]): boolean {
  if (groups.some((g) => !g.length)) return false;
  return groups.flat().some((start) => groups.every((g) => g.some((i) => i >= start && i <= start + WINDOW)));
}

const TAG_QUESTION = /,?\s*\b(right|ok|okay|yeah|you know|see|got it|get it|makes? sense)\s*\?/gi;
const UNSURE = /\b(i (really |honestly )?(don['’]?t|do not) (really |actually )?(know|get|remember|understand)|i['’]?m not (really )?sure|not sure|no idea|no clue|i (forget|forgot)|i can['’]?t remember|idk|dunno)\b[^.,;!?\n]*?(?=[.,;!?\n]|\bbut\b|$)/gi;

/** Collapses runs of whitespace, which also keeps the patterns below fast on hostile input. */
export function tidy(text: string): string {
  return text.replace(/\s+/g, (gap) => (gap.includes("\n") ? "\n" : " "));
}

/** What they claimed: genuine questions and "I'm not sure..." clauses removed. */
function claims(text: string): string {
  return tidy(text)
    .replace(TAG_QUESTION, ".")
    .replace(UNSURE, " . ")
    .split(/(?<=[.!?\n])/)
    .map((s) => (s.endsWith("?") ? " . " : s))
    .join("");
}

const NEGATION = /\b(not|never|cannot|nobody|\w+n't)\b/i;
const DISOWNED_BEFORE =
  /\b(not|never|\w+n't|wrong|myth|misconception|mistake|mix(ed)? up|(people|some|everyone|many|students|they|you) (might |may |often |would |used to |will |could )*(thinks?|thought|say|says|said|assumes?|assumed|believes?|believed)|i (used to think|thought)|tempting|instead of|rather than)\b/i;
const DISOWNED_AFTER = /^[\s,.;]*(but |and |which |though |actually |except )*(that|this|it|which)?\s*('s|is|was|isn't|is not|would be)?\s*(just |totally |actually |a |the |common )*(wrong|false|not true|not right|not how|not what|a myth|myth|misconception|mistake|isn't true|isn't right)\b/i;

function believes(sentence: string, rest: string, source: string): boolean {
  const m = new RegExp(source, "i").exec(sentence);
  if (!m) return false;
  if (NEGATION.test(m[0]) && !/not|never|n't|cannot|can't/.test(source)) return false;
  const clause = sentence.slice(0, m.index).split(/[,;:]|\bbut\b|\bbecause\b/i).pop() ?? "";
  const lead = clause.trim().split(/\s+/).slice(-7).join(" ");
  if (DISOWNED_BEFORE.test(lead)) return false;
  return !DISOWNED_AFTER.test(sentence.slice(m.index + m[0].length) + rest);
}

/** Plain-speech version of the text that misconception patterns are written against. */
function forPatterns(text: string): string {
  return claims(text)
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[−–]/g, "-")
    .replace(/\$|\\/g, "")
    .replace(/\b(um|uh|uhm|erm|basically|actually|really|literally)\b,?/gi, " ")
    .replace(/[^\S\n]+/g, " ");
}

export function findMisconceptions(topic: Topic, text: string): string[] {
  const sentences = forPatterns(text).split(/(?<=[.!?\n])(?!\d)/).map((s) => s.trim());
  return topic.misconceptions
    .filter((m) => sentences.some((s, i) => m.detect.some((d) => believes(s, ` ${sentences[i + 1] ?? ""}`, d))))
    .map((m) => m.id);
}

export function coverage(topic: Topic, text: string): Coverage {
  const tokens = tokenize(claims(text));
  const covered: string[] = [];
  const missing: string[] = [];
  for (const k of topic.keyPoints) (withinReach(groupHits(tokens, k.keywords)) ? covered : missing).push(k.id);
  return { covered, missing, misconceptions: findMisconceptions(topic, text) };
}

/**
 * Whether a reply makes a point it was just asked about. Answers lean on the question ("mostly from the
 * air"), so words the question already supplied count, but the reply has to bring the rest itself.
 */
export function answers(point: KeyPoint, question: string, reply: string): boolean {
  const given = tokenize(question).map((t) => t.w);
  const supplied = point.keywords.map((g) => g.some((phrase) => phrasePositions(given, phraseTokens(phrase)).length > 0));
  const said = groupHits(tokenize(claims(reply)), point.keywords).map((hits) => hits.length > 0);
  return !supplied.every(Boolean) && point.keywords.every((_, i) => said[i] || supplied[i]);
}

export const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
/** Key point and misconception ids are written to read as spoiler-free labels. */
export const label = (id: string) => id.replace(/-/g, " ").replace(/\bph\b/g, "pH");

/** Key points made in the explanation as a whole, or in direct reply to a question about them. */
export function pointsMade(topic: Topic, history: { role: string; content: string }[]): Set<string> {
  const said = history.filter((m) => m.role === "user").map((m) => m.content);
  const made = new Set(coverage(topic, said.join("\n")).covered);
  for (const k of topic.keyPoints) {
    if (made.has(k.id)) continue;
    const cues = [k.ask.kid, k.ask.teen, k.ask.adult, label(k.id)].map(squash);
    const answered = history.some((m, i) => {
      const before = history[i - 1];
      const q = m.role === "user" && before && before.role !== "user" ? squash(before.content) : "";
      return cues.some((c) => q.includes(c)) && answers(k, q, m.content);
    });
    if (answered) made.add(k.id);
  }
  return made;
}

/** `coverage` for a whole conversation, counting short replies to the listener's questions. */
export function conversationCoverage(topic: Topic, history: { role: string; content: string }[]): Coverage {
  const made = pointsMade(topic, history);
  const said = history.filter((m) => m.role === "user").map((m) => m.content);
  const ids = topic.keyPoints.map((k) => k.id);
  return { covered: ids.filter((id) => made.has(id)), missing: ids.filter((id) => !made.has(id)), misconceptions: findMisconceptions(topic, said.join("\n")) };
}
