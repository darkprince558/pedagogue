import { DEFAULT_PERSONA, ageOf, type Persona } from "@/lib/persona";
import adult from "./adult";
import high from "./high";
import middle from "./middle";
import { listenerProfile } from "./profile";
import six from "./six";
import { canFill, fill } from "./template";
import type { AgeTier, Combo, LineVars, MessageContext, TierLibrary } from "./types";

const LIBRARY: Record<AgeTier, TierLibrary> = { six, middle, high, adult };

export type LineSelector = { tier: AgeTier; combo: Combo };

export function tierFor(p: Pick<Persona, "ageIndex" | "expertise">): LineSelector {
  const profile = listenerProfile(ageOf({ ...DEFAULT_PERSONA, ...p }), p.expertise);
  return { tier: profile.ageTier, combo: profile.combo };
}

/** Combo lines win when the combo has any for this context; otherwise the base tier. */
function pool(sel: LineSelector, ctx: MessageContext): { slot: string; lines: readonly string[] } {
  const lib = LIBRARY[sel.tier];
  const combo = sel.combo === "matched" ? undefined : lib.combos[sel.combo]?.[ctx as keyof NonNullable<TierLibrary["combos"]["young-expert"]>];
  if (combo?.length) return { slot: `${sel.tier}|${sel.combo}|${ctx}`, lines: combo };
  return { slot: `${sel.tier}|base|${ctx}`, lines: lib.base[ctx] };
}

// Shuffle bags: each slot holds the not-yet-shown indices of its pool. Persisted so lines stay fresh across sessions.
type Bag = { n: number; left: number[]; last: number };
const STORAGE_KEY = "pedagogue-lines-v1";
let bags: Record<string, Bag> | null = null;

function load(): Record<string, Bag> {
  if (bags) return bags;
  bags = {};
  try {
    if (typeof localStorage !== "undefined") bags = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
  } catch {}
  return bags!;
}

function persist() {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, JSON.stringify(bags));
  } catch {}
}

function shuffled(n: number, avoidFirst: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  // The bag is drawn from the end; keep the previous bag's last line from opening the new one.
  if (n > 1 && a[n - 1] === avoidFirst) [a[0], a[n - 1]] = [a[n - 1], a[0]];
  return a;
}

function draw(slot: string, lines: readonly string[], vars: LineVars): string | null {
  const ok = (i: number) => canFill(lines[i], vars);
  if (!lines.some((_, i) => ok(i))) return null;
  const all = load();
  let bag = all[slot];
  if (!bag || bag.n !== lines.length || bag.left.some((i) => i >= lines.length)) bag = { n: lines.length, left: [], last: -1 };
  let at = bag.left.findLastIndex(ok);
  if (at < 0) {
    bag.left = shuffled(lines.length, bag.last);
    at = bag.left.findLastIndex(ok);
  }
  const [i] = bag.left.splice(at, 1);
  bag.last = i;
  all[slot] = bag;
  persist();
  return lines[i];
}

/** Next unseen template for this listener and context, with variables left unfilled. */
export function pickTemplate(sel: LineSelector, ctx: MessageContext, vars: LineVars = {}): string {
  const p = pool(sel, ctx);
  const line = draw(p.slot, p.lines, vars);
  if (line !== null || p.slot.includes("|base|")) return line ?? "";
  const base = LIBRARY[sel.tier].base[ctx];
  return draw(`${sel.tier}|base|${ctx}`, base, vars) ?? "";
}

/** The same template every time; used for the server render so hydration matches. */
export function stableTemplate(sel: LineSelector, ctx: MessageContext, vars: LineVars = {}): string {
  const p = pool(sel, ctx);
  return p.lines.find((l) => canFill(l, vars)) ?? LIBRARY[sel.tier].base[ctx].find((l) => canFill(l, vars)) ?? "";
}

export function pickLine(sel: LineSelector, ctx: MessageContext, vars: LineVars = {}): string {
  return fill(pickTemplate(sel, ctx, vars), vars);
}

/** Forget all bag state (tests, or a "reset" in settings). */
export function resetBags() {
  bags = {};
  persist();
}
