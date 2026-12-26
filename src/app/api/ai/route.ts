import { guard } from "@/server/guard";
import { route } from "@/server/http";
import { requestOrigin } from "@/server/origin";
import { LINK_COOKIE, setCookie, unlink } from "@/server/own-ai";

/** Disconnects this browser from its own AI account. */
export const DELETE = route(async (request) => {
  await guard(request, "account");
  await unlink(request);
  return new Response(null, { status: 204, headers: { "Set-Cookie": setCookie(LINK_COOKIE, "", 0, requestOrigin(request).startsWith("https:")) } });
});
