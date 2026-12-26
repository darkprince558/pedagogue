import { authEnabled } from "@/auth";
import { authorizationServerMetadata, preflight, publicJson } from "@/server/oauth/http";
import { requestOrigin } from "@/server/origin";

/** RFC 8414. */
export async function GET(request: Request) {
  const origin = requestOrigin(request);
  return authEnabled ? publicJson(authorizationServerMetadata(origin)) : publicJson({ error: "not_found" }, 404);
}

export const OPTIONS = preflight;
