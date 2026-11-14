import { authEnabled, currentUser } from "@/auth";
import { activeProvider } from "@/lib/llm";
import { readUsage } from "@/lib/usage";

export async function GET() {
  const provider = activeProvider();
  const [user, usage] = await Promise.all([currentUser(), readUsage()]);
  return Response.json({
    llm: provider,
    stt: { deepgram: Boolean(process.env.DEEPGRAM_API_KEY), whisper: Boolean(process.env.OPENAI_API_KEY) },
    auth: authEnabled,
    user,
    usage: provider ? usage : null,
  });
}
