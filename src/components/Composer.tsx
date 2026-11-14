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

  return (
    <form
      className="composer group/composer relative w-full max-w-xl"
      data-filled={value.trim() ? "" : undefined}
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
        className="block max-h-40 w-full resize-none overflow-y-auto bg-transparent px-2 pb-2 pt-1 text-center text-lg leading-relaxed text-zinc-700 caret-[var(--accent)] outline-none placeholder:text-zinc-400 short:text-base dark:text-zinc-200 dark:placeholder:text-zinc-500"
      />
      <span aria-hidden className="composer-line" />
    </form>
  );
}
