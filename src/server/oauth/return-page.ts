import "server-only";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(title: string, body: string, status: number, head = ""): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">${head}<title>${title}</title>
<style>
:root{color-scheme:light dark}
body{font:1rem/1.5 system-ui,sans-serif;margin:0;min-height:100dvh;display:grid;place-items:center;background:#f7f9ee;color:#1b2330}
main{max-width:26rem;padding:1.5rem}h1{font-size:1.375rem;margin:0 0 .5rem}p{margin:0 0 1.25rem}
a{color:#2443c9;font-weight:600}
@media(prefers-color-scheme:dark){body{background:#14191f;color:#edf0e6}a{color:#b9c6ff}}
</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

/**
 * Sends the browser back to the app from a page rather than an HTTP redirect: browsers apply the CSP
 * `form-action` list to redirects that follow a form post, and we can't list every app's address there.
 */
export function returnPage(url: string, appName: string, allowed: boolean): Response {
  const name = escape(appName);
  const href = escape(url);
  return page(
    allowed ? "Connected" : "Not connected",
    `<p>Taking you back to ${name}. ${allowed ? "If nothing happens, use the link." : "Nothing was shared."}</p><p><a href="${href}">Return to ${name}</a></p>`,
    200,
    `<meta http-equiv="refresh" content="0;url=${href}">`,
  );
}

export const expiredPage = () => page("This request has expired", "<p>Go back to the app and connect again.</p>", 400);
