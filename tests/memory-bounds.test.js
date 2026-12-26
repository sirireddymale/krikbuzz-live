import { describe, it, expect, vi } from 'vitest';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { createCommentaryService } from '../server/services/commentary.js';
import { createRateLimiter } from '../server/services/moderation.js';

describe('Memory bounds and replay safety', () => {
  it('caps since=0 replay to latest 200 balls in ascending seq order', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });

    for (let i = 1; i <= 1000; i += 1) {
      await store.saveBall({
        matchId: 'demo',
        seq: i,
        loopNumber: 1,
        innings: 1,
        over: 1,
        ballInOver: 1,
        legal: true,
        battingTeam: 'IND',
        bowlingTeam: 'AUS',
        batter: 'R. Sharma',
        bowler: 'M. Starc',
        runs: 0,
        batterRuns: 0,
        extras: 0,
        extraType: null,
        isWicket: false,
        wicketKind: null,
        eventKey: `k-${i}`,
        description: `Ball ${i}`,
        timestamp: new Date().toISOString(),
      });
    }

    // Fresh client (since=0) gets ONLY latest 200 in ascending order
    const fresh = await store.getBallsSince('demo', 0);
    expect(fresh).toHaveLength(200);
    expect(fresh[0].seq).toBe(801);
    expect(fresh[199].seq).toBe(1000);

    // Normal reconnect (since=995) gets EVERY missed ball in order
    const missed = await store.getBallsSince('demo', 995);
    expect(missed.map((b) => b.seq)).toEqual([996, 997, 998, 999, 1000]);

    // Huge stale backlog (since=1) is safely capped at 200 balls
    const capped = await store.getBallsSince('demo', 1);
    expect(capped).toHaveLength(200);
    expect(capped[0].seq).toBe(2);
    expect(capped[199].seq).toBe(201);
  });

  it('caps commentary in-memory cache at 200 entries', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const svc = createCommentaryService({
      store,
      groqApiKey: 'fake',
      groqFn: vi.fn(async () => 'Dot ball on ball 0.1.'),
      getWatcherCount: () => 1,
    });

    for (let i = 1; i <= 260; i += 1) {
      await svc.generateForBall({
        matchId: 'demo',
        seq: i,
        eventKey: `unique-ev-${i}`,
        batter: 'R. Sharma',
        bowler: 'M. Starc',
        battingTeam: 'IND',
        runs: 0,
        batterRuns: 0,
        extraType: null,
        isWicket: false,
        wicketKind: null,
        over: 1,
        ballInOver: 1,
      });
    }

    expect(svc.cacheSize()).toBe(200);
  });

  it('prunes expired users from the rate limiter map', () => {
    const limiter = createRateLimiter({ maxRequests: 5, windowMs: 1000, maxUsers: 5 });
    for (let i = 0; i < 8; i += 1) {
      expect(limiter(`old-user-${i}`, 1000).allowed).toBe(true);
    }
    // Later window -> expired entries are pruned cleanly
    expect(limiter('new-user', 5000).allowed).toBe(true);
    expect(limiter('old-user-0', 5000).allowed).toBe(true);
  });
});
