import http from 'http';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { createWsHub } from '../server/ws/hub.js';
import { createCommentaryService } from '../server/services/commentary.js';
import { createRateLimiter } from '../server/services/moderation.js';

async function seedBalls(store, count) {
  for (let i = 1; i <= count; i += 1) {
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
}

function collectWsBalls(url, expectedCount, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const seqs = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`WS timed out: got ${seqs.length}/${expectedCount}`));
    }, timeoutMs);

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type !== 'ball') return;
      seqs.push(msg.seq);
      if (seqs.length === expectedCount) {
        clearTimeout(timer);
        ws.close();
        resolve(seqs);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Streaming replay (no lost balls), memory bounds, and cache safety', () => {
  it('delivers ALL balls for gaps of 201, 1000, and 10000 via REST and WebSocket', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    await seedBalls(store, 10000);

    const app = createApp({ store, jwtSecret: 'test-secret' });
    const server = http.createServer(app);
    const wsHub = createWsHub({ server, store });
    await new Promise((r) => server.listen(0, r));
    const { port } = server.address();

    try {
      for (const gap of [201, 1000, 10000]) {
        const since = 10000 - gap;

        // REST streaming check (exact {"balls":[...]} JSON shape)
        const res = await request(app).get(`/api/matches/demo/balls?since=${since}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.balls)).toBe(true);
        expect(res.body.balls).toHaveLength(gap);
        expect(res.body.balls[0].seq).toBe(since + 1);
        expect(res.body.balls[gap - 1].seq).toBe(10000);
        expect(
          res.body.balls.every((b, idx) => idx === 0 || b.seq === res.body.balls[idx - 1].seq + 1)
        ).toBe(true);

        // WebSocket batched replay check (zero gaps, zero duplicates)
        const wsSeqs = await collectWsBalls(
          `ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`,
          gap
        );
        expect(wsSeqs).toHaveLength(gap);
        expect(wsSeqs[0]).toBe(since + 1);
        expect(wsSeqs[gap - 1]).toBe(10000);
        expect(wsSeqs.every((s, idx) => idx === 0 || s === wsSeqs[idx - 1] + 1)).toBe(true);
      }
    } finally {
      wsHub.close();
      await new Promise((r) => server.close(r));
    }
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
    expect(limiter('new-user', 5000).allowed).toBe(true);
    expect(limiter('old-user-0', 5000).allowed).toBe(true);
  });
});
