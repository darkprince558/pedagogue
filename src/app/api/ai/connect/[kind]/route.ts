import { config } from "@/server/config";
import { guard } from "@/server/guard";
import { ApiError, route } from "@/server/http";
import { requestOrigin } from "@/server/origin";
import { challengeOf, chatgptAvailable, FLOW_COOKIE, runsLocally, setCookie } from "@/server/own-ai";
import { chatgptAuthorizeUrl } from "@/server/own-ai/chatgpt";
import { newSecret } from "@/server/own-ai/store";

/** Sends the browser to sign in with its own AI account. The PKCE verifier waits in a short-lived cookie. */
export const GET = route<{ params: Promise<{ kind: string }> }>(async (request, { params }) => {
  const [{ kind }] = await Promise.all([params, guard(request, "account")]);
  const origin = requestOrigin(request);
  const verifier = newSecret();
  const state = newSecret();
  let to: string;
  if (kind === "openrouter") {
    const url = new URL("/auth", config.ownAi.openrouterUrl);
    url.search = new URLSearchParams({ callback_url: `${origin}/api/ai/callback/openrouter`, code_challenge: challengeOf(verifier), code_challenge_method: "S256" }).toString();
    to = url.toString();
  } else if (kind === "chatgpt" && chatgptAvailable(request, origin)) {
    // A copy on someone's own computer has to come back to 127.0.0.1; /auth/callback passes it on from there.
    const local = !config.ownAi.chatgptClientId && runsLocally(request, origin);
    to = await chatgptAuthorizeUrl({ redirectUri: local ? localCallback(origin) : `${origin}/api/ai/callback/chatgpt`, state, challenge: challengeOf(verifier) }).catch(() => `${origin}/app?ai=failed`);
  } else throw new ApiError(404, "not_found", "That sign-in isn't available here.");
  return new Response(null, {
    status: 302,
    headers: { Location: to, "Cache-Control": "no-store", "Set-Cookie": setCookie(FLOW_COOKIE, `${kind}.${state}.${verifier}`, 600, origin.startsWith("https:"), "/api/ai") },
  });
});

const localCallback = (origin: string) => `http://127.0.0.1:${new URL(origin).port || "80"}/auth/callback`;
