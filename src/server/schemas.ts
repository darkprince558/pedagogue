import { z } from "zod";
import { ADULT_INDEX, DEFAULT_PERSONA, EXPERTISE, type Persona } from "@/lib/persona";
import { INTERVAL_DAYS } from "@/lib/notebook";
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

/** A small drawing as a data URL. The type is checked here because it is forwarded to the model provider. */
const Sketch = z.string().max(input.maxSketchChars).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/, "Unsupported drawing");
const Notes = z.string().max(20_000).transform((s) => s.slice(0, input.maxNotesChars));

export const ListenBody = z
  .object({
    persona: PersonaSchema.optional().transform((p) => p ?? DEFAULT_PERSONA),
    messages: Messages,
    speculative: z.boolean().optional().default(false),
    notes: Notes.optional(),
    sketch: Sketch.optional(),
  })
  .refine((b) => b.messages.at(-1)?.role === "user", { message: "Expected a trailing user message.", path: ["messages"] });

export const SummaryBody = z
  .object({
    persona: PersonaSchema.optional().transform((p) => p ?? DEFAULT_PERSONA),
    messages: Messages,
    notes: Notes.optional(),
  })
  .refine((b) => b.messages.some((m) => m.role === "user"), { message: "Nothing to summarize yet.", path: ["messages"] });

/** Text of the files someone is importing, to pick out topics. */
export const TopicsBody = z.object({ text: z.string().trim().min(20, "There isn't enough text to find topics in.").max(input.maxImportChars) });

export const SessionId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid session id");

const shortList = z.array(z.string().max(300)).max(12);

export const SummarySchema = z.object({
  title: z.string().max(200),
  sharpened: z.string().max(4000),
  strengths: shortList,
  gaps: shortList,
  corrections: shortList.optional(),
  jargon: shortList,
  nextStep: z.string().max(1000),
  offline: z.boolean().optional(),
});

const MetaSchema = z.object({ u: z.number().min(0).max(100).nullable(), j: z.array(z.string().max(100)).max(20), g: z.string().max(300), e: z.string().max(300).optional() }).nullable();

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

// --- Notebook sync. Mirrors Concept in src/lib/notebook.ts; tests/notebook-store.test.ts fails to compile if they drift. ---

const NotebookId = z.string().regex(/^[A-Za-z0-9_:.-]{1,64}$/, "Invalid id");
export const ConceptId = NotebookId;
const Time = z.number().min(0).max(8_640_000_000_000_000).transform(Math.round);
const Percent = z.number().min(0).max(100).nullable();

export const ConceptSchema = z.object({
  id: NotebookId,
  title: z.string().max(200),
  topicSlug: z.string().max(100).nullable(),
  createdAt: Time,
  updatedAt: Time,
  dueAt: Time,
  stage: z
    .number()
    .int()
    .min(0)
    .max(INTERVAL_DAYS.length - 1),
  needBy: Time.nullable().optional(),
  exam: z.string().max(80).nullable().optional(),
  attempts: z
    .array(
      z.object({
        id: NotebookId,
        at: Time,
        predicted: Percent,
        understood: Percent,
        words: z.number().int().min(0).max(1_000_000),
        listener: z.string().max(100),
        explanation: z.string().max(6_000),
      }),
    )
    .max(40),
  looseEnds: z.array(z.object({ id: NotebookId, text: z.string().max(300), createdAt: Time, closedAt: Time.nullable() })).max(30),
});

export const PutNotebookBody = z.object({ concepts: z.array(ConceptSchema).max(config.notebook.batch) });

export const CreateTokenBody = z.object({
  name: z.string().trim().min(1, "Give the token a name").max(60),
  /** Null means it never expires. */
  expiresInDays: z.number().int().min(1).max(366).nullable().optional().default(365),
});
