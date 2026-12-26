"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { usePresence } from "@/lib/use-presence";
import { CloseIcon } from "./icons";

const BTN = "press inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-semibold disabled:pointer-events-none disabled:opacity-40";
const KINDS = {
  solid: "bg-pen text-white dark:text-[#14191f] shadow-[0_3px_0_color-mix(in_oklab,var(--accent)_65%,black)] active:translate-y-[3px] active:shadow-none",
  line: "border-2 border-ink/80 bg-card hover:bg-pad",
  plain: "px-3 text-soft hover:bg-ink/5 hover:text-ink",
};
type Kind = keyof typeof KINDS;

export function Button({ kind = "line", className = "", ...p }: ComponentProps<"button"> & { kind?: Kind }) {
  return <button type="button" {...p} className={`${BTN} ${KINDS[kind]} ${className}`} />;
}
export function ButtonLink({ kind = "line", className = "", ...p }: ComponentProps<typeof Link> & { kind?: Kind }) {
  return <Link {...p} className={`${BTN} ${KINDS[kind]} ${className}`} />;
}

export function IconButton({ label, className = "", ...p }: ComponentProps<"button"> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={`press grid size-11 shrink-0 place-items-center rounded-full text-soft hover:bg-ink/5 hover:text-ink ${className}`} />;
}

export function Popover({ open, onClose, children, className = "", origin = "top center" }: { open: boolean; onClose: () => void; children: ReactNode; className?: string; origin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, state } = usePresence(open);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current && !ref.current.contains(t) && !t.closest("[data-popover-trigger]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!mounted) return null;
  return (
    <div
      ref={ref}
      data-state={state}
      style={{ ["--menu-origin" as string]: origin }}
      className={`menu absolute z-30 mt-2 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-2xl border-2 border-ink/80 bg-card p-4 text-left shadow-[0_6px_0_rgb(27_35_48/0.12)] max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:mt-0 max-sm:translate-x-0 ${className}`}
    >
      {children}
    </div>
  );
}

/** Side drawer. Uses the native dialog element, so focus is trapped and returned for free. */
export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { mounted, state } = usePresence(open);
  useEffect(() => {
    if (mounted && ref.current && !ref.current.open) ref.current.showModal();
  }, [mounted]);
  if (!mounted) return null;
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent text-ink backdrop:bg-transparent"
    >
      <div data-state={state} className="backdrop pointer-events-none absolute inset-0 bg-ink/25 dark:bg-black/60" />
      <div data-state={state} className="drawer absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l-2 border-ink/80 bg-card">
        <div className="flex items-center justify-between py-3 pl-6 pr-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <CloseIcon className="size-5" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-8">{children}</div>
      </div>
    </dialog>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
      <span>
        {label}
        {hint && <span className="block text-sm text-soft">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full border-2 border-ink/80 transition-colors ${checked ? "bg-pen" : "bg-ink/10"}`}
      >
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full border-2 border-ink/80 bg-white transition-transform duration-200 ${checked ? "translate-x-5" : ""}`} />
      </button>
    </label>
  );
}

/** A tick drawn with a pen stroke. */
export function Tick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={`pen-draw ${className}`}>
      <path d="M4 13.5 Q7.5 16 9.5 20 Q13.5 10 21 4" pathLength={1} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
