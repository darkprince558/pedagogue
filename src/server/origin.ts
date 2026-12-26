import "server-only";
import { config } from "./config";

/**
 * The site's public origin: PUBLIC_URL when set (do this in production), otherwise whatever host the
 * request came in on. Connector URLs and token audiences are built from it.
 */
export function originOf(headers: Headers, fallbackProto = "http"): string {
  if (config.publicUrl) return config.publicUrl;
  const first = (name: string) => headers.get(name)?.split(",")[0].trim() || undefined;
  const host = first("x-forwarded-host") ?? first("host") ?? "localhost:3000";
  const proto = first("x-forwarded-proto") ?? fallbackProto;
  try {
    return new URL(`${proto === "https" ? "https" : "http"}://${host}`).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export const requestOrigin = (request: Request) => originOf(request.headers, new URL(request.url).protocol.replace(":", ""));

export const MCP_PATH = "/api/mcp";
/** The MCP endpoint's canonical URI: what clients connect to, and the audience of every token. */
export const mcpResource = (origin: string) => `${origin}${MCP_PATH}`;
