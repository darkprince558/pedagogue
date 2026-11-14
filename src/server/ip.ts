/**
 * Picks the client address from X-Forwarded-For. Next.js only fills that header from the socket
 * when it is absent, so with `trustProxyHops = 0` a directly exposed server can be fed a spoofed
 * value; put the app behind a proxy that appends to the header and set TRUST_PROXY_HOPS.
 */
export function clientIp(headers: Headers, trustProxyHops: number): string {
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!chain.length) return normalizeIp(headers.get("x-real-ip")?.trim() || "unknown");
  const idx = Math.max(0, chain.length - Math.max(1, trustProxyHops));
  return normalizeIp(chain[idx]);
}

/** Collapses IPv4-mapped IPv6 and groups IPv6 by /64 so one host can't rotate through its prefix. */
export function normalizeIp(ip: string): string {
  const v = ip
    .replace(/^\[|\](:\d+)?$/g, "")
    .replace(/^::ffff:/i, "")
    .slice(0, 64);
  if (!v.includes(":")) return v;
  const groups = v.split("::")[0].split(":").filter(Boolean);
  return groups.length >= 4 ? `${groups.slice(0, 4).join(":").toLowerCase()}::/64` : v.toLowerCase();
}
