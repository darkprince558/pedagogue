/** Fallback STT for browsers without Web Speech: transcribe a finished recording with OpenAI Whisper. */
export async function POST(request: Request) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "Whisper needs OPENAI_API_KEY" }, { status: 404 });
  const form = await request.formData();
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return Response.json({ error: "No audio" }, { status: 400 });
  if (audio.size > 24 * 1024 * 1024) return Response.json({ error: "Recording too long" }, { status: 413 });

  const out = new FormData();
  out.append("file", audio, "speech.webm");
  out.append("model", process.env.WHISPER_MODEL ?? "whisper-1");
  const res = await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: out,
  });
  if (!res.ok) return Response.json({ error: `Whisper failed (${res.status})` }, { status: 502 });
  const data = (await res.json()) as { text: string };
  return Response.json({ text: data.text });
}
