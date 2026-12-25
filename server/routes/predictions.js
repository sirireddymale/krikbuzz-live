import express from 'express';
import {
  isValidBucket,
  getCurrentLoop,
  resolvePredictionTargetLoop,
} from '../services/predictions.js';
import { computeUserStats } from '../services/stats.js';

export function createPredictionsRouter({ store, requireAuth }) {
  const router = express.Router({ mergeParams: true });

  router.post('/:id/predictions', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = req.body?.bucket;

      if (innings !== 1 && innings !== 2) {
        return res.status(400).json({ error: 'innings must be 1 or 2' });
      }
      const maxOvers = match.oversPerInnings || 50;
      if (!Number.isInteger(over) || over < 1 || over > maxOvers) {
        return res.status(400).json({ error: `over must be between 1 and ${maxOvers}` });
      }
      if (!isValidBucket(bucket)) {
        return res.status(400).json({ error: 'bucket must be "0-5", "6-10", or "11+"' });
      }

      const lastBall = await store.getLastBall(matchId);
      const recentBalls = await store.getRecentBalls(matchId, 200);

      const target = resolvePredictionTargetLoop({
        recentBalls,
        lastBall,
        innings,
        over,
        maxOvers,
      });

      if (target.locked) {
        return res.status(409).json({
          error: 'This over has already started and is locked',
        });
      }

      const prediction = await store.createPrediction({
        matchId,
        loopNumber: target.loopNumber,
        userId: req.user.id,
        userName: req.user.name,
        innings,
        over,
        bucket,
      });

      return res.status(201).json({ prediction, isNextMatch: target.isNextMatch });
    } catch (err) {
      if (err && err.code === 11000) {
        return res.status(409).json({
          error: 'You already predicted this over',
        });
      }
      return res.status(500).json({ error: 'Could not save prediction' });
    }
  });

  router.get('/:id/predictions/me', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const lastBall = await store.getLastBall(matchId);
      const currentLoop = getCurrentLoop(lastBall);
      const predictions = await store.getUserPredictions(matchId, req.user.id, currentLoop);
      const nextMatchPredictions = await store.getUserPredictions(
        matchId,
        req.user.id,
        currentLoop + 1
      );
      // Load ALL user predictions so totalPoints, rank, accuracy, and history match
      // Leaderboard and Profile 100% (never truncated by a 20-item limit).
      const allPredictions = store.getUserAllPredictions
        ? await store.getUserAllPredictions(matchId, req.user.id, 1000)
        : [...predictions, ...nextMatchPredictions];
      const stats = computeUserStats(allPredictions);
      const leaderboard = store.getLeaderboard ? await store.getLeaderboard(matchId) : [];
      const rankRow = leaderboard.find((r) => r.userId === req.user.id);
      const pastPredictions = allPredictions
        .filter((p) => p.loopNumber < currentLoop)
        .slice(0, 20);

      return res.json({
        loopNumber: currentLoop,
        predictions,
        nextMatchPredictions,
        pastPredictions,
        totalPoints: stats.points,
        stats,
        rank: rankRow ? rankRow.rank : null,
      });
    } catch {
      return res.status(500).json({ error: 'Could not load predictions' });
    }
  });

  router.get('/:id/leaderboard', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const leaderboard = await store.getLeaderboard(matchId);
      return res.json({ matchId, leaderboard });
    } catch {
      return res.status(500).json({ error: 'Could not load leaderboard' });
    }
  });

  return router;
}
