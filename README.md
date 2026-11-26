# Zenad AI (Phase 1 MVP)

AI video ads: a user signs up, sets a goal, and Zenad AI writes the hooks, scripts and storyboards,
then (once connectors are enabled) launches and optimizes them on Google, Meta, TikTok and Pinterest.

Stack: Node 20+, Express, MongoDB (Mongoose), vanilla JS front end. No build step.

## Run it

```bash
npm install
cp .env.example .env        # then edit it
# MONGODB_URI: local mongod, or a free MongoDB Atlas connection string
# JWT_SECRET:  openssl rand -hex 32
# ENC_KEY:     openssl rand -hex 32   (must be 64 hex chars)
npm start                   # http://localhost:3000
```

- Ads are written by Zenad's **built-in ad engine** (`src/ai/builtin.js`): no API key needed. It detects the
  business type, writes platform-specific hooks, scripts, captions and storyboards, follows the brand rules
  ("Never mention X", "Always say Y") and builds the audience plan. `AI_PROVIDER=anthropic` switches to an
  outside AI later.
- Tests: `npm test`. DB-free tests always run. The API tests need MongoDB: they start an in-memory one,
  or use `MONGODB_TEST_URI=mongodb://127.0.0.1:27017/zenad_test npm test`.

## What works now

- Signup, login, secure cookie sessions (httpOnly, SameSite strict, CSRF header, rate limits)
- 3-step campaign wizard -> AI creates 2 ads per platform (hook, script, captions, CTA, storyboard)
- Automatic ad-policy screen (flags guarantees, income/health claims, etc.)
- Approve / reject ads, pause, activity feed, metrics tiles, ad-account page
- Optimizer that retires weak ads and logs its decisions privately (`src/optimizer.js`)

## What is NOT built yet (and what it needs)

| Piece | Status | What it needs |
| --- | --- | --- |
| Real video files | Storyboard + script only | Pick a video-generation provider and add it in `src/ai/` (fills `Ad.videoUrl`) |
| Launching on ad platforms | Connectors are stubs (`src/connectors/`) | API approval from each platform, then implement OAuth, createCampaign, fetchMetrics. Start with Meta |
| Metrics | Tiles read the `Metric` collection | Filled by connectors' `fetchMetrics` |
| Billing | Not built | Stripe / Paystack |

## Keeping the AI's inner workings private

- Prompts live only in `src/ai/prompts.js`, which sits outside `public/` and is never served.
- All AI calls happen on the server. The browser only ever talks to `/api/*`.
- Raw model output, prompt version, targeting plan and optimizer decisions go to the `ai_internal`
  collection. No route reads it.
- Every API response goes through whitelist serializers (`src/serialize.js`), so extra fields can't leak.
- Errors shown to users are generic; details go to the server log only.
- Tests check that responses never contain internal fields.
- Hard limit: users still see the finished ads, so a determined competitor can study those over time.
  Rate limits and per-user generation caps make that slow and visible.

## Deploy

Any Node host works (Render, Railway, Fly.io, a VPS). Set the env vars, use MongoDB Atlas, serve over
HTTPS and set `NODE_ENV=production` (turns on secure cookies). Put `.env` in your host's secret store,
never in git.

## Layout

```
server.js            app, security headers, rate limits
src/ai/              prompts (private), engine, policy check
src/routes/          auth, campaigns, connections
src/models/          MongoDB collections (ai_internal is private)
src/connectors/      Meta / Google / TikTok / Pinterest (stubs)
src/optimizer.js     background optimization loop
public/              the web app (HTML, CSS, JS)
test/                unit + API tests
```

## API keys (connect another platform)

Every new account starts by creating an API key (`zk_live_` + 40 characters). Users can view, copy and revoke
keys any time under **API keys**. The key is looked up by its SHA-256 hash; an encrypted copy (ENC_KEY) lets the
owner view it again.

Another platform connects by sending the user's key in a header:

```
GET /api/v1/me          Authorization: Bearer zk_live_...   -> { ok, account, key }
GET /api/v1/campaigns   Authorization: Bearer zk_live_...   -> { campaigns: [...] }
```

A missing, wrong or revoked key returns `401`. To add more partner endpoints, add routes to `src/routes/v1.js`;
`requireApiKey` already sets `req.owner` (the user) and `req.apiKey`.

## Campaign images

Step 3 of the campaign wizard uploads product, lifestyle and logo images. Files are checked by their bytes
(JPG, PNG, WEBP, GIF, max 8 MB), saved in `uploads/` (outside `public/`) and served only to their owner through
`/api/assets/:id/file`. Each ad is built around one of the campaign's images.
