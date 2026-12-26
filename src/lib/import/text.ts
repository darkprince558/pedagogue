import type { Line } from "./types";

/**
 * Plain text, Markdown, and flashcards exported from Quizlet or Anki (a term, a tab, its meaning on each line).
 */
export function readText(text: string): Line[] {
  const rows = text.replace(/\r\n?/g, "\n").split("\n").filter((r) => r.trim() && !/^#(separator|html|tags|columns|notetype|deck|guid)\b.*:/i.test(r));
  const cards = rows.filter((r) => /^[^\t]{1,200}\t\s*\S/.test(r)).length;
  if (rows.length > 1 && cards >= rows.length * 0.8)
    return rows.flatMap((r) => {
      const [term, ...rest] = r.split("\t").map(plain);
      return term ? [{ text: term, heading: true }, ...rest.filter(Boolean).map((text) => ({ text, heading: false }))] : [];
    });
  let code = false;
  return rows.flatMap((r) => {
    if (/^\s*```/.test(r)) {
      code = !code;
      return [];
    }
    const h = !code && r.match(/^\s{0,3}#{1,6}\s+(.*?)\s*#*$/);
    const t = (h ? h[1] : r).replace(/\*\*|__/g, "").trim();
    return t ? [{ text: t, heading: !!h }] : [];
  });
}

const plain = (s: string) =>
  s
    .replace(/^"|"$/g, "")
    .replace(/<[^>]{0,500}>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
