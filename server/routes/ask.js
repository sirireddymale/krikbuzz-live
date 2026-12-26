import express from 'express';
import { answerMatchQuestion } from '../services/ask.js';

export function createAskRouter({ store, groqApiKey, groqModel, groqFn, summaryService }) {
  const router = express.Router({ mergeParams: true });

  router.post('/:id/ask', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question) {
        return res.status(400).json({ error: 'Please enter a question' });
      }
      if (question.length > 200) {
        return res.status(400).json({ error: 'Question must be 200 characters or less' });
      }

      const balls = await store.getRecentBalls(matchId, 200);
      const result = await answerMatchQuestion({
        question,
        balls,
        groqApiKey,
        groqModel,
        groqFn,
      });

      return res.json(result);
    } catch {
      return res.status(500).json({ error: 'Could not answer question' });
    }
  });

  router.get('/:id/summary', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const summary = summaryService ? summaryService.getLatest(matchId) : null;
      return res.json({ summary });
    } catch {
      return res.status(500).json({ error: 'Could not load innings summary' });
    }
  });

  return router;
}
