export type Subject = "math" | "statistics" | "physics" | "chemistry" | "biology" | "computing" | "engineering" | "economics";
export type Level = "middle school" | "high school" | "first year" | "upper year";

/** The same question in three voices. Plain text; `$...$` marks LaTeX. One question mark each. */
export type Voices = { kid: string; teen: string; adult: string };

export type KeyPoint = {
  id: string;
  /** One sentence stating the idea a good explanation has to contain. */
  point: string;
  /** Matched against the learner's words: every group must hit, any phrase within a group counts. Lowercase. */
  keywords: string[][];
  /** What the listener asks when this point is missing. Must not give the answer away. */
  ask: Voices;
};

export type Misconception = {
  id: string;
  /** The wrong belief, as a learner would put it. */
  wrong: string;
  /** Case-insensitive regex sources that suggest the learner said it. Precise beats broad. */
  detect: string[];
  /** One sentence on what is actually true. */
  right: string;
  /** Nudges them to notice the problem without stating the answer. */
  ask: Voices;
};

export type Topic = {
  slug: string;
  title: string;
  subject: Subject;
  level: Level;
  /** Other names people type or say. Lowercase. */
  aliases: string[];
  /** The listener's opening question. */
  hook: Voices;
  keyPoints: KeyPoint[];
  misconceptions: Misconception[];
  /** Optional worked derivation, one LaTeX line per step, all steps valid. */
  work?: string[];
};
