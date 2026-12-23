import express from 'express';
import { createRateLimiter, moderateMessage } from '../services/moderation.js';

export function createChatRouter({
  store,
  requireAuth,
  groqApiKey,
  groqModel,
  groqFn,
  onChatMessage,
  rateLimiter = createRateLimiter({ maxRequests: 5, windowMs: 10000 }),
}) {
  const router = express.Router({ mergeParams: true });

  router.get('/:id/chat', async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const messages = await store.getRecentChatMessages(matchId, 50);
      return res.json({ messages });
    } catch {
      return res.status(500).json({ error: 'Could not load chat messages' });
    }
  });

  router.post('/:id/chat', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const match = await store.findMatchById(matchId);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        return res.status(400).json({ error: 'Message text cannot be empty' });
      }
      if (text.length > 300) {
        return res.status(400).json({ error: 'Message must be 300 characters or less' });
      }

      // Rate limit: 5 messages per 10 seconds per user
      const limit = rateLimiter(req.user.id);
      if (!limit.allowed) {
        res.set('Retry-After', String(limit.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many messages. Limit is 5 messages per 10 seconds.',
          retryAfterSeconds: limit.retryAfterSeconds,
        });
      }

      // AI moderation with word-list backup
      const mod = await moderateMessage(text, {
        apiKey: groqApiKey,
        model: groqModel,
        groqFn,
      });
      if (mod.blocked) {
        return res.status(422).json({
          error: 'Message blocked by moderation',
          reason: mod.reason,
        });
      }

      const message = await store.saveChatMessage({
        matchId,
        userId: req.user.id,
        userName: req.user.name,
        text,
        timestamp: new Date().toISOString(),
      });

      if (onChatMessage) {
        onChatMessage(matchId, message);
      }

      return res.status(201).json({ message });
    } catch {
      return res.status(500).json({ error: 'Could not send chat message' });
    }
  });

  return router;
}
