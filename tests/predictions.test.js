import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';
import { createDemoSimulator } from '../server/sim/simulator.js';
import { scorePrediction, scoreCompletedOverIfReady } from '../server/services/predictions.js';

describe('Predictions, locking, scoring, and leaderboard', () => {
  let store;
  let app;
  let sim;
  let fan1Token;
  let fan2Token;

  beforeEach(async () => {
    store = createMemoryStore();
    await seedAdminAndMatches({ store });
    app = createApp({ store, jwtSecret: 'test-secret' });
    sim = createDemoSimulator({
      store,
      matchId: 'demo',
      onBall: async (ball) => {
        await scoreCompletedOverIfReady({ store, ball });
      },
    });

    const f1 = await request(app).post('/api/auth/signup').send({
      email: 'f1@example.com',
      password: 'password123',
      name: 'Asha',
    });
    const f2 = await request(app).post('/api/auth/signup').send({
      email: 'f2@example.com',
      password: 'password123',
      name: 'Vikram',
    });
    fan1Token = f1.body.token;
    fan2Token = f2.body.token;
  });

  it('scores exact bucket 10, adjacent bucket 3, far bucket 0', () => {
    expect(scorePrediction('6-10', 8)).toEqual({ actualBucket: '6-10', points: 10 });
    expect(scorePrediction('0-5', 8)).toEqual({ actualBucket: '6-10', points: 3 });
    expect(scorePrediction('11+', 8)).toEqual({ actualBucket: '6-10', points: 3 });
    expect(scorePrediction('0-5', 14)).toEqual({ actualBucket: '11+', points: 0 });
    expect(scorePrediction('11+', 2)).toEqual({ actualBucket: '0-5', points: 0 });
  });

  it('blocks duplicate predictions and locks overs once started', async () => {
    const first = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(first.status).toBe(201);

    // Duplicate prediction for same over -> 409
    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(dup.status).toBe(409);

    // Start over 1
    await sim.emitNextBall();

    // Now over 1 is locked for fan2 -> 409
    const locked = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(locked.status).toBe(409);

    // Over 2 is still open!
    const open = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(open.status).toBe(201);
  });

  it('scores predictions after over completes and separates loops', async () => {
    // Innings 1, Over 1 of script scores 0+4+1+1(wd)+2+1+0 = 9 runs ("6-10")
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' }); // exact -> 10 pts

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // adjacent -> 3 pts

    // Emit the entire first loop
    for (let i = 0; i < sim.scriptLength; i += 1) {
      await sim.emitNextBall();
    }

    const lb = await request(app).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard[0].name).toBe('Asha');
    expect(lb.body.leaderboard[0].points).toBe(10);
    expect(lb.body.leaderboard[1].name).toBe('Vikram');
    expect(lb.body.leaderboard[1].points).toBe(3);

    // In loop 2, fan1 can predict innings 1 over 1 again without clashing with loop 1!
    const loop2Pred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(loop2Pred.status).toBe(201);
    expect(loop2Pred.body.prediction.loopNumber).toBe(2);
  });

  it('keeps next match Innings 1 Over 1 open during the last over of the match', async () => {
    // Advance into Innings 2, Over 3 (last over of match, before final ball)
    let ball = null;
    while (!(ball?.innings === 2 && ball?.over === 3)) {
      ball = await sim.emitNextBall();
    }

    // Other current-match overs stay locked (e.g., Inn 2 Over 2 -> 409)
    const lockedOther = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 2, over: 2, bucket: '6-10' });
    expect(lockedOther.status).toBe(409);

    // Next match's Innings 1 Over 1 is OPEN (saved under loopNumber 2!)
    const nextPick = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(nextPick.status).toBe(201);
    expect(nextPick.body.isNextMatch).toBe(true);
    expect(nextPick.body.prediction.loopNumber).toBe(2);

    // Duplicate pick for next match's Innings 1 Over 1 -> 409
    const dupNext = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(dupNext.status).toBe(409);

    // GET /predictions/me exposes nextMatchPredictions
    const me = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fan1Token}`);
    expect(me.status).toBe(200);
    expect(me.body.nextMatchPredictions).toHaveLength(1);
    expect(me.body.nextMatchPredictions[0].innings).toBe(1);
    expect(me.body.nextMatchPredictions[0].over).toBe(1);

    // Finish match 1 and finish match 2 Innings 1 Over 1 (9 runs -> bucket '6-10' -> 10 pts)
    while (!ball?.matchEnded) {
      ball = await sim.emitNextBall();
    }
    let loop2Ball = null;
    while (!(loop2Ball?.loopNumber === 2 && loop2Ball?.innings === 1 && loop2Ball?.over === 1 && loop2Ball?.legal && loop2Ball?.ballInOver === 6)) {
      loop2Ball = await sim.emitNextBall();
    }

    const lb = await request(app).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard[0].name).toBe('Asha');
    expect(lb.body.leaderboard[0].points).toBe(10);
  });

  it('keeps picks totalPoints, Leaderboard, and Profile in exact sync for 10 and 3 points across loops', async () => {
    // Inn 1 Over 1 scores 9 runs ('6-10') -> 10 pts
    // Inn 1 Over 2 scores 13 runs ('11+') -> adjacent '6-10' gives 3 pts
    const pick1 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(pick1.status).toBe(201);
    expect(pick1.body.prediction.innings).toBe(1);
    expect(pick1.body.prediction.over).toBe(1);

    const pick2 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(pick2.status).toBe(201);
    expect(pick2.body.prediction.innings).toBe(1);
    expect(pick2.body.prediction.over).toBe(2);

    // Start Over 1 -> Over 1 is locked (409)
    await sim.emitNextBall();
    const locked = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(locked.status).toBe(409);

    // Finish entire match so loopNumber advances to 2
    for (let i = 1; i < sim.scriptLength; i += 1) {
      await sim.emitNextBall();
    }

    // All three endpoints must agree: 10 + 3 = 13 points!
    const lb = await request(app).get('/api/matches/demo/leaderboard');
    const me = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fan1Token}`);
    const profile = await request(app)
      .get('/api/auth/profile?matchId=demo')
      .set('Authorization', `Bearer ${fan1Token}`);

    expect(lb.body.leaderboard[0].points).toBe(13);
    expect(me.body.totalPoints).toBe(13);
    expect(me.body.stats.points).toBe(13);
    expect(me.body.rank).toBe(1);
    expect(profile.body.stats.points).toBe(13);
    expect(profile.body.rank).toBe(1);

    // Past scored picks stay separated from loop 2 (current loop predictions are empty)
    expect(me.body.loopNumber).toBe(2);
    expect(me.body.predictions).toHaveLength(0);
    expect(me.body.pastPredictions).toHaveLength(2);
    expect(me.body.pastPredictions.map((p) => p.points).sort((a, b) => b - a)).toEqual([10, 3]);
  });
});
