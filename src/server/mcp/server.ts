import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { findTopic, namedTopic, topicBySlug, TOPICS } from "@/content/topics";
import type { Topic } from "@/content/topics/types";
import { coverage } from "@/lib/coverage";
import { checkWork } from "@/lib/math";
import { analyze, coachingTips, paceRange, words } from "@/lib/metrics";
import { INTERVAL_DAYS, newConcept, openEnds, recordAttempt, setNeedBy, toggleLooseEnd, type Concept } from "@/lib/notebook";
import { agenda, daysLeft, examNoon, load, planFor } from "@/lib/plan";
import { ADULT_INDEX, AGE_STOPS, targetGrade } from "@/lib/persona";
import { ApiError } from "../http";
import { dueConcepts, editConcept, findConcept, getConcept, mergeNotebook, readNotebook } from "../notebook";
import type { Scope, TokenUser } from "../oauth/store";
import { EXPERTISE_IDS, listenerBrief, listenerName, personaOf, voiceOf } from "./listener";

/**
 * Pedagogue as tools for another AI. Nothing here calls a language model: the host brings the
 * intelligence, Pedagogue brings the method, the topic library, the checkers and the notebook.
 */

/** Tools that act on someone's notebook, and the scope each needs. The HTTP route enforces this before the SDK runs. */
export const PERSONAL_TOOLS: Record<string, Scope> = {
  whats_due: "notebook:read",
  get_concept: "notebook:read",
  record_explanation: "notebook:write",
  close_loose_end: "notebook:write",
  plan_exam: "notebook:write",
};

/** Deterministic but not free; these get a tighter burst limit. */
export const HEAVY_TOOLS = new Set(["check_work", "review_explanation"]);

const INSTRUCTIONS = `Pedagogue helps people learn by explaining (the Feynman technique).
When the user wants to test or deepen their understanding, call be_the_listener and follow the brief: they explain, you ask one question at a time. Don't lecture.
Use check_work for algebra or calculus steps instead of judging them yourself, and review_explanation for an objective read on something they wrote.
When they have an exam coming up, offer plan_exam.
The notebook tools need the user to sign in. Only record an explanation the user actually gave, in their words.`;

const listenerArgs = {
  listener_age: z.number().int().min(2).max(120).optional().describe("Age of the imagined listener. Sets how they talk. Default 8; 18 or more means an adult."),
  listener_expertise: z.enum(EXPERTISE_IDS).optional().describe("What the listener already knows. Default none."),
};

const Iso = z.string().describe("ISO 8601 time");
const iso = (t: number) => new Date(t).toISOString();

const TopicSummary = z.object({ slug: z.string(), title: z.string(), subject: z.string(), level: z.string() });
const topicSummary = (t: Topic) => ({ slug: t.slug, title: t.title, subject: t.subject, level: t.level });

const ConceptSummary = z.object({
  id: z.string(),
  title: z.string(),
  due_at: Iso,
  exam_at: Iso.nullable(),
  exam: z.string().nullable().describe("The study plan it belongs to"),
  times_explained: z.number(),
  last_understood: z.number().nullable().describe("0-100, how well the listener followed last time"),
  open_loose_ends: z.array(z.object({ id: z.string(), text: z.string() })),
});
const conceptSummary = (c: Concept) => ({
  id: c.id,
  title: c.title,
  due_at: iso(c.dueAt),
  exam_at: c.needBy ? iso(c.needBy) : null,
  exam: c.exam ?? null,
  times_explained: c.attempts.length,
  last_understood: c.attempts.at(-1)?.understood ?? null,
  open_loose_ends: openEnds(c).map((e) => ({ id: e.id, text: e.text })),
});

/** Structured result, with the same data as text for clients that only read text. */
const ok = (data: Record<string, unknown>, text = JSON.stringify(data)): CallToolResult => ({
  structuredContent: data,
  content: [{ type: "text", text }],
});
const failed = (text: string): CallToolResult => ({ isError: true, content: [{ type: "text", text }] });

const resolveTopic = (text: string | undefined): Topic | null => (text ? (topicBySlug(text) ?? findTopic(text) ?? null) : null);

export type McpContext = { origin: string; user: TokenUser | null; accounts: boolean };

export function buildServer(ctx: McpContext): McpServer {
  const server = new McpServer({ name: "pedagogue", title: "Pedagogue", version: "1.0.0", websiteUrl: ctx.origin }, { instructions: INSTRUCTIONS });
  registerPublicTools(server, ctx);
  if (ctx.accounts) registerPersonalTools(server, ctx);
  registerPrompt(server);
  registerTopicList(server);
  return server;
}

const PUBLIC = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Tells ChatGPT which tools work without signing in. */
const NO_AUTH = { securitySchemes: [{ type: "noauth" }] };

function registerPublicTools(server: McpServer, { origin }: McpContext) {
  server.registerTool(
    "find_topics",
    {
      title: "Find topics",
      description:
        "Search Pedagogue's library of STEM topics that come with key points and known misconceptions. Leave out both arguments to list everything. The other tools also accept topics that aren't in the library.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Words from the topic's name, e.g. 'chain rule'"),
        subject: z.string().max(40).optional().describe("math, statistics, physics, chemistry, biology, computing, engineering or economics"),
      },
      outputSchema: { topics: z.array(TopicSummary) },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    ({ query, subject }) => {
      const q = query?.trim().toLowerCase() ?? "";
      const terms = words(q);
      const best = q ? resolveTopic(q) : null;
      const matches = TOPICS.filter((t) => {
        if (subject && t.subject !== subject.trim().toLowerCase()) return false;
        if (!q || t === best) return true;
        const names = [t.title, t.slug.replaceAll("-", " "), ...t.aliases].join(" ").toLowerCase();
        return terms.length > 0 && terms.every((w) => names.includes(w));
      });
      return ok({ topics: matches.sort((a, b) => Number(b === best) - Number(a === best)).map(topicSummary) });
    },
  );

  server.registerTool(
    "get_topic",
    {
      title: "Get a topic",
      description:
        "What a good explanation of one library topic covers, and the misconceptions to watch for. For judging or preparing, not for reading out: the user learns by producing these points themselves.",
      inputSchema: { slug: z.string().max(100).describe("From find_topics") },
      outputSchema: {
        ...TopicSummary.shape,
        key_points: z.array(z.string()),
        misconceptions: z.array(z.object({ wrong: z.string(), right: z.string() })),
        worked_steps: z.array(z.string()).describe("A worked derivation in LaTeX, one line per step. Empty if there isn't one."),
      },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    ({ slug }) => {
      const t = topicBySlug(slug);
      if (!t) return failed(`There is no topic "${slug.slice(0, 60)}". Use find_topics to see what there is.`);
      return ok({
        ...topicSummary(t),
        key_points: t.keyPoints.map((k) => k.point),
        misconceptions: t.misconceptions.map(({ wrong, right }) => ({ wrong, right })),
        worked_steps: t.work ?? [],
      });
    },
  );

  server.registerTool(
    "be_the_listener",
    {
      title: "Be the listener",
      description:
        "Get a short brief for playing Pedagogue's listener yourself: someone of a chosen age and background who asks one question at a time while the user explains a topic. Call this when the user wants to explain something, practise teaching it, or check whether they really understand it. Then follow the brief from your next message on.",
      inputSchema: {
        topic: z.string().max(200).optional().describe("What the user will explain, in their words or a slug from find_topics"),
        ...listenerArgs,
        mode: z.enum(["explain", "quiz"]).optional().describe("explain: ask follow-up questions (default). quiz: say ideas back, sometimes wrongly, for the user to correct."),
      },
      outputSchema: {
        listener: z.string(),
        brief: z.string().describe("Instructions to follow while the user explains"),
        opening_question: z.string(),
        library_topic: z.string().nullable().describe("Slug of the matching library topic, if any"),
      },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    (args) => {
      const persona = personaOf(args);
      const topic = resolveTopic(args.topic);
      const brief = listenerBrief(persona, topic);
      return ok(
        {
          listener: listenerName(persona),
          brief,
          opening_question: topic?.hook[voiceOf(persona)] ?? "What do you want to explain to me?",
          library_topic: topic?.slug ?? null,
        },
        brief,
      );
    },
  );

  server.registerTool(
    "check_work",
    {
      title: "Check maths steps",
      description:
        "Check a chain of maths steps (LaTeX or plain, one per line) with a deterministic checker, not a language model. Says which step stops following from the one before and, where it can, gives a value that shows it. 'unknown' means it couldn't tell, not that the step is wrong. Ask the user about the first bad step rather than fixing it for them.",
      inputSchema: { lines: z.array(z.string().max(400)).min(1).max(30).describe("The working, one step per line, in order") },
      outputSchema: {
        steps: z.array(
          z.object({
            line: z.string(),
            status: z.enum(["start", "ok", "wrong", "warn", "unknown"]),
            note: z.string(),
            kind: z.string().optional().describe("The kind of slip, when it recognises one"),
            witness: z
              .object({ vars: z.record(z.string(), z.number()), left: z.number(), right: z.number() })
              .optional()
              .describe("Values that show the problem"),
          }),
        ),
      },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    ({ lines }) =>
      ok({
        steps: checkWork(lines).map(({ status, note, kind, witness }, i) => ({
          line: lines[i],
          status,
          note,
          ...(kind ? { kind } : {}),
          // JSON has no NaN or infinity; the note already says what went wrong.
          ...(witness && [witness.left, witness.right, ...Object.values(witness.vars)].every(Number.isFinite) ? { witness } : {}),
        })),
      }),
  );

  server.registerTool(
    "review_explanation",
    {
      title: "Review an explanation",
      description:
        "Measure an explanation the user wrote or said: jargon the listener wouldn't know, reading level, filler words, speaking pace, and for library topics which key points were covered. Coverage is keyword-based, so treat 'missing' as something to ask about, not proof it was left out.",
      inputSchema: {
        text: z.string().min(1).max(12_000).describe("The explanation, in the user's own words"),
        topic: z.string().max(200).optional().describe("Topic name or slug. Without a library match there is no coverage."),
        ...listenerArgs,
        duration_seconds: z.number().positive().max(7200).optional().describe("How long it took to say, for pace"),
      },
      outputSchema: {
        listener: z.string(),
        words: z.number(),
        reading_grade: z.number(),
        listener_grade: z.number().describe("Grade level this listener follows comfortably"),
        jargon: z.array(z.string()),
        filler_words: z.number(),
        words_per_minute: z.number().nullable(),
        comfortable_pace: z.array(z.number()).describe("Low and high words per minute for this listener"),
        tips: z.array(z.string()),
        coverage: z
          .object({
            topic: z.string(),
            covered: z.array(z.string()),
            missing: z.array(z.string()),
            possible_misconceptions: z.array(z.object({ wrong: z.string(), right: z.string() })),
          })
          .nullable(),
      },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    ({ text, topic: name, duration_seconds, ...listener }) => {
      const persona = personaOf(listener);
      const grade = targetGrade(persona);
      const m = analyze(text, duration_seconds ? duration_seconds * 1000 : null, grade);
      const topic = resolveTopic(name);
      const c = topic && coverage(topic, text);
      return ok({
        listener: listenerName(persona),
        words: m.wordCount,
        reading_grade: m.grade,
        listener_grade: grade,
        jargon: m.jargon.slice(0, 30),
        filler_words: m.fillers,
        words_per_minute: m.wpm,
        comfortable_pace: paceRange(grade),
        tips: coachingTips(m, grade),
        coverage: c && {
          topic: topic.title,
          covered: topic.keyPoints.filter((k) => c.covered.includes(k.id)).map((k) => k.point),
          missing: topic.keyPoints.filter((k) => c.missing.includes(k.id)).map((k) => k.point),
          possible_misconceptions: topic.misconceptions.filter((m) => c.misconceptions.includes(m.id)).map(({ wrong, right }) => ({ wrong, right })),
        },
      });
    },
  );

  server.registerTool(
    "open_in_pedagogue",
    {
      title: "Open in Pedagogue",
      description:
        "Get a link that opens a topic in the Pedagogue app, set up with the chosen listener, so the user can explain it out loud. Offer it when they'd rather talk than type.",
      inputSchema: {
        topic: z.string().min(1).max(200),
        ...listenerArgs,
        notes: z.string().max(1500).optional().describe("Source notes to bring along. They travel inside the link, so nothing private."),
      },
      outputSchema: { url: z.string() },
      annotations: PUBLIC,
      _meta: NO_AUTH,
    },
    ({ topic: name, notes, ...listener }) => {
      const topic = resolveTopic(name);
      const persona = personaOf({ topic: name, ...listener });
      const url = new URL("/app", origin);
      url.searchParams.set("topic", topic?.slug ?? persona.topic);
      if (listener.listener_age !== undefined) url.searchParams.set("age", persona.ageIndex === ADULT_INDEX ? "adult" : String(AGE_STOPS[persona.ageIndex]));
      if (listener.listener_expertise !== undefined) url.searchParams.set("level", String(persona.expertise));
      // In the fragment, which browsers never send, so notes stay out of server logs.
      if (notes) url.hash = new URLSearchParams({ notes }).toString();
      return ok({ url: url.href }, url.href);
    },
  );
}

const NOT_FOUND = "There is no idea with that id in the notebook. Use whats_due, or record_explanation with a title.";

function registerPersonalTools(server: McpServer, ctx: McpContext) {
  const meta = (scope: Scope) => ({ securitySchemes: [{ type: "oauth2", scopes: [scope] }] });

  /** The route has already turned unauthenticated calls away; this keeps the tools safe on their own too. */
  const asUser = async (work: (userId: string) => Promise<CallToolResult>): Promise<CallToolResult> => {
    if (!ctx.user) return failed("Sign in to Pedagogue to use the notebook.");
    try {
      return await work(ctx.user.userId);
    } catch (err) {
      if (err instanceof ApiError) return failed(err.message);
      console.error("[mcp] personal tool failed", err);
      return failed("Something went wrong with the notebook. Please try again.");
    }
  };

  server.registerTool(
    "whats_due",
    {
      title: "What's due",
      description:
        "The ideas in the user's Pedagogue notebook that are due to be explained again, most overdue first, with their open loose ends. Use it when they ask what to review or study, then offer be_the_listener on the first one.",
      inputSchema: { limit: z.number().int().min(1).max(50).optional().describe("Default 10") },
      outputSchema: { due: z.array(ConceptSummary), total_due: z.number(), next: ConceptSummary.nullable().describe("The next one to come up later") },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: meta("notebook:read"),
    },
    ({ limit }) =>
      asUser(async (userId) => {
        const { due, total, next } = await dueConcepts(userId, limit ?? 10);
        return ok({ due: due.map(conceptSummary), total_due: total, next: next && conceptSummary(next) });
      }),
  );

  server.registerTool(
    "get_concept",
    {
      title: "Get an idea from the notebook",
      description: "One idea from the user's notebook: what they said the last few times, how well it came across, and its loose ends. Useful before they explain it again.",
      inputSchema: { id: z.string().max(64).describe("From whats_due or record_explanation") },
      outputSchema: {
        ...ConceptSummary.shape,
        attempts: z.array(z.object({ at: Iso, listener: z.string(), predicted: z.number().nullable(), understood: z.number().nullable(), explanation: z.string() })),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: meta("notebook:read"),
    },
    ({ id }) =>
      asUser(async (userId) => {
        const c = await getConcept(userId, id);
        if (!c) return failed(NOT_FOUND);
        const attempts = c.attempts
          .slice(-5)
          .reverse()
          .map((a) => ({ at: iso(a.at), listener: a.listener, predicted: a.predicted, understood: a.understood, explanation: a.explanation.slice(0, 2000) }));
        return ok({ ...conceptSummary(c), attempts });
      }),
  );

  server.registerTool(
    "plan_exam",
    {
      title: "Plan for an exam",
      description:
        "Make a study plan in the user's notebook: each topic gets a day to be explained for the first time, spread over the first half of the time left, and then comes back a few times before the exam. Pull the topics from the user's syllabus, notes or past papers, and agree the list with them first. Calling it again with the same exam name adds topics or moves the date.",
      inputSchema: {
        exam: z.string().trim().min(1).max(80).describe("What it's for, e.g. 'Physics midterm'"),
        date: z.iso.date().describe("Exam day, YYYY-MM-DD"),
        topics: z.array(z.string().trim().min(1).max(120)).min(1).max(60).describe("Separate ideas, each explainable in about five minutes, in the order to learn them"),
      },
      outputSchema: { exam: z.string(), exam_at: Iso, topics: z.array(z.object({ id: z.string(), title: z.string(), explain_on: Iso })), busiest_day: z.number().describe("Most explanations on any one day") },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: meta("notebook:write"),
    },
    ({ exam, date, topics }) =>
      asUser(async (userId) => {
        const now = Date.now();
        const at = examNoon(date);
        if (daysLeft(at, now) < 1) return failed("The exam date has to be after today.");
        const { concepts } = await readNotebook(userId);
        const inPlan = concepts.filter((c) => c.exam?.toLowerCase() === exam.toLowerCase());
        const chosen = new Map(inPlan.map((c) => [c.id, c]));
        for (const title of topics) {
          const topic = topicBySlug(title) ?? namedTopic(title);
          const all = [...chosen.values(), ...concepts];
          const have = all.find((c) => c.title.toLowerCase() === title.toLowerCase()) ?? all.find((c) => topic && c.topicSlug === topic.slug);
          const c = have ?? newConcept(crypto.randomUUID(), topic?.slug === title ? topic.title : title, topic?.slug ?? null, now);
          chosen.set(c.id, c);
        }
        const planned = planFor([...chosen.values()], exam, at, now).map((c) => ({ ...c, updatedAt: Math.max(now, (chosen.get(c.id)?.updatedAt ?? 0) + 1) }));
        await mergeNotebook(userId, planned, Math.max(...planned.map((c) => c.updatedAt)));
        return ok({
          exam,
          exam_at: iso(at),
          topics: [...planned].sort((a, b) => a.dueAt - b.dueAt).map((c) => ({ id: c.id, title: c.title, explain_on: iso(c.dueAt) })),
          busiest_day: Math.max(0, ...agenda({ at, concepts: planned }, now).map(load)),
        });
      }),
  );

  server.registerTool(
    "record_explanation",
    {
      title: "Record an explanation",
      description: `Save an explanation the user just gave to their notebook and schedule when to explain it again (${INTERVAL_DAYS.join(", ")} days, wider when it goes well). Adds to the existing idea when the title or library topic matches. Call once per session, after they finish, and only with their agreement. Use their own words, not your rewrite.`,
      inputSchema: {
        title: z.string().trim().min(1).max(200).describe("Short name of the idea, e.g. 'Chain rule'"),
        explanation: z.string().trim().min(1).max(20_000).describe("What the user said, joined together"),
        understood: z.number().min(0).max(100).nullable().optional().describe("How well you, as the listener, followed by the end, 0-100. Leave out if you didn't play the listener."),
        predicted: z.number().min(0).max(100).nullable().optional().describe("How well the user said they knew it beforehand, 0-100, if they told you"),
        listener: z.string().max(100).optional().describe("Who they explained it to, e.g. '8-year-old'"),
        loose_ends: z.array(z.string().trim().min(1).max(300)).max(5).optional().describe("Questions they couldn't answer yet"),
        exam_date: z.iso.date().optional().describe("YYYY-MM-DD, if they need to know it by a date. Reviews are fitted in before it."),
        concept_id: z.string().max(64).optional().describe("Add to this idea instead of matching by title"),
      },
      outputSchema: { ...ConceptSummary.shape, created: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      _meta: meta("notebook:write"),
    },
    (a) =>
      asUser(async (userId) => {
        const topic = topicBySlug(a.title) ?? findTopic(a.title) ?? null;
        const ids = { concept: crypto.randomUUID(), attempt: crypto.randomUUID() };
        const ends = (a.loose_ends ?? []).map((text) => ({ id: crypto.randomUUID(), text }));
        // Noon UTC, so the date is the same day almost everywhere.
        const needBy = a.exam_date ? Date.parse(`${a.exam_date}T12:00:00Z`) : null;
        let created = false;
        const saved = await editConcept(
          userId,
          () => (a.concept_id ? getConcept(userId, a.concept_id) : findConcept(userId, a.title, topic?.slug ?? null)),
          (current, at) => {
            if (!current && a.concept_id) return null;
            created = !current;
            let c = current ?? newConcept(ids.concept, a.title, topic?.slug ?? null, at);
            if (needBy) c = { ...c, needBy };
            c = recordAttempt(
              c,
              {
                id: ids.attempt,
                at,
                predicted: a.predicted ?? null,
                understood: a.understood ?? null,
                words: words(a.explanation).length,
                listener: a.listener ?? "AI assistant",
                explanation: a.explanation,
              },
              ends,
            );
            return needBy ? setNeedBy(c, needBy, at) : c;
          },
        );
        return saved ? ok({ ...conceptSummary(saved), created }) : failed(NOT_FOUND);
      }),
  );

  server.registerTool(
    "close_loose_end",
    {
      title: "Close a loose end",
      description: "Mark one open question in the notebook as answered, once the user has explained it properly. Closing one that is already closed changes nothing.",
      inputSchema: { concept_id: z.string().max(64), loose_end_id: z.string().max(64).describe("From open_loose_ends") },
      outputSchema: ConceptSummary.shape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: meta("notebook:write"),
    },
    ({ concept_id, loose_end_id }) =>
      asUser(async (userId) => {
        const saved = await editConcept(
          userId,
          () => getConcept(userId, concept_id),
          (c, at) => {
            const end = c?.looseEnds.find((e) => e.id === loose_end_id);
            if (!c || !end) return null;
            return end.closedAt ? c : toggleLooseEnd(c, loose_end_id, at);
          },
        );
        return saved ? ok(conceptSummary(saved)) : failed("There is no such loose end. Use get_concept to see them.");
      }),
  );
}

function registerPrompt(server: McpServer) {
  server.registerPrompt(
    "explain-it-to-me",
    {
      title: "Explain it to me",
      description: "You explain a topic; the assistant plays a curious listener and asks one question at a time.",
      argsSchema: {
        topic: z.string().max(200).describe("What you want to explain"),
        listener_age: z.string().max(3).optional().describe("Age of the listener, e.g. 8"),
      },
    },
    ({ topic, listener_age }) => {
      const age = Number.parseInt(listener_age ?? "", 10);
      const persona = personaOf({ topic, listener_age: Number.isFinite(age) ? Math.max(2, Math.min(120, age)) : undefined });
      return { messages: [{ role: "user", content: { type: "text", text: listenerBrief(persona, resolveTopic(topic)) } }] };
    },
  );
}

function registerTopicList(server: McpServer) {
  server.registerResource(
    "topics",
    "pedagogue://topics",
    { title: "Topic library", description: "Every topic with key points and misconceptions, by subject and level.", mimeType: "application/json" },
    (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(TOPICS.map(topicSummary)) }] }),
  );
}
