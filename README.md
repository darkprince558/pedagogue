# Explain Back

Learn by explaining (the Feynman technique). Explain a topic out loud to an AI listener whose age and
expertise you choose. The listener asks "why?", flags words it wouldn't know, and you get coaching on
pace, filler words, jargon and reading level.

## Run

```bash
npm install
cp .env.example .env.local   # add OPENAI_API_KEY or ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

Without a key the app still works in **demo mode** using a rule-based listener.

Voice input uses the browser Web Speech API (Chrome, Edge, Safari). Replies are spoken with
`speechSynthesis`. Typing works in every browser.

## Layout

- `src/components/Studio.tsx` – the single conversation screen (listener filters, coaching, transcript, mic/composer)
- `src/lib/speech.ts` – speech recognition hook (pause-aware speaking time) and TTS
- `src/lib/metrics.ts` – client-side pacing, filler, jargon and reading-level metrics
- `src/lib/persona.ts` – listener options and the system prompt
- `src/lib/llm.ts`, `src/app/api/listen/route.ts` – server endpoint calling OpenAI or Anthropic (plain `fetch`, no SDKs)
