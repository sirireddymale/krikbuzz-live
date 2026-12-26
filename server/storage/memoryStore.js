import crypto from 'crypto';
import { computeUserStats } from '../services/stats.js';

const MAX_BALLS_PER_MATCH = 10000;
const REPLAY_BATCH_SIZE = 100;
const MAX_RECENT_BALLS = 500;

export function createMemoryStore() {
  const usersByEmail = new Map();
  const usersById = new Map();
  const matches = new Map();
  const counters = new Map();
  const ballsByMatch = new Map();
  const commentaryCache = new Map();
  const predictions = [];
  const predictionKeys = new Set();
  const chatMessages = [];

  function getMatchBalls(matchId) {
    if (!ballsByMatch.has(matchId)) {
      ballsByMatch.set(matchId, []);
    }
    return ballsByMatch.get(matchId);
  }

  return {
    async findUserByEmail(email) {
      const user = usersByEmail.get(email.toLowerCase().trim());
      return user ? { ...user } : null;
    },

    async findUserById(id) {
      const user = usersById.get(String(id));
      return user ? { ...user } : null;
    },

    async createUser({ email, name, passwordHash, role = 'fan' }) {
      const cleanEmail = email.toLowerCase().trim();
      if (usersByEmail.has(cleanEmail)) {
        const err = new Error('Email already exists');
        err.code = 11000;
        throw err;
      }
      const user = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        name: name.trim(),
        passwordHash,
        role,
        favouriteTeam: null,
      };
      usersByEmail.set(cleanEmail, user);
      usersById.set(user.id, user);
      return { ...user };
    },

    async updateUserFavouriteTeam(id, favouriteTeam) {
      const user = usersById.get(String(id));
      if (!user) return null;
      user.favouriteTeam = favouriteTeam;
      return { ...user };
    },

    async updateUserPasswordAndRole(id, passwordHash, role = 'admin') {
      const user = usersById.get(String(id));
      if (!user) return null;
      user.passwordHash = passwordHash;
      user.role = role;
      return { ...user };
    },

    async getAdminCounts(matchId) {
      return {
        users: usersById.size,
        balls: getMatchBalls(matchId).length,
        predictions: predictions.filter((p) => p.matchId === matchId).length,
        chatMessages: chatMessages.filter((m) => m.matchId === matchId).length,
      };
    },

    async listMatches() {
      return Array.from(matches.values()).map((m) => ({ ...m }));
    },

    async findMatchById(matchId) {
      const match = matches.get(matchId);
      return match ? { ...match } : null;
    },

    async upsertMatch(matchData) {
      if (!matches.has(matchData.id)) {
        matches.set(matchData.id, {
          id: matchData.id,
          title: matchData.title,
          teamA: matchData.teamA,
          teamB: matchData.teamB,
          oversPerInnings: matchData.oversPerInnings ?? 3,
          status: matchData.status ?? 'live',
          currentInnings: matchData.currentInnings ?? 1,
        });
      } else {
        matches.get(matchData.id).oversPerInnings = matchData.oversPerInnings ?? 3;
      }
      return { ...matches.get(matchData.id) };
    },

    async nextBallSeq(matchId) {
      const next = (counters.get(matchId) || 0) + 1;
      counters.set(matchId, next);
      return next;
    },

    async saveBall(ballData) {
      const list = getMatchBalls(ballData.matchId);
      const copy = { ...ballData };
      list.push(copy);
      if (list.length > MAX_BALLS_PER_MATCH) {
        list.splice(0, list.length - MAX_BALLS_PER_MATCH);
      }
      return { ...copy };
    },

    async *iterateBallsSince(matchId, since = 0, batchSize = REPLAY_BATCH_SIZE) {
      const safeBatchSize = Math.max(1, Math.min(Number(batchSize) || REPLAY_BATCH_SIZE, 200));
      const list = getMatchBalls(matchId);
      let batch = [];
      for (let i = 0; i < list.length; i += 1) {
        const b = list[i];
        if (b.seq <= since) continue;
        batch.push({ ...b });
        if (batch.length >= safeBatchSize) {
          yield batch;
          batch = [];
        }
      }
      if (batch.length > 0) {
        yield batch;
      }
    },

    async getBallsSince(matchId, since = 0) {
      const list = getMatchBalls(matchId);
      return list.filter((b) => b.seq > since).map((b) => ({ ...b }));
    },

    async getLastBall(matchId) {
      const list = getMatchBalls(matchId);
      return list.length ? { ...list[list.length - 1] } : null;
    },

    async getRecentBalls(matchId, limit = 200) {
      const safeLimit = Math.max(1, Math.min(Number(limit) || 200, MAX_RECENT_BALLS));
      const list = getMatchBalls(matchId);
      return list.slice(-safeLimit).map((b) => ({ ...b }));
    },

    async updateBallCommentary(matchId, seq, commentary, commentarySource = null) {
      const list = getMatchBalls(matchId);
      const ball = list.find((b) => b.seq === seq);
      if (!ball) return null;
      ball.commentary = commentary;
      if (commentarySource) ball.commentarySource = commentarySource;
      return { ...ball };
    },

    async getCachedAiCommentary(matchId) {
      const byKey = new Map();
      const list = getMatchBalls(matchId);
      for (const b of list) {
        if (b.commentary && b.commentarySource !== 'template') {
          byKey.set(b.eventKey, { ...b });
        }
      }
      for (const [eventKey, entry] of commentaryCache.entries()) {
        if (entry.matchId === matchId) {
          byKey.set(eventKey, { ...entry });
        }
      }
      return Array.from(byKey.values());
    },

    async saveCommentaryCache({ matchId, eventKey, commentary }) {
      commentaryCache.set(eventKey, {
        matchId,
        eventKey,
        commentary,
        commentarySource: 'ai',
      });
    },

    async createPrediction(data) {
      const key = `${data.matchId}|${data.loopNumber}|${data.userId}|${data.innings}|${data.over}`;
      if (predictionKeys.has(key)) {
        const err = new Error('Duplicate prediction');
        err.code = 11000;
        throw err;
      }
      predictionKeys.add(key);
      const pred = {
        id: crypto.randomUUID(),
        matchId: data.matchId,
        loopNumber: data.loopNumber,
        userId: data.userId,
        userName: data.userName,
        innings: data.innings,
        over: data.over,
        bucket: data.bucket,
        scored: false,
        actualRuns: null,
        actualBucket: null,
        points: 0,
      };
      predictions.push(pred);
      return { ...pred };
    },

    async getUnscoredPredictionsForOver({ matchId, loopNumber, innings, over }) {
      return predictions
        .filter(
          (p) =>
            p.matchId === matchId &&
            p.loopNumber === loopNumber &&
            p.innings === innings &&
            p.over === over &&
            !p.scored
        )
        .map((p) => ({ ...p }));
    },

    async markPredictionScored(id, { actualRuns, actualBucket, points }) {
      const pred = predictions.find((p) => p.id === id);
      if (!pred) return null;
      pred.scored = true;
      pred.actualRuns = actualRuns;
      pred.actualBucket = actualBucket;
      pred.points = points;
      return { ...pred };
    },

    async getUserPredictions(matchId, userId, loopNumber) {
      return predictions
        .filter(
          (p) =>
            p.matchId === matchId &&
            p.userId === userId &&
            p.loopNumber === loopNumber
        )
        .sort((a, b) => a.innings - b.innings || a.over - b.over)
        .map((p) => ({ ...p }));
    },

    async getUserAllPredictions(matchId, userId, limit = 20) {
      return predictions
        .filter((p) => p.matchId === matchId && p.userId === userId)
        .slice(-limit)
        .reverse()
        .map((p) => ({ ...p }));
    },

    async getLeaderboard(matchId) {
      const byUser = new Map();
      for (const p of predictions) {
        if (p.matchId !== matchId) continue;
        if (!byUser.has(p.userId)) {
          byUser.set(p.userId, { name: p.userName, preds: [] });
        }
        byUser.get(p.userId).preds.push(p);
      }
      return Array.from(byUser.entries())
        .map(([userId, info]) => {
          const stats = computeUserStats(info.preds);
          return {
            userId,
            name: info.name,
            points: stats.points,
            predictions: stats.totalPredictions,
            correct: stats.exactHits,
            accuracy: stats.accuracy,
            currentStreak: stats.currentStreak,
            bestStreak: stats.bestStreak,
            badges: stats.badges,
          };
        })
        .sort((a, b) => b.points - a.points || b.correct - a.correct || a.name.localeCompare(b.name))
        .slice(0, 50)
        .map((entry, idx) => ({ rank: idx + 1, ...entry }));
    },

    async saveChatMessage(data) {
      const msg = {
        id: crypto.randomUUID(),
        matchId: data.matchId,
        userId: data.userId,
        userName: data.userName,
        text: data.text,
        timestamp: data.timestamp,
      };
      chatMessages.push(msg);
      return { ...msg };
    },

    async getRecentChatMessages(matchId, limit = 50) {
      return chatMessages
        .filter((m) => m.matchId === matchId)
        .slice(-limit)
        .map((m) => ({ ...m }));
    },
  };
}
