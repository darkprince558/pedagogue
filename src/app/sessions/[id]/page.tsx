import type { Metadata } from "next";
import { Suspense } from "react";
import { currentUser } from "@/auth";
import MathText from "@/components/MathText";
import { SiteFooter, SiteHeader } from "@/components/site/Chrome";
import { TranscriptList } from "@/components/studio/Panels";
import { getSession } from "@/lib/db";
import { DEFAULT_PERSONA, personaName, type Persona } from "@/lib/persona";
import type { Summary, Turn } from "@/lib/types";
import { DeleteButton } from "../SessionActions";

export const metadata: Metadata = { title: "Conversation", robots: { index: false } };

export default function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-8 sm:px-6 sm:pt-14">
        <Suspense fallback={<p className="text-lg text-soft">Loading…</p>}>
          <SessionDetail params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

async function SessionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const s = user ? await getSession(user.id, id) : null;
  if (!s) return <h1 className="text-3xl font-bold">We couldn&apos;t find that conversation.</h1>;
  const persona = { ...DEFAULT_PERSONA, ...(s.persona as Persona) };
  const summary = s.summary as Summary | null;
  return (
    <>
      <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">{s.title || "Untitled"}</h1>
      <div className="mb-8 mt-2 flex flex-wrap items-center justify-between gap-2 text-lg text-soft">
        Explained to: {personaName(persona)}
        <DeleteButton id={s.id} />
      </div>
      <TranscriptList turns={s.turns as Turn[]} persona={persona} />
      {summary?.sharpened && (
        <details className="mt-10 rounded-3xl border-2 border-dashed border-rule px-5 py-1 open:pb-5">
          <summary className="flex min-h-12 cursor-pointer items-center text-lg font-semibold">Show a full version</summary>
          <p className="text-lg leading-relaxed">
            <MathText>{summary.sharpened}</MathText>
          </p>
        </details>
      )}
    </>
  );
}
