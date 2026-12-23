import http from 'http';
import { config } from './config.js';
import { connectDb } from './db.js';
import { createMongoStore } from './storage/mongoStore.js';
import { seedAdminAndMatches } from './services/seed.js';
import { createApp } from './app.js';
import { createWsHub } from './ws/hub.js';
import { createDemoSimulator } from './sim/simulator.js';
import { scoreCompletedOverIfReady } from './services/predictions.js';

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

  const app = createApp({
    store,
    jwtSecret: config.jwtSecret,
    groqApiKey: config.groqApiKey,
    groqModel: config.groqModel,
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
      wsHub.broadcastBall(ball.matchId, ball);
      await scoreCompletedOverIfReady({
        store,
        ball,
        onLeaderboardUpdate: (matchId, leaderboard) => {
          wsHub.broadcast(matchId, { type: 'leaderboard', matchId, leaderboard });
        },
      });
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
