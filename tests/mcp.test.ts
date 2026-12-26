import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { as, authMock, headersMock, ORIGIN, req, state } from "./helpers/request";

vi.mock("@/auth", () => authMock());
vi.mock("next/headers", () => headersMock());

const mcp = await import("@/app/api/mcp/route");
const { createPersonalToken, issueCode } = await import("@/server/oauth/store");
const { mergeNotebook } = await import("@/server/notebook");
const { newConcept } = await import("@/lib/notebook");
const { TOPICS } = await import("@/content/topics");

const RESOURCE = `${ORIGIN}/api/mcp`;
const handlers: Record<string, (r: Request) => Promise<Response>> = mcp as never;

/** The real SDK client, with `fetch` wired straight into the route handlers. */
async function connect(token?: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(RESOURCE), {
      requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
      fetch: async (url, init) => {
        const headers = Object.fromEntries(new Headers(init?.headers));
        return handlers[init?.method ?? "GET"](req(new URL(url).pathname, { method: init?.method, body: init?.body, headers }));
      },
    }),
  );
  return client;
}
const tokenFor = async (user: string) => (await createPersonalToken(user, "test", 30, RESOURCE))!.token;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  mcp.POST(
    req("/api/mcp", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    }),
  );
const call = (name: string, args = {}) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
type Data = Record<string, never>;
const data = (r: unknown) => (r as { structuredContent: Data }).structuredContent;

beforeEach(() => {
  state.enabled = true;
  as(null);
});

describe("public tools, no account", () => {
  it("lists tools with titles, annotations and output schemas", async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["be_the_listener", "check_work", "close_loose_end", "find_topics", "get_concept", "get_topic", "open_in_pedagogue", "plan_exam", "record_explanation", "review_explanation", "whats_due"].sort(),
    );
    for (const t of tools) {
      expect(t.title && t.description && t.outputSchema && t.annotations, t.name).toBeTruthy();
      expect(t.annotations?.readOnlyHint, t.name).toBe(!["record_explanation", "close_loose_end", "plan_exam"].includes(t.name));
    }
  });

  it("finds a topic and turns it into a listener brief", async () => {
    const client = await connect();
    const topic = TOPICS[0];
    const all = data(await client.callTool({ name: "find_topics", arguments: {} })) as unknown as { topics: { slug: string }[] };
    expect(all.topics).toHaveLength(TOPICS.length);
    const found = data(await client.callTool({ name: "find_topics", arguments: { query: topic.title } })) as unknown as { topics: { slug: string }[] };
    expect(found.topics[0].slug).toBe(topic.slug);
    const got = data(await client.callTool({ name: "get_topic", arguments: { slug: topic.slug } })) as unknown as { key_points: string[] };
    expect(got.key_points).toHaveLength(topic.keyPoints.length);

    const brief = data(await client.callTool({ name: "be_the_listener", arguments: { topic: topic.slug, listener_age: 8 } })) as unknown as { brief: string; library_topic: string };
    expect(brief.library_topic).toBe(topic.slug);
    expect(brief.brief).toContain("exactly ONE");
    expect(brief.brief).toContain(topic.keyPoints[0].point);
    const unknown = await client.callTool({ name: "be_the_listener", arguments: { topic: "my cat's daily schedule" } });
    expect(data(unknown)).toMatchObject({ library_topic: null });
    expect((await client.callTool({ name: "get_topic", arguments: { slug: "nope" } })).isError).toBe(true);
  });

  it("checks work, reviews text and builds a link", async () => {
    const client = await connect();
    const work = data(await client.callTool({ name: "check_work", arguments: { lines: ["2x + 4 = 10", "2x = 6", "x = 4"] } })) as unknown as { steps: { status: string }[] };
    expect(work.steps).toHaveLength(3);
    expect(work.steps.map((s) => s.status)).toEqual(["start", "ok", "wrong"]);

    const review = data(
      await client.callTool({ name: "review_explanation", arguments: { text: "Um, mitochondria perform oxidative phosphorylation in eukaryotic cells every day.", topic: TOPICS[0].slug, duration_seconds: 5 } }),
    ) as unknown as { jargon: string[]; words_per_minute: number; coverage: { missing: string[] } };
    expect(review.jargon).toContain("phosphorylation");
    expect(review.words_per_minute).toBeGreaterThan(0);
    expect(review.coverage.missing.length).toBeGreaterThan(0);

    const { url } = data(await client.callTool({ name: "open_in_pedagogue", arguments: { topic: TOPICS[0].title, listener_age: 40, listener_expertise: "college", notes: "a&b" } })) as unknown as { url: string };
    expect(url).toBe(`${ORIGIN}/app?topic=${TOPICS[0].slug}&age=adult&level=3#notes=a%26b`);
  });

  it("offers a prompt and the topic list", async () => {
    const client = await connect();
    const p = await client.getPrompt({ name: "explain-it-to-me", arguments: { topic: "tides", listener_age: "5" } });
    expect(JSON.stringify(p.messages)).toContain("5-year-old");
    const r = await client.readResource({ uri: "pedagogue://topics" });
    expect(JSON.parse((r.contents[0] as { text: string }).text)).toHaveLength(TOPICS.length);
  });

  it("works on a server without sign-in, minus the notebook tools", async () => {
    state.enabled = false;
    const { tools } = await (await connect("whatever")).listTools();
    expect(tools.map((t) => t.name)).not.toContain("whats_due");
    expect(tools).toHaveLength(6);
  });
});

describe("signing in", () => {
  it("answers a personal tool with a 401 that leads to sign-in", async () => {
    const res = await post(call("whats_due"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(res.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
    expect((await post([call("find_topics"), call("whats_due")])).status).toBe(401);
    await expect((await connect()).callTool({ name: "whats_due", arguments: {} })).rejects.toThrow();
  });

  it("answers ChatGPT with a tool-level challenge", async () => {
    const res = await post(call("whats_due"), { "user-agent": "openai-mcp/1.0.0" });
    expect(res.status).toBe(200);
    const { result } = await res.json();
    expect(result.isError).toBe(true);
    expect(result._meta["mcp/www_authenticate"][0]).toContain("resource_metadata=");
  });

  it("refuses bad tokens, even for public tools", async () => {
    const res = await post(call("find_topics"), { authorization: `Bearer pdg_at_${"x".repeat(43)}` });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("asks for more permission when the token is read-only", async () => {
    const { redeemCode } = await import("@/server/oauth/store");
    const { createHash } = await import("node:crypto");
    const verifier = "v".repeat(43);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const redirectUri = "https://a.test/cb";
    const code = await issueCode("reader", { clientId: "c", clientName: "C", redirectUri, challenge, scopes: ["notebook:read"], resource: RESOURCE });
    const { access_token } = await redeemCode({ code, clientId: "c", redirectUri, verifier });
    const auth = { authorization: `Bearer ${access_token}` };
    expect((await post(call("whats_due"), auth)).status).toBe(200);
    const res = await post(call("record_explanation", { title: "x", explanation: "y" }), auth);
    expect(res.status).toBe(403);
    expect(res.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });
});

describe("the notebook tools", () => {
  it("records, finds, reads and tidies up an idea", async () => {
    const client = await connect(await tokenFor("nora"));
    const first = data(
      await client.callTool({
        name: "record_explanation",
        arguments: { title: "Why the sky is blue", explanation: "Blue light bounces more.", understood: 80, loose_ends: ["Why not violet?"], exam_date: "2099-06-01" },
      }),
    ) as unknown as { id: string; created: boolean; exam_at: string; open_loose_ends: { id: string }[] };
    expect(first).toMatchObject({ created: true, times_explained: 1, exam_at: "2099-06-01T12:00:00.000Z" });
    const again = data(await client.callTool({ name: "record_explanation", arguments: { title: "why the SKY is blue", explanation: "Short waves scatter." } }));
    expect(again).toMatchObject({ id: first.id, created: false, times_explained: 2 });

    const closed = await client.callTool({ name: "close_loose_end", arguments: { concept_id: first.id, loose_end_id: first.open_loose_ends[0].id } });
    expect(data(closed)).toMatchObject({ open_loose_ends: [] });
    const repeat = await client.callTool({ name: "close_loose_end", arguments: { concept_id: first.id, loose_end_id: first.open_loose_ends[0].id } });
    expect(data(repeat)).toMatchObject({ open_loose_ends: [] });

    const got = data(await client.callTool({ name: "get_concept", arguments: { id: first.id } })) as unknown as { attempts: { explanation: string }[] };
    expect(got.attempts.map((a) => a.explanation)).toEqual(["Short waves scatter.", "Blue light bounces more."]);
  });

  it("shows what is due", async () => {
    await mergeNotebook("dora", [newConcept("d1", "Tides", null, 1)]);
    const client = await connect(await tokenFor("dora"));
    expect(data(await client.callTool({ name: "whats_due", arguments: {} }))).toMatchObject({ total_due: 1, due: [{ id: "d1", title: "Tides" }] });
  });

  it("never crosses accounts", async () => {
    await mergeNotebook("victim", [newConcept("secret", "Private", null, 1)]);
    const client = await connect(await tokenFor("thief"));
    expect((await client.callTool({ name: "get_concept", arguments: { id: "secret" } })).isError).toBe(true);
    expect((await client.callTool({ name: "record_explanation", arguments: { title: "x", explanation: "y", concept_id: "secret" } })).isError).toBe(true);
    expect((await client.callTool({ name: "close_loose_end", arguments: { concept_id: "secret", loose_end_id: "e" } })).isError).toBe(true);
    expect(data(await client.callTool({ name: "whats_due", arguments: {} }))).toMatchObject({ total_due: 0 });
  });
});

describe("the endpoint", () => {
  it("has no GET stream or sessions, and answers preflight", async () => {
    for (const method of ["GET", "DELETE"] as const) {
      const res = await mcp[method](req("/api/mcp", { method }));
      expect([res.status, res.headers.get("allow")]).toEqual([405, "POST, OPTIONS"]);
    }
    const pre = mcp.OPTIONS();
    expect([pre.status, pre.headers.get("access-control-allow-origin")]).toEqual([204, "*"]);
    expect(pre.headers.get("access-control-allow-headers")).toContain("Authorization");
  });

  it("rejects junk, oversized bodies, huge batches and floods", async () => {
    expect((await post("{nope")).status).toBe(400);
    expect((await post(JSON.stringify(call("find_topics", { query: "x".repeat(300_000) })))).status).toBe(413);
    expect((await post(Array.from({ length: 11 }, () => call("find_topics")))).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    let last = 200;
    for (let i = 0; i < 400 && last !== 429; i++) last = (await post("null", { "x-forwarded-for": "198.51.100.77" })).status;
    expect(last).toBe(429);
  });
});

describe("plan_exam", () => {
  const date = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const plan = async (c: Client, args: object) => c.callTool({ name: "plan_exam", arguments: args as never });

  it("spreads topics out, reuses what's in the notebook, and can be called again to move the date", async () => {
    await mergeNotebook("planner", [newConcept("have", "Torque", "torque", 1)]);
    const c = await connect(await tokenFor("planner"));
    const first = data(await plan(c, { exam: "Midterm", date: date(20), topics: ["Torque", "Energy levels", "Tides"] })) as unknown as { topics: { id: string; title: string; explain_on: string }[]; busiest_day: number };
    expect(first.topics.map((t) => t.title)).toEqual(["Torque", "Energy levels", "Tides"]);
    expect(first.topics[0].id).toBe("have");
    expect(new Set(first.topics.map((t) => t.explain_on.slice(0, 10))).size).toBe(3);
    expect(first.busiest_day).toBeGreaterThan(0);

    const again = data(await plan(c, { exam: "midterm", date: date(30), topics: ["Entropy", "Tides"] })) as unknown as typeof first;
    expect(again.topics).toHaveLength(4);
    expect(again.topics.map((t) => t.id)).toEqual(expect.arrayContaining(first.topics.map((t) => t.id)));
    const { due } = data(await c.callTool({ name: "whats_due", arguments: {} })) as unknown as { due: { exam: string; exam_at: string }[] };
    expect(due[0]).toMatchObject({ exam: "midterm", exam_at: `${date(30)}T12:00:00.000Z` });
  });

  it("won't plan for a day that has gone", async () => {
    const r = await plan(await connect(await tokenFor("planner2")), { exam: "X", date: date(-1), topics: ["Torque"] });
    expect(r.isError).toBe(true);
  });
});
