import { authEnabled } from "@/auth";
import { json, route } from "@/server/http";
import { ensureAnonId, resolveIdentity } from "@/server/identity";
import { activeProvider } from "@/server/providers/llm";
import { deepgramEnabled, whisperEnabled } from "@/server/providers/stt";
import { readUsage, subjectOf } from "@/server/quota";

/** Public feature flags plus the caller's own account and allowance. Never includes secrets. */
export const GET = route(async (request) => {
  const provider = activeProvider();
  const identity = await resolveIdentity(request);
  if (!identity.user) await ensureAnonId(identity, request);
  return json({
    llm: provider,
    stt: { deepgram: deepgramEnabled(), whisper: whisperEnabled() },
    auth: authEnabled,
    user: identity.user,
    usage: provider ? await readUsage(subjectOf(identity)) : null,
  });
});
