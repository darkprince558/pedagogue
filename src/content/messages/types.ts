import type { AgeTier, Combo } from "./profile";

export type { AgeTier, Combo };

/** Template variables a line may reference as `{name}`. */
export type LineVar = "topic" | "listener" | "terms" | "term" | "wpm" | "range" | "n" | "claim" | "filler";
export type LineVars = Partial<Record<LineVar, string | number>>;

/**
 * Who is talking. "listener" lines are the persona speaking in first person;
 * "coach" lines are the app talking to the explainer, in a register that suits that listener's age.
 */
export type Voice = "listener" | "coach";

export type ContextSpec = {
  /** What the line is for and where it shows. */
  use: string;
  voice: Voice;
  /** Hard ceiling after templating with sample values, so the line fits one or two lines on a phone. */
  max: number;
  /** Minimum base lines per tier. */
  min: number;
  /** Variables every line in this context must contain. */
  requires?: LineVar[];
  /** Variables a line may contain. Lines with optional vars are skipped when the var isn't supplied. */
  allows?: LineVar[];
};

export const CONTEXTS = {
  startHint: { use: "Idle hint under the orb before the first turn (explain mode). Invites them to tap the orb and start.", voice: "coach", max: 60, min: 40, allows: ["topic"] },
  quizStart: { use: "Idle hint before the first turn in teach-back quiz mode: the listener will repeat things back, sometimes wrongly; the user corrects it.", voice: "coach", max: 64, min: 30, allows: ["topic"] },
  nextHint: { use: "Idle hint after the listener has asked a question. Invites them to tap the orb and answer.", voice: "coach", max: 48, min: 40 },
  listening: { use: "Status while the mic is on and no live transcript is shown.", voice: "listener", max: 40, min: 40, allows: ["topic"] },
  stopHint: { use: "Hint while recording: tap the orb when you're done.", voice: "coach", max: 48, min: 30 },
  transcribing: { use: "Brief status while speech is being turned into text.", voice: "coach", max: 36, min: 20 },
  thinking: { use: "Status while the listener is forming its question (also the screen-reader label).", voice: "listener", max: 36, min: 40 },
  questionLeadIn: { use: "Small eyebrow shown above the listener's follow-up question (explain mode).", voice: "listener", max: 32, min: 40 },
  quizLeadIn: { use: "Small eyebrow above the listener's teach-back attempt in quiz mode (it may have it wrong).", voice: "listener", max: 32, min: 25 },
  following: { use: "Short status when the listener understood most of it (comprehension 70%+).", voice: "listener", max: 48, min: 40 },
  partlyFollowing: { use: "Short status when the listener got some of it (40–69%).", voice: "listener", max: 48, min: 30 },
  notFollowing: { use: "Short status when the listener is lost (under 40%). Never blames the explainer.", voice: "listener", max: 48, min: 40 },
  jargonFlagged: { use: "Flags words the listener didn't know. {terms} is a comma list like \"entropy, ATP\".", voice: "listener", max: 64, min: 30, requires: ["terms"] },
  paceFast: { use: "Coaching nudge: they spoke too fast. {wpm} is their words per minute, {range} like \"110–140\".", voice: "coach", max: 72, min: 25, allows: ["wpm", "range"] },
  paceSlow: { use: "Coaching nudge: they could speed up a little.", voice: "coach", max: 72, min: 20, allows: ["wpm", "range"] },
  fillers: { use: "Coaching nudge: lots of filler words. {filler} is the most common one, e.g. \"like\". Suggest pausing instead.", voice: "coach", max: 72, min: 25, allows: ["filler"] },
  noSpeech: { use: "Error after recording when nothing was heard. Offer: try again or type.", voice: "coach", max: 64, min: 25 },
  micUnavailable: { use: "Hint when this browser has no voice input; they can type above instead.", voice: "coach", max: 72, min: 15 },
  emptyTitle: { use: "Big headline on the empty start screen (the app's promise). Very short.", voice: "coach", max: 28, min: 25 },
  emptyBody: { use: "Subline on the empty start screen. {listener} is like \"a 6-year-old\" or \"an adult\".", voice: "coach", max: 90, min: 30, allows: ["listener", "topic"] },
  summaryLoading: { use: "Shown while the end-of-session summary is generated.", voice: "coach", max: 40, min: 25 },
  summaryIntro: { use: "One line at the top of the end-of-session summary, reflecting on the session as the listener.", voice: "listener", max: 80, min: 30, allows: ["topic"] },
  summaryError: { use: "The summary failed to generate. Suggest trying Finish again.", voice: "coach", max: 72, min: 15 },
  networkError: { use: "A request failed (network or server). Their words are kept; suggest trying again.", voice: "coach", max: 72, min: 20 },
  offline: { use: "The device is offline.", voice: "coach", max: 72, min: 15 },
  capReached: { use: "Daily free question limit reached (signed in, or sign-in unavailable). Come back tomorrow.", voice: "coach", max: 80, min: 20 },
  capReachedSignIn: { use: "Daily limit reached and they could sign in for more, or come back tomorrow.", voice: "coach", max: 88, min: 15 },
  capNear: { use: "Footer: only {n} free questions left today (n is 2 or more).", voice: "coach", max: 48, min: 15, requires: ["n"] },
  capLast: { use: "Footer: one free question left today.", voice: "coach", max: 48, min: 10 },
  transcriptEmpty: { use: "Transcript panel with nothing in it yet.", voice: "coach", max: 64, min: 15 },
  fallbackQuestion: { use: "The listener's question when the model returned nothing usable. Asks them to rephrase.", voice: "listener", max: 56, min: 20 },
  demoExample: { use: "Demo-mode (no API key) listener question asking for a concrete example.", voice: "listener", max: 64, min: 20 },
  demoWhy: { use: "Demo-mode listener question asking why {claim} is true. {claim} is a lowercase clause from the user, e.g. \"plants need sunlight\".", voice: "listener", max: 64, min: 15, requires: ["claim"] },
  demoJargon: { use: "Demo-mode listener question about one unknown word {term}.", voice: "listener", max: 64, min: 15, requires: ["term"] },
  demoQuizCheck: { use: "Demo-mode quiz: the listener repeats {claim} back and checks it or pushes on it.", voice: "listener", max: 72, min: 15, requires: ["claim"] },
} as const satisfies Record<string, ContextSpec>;

export type MessageContext = keyof typeof CONTEXTS;

/** Contexts where an extreme age/expertise combination gets its own lines; everything else uses the base tier. */
export const COMBO_CONTEXTS = ["listening", "questionLeadIn", "following", "notFollowing", "summaryIntro"] as const satisfies readonly MessageContext[];
export type ComboContext = (typeof COMBO_CONTEXTS)[number];
export const COMBO_MIN = 20;

/** Combos that can actually occur for each tier (see comboOf in listener-profile). */
export const TIER_COMBOS: Record<AgeTier, Exclude<Combo, "matched">> = {
  six: "young-expert",
  middle: "young-expert",
  high: "older-novice",
  adult: "older-novice",
};

export type ComboLines = Partial<Record<ComboContext, readonly string[]>>;

export type TierLibrary = {
  base: Record<MessageContext, readonly string[]>;
  combos: Partial<Record<Exclude<Combo, "matched">, ComboLines>>;
};

/** Sample values used to check templated length against each context's ceiling. */
export const SAMPLE_VARS: Required<Record<LineVar, string>> = {
  topic: "photosynthesis",
  listener: "a 6-year-old",
  terms: "entropy, ATP",
  term: "chlorophyll",
  wpm: "172",
  range: "110–140",
  n: "3",
  claim: "",
  filler: "like",
};
