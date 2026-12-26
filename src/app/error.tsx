"use client";

import { useEffect } from "react";
import Listener from "@/components/Listener";
import { Button, ButtonLink } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Listener tier="middle" mood="lost" className="w-48" />
      <h1 className="mt-4 text-3xl font-bold tracking-tight">Something broke on our side.</h1>
      <p className="mt-2 text-lg text-soft">What you&apos;ve said so far is still in this tab.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button kind="solid" onClick={retry}>
          Try again
        </Button>
        <ButtonLink href="/app">Back to the start</ButtonLink>
      </div>
    </main>
  );
}
