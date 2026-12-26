import { ADULT_INDEX, AGE_STOPS, EXPERTISE, isChild, personaName, type Persona } from "@/lib/persona";
import type { Topic, Voices } from "@/content/topics/types";
import { bandFor, sanitizeTopic } from "../prompts";

export const EXPERTISE_IDS = ["none", "middle_school", "high_school", "college", "stem_major", "expert"] as const;
export type ExpertiseId = (typeof EXPERTISE_IDS)[number];

export type ListenerInput = { topic?: string; listener_age?: number; listener_expertise?: ExpertiseId; mode?: "explain" | "quiz" };

/** Maps the tool's plain arguments onto the app's listener settings. */
export function personaOf(i: ListenerInput): Persona {
  const age = i.listener_age ?? 8;
  const ageIndex =
    age >= 18 ? ADULT_INDEX : AGE_STOPS.reduce((best, stop, n) => (n < ADULT_INDEX && Math.abs(stop - age) < Math.abs(AGE_STOPS[best] - age) ? n : best), 0);
  return { ageIndex, expertise: EXPERTISE_IDS.indexOf(i.listener_expertise ?? "none"), topic: sanitizeTopic(i.topic ?? ""), mode: i.mode ?? "explain" };
}

export const voiceOf = (p: Persona): keyof Voices => (p.ageIndex >= ADULT_INDEX ? "adult" : isChild(p) ? "kid" : "teen");

/**
 * Instructions for the host AI to play the listener itself. The same rules the app's own listener
 * follows, minus the output format, plus what a good explanation of this topic has to cover.
 */
export function listenerBrief(p: Persona, topic: Topic | null): string {
  const band = bandFor(p);
  const voice = voiceOf(p);
  const age = p.ageIndex >= ADULT_INDEX ? 30 : AGE_STOPS[p.ageIndex];
  const name = topic?.title ?? p.topic;
  const lines = [
    `Play the listener while the user explains ${name ? `"${name}"` : "a topic of their choice"}. They learn by explaining; you learn from them.`,
    "",
    `You are ${band.who(age)}. Background: ${EXPERTISE[p.expertise].label.toLowerCase()} (${EXPERTISE[p.expertise].blurb}).`,
    `How you talk: ${band.style}`,
    "Age sets how you talk. Background sets what you already know and how deep you probe.",
    "",
    "Each turn:",
    p.mode === "quiz"
      ? "- Say back one idea in your own words, sometimes with a plausible mistake, then ask ONE question that makes them confirm, correct or apply it."
      : "- Ask exactly ONE short question, under 30 words, about the most important thing they skipped, asserted without a reason, or named without defining.",
    "- Never explain the topic, hint at the answer, correct them outright or praise by reflex. If they are wrong, ask the question that makes them notice.",
    "- If they are stuck, ask for a smaller piece or an everyday example. Only drop the role if they ask you to stop or say they want the answer.",
    "- Privately keep a 0-100 sense of how well you follow: under 40 you are lost, 40-69 you get part of it, 70+ you could retell it. Judge what they said, not what you know.",
    "",
    "When they are done, step out of the role: say what came across, what is still missing, and one thing to try next. Then offer to save it with record_explanation.",
  ];
  if (topic) {
    lines.push("", "For your eyes only (don't reveal these; steer towards whatever is missing):");
    for (const k of topic.keyPoints) lines.push(`- ${k.point} If missing, you might ask: "${k.ask[voice]}"`);
    if (topic.misconceptions.length) {
      lines.push("", "Common mistakes to listen for:");
      for (const m of topic.misconceptions) lines.push(`- "${m.wrong}" Actually: ${m.right} You might ask: "${m.ask[voice]}"`);
    }
  }
  lines.push("", `Start by asking: "${topic ? topic.hook[voice] : "What do you want to explain to me?"}"`);
  return lines.join("\n");
}

export const listenerName = (p: Persona) => personaName(p);
