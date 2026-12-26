import "server-only";
import { createHash } from "node:crypto";
import { config } from "../config";
import { ApiError } from "../http";
import { activeProvider, type Engine } from "../providers/llm";
import { chatgptRefresh, chatgptRevoke, SignInError } from "./chatgpt";
import { dropLink, loadLink, saveLink, type Link, type OwnKind } from "./store";

export const LINK_COOKIE = "pedagogue_ai";
export const FLOW_COOKIE = "pedagogue_ai_flow";
export const LINK_DAYS = 90;

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
}

export const setCookie = (name: string, value: string, maxAge: number, secure: boolean, path = "/") =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

export const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

const LOOPBACK = /^(localhost|127\.0\.0\.1)$/;
const LOOPBACK_IP = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
/** True only when this copy runs on the visitor's own computer. Next fills in x-forwarded-for with the caller's address. */
export function runsLocally(request: Request, origin: string): boolean {
  const from = request.headers.get("x-forwarded-for")?.split(",") ?? [];
  return LOOPBACK.test(new URL(origin).hostname) && from.every((ip) => LOOPBACK_IP.test(ip.trim())) && config.security.trustProxyHops === 0;
}

export const chatgptAvailable = (request: Request, origin: string) => !!config.ownAi.chatgptClientId || runsLocally(request, origin);

export const ownKind = async (request: Request): Promise<OwnKind | null> => (await loadLink(readCookie(request, LINK_COOKIE)))?.kind ?? null;

// Refresh tokens work once, so two requests arriving together must share one refresh.
const refreshing = new Map<string, Promise<Link>>();

async function fresh(secret: string, link: Link): Promise<Link> {
  if (!link.expiresAt || link.expiresAt - Date.now() > 60_000) return link;
  let p = refreshing.get(secret);
  if (!p) {
    p = (async () => {
      try {
        const next = await chatgptRefresh(link);
        await saveLink(secret, next);
        return next;
      } catch (e) {
        // Another server may have refreshed it a moment ago: use what it saved.
        const now = await loadLink(secret);
        if (now?.expiresAt && now.expiresAt > link.expiresAt!) return now;
        throw e;
      }
    })().finally(() => refreshing.delete(secret));
    refreshing.set(secret, p);
  }
  return p;
}

/** The AI for this request: the visitor's own account if they linked one, otherwise the server's. */
export async function engineFor(request: Request): Promise<{ engine: Engine | null; own: boolean }> {
  const secret = readCookie(request, LINK_COOKIE);
  const link = await loadLink(secret);
  if (!link || !secret) return { engine: activeProvider(), own: false };
  try {
    const l = await fresh(secret, link);
    return { engine: { kind: l.kind, token: l.access, model: l.model }, own: true };
  } catch (e) {
    if (!(e instanceof SignInError) || !e.ended) throw new ApiError(502, "own_ai_unreachable", "Couldn't reach ChatGPT just now. Try that again.");
    await dropLink(secret);
    throw new ApiError(409, "own_ai_ended", "Your ChatGPT sign-in has ended, so you're back on the built-in listener. Send that again, or reconnect in Settings.");
  }
}

export async function unlink(request: Request): Promise<void> {
  const secret = readCookie(request, LINK_COOKIE);
  const link = await loadLink(secret);
  await dropLink(secret);
  // Best effort: ours is already gone, and they can also remove the app in ChatGPT's own settings.
  if (link?.kind === "chatgpt") await chatgptRevoke(link).catch((e) => console.error("[own-ai] revoke failed", (e as Error).message));
}
