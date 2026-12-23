import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { createDemoSimulator } from '../server/sim/simulator.js';
import { createCommentaryService } from '../server/services/commentary.js';
import { createSummaryService } from '../server/services/summary.js';

describe('AI commentary, Ask the match, and innings summary', () => {
  it('skips commentary when 0 watchers and caches repeated balls', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const sim = createDemoSimulator({ store, matchId: 'demo' });

    let watchers = 0;
    const groqFn = vi.fn(async () => 'Great shot through the gap!');
    const commentary = createCommentaryService({
      store,
      groqApiKey: 'fake-key',
      groqFn,
      getWatcherCount: () => watchers,
    });

    const ball1 = await sim.emitNextBall();
    const skipped = await commentary.generateForBall(ball1);
    expect(skipped).toBeNull();
    expect(groqFn).not.toHaveBeenCalled();

    watchers = 2;
    const first = await commentary.generateForBall(ball1);
    expect(first.commentary).toBe('Great shot through the gap!');
    expect(first.cached).toBe(false);
    expect(groqFn).toHaveBeenCalledTimes(1);

    // Same eventKey again -> served from cache without calling Groq again
    const second = await commentary.generateForBall({ ...ball1, seq: 999 });
    expect(second.commentary).toBe('Great shot through the gap!');
    expect(second.cached).toBe(true);
    expect(groqFn).toHaveBeenCalledTimes(1);
  });

  it('falls back to template commentary when Groq fails', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const commentary = createCommentaryService({
      store,
      groqApiKey: 'fake-key',
      groqFn: async () => {
        throw new Error('timeout');
      },
      getWatcherCount: () => 1,
    });

    const ball = {
      matchId: 'demo',
      seq: 1,
      eventKey: 'k1',
      batter: 'R. Sharma',
      bowler: 'M. Starc',
      battingTeam: 'IND',
      runs: 6,
      batterRuns: 6,
      extraType: null,
      isWicket: false,
      wicketKind: null,
      over: 1,
      ballInOver: 1,
    };
    const res = await commentary.generateForBall(ball);
    expect(res.commentary).toMatch(/SIX/i);
  });

  it('Ask the match computes numbers on server and refuses unknown questions', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const sim = createDemoSimulator({ store, matchId: 'demo' });
    for (let i = 0; i < 8; i += 1) {
      await sim.emitNextBall();
    }

    const app = createApp({
      store,
      jwtSecret: 'test-secret',
      groqApiKey: 'fake-key',
      groqFn: async ({ userPrompt }) => {
        if (userPrompt.toLowerCase().includes('top scorer')) return 'TOP_SCORER';
        if (userPrompt.toLowerCase().includes('world cup')) return 'UNKNOWN';
        return 'SCORE';
      },
    });

    const topRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(topRes.status).toBe(200);
    expect(topRes.body.queryId).toBe('TOP_SCORER');
    expect(topRes.body.grounded).toBe(true);
    expect(topRes.body.answer).toMatch(/runs/i);

    const refuseRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who will win the next World Cup?' });
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.body.queryId).toBe('UNKNOWN');
    expect(refuseRes.body.grounded).toBe(false);
    expect(refuseRes.body.answer).toMatch(/cannot answer/i);
  });

  it('generates innings summary with 3 highlights on innings end', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const sim = createDemoSimulator({ store, matchId: 'demo' });

    let lastBall = null;
    while (!lastBall?.inningsEnded) {
      lastBall = await sim.emitNextBall();
    }

    const summarySvc = createSummaryService({
      store,
      groqApiKey: '', // test template fallback
    });
    const result = await summarySvc.generateForInningsEnd(lastBall);
    expect(result.innings).toBe(1);
    expect(result.highlights).toHaveLength(3);
  });
});
