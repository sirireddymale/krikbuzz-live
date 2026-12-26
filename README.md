# Krikbuzz Live

**Live link:** https://krikbuzz-live-9tm1.onrender.com

A real-time cricket match centre with live ball-by-ball updates, full scorecard, key moments, charts, predictions with streaks and badges, fan chat with moderation, AI commentary, and grounded Q&A — built with Node.js, Express, `ws`, React (Vite + Tailwind), MongoDB Atlas, and Groq.

## Test Logins

Use the demo **fan** account below to test signup-protected features (predictions, leaderboard, profile, and chat):

| Role | Email | Password |
|---|---|---|
| Demo Fan | `demofan@krikbuzz.live` | `DemoFan!Krikbuzz2026` |

> You can also sign up with any new email (public signup always creates a `fan` account). Admin credentials are kept private in environment variables and are never published.

## Feature Status (Honest)

| Requirement | Status | Notes |
|---|---|---|
| **M1** Auth & roles (`fan` / `admin`) | **Done** | Signup always assigns `fan`; admin seeded/synced from env; `401`/`403` enforced on server |
| **M2** Sequenced live feed & scorecard | **Done** | Always-live `demo` match (2.5s loop, 3 overs/innings), legal-only overs & run rate, full batting/bowling/extras/Total/FoW scorecard |
| **M3** Realtime WS fan-out & replay | **Done** | 50/50 live clients received balls in `< 1s` with `0` duplicates; `?since=<seq>` (including `since=0`) streams **every** stored ball via cursor batches with backpressure and zero gaps/duplicates |
| **M4** Predictions, locking & leaderboard | **Done** | Over locks on start (`409`), unique DB index blocks doubles (`409`), scores `10` / `3` / `0`, loop-safe, next match `Inn 1 Ov 1` stays open in final over, live-synced Profile & Leaderboard with streaks/badges |
| **M5** Fan chat, rate limit & moderation | **Done** | Realtime broadcast, `5 messages / 10s` (`429`) shared with quick reactions, AI moderation (`422`) with word-list backup |
| **M6** AI commentary & Ask the match | **Done** | Non-blocking validated commentary (persistent MongoDB `CommentaryCache`, blocks `"over X.Y"`, `"X.Y over"`, invented actions), Ask picks only predefined query labels with server-computed stats & prompt-injection refusal, automatic Groq 3-model fallback (`gpt-oss-20b` → `gpt-oss-120b` → `qwen3.8-27b`) |
| **M7** Mobile UI, states & accessibility | **Done** | Verified at `360×740` (zero sideways scroll, all 7 tabs & 4 nav items visible) and `1280×800`, loading/empty/error states, ARIA roles, arrow-key tab navigation |
| **G1** Scale WS across 2 instances (Redis) | **Not done** | Single Render free web service; scaling plan documented in [ARCHITECTURE.md](ARCHITECTURE.md) |
| **G2** AI innings summary (3 highlights) | **Done** | Code-validated numbers with automatic `AUTO` template fallback when Groq quotas are exhausted |
| **Bonus** Wicket push notifications | **Partly** | `Alerts ON/OFF` toggle uses browser Notification API / SW `showNotification` for live wickets; not Web Push/VAPID background delivery when the tab is closed |
| **Bonus** Offline PWA scorecard | **Partly** | `manifest.webmanifest`, service worker (`sw.js`), install button, and `localStorage` cache are live; full airplane-mode & OS install prompt not tested in automated headless checks |
| **Bonus** Voice "Ask the match" | **Partly** | Web Speech API `Mic` button toggles and submits transcript in supported browsers (Chrome/Edge); real microphone audio not tested in automated headless checks |

## AI Usage Log

| Tool | Role in this project |
|---|---|
| **Antigravity (with Gemini)** | Wrote and edited the backend, frontend, tests, docs, and verification scripts based on instructions |
| **Claude** | Helped plan requirements, review issues, and draft prompts |
| **Groq API** | Powers live app AI features: ball commentary, chat moderation, Ask query routing, and innings summaries (`openai/gpt-oss-20b` → `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` fallback) |
| **Manual testing by me** | Tested on laptop and phone: live score, login, prediction, chat, scorecard, and Ask the match |

## Quick Start

1. Install packages:
   ```bash
   npm install
   ```
2. Copy [.env.example](.env.example) to `.env` and fill in your values:
   - `PORT` (default `3000`; Render sets this automatically)
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `JWT_SECRET` (long random secret)
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (seeded/synced admin account)
   - `GROQ_API_KEY` (optional — app falls back cleanly to templates/word list/keyword matching if empty)
   - `GROQ_MODEL` (default: `openai/gpt-oss-20b`)
   - `SIMULATOR_INTERVAL_MS` (default: `2500`)
   - `SIMULATOR_ENABLED` (default: `true`)
3. Build the React frontend:
   ```bash
   npm run build
   ```
4. Start the server (serves API, WebSocket `/ws`, and built React app on `PORT`):
   ```bash
   npm start
   ```

## Tests

- Unit and contract tests (Vitest — 10 files, 42 tests):
  ```bash
  npm test
  ```
- 50-client realtime WebSocket test:
  ```bash
  npm run test:realtime
  # or against the live Render URL:
  node scripts/realtime-test.js wss://krikbuzz-live-9tm1.onrender.com demo 50
  ```

## Deploy to Render (Single Free Web Service)

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Environment variables:** Set the same keys listed in `.env.example` (`PORT` is provided automatically by Render).
- **Health check path:** `/api/health`

## API Contract (matches `PROBLEM.md`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Returns `{ "status": "ok" }` |
| POST | `/api/auth/signup` | `{ email, password, name }` → `{ token, user }` (always role `fan`) |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/api/matches` | List matches (includes `demo`) |
| GET | `/api/matches/:id/balls?since=<seq>` | `{ balls: [...] }`, streams **every** stored ball after `seq` in ascending order |
| WS | `/ws?matchId=<id>&since=<seq>` | JSON messages with `"type": "ball"` and increasing integer `"seq"` |
| POST | `/api/matches/:id/predictions` | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), auth required |
| GET | `/api/matches/:id/leaderboard` | Live leaderboard with streaks, accuracy, and badges |
| POST | `/api/matches/:id/chat` | `{ text }`, auth required (`429` rate limit, `422` moderation) |
| POST | `/api/matches/:id/ask` | `{ question }` → `{ answer, queryId, grounded }` |
| POST | `/api/matches/:id/simulate` | Admin only — simulate next or custom ball |

Additional app routes: `GET /api/auth/me`, `GET/PATCH /api/auth/profile`, `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/chat`, `GET /api/matches/:id/summary`, `GET /api/admin/overview` (admin only).
