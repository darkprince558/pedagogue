import { route } from "@/server/http";
import { requestOrigin } from "@/server/origin";
import { FLOW_COOKIE, readCookie, runsLocally } from "@/server/own-ai";

/**
 * ChatGPT sends copies of the app that run on someone's own computer back to 127.0.0.1. Most people open
 * them as localhost, which is where the sign-in cookie is, so the answer is passed on there.
 */
export const GET = route(async (request) => {
  const here = requestOrigin(request);
  if (!runsLocally(request, here)) return new Response("Not found", { status: 404 });
  const to = new URL(`/api/ai/callback/chatgpt${new URL(request.url).search}`, here);
  if (!readCookie(request, FLOW_COOKIE)) to.hostname = "localhost";
  return new Response(null, { status: 302, headers: { Location: to.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
});
