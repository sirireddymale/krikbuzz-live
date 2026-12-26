import { User } from '../models/User.js';
import { Match } from '../models/Match.js';
import { Counter } from '../models/Counter.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { CommentaryCache } from '../models/CommentaryCache.js';
import { computeUserStats } from '../services/stats.js';

const MAX_BALLS_PER_MATCH = 10000;
const REPLAY_BATCH_SIZE = 100;
const MAX_RECENT_BALLS = 500;

function formatUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    email: doc.email,
    name: doc.name,
    role: doc.role,
    favouriteTeam: doc.favouriteTeam || null,
    passwordHash: doc.passwordHash,
  };
}

function formatMatch(doc) {
  if (!doc) return null;
  return {
    id: doc.matchId,
    title: doc.title,
    teamA: doc.teamA,
    teamB: doc.teamB,
    oversPerInnings: doc.oversPerInnings,
    status: doc.status,
    currentInnings: doc.currentInnings,
  };
}

function formatBall(doc) {
  if (!doc) return null;
  return {
    matchId: doc.matchId,
    seq: doc.seq,
    loopNumber: doc.loopNumber,
    innings: doc.innings,
    over: doc.over,
    ballInOver: doc.ballInOver,
    legal: doc.legal,
    battingTeam: doc.battingTeam,
    bowlingTeam: doc.bowlingTeam,
    batter: doc.batter,
    nonStriker: doc.nonStriker || null,
    creaseBatters: Array.isArray(doc.creaseBatters) ? doc.creaseBatters : [],
    bowler: doc.bowler,
    runs: doc.runs,
    batterRuns: doc.batterRuns,
    extras: doc.extras,
    extraType: doc.extraType,
    isWicket: doc.isWicket,
    wicketKind: doc.wicketKind,
    inningsEnded: doc.inningsEnded,
    matchEnded: doc.matchEnded,
    eventKey: doc.eventKey,
    description: doc.description,
    commentary: doc.commentary || null,
    commentarySource: doc.commentarySource || null,
    timestamp: doc.timestamp,
  };
}

function formatPrediction(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    matchId: doc.matchId,
    loopNumber: doc.loopNumber,
    userId: doc.userId,
    userName: doc.userName,
    innings: doc.innings,
    over: doc.over,
    bucket: doc.bucket,
    scored: Boolean(doc.scored),
    actualRuns: doc.actualRuns,
    actualBucket: doc.actualBucket,
    points: doc.points || 0,
  };
}

function formatChat(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    matchId: doc.matchId,
    userId: doc.userId,
    userName: doc.userName,
    text: doc.text,
    timestamp: doc.timestamp,
  };
}

export function createMongoStore() {
  return {
    async findUserByEmail(email) {
      const doc = await User.findOne({ email: email.toLowerCase().trim() }).lean();
      return formatUser(doc);
    },

    async findUserById(id) {
      const doc = await User.findById(id).lean();
      return formatUser(doc);
    },

    async createUser({ email, name, passwordHash, role = 'fan' }) {
      const doc = await User.create({
        email: email.toLowerCase().trim(),
        name: name.trim(),
        passwordHash,
        role,
      });
      return formatUser(doc);
    },

    async updateUserFavouriteTeam(id, favouriteTeam) {
      const doc = await User.findByIdAndUpdate(
        id,
        { $set: { favouriteTeam } },
        { new: true }
      ).lean();
      return formatUser(doc);
    },

    async updateUserPasswordAndRole(id, passwordHash, role = 'admin') {
      const doc = await User.findByIdAndUpdate(
        id,
        { $set: { passwordHash, role } },
        { new: true }
      ).lean();
      return formatUser(doc);
    },

    async getAdminCounts(matchId) {
      const [users, balls, predictions, chatMessages] = await Promise.all([
        User.countDocuments(),
        Ball.countDocuments({ matchId }),
        Prediction.countDocuments({ matchId }),
        ChatMessage.countDocuments({ matchId }),
      ]);
      return { users, balls, predictions, chatMessages };
    },

    async listMatches() {
      const docs = await Match.find().sort({ createdAt: 1 }).lean();
      return docs.map(formatMatch);
    },

    async findMatchById(matchId) {
      const doc = await Match.findOne({ matchId }).lean();
      return formatMatch(doc);
    },

    async upsertMatch(matchData) {
      const doc = await Match.findOneAndUpdate(
        { matchId: matchData.id },
        {
          $set: {
            oversPerInnings: matchData.oversPerInnings ?? 3,
          },
          $setOnInsert: {
            matchId: matchData.id,
            title: matchData.title,
            teamA: matchData.teamA,
            teamB: matchData.teamB,
            status: matchData.status ?? 'live',
            currentInnings: matchData.currentInnings ?? 1,
          },
        },
        { upsert: true, new: true }
      ).lean();
      return formatMatch(doc);
    },

    // Atomic sequence number that always increases, even after restarts
    async nextBallSeq(matchId) {
      const counter = await Counter.findByIdAndUpdate(
        `ball_seq:${matchId}`,
        { $inc: { value: 1 } },
        { upsert: true, new: true }
      ).lean();
      return counter.value;
    },

    async saveBall(ballData) {
      const doc = await Ball.create(ballData);

      // Keep only the latest 10,000 balls per match
      if (ballData.seq > MAX_BALLS_PER_MATCH && ballData.seq % 25 === 0) {
        await Ball.deleteMany({
          matchId: ballData.matchId,
          seq: { $lte: ballData.seq - MAX_BALLS_PER_MATCH },
        });
      }

      return formatBall(doc);
    },

    // Stream ALL stored balls after `since` in small batches using a MongoDB cursor.
    // Keeps heap memory flat even when replaying 10,000 balls from since=0.
    async *iterateBallsSince(matchId, since = 0, batchSize = REPLAY_BATCH_SIZE) {
      const safeBatchSize = Math.max(1, Math.min(Number(batchSize) || REPLAY_BATCH_SIZE, 200));
      const cursor = Ball.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean()
        .cursor({ batchSize: safeBatchSize });

      let batch = [];
      try {
        for await (const doc of cursor) {
          batch.push(formatBall(doc));
          if (batch.length >= safeBatchSize) {
            yield batch;
            batch = [];
          }
        }
        if (batch.length > 0) {
          yield batch;
        }
      } finally {
        await cursor.close().catch(() => {});
      }
    },

    async getBallsSince(matchId, since = 0) {
      const docs = await Ball.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean();
      return docs.map(formatBall);
    },

    async getLastBall(matchId) {
      const doc = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
      return formatBall(doc);
    },

    async getRecentBalls(matchId, limit = 200) {
      const safeLimit = Math.max(1, Math.min(Number(limit) || 200, MAX_RECENT_BALLS));
      const docs = await Ball.find({ matchId })
        .sort({ seq: -1 })
        .limit(safeLimit)
        .lean();
      return docs.reverse().map(formatBall);
    },

    async updateBallCommentary(matchId, seq, commentary, commentarySource = null) {
      const update = { commentary };
      if (commentarySource) update.commentarySource = commentarySource;
      const doc = await Ball.findOneAndUpdate(
        { matchId, seq },
        { $set: update },
        { new: true }
      ).lean();
      return formatBall(doc);
    },

    async getCachedAiCommentary(matchId) {
      const [cacheDocs, ballDocs] = await Promise.all([
        CommentaryCache.find({ matchId }).lean(),
        Ball.find({
          matchId,
          commentary: { $ne: null },
          commentarySource: { $ne: 'template' },
        })
          .sort({ seq: -1 })
          .limit(200)
          .lean(),
      ]);

      // Persistent CommentaryCache entries first, then any older Ball AI lines
      const byKey = new Map();
      for (const b of ballDocs) {
        const formatted = formatBall(b);
        if (formatted?.eventKey && !byKey.has(formatted.eventKey)) {
          byKey.set(formatted.eventKey, formatted);
        }
      }
      for (const c of cacheDocs) {
        byKey.set(c.eventKey, {
          eventKey: c.eventKey,
          commentary: c.commentary,
          commentarySource: 'ai',
        });
      }
      return Array.from(byKey.values());
    },

    async saveCommentaryCache({ matchId, eventKey, commentary }) {
      await CommentaryCache.findOneAndUpdate(
        { eventKey },
        { $set: { matchId, eventKey, commentary, source: 'ai' } },
        { upsert: true }
      );
    },

    async createPrediction(data) {
      const doc = await Prediction.create(data);
      return formatPrediction(doc);
    },

    async getUnscoredPredictionsForOver({ matchId, loopNumber, innings, over }) {
      const docs = await Prediction.find({
        matchId,
        loopNumber,
        innings,
        over,
        scored: false,
      }).lean();
      return docs.map(formatPrediction);
    },

    async markPredictionScored(id, { actualRuns, actualBucket, points }) {
      const doc = await Prediction.findByIdAndUpdate(
        id,
        { $set: { scored: true, actualRuns, actualBucket, points } },
        { new: true }
      ).lean();
      return formatPrediction(doc);
    },

    async getUserPredictions(matchId, userId, loopNumber) {
      const docs = await Prediction.find({ matchId, userId, loopNumber })
        .sort({ innings: 1, over: 1 })
        .lean();
      return docs.map(formatPrediction);
    },

    async getUserAllPredictions(matchId, userId, limit = 20) {
      const docs = await Prediction.find({ matchId, userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return docs.map(formatPrediction);
    },

    // Compute leaderboard inside MongoDB with aggregation (no 5,000-doc limit or full collection load).
    async getLeaderboard(matchId) {
      const rows = await Prediction.aggregate([
        { $match: { matchId } },
        {
          $group: {
            _id: '$userId',
            name: { $first: '$userName' },
            points: { $sum: { $cond: ['$scored', '$points', 0] } },
            predictions: { $sum: 1 },
            scoredPredictions: { $sum: { $cond: ['$scored', 1, 0] } },
            correct: {
              $sum: { $cond: [{ $and: ['$scored', { $eq: ['$points', 10] }] }, 1, 0] },
            },
            adjacent: {
              $sum: { $cond: [{ $and: ['$scored', { $eq: ['$points', 3] }] }, 1, 0] },
            },
          },
        },
        { $sort: { points: -1, correct: -1, name: 1 } },
        { $limit: 50 },
      ]);

      // Fetch each top-50 user's recent scored picks in order to compute exact streaks & badges
      // without loading unbounded predictions for the whole match into Node heap.
      const result = [];
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const userPreds = await Prediction.find({ matchId, userId: row._id })
          .sort({ loopNumber: -1, innings: -1, over: -1 })
          .limit(100)
          .lean();
        const recentStats = computeUserStats(userPreds.map(formatPrediction));
        const accuracy =
          row.scoredPredictions > 0
            ? Math.round(((row.correct + row.adjacent) / row.scoredPredictions) * 100)
            : 0;

        // Badges derived from full aggregated totals + recent streak
        const badges = [];
        if (row.predictions >= 1) badges.push({ id: 'first_pick', label: 'First Pick' });
        if (row.correct >= 1) badges.push({ id: 'sharp_eye', label: 'Sharp Eye' });
        if (recentStats.bestStreak >= 3) badges.push({ id: 'on_fire', label: 'Hot Streak' });
        if (row.predictions >= 10) badges.push({ id: 'regular', label: 'Regular' });
        if (row.points >= 100) badges.push({ id: 'century', label: 'Century Club' });

        result.push({
          rank: i + 1,
          userId: row._id,
          name: row.name,
          points: row.points,
          predictions: row.predictions,
          correct: row.correct,
          accuracy,
          currentStreak: recentStats.currentStreak,
          bestStreak: recentStats.bestStreak,
          badges,
        });
      }
      return result;
    },

    async saveChatMessage(data) {
      const doc = await ChatMessage.create(data);
      return formatChat(doc);
    },

    async getRecentChatMessages(matchId, limit = 50) {
      const docs = await ChatMessage.find({ matchId })
        .sort({ timestamp: -1 })
        .limit(limit)
        .lean();
      return docs.reverse().map(formatChat);
    },
  };
}
