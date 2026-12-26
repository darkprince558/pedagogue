import { requireUser } from "@/server/guard";
import { json, route } from "@/server/http";
import { deleteAccountData } from "@/server/notebook";
import { unlink } from "@/server/own-ai";

/** "Delete all my data": saved sessions, notebook, connected apps, access tokens and this browser's own AI account. */
export const DELETE = route(async (request) => {
  const user = await requireUser(request, "account");
  await deleteAccountData(user.id);
  await unlink(request);
  return json({ ok: true });
});
