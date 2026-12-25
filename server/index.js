import http from 'http';
import { config } from './config.js';
import { connectDb } from './db.js';
import { createMongoStore } from './storage/mongoStore.js';
import { seedAdminAndMatches } from './services/seed.js';
import { createApp } from './app.js';
import { createWsHub } from './ws/hub.js';
import { createDemoSimulator } from './sim/simulator.js';
import { scoreCompletedOverIfReady } from './services/predictions.js';
import { createCommentaryService } from './services/commentary.js';
import { createSummaryService } from './services/summary.js';

async function start() {
  if (!config.mongodbUri) {
    console.error('Missing MONGODB_URI in .env. See .env.example for required variables.');
    process.exit(1);
  }

  await connectDb(config.mongodbUri);

  const store = createMongoStore();
  await seedAdminAndMatches({
    store,
    adminEmail: config.adminEmail,
    adminPassword: config.adminPassword,
    adminName: config.adminName,
  });

  let wsHub = null;
  let simulator = null;

  const summaryService = createSummaryService({
    store,
    groqApiKey: config.groqApiKey,
    groqModel: config.groqModel,
    onSummary: (matchId, summary) => {
      if (wsHub) wsHub.broadcast(matchId, { type: 'summary', ...summary });
    },
  });

  const commentaryService = createCommentaryService({
    store,
    groqApiKey: config.groqApiKey,
    groqModel: config.groqModel,
    getWatcherCount: (matchId) => (wsHub ? wsHub.getWatcherCount(matchId) : 0),
    onCommentary: (matchId, seq, commentary, source) => {
      if (wsHub) wsHub.broadcast(matchId, { type: 'commentary', matchId, seq, commentary, source });
    },
  });

  const cachedCount = await commentaryService.warmCacheFromStore('demo');
  if (cachedCount > 0) {
    console.log(`Loaded ${cachedCount} cached AI commentary lines from MongoDB`);
  }

  const app = createApp({
    store,
    jwtSecret: config.jwtSecret,
    groqApiKey: config.groqApiKey,
    groqModel: config.groqModel,
    summaryService,
    getWatcherCount: (matchId) => (wsHub ? wsHub.getWatcherCount(matchId) : 0),
    onChatMessage: (matchId, message) => {
      if (wsHub) wsHub.broadcast(matchId, { type: 'chat', message });
    },
    onSimulate: async (matchId, body) => {
      if (matchId === 'demo' && simulator) {
        const hasCustom = body && Object.keys(body).length > 0;
        const ball = await simulator.emitNextBall(hasCustom ? body : null);
        return { ok: true, ball };
      }
      return { ok: true, matchId };
    },
  });

  const server = http.createServer(app);
  wsHub = createWsHub({ server, store });

  simulator = createDemoSimulator({
    store,
    matchId: 'demo',
    intervalMs: config.simulatorIntervalMs,
    onBall: async (ball) => {
      // 1. Fan out immediately so live feed is NEVER blocked by AI
      wsHub.broadcastBall(ball.matchId, ball);

      // 2. Score completed over predictions & broadcast leaderboard
      await scoreCompletedOverIfReady({
        store,
        ball,
        onLeaderboardUpdate: (matchId, leaderboard) => {
          wsHub.broadcast(matchId, { type: 'leaderboard', matchId, leaderboard });
        },
      });

      // 3. Fire-and-forget AI commentary (only if watchers > 0, cached by eventKey)
      commentaryService.scheduleForBall(ball);

      // 4. Fire-and-forget innings summary when an innings ends
      summaryService.scheduleForBall(ball);
    },
  });

  await simulator.init();
  if (config.simulatorEnabled) {
    simulator.start();
  }

  server.listen(config.port, () => {
    console.log(`Krikbuzz Live listening on http://localhost:${config.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
