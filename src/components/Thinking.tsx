/** Shown between "you stopped talking" and the first streamed words of the question. */
export default function Thinking({ utterance }: { utterance?: string }) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-label="Listener is thinking">
      {utterance && (
        <p className="line-clamp-2 max-w-xl text-lg leading-relaxed text-zinc-400/80 dark:text-zinc-500/80">&ldquo;{utterance}&rdquo;</p>
      )}
      <div className="flex gap-1.5">
        {[0, 160, 320].map((d) => (
          <span
            key={d}
            className="size-1.5 animate-pulse rounded-full bg-zinc-400 motion-reduce:animate-none dark:bg-zinc-500"
            style={{ animationDelay: `${d}ms`, animationDuration: "1.2s" }}
          />
        ))}
      </div>
    </div>
  );
}
