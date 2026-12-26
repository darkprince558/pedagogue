"use client";

import type { MathfieldElement } from "mathlive";
import "mathlive/fonts.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { checkWork, type LineCheck } from "@/lib/math";
import { CloseIcon } from "../icons";
import { Button, IconButton, Tick } from "../ui";

export type WorkLine = { id: string; tex: string };
export const newLine = (tex = ""): WorkLine => ({ id: crypto.randomUUID(), tex });

let loading: Promise<typeof import("mathlive")> | null = null;
function loadEditor() {
  loading ??= import("mathlive").then((m) => {
    // Fonts come from the stylesheet above; key clicks stay silent.
    m.MathfieldElement.fontsDirectory = null;
    m.MathfieldElement.soundsDirectory = null;
    return m;
  });
  return loading;
}

function Field({ value, onChange, onEnter, onDelete, onMove, focus, label }: { value: string; onChange: (v: string) => void; onEnter: () => void; onDelete: () => void; onMove: (d: -1 | 1) => void; focus: boolean; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const cb = useRef({ onChange, onEnter, onDelete, onMove });
  const initial = useRef({ value, focus, label });
  useEffect(() => {
    cb.current = { onChange, onEnter, onDelete, onMove };
  });

  useEffect(() => {
    let dead = false;
    const el = host.current;
    loadEditor().then(({ MathfieldElement }) => {
      if (dead || !el) return;
      const mf = new MathfieldElement();
      mf.value = initial.current.value;
      mf.smartFence = true;
      mf.mathVirtualKeyboardPolicy = "auto";
      mf.setAttribute("aria-label", initial.current.label);
      mf.addEventListener("input", () => cb.current.onChange(mf.value));
      mf.addEventListener("move-out", (e) => {
        const d = (e as CustomEvent<{ direction: string }>).detail.direction;
        if (d === "upward" || d === "downward") cb.current.onMove(d === "upward" ? -1 : 1);
      });
      mf.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            cb.current.onEnter();
          } else if (e.key === "Backspace" && !mf.value) {
            e.preventDefault();
            cb.current.onDelete();
          }
        },
        { capture: true },
      );
      el.replaceChildren(mf);
      mf.menuItems = [];
      field.current = mf;
      if (initial.current.focus) mf.focus();
    });
    return () => {
      dead = true;
      el?.replaceChildren();
      field.current = null;
    };
  }, []);

  useEffect(() => {
    if (field.current && field.current.value !== value) field.current.setValue(value, { silenceNotifications: true });
  }, [value]);
  useEffect(() => {
    if (focus) field.current?.focus();
  }, [focus]);

  return <div ref={host} className="mathfield min-w-0 flex-1" />;
}

/**
 * Working, one step per line, checked as you go. A tick means the line follows from the one above;
 * the note on a doubtful line says where to look and never gives the answer.
 */
export default function MathPad({ lines, onChange, autoFocus = true, className = "" }: { lines: WorkLine[]; onChange: (l: WorkLine[]) => void; autoFocus?: boolean; className?: string }) {
  const [focusId, setFocusId] = useState<string | null>(autoFocus ? (lines.at(-1)?.id ?? null) : null);
  const [settled, setSettled] = useState(lines);

  // Judge once the typing pauses, so half-written lines aren't marked.
  useEffect(() => {
    const t = setTimeout(() => setSettled(lines), 450);
    return () => clearTimeout(t);
  }, [lines]);

  // The on-screen maths keyboard covers the bottom of the page: make room, then bring the current step above it.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off = () => {};
    let dead = false;
    loadEditor().then(() => {
      const kb = window.mathVirtualKeyboard;
      if (dead || !kb) return;
      const fit = () => {
        const h = kb.visible ? kb.boundingRect.height : 0;
        document.body.style.paddingBottom = h ? `${h}px` : "";
        if (h) root.current?.querySelector("li:focus-within")?.scrollIntoView({ block: "center" });
      };
      kb.addEventListener("geometrychange", fit);
      off = () => {
        kb.removeEventListener("geometrychange", fit);
        document.body.style.paddingBottom = "";
      };
    });
    return () => {
      dead = true;
      off();
    };
  }, []);

  const checks = useMemo(() => {
    const filled = settled.filter((l) => l.tex.trim());
    const res = checkWork(filled.map((l) => l.tex));
    return new Map(filled.map((l, i) => [l.id, { tex: l.tex, check: res[i] as LineCheck | undefined }]));
  }, [settled]);

  const insertAfter = (i: number) => {
    const next = lines[i + 1];
    if (next && !next.tex.trim()) return setFocusId(next.id);
    const l = newLine();
    onChange([...lines.slice(0, i + 1), l, ...lines.slice(i + 1)]);
    setFocusId(l.id);
  };
  const removeAt = (i: number) => {
    if (lines.length === 1) return onChange([newLine()]);
    onChange(lines.filter((_, k) => k !== i));
    setFocusId(lines[i - 1]?.id ?? lines[i + 1]?.id ?? null);
  };

  return (
    <div ref={root} className={`pad-grid rounded-xl border-2 border-ink/80 p-2 sm:p-3 ${className}`}>
      <ol className="flex flex-col">
        {lines.map((l, i) => {
          const c = checks.get(l.id);
          const check = c && c.tex === l.tex ? c.check : undefined;
          const flagged = check?.status === "wrong" || check?.status === "warn";
          return (
            <li key={l.id}>
              <div className="flex min-h-12 items-center gap-2" onFocusCapture={() => setFocusId(l.id)}>
                <span className={`grid size-7 shrink-0 place-items-center ${check?.status === "wrong" ? "text-red" : "text-[var(--good)]"}`} aria-hidden>
                  {check?.status === "ok" && <Tick className="size-6" />}
                  {flagged && (
                    <svg viewBox="0 0 24 24" className="pen-draw size-6 text-red">
                      <path d="M12 2.5 A9.5 9 0 1 0 13 2.6" pathLength={1} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                    </svg>
                  )}
                </span>
                <Field value={l.tex} label={`Step ${i + 1}`} focus={focusId === l.id} onChange={(tex) => onChange(lines.map((x) => (x.id === l.id ? { ...x, tex } : x)))} onEnter={() => insertAfter(i)} onDelete={() => removeAt(i)} onMove={(d) => setFocusId(lines[i + d]?.id ?? l.id)} />
                {lines.length > 1 && (
                  <IconButton label={`Remove step ${i + 1}`} onClick={() => removeAt(i)} className="opacity-40 hover:opacity-100 focus-visible:opacity-100">
                    <CloseIcon className="size-4" />
                  </IconButton>
                )}
              </div>
              <p role="status" className={`pl-9 text-[15px] leading-snug ${flagged ? "text-red" : "text-soft"}`}>
                {check && check.status !== "ok" && check.status !== "start" && check.note && <span className="pop-in block pb-2">{check.note}</span>}
                {check?.status === "ok" && <span className="sr-only">Step {i + 1} follows.</span>}
              </p>
            </li>
          );
        })}
      </ol>
      <Button kind="plain" className="ml-6 text-[15px]" onClick={() => insertAfter(lines.length - 1)}>
        Add a step
      </Button>
    </div>
  );
}
