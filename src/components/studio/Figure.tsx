"use client";

import type { ComponentProps } from "react";
import type { Persona } from "@/lib/persona";
import type { Look } from "@/lib/settings";
import Listener, { type Mood } from "../Listener";
import Orb, { type OrbMode } from "../Orb";
import { figureOf } from "./people";

const MODE: Record<Mood, OrbMode> = { idle: "idle", listening: "listening", thinking: "asking", lost: "idle", partly: "idle", got: "idle" };
const FELT: Record<Mood, number | null> = { idle: null, listening: null, thinking: null, lost: 15, partly: 55, got: 85 };
const QUIET = { current: 0 };

/** The listener in whichever look the person picked: the character, or the orb, which you tap to talk. */
export default function Figure({
  look,
  persona,
  mood,
  level = QUIET,
  lookAt,
  orb,
  className,
}: { look: Look; persona: Persona; mood: Mood; orb?: Pick<ComponentProps<typeof Orb>, "onClick" | "disabled" | "label"> } & Pick<ComponentProps<typeof Listener>, "level" | "lookAt" | "className">) {
  if (look === "orb") return <Orb {...orb} mode={MODE[mood]} comprehension={FELT[mood]} level={level} className={className} />;
  return <Listener {...figureOf(persona)} mood={mood} level={level} lookAt={lookAt} className={className} />;
}
