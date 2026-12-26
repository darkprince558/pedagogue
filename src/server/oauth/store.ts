import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { InStatement, Row } from "@libsql/client";
import { consumeQuota, db, one, run } from "@/lib/db";
import { config } from "../config";
import { cleanName, metadataClient, type OAuthClient } from "./client-metadata";

/**
 * Connected apps, access tokens and refresh tokens. Tokens are 256-bit random strings and only their
 * SHA-256 is stored. Every token hangs off a grant (one per connected app or personal token) and is
 * only valid while that grant exists, so deleting the grant revokes everything at once.
 */

export const SCOPES = {
  "notebook:read": "See your notebook and what's due",
  "notebook:write": "Add explanations and close loose ends",
} as const;
export type Scope = keyof typeof SCOPES;
export const ALL_SCOPES = Object.keys(SCOPES) as Scope[];

/** Known scopes out of a space-separated request. Asking for none of them means all of them. */
export function parseScopes(raw: string | null | undefined): Scope[] {
  const asked = new Set((raw ?? "").split(/\s+/));
  const known = ALL_SCOPES.filter((s) => asked.has(s));
  return known.length ? known : ALL_SCOPES;
}

/** Errors in the shape RFC 6749 5.2 wants them. */
export class OAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const invalidGrant = (msg: string) => new OAuthError("invalid_grant", msg);

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const mint = (kind: "at" | "rt" | "pat" | "code") => `pdg_${kind}_${randomBytes(32).toString("base64url")}`;

// --- Clients ---

export async function registerClient(name: string, redirectUris: string[], now = Date.now()): Promise<OAuthClient> {
  const quota = await consumeQuota([{ key: "oauth:register", limit: config.oauth.dailyRegistrations }]);
  if (!quota.ok) throw new OAuthError("temporarily_unavailable", "Too many apps registered today. Try again tomorrow.", 503);
  const client: OAuthClient = { id: `pdg_client_${randomUUID()}`, name: cleanName(name), redirectUris, verifiedHost: null };
  await run({
    sql: "INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)",
    args: [client.id, client.name, JSON.stringify(redirectUris), now],
  });
  return client;
}

export async function findClient(id: string): Promise<OAuthClient | null> {
  if (id.startsWith("https://")) return metadataClient(id);
  const row = await one({ sql: "SELECT * FROM oauth_clients WHERE id = ?", args: [id] });
  return row ? { id, name: row.name as string, redirectUris: JSON.parse(row.redirect_uris as string), verifiedHost: null } : null;
}

// --- Authorization codes ---

export type AuthorizationRequest = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  challenge: string;
  scopes: Scope[];
  resource: string;
};

export async function issueCode(userId: string, r: AuthorizationRequest, now = Date.now()): Promise<string> {
  const code = mint("code");
  const grantId = randomUUID();
  const scope = r.scopes.join(" ");
  await (await db()).batch(
    [
      {
        sql: "INSERT INTO oauth_grants (id, kind, user_id, client_id, label, scope, resource, created_at) VALUES (?, 'oauth', ?, ?, ?, ?, ?, ?)",
        args: [grantId, userId, r.clientId, r.clientName, scope, r.resource, now],
      },
      {
        sql: `INSERT INTO oauth_codes (hash, grant_id, client_id, user_id, redirect_uri, challenge, scope, resource, expires_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [hash(code), grantId, r.clientId, userId, r.redirectUri, r.challenge, scope, r.resource, now + config.oauth.codeTtlSec * 1000],
      },
      { sql: "UPDATE oauth_clients SET last_used_at = ? WHERE id = ?", args: [now, r.clientId] },
    ],
    "write",
  );
  return code;
}

export type TokenSet = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

async function issueTokens(grantId: string, scope: string, now: number): Promise<TokenSet> {
  const access = mint("at");
  const refresh = mint("rt");
  const { accessTtlSec, refreshTtlDays } = config.oauth;
  const insert = (token: string, kind: string, expiresAt: number): InStatement => ({
    sql: "INSERT INTO oauth_tokens (hash, grant_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    args: [hash(token), grantId, kind, now, expiresAt],
  });
  await (await db()).batch(
    [
      insert(access, "access", now + accessTtlSec * 1000),
      insert(refresh, "refresh", now + refreshTtlDays * 86_400_000),
      { sql: "UPDATE oauth_grants SET last_used_at = ? WHERE id = ?", args: [now, grantId] },
    ],
    "write",
  );
  return { access_token: access, token_type: "Bearer", expires_in: accessTtlSec, refresh_token: refresh, scope };
}

async function revoke(grantId: string): Promise<void> {
  await (await db()).batch(
    [
      { sql: "DELETE FROM oauth_tokens WHERE grant_id = ?", args: [grantId] },
      { sql: "DELETE FROM oauth_grants WHERE id = ?", args: [grantId] },
    ],
    "write",
  );
}

/** S256 only: BASE64URL(SHA256(verifier)) must equal the challenge. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Redemption = { code: string; clientId: string; redirectUri: string; verifier: string; resource?: string };

function redemptionProblem(row: Row, p: Redemption, now: number): OAuthError | null {
  if (Number(row.expires_at) <= now) return invalidGrant("The authorization code has expired.");
  if (row.client_id !== p.clientId) return invalidGrant("The authorization code was issued to another client.");
  if (row.redirect_uri !== p.redirectUri) return invalidGrant("redirect_uri doesn't match the authorization request.");
  if (!pkceMatches(p.verifier, row.challenge as string)) return invalidGrant("The PKCE code_verifier is wrong.");
  if (p.resource !== undefined && p.resource !== row.resource) return new OAuthError("invalid_target", "resource doesn't match the authorization request.");
  return null;
}

/**
 * Swaps a code for tokens. The code is spent by the first attempt, right or wrong; a second attempt
 * means it leaked, so whatever the first one obtained is revoked too.
 */
export async function redeemCode(p: Redemption, now = Date.now()): Promise<TokenSet> {
  const key = hash(p.code);
  const row = await one({ sql: "UPDATE oauth_codes SET used_at = ? WHERE hash = ? AND used_at IS NULL RETURNING *", args: [now, key] });
  if (!row) {
    const used = await one({ sql: "SELECT grant_id FROM oauth_codes WHERE hash = ?", args: [key] });
    if (used) await revoke(used.grant_id as string);
    throw invalidGrant("The authorization code is invalid or was already used.");
  }
  const problem = redemptionProblem(row, p, now);
  if (problem) {
    await revoke(row.grant_id as string);
    throw problem;
  }
  return issueTokens(row.grant_id as string, row.scope as string, now);
}

/** Rotates a refresh token. Using one that was already rotated revokes the whole connection. */
export async function refreshTokens(p: { refreshToken: string; clientId: string; resource?: string }, now = Date.now()): Promise<TokenSet> {
  const key = hash(p.refreshToken);
  const row = await one({
    sql: `SELECT t.used_at, t.expires_at, g.id, g.client_id, g.scope, g.resource FROM oauth_tokens t
          JOIN oauth_grants g ON g.id = t.grant_id WHERE t.hash = ? AND t.kind = 'refresh'`,
    args: [key],
  });
  if (!row || row.client_id !== p.clientId) throw invalidGrant("The refresh token is invalid.");
  if (row.used_at !== null) {
    if (now - Number(row.used_at) > config.oauth.refreshRaceMs) await revoke(row.id as string);
    throw invalidGrant("The refresh token was already used.");
  }
  if (Number(row.expires_at) <= now) throw invalidGrant("The refresh token has expired.");
  if (p.resource !== undefined && p.resource !== row.resource) throw new OAuthError("invalid_target", "resource doesn't match the original grant.");
  const claimed = await run({ sql: "UPDATE oauth_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL", args: [now, key] });
  if (!claimed.rowsAffected) throw invalidGrant("The refresh token was already used.");
  return issueTokens(row.id as string, row.scope as string, now);
}

/** RFC 7009: disconnects the app the token belongs to. Unknown tokens are not an error. */
export async function revokeToken(token: string, clientId: string): Promise<void> {
  const row = await one({
    sql: "SELECT g.id FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE t.hash = ? AND g.client_id = ?",
    args: [hash(token), clientId],
  });
  if (row) await revoke(row.id as string);
}

// --- Using tokens ---

export type TokenUser = { userId: string; grantId: string; clientId: string; scopes: Scope[] };

const TOUCH_EVERY_MS = 60 * 60 * 1000;

/** Who a bearer token belongs to, or null if it is unknown, expired, revoked or meant for another resource. */
export async function verifyToken(token: string, resource: string, now = Date.now()): Promise<TokenUser | null> {
  if (!/^pdg_(at|pat)_[\w-]{43}$/.test(token)) return null;
  const row = await one({
    sql: `SELECT t.kind, t.expires_at, g.id, g.user_id, g.client_id, g.scope, g.resource, g.last_used_at FROM oauth_tokens t
          JOIN oauth_grants g ON g.id = t.grant_id WHERE t.hash = ? AND t.kind IN ('access', 'pat')`,
    args: [hash(token)],
  });
  if (!row) return null;
  if (row.expires_at !== null && Number(row.expires_at) <= now) return null;
  // Personal tokens are created here for here; OAuth tokens carry the audience the app asked for.
  if (row.kind === "access" && row.resource !== resource) return null;
  if (now - Number(row.last_used_at ?? 0) > TOUCH_EVERY_MS) {
    await run({ sql: "UPDATE oauth_grants SET last_used_at = ? WHERE id = ?", args: [now, row.id] });
  }
  return {
    userId: row.user_id as string,
    grantId: row.id as string,
    clientId: (row.client_id as string | null) ?? "personal-token",
    scopes: ALL_SCOPES.filter((s) => (row.scope as string).split(" ").includes(s)),
  };
}

// --- Managing them from the account page ---

export type Connection = {
  id: string;
  name: string;
  /** Last characters of a personal token, to tell them apart. */
  hint: string | null;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
};

const connection = (r: Row): Connection => ({
  id: r.id as string,
  name: r.label as string,
  hint: r.hint as string | null,
  scopes: (r.scope as string).split(" "),
  createdAt: Number(r.created_at),
  lastUsedAt: r.last_used_at === null ? null : Number(r.last_used_at),
  expiresAt: r.expires_at === null ? null : Number(r.expires_at),
});

export async function listConnections(userId: string, now = Date.now()): Promise<{ tokens: Connection[]; apps: Connection[] }> {
  const { rows } = await run({
    sql: `SELECT * FROM oauth_grants g WHERE user_id = ? AND EXISTS
            (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = g.id AND (t.expires_at IS NULL OR t.expires_at > ?))
          ORDER BY created_at DESC LIMIT 200`,
    args: [userId, now],
  });
  return { tokens: rows.filter((r) => r.kind === "pat").map(connection), apps: rows.filter((r) => r.kind === "oauth").map(connection) };
}

/** The token itself is returned once and can't be recovered. Null when the account already has the maximum. */
export async function createPersonalToken(
  userId: string,
  name: string,
  expiresInDays: number | null,
  resource: string,
  now = Date.now(),
): Promise<{ token: string; info: Connection } | null> {
  const token = mint("pat");
  const id = randomUUID();
  const expiresAt = expiresInDays === null ? null : now + expiresInDays * 86_400_000;
  const client = await db();
  const [created] = await client.batch(
    [
      {
        sql: `INSERT INTO oauth_grants (id, kind, user_id, label, scope, resource, hint, expires_at, created_at)
              SELECT ?1, 'pat', ?2, ?3, ?4, ?5, ?6, ?7, ?8
              WHERE (SELECT COUNT(*) FROM oauth_grants WHERE user_id = ?2 AND kind = 'pat' AND (expires_at IS NULL OR expires_at > ?8)) < ?9
              RETURNING *`,
        args: [id, userId, cleanName(name), ALL_SCOPES.join(" "), resource, token.slice(-4), expiresAt, now, config.oauth.maxPersonalTokens],
      },
      {
        sql: "INSERT INTO oauth_tokens (hash, grant_id, kind, created_at, expires_at) SELECT ?, id, 'pat', ?, ? FROM oauth_grants WHERE id = ?",
        args: [hash(token), now, expiresAt, id],
      },
    ],
    "write",
  );
  return created.rows[0] ? { token, info: connection(created.rows[0]) } : null;
}

/** Disconnects an app or deletes a personal token, only if it belongs to this user. */
export async function removeConnection(userId: string, id: string): Promise<boolean> {
  const row = await one({ sql: "SELECT id FROM oauth_grants WHERE id = ? AND user_id = ?", args: [id, userId] });
  if (!row) return false;
  await revoke(id);
  return true;
}
