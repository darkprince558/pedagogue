"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { WorkLine } from "../studio/MathPad";

const MathPad = dynamic(() => import("../studio/MathPad"), { ssr: false, loading: () => <div className="pad-grid min-h-72 rounded-xl border-2 border-ink/80" /> });

/** Dividing by x loses the root x = 0: the checker should say so without giving it away. */
const START: WorkLine[] = [
  { id: "a", tex: "x^2=5x" },
  { id: "b", tex: "x=5" },
];

export default function PadDemo() {
  const [lines, setLines] = useState(START);
  return <MathPad lines={lines} onChange={setLines} autoFocus={false} className="p-3 sm:p-5" />;
}
