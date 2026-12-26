import { deleteAllSessions, listSessions, upsertSession } from "@/lib/db";
import { config } from "@/server/config";
import { guard } from "@/server/guard";
import { ApiError, json, readJson, route } from "@/server/http";
import { SaveSessionBody } from "@/server/schemas";

export const GET = route(async (request) => {
  const { user } = await guard(request, "sessions");
  if (!user) return json({ sessions: [] });
  return json({ sessions: await listSessions(user.id) });
});

export const POST = route(async (request) => {
  const { user } = await guard(request, "sessions");
  if (!user) return json({ saved: false, reason: "signed-out" });
  const body = await readJson(request, SaveSessionBody, config.input.maxSessionBodyBytes);
  const saved = await upsertSession(user.id, { id: body.id, title: body.title, persona: body.persona, turns: body.turns, summary: body.summary });
  return json({ saved, ...(saved ? {} : { reason: "conflict" }) });
});

export const DELETE = route(async (request) => {
  const { user } = await guard(request, "sessions");
  if (!user) throw new ApiError(401, "unauthenticated", "Not signed in.");
  return json({ ok: true, deleted: await deleteAllSessions(user.id) });
});
