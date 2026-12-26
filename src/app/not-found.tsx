import type { Metadata } from "next";
import Listener from "@/components/Listener";
import { SiteHeader } from "@/components/site/Chrome";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader cta={false} />
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-20 text-center">
        <Listener tier="middle" mood="lost" className="w-52" />
        <h1 className="voice mt-4 text-4xl">This page doesn&apos;t exist. Why?</h1>
        <p className="mt-3 text-lg text-soft">The link may be old, or there may be a typo in it.</p>
        <ButtonLink href="/" kind="solid" className="mt-6">
          Go to the front page
        </ButtonLink>
      </main>
    </div>
  );
}
