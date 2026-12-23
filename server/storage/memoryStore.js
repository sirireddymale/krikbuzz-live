import crypto from 'crypto';

export function createMemoryStore() {
  const usersByEmail = new Map();
  const usersById = new Map();
  const matches = new Map();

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
          oversPerInnings: matchData.oversPerInnings ?? 5,
          status: matchData.status ?? 'live',
          currentInnings: matchData.currentInnings ?? 1,
        });
      }
      return { ...matches.get(matchData.id) };
    },
  };
}
