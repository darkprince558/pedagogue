import type { KeyPoint, Misconception, Voices } from "./types";

/** Shorthand for writing topics. Ids double as labels ("Still missing: what flux means"), so keep them readable and spoiler-free. */

export const v = (kid: string, teen: string, adult: string): Voices => ({ kid, teen, adult });

/** Each string in `keywords` is one group; `|` separates the phrases that satisfy it. */
export const kp = (id: string, point: string, keywords: string[], kid: string, teen: string, adult: string): KeyPoint => ({
  id,
  point,
  keywords: keywords.map((g) => g.split("|")),
  ask: v(kid, teen, adult),
});

export const mis = (id: string, wrong: string, detect: RegExp[], right: string, kid: string, teen: string, adult: string): Misconception => ({
  id,
  wrong,
  detect: detect.map((d) => d.source),
  right,
  ask: v(kid, teen, adult),
});
