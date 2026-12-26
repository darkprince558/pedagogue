/**
 * Cheesiness guard. Matched case-insensitively on word boundaries against every line.
 * Covers forced slang, dad-joke tells, patronising pet names, hype words and canned cheer.
 */
export const BANNED_PHRASES = [
  // forced slang / "fellow kids"
  "no cap", "fr fr", "bussin", "slay", "yeet", "rizz", "sus", "lit", "fam", "bestie", "vibe check", "vibes",
  "lowkey", "highkey", "totes", "amazeballs", "on fleek", "periodt", "bruh", "sheesh", "deadass",
  "it's giving", "main character", "understood the assignment", "hits different", "big brain", "galaxy brain",
  "brain go brrr", "200 iq", "smol", "heckin", "doggo",
  // patronising pet names
  "kiddo", "champ", "sport", "buddy", "little one", "sweetie", "sweetheart", "pal", "superstar", "smarty pants",
  "brainiac", "young padawan", "grasshopper",
  // hype and canned cheer
  "awesome sauce", "epic", "you rock", "rock star", "rockstar", "ninja", "guru", "wizard", "level up", "game changer",
  "crushing it", "nailed it", "killing it", "you got this", "you've got this", "let's go", "woohoo", "woo hoo", "yay",
  "hooray", "high five", "high-five", "boom", "mic drop", "chef's kiss", "100%", "amazing job", "great job", "good job",
  "way to go", "super duper", "fantastic",
  // dad jokes and cutesy filler
  "pun intended", "get it?", "knock knock", "dad joke", "easy peasy", "lemon squeezy", "cool beans", "okey dokey",
  "oopsie", "whoopsie", "uh-oh spaghetti", "hold your horses", "buckle up", "hang tight", "sit tight",
  "brain freeze", "thinking cap", "noggin", "brain juice", "brainstorm",
  // internet tics
  "lol", "lmao", "omg", "haha", "hehe", "tbh", "imo", "ngl", "idk", "smh",
] as const;

export const EMOJI = /\p{Extended_Pictographic}/u;

export function bannedHits(line: string): string[] {
  const lower = line.toLowerCase();
  const hits: string[] = BANNED_PHRASES.filter((p) => new RegExp(`(^|[^a-z0-9'])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9'])`).test(lower));
  if (EMOJI.test(line)) hits.push("emoji");
  if (/!{2,}|\?!|!\?/.test(line)) hits.push("stacked punctuation");
  if ((line.match(/!/g) ?? []).length > 1) hits.push("multiple exclamations");
  if (/[A-Z]{4,}/.test(line.replace(/\{[a-z]+\}/g, "").replace(/\b(ATP|DNA|NASA|HTML|ASAP)\b/g, ""))) hits.push("shouting caps");
  return hits;
}
