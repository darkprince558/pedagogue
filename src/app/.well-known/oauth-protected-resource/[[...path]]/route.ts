import { authEnabled } from "@/auth";
import { preflight, protectedResourceMetadata, publicJson } from "@/server/oauth/http";
import { MCP_PATH, requestOrigin } from "@/server/origin";

/** RFC 9728, at both the bare path and the one suffixed with the MCP path. */
export async function GET(request: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const origin = requestOrigin(request);
  const { path } = await ctx.params;
  if (!authEnabled || (path && `/${path.join("/")}` !== MCP_PATH)) return publicJson({ error: "not_found" }, 404);
  return publicJson(protectedResourceMetadata(origin));
}

export const OPTIONS = preflight;
