"use client";

import { useRouter } from "next/navigation";

export function DeleteAllButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        if (!confirm("Delete all saved sessions? This can't be undone.")) return;
        await fetch("/api/sessions", { method: "DELETE" });
        router.refresh();
      }}
      className="mt-6 inline-flex min-h-11 items-center text-sm text-rose-600 hover:underline"
    >
      Delete all sessions
    </button>
  );
}

export function DeleteButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        if (!confirm("Delete this session?")) return;
        await fetch(`/api/sessions/${id}`, { method: "DELETE" });
        router.push("/sessions");
        router.refresh();
      }}
      className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm text-rose-600 hover:underline"
    >
      Delete
    </button>
  );
}
