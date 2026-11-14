# Pedagogue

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

| Script | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (`tests/`), no keys or network needed |
| `npm run eval:persona` | Red-team + persona checks against the real model (`evals/`). Skips without an LLM key |

## What each key unlocks

| Key | Without it |
| --- | --- |
| `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` | Rule-based demo listener + basic summary |
| `DEEPGRAM_API_KEY` | Browser Web Speech (Chrome/Edge/Safari); Whisper fallback if an OpenAI key exists |
| `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` + `AUTH_SECRET` | No sign-in; sessions aren't saved |

Every other tunable (models, timeouts, caps, rate limits, body limits, retention, proxy trust) lives in
one typed module, `src/server/config.ts`, read from env with defaults. `.env.example` lists them all.

## How it works

- **Core loop**: `src/components/Studio.tsx`. Speech goes to text (`src/lib/stt.ts`), then a streamed listener reply (`/api/listen`).
  The model writes a one-line JSON header first (`u` comprehension 0-100, `j` jargon, `g` gap), then
  the question, so the orb color updates before the question finishes streaming.
- **Pre-generation**: while you talk, each pause of about 0.7 s fires a speculative request for what you've said so far.
  When you stop, if the transcript matches, that question is shown straight away (no second request).
  Speculative calls draw on their own daily budget and stop once the turn cap is spent; adopted ones count as a turn.
- **Memory**: the session goes to the server on every turn; the server keeps the opening turns plus as many recent
  turns as fit `HISTORY_CHAR_BUDGET`.
- **Listener persona** (`src/server/prompts.ts`, `src/lib/listener-profile.ts`): **age controls delivery** (sentence
  length, vocabulary, tone) and **expertise controls content** (what's already known, how deep the question goes).
  A 5-year-old with a PhD is a precocious kid asking a sharp question in short simple words; an adult novice speaks
  like an adult but treats every field term as jargon. The demo listener and jargon threshold follow the same rule.
- **Pacing**: words per minute from word timestamps (Deepgram) or result timing (Web Speech), with pauses
  over 2 s excluded. Also filler words, jargon and Flesch-Kincaid grade compared to the listener (`src/lib/metrics.ts`).
- **Finish**: shows a summary that sharpens your explanation (`/api/summary`) and saves it if you're signed in.
- **Teach-back quiz**: a mode in the listener popover. The listener restates what it learned, sometimes wrongly, for you to correct.
- **Storage**: SQLite at `data/explain-back.db` (gitignored). Sessions are purged after `SESSION_RETENTION_DAYS`. Privacy policy is at `/privacy`.

## Backend

- **Layers**: `src/app/api/*` routes are thin; `src/server/` holds the HTTP helpers (`http.ts`: origin check, body
  limits, zod parsing, safe errors), identity/rate limiting/quotas, `services/` (listener, summary) and `providers/`
  (LLM streaming with timeouts and retries, Deepgram, Whisper).
- **Limits**: per-identity and per-IP burst limits (429 + `Retry-After`), and daily caps per account, or per cookie
  *and* per IP for anonymous users. Caps apply only when a paid provider is configured, and failed upstream calls are refunded.
  The burst limiter is in-memory, so it's per process; use a shared store if you run several instances.
- **Guardrails** (`src/server/guardrails.ts`): user text is fenced as data, forged history and topic smuggling are
  neutralized, privileged/admin requests get a gentle in-character refusal, and output is validated (one header,
  one question, length cap, no system-prompt leaks) before it streams to the browser.
- **Runtime**: all API routes run on Node (SQLite, `node:crypto`). Security headers and CSP are set in `next.config.ts`.
  Behind a reverse proxy, set `TRUST_PROXY_HOPS` so client IPs can't be spoofed.
