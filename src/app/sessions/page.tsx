import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { authEnabled, currentUser } from "@/auth";
import { Page } from "@/components/site/Chrome";
import { listSessions } from "@/lib/db";
import { DeleteAccountButton, DeleteAllButton } from "./SessionActions";

export const metadata: Metadata = { title: "Past conversations", robots: { index: false } };

export default function SessionsPage() {
  return (
    <Page title="Past conversations">
      <Suspense fallback={<p className="text-lg text-soft">Loading…</p>}>
        <SessionList />
      </Suspense>
    </Page>
  );
}

async function SessionList() {
  await connection(); // sign-in is configured at run time, not when the image is built
  if (!authEnabled) return <p className="text-lg">Accounts aren&apos;t set up on this server, so conversations stay in your browser tab. Your notebook is still saved in this browser.</p>;
  const user = await currentUser();
  if (!user) return <p className="text-lg">Sign in from the settings menu in the app to keep your conversations.</p>;
  const sessions = await listSessions(user.id);
  return (
    <>
      {sessions.length ? (
        <ul className="divide-y-2 divide-rule border-y-2 border-rule">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/sessions/${s.id}`} className="flex min-h-14 items-center justify-between gap-3 px-1 py-3 text-lg hover:bg-pad">
                <span className="min-w-0 truncate font-semibold">{s.title || "Untitled"}</span>
                <span className="shrink-0 text-soft">{new Date(s.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg">No conversations yet.</p>
      )}
      <div className="-ml-3 mt-6 flex flex-wrap gap-2">
        {sessions.length > 0 && <DeleteAllButton />}
        <DeleteAccountButton />
      </div>
    </>
  );
}
