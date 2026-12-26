import { authEnabled } from "@/auth";
import { json, route } from "@/server/http";
import { ensureAnonId, resolveIdentity } from "@/server/identity";
import { requestOrigin } from "@/server/origin";
import { chatgptAvailable, ownKind } from "@/server/own-ai";
import { activeProvider } from "@/server/providers/llm";
import { deepgramEnabled, whisperEnabled } from "@/server/providers/stt";
import { readUsage, subjectOf } from "@/server/quota";

/** Public feature flags plus the caller's own account and allowance. Never includes secrets. */
export const GET = route(async (request) => {
  const provider = activeProvider();
  const [identity, own] = await Promise.all([resolveIdentity(request), ownKind(request)]);
  if (!identity.user) await ensureAnonId(identity, request);
  return json({
    llm: own ?? provider,
    ownAi: { linked: own, chatgpt: chatgptAvailable(request, requestOrigin(request)) },
    stt: { deepgram: deepgramEnabled(), whisper: whisperEnabled() },
    auth: authEnabled,
    user: identity.user,
    usage: provider && !own ? await readUsage(subjectOf(identity)) : null,
  });
});
