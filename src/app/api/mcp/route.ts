import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authEnabled } from "@/auth";
import { config } from "@/server/config";
import { ApiError, rateLimit, readText } from "@/server/http";
import { buildServer, HEAVY_TOOLS, PERSONAL_TOOLS } from "@/server/mcp/server";
import { challenge, CORS, ipKeys, preflight, publicJson } from "@/server/oauth/http";
import { verifyToken, type TokenUser } from "@/server/oauth/store";
import { mcpResource, requestOrigin } from "@/server/origin";

/**
 * The MCP endpoint: streamable HTTP, stateless, JSON responses. A fresh server handles each request,
 * so it runs anywhere and any instance can answer.
 *
 * Public tools need no account. A call to a personal tool without a valid token is refused with a 401
 * here, before the SDK runs: that status is what makes Claude and other clients offer sign-in.
 */

const MAX_BATCH = 10;

const rpcError = (status: number, code: number, message: string, headers: Record<string, string> = {}, id: unknown = null) =>
  publicJson({ jsonrpc: "2.0", id, error: { code, message } }, status, headers);

type Call = { id?: unknown; name: string };

/** The tool calls in a request body, however it is shaped. */
function toolCalls(messages: unknown[]): Call[] {
  return messages.flatMap((m) => {
    const { method, params, id } = (m ?? {}) as { method?: unknown; params?: { name?: unknown }; id?: unknown };
    return method === "tools/call" && typeof params?.name === "string" ? [{ id, name: params.name }] : [];
  });
}

const bearer = (request: Request) => /^Bearer +(\S+) *$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;

/** ChatGPT opens its sign-in from a tool result instead of the HTTP status. */
const wantsToolLevelAuth = (request: Request) => /openai-mcp/i.test(request.headers.get("user-agent") ?? "");

function refuse(request: Request, origin: string, status: 401 | 403, call: Call | undefined): Response {
  const error =
    status === 401
      ? ({ code: "invalid_token", message: "Sign in to Pedagogue to use your notebook" } as const)
      : ({ code: "insufficient_scope", message: "Pedagogue needs your permission for this" } as const);
  const header = challenge(origin, error);
  if (call && wantsToolLevelAuth(request)) {
    const result = { isError: true, content: [{ type: "text", text: `${error.message}.` }], _meta: { "mcp/www_authenticate": [header] } };
    return publicJson({ jsonrpc: "2.0", id: call.id ?? null, result });
  }
  return rpcError(status, -32001, error.message, { "WWW-Authenticate": header }, call?.id ?? null);
}

export async function POST(request: Request): Promise<Response> {
  try {
    const keys = ipKeys(request.headers);
    rateLimit("mcp", config.limits.burst.mcp, keys);

    let body: unknown;
    try {
      body = JSON.parse(await readText(request, config.input.maxMcpBodyBytes));
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return rpcError(400, -32700, "Parse error: the body is not valid JSON.");
    }
    const messages = Array.isArray(body) ? body : [body];
    if (messages.length > MAX_BATCH) return rpcError(400, -32600, `Send at most ${MAX_BATCH} messages at once.`);
    for (let i = 1; i < messages.length; i++) rateLimit("mcp", config.limits.burst.mcp, keys);

    const origin = requestOrigin(request);
    const calls = toolCalls(messages);
    let user: TokenUser | null = null;
    if (authEnabled) {
      const personal = calls.filter((c) => c.name in PERSONAL_TOOLS);
      const token = bearer(request);
      if (token) {
        user = await verifyToken(token, mcpResource(origin));
        // A bad token is refused even for public tools, so the client knows to refresh it.
        if (!user) return refuse(request, origin, 401, calls[0]);
        rateLimit("mcpUser", config.limits.burst.mcpUser, { who: `u:${user.userId}`, ip: `u:${user.userId}` });
      }
      if (personal.length && !user) return refuse(request, origin, 401, personal[0]);
      const denied = personal.find((c) => !user!.scopes.includes(PERSONAL_TOOLS[c.name]));
      if (denied) return refuse(request, origin, 403, denied);
    }

    for (const c of calls) {
      if (HEAVY_TOOLS.has(c.name)) rateLimit("mcpHeavy", config.limits.burst.mcpHeavy, { ...keys, who: user ? `u:${user.userId}` : keys.who });
    }

    const server = buildServer({ origin, user, accounts: authEnabled });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(request, { parsedBody: body });
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
      headers.set("Cache-Control", "no-store");
      return new Response(response.body, { status: response.status, headers });
    } finally {
      await server.close();
    }
  } catch (err) {
    if (err instanceof ApiError) return rpcError(err.status, -32000, err.message, err.headers);
    console.error("[mcp]", err);
    return rpcError(500, -32603, "Internal error");
  }
}

/** Stateless: there is no stream to open and no session to end. */
function notAllowed(request: Request): Response {
  const connect = `${requestOrigin(request)}/connect`;
  return rpcError(405, -32000, `This is an MCP endpoint for AI apps; it only takes POST. To connect one, see ${connect}`, { Allow: "POST, OPTIONS" });
}

export async function GET(request: Request) {
  return notAllowed(request);
}
export async function DELETE(request: Request) {
  return notAllowed(request);
}
export const OPTIONS = preflight;
