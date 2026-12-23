import http from 'http';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { createWsHub } from '../server/ws/hub.js';
import { createDemoSimulator } from '../server/sim/simulator.js';
import { computeScorecard, formatOvers } from '../server/services/scorecard.js';

function waitForMessages(ws, count, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const msgs = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${count} messages, got ${msgs.length}`));
    }, timeoutMs);

    ws.on('message', (data) => {
      msgs.push(JSON.parse(data.toString()));
      if (msgs.length === count) {
        clearTimeout(timer);
        resolve(msgs);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Simulator, REST replay, scorecard, and WebSocket replay', () => {
  it('counts only legal balls in overs and computes accurate run rate', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(8)).toBe('1.2');

    const balls = [
      { seq: 1, loopNumber: 1, innings: 1, over: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 4, batterRuns: 4, extras: 0, extraType: null, isWicket: false },
      { seq: 2, loopNumber: 1, innings: 1, over: 1, legal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 1, batterRuns: 0, extras: 1, extraType: 'wide', isWicket: false },
      { seq: 3, loopNumber: 1, innings: 1, over: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 2, batterRuns: 2, extras: 0, extraType: null, isWicket: false },
      { seq: 4, loopNumber: 1, innings: 1, over: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'R. Sharma', bowler: 'M. Starc', runs: 0, batterRuns: 0, extras: 0, extraType: null, isWicket: true },
    ];

    const sc = computeScorecard(balls);
    expect(sc.runs).toBe(7);
    expect(sc.wickets).toBe(1);
    expect(sc.legalBalls).toBe(3);
    expect(sc.overs).toBe('0.3');
    expect(sc.runRate).toBe(14); // 7 runs in 0.5 overs = 14.00
  });

  it('keeps seq strictly increasing across simulator restart and loops forever', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });

    const sim1 = createDemoSimulator({ store, matchId: 'demo' });
    const firstBatch = [];
    for (let i = 0; i < sim1.scriptLength + 2; i += 1) {
      firstBatch.push(await sim1.emitNextBall());
    }
    expect(firstBatch[0].loopNumber).toBe(1);
    expect(firstBatch[sim1.scriptLength].loopNumber).toBe(2);
    expect(firstBatch[sim1.scriptLength].seq).toBe(sim1.scriptLength + 1);

    // Simulate server restart with a brand new simulator instance
    const sim2 = createDemoSimulator({ store, matchId: 'demo' });
    const afterRestart = await sim2.emitNextBall();
    expect(afterRestart.seq).toBe(sim1.scriptLength + 3);
    expect(afterRestart.loopNumber).toBe(2);
  });

  it('replays missed balls via REST and WebSocket with no gaps or duplicates', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });

    const app = createApp({ store, jwtSecret: 'test-secret' });
    const server = http.createServer(app);
    const wsHub = createWsHub({ server, store });

    const sim = createDemoSimulator({
      store,
      matchId: 'demo',
      onBall: (ball) => wsHub.broadcastBall('demo', ball),
    });

    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();

    try {
      // Emit 4 balls before client connects
      for (let i = 0; i < 4; i += 1) {
        await sim.emitNextBall();
      }

      // REST replay after seq 2 should return balls 3 and 4
      const restRes = await request(app).get('/api/matches/demo/balls?since=2');
      expect(restRes.status).toBe(200);
      expect(restRes.body.balls.map((b) => b.seq)).toEqual([3, 4]);

      // Connect WebSocket with since=1 -> expects replayed 2, 3, 4 then live 5, 6
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=1`);
      const msgPromise = waitForMessages(ws, 5);

      await new Promise((resolve) => ws.on('open', resolve));
      // Emit live balls right after open
      await sim.emitNextBall();
      await sim.emitNextBall();

      const msgs = await msgPromise;
      ws.close();

      expect(msgs.every((m) => m.type === 'ball')).toBe(true);
      expect(msgs.map((m) => m.seq)).toEqual([2, 3, 4, 5, 6]);
    } finally {
      wsHub.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
