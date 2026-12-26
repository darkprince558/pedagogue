import katex from "katex";
import "katex/dist/katex.min.css";
import { Fragment } from "react";
import { segmentMath } from "@/lib/math";

/** Prose with `$...$` maths typeset. Anything KaTeX can't read stays as the text that was typed. */
export default function MathText({ children, className }: { children: string; className?: string }) {
  return (
    <span className={className}>
      {segmentMath(children).map((s, i) => {
        if (s.type === "text") return <Fragment key={i}>{s.value}</Fragment>;
        return <Tex key={i} display={s.type === "display"}>{s.value}</Tex>;
      })}
    </span>
  );
}

export function Tex({ children, display = false }: { children: string; display?: boolean }) {
  let html: string;
  try {
    // `trust` stays off, so user-supplied LaTeX can't produce links, images or raw HTML.
    html = katex.renderToString(children, { displayMode: display, throwOnError: true, strict: false, maxExpand: 200, maxSize: 20 });
  } catch {
    return <>{children}</>;
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
