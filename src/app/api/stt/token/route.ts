/** Mints a short-lived Deepgram token so the browser can stream audio directly without seeing the API key. */
export async function POST() {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return Response.json({ error: "Deepgram is not configured" }, { status: 404 });
  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 60 }),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error("Deepgram grant failed", res.status, text);
    return Response.json({ error: `Deepgram token request failed (${res.status})` }, { status: 502 });
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  return Response.json({ token: data.access_token, expiresIn: data.expires_in }, { headers: { "Cache-Control": "no-store" } });
}
