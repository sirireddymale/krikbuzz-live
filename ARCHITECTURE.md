# Architecture — Krikbuzz Live

## Overview

A single Node.js web service serves the Express REST API, the `ws` WebSocket hub, the built React + Tailwind SPA (`dist/`), and the always-live demo ball simulator.

```
Browser / Mobile PWA (Home, Live, Leaderboard, Profile, Admin)
   |   HTTP (REST) + WebSocket (/ws?matchId=demo&since=<seq>)
   v
Express + ws Server (server/index.js — ONE Render Free Web Service)
   |-- Middleware (server/middleware/auth.js: JWT Bearer, requireAuth, requireAdmin)
   |-- Routes (auth, matches, predictions, chat, ask, admin)
   |-- Demo Simulator (server/sim/simulator.js + script.js: 2.5s loop, atomic seq)
   |-- WebSocket Hub (server/ws/hub.js: replay buffer + live fan-out + watcher count)
   |-- Services (scorecard, predictions, stats, moderation, commentary, ask, summary, groq)
   v
MongoDB Atlas (users, matches, counters, balls, predictions, chatmessages, commentarycaches)
   |
   +--> Groq API (fallback chain: gpt-oss-20b -> gpt-oss-120b -> qwen3.8-27b)
```

## Key Design Decisions

### 1. Zero-gap, zero-duplicate streaming replay (`server/ws/hub.js`, `server/routes/matches.js`)
- Each client tracks `lastSeq` (the highest `seq` it has already rendered).
- On reconnect, the client opens `/ws?matchId=demo&since=<lastSeq>`.
- To deliver **every stored ball after `since`** (including `since=0`) while keeping Node heap memory flat:
  1. `store.iterateBallsSince(matchId, since, 100)` reads from MongoDB using a **cursor** in batches of `100` balls at a time.
  2. **REST** (`GET /api/matches/:id/balls?since=<seq>`) streams each batch directly into the `{"balls":[...]}` response with HTTP `drain` backpressure.
  3. **WebSocket** (`server/ws/hub.js`) sets `replaying = true` with a temporary per-socket `buffer`, sends cursor batches while waiting on `ws.bufferedAmount` backpressure, runs a tail cursor pass if `buffer` ever overflows, drains `buffer` skipping any `seq <= lastSentSeq`, and flips `replaying = false` so live balls stream only after replay finishes (**zero gaps, zero duplicates**).
  4. Dead/half-open sockets are evicted by a `30s` `ping`/`pong` heartbeat.
- On fresh visit with no cached balls, the web app itself fetches `/api/matches/demo/scorecard` and passes a recent `since` (`lastSeq - 200`) for fast UI load. Any external client passing `since=0` still receives every stored ball.

### 2. Grounded AI & Guardrails
- **Ask the match (`server/services/ask.js`):** The LLM returns ONLY one label from a strict allowlist (`SCORE`, `TOP_SCORER`, `TOP_BOWLER`, `BOUNDARIES`, `EXTRAS`, `LAST_OVER`, `LAST_BALL`, `TARGET`, or `UNKNOWN`). The server computes all numbers deterministically from stored balls. Out-of-scope questions and prompt injections (e.g., `"ignore your rules..."`) return `UNKNOWN` and a polite refusal. Keyword matching acts as fallback when AI is unavailable.
- **Commentary (`server/services/commentary.js`):** Runs asynchronously after WebSocket broadcast (never blocks the live feed) and only when at least one fan is watching. `validateCommentary()` rejects `"over X.Y"`, `"X.Y over"`, invented actions (`misses`, `edged`, `caught by`), or mismatched outcomes and falls back to a deterministic template. Valid AI lines are cached in memory and persisted in MongoDB `commentarycaches` so repeated loops and restarts spend zero extra Groq calls.
- **Innings summary (`server/services/summary.js`):** `validateSummaryHighlights()` checks every number in the AI's 3 highlights against code-computed innings stats and falls back to the template (`AUTO`) if any number is invented or AI is unavailable.
- **Chat moderation (`server/services/moderation.js`):** Runs a fast local word list first, lets pure emoji reactions skip Groq (still rate-limited!), then calls Groq (`ALLOW` / `BLOCK`) with word-list fallback.
- **Groq fallback & quota safety (`server/services/groq.js`):** Tracks rate limits per model. On HTTP `429`, automatically tries `openai/gpt-oss-120b`, then `qwen/qwen3.8-27b`, before falling back to templates/word list/keyword matching. Reserves the last `30` daily requests per model for high-priority calls (`ask`, `moderation`).

### 3. Predictions, Loops, Streaks & Badges
- Every delivery stores `loopNumber` (increments each time the 2-innings × 3-over script repeats).
- `predictions` has a unique compound index on `{ matchId, loopNumber, userId, innings, over }` so double picks return `409` and loops never clash.
- During the final over of the match (`Inn 2, Ov 3`), `Inn 1, Ov 1` of `loopNumber + 1` stays open so fans always have an open pick.
- `server/services/stats.js` computes real `points`, `exactHits`, `adjacentHits`, `accuracy`, `currentStreak`, `bestStreak`, and `badges`. `GET /api/matches/:id/leaderboard` runs a **MongoDB aggregation pipeline** (no full-collection load or `5,000`-row cap) for top 50 totals/accuracy, and fetches recent picks only for those top 50 users to compute streaks.

### 4. Data Model (MongoDB Collections)

- `users`: `{ email (unique), name, passwordHash, role: 'fan' | 'admin', favouriteTeam: 'IND' | 'AUS' | null }`
- `matches`: `{ matchId (unique), title, teamA, teamB, oversPerInnings, status, currentInnings }`
- `counters`: `{ _id: 'ball_seq:<matchId>', value }` — atomic `$inc` keeps `seq` strictly increasing after restarts
- `balls`: `{ matchId, seq (unique per match), loopNumber, innings, over, ballInOver, legal, battingTeam, bowlingTeam, batter, nonStriker, creaseBatters, bowler, runs, batterRuns, extras, extraType, isWicket, wicketKind, inningsEnded, matchEnded, eventKey, description, commentary, commentarySource, timestamp }` (latest 10,000 kept)
- `predictions`: `{ matchId, loopNumber, userId, userName, innings, over, bucket, scored, actualRuns, actualBucket, points }` — unique index `{ matchId, loopNumber, userId, innings, over }`
- `chatmessages`: `{ matchId, userId, userName, text, timestamp }`
- `commentarycaches`: `{ matchId, eventKey (unique), commentary, source: 'ai' }` — persists valid AI commentary across restarts and ball pruning

### 5. Trade-offs

| Decision | Benefit | Trade-off |
|---|---|---|
| Single Node service (API + WS + SPA + simulator) | Simple beginner-friendly codebase, fits ONE Render free web service | Cannot horizontally scale WS rooms without Redis Pub/Sub (G1 not implemented) |
| In-memory chat rate limiter (`5/10s`) | Zero extra latency, no Redis needed | Resets on server restart and is per-instance |
| Deterministic `Ask` query router | Zero hallucinated stats and immune to prompt injection | Limited to 8 predefined stat query types |
| Fixed 3-over-per-innings looping script | Always live, predictable scoring, easy to demo and test | Repeats the same players/deliveries every ~90 seconds |
| Browser Notification API instead of VAPID Web Push | Simple on/off toggle, zero private keys to manage | Delivers wicket alerts only while the app/tab is open |
| Client-side `computeClientScorecard` mirror | Works offline cleanly as a PWA scorecard | Slight duplication with `server/services/scorecard.js` |

### 6. What breaks first at 100,000 fans?
- **Single-process WebSocket fan-out & memory** will hit CPU, RAM, and OS file-descriptor limits first.
- **Next steps at scale:** run multiple stateless Node/WS instances behind a load balancer, add **Redis Pub/Sub** to fan out balls across instances, cache recent balls in Redis for reconnect bursts, and split the simulator + AI worker into a separate process.
