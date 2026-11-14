import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { authEnabled, currentUser } from "@/auth";
import { listSessions } from "@/lib/db";
import { DeleteAllButton } from "./SessionActions";

export const metadata: Metadata = { title: "Saved sessions · Pedagogue" };

export default function SessionsPage() {
  return (
    <main className="mx-auto max-w-2xl px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(3rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:py-16">
      <Link href="/" className="-ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--accent)] hover:underline">
        ← Back
      </Link>
      <h1 className="mt-4 text-2xl font-semibold sm:mt-6 sm:text-3xl tracking-tight">Saved sessions</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
        <SessionList />
      </Suspense>
    </main>
  );
}

async function SessionList() {
  if (!authEnabled) return <p className="mt-6 text-zinc-500">Google sign-in isn&apos;t configured on this server, so sessions aren&apos;t saved.</p>;
  const user = await currentUser();
  if (!user) return <p className="mt-6 text-zinc-500">Sign in from the account menu to save and see sessions.</p>;
  const sessions = listSessions(user.id);
  if (!sessions.length) return <p className="mt-6 text-zinc-500">No saved sessions yet. Finish a session to save it here.</p>;
  return (
    <>
      <ul className="mt-6 divide-y divide-black/5 dark:divide-white/10">
        {sessions.map((s) => (
          <li key={s.id}>
            <Link href={`/sessions/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 py-3 hover:opacity-70">
              <span className="min-w-0 truncate font-medium">{s.title || "Untitled session"}</span>
              <span className="shrink-0 text-sm text-zinc-500">{new Date(s.updated_at).toLocaleDateString()}</span>
            </Link>
          </li>
        ))}
      </ul>
      <DeleteAllButton />
    </>
  );
}
