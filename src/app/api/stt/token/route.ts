import { charge, guard, refundOnError } from "@/server/guard";
import { ApiError, json, route } from "@/server/http";
import { deepgramEnabled, mintDeepgramToken } from "@/server/providers/stt";

/** Mints a short-lived, transcription-only Deepgram token so the browser can stream audio without the API key. */
export const POST = route(async (request) => {
  if (!deepgramEnabled()) throw new ApiError(404, "not_configured", "Deepgram is not configured.");
  const identity = await guard(request, "sttToken");
  const { refund } = await charge(request, identity, "stt", { llm: false });
  return json(await refundOnError(refund, () => mintDeepgramToken(request.signal)));
});
