import "server-only";
import { config } from "../config";
import type { Link } from "./store";

/**
 * Sign in with ChatGPT, with permission to use the person's own plan. OpenAI allows this in two cases: a hosted
 * site with a client ID that OpenAI has approved (OPENAI_SIGNIN_CLIENT_ID), and open-source software running on
 * the person's own computer, which registers itself during its first sign-in.
 */
const ISSUER = "https://auth.openai.com";
export const CHATGPT_API = "https://api.openai.com/v1";
const PLAN_SCOPE = "chatgpt.tokens.use.direct";
// We ask for no name or email: nothing here needs to know who they are.
const SCOPE = `openid offline_access resource.invoke ${PLAN_SCOPE}`;
const UNREGISTERED = "dynamic_agent_client";

type Endpoints = { authorize: string; token: string; revoke: string | null };
let endpoints: Promise<Endpoints> | null = null;

const get = (url: string, init: RequestInit = {}) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15_000) });

function discover(): Promise<Endpoints> {
  endpoints ??= (async () => {
    const res = await get(`${ISSUER}/.well-known/openid-configuration`);
    const j = (await res.json()) as Record<string, unknown>;
    const url = (k: string) => {
      const v = j[k];
      if (typeof v !== "string" || new URL(v).origin !== ISSUER) throw new Error(`unexpected ${k}`);
      return v;
    };
    if (!res.ok || j.issuer !== ISSUER) throw new Error("unexpected issuer");
    return { authorize: url("authorization_endpoint"), token: url("token_endpoint"), revoke: j.revocation_endpoint ? url("revocation_endpoint") : null };
  })().catch((e) => {
    endpoints = null;
    throw e;
  });
  return endpoints;
}

export class SignInError extends Error {
  constructor(
    readonly code: string,
    /** The sign-in is over for good, as opposed to a network problem worth retrying. */
    readonly ended = false,
  ) {
    super(code);
  }
}

export async function chatgptAuthorizeUrl(o: { redirectUri: string; state: string; challenge: string }): Promise<string> {
  const url = new URL((await discover()).authorize);
  url.search = new URLSearchParams({
    client_id: config.ownAi.chatgptClientId ?? UNREGISTERED,
    response_type: "code",
    redirect_uri: o.redirectUri,
    scope: SCOPE,
    resource: CHATGPT_API,
    state: o.state,
    code_challenge: o.challenge,
    code_challenge_method: "S256",
    ...(!config.ownAi.chatgptClientId && { agent_name_hint: "Pedagogue" }),
  }).toString();
  return url.toString();
}

const ENDED = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"]);

async function tokens(fields: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await get((await discover()).token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ ...fields, resource: CHATGPT_API }),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return j;
  const e = j.error as string | { code?: string } | undefined;
  const code = String(typeof e === "string" ? e : (e?.code ?? j.code ?? res.status)).slice(0, 80);
  throw new SignInError(code, ENDED.has(code));
}

function read(j: Record<string, unknown>) {
  if (typeof j.access_token !== "string" || typeof j.refresh_token !== "string" || typeof j.expires_in !== "number") throw new SignInError("incomplete_tokens");
  return { access: j.access_token, refresh: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000 };
}

/** `returnedClientId` is set when this copy of the app was registered during the sign-in. */
export async function chatgptExchange(o: { code: string; verifier: string; redirectUri: string; returnedClientId: string | null }): Promise<Link> {
  const clientId = config.ownAi.chatgptClientId ?? o.returnedClientId;
  if (!clientId || clientId === UNREGISTERED || !/^[A-Za-z0-9_-]{1,200}$/.test(clientId)) throw new SignInError("not_registered");
  const j = await tokens({ grant_type: "authorization_code", client_id: clientId, code: o.code, code_verifier: o.verifier, redirect_uri: o.redirectUri });
  // Signing in is not the same as agreeing to share the plan.
  if (!String(j.scope ?? "").split(/\s+/).includes(PLAN_SCOPE)) throw new SignInError("plan_not_shared");
  const t = read(j);
  return { kind: "chatgpt", ...t, clientId, model: config.ownAi.chatgptModel ?? (await pickModel(t.access)) };
}

/** Questions are one sentence long, so a small model is plenty and goes easy on the person's allowance. */
async function pickModel(access: string): Promise<string> {
  const res = await get(`${CHATGPT_API}/models`, { headers: { authorization: `Bearer ${access}`, accept: "application/json" } });
  const j = (await res.json().catch(() => null)) as { models?: { slug?: unknown; visibility?: unknown }[] } | null;
  const slugs = (j?.models ?? []).flatMap((m) => (m.visibility === "list" && typeof m.slug === "string" ? [m.slug] : []));
  const best = slugs.find((s) => /mini/i.test(s)) ?? slugs[0];
  if (!res.ok || !best) throw new SignInError("no_models");
  return best;
}

export async function chatgptRefresh(link: Link): Promise<Link> {
  if (!link.refresh || !link.clientId) throw new SignInError("invalid_grant", true);
  return { ...link, ...read(await tokens({ grant_type: "refresh_token", client_id: link.clientId, refresh_token: link.refresh })) };
}

export async function chatgptRevoke(link: Link): Promise<void> {
  const { revoke } = await discover();
  if (!revoke || !link.refresh || !link.clientId) return;
  await get(revoke, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: link.refresh, token_type_hint: "refresh_token", client_id: link.clientId }),
  });
}
