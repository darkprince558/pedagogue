import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "../Brand";
import { ButtonLink } from "../ui";

const NAV = [
  ["/science", "Research"],
  ["/connect", "Use your own AI"],
  ["/plan", "Exam plan"],
  ["/notebook", "Notebook"],
] as const;

export function SiteHeader({ cta = true }: { cta?: boolean }) {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
      <Brand />
      <nav className="flex items-center gap-1" aria-label="Main">
        {NAV.map(([href, label]) => (
          <Link key={href} href={href} className="hidden min-h-11 items-center rounded-full px-3 hover:bg-ink/5 md:inline-flex">
            {label}
          </Link>
        ))}
        {cta && (
          <ButtonLink href="/app" className="ml-2">
            Open Pedagogue
          </ButtonLink>
        )}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t-2 border-dashed border-rule">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-8 sm:px-6">
        <Brand />
        <nav className="-mx-3 flex flex-wrap" aria-label="Footer">
          {[...NAV, ["/privacy", "Privacy"], ["/terms", "Terms"], ["https://github.com/darkprince558/pedagogue", "Source"]].map(([href, label]) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center px-3 text-soft hover:text-ink">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/** Reading pages: privacy, terms, research. */
export function Page({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-8 sm:px-6 sm:pt-14">
        <h1 className="text-balance text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl">{title}</h1>
        {intro && <div className="mt-4 max-w-[60ch] text-xl leading-relaxed text-soft">{intro}</div>}
        <div className="mt-10">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function Block({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-10 scroll-mt-6">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <div className="mt-3 max-w-[66ch] space-y-4 text-lg leading-relaxed [&_a]:underline [&_a]:decoration-pen [&_a]:decoration-2 [&_a]:underline-offset-4">{children}</div>
    </section>
  );
}
