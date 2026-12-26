import { deleteSession, getSession } from "@/lib/db";
import { guard } from "@/server/guard";
import { ApiError, json, route } from "@/server/http";
import { SessionId } from "@/server/schemas";

type Ctx = RouteContext<"/api/sessions/[id]">;

/** Sessions are only ever looked up by (owner, id), so another user's id reads as not found. */
async function owned(request: Request, ctx: Ctx) {
  const { user } = await guard(request, "sessions");
  if (!user) throw new ApiError(401, "unauthenticated", "Not signed in.");
  const id = SessionId.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "not_found", "Not found.");
  return { userId: user.id, id: id.data };
}

export const GET = route<Ctx>(async (request, ctx) => {
  const { userId, id } = await owned(request, ctx);
  const s = await getSession(userId, id);
  if (!s) throw new ApiError(404, "not_found", "Not found.");
  return json(s);
});

export const DELETE = route<Ctx>(async (request, ctx) => {
  const { userId, id } = await owned(request, ctx);
  if (!(await deleteSession(userId, id))) throw new ApiError(404, "not_found", "Not found.");
  return json({ ok: true });
});
