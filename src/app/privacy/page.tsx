import type { Metadata } from "next";
import Link from "next/link";
import { RETENTION_DAYS } from "@/lib/retention";

export const metadata: Metadata = { title: "Privacy · Pedagogue" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(3rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:py-16 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
      <Link href="/" className="-ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--accent)] hover:underline">
        ← Back
      </Link>
      <h1 className="mt-4 text-2xl font-semibold sm:mt-6 sm:text-3xl tracking-tight text-zinc-900 dark:text-white">Privacy &amp; data retention</h1>
      <p className="mt-2 text-sm text-zinc-500">Plain-language summary of what happens to what you say.</p>

      <Section title="Your voice">
        <p>
          We never store audio. Depending on how this server is set up, speech is turned into text by one of the
          following: <strong>Deepgram</strong> (audio streams from your browser straight to Deepgram using a
          60-second token), your <strong>browser&apos;s built-in speech recognition</strong> (in Chrome this sends audio
          to Google; in Safari, to Apple), or <strong>OpenAI Whisper</strong> (a finished recording is relayed through
          our server and discarded once transcribed).
        </p>
      </Section>

      <Section title="Your words">
        <p>
          The text of your explanation is sent to the AI provider configured on this server (OpenAI or Anthropic) to
          generate the listener&apos;s questions and your end-of-session summary. To keep things fast, the app may start
          drafting the next question while you&apos;re still talking, so partial sentences can be sent too. Under their
          API terms these providers don&apos;t train on API data by default and keep it for up to 30 days for abuse
          monitoring.
        </p>
      </Section>

      <Section title="If you don't sign in">
        <p>
          Nothing you say is saved on our server. The conversation lives in your browser tab and disappears when you
          close it or start a new session. Your listener settings and theme are kept in your browser&apos;s local
          storage. We set one anonymous cookie (a random ID) only to enforce the free daily limit; the daily count is
          deleted after 2 days.
        </p>
      </Section>

      <Section title="If you sign in with Google">
        <p>
          We receive your name, email and profile picture from Google and keep them in a signed session cookie. Your
          sessions (transcript, listener settings, summary and pacing stats) are stored in our database so you can
          revisit them. Saved sessions are <strong>automatically deleted {RETENTION_DAYS} days</strong> after you
          last used them. You can delete any session, or all of them, at any time from{" "}
          <Link href="/sessions" className="text-[var(--accent)] hover:underline">
            Saved sessions
          </Link>
          ; deletion is immediate.
        </p>
      </Section>

      <Section title="What we don't do">
        <ul className="list-disc space-y-1 pl-5">
          <li>No ads, no selling or sharing your data, no third-party analytics or trackers.</li>
          <li>No audio recordings are kept, anywhere we control.</li>
          <li>Your transcripts aren&apos;t used to train models.</li>
        </ul>
      </Section>

      <p className="mt-12 text-xs text-zinc-400">This policy describes the app as built; review it before a public launch.</p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-2 text-lg font-semibold text-zinc-900 dark:text-white">{title}</h2>
      {children}
    </section>
  );
}
