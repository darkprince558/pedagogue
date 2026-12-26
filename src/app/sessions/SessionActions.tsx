"use client";

import { signOut } from "next-auth/react";
import { clearNotes } from "@/lib/notes";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";

/** Asks in place, then deletes. */
function Confirm({ label, question, url, onDone }: { label: string; question: string; url: string; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "asking" | "busy" | "failed">("idle");
  if (state === "idle")
    return (
      <Button kind="plain" className="text-red" onClick={() => setState("asking")}>
        {label}
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center gap-1" role="alert">
      {state === "failed" ? "That didn't work." : question}
      <Button
        kind="plain"
        className="text-red"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const r = await fetch(url, { method: "DELETE" }).catch(() => null);
          if (r?.ok) onDone();
          else setState("failed");
        }}
      >
        {state === "failed" ? "Try again" : "Delete"}
      </Button>
      <Button kind="plain" disabled={state === "busy"} onClick={() => setState("idle")}>
        Keep
      </Button>
    </span>
  );
}

export function DeleteAllButton() {
  const router = useRouter();
  return <Confirm label="Delete all conversations" question="Delete every conversation? This can't be undone." url="/api/sessions" onDone={() => router.refresh()} />;
}

export function DeleteButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Confirm
      label="Delete"
      question="Delete this conversation?"
      url={`/api/sessions/${id}`}
      onDone={() => {
        router.push("/sessions");
        router.refresh();
      }}
    />
  );
}

export function DeleteAccountButton() {
  return (
    <Confirm
      label="Delete my account data"
      question="Delete your notebook, conversations and connected assistants? This can't be undone."
      url="/api/account"
      onDone={() => {
        localStorage.removeItem("pedagogue-notebook");
        clearNotes();
        void signOut({ redirectTo: "/" });
      }}
    />
  );
}
