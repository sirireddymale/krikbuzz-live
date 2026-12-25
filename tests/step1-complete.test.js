import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { computeScorecard } from '../server/services/scorecard.js';
import { computeUserStats } from '../server/services/stats.js';

describe('Step 1 complete app: profile, admin, full scorecard, streaks/badges', () => {
  let store;
  let app;
  let fanToken;
  let adminToken;

  beforeEach(async () => {
    store = createMemoryStore();
    await seedAdminAndMatches({
      store,
      adminEmail: 'admin@krikbuzz.live',
      adminPassword: 'strongpassword',
      adminName: 'Admin',
    });
    app = createApp({ store, jwtSecret: 'test-secret', getWatcherCount: () => 3 });

    const fan = await request(app).post('/api/auth/signup').send({
      email: 'profile@example.com',
      password: 'password123',
      name: 'Priya',
    });
    fanToken = fan.body.token;

    const adm = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'strongpassword',
    });
    adminToken = adm.body.token;
  });

  it('computes real streaks, accuracy, and badges from predictions', () => {
    const preds = [
      { loopNumber: 1, innings: 1, over: 1, scored: true, points: 10 },
      { loopNumber: 1, innings: 1, over: 2, scored: true, points: 3 },
      { loopNumber: 1, innings: 1, over: 3, scored: true, points: 10 },
      { loopNumber: 1, innings: 2, over: 1, scored: true, points: 0 },
    ];
    const stats = computeUserStats(preds);
    expect(stats.points).toBe(23);
    expect(stats.exactHits).toBe(2);
    expect(stats.adjacentHits).toBe(1);
    expect(stats.accuracy).toBe(75);
    expect(stats.bestStreak).toBe(3);
    expect(stats.currentStreak).toBe(0);
    expect(stats.badges.map((b) => b.id)).toContain('on_fire');
    expect(stats.badges.map((b) => b.id)).toContain('sharp_eye');
  });

  it('serves authenticated profile and saves favouriteTeam', async () => {
    const unauth = await request(app).get('/api/auth/profile');
    expect(unauth.status).toBe(401);

    const badTeam = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ favouriteTeam: 'ENG' });
    expect(badTeam.status).toBe(400);

    const updated = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ favouriteTeam: 'IND' });
    expect(updated.status).toBe(200);
    expect(updated.body.user.favouriteTeam).toBe('IND');

    const profile = await request(app)
      .get('/api/auth/profile?matchId=demo')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(profile.status).toBe(200);
    expect(profile.body.user.email).toBe('profile@example.com');
    expect(profile.body.user.favouriteTeam).toBe('IND');
    expect(profile.body.stats.totalPredictions).toBe(0);
  });

  it('protects GET /api/admin/overview strictly on the server', async () => {
    const unauth = await request(app).get('/api/admin/overview');
    expect(unauth.status).toBe(401);

    const fanRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);

    const admRes = await request(app)
      .get('/api/admin/overview?matchId=demo')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(admRes.status).toBe(200);
    expect(admRes.body.watchers).toBe(3);
    expect(admRes.body.counts.users).toBe(2);
  });

  it('computes extras breakdown, fall of wickets, partnership, RRR, and key moments', () => {
    const balls = [
      { seq: 1, loopNumber: 1, innings: 1, over: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 4, batterRuns: 4, extras: 0, extraType: null, isWicket: false },
      { seq: 2, loopNumber: 1, innings: 1, over: 1, legal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 1, batterRuns: 0, extras: 1, extraType: 'wide', isWicket: false },
      { seq: 3, loopNumber: 1, innings: 1, over: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 0, batterRuns: 0, extras: 0, extraType: null, isWicket: true, wicketKind: 'caught' },
      { seq: 4, loopNumber: 1, innings: 2, over: 1, legal: true, battingTeam: 'AUS', bowlingTeam: 'IND', batter: 'T. Head', bowler: 'J. Bumrah', runs: 2, batterRuns: 2, extras: 0, extraType: null, isWicket: false },
    ];
    const sc = computeScorecard(balls, 3);
    expect(sc.innings1.wides).toBe(1);
    expect(sc.innings1.extras).toBe(1);
    expect(sc.innings1.fallOfWickets).toHaveLength(1);
    expect(sc.innings1.fallOfWickets[0].score).toBe(5);
    expect(sc.partnership.runs).toBe(2);
    expect(sc.target).toBe(6);
    expect(sc.requiredRunRate).toBeCloseTo(1.41, 1); // 4 runs in 17 balls
    expect(sc.keyMoments.length).toBeGreaterThanOrEqual(2);
  });
});
