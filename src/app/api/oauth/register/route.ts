import { oauthRoute, preflight, publicJson, readRegistration } from "@/server/oauth/http";
import { registerClient } from "@/server/oauth/store";

/** Dynamic client registration (RFC 7591), for clients that can't use a client ID metadata document. Public clients only. */
export const POST = oauthRoute("oauthRegister", async (request) => {
  const { name, redirectUris } = await readRegistration(request);
  const now = Date.now();
  const client = await registerClient(name, redirectUris, now);
  return publicJson(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(now / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201,
  );
});

export const OPTIONS = preflight;
