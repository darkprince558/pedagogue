import { z } from "zod";
import { ADULT_INDEX, DEFAULT_PERSONA, EXPERTISE, type Persona } from "@/lib/persona";
import { config } from "./config";

const { input } = config;

export const PersonaSchema = z
  .object({
    ageIndex: z.number().int().min(0).max(ADULT_INDEX),
    expertise: z.number().int().min(0).max(EXPERTISE.length - 1),
    topic: z
      .string()
      .max(2_000)
      .transform((t) => t.slice(0, 200)),
    mode: z.enum(["explain", "quiz"]),
  })
  .partial()
  .transform((p): Persona => ({ ...DEFAULT_PERSONA, ...p }));

export const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(input.maxMessageChars),
});

const Messages = z
  .array(MessageSchema)
  .max(input.maxMessages)
  .transform((ms) => ms.filter((m) => m.content.trim()));

export const ListenBody = z
  .object({
    persona: PersonaSchema.optional().transform((p) => p ?? DEFAULT_PERSONA),
    messages: Messages,
    speculative: z.boolean().optional().default(false),
  })
  .refine((b) => b.messages.at(-1)?.role === "user", { message: "Expected a trailing user message.", path: ["messages"] });

export const SummaryBody = z
  .object({
    persona: PersonaSchema.optional().transform((p) => p ?? DEFAULT_PERSONA),
    messages: Messages,
  })
  .refine((b) => b.messages.some((m) => m.role === "user"), { message: "Nothing to summarize yet.", path: ["messages"] });

export const SessionId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid session id");

const shortList = z.array(z.string().max(300)).max(12);

export const SummarySchema = z.object({
  title: z.string().max(200),
  sharpened: z.string().max(4000),
  strengths: shortList,
  gaps: shortList,
  jargon: shortList,
  nextStep: z.string().max(1000),
  offline: z.boolean().optional(),
});

const MetaSchema = z.object({ u: z.number().min(0).max(100).nullable(), j: z.array(z.string().max(100)).max(20), g: z.string().max(300) }).nullable();

const TurnSchema = z.discriminatedUnion("role", [
  z.object({
    id: z.string().max(64),
    role: z.literal("user"),
    text: z.string().max(input.maxMessageChars),
    voice: z.boolean(),
    // Coaching metrics are computed client-side and only rendered back; bound the size, keep the shape loose.
    metrics: z.record(z.string(), z.unknown()).refine((m) => JSON.stringify(m).length <= 8_000, "metrics too large"),
  }),
  z.object({
    id: z.string().max(64),
    role: z.literal("listener"),
    text: z.string().max(2_000),
    meta: MetaSchema,
  }),
]);

export const SaveSessionBody = z.object({
  id: SessionId,
  title: z
    .string()
    .max(2_000)
    .transform((t) => t.slice(0, 200))
    .nullish(),
  persona: PersonaSchema,
  turns: z.array(TurnSchema).max(input.maxTurns),
  summary: SummarySchema.nullish(),
});
