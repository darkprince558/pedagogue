import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config, secrets } from "../config";
import { mcpResource } from "../origin";
import type { OAuthClient } from "./client-metadata";
import { redirectMatches } from "./redirects";
import { ALL_SCOPES, findClient, parseScopes, type AuthorizationRequest, type Scope } from "./store";

export type AuthorizeParams = Record<string, string | string[] | undefined>;

export type PendingRequest = AuthorizationRequest & { state?: string };
export type AuthorizeResult =
  | { ok: true; request: PendingRequest; client: OAuthClient }
  /** `error` is only set once the redirect URI is known to belong to the client. */
  | { ok: false; message: string; error?: { code: string; redirectUri: string; state?: string; clientName: string } };

/** Accepts the canonical MCP URL, with or without a trailing slash and in any host casing. */
export function normalizeResource(raw: string | undefined, origin: string): string | null {
  const canonical = mcpResource(origin);
  if (raw === undefined) return canonical;
  try {
    const url = new URL(raw);
    return !url.hash && !url.search && `${url.origin}${url.pathname}`.replace(/\/$/, "") === canonical ? canonical : null;
  } catch {
    return null;
  }
}

/**
 * Validates an authorization request. Nothing is ever redirected automatically on failure: anyone can
 * register a client, so an automatic error redirect would be an open redirector.
 */
export async function checkAuthorize(params: AuthorizeParams, origin: string): Promise<AuthorizeResult> {
  const get = (k: string) => (typeof params[k] === "string" ? params[k] : undefined);
  if (Object.values(params).some(Array.isArray)) return { ok: false, message: "The app sent a malformed request." };

  const clientId = get("client_id");
  if (!clientId) return { ok: false, message: "The app didn't say who it is." };
  const client = await findClient(clientId);
  if (!client) return { ok: false, message: "Pedagogue doesn't recognise this app. Remove the connector and add it again." };
  const redirectUri = get("redirect_uri");
  if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri)) {
    return { ok: false, message: "The app asked to send you to an address it hasn't registered, so this was stopped." };
  }

  const state = get("state");
  if (state && state.length > 2000) return { ok: false, message: "The app sent a malformed request." };
  const fail = (code: string, message: string): AuthorizeResult => ({ ok: false, message, error: { code, redirectUri, state, clientName: client.name } });
  if (get("response_type") !== "code") return fail("unsupported_response_type", "The app asked for a kind of sign-in Pedagogue doesn't support.");
  const challenge = get("code_challenge");
  if (!challenge || get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    return fail("invalid_request", "The app didn't use the secure sign-in Pedagogue requires (PKCE with S256).");
  }
  const resource = normalizeResource(get("resource"), origin);
  if (!resource) return fail("invalid_target", "The app asked for access to a different service.");
  return { ok: true, client, request: { clientId, clientName: client.name, redirectUri, challenge, scopes: parseScopes(get("scope")), resource, state } };
}

// --- The consent form carries the checked request, signed for this user, so it can't be forged or altered. ---

const Signed = z.object({
  uid: z.string(),
  exp: z.number(),
  request: z.object({
    clientId: z.string(),
    clientName: z.string(),
    redirectUri: z.string(),
    challenge: z.string(),
    scopes: z.array(z.enum(ALL_SCOPES as [Scope, ...Scope[]])).min(1),
    resource: z.string(),
    state: z.string().optional(),
  }),
});

function sign(payload: string): Buffer {
  if (!secrets.authSecret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secrets.authSecret).update(`pedagogue-consent-v1.${payload}`).digest();
}

export function signConsent(userId: string, request: PendingRequest, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: now + config.oauth.consentTtlSec * 1000, request })).toString("base64url");
  return `${payload}.${sign(payload).toString("base64url")}`;
}

/** The request the user saw, or null if the form is forged, expired or was rendered for someone else. */
export function openConsent(token: string, userId: string, now = Date.now()): PendingRequest | null {
  const [payload, mac, extra] = token.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const given = Buffer.from(mac, "base64url");
  const expected = sign(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const parsed = Signed.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  return parsed.success && parsed.data.uid === userId && parsed.data.exp > now ? parsed.data.request : null;
}
