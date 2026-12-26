import Link from "next/link";

/** The mark: the listener's face, small enough to be a full stop. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <path d="M15.6 2.5C22.9 2.2 28 8.3 28.6 16.4 29.1 24 25.6 29.6 20.5 29.6H11.4C6 29.6 2.9 24 3.3 16.2 3.8 8.4 8.6 2.8 15.6 2.5Z" fill="#ffd23f" stroke="#1b2330" strokeWidth="2.4" />
      <ellipse cx="11.2" cy="14.6" rx="2" ry="2.6" fill="#1b2330" />
      <ellipse cx="20.8" cy="14.6" rx="2" ry="2.6" fill="#1b2330" />
      <path d="M12 21.4Q16 24.6 20 21.4" fill="none" stroke="#1b2330" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2 text-[1.3rem] font-bold tracking-tight">
      <Mark className="size-8" />
      Pedagogue
    </Link>
  );
}
