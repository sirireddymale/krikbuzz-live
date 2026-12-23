import express from 'express';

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
