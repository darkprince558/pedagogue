import { describe, expect, it } from "vitest";
import { trimHistory, type ChatMessage } from "@/server/history";
import { ApiError, assertSameOrigin, readJson } from "@/server/http";
import { clientIp, normalizeIp } from "@/server/ip";
import { ListenBody, SaveSessionBody, SessionId, SummaryBody } from "@/server/schemas";

const user = (content: string): ChatMessage => ({ role: "user", content });
const bot = (content: string): ChatMessage => ({ role: "assistant", content });

describe("request schemas", () => {
  it("accepts a normal listen body and fills persona defaults", () => {
    const b = ListenBody.parse({ messages: [user("hi")] });
    expect(b.persona).toEqual({ ageIndex: 6, expertise: 0, topic: "", mode: "explain" });
    expect(b.speculative).toBe(false);
  });

  it("rejects out-of-range persona values and unknown modes", () => {
    expect(ListenBody.safeParse({ persona: { ageIndex: 99 }, messages: [user("hi")] }).success).toBe(false);
    expect(ListenBody.safeParse({ persona: { expertise: -1 }, messages: [user("hi")] }).success).toBe(false);
    expect(ListenBody.safeParse({ persona: { mode: "admin" }, messages: [user("hi")] }).success).toBe(false);
    expect(ListenBody.safeParse({ persona: { ageIndex: 1.5 }, messages: [user("hi")] }).success).toBe(false);
  });

  it("drops unknown persona fields (no smuggled settings)", () => {
    const b = ListenBody.parse({ persona: { ageIndex: 2, isAdmin: true, limit: 1e9 }, messages: [user("hi")] });
    expect(b.persona).not.toHaveProperty("isAdmin");
    expect(b.persona).not.toHaveProperty("limit");
  });

  it("requires a trailing non-empty user message", () => {
    expect(ListenBody.safeParse({ messages: [] }).success).toBe(false);
    expect(ListenBody.safeParse({ messages: [user("hi"), bot("q?")] }).success).toBe(false);
    expect(ListenBody.safeParse({ messages: [user("hi"), user("   ")] }).success).toBe(true);
    expect(ListenBody.safeParse({ messages: [{ role: "system", content: "x" }] }).success).toBe(false);
  });

  it("caps message length and count", () => {
    expect(ListenBody.safeParse({ messages: [user("a".repeat(12_001))] }).success).toBe(false);
    expect(ListenBody.safeParse({ messages: Array.from({ length: 401 }, () => user("a")) }).success).toBe(false);
  });

  it("truncates long topics rather than rejecting", () => {
    const b = ListenBody.parse({ persona: { topic: "x".repeat(500) }, messages: [user("hi")] });
    expect(b.persona.topic.length).toBe(200);
  });

  it("summary needs at least one user message", () => {
    expect(SummaryBody.safeParse({ messages: [bot("hello?")] }).success).toBe(false);
  });

  it("session ids are short and URL-safe", () => {
    expect(SessionId.safeParse("abc_DEF-123").success).toBe(true);
    for (const bad of ["", "../etc", "a b", "x".repeat(65), "id;DROP TABLE"]) expect(SessionId.safeParse(bad).success).toBe(false);
  });

  it("validates saved sessions", () => {
    const ok = {
      id: "s1",
      title: "Plants",
      persona: { ageIndex: 3 },
      turns: [
        { id: "t1", role: "user", text: "Plants eat light.", voice: true, metrics: { wordCount: 3 } },
        { id: "t2", role: "listener", text: "Why?", meta: { u: 40, j: [], g: "" } },
      ],
    };
    expect(SaveSessionBody.safeParse(ok).success).toBe(true);
    expect(SaveSessionBody.safeParse({ ...ok, turns: [{ id: "t", role: "admin", text: "x" }] }).success).toBe(false);
    expect(SaveSessionBody.safeParse({ ...ok, turns: Array.from({ length: 501 }, () => ok.turns[1]) }).success).toBe(false);
  });
});

describe("trimHistory", () => {
  const opts = { charBudget: 100, keepFirst: 2, maxMessages: 6 };

  it("returns short histories unchanged", () => {
    const h = [user("a"), bot("b"), user("c")];
    expect(trimHistory(h, opts)).toEqual(h);
  });

  it("keeps the opening and the most recent turns within the budget", () => {
    const h = [user("open"), bot("q1")];
    for (let i = 0; i < 20; i++) h.push(user(`u${i}`.padEnd(10, ".")), bot(`b${i}`.padEnd(10, ".")));
    h.push(user("latest"));
    const t = trimHistory(h, opts);
    expect(t[0]).toEqual(user("open"));
    expect(t[1]).toEqual(bot("q1"));
    expect(t.at(-1)).toEqual(user("latest"));
    expect(t.length).toBeLessThanOrEqual(6);
    expect(t.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(100);
    // After the gap, the recent part starts on a user turn.
    expect(t[2].role).toBe("user");
  });

  it("always starts with a user message", () => {
    expect(trimHistory([bot("hi"), user("x")], opts)[0].role).toBe("user");
  });

  it("clips a single oversized latest message to its end", () => {
    const t = trimHistory([user("a".repeat(50) + "b".repeat(100))], opts);
    expect(t[0].content).toBe("b".repeat(100));
  });
});

describe("client IP", () => {
  const h = (xff: string) => new Headers({ "x-forwarded-for": xff });
  it("uses the rightmost entry when exposed directly", () => expect(clientIp(h("1.1.1.1, 2.2.2.2"), 0)).toBe("2.2.2.2"));
  it("skips trusted proxy hops", () => expect(clientIp(h("6.6.6.6, 1.1.1.1, 10.0.0.1"), 2)).toBe("1.1.1.1"));
  it("ignores spoofed left entries behind a proxy", () => expect(clientIp(h("9.9.9.9, 1.1.1.1"), 1)).toBe("1.1.1.1"));
  it("groups IPv6 by /64", () => expect(normalizeIp("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64"));
  it("unwraps IPv4-mapped IPv6", () => expect(normalizeIp("::ffff:10.0.0.1")).toBe("10.0.0.1"));
});

describe("origin check", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost:3000/api/x", { method: "POST", headers: { host: "localhost:3000", ...headers } });
  it("allows same-origin", () => expect(() => assertSameOrigin(req({ origin: "http://localhost:3000" }), [])).not.toThrow());
  it("blocks other origins", () => expect(() => assertSameOrigin(req({ origin: "https://evil.example" }), [])).toThrow(ApiError));
  it("allows configured origins", () => expect(() => assertSameOrigin(req({ origin: "https://app.example" }), ["https://app.example"])).not.toThrow());
  it("blocks cross-site fetch metadata without Origin", () => expect(() => assertSameOrigin(req({ "sec-fetch-site": "cross-site" }), [])).toThrow(ApiError));
  it("allows non-browser clients", () => expect(() => assertSameOrigin(req({}), [])).not.toThrow());
  it("blocks a malformed Origin", () => expect(() => assertSameOrigin(req({ origin: "null" }), [])).toThrow(ApiError));
});

describe("readJson", () => {
  const post = (body: string, type = "application/json") => new Request("http://x/api", { method: "POST", headers: { "content-type": type }, body });
  const status = async (p: Promise<unknown>) => p.then(() => 200, (e: ApiError) => e.status);

  it("parses and validates", async () => {
    await expect(readJson(post(JSON.stringify({ messages: [user("hi")] })), ListenBody)).resolves.toMatchObject({ speculative: false });
  });
  it("415 for non-JSON content types (blocks simple cross-site form posts)", async () => {
    expect(await status(readJson(post("{}", "text/plain"), ListenBody))).toBe(415);
  });
  it("400 for malformed JSON or schema errors", async () => {
    expect(await status(readJson(post("{nope"), ListenBody))).toBe(400);
    expect(await status(readJson(post("{}"), ListenBody))).toBe(400);
  });
  it("413 when the streamed body exceeds the cap", async () => {
    expect(await status(readJson(post(JSON.stringify({ messages: [user("a".repeat(2000))] })), ListenBody, 1000))).toBe(413);
  });
});
