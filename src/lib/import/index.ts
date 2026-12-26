/** Reads the files students actually have. Everything happens in the browser; nothing is uploaded from here. */
import { readText } from "./text";
import { ReadError, type Line } from "./types";

export { ReadError, type Line };
export const ACCEPT = ".pdf,.pptx,.docx,.txt,.md,.markdown,.csv,.tsv";
const MAX_BYTES = 60 * 1024 * 1024;

export async function readFile(file: File): Promise<Line[]> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (file.size > MAX_BYTES) throw new ReadError("That file is over 60 MB. Try a smaller one, or one chapter at a time.");
  if (ext === "ppt" || ext === "doc") throw new ReadError(`That's an older kind of ${ext === "ppt" ? "PowerPoint" : "Word"} file. Open it and save it as .${ext}x or PDF.`);
  if (/^(png|jpe?g|heic|webp|gif)$/.test(ext)) throw new ReadError("Pictures of notes can't be read yet. Type the topics below instead.");
  let lines: Line[];
  if (ext === "pdf") lines = await (await import("./pdf")).readPdf(new Uint8Array(await file.arrayBuffer()));
  else if (ext === "pptx") lines = await (await import("./office")).readPptx(new Uint8Array(await file.arrayBuffer()));
  else if (ext === "docx") lines = await (await import("./office")).readDocx(new Uint8Array(await file.arrayBuffer()));
  else if (ext === "csv") lines = readText((await file.text()).replace(/^("[^"\n]*"|[^,"\n]*),/gm, "$1\t"));
  else if (/^(txt|md|markdown|tsv)$/.test(ext) || file.type.startsWith("text/")) lines = readText(await file.text());
  else throw new ReadError("Use a PDF, PowerPoint, Word or text file.");
  if (lines.reduce((n, l) => n + l.text.length, 0) < 20)
    throw new ReadError(ext === "pdf" ? "There's no text in that PDF, only pictures of pages. Type the topics below instead." : "There isn't any text in that file.");
  return lines;
}

export const toText = (lines: Line[]) => lines.map((l) => l.text).join("\n");
