import crypto from 'crypto';

const MAX_BALLS_PER_MATCH = 10000;

export function createMemoryStore() {
  const usersByEmail = new Map();
  const usersById = new Map();
  const matches = new Map();
  const counters = new Map();
  const ballsByMatch = new Map();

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
      };
      usersByEmail.set(cleanEmail, user);
      usersById.set(user.id, user);
      return { ...user };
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

    async getBallsSince(matchId, since = 0) {
      const list = getMatchBalls(matchId);
      return list.filter((b) => b.seq > since).map((b) => ({ ...b }));
    },

    async getLastBall(matchId) {
      const list = getMatchBalls(matchId);
      return list.length ? { ...list[list.length - 1] } : null;
    },

    async getRecentBalls(matchId, limit = 500) {
      const list = getMatchBalls(matchId);
      return list.slice(-limit).map((b) => ({ ...b }));
    },

    async updateBallCommentary(matchId, seq, commentary) {
      const list = getMatchBalls(matchId);
      const ball = list.find((b) => b.seq === seq);
      if (!ball) return null;
      ball.commentary = commentary;
      return { ...ball };
    },
  };
}
