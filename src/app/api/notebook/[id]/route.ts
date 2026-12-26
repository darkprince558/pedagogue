import { requireUser } from "@/server/guard";
import { ApiError, json, route } from "@/server/http";
import { deleteConcept } from "@/server/notebook";
import { ConceptId } from "@/server/schemas";

type Ctx = RouteContext<"/api/notebook/[id]">;

/** Idempotent. Returns when the deletion took effect, so the device can keep its own tombstone if it wants one. */
export const DELETE = route<Ctx>(async (request, ctx) => {
  const user = await requireUser(request, "notebook");
  const id = ConceptId.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "not_found", "Not found.");
  return json({ ok: true, deleted: { id: id.data, at: await deleteConcept(user.id, id.data) } });
});
