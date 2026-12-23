# Krikbuzz Live

A real-time cricket match centre with live ball-by-ball updates, predictions, fan chat, AI commentary, and grounded Q&A — built with Node.js, Express, `ws`, React (Vite + Tailwind), MongoDB Atlas, and Groq.

## Features

- **Auth & roles:** Signup always creates a `fan`. An `admin` account is seeded from environment variables. Admin-only endpoint for manual ball simulation.
- **Always-live demo match (`demo`):** Fixed seeded cricket script, 1 ball every 2.5 seconds, looping forever with strictly increasing `seq` even after restarts (keeps latest 10,000 balls).
- **Zero-gap WebSocket replay:** Reconnecting clients send `?matchId=demo&since=<seq>` and get every missed ball in order before live balls, with no gaps or duplicates.
- **Over predictions & leaderboard:** Predict `0-5`, `6-10`, or `11+` before an over starts. Locked when the over begins, one prediction per fan per over (unique DB index + `loopNumber` separation), scored `10` exact / `3` adjacent / `0` far.
- **Live fan chat:** Realtime WebSocket broadcast, `5 messages / 10 seconds` rate limit (HTTP `429`), AI moderation with word-list backup (HTTP `422`).
- **AI commentary (non-blocking):** Generated after ball fan-out, cached by `eventKey`, only runs when at least one fan is watching, falls back to a template if AI fails.
- **Ask the match (zero hallucination):** AI only picks a predefined query label (`SCORE`, `TOP_SCORER`, `TOP_BOWLER`, `BOUNDARIES`, `EXTRAS`, `LAST_OVER`, `LAST_BALL`, `TARGET`, or `UNKNOWN`). The server calculates every number from stored balls and refuses out-of-scope questions.
- **Innings summary:** Automatic 3-highlight summary at the end of each innings (with template fallback).
- **Offline PWA scorecard:** Service worker + `localStorage` cache so the scorecard remains viewable offline.

## Quick Start

1. Install packages:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your values:
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `JWT_SECRET` (any long random string)
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`
   - `GROQ_API_KEY` (optional — app falls back cleanly if empty)
   - `GROQ_MODEL` (default: `openai/gpt-oss-20b`)
3. Build the React frontend:
   ```bash
   npm run build
   ```
4. Start the server (serves API, WebSocket `/ws`, and built React app on `PORT`):
   ```bash
   npm start
   ```

## Tests

- Unit and contract tests (Vitest):
  ```bash
  npm test
  ```
- 50-client realtime WebSocket test (while server is running):
  ```bash
  npm run test:realtime
  # or against a live URL:
  node scripts/realtime-test.js wss://your-app.onrender.com demo 50
  ```

## Deploy to Render (Single Free Web Service)

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Environment variables:** Set the same keys listed in `.env.example` (`PORT` is provided automatically by Render).
- **Health check path:** `/api/health`

## API Contract

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Returns `{ "status": "ok" }` |
| POST | `/api/auth/signup` | Create fan account, returns `{ token, user }` |
| POST | `/api/auth/login` | Log in, returns `{ token, user }` |
| GET | `/api/matches` | List matches (includes `demo`) |
| GET | `/api/matches/:id/balls?since=<seq>` | REST replay of balls after `seq` |
| GET | `/api/matches/:id/scorecard` | Current computed scorecard |
| POST | `/api/matches/:id/predictions` | Predict `0-5`, `6-10`, or `11+` for upcoming over |
| GET | `/api/matches/:id/leaderboard` | Live prediction leaderboard |
| POST | `/api/matches/:id/chat` | Send chat message (429 rate limit, 422 moderation) |
| POST | `/api/matches/:id/ask` | Grounded Q&A from stored match data |
| POST | `/api/matches/:id/simulate` | Admin-only manual ball simulation |
| WS | `/ws?matchId=<id>&since=<seq>` | Live ball stream with replay |
