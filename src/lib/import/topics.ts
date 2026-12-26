import { findTopic, mentionedTopics, namedTopic } from "@/content/topics";
import { MAX_NOTES } from "../notes";
import type { Line } from "./types";

/** Something from a file that could be explained, with the part of the file that covers it. */
export type Found = { title: string; topicSlug: string | null; notes: string };

export const MAX_FOUND = 60;

/** Headings that organise a document rather than name an idea. */
const FURNITURE = new RegExp(
  `^(${[
    "(table of )?contents", "introduction", "intro", "overview", "outline", "agenda", "summary", "conclusions?", "recap", "review", "revision", "references", "bibliography", "further reading", "readings?",
    "acknowledge?ments?", "abstract", "appendix( \\w)?", "index", "glossary", "questions?", "any questions", "thanks?( you)?", "q ?& ?a", "(\\w+ )?(lecture |class |revision |course )?notes", "discussion", "examples?", "worked examples?", "exercises?", "practice( (questions|problems))?",
    "problems?", "solutions?", "answers?", "homework", "assignments?", "grading", "office hours", "schedule", "syllabus", "course (information|info|description|outline|schedule|policies|overview)", "learning (objectives|outcomes|goals)", "objectives",
    "outcomes", "aims", "today", "last time", "next time", "next (week|lecture|class)", "announcements?", "logistics", "notes?", "key (points|terms|ideas|concepts)", "definitions?", "figures?", "tables?", "attendance", "textbooks?", "materials",
    "instructor", "contact", "prerequisites", "(mid-?term|final)( exam)?", "exams?", "quiz(zes)?", "sections? [a-z]", "instructions( to candidates)?", "information( for candidates)?", "proof", "remarks?", "motivation", "background", "topics?( covered)?", "main points", "take-?aways?", "no class", "(spring|fall|winter|reading|summer) (break|week)", "holiday", "term", "definition", "meaning", "front", "back",
  ].join("|")})$`,
  "i",
);

const LEAD =
  /^(?:(?:chapter|ch|unit|module|week|wk|lecture|lec|lesson|topic|part|section|session|day|class|tutorial|theme|slide)\.?\s*(?:\d+(?:\.\d+)*(?:\s*[-–&]\s*\d+)?|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b\s*[:.)\-–—|]*\s*|\(?\d{1,2}(?:\.\d{1,2}){0,3}\s*[:.)\-–—]*\s+|\(?[a-hivx]{1,4}[.)]\s+|[•●○▪■◦‣⁃∙·*\-–—»➢✓☐]+\s*)/i;

/** "Week 3: The chain rule (cont.) ....... 42" becomes "The chain rule". Null when no idea is left. */
export function cleanTitle(raw: string): string | null {
  let t = raw.replace(/\s+/g, " ").trim();
  for (let was = ""; was !== t; ) {
    was = t;
    t = t.replace(LEAD, "");
  }
  t = t
    .replace(/(\s*\.){3,}\s*\d*$/, "")
    .replace(/\s*[([]\s*(cont(inued|inues|'?d|\.)?|\d+\s*(\/|of)\s*\d+|part \w+|\d+\s*(marks?|pts|points|hours?|hrs?|lectures?))\s*\.?\s*[)\]]\s*$/i, "")
    .replace(/[,\s–—-]+(continued|contd?\.?)$/i, "")
    .replace(/[\s:;,.–—-]+$/, "")
    .trim();
  if (t.length < 3 || t.length > 90 || t.split(" ").length > 12) return null;
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  if (letters < 3 || letters < t.length * 0.5) return null;
  if (FURNITURE.test(t.replace(/[?!.\s]+$/, "")) || /@|https?:|www\.|©|\bisbn\b/i.test(t)) return null;
  if (/^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b|^(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d/i.test(t)) return null;
  if (t === t.toUpperCase() && t.length > 5) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const same = (t: string) =>
  t
    .toLowerCase()
    .replace(/^(the|an?|introduction to|intro to) /, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/s$/, "");

/** Finds topics from the shape of the document and the built-in library, without a language model. */
export function findTopicsIn(lines: Line[]): Found[] {
  const headed = lines.some((l) => l.heading);
  // With no headings, a file that is mostly short lines is a list of topics: a syllabus or a revision checklist.
  const listed = !headed && lines.length > 1 && lines.filter((l) => l.text.length <= 90 && !/[.?!]$/.test(l.text)).length >= lines.length * 0.7;
  const found = new Map<string, Found>();
  let current: Found | null = null;
  const add = (f: Found) => {
    const key = same(f.title);
    const have = found.get(key);
    if (have) return have;
    // Two names for one library topic: only the first is linked to it.
    const taken = f.topicSlug && [...found.values()].some((x) => x.topicSlug === f.topicSlug);
    const next = taken ? { ...f, topicSlug: null } : f;
    found.set(key, next);
    return next;
  };
  for (const l of lines) {
    const isTitle = l.heading || listed;
    const title = isTitle ? cleanTitle(l.text) : null;
    if (title) current = add({ title, topicSlug: namedTopic(title)?.slug ?? null, notes: "" });
    // Text under "Examples" or "Summary" still belongs to the topic before it.
    else if (!isTitle && current && current.notes.length < MAX_NOTES) current.notes += `${l.text}\n`;
  }
  const topics = [...found.values()].slice(0, MAX_FOUND);

  // Library topics that come up again and again but never get a heading, as in a past paper.
  const text = lines.map((l) => l.text).join("\n");
  const often = topics.length ? 4 : 2;
  for (const { topic, count } of mentionedTopics(text)) {
    if (count < often || topics.length >= MAX_FOUND) break;
    if (!topics.some((t) => t.topicSlug === topic.slug)) topics.push({ title: topic.title, topicSlug: topic.slug, notes: around(lines, (l) => findTopic(l)?.slug === topic.slug) });
  }
  return topics.map((t) => ({ ...t, notes: t.notes.trim().slice(0, MAX_NOTES) }));
}

/** The part of a file about one topic, or its opening when nothing in it is headed that way. */
export function notesAbout(lines: Line[], title: string): string {
  const slug = namedTopic(title)?.slug;
  const part = findTopicsIn(lines).find((f) => (slug && f.topicSlug === slug) || same(f.title) === same(title))?.notes;
  return (part || lines.map((l) => l.text).join("\n")).slice(0, MAX_NOTES);
}

/** The lines that mention something, with the ones next to them. */
function around(lines: Line[], about: (text: string) => boolean): string {
  const keep = new Set<number>();
  lines.forEach((l, i) => about(l.text) && [i - 1, i, i + 1, i + 2].forEach((k) => keep.add(k)));
  return lines.filter((_, i) => keep.has(i)).map((l) => l.text).join("\n");
}

/** Matches titles that a model picked out back to the text they came from. `quote` is the first words of that part. */
export function fromModel(picked: { title: string; quote: string }[], text: string): Found[] {
  const flat = text.replace(/\s+/g, " ");
  const lower = flat.toLowerCase();
  const starts = picked.map((p) => {
    const q = p.quote.toLowerCase().replace(/\s+/g, " ").trim();
    return q.length >= 6 ? lower.indexOf(q) : -1;
  });
  const seen = new Set<string>();
  return picked.flatMap((p, i) => {
    const title = p.title.trim().slice(0, 120);
    const key = same(title);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    const at = starts[i];
    const next = Math.min(...starts.filter((s) => s > at), flat.length);
    return [{ title, topicSlug: namedTopic(title)?.slug ?? null, notes: at < 0 ? "" : flat.slice(at, Math.min(next, at + MAX_NOTES)).trim() }];
  });
}
