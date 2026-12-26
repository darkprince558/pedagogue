# Going public: launch checklist

The code is ready to deploy. What's left needs accounts, keys or decisions that only you can supply.

## 1. Keys

- [ ] **Anthropic API key** from <https://platform.claude.com>. A Claude subscription doesn't include API access, and a Claude
      Code token won't work. Set a monthly spend limit there first.
- [ ] Put it in `.env.local`, then run `npm run eval:persona`. The prompts and the default model (`claude-haiku-5-5`) have been
      tested against simulated replies, not against the live model.
- [ ] **Google sign-in**: Cloud Console, Credentials, OAuth client ID (Web application). Redirect URIs:
      `http://localhost:3000/api/auth/callback/google` and `https://<domain>/api/auth/callback/google`. Fill in the consent
      screen with the `/privacy` and `/terms` links, then **publish** it, or only listed test users can sign in.
- [ ] `AUTH_SECRET`: a new one for production (`npx auth secret`).

## 2. Host

**One machine with a disk** (Fly.io, a VPS, any Docker host) is the simplest. `Dockerfile` and `fly.toml` are ready; the
commands are at the top of `fly.toml`. SQLite lives on the volume.

**Vercel or several machines**: set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` (Turso). Without them, saved work and daily caps
vanish on each restart. Burst limits are counted per instance there; daily caps are shared. Vercel's free plan doesn't allow commercial use.

- [ ] `PUBLIC_URL=https://<domain>`. Set it before anyone connects an assistant: changing it later disconnects them.
- [ ] `TRUST_PROXY_HOPS`: how many proxies add to `X-Forwarded-For`. 1 on most hosts. `fly.toml` says 2, which is an
      assumption; check a real request's header after the first deploy. Too low or too high weakens the per-IP limits.
- [ ] `GLOBAL_DAILY_LLM_CALLS` (try 2000) and the other daily caps in `.env.example`.

## 3. Check on the live site

- [ ] `/api/health` returns `{"ok":true}`.
- [ ] A conversation on a real phone, by voice, in Safari and in Chrome.
- [ ] Sign in, wrap up a topic, and see it in the notebook on a second device.
- [ ] Add `https://<domain>/api/mcp` to Claude as a custom connector and ask what's due. Do the same in any other assistant
      you mention publicly. The sign-in flow has been tested with a local client only.

## 4. Before you promote it

- [ ] **Check the studies on `/science` against the papers.** The summaries were written from abstracts and published
      extracts, because the journals weren't reachable. The figures for Rozenblit & Keil, Lipko et al. and VanLehn came
      partly from secondary sources.
- [ ] Read `/privacy` and `/terms` as the person responsible for them. If children may use this, get advice on COPPA and
      GDPR-K: the child is only a character, but the topics suit school pupils.
- [ ] Turn on uptime and error alerts at your host.
