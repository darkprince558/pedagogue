import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, isIPv4, type LookupFunction } from "node:net";
import { z } from "zod";
import { isAllowedRedirect } from "./redirects";

/**
 * Client ID Metadata Documents: the app's `client_id` is an https URL that serves its name and
 * redirect URIs. Fetching a URL chosen by a stranger is a classic SSRF hole, so: https on 443 only,
 * no IP literals, every resolved address must be public, the connection is pinned to the address that
 * was checked (no DNS rebinding), redirects are refused, and time and size are capped.
 */
export type OAuthClient = {
  id: string;
  name: string;
  redirectUris: string[];
  /** Host that vouches for this client, if any. */
  verifiedHost: string | null;
};

const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5000;

const blocked = new BlockList();
const PRIVATE_V4 = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
  "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
];
// Inside global unicast but tunnelling to, or standing in for, other address space.
const SPECIAL_V6 = ["2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"];
const add = (list: BlockList, cidr: string, family: "ipv4" | "ipv6") => list.addSubnet(cidr.split("/")[0], Number(cidr.split("/")[1]), family);
PRIVATE_V4.forEach((c) => add(blocked, c, "ipv4"));
SPECIAL_V6.forEach((c) => add(blocked, c, "ipv6"));
const globalUnicast = new BlockList();
add(globalUnicast, "2000::/3", "ipv6");

export function isPublicAddress(ip: string): boolean {
  if (isIPv4(ip)) return !blocked.check(ip, "ipv4");
  return isIP(ip) === 6 && globalUnicast.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

/** Resolves a name and refuses it if any answer is private. Node connects to exactly what this returns. */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, found) => {
    const addresses = (found ?? []) as LookupAddress[];
    if (err) return callback(err, "", 0);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error("Refusing to connect to a non-public address"), { code: "EPRIVATE" }), "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** The URL if it is acceptable as a client id, else null. */
export function clientIdUrl(id: string): URL | null {
  if (id.length > 500 || !/^https:\/\/[\x21-\x7e]+$/.test(id)) return null;
  let url: URL;
  try {
    url = new URL(id);
  } catch {
    return null;
  }
  // `href === id` also rules out dot segments, odd casing and default ports, so one document has one id.
  if (url.href !== id || url.port || url.username || url.password || url.hash || url.pathname === "/") return null;
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) || !url.hostname.includes(".")) return null;
  return url;
}

const Metadata = z.object({
  client_id: z.string(),
  client_name: z.string().min(1).max(200),
  redirect_uris: z.array(z.string()).min(1).max(50),
});

export function parseClientMetadata(id: string, body: string): OAuthClient {
  const doc = Metadata.parse(JSON.parse(body));
  if (doc.client_id !== id) throw new Error("client_id in the document doesn't match its URL");
  const redirectUris = doc.redirect_uris.filter(isAllowedRedirect);
  if (!redirectUris.length) throw new Error("no usable redirect_uris");
  return { id, name: cleanName(doc.client_name), redirectUris, verifiedHost: new URL(id).host };
}

export const cleanName = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
    .trim()
    .slice(0, 80) || "Unnamed app";

export type Fetcher = (url: URL) => Promise<{ body: string; maxAgeSec: number }>;

export const fetchDocument: Fetcher = (url) =>
  new Promise((resolve, reject) => {
    const options = {
      agent: false as const,
      lookup: publicOnlyLookup,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: "application/json", "User-Agent": "client-metadata-fetcher" },
    };
    const req = httpsRequest(url, options, (res) => {
      const fail = (msg: string) => {
        res.destroy();
        reject(new Error(msg));
      };
      if (res.statusCode !== 200) return fail(`status ${res.statusCode}`);
      if (!/^application\/([\w.-]+\+)?json\b/i.test(res.headers["content-type"] ?? "")) return fail("not JSON");
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) return fail("document too large");
        chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => {
        const maxAge = Number(/max-age=(\d+)/i.exec(res.headers["cache-control"] ?? "")?.[1] ?? 300);
        resolve({ body: Buffer.concat(chunks).toString("utf8"), maxAgeSec: Math.min(3600, Math.max(60, maxAge)) });
      });
    });
    req.on("error", reject);
    req.end();
  });

const cache = new Map<string, { client: OAuthClient | null; until: number }>();

/** Looks up a URL client id. Null when it isn't a valid client; failures are remembered for a minute. */
export async function metadataClient(id: string, fetcher: Fetcher = fetchDocument): Promise<OAuthClient | null> {
  const url = clientIdUrl(id);
  if (!url) return null;
  const hit = cache.get(id);
  if (hit && hit.until > Date.now()) return hit.client;
  let client: OAuthClient | null = null;
  let ttlSec = 60;
  try {
    const { body, maxAgeSec } = await fetcher(url);
    client = parseClientMetadata(id, body);
    ttlSec = maxAgeSec;
  } catch (err) {
    console.warn(`[oauth] client metadata ${url.host}: ${err instanceof Error ? err.message.slice(0, 200) : "failed"}`);
  }
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  cache.set(id, { client, until: Date.now() + ttlSec * 1000 });
  return client;
}
