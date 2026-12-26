"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { mergeNotebooks, type Concept } from "./notebook";
import { saveNotes } from "./notes";

/**
 * The notebook lives in this browser first, so it works without an account. When someone is signed in
 * it is merged with the copy on the server, and every later change is sent there too.
 */
const KEY = "pedagogue-notebook";
/** Topics removed while offline, so the next sync doesn't bring them back. */
const GONE_KEY = "pedagogue-notebook-removed";
const EMPTY: Concept[] = [];

function pendingRemovals(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GONE_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function setPendingRemovals(ids: string[]) {
  try {
    localStorage.setItem(GONE_KEY, JSON.stringify([...new Set(ids)].slice(-200)));
  } catch {
    // Not worth interrupting anyone over.
  }
}
async function removeRemote(id: string) {
  const res = await fetch(`/api/notebook/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  if (res && (res.ok || res.status === 404)) setPendingRemovals(pendingRemovals().filter((x) => x !== id));
}

let cache: Concept[] | null = null;
const listeners = new Set<() => void>();
let signedIn = false;
let synced = false;

function read(): Concept[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(raw) ? (raw as Concept[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Concept[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the notebook still works until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
};

async function push(concepts: Concept[]): Promise<Concept[] | null> {
  const res = await fetch("/api/notebook", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ concepts }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const j = (await res.json()) as { concepts?: Concept[] };
  return j.concepts ?? null;
}

export function useNotebook(isSignedIn = false) {
  const concepts = useSyncExternalStore(subscribe, read, () => EMPTY);

  useEffect(() => {
    signedIn = isSignedIn;
    if (!isSignedIn || synced) return;
    synced = true;
    // The server answers with its merged copy, minus anything deleted on another device.
    void (async () => {
      for (const id of pendingRemovals()) await removeRemote(id);
      const merged = await push(read());
      if (merged) write(merged);
      else synced = false;
    })();
  }, [isSignedIn]);

  const saveAll = useCallback((cs: Concept[]) => {
    if (!cs.length) return;
    const ids = new Set(cs.map((c) => c.id));
    write(mergeNotebooks(read().filter((x) => !ids.has(x.id)), cs));
    if (signedIn) void push(cs);
  }, []);
  const save = useCallback((c: Concept) => saveAll([c]), [saveAll]);

  /** Adds topics from a downloaded copy. Where both have a topic, the one changed last is kept. */
  const restore = useCallback((cs: Concept[]) => {
    write(mergeNotebooks(read(), cs));
    if (signedIn) void push(cs);
  }, []);

  const remove = useCallback((id: string) => {
    write(read().filter((x) => x.id !== id));
    saveNotes({ [id]: "" });
    if (!signedIn) return;
    setPendingRemovals([...pendingRemovals(), id]);
    void removeRemote(id);
  }, []);

  return { concepts, save, saveAll, restore, remove };
}
