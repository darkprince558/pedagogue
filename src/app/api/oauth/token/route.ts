import { normalizeResource } from "@/server/oauth/authorize";
import { oauthRoute, preflight, publicJson, readForm } from "@/server/oauth/http";
import { OAuthError, redeemCode, refreshTokens } from "@/server/oauth/store";
import { requestOrigin } from "@/server/origin";

export const POST = oauthRoute("oauthToken", async (request) => {
  const field = await readForm(request);
  const grant = field("grant_type");
  if (grant !== "authorization_code" && grant !== "refresh_token") throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  const clientId = field("client_id");
  const asked = field("resource", false) || undefined;
  const resource = asked === undefined ? undefined : normalizeResource(asked, requestOrigin(request));
  if (resource === null) throw new OAuthError("invalid_target", "Tokens are only issued for this server's MCP endpoint.");
  const tokens =
    grant === "authorization_code"
      ? await redeemCode({ code: field("code"), clientId, redirectUri: field("redirect_uri"), verifier: field("code_verifier"), resource })
      : await refreshTokens({ refreshToken: field("refresh_token"), clientId, resource });
  return publicJson(tokens, 200, { Pragma: "no-cache" });
});

export const OPTIONS = preflight;
