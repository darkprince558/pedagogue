"use client";

import { useLayoutEffect, type RefObject } from "react";

/**
 * Typing as a quieter way of talking: a borderless, centred line under the question that grows with the text.
 * Return sends, Shift+Return breaks the line; the orb above doubles as the send button.
 */
export default function Composer({
  value,
  onChange,
  onSubmit,
  onKeystroke,
  disabled,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onKeystroke?: () => void;
  disabled?: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, inputRef]);

  const count = value.trim() ? value.trim().split(/\s+/).length : 0;

  return (
    <form
      className={`composer group/composer relative w-full max-w-xl transition-opacity duration-[var(--dur-base)] ease-[var(--ease-out)] ${disabled ? "opacity-50" : ""}`}
      data-filled={count ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onSubmit();
      }}
    >
      <textarea
        ref={inputRef}
        rows={1}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          onKeystroke?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!disabled && value.trim()) onSubmit();
          } else if (e.key === "Escape") {
            e.currentTarget.blur();
          }
        }}
        placeholder="or type it here"
        aria-label="Type your explanation"
        enterKeyHint="send"
        autoComplete="off"
        spellCheck
        className="block max-h-40 w-full resize-none overflow-y-auto bg-transparent px-14 pb-2 pt-1 text-center text-lg leading-relaxed text-zinc-700 caret-[var(--accent)] outline-none placeholder:text-zinc-400 short:text-base dark:text-zinc-200 dark:placeholder:text-zinc-500"
      />
      <span aria-hidden className="composer-line" />
      {/* Word count and send key mirror each other at the line's ends so the text stays optically centred. */}
      <span
        aria-hidden
        className="composer-end pointer-events-none absolute bottom-2.5 left-0 w-12 text-left text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500"
      >
        {count ? `${count} word${count === 1 ? "" : "s"}` : ""}
      </span>
      <button
        type="submit"
        disabled={disabled || !count}
        tabIndex={count ? 0 : -1}
        aria-label="Send"
        className="composer-end absolute -bottom-1 right-0 grid min-h-11 min-w-11 place-items-center rounded-full text-[var(--accent)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:cursor-default"
      >
        <kbd className="rounded-md border border-current/25 px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none">
          <span className="pointer-coarse:hidden">Send ↵</span>
          <span className="hidden pointer-coarse:inline">Send</span>
        </kbd>
      </button>
    </form>
  );
}
