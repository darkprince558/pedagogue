"use client";

import { useId, useSyncExternalStore } from "react";
import { pickTemplate, stableTemplate, type LineSelector } from "./picker";
import { canFill, fill } from "./template";
import type { LineVars, MessageContext } from "./types";

const current = new Map<string, { key: string; template: string }>();
const subscribe = () => () => {};

/**
 * A line that stays put across re-renders and changes when the listener, context, the set of
 * supplied variables, or `refresh` changes. The server render and hydration use a fixed line so
 * markup matches; the shuffled pick takes over right after.
 */
export function useLine(sel: LineSelector, ctx: MessageContext, vars: LineVars = {}, refresh: unknown = ""): string {
  const id = useId();
  const supplied = Object.keys(vars)
    .filter((k) => canFill(`{${k}}`, vars))
    .sort()
    .join(",");
  const key = `${sel.tier}|${sel.combo}|${ctx}|${supplied}|${String(refresh)}`;
  const template = useSyncExternalStore(
    subscribe,
    () => {
      const held = current.get(id);
      if (held?.key === key) return held.template;
      const template = pickTemplate(sel, ctx, vars);
      current.set(id, { key, template });
      return template;
    },
    () => stableTemplate(sel, ctx, vars),
  );
  return fill(template, vars);
}
