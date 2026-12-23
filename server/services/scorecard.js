// Pure scorecard calculator shared across REST, Ask-the-match, and tests.
// Legal balls only are counted toward overs and run rate.

export function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function getLatestLoopBalls(balls) {
  if (!balls.length) return [];
  let maxLoop = balls[0].loopNumber || 1;
  for (const ball of balls) {
    if ((ball.loopNumber || 1) > maxLoop) {
      maxLoop = ball.loopNumber || 1;
    }
  }
  return balls.filter((b) => (b.loopNumber || 1) === maxLoop);
}

export function computeInningsSummary(inningsBalls) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;

  const batters = new Map();
  const bowlers = new Map();
  const overRuns = new Map();

  for (const ball of inningsBalls) {
    runs += ball.runs;
    extras += ball.extras || 0;
    if (ball.isWicket) wickets += 1;
    if (ball.legal) legalBalls += 1;
    if (ball.batterRuns === 4) fours += 1;
    if (ball.batterRuns === 6) sixes += 1;

    overRuns.set(ball.over, (overRuns.get(ball.over) || 0) + ball.runs);

    if (!batters.has(ball.batter)) {
      batters.set(ball.batter, {
        name: ball.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
      });
    }
    const bStat = batters.get(ball.batter);
    bStat.runs += ball.batterRuns;
    if (ball.extraType !== 'wide') bStat.balls += 1;
    if (ball.batterRuns === 4) bStat.fours += 1;
    if (ball.batterRuns === 6) bStat.sixes += 1;
    if (ball.isWicket) bStat.out = true;

    if (!bowlers.has(ball.bowler)) {
      bowlers.set(ball.bowler, {
        name: ball.bowler,
        runsConceded: 0,
        wickets: 0,
        legalBalls: 0,
      });
    }
    const boStat = bowlers.get(ball.bowler);
    boStat.runsConceded += ball.runs;
    if (ball.isWicket) boStat.wickets += 1;
    if (ball.legal) boStat.legalBalls += 1;
  }

  const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;

  const battingTeam = inningsBalls[0]?.battingTeam || null;
  const bowlingTeam = inningsBalls[0]?.bowlingTeam || null;

  return {
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    extras,
    fours,
    sixes,
    batters: Array.from(batters.values()).sort((a, b) => b.runs - a.runs),
    bowlers: Array.from(bowlers.values())
      .map((bo) => ({ ...bo, overs: formatOvers(bo.legalBalls) }))
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded),
    overTotals: Array.from(overRuns.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([over, total]) => ({ over, runs: total })),
  };
}

export function computeScorecard(allBalls) {
  const loopBalls = getLatestLoopBalls(allBalls);
  if (!loopBalls.length) {
    return {
      loopNumber: 1,
      innings: 1,
      over: 1,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      target: null,
      lastSeq: 0,
      innings1: null,
      innings2: null,
      recentBalls: [],
      statusText: 'Waiting for first ball',
    };
  }

  const lastBall = loopBalls[loopBalls.length - 1];
  const innings1Balls = loopBalls.filter((b) => b.innings === 1);
  const innings2Balls = loopBalls.filter((b) => b.innings === 2);

  const innings1 = innings1Balls.length ? computeInningsSummary(innings1Balls) : null;
  const innings2 = innings2Balls.length ? computeInningsSummary(innings2Balls) : null;

  const active = lastBall.innings === 2 ? innings2 : innings1;
  const target = innings1 && lastBall.innings === 2 ? innings1.runs + 1 : null;

  let currentOver = lastBall.over;
  if (lastBall.legal && active.legalBalls % 6 === 0 && !lastBall.inningsEnded) {
    currentOver = lastBall.over + 1;
  }

  let statusText = `${active.battingTeam} batting`;
  if (lastBall.matchEnded && innings1 && innings2) {
    if (innings2.runs > innings1.runs) {
      statusText = `${innings2.battingTeam} won! (next loop starting)`;
    } else if (innings1.runs > innings2.runs) {
      statusText = `${innings1.battingTeam} won by ${innings1.runs - innings2.runs} runs (next loop starting)`;
    } else {
      statusText = 'Match tied! (next loop starting)';
    }
  } else if (lastBall.inningsEnded && lastBall.innings === 1) {
    statusText = `Innings break — target ${innings1.runs + 1}`;
  } else if (target) {
    const need = Math.max(0, target - active.runs);
    statusText = `${active.battingTeam} need ${need} runs to win`;
  }

  return {
    loopNumber: lastBall.loopNumber || 1,
    innings: lastBall.innings,
    over: currentOver,
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    target,
    lastSeq: lastBall.seq,
    innings1,
    innings2,
    recentBalls: loopBalls.slice(-12),
    statusText,
  };
}
