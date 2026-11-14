# Explain Back

Learn by explaining (the Feynman technique). Tap the orb and explain a concept out loud to a listener
whose **age** and **expertise** you set with two sliders. After each turn the listener asks **one**
follow-up question, shown big in the center. The orb shows how things are going: green while you
talk, orange while the listener asks, then yellow to red when it doesn't follow you and green when it does.

## Run

```bash
npm install
cp .env.example .env.local   # all keys optional, see below
npm run dev                  # http://localhost:3000
```

Requires Node 22.13+ (uses the built-in `node:sqlite`).

## What each key unlocks

| Key | Without it |
| --- | --- |
| `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` | Rule-based demo listener + basic summary |
| `DEEPGRAM_API_KEY` | Browser Web Speech (Chrome/Edge/Safari); Whisper fallback if an OpenAI key exists |
| `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` + `AUTH_SECRET` | No sign-in; sessions aren't saved |

## How it works

- **Core loop**: `src/components/Studio.tsx`. Speech goes to text (`src/lib/stt.ts`), then a streamed listener reply (`/api/listen`).
  The model writes a one-line JSON header first (`u` comprehension 0-100, `j` jargon, `g` gap), then
  the question, so the orb color updates before the question finishes streaming.
- **Pre-generation**: while you talk, each pause of about 0.7 s fires a speculative request for what you've said so far.
  When you stop, if the transcript matches, that question is shown straight away (no second request).
  Speculative calls only count against the free cap if used.
- **Memory**: the whole session goes to the model on every turn. Very long sessions keep the first 4 and last 56 messages.
- **Pacing**: words per minute from word timestamps (Deepgram) or result timing (Web Speech), with pauses
  over 2 s excluded. Also filler words, jargon and Flesch-Kincaid grade compared to the listener (`src/lib/metrics.ts`).
- **Finish**: shows a summary that sharpens your explanation (`/api/summary`) and saves it if you're signed in.
- **Teach-back quiz**: a mode in the listener popover. The listener restates what it learned, sometimes wrongly, for you to correct.
- **Soft cap**: `FREE_DAILY_TURNS` (anonymous, cookie-based) and `SIGNED_IN_DAILY_TURNS`, enforced only when an LLM key is set.
- **Storage**: SQLite at `data/explain-back.db` (gitignored). Sessions are purged after `SESSION_RETENTION_DAYS`. Privacy policy is at `/privacy`.
