import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run, one } from "@/lib/db";
import { config } from "@/server/config";
import { authMock, headersMock, jsonReq, ORIGIN, req } from "./helpers/request";

vi.mock("@/auth", () => authMock());
vi.mock("next/headers", () => headersMock());

const connect = await import("@/app/api/ai/connect/[kind]/route");
const callback = await import("@/app/api/ai/callback/[kind]/route");
const loopback = await import("@/app/auth/callback/route");
const ai = await import("@/app/api/ai/route");
const listen = await import("@/app/api/listen/route");
const topics = await import("@/app/api/topics/route");
const configRoute = await import("@/app/api/config/route");
const { loadLink, saveLink, newSecret } = await import("@/server/own-ai/store");
const { challengeOf, engineFor } = await import("@/server/own-ai");

type Call = { url: string; init: RequestInit; body: string };
let calls: Call[] = [];
let answer: (c: Call) => Response | Promise<Response>;
const J = (x: unknown, status = 200) => Response.json(x, { status });
const sse = (...events: unknown[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
const DISCOVERY = { issuer: "https://auth.openai.com", authorization_endpoint: "https://auth.openai.com/authorize", token_endpoint: "https://auth.openai.com/token", revocation_endpoint: "https://auth.openai.com/revoke" };

const ownAi = config.ownAi as { chatgptClientId?: string; chatgptModel?: string };
beforeEach(() => {
  calls = [];
  answer = () => J({}, 500);
  ownAi.chatgptClientId = "app_test";
  ownAi.chatgptModel = undefined;
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    const c = { url: String(url), init, body: String(init.body ?? "") };
    if (c.url.endsWith("/openid-configuration")) return J(DISCOVERY);
    calls.push(c);
    return answer(c);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ctx = (kind: string) => ({ params: Promise.resolve({ kind }) });
const cookieOf = (r: Response, name: string) => r.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";
const start = async (kind: string) => {
  const r = await connect.GET(req(`/api/ai/connect/${kind}`), ctx(kind));
  return { r, to: new URL(r.headers.get("location")!), flow: cookieOf(r, "pedagogue_ai_flow") };
};
const finish = (kind: string, query: string, cookie: string) => callback.GET(req(`/api/ai/callback/${kind}?${query}`, { headers: { cookie } }), ctx(kind));
const say = { persona: { topic: "torque" }, messages: [{ role: "user", content: "Torque is a twist." }] };
const linked = async (link: Partial<Parameters<typeof saveLink>[1]> = {}) => {
  const secret = newSecret();
  await saveLink(secret, { kind: "chatgpt", access: "at-1", refresh: "rt-1", clientId: "app_test", model: "m-mini", expiresAt: Date.now() + 3_600_000, ...link });
  return { secret, headers: { cookie: `pedagogue_ai=${secret}` } };
};
const TOKENS = { access_token: "at-9", refresh_token: "rt-9", token_type: "Bearer", expires_in: 3600, scope: "openid offline_access resource.invoke chatgpt.tokens.use.direct" };

describe("OpenRouter", () => {
  it("signs in with PKCE, stores the key encrypted, and runs the listener on it", async () => {
    const { r, to, flow } = await start("openrouter");
    expect(r.headers.getSetCookie()[0]).toMatch(/HttpOnly; SameSite=Lax; Secure/);
    expect(to.origin + to.pathname).toBe("https://openrouter.ai/auth");
    expect(to.searchParams.get("callback_url")).toBe(`${ORIGIN}/api/ai/callback/openrouter`);

    answer = () => J({ key: "sk-or-secret" });
    const done = await finish("openrouter", "code=abc", flow);
    expect(done.headers.get("location")).toBe(`${ORIGIN}/app?ai=connected`);
    const sent = JSON.parse(calls[0].body);
    expect(sent.code).toBe("abc");
    expect(challengeOf(sent.code_verifier)).toBe(to.searchParams.get("code_challenge"));

    const cookie = cookieOf(done, "pedagogue_ai");
    const row = JSON.stringify(await one("SELECT * FROM ai_links ORDER BY used_at DESC"));
    expect(row).not.toContain("sk-or-secret");
    expect(row).not.toContain(cookie.split("=")[1]);

    calls = [];
    answer = () => sse({ choices: [{ delta: { content: '{"u":10,"j":[],"g":""}\nWhat twists?' } }] });
    const reply = await listen.POST(jsonReq("/api/listen", "POST", say, { cookie }), undefined);
    expect(await reply.text()).toContain("What twists?");
    expect(reply.headers.get("x-listener")).toBe("openrouter");
    expect(reply.headers.get("x-usage")).toBeNull();
    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer sk-or-secret");

    const c = await (await configRoute.GET(req("/api/config", { headers: { cookie } }), undefined)).json();
    expect(c).toMatchObject({ llm: "openrouter", usage: null, ownAi: { linked: "openrouter" } });
  });

  it("refuses a callback this browser didn't start", async () => {
    const { flow } = await start("chatgpt");
    for (const [q, c] of [["code=abc", ""], ["code=abc", flow], ["", flow]]) expect((await finish("openrouter", q, c)).headers.get("location")).toContain("ai=failed");
    expect(calls).toHaveLength(0);
  });
});

describe("ChatGPT", () => {
  it("asks for plan use, checks state, and picks a small model", async () => {
    const { to, flow } = await start("chatgpt");
    const q = to.searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ client_id: "app_test", redirect_uri: `${ORIGIN}/api/ai/callback/chatgpt`, resource: "https://api.openai.com/v1", code_challenge_method: "S256" });
    expect(q.get("scope")).toContain("chatgpt.tokens.use.direct");
    expect(q.get("scope")).not.toMatch(/email|profile/);
    expect((await finish("chatgpt", "code=abc&state=other", flow)).headers.get("location")).toContain("ai=failed");
    expect(calls).toHaveLength(0);

    answer = (c) => (c.url.endsWith("/token") ? J(TOKENS) : J({ models: [{ slug: "hidden-mini", visibility: "hide" }, { slug: "big", visibility: "list" }, { slug: "big-mini", visibility: "list" }] }));
    const done = await finish("chatgpt", `code=abc&state=${q.get("state")}`, flow);
    expect(done.headers.get("location")).toBe(`${ORIGIN}/app?ai=connected`);
    expect(Object.fromEntries(new URLSearchParams(calls[0].body))).toMatchObject({ grant_type: "authorization_code", client_id: "app_test", code: "abc", resource: "https://api.openai.com/v1" });
    expect(await loadLink(cookieOf(done, "pedagogue_ai").split("=")[1])).toMatchObject({ kind: "chatgpt", access: "at-9", refresh: "rt-9", model: "big-mini" });
  });

  it("says so when the plan wasn't shared, or the person changed their mind", async () => {
    const { to, flow } = await start("chatgpt");
    answer = () => J({ ...TOKENS, scope: "openid" });
    const done = await finish("chatgpt", `code=abc&state=${to.searchParams.get("state")}`, flow);
    expect(done.headers.get("location")).toContain("ai=noplan");
    expect(cookieOf(done, "pedagogue_ai")).toBe("");
    expect((await finish("chatgpt", "error=access_denied", flow)).headers.get("location")).toContain("ai=cancelled");
  });

  it("isn't offered on a public site without an approved client ID, only on someone's own computer", async () => {
    ownAi.chatgptClientId = undefined;
    expect((await connect.GET(req("/api/ai/connect/chatgpt"), ctx("chatgpt"))).status).toBe(404);
    // A public visitor can't claim to be local.
    expect((await connect.GET(req("/api/ai/connect/chatgpt", { headers: { host: "localhost:3000" } }), ctx("chatgpt"))).status).toBe(404);
    expect((await loopback.GET(req("/auth/callback?code=1"), undefined)).status).toBe(404);

    const local = (path: string, headers: Record<string, string> = {}) => new Request(`http://localhost:3000${path}`, { headers: { host: "localhost:3000", "x-forwarded-for": "::ffff:127.0.0.1", ...headers } });
    const r = await connect.GET(local("/api/ai/connect/chatgpt"), ctx("chatgpt"));
    const to = new URL(r.headers.get("location")!);
    expect(to.searchParams.get("client_id")).toBe("dynamic_agent_client");
    expect(to.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:3000/auth/callback");
    const hop = await loopback.GET(new Request("http://127.0.0.1:3000/auth/callback?code=1&state=s&client_id=app_new", { headers: { host: "127.0.0.1:3000" } }), undefined);
    expect(hop.headers.get("location")).toBe("http://localhost:3000/api/ai/callback/chatgpt?code=1&state=s&client_id=app_new");
    answer = (c) => (c.url.endsWith("/token") ? J(TOKENS) : J({ models: [{ slug: "m", visibility: "list" }] }));
    const done = await callback.GET(local(`/api/ai/callback/chatgpt?code=1&state=${to.searchParams.get("state")}&client_id=app_new`, { cookie: cookieOf(r, "pedagogue_ai_flow") }), ctx("chatgpt"));
    expect(await loadLink(cookieOf(done, "pedagogue_ai").split("=")[1])).toMatchObject({ clientId: "app_new" });
  });

  it("streams through the Responses API, unstored", async () => {
    const { headers } = await linked();
    answer = () => sse({ type: "response.created" }, { type: "response.output_text.delta", delta: '{"u":20,"j":[],"g":""}\nWhy ' }, { type: "response.output_text.delta", delta: "there?" }, { type: "response.completed" });
    expect(await (await listen.POST(jsonReq("/api/listen", "POST", say, headers), undefined)).text()).toContain("Why there?");
    expect(calls[0].url).toBe("https://api.openai.com/v1/responses");
    expect(JSON.parse(calls[0].body)).toMatchObject({ model: "m-mini", store: false, stream: true });

    answer = () => sse({ type: "response.output_text.delta", delta: '{"topics":[{"title":"Torque","quote":"Torque is"},{"title":""},7]}' });
    const t = await topics.POST(jsonReq("/api/topics", "POST", { text: "Torque is a force times a lever arm." }, headers), undefined);
    expect(await t.json()).toEqual({ topics: [{ title: "Torque", quote: "Torque is" }] });
  });

  it("explains a used-up plan, once, without retrying or logging what was said", async () => {
    const { headers } = await linked();
    answer = () => J({ error: { code: "subscription_sharing_usage_limit_exceeded", message: "Torque is a twist." } }, 429);
    const r = await listen.POST(jsonReq("/api/listen", "POST", say, headers), undefined);
    expect([r.status, (await r.json()).code]).toEqual([429, "own_ai_limit"]);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("twist");
  });

  it("doesn't guess ahead on someone's own allowance", async () => {
    const { headers } = await linked();
    expect((await listen.POST(jsonReq("/api/listen", "POST", { ...say, speculative: true }, headers), undefined)).status).toBe(409);
    expect(calls).toHaveLength(0);
  });

  it("refreshes an expired token once, however many requests arrive together", async () => {
    const { secret, headers } = await linked({ expiresAt: Date.now() - 1 });
    answer = async () => (await new Promise((r) => setTimeout(r, 20)), J({ ...TOKENS, access_token: "at-2", refresh_token: "rt-2" }));
    const engines = await Promise.all([1, 2, 3].map(() => engineFor(req("/", { headers }))));
    expect(calls).toHaveLength(1);
    expect(engines.every((e) => typeof e.engine === "object" && e.engine?.token === "at-2")).toBe(true);
    expect(await loadLink(secret)).toMatchObject({ access: "at-2", refresh: "rt-2" });
  });

  it("drops the link when the sign-in has ended, but not when ChatGPT is merely down", async () => {
    const { secret, headers } = await linked({ expiresAt: Date.now() - 1 });
    answer = () => J({}, 503);
    await expect(engineFor(req("/", { headers }))).rejects.toMatchObject({ code: "own_ai_unreachable" });
    expect(await loadLink(secret)).not.toBeNull();
    answer = () => J({ error: "invalid_grant" }, 400);
    await expect(engineFor(req("/", { headers }))).rejects.toMatchObject({ code: "own_ai_ended" });
    expect(await loadLink(secret)).toBeNull();
  });

  it("disconnects here and at ChatGPT", async () => {
    const { secret, headers } = await linked();
    answer = () => new Response(null, { status: 200 });
    const r = await ai.DELETE(req("/api/ai", { method: "DELETE", headers }), undefined);
    expect([r.status, cookieOf(r, "pedagogue_ai")]).toEqual([204, "pedagogue_ai="]);
    expect(await loadLink(secret)).toBeNull();
    expect(new URLSearchParams(calls[0].body).get("token")).toBe("rt-1");
  });
});

describe("stored links", () => {
  it("can't be opened with another secret, or after being tampered with", async () => {
    const { secret } = await linked();
    expect(await loadLink(newSecret())).toBeNull();
    expect(await loadLink("' OR 1=1")).toBeNull();
    await run("UPDATE ai_links SET data = substr(data, 1, 40) || 'AAAA' || substr(data, 45)");
    expect(await loadLink(secret)).toBeNull();
  });
});
