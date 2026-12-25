import { describe, it, expect, vi } from 'vitest';
import { computeClientScorecard } from '../src/scorecard.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { createCommentaryService, buildTemplateCommentary } from '../server/services/commentary.js';

describe('Step 1 fixes', () => {
  it('shows only current innings in Recent balls', () => {
    const balls = [
      { seq: 1, loopNumber: 1, innings: 1, over: 1, ballInOver: 1, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', runs: 4, batterRuns: 4, isWicket: false },
      { seq: 2, loopNumber: 1, innings: 1, over: 3, ballInOver: 6, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', runs: 1, batterRuns: 1, isWicket: false, inningsEnded: true },
      { seq: 3, loopNumber: 1, innings: 2, over: 1, ballInOver: 1, legal: true, battingTeam: 'AUS', bowlingTeam: 'IND', runs: 2, batterRuns: 2, isWicket: false },
    ];
    const sc = computeClientScorecard(balls, 3);
    expect(sc.innings).toBe(2);
    expect(sc.recentBalls.map((b) => b.seq)).toEqual([3]);
  });

  it('handles last over of innings 1 -> Inn 2 Ov 1 and last over of match -> all locked', () => {
    // During Innings 1, Over 3
    const inn1Over3 = [
      { seq: 10, loopNumber: 1, innings: 1, over: 3, ballInOver: 2, legal: true, battingTeam: 'IND', bowlingTeam: 'AUS', runs: 1, batterRuns: 1, isWicket: false },
    ];
    const sc1 = computeClientScorecard(inn1Over3, 3);
    expect(sc1.nextOpenOver).toEqual({ innings: 2, over: 1, locked: false });
    expect(sc1.overSlots.find((s) => s.innings === 1 && s.over === 3).locked).toBe(true);
    expect(sc1.overSlots.find((s) => s.innings === 2 && s.over === 1).locked).toBe(false);

    // During Innings 2, Over 3 (not ended yet) -> next match's Innings 1 Over 1 stays open!
    const inn2Over3 = [
      { seq: 30, loopNumber: 1, innings: 2, over: 3, ballInOver: 4, legal: true, battingTeam: 'AUS', bowlingTeam: 'IND', runs: 2, batterRuns: 2, isWicket: false, matchEnded: false },
    ];
    const sc2 = computeClientScorecard(inn2Over3, 3);
    expect(sc2.nextOpenOver).toEqual({
      innings: 1,
      over: 1,
      locked: false,
      isNextMatch: true,
    });
    expect(sc2.overSlots.some((s) => s.isNextMatch && !s.locked)).toBe(true);
  });

  it('warms commentary cache from saved AI lines and ignores templates', async () => {
    const store = createMemoryStore();
    const ballA = {
      matchId: 'demo',
      seq: 1,
      eventKey: 'ev-ai',
      batter: 'R. Sharma',
      bowler: 'M. Starc',
      battingTeam: 'IND',
      runs: 4,
      batterRuns: 4,
      extraType: null,
      isWicket: false,
      wicketKind: null,
      over: 1,
      ballInOver: 2,
      commentary: 'Crisp AI boundary from Rohit!',
      commentarySource: 'ai',
    };
    const ballB = {
      ...ballA,
      seq: 2,
      eventKey: 'ev-tpl',
      commentarySource: 'template',
    };
    ballB.commentary = buildTemplateCommentary(ballB);
    await store.saveBall(ballA);
    await store.saveBall(ballB);

    const groqFn = vi.fn(async () => 'New AI line');
    const svc = createCommentaryService({
      store,
      groqApiKey: 'key',
      groqFn,
      getWatcherCount: () => 1,
    });
    const loaded = await svc.warmCacheFromStore('demo');
    expect(loaded).toBe(1);

    // Replaying ev-ai uses cache with 0 Groq calls
    const resA = await svc.generateForBall({ ...ballA, seq: 99 });
    expect(resA.source).toBe('cache');
    expect(groqFn).not.toHaveBeenCalled();

    // Replaying ev-tpl calls Groq once to upgrade it
    const resB = await svc.generateForBall({ ...ballB, seq: 100 });
    expect(resB.source).toBe('ai');
    expect(groqFn).toHaveBeenCalledTimes(1);
  });
});
