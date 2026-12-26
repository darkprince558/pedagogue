# Pedagogue

Learn by explaining. Pick a listener (an eight-year-old, a teenager, an adult or a professor), explain what you're
studying, and they ask about the part you skipped. What you couldn't answer goes in a notebook and comes back later,
timed to your exam. Bring slides, notes or a syllabus and it makes a day-by-day plan.

It runs with no keys at all: a library of STEM topics drives a rule-based listener. Add a model key and it can listen to
anything, look at drawings, and read your notes.

## Run

```bash
npm install
cp .env.example .env.local   # all keys optional, see below
npm run dev                  # http://localhost:3000
```

Requires Node 22.13+.

| Script | What it does |
| --- | --- |
| `npm run typecheck` | Generates route types, then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (`tests/`), no keys or network needed |
| `npm run eval:persona` | Red-team and persona checks against the real model (`evals/`). Skips without a key |

## What each key unlocks

| Key | Without it |
| --- | --- |
| `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | Rule-based listener and summary, best on the built-in topics. No drawing |
| `DEEPGRAM_API_KEY` | Browser speech recognition, then Whisper if an OpenAI key exists |
| `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` + `AUTH_SECRET` | No sign-in. The notebook stays in the browser, and assistants can't reach it |
| `DATABASE_URL` + `DATABASE_AUTH_TOKEN` | A local SQLite file |

Every other setting is read once in `src/server/config.ts`, with defaults. `.env.example` lists them all.

## Where things are

| Path | What |
| --- | --- |
| `src/app` | Pages: `/` (site), `/app`, `/plan`, `/notebook`, `/science`, `/connect`, and the API routes |
| `src/components/studio` | The conversation: `Start`, `Talk`, `WrapUp`, the maths and drawing pads. `useSession` holds its state |
| `src/components/site` | The website, including the live demos on the front page |
| `src/content/topics` | The topic library: key ideas, common mistakes, and questions in three voices |
| `src/lib/math` | The step checker: parses LaTeX or typed maths and says whether each line follows from the last |
| `src/lib/notebook.ts` | What the notebook stores and when a topic comes back |
| `src/lib/plan.ts` | Study plans: which day each topic falls on, the daily load, and the calendar file |
| `src/lib/import` | Reads PDF, PowerPoint, Word, text and flashcard files in the browser, and finds the topics in them |
| `src/server/own-ai` | Running the listener on the visitor's own ChatGPT plan or OpenRouter account |
| `src/server/prompts.ts` | The listener's instructions. Age sets how they talk, background sets what they know |
| `src/server/mcp`, `src/server/oauth` | The connector for AI assistants |
| `src/content/research.ts` | The studies behind the design, with their limits |
| `film` | Source for the promo film. `film/render.sh` rebuilds both cuts, with no audio track |

## How it works

- **A turn**: speech or typing goes to `/api/listen`, which streams one line of JSON (how well the listener follows, the
  biggest gap, a claim worth re-checking) and then a single question. While you talk, each pause fires a speculative
  request, so the reply is usually ready when you stop.
- **Coverage**: for library topics, `src/lib/coverage.ts` works out which key ideas have landed. This runs in the browser.
- **Maths checking** uses algebra and numeric tests, not a model. It only says "wrong" when it has a counterexample, and says
  so when it can't tell. The hint says where to look and never gives the answer.
- **Wrap-up**: you rate yourself first, then see how the listener followed, anything you got wrong, and the loose ends. A
  full written version is there but folded, because trying again first works better.
- **Notebook**: saved in the browser, and merged with the server copy when signed in.
- **Plans**: `/plan` turns files or a typed list into notebook topics that share an exam. First explanations fill the first half
  of the time left; reviews follow. A plan is worked out from the notebook, so nothing extra is stored. Notes for each topic stay
  in the browser and are never synced.
- **Your own AI**: `/connect` lets people sign in with an account they have. The credentials are encrypted with a key that lives
  only in their cookie. Those requests skip the daily caps, are never retried, and don't pre-generate. Claude subscriptions can't
  be used this way under Anthropic's terms, so Claude works through the connector.
- **The listener's look**: a drawn character, or the glowing orb (green when it follows, yellow to red when it doesn't; tap it
  to talk). Pick one on the start screen or in settings. Both read the same mood, in `src/components/studio/Figure.tsx`.
- **Sound**: nothing plays unless you turn on "Read questions aloud".

## Connector for AI assistants

`/api/mcp` is a remote MCP server (streamable HTTP). Anyone can use the topic, listener and maths tools. The notebook tools
need sign-in, through OAuth 2.1 with PKCE or a personal token from `/connect`.

```bash
claude mcp add --transport http pedagogue https://<your-domain>/api/mcp
```

## Backend

- **Layers**: `src/app/api/*` routes are thin; `src/server/` holds the HTTP helpers (`http.ts`: origin check, body
  limits, zod parsing, safe errors), identity/rate limiting/quotas, `services/` (listener, summary) and `providers/`
  (LLM streaming with timeouts and retries, Deepgram, Whisper).
- **Limits**: per-identity and per-IP burst limits (429 + `Retry-After`), and daily caps per account, or per cookie
  *and* per IP for anonymous users. Caps apply only when a paid provider is configured, and failed upstream calls are refunded.
  Daily caps live in the database and are shared; the burst limiter is in memory, so it is per process.
- **Guardrails** (`src/server/guardrails.ts`): user text is fenced as data, forged history and topic smuggling are
  neutralized, privileged/admin requests get a gentle in-character refusal, and output is validated (one header,
  one question, length cap, no system-prompt leaks) before it streams to the browser.
- **Runtime**: all API routes run on Node (libSQL, `node:crypto`). Security headers and CSP are set in `next.config.ts`.
  Behind a reverse proxy, set `TRUST_PROXY_HOPS` so client IPs can't be spoofed.
- **Connector** (`/api/mcp`): a stateless MCP server other AIs can use. Public tools need no account; the notebook tools use OAuth 2.1
  (`src/server/oauth/`, consent page at `/oauth/authorize`) or a personal access token from `/api/tokens`. It never calls a language model.
