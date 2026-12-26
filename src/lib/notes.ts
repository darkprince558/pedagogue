/** The student's own notes on each topic. They stay in this browser: they are never part of notebook sync. */
const KEY = "pedagogue-notes";
export const MAX_NOTES = 8_000;
const MAX_TOTAL = 2_000_000;

type Notes = Record<string, string>;

function read(): Notes {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export const notesFor = (conceptId: string | undefined | null): string => {
  const n = conceptId ? read()[conceptId] : "";
  return typeof n === "string" ? n : "";
};

/** Saves notes for several topics; an empty string removes them. Returns false when this browser has no room. */
export function saveNotes(changes: Notes): boolean {
  const all = read();
  for (const [id, text] of Object.entries(changes)) {
    // Taken out first, so the topics just worked on are the last to be let go.
    delete all[id];
    if (text.trim()) all[id] = text.slice(0, MAX_NOTES);
  }
  const ids = Object.keys(all);
  let total = ids.reduce((n, id) => n + all[id].length, 0);
  for (const id of ids) {
    if (total <= MAX_TOTAL) break;
    total -= all[id].length;
    delete all[id];
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export const clearNotes = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked, so there was nothing to clear.
  }
};
