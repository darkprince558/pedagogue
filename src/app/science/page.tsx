import type { Metadata } from "next";
import { Page } from "@/components/site/Chrome";
import { ButtonLink } from "@/components/ui";
import { LIMITS, PRINCIPLES, STUDIES } from "@/content/research";

export const metadata: Metadata = { title: "The research", description: "Fourteen studies behind Pedagogue, what each one found, and where the evidence runs out." };

export default function SciencePage() {
  return (
    <Page title="Why explaining works, and where the evidence runs out" intro={<p>Six ideas shaped how Pedagogue behaves. Here is each one, the studies behind it, and their limits.</p>}>
      {PRINCIPLES.map((p) => (
        <section key={p.id} id={p.id} className="scroll-mt-6 border-t-2 border-ink/80 py-8">
          <h2 className="text-balance text-3xl font-bold tracking-tight">{p.heading}</h2>
          <p className="mt-3 text-lg leading-relaxed">{p.body}</p>
          <p className="mt-4 text-lg leading-relaxed">
            <strong className="marker">In Pedagogue:</strong> {p.inApp}
          </p>
          <ul className="mt-5 grid gap-2">
            {p.studies.map((id) => {
              const s = STUDIES.find((x) => x.id === id);
              if (!s) return null;
              return (
                <li key={id}>
                  <details className="rounded-2xl bg-pad px-4">
                    <summary className="min-h-12 cursor-pointer py-3 font-semibold">
                      {s.authors}, {s.year}
                    </summary>
                    <div className="pb-4 leading-relaxed">
                      <p>{s.finding}</p>
                      {s.caveat && <p className="mt-2 text-soft">But: {s.caveat}</p>}
                      <p className="mt-2">
                        <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-pen decoration-2 underline-offset-4">
                          {s.title}
                        </a>
                        <span className="text-soft">, {s.venue}</span>
                      </p>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <section className="border-t-2 border-ink/80 py-8">
        <h2 className="text-3xl font-bold tracking-tight">What we don&apos;t know</h2>
        <ul className="mt-4 grid gap-4 text-lg leading-relaxed">
          {LIMITS.map((l) => (
            <li key={l} className="border-l-4 border-red pl-4">
              {l}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-soft">Summaries are based on the papers&apos; abstracts and published extracts. If you spot an error, please open an issue on GitHub.</p>
      </section>
      <ButtonLink href="/app" kind="solid" className="mt-2">
        Try it on something you&apos;re studying
      </ButtonLink>
    </Page>
  );
}
