import { User } from '../models/User.js';
import { Match } from '../models/Match.js';
import { Counter } from '../models/Counter.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { ChatMessage } from '../models/ChatMessage.js';

const MAX_BALLS_PER_MATCH = 10000;

function formatUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    email: doc.email,
    name: doc.name,
    role: doc.role,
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

    async getRecentBalls(matchId, limit = 500) {
      const docs = await Ball.find({ matchId })
        .sort({ seq: -1 })
        .limit(limit)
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
      const docs = await Ball.find({
        matchId,
        commentary: { $ne: null },
        commentarySource: { $ne: 'template' },
      })
        .sort({ seq: -1 })
        .limit(200)
        .lean();
      return docs.map(formatBall);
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

    async getLeaderboard(matchId) {
      const rows = await Prediction.aggregate([
        { $match: { matchId } },
        {
          $group: {
            _id: '$userId',
            name: { $first: '$userName' },
            points: { $sum: '$points' },
            predictions: { $sum: 1 },
            correct: {
              $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
            },
          },
        },
        { $sort: { points: -1, correct: -1, name: 1 } },
        { $limit: 50 },
      ]);
      return rows.map((row, idx) => ({
        rank: idx + 1,
        userId: row._id,
        name: row.name,
        points: row.points,
        predictions: row.predictions,
        correct: row.correct,
      }));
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
