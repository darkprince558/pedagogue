import { createHash, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "@/lib/db";
import { config } from "@/server/config";
import { as, authMock, formReq, headersMock, jsonReq, ORIGIN, req, state } from "./helpers/request";

vi.mock("@/auth", () => authMock());
vi.mock("next/headers", () => headersMock());
vi.hoisted(() => {
  process.env.AUTH_SECRET = "test-secret";
});

const register = await import("@/app/api/oauth/register/route");
const token = await import("@/app/api/oauth/token/route");
const revoke = await import("@/app/api/oauth/revoke/route");
const decision = await import("@/app/api/oauth/decision/route");
const tokens = await import("@/app/api/tokens/route");
const account = await import("@/app/api/account/route");
const resourceMeta = await import("@/app/.well-known/oauth-protected-resource/[[...path]]/route");
const serverMeta = await import("@/app/.well-known/oauth-authorization-server/route");
const { checkAuthorize, openConsent, signConsent } = await import("@/server/oauth/authorize");
const { clientIdUrl, isPublicAddress, metadataClient, parseClientMetadata, publicOnlyLookup } = await import("@/server/oauth/client-metadata");
const { redirectMatches } = await import("@/server/oauth/redirects");
const { verifyToken } = await import("@/server/oauth/store");

const RESOURCE = `${ORIGIN}/api/mcp`;
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

async function newClient(redirectUris = [CALLBACK], name = "Claude") {
  const res = await register.POST(jsonReq("/api/oauth/register", "POST", { client_name: name, redirect_uris: redirectUris }));
  return { status: res.status, body: await res.json() };
}

const authorizeParams = (clientId: string, challenge: string, extra: Record<string, string> = {}) => ({
  response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256",
  state: "st&te", resource: RESOURCE, scope: "notebook:read notebook:write", ...extra,
});

/** Goes through consent as the signed-in user and returns where the browser is sent. */
async function consent(params: Record<string, string>, answer = "allow") {
  const checked = await checkAuthorize(params, ORIGIN);
  if (!checked.ok) throw new Error(checked.message);
  const res = await decision.POST(formReq("/api/oauth/decision", { request: signConsent(state.user!.id, checked.request), decision: answer }), undefined);
  expect(res.status).toBe(200);
  const url = /content="0;url=([^"]+)"/.exec(await res.text())![1].replaceAll("&#38;", "&");
  return new URL(url);
}

async function getCode(extra: Record<string, string> = {}) {
  const { body } = await newClient();
  const { verifier, challenge } = pkce();
  const back = await consent(authorizeParams(body.client_id, challenge, extra));
  return { clientId: body.client_id as string, verifier, code: back.searchParams.get("code")!, back };
}

async function exchange(fields: Record<string, string>) {
  const res = await token.POST(formReq("/api/oauth/token", fields));
  return { status: res.status, body: await res.json(), headers: res.headers };
}
const redeem = (c: { clientId: string; verifier: string; code: string }, over: Record<string, string> = {}) =>
  exchange({ grant_type: "authorization_code", code: c.code, client_id: c.clientId, redirect_uri: CALLBACK, code_verifier: c.verifier, resource: RESOURCE, ...over });
const refresh = (clientId: string, refresh_token: string, over: Record<string, string> = {}) =>
  exchange({ grant_type: "refresh_token", client_id: clientId, refresh_token, ...over });
const connected = async () => {
  const c = await getCode();
  return { ...c, set: (await redeem(c)).body as { access_token: string; refresh_token: string } };
};
const valid = async (t: string, resource = RESOURCE) => !!(await verifyToken(t, resource));

beforeEach(() => {
  state.enabled = true;
  as("google:alice");
});

describe("the connect flow", () => {
  it("registers, asks for consent, and issues working tokens", async () => {
    const { back, ...c } = await getCode();
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get("state")).toBe("st&te");
    expect(back.searchParams.get("iss")).toBe(ORIGIN);
    const { status, body, headers } = await redeem(c);
    expect(status).toBe(200);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "notebook:read notebook:write" });
    expect(await verifyToken(body.access_token, RESOURCE)).toMatchObject({ userId: "google:alice", scopes: ["notebook:read", "notebook:write"] });
  });

  it("refusing sends access_denied and no code", async () => {
    const { body } = await newClient();
    const back = await consent(authorizeParams(body.client_id, pkce().challenge), "deny");
    expect([back.searchParams.get("error"), back.searchParams.get("code")]).toEqual(["access_denied", null]);
  });

  it("publishes metadata that agrees with itself", async () => {
    const rm = await (await resourceMeta.GET(req("/x"), { params: Promise.resolve({ path: ["api", "mcp"] }) })).json();
    const sm = await (await serverMeta.GET(req("/x"))).json();
    expect(rm.resource).toBe(RESOURCE);
    expect(rm.authorization_servers).toEqual([sm.issuer]);
    expect(sm).toMatchObject({ code_challenge_methods_supported: ["S256"], client_id_metadata_document_supported: true, token_endpoint_auth_methods_supported: ["none"] });
    expect((await resourceMeta.GET(req("/x"), { params: Promise.resolve({ path: ["other"] }) })).status).toBe(404);
  });

  it("is cleanly unavailable when sign-in isn't configured", async () => {
    state.enabled = false;
    expect((await newClient()).status).toBe(404);
    expect((await serverMeta.GET(req("/x"))).status).toBe(404);
    expect((await (await tokens.GET(req("/api/tokens"), undefined)).json()).code).toBe("not_configured");
  });

  it("stores no token or code in the clear", async () => {
    const { set, code } = await connected();
    const dump = JSON.stringify([(await run("SELECT * FROM oauth_tokens")).rows, (await run("SELECT * FROM oauth_codes")).rows, (await run("SELECT * FROM oauth_grants")).rows]);
    for (const secret of [set.access_token, set.refresh_token, code]) expect(dump).not.toContain(secret);
  });
});

describe("attacks on the authorization request", () => {
  const check = async (extra: Record<string, string>, drop?: string) => {
    const { body } = await newClient();
    const params: Record<string, string> = authorizeParams(body.client_id, pkce().challenge, extra);
    if (drop) delete params[drop];
    return checkAuthorize(params, ORIGIN);
  };

  it.each(["https://claude.ai/api/mcp/auth_callback/", "https://claude.ai/api/mcp/auth_callback?x=1", "https://evil.test/cb", "https://claude.ai.evil.test/api/mcp/auth_callback", "javascript:alert(1)"])(
    "refuses an unregistered redirect without offering a way back: %s",
    async (redirect_uri) => {
      const r = await check({ redirect_uri });
      expect(r.ok).toBe(false);
      expect(r).not.toHaveProperty("error");
    },
  );

  it("requires PKCE with S256, response_type=code and this server's resource", async () => {
    expect(await check({}, "code_challenge")).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await check({ code_challenge_method: "plain" })).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await check({ response_type: "token" })).toMatchObject({ ok: false, error: { code: "unsupported_response_type" } });
    expect(await check({ resource: "https://other.test/api/mcp" })).toMatchObject({ ok: false, error: { code: "invalid_target" } });
    expect(await check({ client_id: "pdg_client_nope" })).toMatchObject({ ok: false });
  });

  it("won't register dangerous redirect URIs", async () => {
    for (const uri of ["http://evil.test/cb", "javascript:alert(1)", "data:text/html,x", "https://u:p@evil.test/", "https://a.test/#f", `https://a.test/"><script>`]) {
      expect((await newClient([uri])).body.error, uri).toBe("invalid_redirect_uri");
    }
  });

  it("lets loopback redirects use any port, but nothing else may vary", () => {
    const registered = ["http://localhost/callback", "http://127.0.0.1/callback"];
    expect(redirectMatches(registered, "http://localhost:3118/callback")).toBe(true);
    expect(redirectMatches(registered, "http://127.0.0.1:9/callback")).toBe(true);
    for (const bad of ["http://localhost:3118/other", "https://localhost:3118/callback", "http://[::1]:1/callback", "http://localhost.evil.test/callback", "http://localhost:1/callback?x=1"]) {
      expect(redirectMatches(registered, bad), bad).toBe(false);
    }
    expect(redirectMatches(["https://a.test/cb"], "https://a.test:444/cb")).toBe(false);
  });
});

describe("attacks on the consent form", () => {
  it("rejects a forged, altered, expired or borrowed request, and cross-site posts", async () => {
    const { body } = await newClient();
    const checked = await checkAuthorize(authorizeParams(body.client_id, pkce().challenge), ORIGIN);
    if (!checked.ok) throw new Error();
    const signed = signConsent("google:alice", checked.request);
    const [payload, mac] = signed.split(".");
    const altered = Buffer.from(Buffer.from(payload, "base64url").toString().replace("claude.ai", "evil.test")).toString("base64url");
    expect(openConsent(signed, "google:alice")).not.toBeNull();
    expect(openConsent(`${altered}.${mac}`, "google:alice")).toBeNull();
    expect(openConsent(signed, "google:bob")).toBeNull();
    expect(openConsent(signed, "google:alice", Date.now() + 11 * 60_000)).toBeNull();
    expect(openConsent("junk", "google:alice")).toBeNull();

    const post = (headers: Record<string, string>, request = signed) => decision.POST(formReq("/api/oauth/decision", { request, decision: "allow" }, headers), undefined);
    expect((await post({ origin: "https://evil.test" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({}, `${altered}.${mac}`)).status).toBe(400);
    as(null);
    expect((await post({})).status).toBe(401);
  });

  it("escapes the app's name on the way back", async () => {
    const { body } = await newClient([CALLBACK], `<img src=x onerror=alert(1)>`);
    const checked = await checkAuthorize(authorizeParams(body.client_id, pkce().challenge), ORIGIN);
    if (!checked.ok) throw new Error();
    const res = await decision.POST(formReq("/api/oauth/decision", { request: signConsent("google:alice", checked.request), decision: "deny" }), undefined);
    expect(await res.text()).not.toContain("<img");
  });
});

describe("attacks on codes", () => {
  it("a wrong verifier fails and burns the code", async () => {
    const c = await getCode();
    expect((await redeem(c, { code_verifier: pkce().verifier })).body.error).toBe("invalid_grant");
    expect((await redeem(c)).body.error).toBe("invalid_grant");
  });

  it("replaying a code revokes the tokens it produced", async () => {
    const c = await connected();
    expect(await valid(c.set.access_token)).toBe(true);
    expect((await redeem(c)).body.error).toBe("invalid_grant");
    expect(await valid(c.set.access_token)).toBe(false);
    expect((await refresh(c.clientId, c.set.refresh_token)).body.error).toBe("invalid_grant");
  });

  it("only one of two simultaneous redemptions can win, and neither keeps access", async () => {
    const c = await getCode();
    const results = await Promise.all([redeem(c), redeem(c)]);
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
    for (const r of results) if (r.status === 200) expect(await valid(r.body.access_token)).toBe(false);
  });

  it("is bound to its client, redirect URI and resource, and expires", async () => {
    const other = (await newClient()).body.client_id;
    expect((await redeem(await getCode(), { client_id: other })).body.error).toBe("invalid_grant");
    expect((await redeem(await getCode(), { redirect_uri: "https://evil.test/cb" })).body.error).toBe("invalid_grant");
    expect((await redeem(await getCode(), { resource: "https://other.test/mcp" })).body.error).toBe("invalid_target");
    const late = await getCode();
    await run("UPDATE oauth_codes SET expires_at = 1");
    expect((await redeem(late)).body.error).toBe("invalid_grant");
  });

  it("rejects malformed token requests", async () => {
    expect((await exchange({ grant_type: "password" })).body.error).toBe("unsupported_grant_type");
    expect((await exchange({ grant_type: "authorization_code" })).body.error).toBe("invalid_request");
    expect((await token.POST(jsonReq("/api/oauth/token", "POST", {}))).status).toBe(400);
  });
});

describe("refresh tokens", () => {
  it("rotate, and reuse of an old one disconnects the app", async () => {
    const c = await connected();
    const next = (await refresh(c.clientId, c.set.refresh_token)).body;
    expect(await valid(next.access_token)).toBe(true);
    await run({ sql: "UPDATE oauth_tokens SET used_at = used_at - ? WHERE used_at IS NOT NULL", args: [config.oauth.refreshRaceMs + 1] });
    expect((await refresh(c.clientId, c.set.refresh_token)).body.error).toBe("invalid_grant");
    expect(await valid(next.access_token)).toBe(false);
    expect((await refresh(c.clientId, next.refresh_token)).body.error).toBe("invalid_grant");
  });

  it("a double send is refused but doesn't disconnect the app", async () => {
    const c = await connected();
    const results = await Promise.all([refresh(c.clientId, c.set.refresh_token), refresh(c.clientId, c.set.refresh_token)]);
    const won = results.filter((r) => r.status === 200);
    expect(won).toHaveLength(1);
    expect(await valid(won[0].body.access_token)).toBe(true);
  });

  it("only work for the client they were issued to, and aren't access tokens", async () => {
    const c = await connected();
    expect((await refresh((await newClient()).body.client_id, c.set.refresh_token)).body.error).toBe("invalid_grant");
    expect(await valid(c.set.refresh_token)).toBe(false);
    expect((await refresh(c.clientId, c.set.access_token)).body.error).toBe("invalid_grant");
  });
});

describe("access tokens", () => {
  it("are refused for another audience, after expiry and after revocation", async () => {
    const c = await connected();
    expect(await valid(c.set.access_token, "https://other.test/api/mcp")).toBe(false);
    expect(await verifyToken(c.set.access_token, RESOURCE, Date.now() + 3_601_000)).toBeNull();
    const stranger = (await newClient()).body.client_id;
    await revoke.POST(formReq("/api/oauth/revoke", { token: c.set.refresh_token, client_id: stranger }));
    expect(await valid(c.set.access_token)).toBe(true);
    expect((await revoke.POST(formReq("/api/oauth/revoke", { token: c.set.refresh_token, client_id: c.clientId }))).status).toBe(200);
    expect(await valid(c.set.access_token)).toBe(false);
  });
});

describe("personal tokens and connected apps", () => {
  const create = (body: unknown) => tokens.POST(jsonReq("/api/tokens", "POST", body), undefined);
  const list = async () => (await tokens.GET(req("/api/tokens"), undefined)).json();
  const remove = (id: string) => tokens.DELETE(req(`/api/tokens?id=${id}`, { method: "DELETE" }), undefined);

  it("shows the token once, and only its owner can see or delete it", async () => {
    as("google:pat");
    const { token: secret, info } = await (await create({ name: "Laptop" })).json();
    expect(await verifyToken(secret, RESOURCE)).toMatchObject({ userId: "google:pat" });
    const listed = await list();
    expect(listed.tokens).toEqual([expect.objectContaining({ id: info.id, name: "Laptop", hint: secret.slice(-4) })]);
    expect(JSON.stringify(listed)).not.toContain(secret);
    as("google:mallory");
    expect((await list()).tokens).toEqual([]);
    expect((await remove(info.id)).status).toBe(404);
    expect(await valid(secret)).toBe(true);
    as("google:pat");
    expect((await remove(info.id)).status).toBe(200);
    expect(await valid(secret)).toBe(false);
  });

  it("limits how many there can be", async () => {
    as("google:many");
    for (let i = 0; i < config.oauth.maxPersonalTokens; i++) expect((await create({ name: `t${i}`, expiresInDays: null })).status).toBe(201);
    expect((await create({ name: "extra" })).status).toBe(409);
    expect((await create({ name: "" })).status).toBe(400);
  });

  it("lists connected apps, and deleting the account disconnects them", async () => {
    as("google:leaver");
    const c = await connected();
    expect((await list()).apps).toEqual([expect.objectContaining({ name: "Claude" })]);
    await account.DELETE(req("/api/account", { method: "DELETE" }), undefined);
    expect(await valid(c.set.access_token)).toBe(false);
    expect((await list()).apps).toEqual([]);
  });
});

describe("client ID metadata documents", () => {
  const id = "https://app.example.com/oauth/client.json";
  const doc = { client_id: id, client_name: "App", redirect_uris: ["https://app.example.com/cb"] };

  it("accepts only plain https URLs on a public name", () => {
    expect(clientIdUrl(id)?.href).toBe(id);
    for (const bad of ["http://app.example.com/c.json", "https://app.example.com", "https://app.example.com/", "https://127.0.0.1/c", "https://[::1]/c", "https://2130706433/c", "https://localhost/c", "https://app.example.com:8443/c", "https://u@app.example.com/c", "https://app.example.com/a/../c", "https://app.example.com/c#x", "https://APP.example.com/c"]) {
      expect(clientIdUrl(bad), bad).toBeNull();
    }
  });

  it("knows private addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1", "2002:7f00:1::", "not-an-ip"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["1.1.1.1", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it("refuses names that resolve to a private address", async () => {
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) => publicOnlyLookup("localhost", { all: true }, (e) => resolve(e)));
    expect(err?.code).toBe("EPRIVATE");
  });

  it("must describe itself, and only keeps acceptable redirects", () => {
    expect(parseClientMetadata(id, JSON.stringify({ ...doc, redirect_uris: ["javascript:x", ...doc.redirect_uris] }))).toEqual({
      id, name: "App", redirectUris: doc.redirect_uris, verifiedHost: "app.example.com",
    });
    expect(() => parseClientMetadata(id, JSON.stringify({ ...doc, client_id: "https://claude.ai/x" }))).toThrow();
    expect(() => parseClientMetadata(id, JSON.stringify({ ...doc, redirect_uris: ["http://evil.test"] }))).toThrow();
  });

  it("caches answers, including failures", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetcher = vi.fn(async () => ({ body: JSON.stringify(doc), maxAgeSec: 300 }));
    expect((await metadataClient(id, fetcher))?.name).toBe("App");
    await metadataClient(id, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const broken = vi.fn(async () => ({ body: "nope", maxAgeSec: 300 }));
    expect(await metadataClient("https://app.example.com/broken.json", broken)).toBeNull();
    expect(await metadataClient("https://app.example.com/broken.json", broken)).toBeNull();
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
