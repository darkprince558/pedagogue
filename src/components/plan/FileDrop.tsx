"use client";

import { useRef, useState, type ReactNode } from "react";
import { ACCEPT } from "@/lib/import";
import { Button } from "../ui";

/** Choose files, or drop them anywhere on the box. */
export default function FileDrop({ onFiles, busy, children }: { onFiles: (files: File[]) => void; busy: boolean; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
      }}
      className={`rounded-3xl border-[2.5px] border-dashed p-6 text-center transition-colors sm:p-8 ${over ? "border-pen bg-pad" : "border-ink/40"}`}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        aria-label="Choose files"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          if (e.target.files?.length) onFiles([...e.target.files]);
          e.target.value = "";
        }}
      />
      <Button kind="solid" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Reading…" : "Choose files"}
      </Button>
      {children}
    </div>
  );
}
