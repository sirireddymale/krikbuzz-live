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

      // Stream ALL stored balls after `since` in the exact {"balls":[...]} JSON shape
      // so memory stays flat even when returning 10,000 balls from since=0.
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
      });

      const writeChunk = (chunk) =>
        new Promise((resolve) => {
          if (clientClosed || res.destroyed || res.writableEnded) {
            resolve(false);
            return;
          }
          const ok = res.write(chunk);
          if (ok) {
            resolve(true);
          } else {
            const onDone = () => {
              res.off('drain', onDone);
              res.off('close', onDone);
              resolve(!clientClosed && !res.destroyed);
            };
            res.once('drain', onDone);
            res.once('close', onDone);
          }
        });

      res.status(200);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      await writeChunk('{"balls":[');

      let first = true;
      if (store.iterateBallsSince) {
        for await (const batch of store.iterateBallsSince(matchId, since, 100)) {
          if (clientClosed || res.destroyed) break;
          let chunk = '';
          for (const ball of batch) {
            chunk += (first ? '' : ',') + JSON.stringify(ball);
            first = false;
          }
          if (chunk && !(await writeChunk(chunk))) break;
        }
      } else {
        const balls = await store.getBallsSince(matchId, since);
        let chunk = '';
        for (const ball of balls) {
          chunk += (first ? '' : ',') + JSON.stringify(ball);
          first = false;
        }
        if (chunk) await writeChunk(chunk);
      }

      if (!clientClosed && !res.destroyed && !res.writableEnded) {
        res.end(']}');
      }
      return undefined;
    } catch {
      if (!res.headersSent) {
        return res.status(500).json({ error: 'Could not load balls' });
      }
      if (!res.destroyed && !res.writableEnded) {
        res.end();
      }
      return undefined;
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
