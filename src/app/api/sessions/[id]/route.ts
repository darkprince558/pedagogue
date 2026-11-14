import { currentUser } from "@/auth";
import { deleteSession, getSession } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  const s = getSession(user.id, (await ctx.params).id);
  return s ? Response.json(s) : Response.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  deleteSession(user.id, (await ctx.params).id);
  return Response.json({ ok: true });
}
