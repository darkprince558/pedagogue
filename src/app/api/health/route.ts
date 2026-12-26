import { one } from "@/lib/db";

/** For load balancers and uptime checks. 503 when the database can't be reached. */
export async function GET(request: Request) {
  // Local queries resolve fast enough to be prerendered at build time; reading the request prevents that.
  request.headers.get("host");
  const headers = { "Cache-Control": "no-store" };
  try {
    await one("SELECT 1 AS ok");
    return Response.json({ ok: true }, { headers });
  } catch (err) {
    console.error("[health] database check failed", err);
    return Response.json({ ok: false, database: "unreachable" }, { status: 503, headers });
  }
}
