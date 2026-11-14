import "server-only";
import { config, secrets } from "../config";
import { fetchWithRetry, UpstreamError } from "./llm";

export const deepgramEnabled = () => Boolean(secrets.deepgramKey);
export const whisperEnabled = () => Boolean(secrets.openaiKey);

/**
 * Mints a temporary Deepgram token. Grant tokens carry only the `usage:write` scope (streaming
 * transcription) and expire after `tokenTtlSeconds`, so the browser never holds the API key.
 */
export async function mintDeepgramToken(signal: AbortSignal): Promise<{ token: string; expiresIn: number }> {
  const { grantUrl, tokenTtlSeconds, timeoutMs } = config.stt.deepgram;
  const res = await fetchWithRetry(
    "deepgram",
    grantUrl,
    {
      method: "POST",
      headers: { Authorization: `Token ${secrets.deepgramKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl_seconds: tokenTtlSeconds }),
    },
    { signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]), headerTimeoutMs: timeoutMs, retries: 1 },
  );
  const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!data?.access_token) throw new UpstreamError("deepgram", "bad_response", res.status);
  return { token: data.access_token, expiresIn: data.expires_in ?? tokenTtlSeconds };
}

export async function transcribeWhisper(audio: Blob, signal: AbortSignal): Promise<string> {
  const { model, timeoutMs } = config.stt.whisper;
  const form = new FormData();
  form.append("file", audio, audio.type.includes("mp4") ? "speech.mp4" : "speech.webm");
  form.append("model", model);
  const res = await fetchWithRetry(
    "whisper",
    `${config.llm.openai.baseUrl}/audio/transcriptions`,
    { method: "POST", headers: { Authorization: `Bearer ${secrets.openaiKey}` }, body: form },
    { signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]), headerTimeoutMs: timeoutMs, retries: 1 },
  );
  const data = (await res.json().catch(() => null)) as { text?: string } | null;
  if (typeof data?.text !== "string") throw new UpstreamError("whisper", "bad_response", res.status);
  return data.text.slice(0, config.input.maxMessageChars);
}
