import { config } from "@/server/config";
import { guard } from "@/server/guard";
import { route } from "@/server/http";
import { requestOrigin } from "@/server/origin";
import { FLOW_COOKIE, LINK_COOKIE, LINK_DAYS, readCookie, runsLocally, setCookie, unlink } from "@/server/own-ai";
import { chatgptExchange } from "@/server/own-ai/chatgpt";
import { newSecret, saveLink, type Link } from "@/server/own-ai/store";

/** Where the AI account sends the browser back to. Swaps the one-time code for credentials and files them. */
export const GET = route<{ params: Promise<{ kind: string }> }>(async (request, { params }) => {
  const [{ kind }] = await Promise.all([params, guard(request, "account")]);
  const origin = requestOrigin(request);
  const secure = origin.startsWith("https:");
  const q = new URL(request.url).searchParams;
  const [started, state, verifier] = (readCookie(request, FLOW_COOKIE) ?? "").split(".");
  const code = q.get("code");
  const done = (result: "connected" | "cancelled" | "failed" | "noplan", secret?: string) => {
    const headers = new Headers({ Location: `${origin}/app?ai=${result}`, "Cache-Control": "no-store" });
    headers.append("Set-Cookie", setCookie(FLOW_COOKIE, "", 0, secure, "/api/ai"));
    if (secret) headers.append("Set-Cookie", setCookie(LINK_COOKIE, secret, LINK_DAYS * 86_400, secure));
    return new Response(null, { status: 302, headers });
  };
  if (q.has("error")) return done("cancelled");
  // The verifier proves this browser started the sign-in; ChatGPT also returns our state.
  if (!code || started !== kind || !verifier || (kind === "chatgpt" && q.get("state") !== state)) return done("failed");
  try {
    let link: Link;
    if (kind === "openrouter") link = await openrouterExchange(code, verifier);
    else {
      const local = !config.ownAi.chatgptClientId && runsLocally(request, origin);
      const redirectUri = local ? `http://127.0.0.1:${new URL(origin).port || "80"}/auth/callback` : `${origin}/api/ai/callback/chatgpt`;
      link = await chatgptExchange({ code, verifier, redirectUri, returnedClientId: q.get("client_id") });
    }
    await unlink(request);
    const secret = newSecret();
    await saveLink(secret, link);
    return done("connected", secret);
  } catch (e) {
    const reason = (e as Error).message;
    console.error(`[own-ai] ${kind} sign-in failed`, reason);
    return done(reason === "plan_not_shared" ? "noplan" : "failed");
  }
});

async function openrouterExchange(code: string, verifier: string): Promise<Link> {
  const res = await fetch(`${config.ownAi.openrouterUrl}/api/v1/auth/keys`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => null)) as { key?: unknown } | null;
  if (!res.ok || typeof j?.key !== "string") throw new Error(`exchange ${res.status}`);
  return { kind: "openrouter", access: j.key, model: config.ownAi.openrouterModel };
}
