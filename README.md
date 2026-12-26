# Krikbuzz Live

**Live link:** https://krikbuzz-live-9tm1.onrender.com

A real-time cricket match centre with live ball-by-ball updates, full scorecard, key moments, charts, predictions with streaks and badges, fan chat with moderation, AI commentary, and grounded Q&A — built with Node.js, Express, `ws`, React (Vite + Tailwind), MongoDB Atlas, and Groq.

## Features

- **Navigation (mobile bottom bar + desktop top nav):** `Home`, `Live`, `Leaderboard`, `Profile`, plus `Admin` (shown only to admins and enforced on the server).
- **Auth, roles & profile:** Signup always creates a `fan`. Seeded `admin` account from environment variables. Profile displays real points, rank, accuracy, prediction history, streaks, badges, favourite team (`IND` / `AUS`), wicket alert settings, and log out.
- **Always-live demo match (`demo`):** Fixed 3-over-per-innings cricket script, 1 ball every 2.5s, looping forever with strictly increasing `seq` even after restarts (keeps latest 10,000 balls).
- **Zero-gap WebSocket replay:** Reconnecting clients send `?matchId=demo&since=<seq>` and get every missed ball in order before live balls, with no gaps or duplicates.
- **Full scorecard & live stats:** Clear Batting & Bowling headings (full column names on desktop, compact on phone), `On strike` / `At crease` badges, extras breakdown, Total row, fall of wickets, SR/Econ legend, current partnership (both batters at crease), CRR & RRR. Tap any player to inspect their live stats modal.
- **Key moments & charts:** Filterable timeline (wickets, sixes, fours, milestones), Runs Per Over bar chart, and IND vs AUS Run Race cumulative SVG chart.
- **Predictions, streaks & leaderboard:** Predict `0-5`, `6-10`, or `11+` for any open over. Always auto-selects the first open over; during the final over of the match, keeps next match's Innings 1 Over 1 open. Unique DB index prevents double picks; Your Picks, Total, Leaderboard, and Profile all read the same server-computed stats (`computeUserStats`) and refresh live after each over.
- **Live fan chat & quick reactions:** Realtime WebSocket broadcast, `5 messages / 10s` rate limit (`429`) shared by text and quick emoji reactions, AI moderation (`422`) with word-list backup.
- **AI commentary (non-blocking) & innings summary:** Generated after ball fan-out and validated against the ball data (blocks `"over X.Y"`, `"X.Y over"`, invented actions like `"misses"`, wrong outcomes, and invented fielder names; falls back to template if invalid). Cached in memory and persisted in MongoDB (`CommentaryCache`) so valid AI lines survive restarts. Automatic model fallback on HTTP `429` (`openai/gpt-oss-20b` → `openai/gpt-oss-120b` → `qwen/qwen3.8-27b`) before falling back to templates/word list, with the last 30 requests per model reserved for Ask and moderation. Collapsible Previous Innings Summary validates every AI number against code-computed stats.
- **Ask the match (zero hallucination):** AI only picks a predefined query label (`SCORE`, `TOP_SCORER`, `TOP_BOWLER`, `BOUNDARIES`, `EXTRAS`, `LAST_OVER`, `LAST_BALL`, `TARGET`, or `UNKNOWN`). The server computes every number from stored balls and safely refuses out-of-scope questions. Includes voice input (`Mic`) via the Web Speech API.
- **PWA, alerts, animations & share:** Install button (`beforeinstallprompt`), offline scorecard cache (`sw.js` + `localStorage`), wicket alerts toggle (`Alerts ON/OFF`), big 4/6/W animation with `prefers-reduced-motion` support, and Share score button.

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
| GET | `/api/auth/profile` | Auth required — real points, rank, accuracy, streaks, badges, history |
| PATCH | `/api/auth/profile` | Auth required — update `favouriteTeam` (`IND`, `AUS`, or `null`) |
| GET | `/api/matches` | List matches (includes `demo`) |
| GET | `/api/matches/:id/balls?since=<seq>` | REST replay of balls after `seq` |
| GET | `/api/matches/:id/scorecard` | Current computed full scorecard |
| POST | `/api/matches/:id/predictions` | Predict `0-5`, `6-10`, or `11+` for an open over |
| GET | `/api/matches/:id/predictions/me` | Auth required — current, next-match, and past picks + server `totalPoints`, `stats`, and `rank` |
| GET | `/api/matches/:id/leaderboard` | Live leaderboard with streaks, accuracy, and badges |
| POST | `/api/matches/:id/chat` | Send chat message or reaction (`429` rate limit, `422` moderation) |
| POST | `/api/matches/:id/ask` | Grounded Q&A from stored match data |
| GET | `/api/matches/:id/summary` | Latest innings summary |
| POST | `/api/matches/:id/simulate` | Admin only — simulate next or custom ball |
| GET | `/api/admin/overview` | Admin only — DB counts, watchers, and Groq status |
| WS | `/ws?matchId=<id>&since=<seq>` | Live ball, commentary, leaderboard, chat, and summary stream |
