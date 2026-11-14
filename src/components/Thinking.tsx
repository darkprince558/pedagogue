/**
 * Quiet secondary cue while the listener composes a question.
 * The orb stays the primary focus; we never put a big quote beside the thinking dots.
 */
export default function Thinking({ utterance }: { utterance?: string }) {
  return (
    <div className="flex flex-col items-center gap-2.5" role="status" aria-label="Listener is thinking">
      <div className="flex items-center gap-1.5" aria-hidden>
        {[0, 160, 320].map((d) => (
          <span
            key={d}
            className="size-1.5 animate-pulse rounded-full bg-zinc-400/90 motion-reduce:animate-none dark:bg-zinc-500"
            style={{ animationDelay: `${d}ms`, animationDuration: "1.2s" }}
          />
        ))}
      </div>
      <p className="text-sm text-zinc-400 dark:text-zinc-500">Thinking…</p>
      {utterance ? <p className="sr-only">After: {utterance}</p> : null}
    </div>
  );
}
