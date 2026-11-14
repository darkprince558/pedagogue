import "server-only";
import { cookies } from "next/headers";
import { currentUser, type CurrentUser } from "@/auth";
import { config } from "./config";
import { clientIp } from "./ip";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Identity = {
  user: CurrentUser | null;
  /** Anonymous browser id from the cookie; null when the cookie is missing or malformed. */
  anonId: string | null;
  ip: string;
};

export async function resolveIdentity(request: Request): Promise<Identity> {
  const [user, jar] = await Promise.all([currentUser(), cookies()]);
  const raw = jar.get(config.security.anonCookie)?.value;
  return { user, anonId: raw && UUID.test(raw) ? raw : null, ip: clientIp(request.headers, config.security.trustProxyHops) };
}

/** Issues the anonymous cookie (route handlers only) if the browser doesn't have one yet. */
export async function ensureAnonId(identity: Identity, request: Request): Promise<string> {
  if (identity.anonId) return identity.anonId;
  const id = crypto.randomUUID();
  const jar = await cookies();
  jar.set(config.security.anonCookie, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(request),
    maxAge: config.security.anonCookieMaxAge,
    path: "/",
  });
  identity.anonId = id;
  return id;
}

function isHttps(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return (proto || new URL(request.url).protocol.replace(":", "")) === "https";
}

/** Rate-limit subjects: the account or anonymous browser, plus the IP for everyone. */
export function subjectKeys(identity: Identity): { who: string; ip: string } {
  const who = identity.user ? `u:${identity.user.id}` : identity.anonId ? `a:${identity.anonId}` : `ip:${identity.ip}`;
  return { who, ip: `ip:${identity.ip}` };
}
