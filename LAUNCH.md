# Going public: launch checklist

Status (2026-11-14): runs locally in demo mode, `npm run build` passes, typecheck, lint and all 127 tests are green.
Nothing below is done yet. The **Blockers** have to be finished before the URL is shared: without them, strangers can
run up your Anthropic bill or quietly lose data.

## 0. Keys (do this first, locally)

- [ ] **Get a real Anthropic API key.** A Claude subscription (Pro/Max, including the $100 plan) does **not** come with
      API access. Create a key at <https://platform.claude.com> → API keys. It starts with `sk-ant-api…` and is billed
      separately (pay as you go). Do not use a Claude Code OAuth token (`sk-ant-oat…`): it's only for Claude Code.
- [ ] Paste it into `.env.local` as `ANTHROPIC_API_KEY=` (that file is gitignored; `LLM_PROVIDER=anthropic` is already set).
      Restart `npm run dev`, then open Settings in the app: "Listener" should say **Anthropic**, not "Demo".
- [ ] Set a **monthly spend limit** in the Anthropic Console (Billing → Limits) before anything goes public.
- [ ] Run the real-model checks: `npm run eval:persona` (red-team and persona tests against the live model).

## 1. Blockers

- [ ] **Move storage off the local SQLite file.** `src/lib/db.ts` writes sessions **and daily quotas** to
      `data/explain-back.db` with `node:sqlite`. On Vercel and on Cloud Run the disk is temporary and not shared between
      instances, so quotas reset all the time (anyone could spend your API budget) and saved sessions vanish.
      Options:
  - **Turso / libSQL** (recommended): keeps SQLite SQL, so `db.ts` changes the least. Works on both Vercel and Cloud Run.
  - **Neon Postgres** (Vercel Marketplace) or **Cloud SQL Postgres** (GCP): needs the queries ported to Postgres.
- [ ] **Shared rate limiter.** `src/server/rate-limit.ts` keeps burst counts in memory per instance. Move it to a
      shared store: **Upstash Redis** (Vercel Marketplace, also works from Cloud Run) or Memorystore on GCP. Or put the
      burst counters in the same DB table as the quotas.
- [ ] **Set `TRUST_PROXY_HOPS=1`** in production (both Vercel and Cloud Run sit behind one proxy that appends
      `X-Forwarded-For`). At 0, the per-IP limits can be faked with a header.
- [ ] **Turn on the cost ceilings:** set `GLOBAL_DAILY_LLM_CALLS` (e.g. 2000 to start) and check `FREE_DAILY_TURNS`,
      `SIGNED_IN_DAILY_TURNS` and `FREE_DAILY_SUMMARIES` in `.env.example`.

## 2. Pick a host

Both work once storage and rate limiting are external (section 1).

| | Vercel (recommended) | Google Cloud Run |
| --- | --- | --- |
| Setup | `vercel link`, set env vars, push to deploy | Dockerfile (`output: "standalone"`), Artifact Registry, `gcloud run deploy` |
| Previews | Automatic per branch/PR | Manual |
| Database | Turso or Neon via Marketplace | Turso, or Cloud SQL |
| Cost at low traffic | Hobby is free, but **not for commercial use**; Pro is $20/mo | Free tier, then pay per request |

- [ ] Decide the host. Note: Vercel Hobby doesn't allow commercial use. If you'll charge money or show ads, use Pro or Cloud Run.
- [ ] Check that `node:sqlite` isn't imported anywhere after the DB move (it still needs Node 22.13+ if it stays).
- [ ] Vercel: link the repo, set the Node version to 22+, add all production env vars (section 3), deploy a preview first.
- [ ] Cloud Run: add `output: "standalone"` to `next.config.ts`, write a Dockerfile, put secrets in Secret Manager,
      set max instances (e.g. 3) so a traffic spike can't run up a huge bill.

## 3. Production env vars

- [ ] `ANTHROPIC_API_KEY`, `LLM_PROVIDER=anthropic`
- [ ] `AUTH_SECRET` (new value for prod: `npx auth secret`), `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
- [ ] `TRUST_PROXY_HOPS=1`, `GLOBAL_DAILY_LLM_CALLS`, the DB URL/token, the Redis URL/token
- [ ] `DEEPGRAM_API_KEY` (optional: better speech-to-text; without it, browser speech is used)
- [ ] `ALLOWED_ORIGINS` only if the app is served from more than one domain

## 4. Google sign-in

The Google Cloud "API keys" you have aren't what sign-in uses. It needs an **OAuth client**:
- [ ] Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application).
- [ ] Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google` and
      `https://<your-domain>/api/auth/callback/google`.
- [ ] OAuth consent screen: set the app name, support email, privacy policy URL (`/privacy`), then **Publish** it
      (while it's in "Testing", only listed test users can sign in).

## 5. Domain, security, polish

- [ ] Custom domain + HTTPS (both hosts do certificates automatically).
- [ ] Re-check the CSP in `next.config.ts` against the production domain (Deepgram hosts are already allowed).
- [ ] Error tracking and uptime (e.g. Sentry, Vercel Observability, or Cloud Logging alerts on 5xx).
- [ ] Review `/privacy`: what's stored, the retention period (`SESSION_RETENTION_DAYS`), and that transcripts go to Anthropic.
      Add simple terms of use. The app has kid *personas*, but if real children might use it, get advice on COPPA/GDPR-K.
- [ ] Optional model change: the default listener is `claude-haiku-4-5`. `claude-haiku-5-5` is newer and about 10x cheaper,
      but it rejects the `temperature` that `src/server/providers/llm.ts` sends, and has thinking on by default (slower
      first token). Switching means dropping `temperature` for Anthropic, setting a low `output_config.effort`, and
      re-running `npm run eval:persona`.

## 6. Ship it

- [ ] Commit the current work (the `src/content/messages` library is still untracked) and merge the branch into `main`.
- [ ] Add CI (GitHub Actions running `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` on each PR).
- [ ] Deploy a preview, test on a phone (mic permission, Safari speech), then promote to production.
- [ ] Watch the Anthropic Console usage page for the first few days.
