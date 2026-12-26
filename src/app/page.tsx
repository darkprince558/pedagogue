import type { Metadata } from "next";
import Link from "next/link";
import { TOPICS, topicBySlug } from "@/content/topics";
import Ages from "@/components/site/Ages";
import { SiteFooter, SiteHeader } from "@/components/site/Chrome";
import Comeback from "@/components/site/Comeback";
import Demo from "@/components/site/Demo";
import Film from "@/components/site/Film";
import PadDemo from "@/components/site/PadDemo";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = {
  title: { absolute: "Pedagogue: find out if you really get it" },
  description: "Explain what you're studying to a curious listener. They ask about the part you skipped, check your maths line by line, and bring it back before the exam.",
  alternates: { canonical: "/" },
};

const FAQ = [
  ["Does it just give me the answer?", "No. The listener only asks. If you say something wrong, you're told which claim to look at again, and the correction comes at the end. You can open a full written version then too."],
  ["Is there a person on the other end?", "No, it's software. The drawn listener is usually an AI model playing someone who doesn't know the topic yet. That means it can misjudge you, so treat its score as a rough guide."],
  ["Do I have to talk out loud?", "You can type everything. Talking tends to help more with hard material, if you have somewhere to do it."],
  ["What if I haven't learned it yet?", "Then read it first. Pick your listener before you open the book, because people learn more when they study expecting to teach. The app has a button for exactly this."],
  ["Do I need an account?", "No. Your notebook is kept in your browser. Signing in copies it to your other devices."],
] as const;

export default function Home() {
  const shared = topicBySlug("entropy") ?? TOPICS[0];
  return (
    <>
      <div className="pad-grid border-b-[2.5px] border-ink/80">
        <SiteHeader />
        <main className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12">
          <h1 className="max-w-4xl text-balance text-[2.7rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-7xl">Explain it to an <span className="whitespace-nowrap">eight-year-old.</span> See what you don&apos;t know.</h1>
          <p className="mt-5 max-w-2xl text-xl leading-relaxed">
            Pedagogue gives you someone to explain your coursework to. They ask about the bit you skipped. Try it here, it&apos;s live.
          </p>
          <div className="mt-8">
            <Demo />
          </div>
        </main>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <Film />
      </section>

      <section>
        <Ages topic={shared} />
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-8 px-4 py-16 sm:px-6 sm:py-28 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <h2 className="text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">It reads your working, line by line.</h2>
          <p className="mt-5 text-xl leading-relaxed">
            Every step is checked against the one before it. This one lost something on the way. Fix it, or write your own problem in.
          </p>
          <p className="mt-4 text-lg text-soft">The checking is done with actual algebra in your browser, so no AI is guessing. When it can&apos;t tell, it says so.</p>
        </div>
        <PadDemo />
      </section>

      <section className="border-y-2 border-dashed border-rule bg-pad/60">
        <div className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <h2 className="text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">Then it comes back, before you forget.</h2>
            <p className="mt-5 text-xl leading-relaxed">Whatever you couldn&apos;t answer goes in your notebook. Tell it when the exam is, and it spaces out the next few tries to fit.</p>
            <Link href="/plan" className="mt-5 inline-flex min-h-11 items-center text-xl font-semibold underline decoration-pen decoration-[3px] underline-offset-[6px]">
              Make a plan from your slides or syllabus
            </Link>
          </div>
          <Comeback />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-28">
        <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
          <div>
            <h2 className="text-balance text-4xl font-bold leading-[1.05] tracking-tight">Built on studies, with the caveats left in.</h2>
            <p className="mt-5 text-xl leading-relaxed">
              People who expected to teach what they studied learned more than people who only studied it. In one school, students who practised maths with an ordinary AI chatbot scored 17% lower
              once it was taken away. So this one asks, and leaves the explaining to you.
            </p>
            <Link href="/science" className="mt-5 inline-flex min-h-11 items-center text-xl font-semibold underline decoration-pen decoration-[3px] underline-offset-[6px]">
              Read the research
            </Link>
          </div>
          <div>
            <h2 className="text-balance text-4xl font-bold leading-[1.05] tracking-tight">Already have an AI you use?</h2>
            <p className="mt-5 text-xl leading-relaxed">
              No need for another subscription. Run Pedagogue on an account you already have, or add it to Claude, where it can quiz you on what&apos;s due, plan for your exam and check your
              algebra with the same engine.
            </p>
            <Link href="/connect" className="mt-5 inline-flex min-h-11 items-center text-xl font-semibold underline decoration-pen decoration-[3px] underline-offset-[6px]">
              Use your own AI
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight">Fair questions</h2>
        <div className="mt-4 divide-y-2 divide-rule border-y-2 border-rule">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary className="flex min-h-14 cursor-pointer items-center py-3 text-xl font-semibold">{q}</summary>
              <p className="max-w-[62ch] pb-5 text-lg leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
        <div className="mt-14 text-center">
          <p className="voice text-4xl" style={{ ["--informal" as string]: 90 }}>
            So what are you studying?
          </p>
          <ButtonLink href="/app" kind="solid" className="mt-6 min-h-14 px-8 text-xl">
            Tell them about it
          </ButtonLink>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
