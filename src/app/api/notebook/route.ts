import { config } from "@/server/config";
import { requireUser } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { mergeNotebook, readNotebook } from "@/server/notebook";
import { PutNotebookBody } from "@/server/schemas";

export const GET = route(async (request) => json(await readNotebook((await requireUser(request, "notebook")).id)));

/** Upserts a device's concepts (newest `updatedAt` wins) and returns the merged notebook. */
export const PUT = route(async (request) => {
  const user = await requireUser(request, "notebook");
  const { concepts } = await readJson(request, PutNotebookBody, config.input.maxNotebookBodyBytes);
  return json(await mergeNotebook(user.id, concepts));
});
