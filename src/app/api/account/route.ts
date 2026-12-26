import { requireUser } from "@/server/guard";
import { json, route } from "@/server/http";
import { deleteAccountData } from "@/server/notebook";

/** "Delete all my data": saved sessions, notebook, connected apps and access tokens. */
export const DELETE = route(async (request) => {
  const user = await requireUser(request, "account");
  await deleteAccountData(user.id);
  return json({ ok: true });
});
