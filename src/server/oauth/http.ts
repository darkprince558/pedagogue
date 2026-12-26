import "server-only";
import { z } from "zod";
import { authEnabled } from "@/auth";
import { config } from "../config";
import { ApiError, rateLimit, readText } from "../http";
import { clientIp } from "../ip";
import { mcpResource } from "../origin";
import { isAllowedRedirect } from "./redirects";
import { ALL_SCOPES, OAuthError } from "./store";

/**
 * Plumbing for the endpoints other programs call: discovery, registration, tokens and MCP itself.
 * They never read cookies, so any origin may call them; that is what lets browser-based MCP clients work.
 */
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Last-Event-ID, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version, Retry-After",
  "Access-Control-Max-Age": "86400",
} as const;

export const preflight = () => new Response(null, { status: 204, headers: CORS });

export const publicJson = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { ...CORS, "Cache-Control": "no-store", ...headers } });

export const ipKeys = (headers: Headers) => {
  const ip = `ip:${clientIp(headers, config.security.trustProxyHops)}`;
  return { who: ip, ip };
};

type OAuthHandler = (request: Request) => Promise<Response>;

/** Wraps an OAuth endpoint: 404 when sign-in isn't set up, burst limits, and RFC 6749 error bodies. */
export function oauthRoute(burst: "oauthRegister" | "oauthToken", handler: OAuthHandler): OAuthHandler {
  return async (request) => {
    try {
      if (!authEnabled) throw new OAuthError("temporarily_unavailable", "Accounts aren't set up on this server.", 404);
      rateLimit(burst, config.limits.burst[burst], ipKeys(request.headers));
      return await handler(request);
    } catch (err) {
      if (err instanceof OAuthError) return publicJson({ error: err.code, error_description: err.message }, err.status);
      if (err instanceof ApiError) {
        return publicJson({ error: err.status === 429 ? "slow_down" : "invalid_request", error_description: err.message }, err.status, err.headers);
      }
      console.error("[oauth]", err);
      return publicJson({ error: "server_error", error_description: "Something went wrong." }, 500);
    }
  };
}

const MAX_OAUTH_BODY = 16 * 1024;

/** Form fields of a token or revocation request. Repeated fields are an error (RFC 6749 3.2). */
export async function readForm(request: Request): Promise<(name: string, required?: boolean) => string> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    throw new OAuthError("invalid_request", "Expected application/x-www-form-urlencoded.");
  }
  const form = new URLSearchParams(await readText(request, MAX_OAUTH_BODY));
  return (name, required = true) => {
    const values = form.getAll(name);
    if (values.length > 1) throw new OAuthError("invalid_request", `${name} was sent more than once.`);
    if (required && !values[0]) throw new OAuthError("invalid_request", `${name} is required.`);
    return values[0] ?? "";
  };
}

const Registration = z.object({
  client_name: z.string().max(200).optional(),
  redirect_uris: z.array(z.string()).min(1).max(10),
});

export async function readRegistration(request: Request): Promise<{ name: string; redirectUris: string[] }> {
  const text = await readText(request, MAX_OAUTH_BODY);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new OAuthError("invalid_client_metadata", "The body is not valid JSON.");
  }
  const parsed = Registration.safeParse(data);
  if (!parsed.success) throw new OAuthError("invalid_client_metadata", "client_name or redirect_uris is missing or malformed.");
  const bad = parsed.data.redirect_uris.find((u) => !isAllowedRedirect(u));
  if (bad !== undefined) throw new OAuthError("invalid_redirect_uri", "redirect_uris must use https, or http on localhost.");
  return { name: parsed.data.client_name ?? "Unnamed app", redirectUris: parsed.data.redirect_uris };
}

// --- Discovery ---

export const protectedResourceMetadata = (origin: string) => ({
  resource: mcpResource(origin),
  authorization_servers: [origin],
  scopes_supported: ALL_SCOPES,
  bearer_methods_supported: ["header"],
  resource_name: "Pedagogue",
  resource_documentation: `${origin}/connect`,
});

export const authorizationServerMetadata = (origin: string) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/oauth/authorize`,
  token_endpoint: `${origin}/api/oauth/token`,
  registration_endpoint: `${origin}/api/oauth/register`,
  revocation_endpoint: `${origin}/api/oauth/revoke`,
  scopes_supported: ALL_SCOPES,
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  code_challenge_methods_supported: ["S256"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  service_documentation: `${origin}/connect`,
});

/** The header that makes a client offer sign-in. `scope` names everything the personal tools need. */
export function challenge(origin: string, error?: { code: "invalid_token" | "insufficient_scope"; message: string }): string {
  const parts = [
    ...(error ? [`error="${error.code}"`, `error_description="${error.message}"`] : []),
    `resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp"`,
    `scope="${ALL_SCOPES.join(" ")}"`,
  ];
  return `Bearer ${parts.join(", ")}`;
}
