import { strFromU8, unzip } from "fflate";
import { ReadError, type Line } from "./types";

/** PowerPoint and Word files are zips of XML. We only need their paragraphs, so a small reader does it. */
const MAX_XML = 60 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? all;
    const n = dec ? Number(dec) : parseInt(hex, 16);
    return n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });

/** Text runs (and the characters inside equations) of one paragraph. */
const textOf = (xml: string) =>
  [...xml.matchAll(/<(?:a|w|m):t(?:\s[^>]*)?>([^<]*)<\/(?:a|w|m):t>|<(?:w:tab|w:br|a:br)(?:\s[^>]*)?\/>/g)]
    .map((m) => (m[1] === undefined ? " " : decode(m[1])))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

function open(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Record<string, string>> {
  let total = 0;
  return new Promise((resolve, reject) =>
    unzip(
      bytes,
      // The sizes are the file's own claim, but fflate won't write past them.
      { filter: (f) => wanted(f.name) && (total += f.originalSize) < MAX_XML },
      (err, files) => (err ? reject(new ReadError("That file looks damaged. Try saving it again, or as a PDF.")) : resolve(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)])))),
    ),
  );
}

const slideNumber = (name: string) => Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);

export async function readPptx(bytes: Uint8Array): Promise<Line[]> {
  const files = await open(bytes, (n) => /^ppt\/(slides\/slide\d+\.xml|presentation\.xml|_rels\/presentation\.xml\.rels)$/.test(n));
  // Slides are numbered in the order they were made; the presentation lists them in the order they're shown.
  const targets = new Map([...(files["ppt/_rels/presentation.xml.rels"] ?? "").matchAll(/<Relationship\s[^>]*>/g)].map(([r]) => [r.match(/\bId="([^"]+)"/)?.[1], `ppt/${r.match(/\bTarget="(?:\/ppt\/)?([^"]+)"/)?.[1]}`]));
  const shown = [...(files["ppt/presentation.xml"] ?? "").matchAll(/<p:sldId\s[^>]*r:id="([^"]+)"/g)].map((m) => targets.get(m[1]) ?? "").filter((n) => files[n]);
  const slides = shown.length ? shown : Object.keys(files).filter((n) => n.startsWith("ppt/slides/")).sort((a, b) => slideNumber(a) - slideNumber(b));
  return slides.flatMap((name) => {
    const lines: Line[] = [];
    for (const [shape] of files[name].matchAll(/<p:(sp|graphicFrame)(?:\s[^>]*)?>[\s\S]*?<\/p:\1>/g)) {
      const paragraphs = [...shape.matchAll(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g)].map(([p]) => textOf(p)).filter(Boolean);
      if (/<p:ph[^>]*type="(sldNum|dt|ftr)"/.test(shape)) continue;
      if (/<p:ph[^>]*type="(title|ctrTitle)"/.test(shape)) {
        if (paragraphs.length) lines.unshift({ text: paragraphs.join(" "), heading: true });
      } else lines.push(...paragraphs.map((text) => ({ text, heading: false })));
    }
    return lines;
  });
}

export async function readDocx(bytes: Uint8Array): Promise<Line[]> {
  const files = await open(bytes, (n) => n === "word/document.xml");
  return [...(files["word/document.xml"] ?? "").matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].flatMap(([p]) => {
    const text = textOf(p);
    // Word names its styles in the user's language, but the built-in heading ids mostly start like this.
    return text ? [{ text, heading: text.length < 120 && /<w:pStyle w:val="(Heading|Title|berschrift|Titre|Ttulo)\w*"/.test(p) }] : [];
  });
}
