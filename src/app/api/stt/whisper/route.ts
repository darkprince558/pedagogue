import { config } from "@/server/config";
import { charge, guard, refundOnError } from "@/server/guard";
import { ApiError, assertBodySize, json, route } from "@/server/http";
import { transcribeWhisper, whisperEnabled } from "@/server/providers/stt";

/** Fallback STT for browsers without Web Speech: transcribe a finished recording with OpenAI Whisper. */
export const POST = route(async (request) => {
  if (!whisperEnabled()) throw new ApiError(404, "not_configured", "Whisper needs OPENAI_API_KEY.");
  const { maxBytes } = config.stt.whisper;
  // formData() buffers the whole body, so refuse oversized or unsized uploads before parsing.
  if (!request.headers.get("content-length")) throw new ApiError(411, "length_required", "Upload size is required.");
  assertBodySize(request, maxBytes + 64 * 1024);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    throw new ApiError(415, "unsupported_media_type", "Expected multipart/form-data.");
  }

  const identity = await guard(request, "whisper");
  const form = await request.formData().catch(() => {
    throw new ApiError(400, "bad_form", "Couldn't read the upload.");
  });
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) throw new ApiError(400, "no_audio", "No audio.");
  if (audio.size > maxBytes) throw new ApiError(413, "too_large", "Recording too long.");
  if (audio.type && !/^(audio|video)\/(webm|ogg|mp4|mpeg|wav|x-wav|m4a|x-m4a|aac)\b/i.test(audio.type)) {
    throw new ApiError(415, "unsupported_media_type", "Unsupported audio format.");
  }

  const { refund } = await charge(request, identity, "stt", { llm: false });
  return json({ text: await refundOnError(refund, () => transcribeWhisper(audio, request.signal)) });
});
