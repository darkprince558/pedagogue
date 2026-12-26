import type { LineVars } from "./types";

const VAR = /\{([a-z]+)\}/g;

export function varsIn(line: string): string[] {
  return [...line.matchAll(VAR)].map((m) => m[1]);
}

/** True when every variable the line uses has a non-empty value. */
export function canFill(line: string, vars: LineVars): boolean {
  return varsIn(line).every((v) => {
    const val = vars[v as keyof LineVars];
    return val !== undefined && val !== null && String(val).trim() !== "";
  });
}

export function fill(line: string, vars: LineVars): string {
  return line.replace(VAR, (whole, name: string) => {
    const val = vars[name as keyof LineVars];
    return val === undefined || val === null ? whole : String(val);
  });
}
