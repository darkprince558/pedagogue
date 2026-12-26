import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { ReadError, type Line } from "./types";

const MAX_PAGES = 400;

export type Piece = { text: string; x: number; y: number; size: number; width: number };

/** Puts a page's scattered pieces of text back into lines, top to bottom as the file lists them. */
export function linesOf(pieces: Piece[]): { text: string; size: number }[] {
  const lines: { text: string; size: number; y: number; end: number }[] = [];
  for (const p of pieces) {
    const last = lines.at(-1);
    // Super- and subscripts sit a little off the line, so allow for half a letter's height.
    if (last && Math.abs(last.y - p.y) < Math.max(last.size, p.size) * 0.5) {
      const gap = p.x - last.end;
      last.text += (gap > p.size * 0.15 && !/\s$/.test(last.text) ? " " : "") + p.text;
      last.end = p.x + p.width;
      if (p.text.trim()) last.size = Math.max(last.size, p.size);
    } else if (p.text.trim()) lines.push({ text: p.text, size: p.size, y: p.y, end: p.x + p.width });
  }
  return lines.map(({ text, size }) => ({ text: text.replace(/\s+/g, " ").trim(), size: Math.round(size * 2) / 2 })).filter((l) => l.text);
}

/** Marks as headings the short lines set larger than the body text, and drops lines repeated on most pages. */
export function withHeadings(pages: { text: string; size: number }[][]): Line[] {
  const letters = new Map<number, number>();
  const seen = new Map<string, number>();
  const key = (t: string) => t.replace(/\d+/g, "#");
  for (const page of pages) {
    for (const l of page) letters.set(l.size, (letters.get(l.size) ?? 0) + l.text.length);
    for (const k of new Set(page.map((l) => key(l.text)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const body = [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const out: Line[] = [];
  for (const page of pages) {
    let above: { size: number; line: Line } | null = null;
    for (const l of page) {
      // Page numbers, and the running header or footer.
      if (/^(page\s*)?\d+(\s*(\/|of)\s*\d+)?$/i.test(l.text) || (pages.length >= 4 && seen.get(key(l.text))! > pages.length * 0.6)) continue;
      const heading = l.size >= body * 1.15 && l.text.length < 110 && /\p{L}{2}/u.test(l.text);
      // A long title wraps onto a second line of the same size.
      if (heading && above && above.size === l.size && above.line.text.length + l.text.length < 110 && !/[.?!:]$/.test(above.line.text)) {
        above.line.text += ` ${l.text}`;
        continue;
      }
      const line = { text: l.text, heading };
      out.push(line);
      above = heading ? { size: l.size, line } : null;
    }
  }
  return out;
}

export async function readPdf(data: Uint8Array): Promise<Line[]> {
  // The "legacy" build is the same code for browsers that are a few years old, which school laptops often are.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const task = pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true, verbosity: 0 });
  try {
    const doc = await task.promise;
    const pages: { text: string; size: number }[][] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      pages.push(
        linesOf(
          (items as TextItem[])
            .filter((t) => "str" in t)
            .map((t) => ({ text: t.str, x: t.transform[4], y: t.transform[5], size: Math.hypot(t.transform[2], t.transform[3]) || t.height, width: t.width })),
        ),
      );
      page.cleanup();
    }
    return withHeadings(pages);
  } catch (e) {
    if ((e as Error).name === "PasswordException") throw new ReadError("That PDF has a password on it. Save a copy without one first.");
    throw new ReadError("That PDF wouldn't open. It may be damaged.");
  } finally {
    void task.destroy();
  }
}
