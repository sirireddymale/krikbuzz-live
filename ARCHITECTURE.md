# Architecture — Krikbuzz Live

## Overview

A single Node.js service serves:
1. **Express REST API** (`/api/*`)
2. **WebSocket Hub** (`/ws`) using `ws`
3. **React + Tailwind SPA** (`dist/`, built by Vite)
4. **Demo Ball Simulator** running every 2.5 seconds

```
Browser / Mobile PWA (Home, Live, Leaderboard, Profile, Admin)
   |   HTTP (REST) + WebSocket (/ws?matchId=demo&since=<seq>)
   v
Express + ws Server (ONE Render Web Service)
   |-- Auth & Role Middleware (JWT Bearer, fan/admin)
   |-- Demo Simulator (2.5s loop, 3 overs/innings, atomic seq counter)
   |-- WebSocket Hub (replay buffer + live fan-out + watcher count)
   |-- Services (scorecard, predictions, stats/streaks, moderation, commentary, ask, summary)
   v
MongoDB Atlas (users, matches, counters, balls, predictions, chatmessages)
   |
   +--> Groq API (optional, reasoning-safe token floor, quota guard, cache/fallback)
```

## Key Design Decisions

### 1. How does a reconnecting fan get missed balls?
- The client tracks `lastSeq` (highest `seq` already displayed).
- On disconnect, the client auto-reconnects to `/ws?matchId=demo&since=<lastSeq>`.
- On the server (`server/ws/hub.js`):
  1. The socket starts in `replaying = true` with a temporary `buffer`.
  2. Live balls arriving during the DB read are queued into `buffer`.
  3. All balls with `seq > since` are sent in ascending order.
  4. `buffer` is drained, skipping any ball with `seq <= lastSentSeq` — **zero gaps, zero duplicates**.
  5. `replaying` flips to `false` and future live balls stream directly.

### 2. How do you stop the AI from inventing stats?
- **Ask the match (`server/services/ask.js`):** The LLM returns ONLY one label from a strict allowlist (`SCORE`, `TOP_SCORER`, `TOP_BOWLER`, `BOUNDARIES`, `EXTRAS`, `LAST_OVER`, `LAST_BALL`, `TARGET`, or `UNKNOWN`). The server computes all numbers deterministically from MongoDB balls and refuses out-of-scope questions and prompt injections (e.g. `"ignore your rules..."`).
- **Commentary (`server/services/commentary.js`):** Runs asynchronously after WebSocket broadcast (never blocks the feed). `validateCommentary()` rejects `"over X.Y"`, `"X.Y over"`, invented actions (`misses`, `edged`, `caught by`), or mismatched outcomes and falls back to a deterministic template. Valid AI lines are cached in memory and persisted in MongoDB (`CommentaryCache`) so repeated demo loops and restarts spend zero extra Groq calls.
- **Groq Model Fallback & Quota Safety (`server/services/groq.js`):** Each Groq model on the free tier has its own `100/24h` bucket. If the primary model returns `429`, `callGroq()` automatically falls back to `openai/gpt-oss-120b`, then `qwen/qwen3.8-27b`, before falling back to templates, the backup word list, or Ask keyword matching. Low-priority calls (`commentary`, `summary`) reserve the last `30` daily requests per model for high-priority calls (`ask`, `moderation`).
- **Innings Summary (`server/services/summary.js`):** `validateSummaryHighlights()` checks every number written by the LLM against code-computed innings stats and falls back to the template (`AUTO`) if any number is invented or Groq quota is exhausted.
- **Moderation (`server/services/moderation.js`):** Fast local word list runs first; pure emoji reactions bypass Groq (saving quota while still obeying the `5/10s` rate limit); text messages are checked by Groq (`ALLOW`/`BLOCK`) with word-list fallback.

### 3. How are predictions, loops, streaks, and badges handled?
- Every ball carries a `loopNumber`. Predictions have a unique compound index on `{ matchId, loopNumber, userId, innings, over }` so double picks return `409` and loops never clash.
- During the final over of the match (`Inn 2, Ov 3`), `Inn 1, Ov 1` of `loopNumber + 1` stays open so fans always have an open pick.
- `server/services/stats.js` computes real points, exact hits, accuracy, current streak, best streak, and earned badges directly from stored predictions.

### 4. What breaks first at 100,000 fans?
- **Single-process WebSocket fan-out & memory:** One Node.js process holding 100,000 open sockets hits CPU, memory, and OS file-descriptor limits first.
- **Scaling plan:**
  1. Run multiple stateless Node/WS instances behind a load balancer.
  2. Use **Redis Pub/Sub** so the simulator publishes once and every instance fans out to its local sockets.
  3. Cache recent balls in Redis so reconnect bursts do not hit MongoDB directly.
  4. Separate the simulator and AI worker from WebSocket fan-out processes.

## Data Model (MongoDB)

- `users`: `{ email (unique), name, passwordHash, role: 'fan' | 'admin', favouriteTeam: 'IND' | 'AUS' | null }`
- `matches`: `{ matchId (unique), title, teamA, teamB, oversPerInnings, status, currentInnings }`
- `counters`: `{ _id: 'ball_seq:<matchId>', value }` — atomic `$inc` keeps `seq` strictly increasing after restarts
- `balls`: `{ matchId, seq (unique per match), loopNumber, innings, over, ballInOver, legal, batter, nonStriker, creaseBatters, bowler, runs, batterRuns, extras, extraType, isWicket, wicketKind, eventKey, description, commentary, commentarySource, timestamp }` (latest 10,000 kept)
- `predictions`: unique index on `{ matchId, loopNumber, userId, innings, over }`
- `chatmessages`: `{ matchId, userId, userName, text, timestamp }`
- `commentarycaches`: `{ matchId, eventKey (unique), commentary, source: 'ai' }` — survives restarts and ball pruning beyond 10,000 balls
