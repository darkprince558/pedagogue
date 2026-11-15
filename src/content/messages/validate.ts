import { bannedHits } from "./banned";
import { fill, varsIn } from "./template";
import { COMBO_CONTEXTS, COMBO_MIN, CONTEXTS, SAMPLE_VARS, TIER_COMBOS, type AgeTier, type LineVar, type MessageContext, type TierLibrary } from "./types";

export const normalizeLine = (s: string) => s.toLowerCase().replace(/[^a-z0-9{} ]+/g, " ").replace(/\s+/g, " ").trim();

/** Share of lines in one context that may use "!" or an optional variable, so the fallback pool stays healthy. */
const MAX_EXCLAIM_SHARE = 0.15;
const MAX_OPTIONAL_VAR_SHARE = 0.4;
/** How many lines in one context may open with the same three words. */
const MAX_SAME_OPENING = 3;

function checkLines(where: string, ctx: MessageContext, lines: readonly string[], min: number, issues: string[]) {
  const spec = CONTEXTS[ctx];
  const allowed = new Set<LineVar>([...(("requires" in spec ? spec.requires : []) as LineVar[]), ...(("allows" in spec ? spec.allows : []) as LineVar[])]);
  if (lines.length < min) issues.push(`${where}: ${lines.length} lines, need ${min}`);
  let exclaim = 0;
  let optional = 0;
  const openings = new Map<string, number>();
  for (const line of lines) {
    const vars = varsIn(line);
    for (const v of vars) if (!allowed.has(v as LineVar)) issues.push(`${where}: unknown var {${v}} in "${line}"`);
    if ("requires" in spec) for (const r of spec.requires) if (!vars.includes(r)) issues.push(`${where}: missing {${r}} in "${line}"`);
    if (vars.some((v) => !("requires" in spec && (spec.requires as readonly string[]).includes(v)))) optional++;
    const sample = fill(line, { ...SAMPLE_VARS, claim: "plants need sunlight to grow" });
    if (sample.length > spec.max) issues.push(`${where}: ${sample.length} > ${spec.max} chars: "${line}"`);
    if (line !== line.trim() || /\s{2,}/.test(line)) issues.push(`${where}: stray whitespace in "${line}"`);
    const hits = bannedHits(line);
    if (hits.length) issues.push(`${where}: banned (${hits.join(", ")}) in "${line}"`);
    if (line.includes("!")) exclaim++;
    const open = normalizeLine(line).split(" ").slice(0, 3).join(" ");
    openings.set(open, (openings.get(open) ?? 0) + 1);
  }
  if (lines.length && exclaim / lines.length > MAX_EXCLAIM_SHARE) issues.push(`${where}: ${exclaim}/${lines.length} lines use "!"`);
  if (lines.length && optional / lines.length > MAX_OPTIONAL_VAR_SHARE) issues.push(`${where}: ${optional}/${lines.length} lines depend on optional vars`);
  for (const [open, n] of openings) if (n > MAX_SAME_OPENING) issues.push(`${where}: ${n} lines open with "${open}"`);
}

/** Every rule a tier must pass. Returns human-readable problems; empty means clean. */
export function validateTier(tier: AgeTier, lib: TierLibrary): string[] {
  const issues: string[] = [];
  const seen = new Map<string, string>();
  const dedupe = (where: string, line: string) => {
    const k = normalizeLine(line);
    const prev = seen.get(k);
    if (prev) issues.push(`${where}: duplicate of ${prev}: "${line}"`);
    else seen.set(k, where);
  };
  for (const ctx of Object.keys(CONTEXTS) as MessageContext[]) {
    const lines = lib.base[ctx] ?? [];
    checkLines(`${tier}.${ctx}`, ctx, lines, CONTEXTS[ctx].min, issues);
    lines.forEach((l) => dedupe(`${tier}.${ctx}`, l));
  }
  const combo = TIER_COMBOS[tier];
  for (const [name, set] of Object.entries(lib.combos)) {
    if (name !== combo) issues.push(`${tier}: combo "${name}" can't occur for this tier`);
    for (const ctx of Object.keys(set ?? {})) if (!(COMBO_CONTEXTS as readonly string[]).includes(ctx)) issues.push(`${tier}.${name}: ${ctx} isn't a combo context`);
  }
  for (const ctx of COMBO_CONTEXTS) {
    const lines = lib.combos[combo]?.[ctx] ?? [];
    checkLines(`${tier}.${combo}.${ctx}`, ctx, lines, COMBO_MIN, issues);
    lines.forEach((l) => dedupe(`${tier}.${combo}.${ctx}`, l));
  }
  return issues;
}

/** Lines that appear (after normalising) in more than one tier. */
export function crossTierDuplicates(libs: Record<AgeTier, TierLibrary>): string[] {
  const owner = new Map<string, AgeTier>();
  const dups: string[] = [];
  for (const [tier, lib] of Object.entries(libs) as [AgeTier, TierLibrary][]) {
    const all = [...Object.values(lib.base).flat(), ...Object.values(lib.combos).flatMap((c) => Object.values(c ?? {}).flat())];
    for (const line of new Set(all.map(normalizeLine))) {
      const prev = owner.get(line);
      if (prev && prev !== tier) dups.push(`${prev} & ${tier}: "${line}"`);
      else owner.set(line, tier);
    }
  }
  return dups;
}
