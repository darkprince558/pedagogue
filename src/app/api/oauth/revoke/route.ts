import { oauthRoute, preflight, publicJson, readForm } from "@/server/oauth/http";
import { revokeToken } from "@/server/oauth/store";

/** RFC 7009. Always 200, whether or not the token existed. */
export const POST = oauthRoute("oauthToken", async (request) => {
  const field = await readForm(request);
  await revokeToken(field("token"), field("client_id"));
  return publicJson({});
});

export const OPTIONS = preflight;
