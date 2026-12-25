import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import { config } from './config.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';
import { createAdminRouter } from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

export function createApp({
  store,
  jwtSecret = config.jwtSecret,
  groqApiKey = config.groqApiKey,
  groqModel = config.groqModel,
  groqFn,
  summaryService,
  getWatcherCount,
  onSimulate,
  onChatMessage,
} = {}) {
  const app = express();

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  if (store) {
    const { requireAuth, requireAdmin } = createAuthMiddleware({ store, jwtSecret });
    app.use('/api/auth', createAuthRouter({ store, jwtSecret, requireAuth }));
    app.use(
      '/api/matches',
      createMatchesRouter({ store, requireAuth, requireAdmin, onSimulate })
    );
    app.use(
      '/api/matches',
      createPredictionsRouter({ store, requireAuth })
    );
    app.use(
      '/api/matches',
      createChatRouter({
        store,
        requireAuth,
        groqApiKey,
        groqModel,
        groqFn,
        onChatMessage,
      })
    );
    app.use(
      '/api/matches',
      createAskRouter({
        store,
        groqApiKey,
        groqModel,
        groqFn,
        summaryService,
      })
    );
    app.use(
      '/api/admin',
      createAdminRouter({ store, requireAuth, requireAdmin, getWatcherCount })
    );
  }

  // Unknown API routes return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve built React app in production
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
