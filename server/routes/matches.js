import express from 'express';
import { computeScorecard } from '../services/scorecard.js';

export function createMatchesRouter({ store, requireAuth, requireAdmin, onSimulate }) {
  const router = express.Router();

  router.get('/', async (_req, res) => {
    try {
      const matches = await store.listMatches();
      return res.json({ matches });
    } catch {
      return res.status(500).json({ error: 'Could not load matches' });
    }
  });

  router.get('/:id/balls', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const rawSince = Number(req.query.since);
      const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

      const balls = await store.getBallsSince(matchId, since);
      return res.json({ balls });
    } catch {
      return res.status(500).json({ error: 'Could not load balls' });
    }
  });

  router.get('/:id/scorecard', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const recentBalls = await store.getRecentBalls(matchId, 200);
      const scorecard = computeScorecard(recentBalls);
      return res.json({ match, scorecard });
    } catch {
      return res.status(500).json({ error: 'Could not load scorecard' });
    }
  });

  router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      if (onSimulate) {
        const result = await onSimulate(matchId, req.body || {});
        return res.json(result);
      }

      return res.json({ ok: true, matchId, message: 'Simulation triggered' });
    } catch (err) {
      return res.status(err.statusCode || 500).json({
        error: err.message || 'Could not simulate ball',
      });
    }
  });

  return router;
}
