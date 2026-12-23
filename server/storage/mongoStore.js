import { User } from '../models/User.js';
import { Match } from '../models/Match.js';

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
          $setOnInsert: {
            matchId: matchData.id,
            title: matchData.title,
            teamA: matchData.teamA,
            teamB: matchData.teamB,
            oversPerInnings: matchData.oversPerInnings ?? 5,
            status: matchData.status ?? 'live',
            currentInnings: matchData.currentInnings ?? 1,
          },
        },
        { upsert: true, new: true }
      ).lean();
      return formatMatch(doc);
    },
  };
}
