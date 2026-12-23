# Architecture — Krikbuzz Live

## Overview

A single Node.js service serves:
1. **Express REST API** (`/api/*`)
2. **WebSocket Hub** (`/ws`) using `ws`
3. **React + Tailwind SPA** (`dist/`, built by Vite)
4. **Demo Ball Simulator** running every 2.5 seconds

```
Browser / Mobile PWA
   |   HTTP (REST) + WebSocket (/ws?matchId=demo&since=<seq>)
   v
Express + ws Server (ONE Render Web Service)
   |-- Auth Middleware (JWT Bearer, fan/admin roles)
   |-- Demo Simulator (2.5s loop, atomic seq counter)
   |-- WebSocket Hub (replay buffer + live fan-out)
   |-- Services (scorecard, predictions, moderation, commentary, ask, summary)
   v
MongoDB Atlas (users, matches, counters, balls, predictions, chatmessages)
   |
   +--> Groq API (optional, timeout-guarded, cached/fallback protected)
```

## Walkthrough Answers

### 1. How does a reconnecting fan get missed balls?
- The client stores `lastSeq` (the highest `seq` it has already rendered).
- When the connection drops, the client auto-reconnects to `/ws?matchId=demo&since=<lastSeq>`.
- On the server (`server/ws/hub.js`):
  1. The socket starts in `replaying = true` mode with a temporary `buffer`.
  2. Any live balls broadcast during the DB read are pushed into `buffer`.
  3. The server reads all balls with `seq > since` sorted ascending and sends them in order.
  4. The server drains `buffer`, skipping any ball with `seq <= lastSentSeq` so there are **no gaps and no duplicates**.
  5. Then `replaying` becomes `false` and future live balls stream directly.
- The REST equivalent `GET /api/matches/:id/balls?since=<seq>` provides the same replay over HTTP.

### 2. How do you stop the AI from inventing stats?
- **Ask the match (`server/services/ask.js`):** The LLM is strictly restricted to returning ONE label from a fixed allowlist (`SCORE`, `TOP_SCORER`, `TOP_BOWLER`, `BOUNDARIES`, `EXTRAS`, `LAST_OVER`, `LAST_BALL`, `TARGET`, or `UNKNOWN`). The server executes the corresponding deterministic function on stored MongoDB balls and formats the answer with real computed numbers. Unknown or future-looking questions return a polite refusal.
- **Commentary (`server/services/commentary.js`):** Runs asynchronously after the ball is already broadcast (never blocks the feed). It receives only the single ball's JSON facts, caches repeated `eventKey` balls, only runs when `getWatcherCount(matchId) > 0`, and falls back to a deterministic template if Groq fails.
- **Moderation (`server/services/moderation.js`):** Checks a fast local word list first, then asks Groq to reply only `ALLOW` or `BLOCK`, falling back cleanly to the word list if Groq is down.

### 3. What breaks first at 100,000 fans?
- **Single-process WebSocket fan-out & memory:** One Node.js process holding 100,000 open WebSocket connections will hit CPU/event-loop saturation and OS file-descriptor/memory limits first.
- **How to scale it:**
  1. Run multiple stateless Node/WS instances behind a load balancer.
  2. Add **Redis Pub/Sub** so the simulator publishes each ball once to Redis and every WS instance fans it out to its local sockets.
  3. Serve recent balls from a Redis cache so reconnecting fans don't hammer MongoDB with replay queries simultaneously.
  4. Use a separate worker process for simulator + AI tasks so commentary/summary never compete with WebSocket fan-out.

## Data Model (MongoDB)

- `users`: `{ email (unique), name, passwordHash, role: 'fan' | 'admin' }`
- `matches`: `{ matchId (unique), title, teamA, teamB, oversPerInnings, status, currentInnings }`
- `counters`: `{ _id: 'ball_seq:<matchId>', value }` — atomic `$inc` ensures `seq` strictly increases even after restarts
- `balls`: `{ matchId, seq (unique per match), loopNumber, innings, over, ballInOver, legal, batter, bowler, runs, batterRuns, extras, extraType, isWicket, eventKey, description, commentary, timestamp }` (latest 10,000 kept)
- `predictions`: unique index on `{ matchId, loopNumber, userId, innings, over }` prevents double predictions and keeps match loops separate
- `chatmessages`: `{ matchId, userId, userName, text, timestamp }`
