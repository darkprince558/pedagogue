import { config } from "./config";

export type ChatMessage = { role: "user" | "assistant"; content: string };

/**
 * Fits a conversation into the upstream budget: always the latest message, the first `keepFirst`
 * messages (they establish the topic), then as many recent messages as fit by count and characters.
 * The result starts with a user message, as both providers expect.
 */
export type HistoryBudget = { charBudget: number; keepFirst: number; maxMessages: number };

export function trimHistory(all: ChatMessage[], opts: HistoryBudget = config.input.history): ChatMessage[] {
  const msgs = dropLeadingAssistant(all);
  if (!msgs.length) return msgs;

  const last = msgs[msgs.length - 1];
  const lastClipped = last.content.length > opts.charBudget ? { ...last, content: last.content.slice(-opts.charBudget) } : last;
  let used = lastClipped.content.length;
  if (msgs.length === 1) return [lastClipped];

  const head: ChatMessage[] = [];
  for (const m of msgs.slice(0, Math.min(opts.keepFirst, msgs.length - 1))) {
    if (used + m.content.length > opts.charBudget || head.length + 1 >= opts.maxMessages) break;
    head.push(m);
    used += m.content.length;
  }

  const tail: ChatMessage[] = [];
  for (let i = msgs.length - 2; i >= head.length; i--) {
    const m = msgs[i];
    if (used + m.content.length > opts.charBudget || head.length + tail.length + 2 > opts.maxMessages) break;
    tail.unshift(m);
    used += m.content.length;
  }

  const contiguous = head.length + tail.length === msgs.length - 1;
  // After a gap, start the recent part on a user turn so roles keep alternating.
  const firstUser = tail.findIndex((m) => m.role === "user");
  const recent = contiguous ? tail : firstUser < 0 ? [] : tail.slice(firstUser);
  return dropLeadingAssistant([...head, ...recent, lastClipped]);
}

function dropLeadingAssistant(msgs: ChatMessage[]): ChatMessage[] {
  const i = msgs.findIndex((m) => m.role === "user");
  return i < 0 ? [] : msgs.slice(i);
}
