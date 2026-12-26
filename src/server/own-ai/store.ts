import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { one, run } from "@/lib/db";

/**
 * A browser's link to its owner's AI account. The browser holds a random secret in an httpOnly cookie; the
 * database holds the credentials encrypted with a key derived from that secret, filed under its hash. So
 * neither a copy of the database nor the cookie on its own reveals a usable token.
 */
export type OwnKind = "openrouter" | "chatgpt";
export type Link = {
  kind: OwnKind;
  access: string;
  model: string;
  /** ChatGPT only: its access tokens last an hour and every refresh replaces the refresh token. */
  refresh?: string;
  expiresAt?: number;
  clientId?: string;
};

export const newSecret = () => randomBytes(32).toString("base64url");
const isSecret = (s: string | undefined): s is string => !!s && /^[A-Za-z0-9_-]{43}$/.test(s);
const idOf = (secret: string) => createHash("sha256").update(`link:${secret}`).digest("hex");
const keyOf = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "pedagogue", "own-ai-link", 32));

function seal(secret: string, link: Link): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(link), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

function open(secret: string, sealed: string): Link | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const d = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as Link;
  } catch {
    return null;
  }
}

export async function saveLink(secret: string, link: Link, now = Date.now()): Promise<void> {
  await run({
    sql: `INSERT INTO ai_links (id, kind, data, used_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, data = excluded.data, used_at = excluded.used_at`,
    args: [idOf(secret), link.kind, seal(secret, link), now],
  });
}

export async function loadLink(secret: string | undefined): Promise<Link | null> {
  if (!isSecret(secret)) return null;
  const row = await one({ sql: "SELECT data FROM ai_links WHERE id = ?", args: [idOf(secret)] });
  return row ? open(secret, row.data as string) : null;
}

export async function dropLink(secret: string | undefined): Promise<void> {
  if (isSecret(secret)) await run({ sql: "DELETE FROM ai_links WHERE id = ?", args: [idOf(secret)] });
}
