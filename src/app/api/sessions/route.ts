import { currentUser } from "@/auth";
import { deleteAllSessions, listSessions, upsertSession } from "@/lib/db";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ sessions: [] });
  return Response.json({
    sessions: listSessions(user.id).map(({ id, title, created_at, updated_at }) => ({ id, title, created_at, updated_at })),
  });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ saved: false, reason: "signed-out" });
  const body = await request.json();
  if (typeof body.id !== "string" || !Array.isArray(body.turns)) return Response.json({ error: "Bad session" }, { status: 400 });
  upsertSession(user.id, { id: body.id, title: body.title, persona: body.persona, turns: body.turns, summary: body.summary });
  return Response.json({ saved: true });
}

export async function DELETE() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  deleteAllSessions(user.id);
  return Response.json({ ok: true });
}
