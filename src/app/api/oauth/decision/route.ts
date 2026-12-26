import { requireUser } from "@/server/guard";
import { readText, route } from "@/server/http";
import { openConsent } from "@/server/oauth/authorize";
import { withParams } from "@/server/oauth/redirects";
import { expiredPage, returnPage } from "@/server/oauth/return-page";
import { issueCode } from "@/server/oauth/store";
import { requestOrigin } from "@/server/origin";

/** The consent form's target. `route` blocks cross-site posts; the signed request ties it to the page this user saw. */
export const POST = route(async (request) => {
  const user = await requireUser(request, "oauthConsent");
  const form = new URLSearchParams(await readText(request, 16 * 1024));
  const pending = openConsent(form.get("request") ?? "", user.id);
  if (!pending) return expiredPage();
  // RFC 9207: `iss` lets the app check which server the answer came from.
  const common = { state: pending.state, iss: requestOrigin(request) };
  const allowed = form.get("decision") === "allow";
  const url = allowed
    ? withParams(pending.redirectUri, { code: await issueCode(user.id, pending), ...common })
    : withParams(pending.redirectUri, { error: "access_denied", ...common });
  return returnPage(url, pending.clientName, allowed);
});
