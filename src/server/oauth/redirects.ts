/**
 * Which redirect URIs an app may use, and how a requested one is matched against the registered list.
 * Matching is exact string comparison, except that loopback redirects may use any port (RFC 8252 7.3;
 * Claude Code and Cursor pick a free port each time).
 */

/** Desktop apps that finish sign-in through their own URL scheme. Anything else has to use https or loopback. */
const APP_SCHEMES = new Set(["cursor:", "vscode:", "vscode-insiders:", "windsurf:"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parse(uri: string): URL | null {
  // Printable ASCII without anything that needs escaping in HTML, headers or a meta refresh.
  if (uri.length > 1000 || !/^[\x21-\x7e]+$/.test(uri) || /["'<>\\`#]/.test(uri)) return null;
  try {
    const url = new URL(uri);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.has(url.hostname);

export function isAllowedRedirect(uri: string): boolean {
  const url = parse(uri);
  return !!url && (url.protocol === "https:" || isLoopback(url) || APP_SCHEMES.has(url.protocol));
}

export function redirectMatches(registered: string[], requested: string): boolean {
  if (!isAllowedRedirect(requested)) return false;
  if (registered.includes(requested)) return true;
  const want = parse(requested)!;
  if (!isLoopback(want)) return false;
  return registered.some((r) => {
    const have = parse(r);
    return !!have && isLoopback(have) && have.hostname === want.hostname && have.pathname === want.pathname && have.search === want.search;
  });
}

/** What to tell the user about where they will be sent. */
export function describeRedirect(uri: string): { host: string; kind: "web" | "this-computer" | "app" } {
  const url = new URL(uri);
  if (isLoopback(url)) return { host: url.hostname, kind: "this-computer" };
  return url.protocol === "https:" ? { host: url.host, kind: "web" } : { host: url.protocol.replace(":", ""), kind: "app" };
}

export function withParams(uri: string, params: Record<string, string | undefined>): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined));
  return `${uri}${uri.includes("?") ? "&" : "?"}${q}`;
}
