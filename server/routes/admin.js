import express from 'express';
import { isGroqQuotaBlocked } from '../services/groq.js';

export function createAdminRouter({ store, requireAuth, requireAdmin, getWatcherCount = () => 0 }) {
  const router = express.Router();

  // Strictly admin-only on the server
  router.get('/overview', requireAuth, requireAdmin, async (req, res) => {
    try {
      const matchId = req.query.matchId || 'demo';
      const counts = store.getAdminCounts
        ? await store.getAdminCounts(matchId)
        : { users: 0, balls: 0, predictions: 0, chatMessages: 0 };
      const lastBall = await store.getLastBall(matchId);
      const match = await store.findMatchById(matchId);

      return res.json({
        match,
        counts,
        watchers: getWatcherCount(matchId),
        lastSeq: lastBall?.seq || 0,
        lastBall: lastBall || null,
        groqQuotaPaused: isGroqQuotaBlocked(),
      });
    } catch {
      return res.status(500).json({ error: 'Could not load admin overview' });
    }
  });

  return router;
}
