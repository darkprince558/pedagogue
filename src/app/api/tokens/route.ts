import { authEnabled } from "@/auth";
import { requireUser } from "@/server/guard";
import { ApiError, json, readJson, route } from "@/server/http";
import { createPersonalToken, listConnections, removeConnection } from "@/server/oauth/store";
import { mcpResource, requestOrigin } from "@/server/origin";
import { CreateTokenBody } from "@/server/schemas";

function requireAuthSetup(request: Request) {
  // Read the request before answering, or the build would prerender "not configured" from its own environment.
  request.headers.get("host");
  if (!authEnabled) throw new ApiError(404, "not_configured", "Accounts aren't set up on this server.");
}

/** The caller's personal access tokens and connected apps. Never the secrets themselves. */
export const GET = route(async (request) => {
  requireAuthSetup(request);
  const user = await requireUser(request, "tokens");
  return json(await listConnections(user.id));
});

/** Creates a personal access token. The response is the only time the token is ever shown. */
export const POST = route(async (request) => {
  requireAuthSetup(request);
  const user = await requireUser(request, "tokens");
  const { name, expiresInDays } = await readJson(request, CreateTokenBody, 4 * 1024);
  const created = await createPersonalToken(user.id, name, expiresInDays, mcpResource(requestOrigin(request)));
  if (!created) throw new ApiError(409, "too_many_tokens", "You already have the maximum number of tokens. Delete one first.");
  return json(created, { status: 201 });
});

/** `?id=` of a personal token to delete, or of a connected app to disconnect. */
export const DELETE = route(async (request) => {
  requireAuthSetup(request);
  const user = await requireUser(request, "tokens");
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!(await removeConnection(user.id, id))) throw new ApiError(404, "not_found", "Not found.");
  return json({ ok: true });
});
