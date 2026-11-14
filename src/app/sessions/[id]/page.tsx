import Link from "next/link";
import { Suspense } from "react";
import { currentUser } from "@/auth";
import { TranscriptList } from "@/components/Panels";
import { getSession } from "@/lib/db";
import { DEFAULT_PERSONA, personaName, type Persona } from "@/lib/persona";
import type { Summary, Turn } from "@/lib/types";
import { DeleteButton } from "../SessionActions";

export default function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Link href="/sessions" className="text-sm text-[var(--accent)] hover:underline">
        ← Saved sessions
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
        <SessionDetail params={params} />
      </Suspense>
    </main>
  );
}

async function SessionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const s = user ? getSession(user.id, id) : null;
  if (!s) return <p className="mt-6 text-zinc-500">Session not found.</p>;
  const persona = { ...DEFAULT_PERSONA, ...(s.persona as Persona) };
  const summary = s.summary as Summary | null;
  return (
    <>
      <div className="mt-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{s.title || "Untitled session"}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {new Date(s.updated_at).toLocaleString()} · Listener: {personaName(persona)}
          </p>
        </div>
        <DeleteButton id={s.id} />
      </div>
      {summary?.sharpened && (
        <section className="mt-8">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">Sharpened explanation</h2>
          <p className="rounded-2xl bg-black/[0.03] p-4 leading-relaxed dark:bg-white/[0.05]">{summary.sharpened}</p>
        </section>
      )}
      <section className="mt-8">
        <h2 className="mb-4 text-xs font-medium uppercase tracking-wide text-zinc-400">Transcript</h2>
        <TranscriptList turns={s.turns as Turn[]} persona={persona} />
      </section>
    </>
  );
}
