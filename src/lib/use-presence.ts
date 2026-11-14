"use client";

import { useEffect, useState } from "react";
import { ms } from "./motion";

/**
 * Keeps an element mounted long enough to animate out. Pair `state` with a `data-state` attribute styled in
 * motion.css: it starts "closed", turns "open" once the closed styles have painted, and returns to "closed"
 * for the exit duration before `mounted` goes false.
 */
export function usePresence(open: boolean, exit: Parameters<typeof ms>[0] = "--dur-spring-close") {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      let inner = 0;
      const outer = requestAnimationFrame(() => (inner = requestAnimationFrame(() => setShown(true))));
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
      };
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(false);
    const t = setTimeout(() => setMounted(false), ms(exit));
    return () => clearTimeout(t);
  }, [open, exit]);

  return { mounted: mounted || open, state: shown && open ? "open" : "closed" } as const;
}
