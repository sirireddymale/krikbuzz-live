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
  let wides = 0;
  let noballs = 0;
  let fours = 0;
  let sixes = 0;

  let partnershipRuns = 0;
  let partnershipBalls = 0;
  const partnershipBatters = new Set();

  const batters = new Map();
  const bowlers = new Map();
  const overRuns = new Map();
  const fallOfWickets = [];
  const progression = [{ legalBall: 0, runs: 0 }];
  const keyMoments = [];
  const reachedTeamMilestones = new Set();
  const reachedBatterMilestones = new Map();

  for (const ball of inningsBalls) {
    runs += ball.runs;
    extras += ball.extras || 0;
    if (ball.extraType === 'wide') wides += ball.extras || 1;
    if (ball.extraType === 'noball') noballs += ball.extras || 1;
    if (ball.legal) legalBalls += 1;
    if (ball.batterRuns === 4) fours += 1;
    if (ball.batterRuns === 6) sixes += 1;

    overRuns.set(ball.over, (overRuns.get(ball.over) || 0) + ball.runs);

    // Partnership tracking
    partnershipRuns += ball.runs;
    if (ball.extraType !== 'wide') partnershipBalls += 1;
    if (Array.isArray(ball.creaseBatters) && ball.creaseBatters.length === 2) {
      partnershipBatters.clear();
      partnershipBatters.add(ball.creaseBatters[0]);
      partnershipBatters.add(ball.creaseBatters[1]);
    } else {
      if (ball.batter) partnershipBatters.add(ball.batter);
      if (ball.nonStriker) partnershipBatters.add(ball.nonStriker);
    }

    if (!batters.has(ball.batter)) {
      batters.set(ball.batter, {
        name: ball.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    const bStat = batters.get(ball.batter);
    bStat.runs += ball.batterRuns;
    if (ball.extraType !== 'wide') bStat.balls += 1;
    if (ball.batterRuns === 4) bStat.fours += 1;
    if (ball.batterRuns === 6) bStat.sixes += 1;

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
    if (ball.legal) boStat.legalBalls += 1;

    if (ball.isWicket) {
      wickets += 1;
      bStat.out = true;
      bStat.dismissal = `${ball.wicketKind || 'out'} b ${ball.bowler}`;
      boStat.wickets += 1;

      const overLabel = formatOvers(legalBalls);
      fallOfWickets.push({
        wicket: wickets,
        score: runs,
        batter: ball.batter,
        bowler: ball.bowler,
        kind: ball.wicketKind || 'out',
        over: overLabel,
      });

      keyMoments.push({
        seq: ball.seq,
        innings: ball.innings,
        kind: 'wicket',
        over: overLabel,
        title: `Wicket! ${ball.batter}`,
        detail: `${ball.bowler} struck (${ball.wicketKind || 'out'}) at ${runs}/${wickets}`,
      });

      // Reset partnership on wicket, but keep both new batters at the crease
      partnershipRuns = 0;
      partnershipBalls = 0;
      partnershipBatters.clear();
      if (Array.isArray(ball.creaseBatters) && ball.creaseBatters.length === 2) {
        partnershipBatters.add(ball.creaseBatters[0]);
        partnershipBatters.add(ball.creaseBatters[1]);
      }
    } else if (ball.batterRuns === 6) {
      keyMoments.push({
        seq: ball.seq,
        innings: ball.innings,
        kind: 'six',
        over: formatOvers(legalBalls),
        title: `SIX by ${ball.batter}`,
        detail: `${ball.batter} launched ${ball.bowler} for 6`,
      });
    } else if (ball.batterRuns === 4) {
      keyMoments.push({
        seq: ball.seq,
        innings: ball.innings,
        kind: 'four',
        over: formatOvers(legalBalls),
        title: `FOUR by ${ball.batter}`,
        detail: `${ball.batter} hit ${ball.bowler} for 4`,
      });
    }

    // Milestones (batter 15/25/50 in short demo, team 25/50)
    const bHit = reachedBatterMilestones.get(ball.batter) || 0;
    for (const m of [50, 25, 15]) {
      if (bStat.runs >= m && bHit < m) {
        reachedBatterMilestones.set(ball.batter, m);
        keyMoments.push({
          seq: ball.seq,
          innings: ball.innings,
          kind: 'milestone',
          over: formatOvers(legalBalls),
          title: `${ball.batter} reaches ${m}!`,
          detail: `${bStat.runs} runs off ${bStat.balls} ball(s)`,
        });
        break;
      }
    }
    for (const tm of [25, 50, 100]) {
      if (runs >= tm && !reachedTeamMilestones.has(tm)) {
        reachedTeamMilestones.add(tm);
        keyMoments.push({
          seq: ball.seq,
          innings: ball.innings,
          kind: 'milestone',
          over: formatOvers(legalBalls),
          title: `${ball.battingTeam} pass ${tm} runs`,
          detail: `${runs}/${wickets} in ${formatOvers(legalBalls)} overs`,
        });
      }
    }

    if (ball.legal) {
      progression.push({ legalBall: legalBalls, runs });
    }
  }

  const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;

  return {
    battingTeam: inningsBalls[0]?.battingTeam || null,
    bowlingTeam: inningsBalls[0]?.bowlingTeam || null,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    extras,
    wides,
    noballs,
    fours,
    sixes,
    partnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
      batters: Array.from(partnershipBatters),
    },
    fallOfWickets,
    progression,
    keyMoments,
    batters: Array.from(batters.values())
      .map((b) => ({
        ...b,
        sr: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.runs - a.runs),
    bowlers: Array.from(bowlers.values())
      .map((bo) => ({
        ...bo,
        overs: formatOvers(bo.legalBalls),
        econ: bo.legalBalls > 0 ? Number(((bo.runsConceded * 6) / bo.legalBalls).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded),
    overTotals: Array.from(overRuns.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([over, total]) => ({ over, runs: total })),
  };
}

export function computeScorecard(allBalls, oversPerInnings = 3) {
  const loopBalls = getLatestLoopBalls(allBalls);
  if (!loopBalls.length) {
    return {
      loopNumber: 1,
      innings: 1,
      over: 1,
      oversPerInnings,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      requiredRunRate: null,
      target: null,
      lastSeq: 0,
      innings1: null,
      innings2: null,
      partnership: { runs: 0, balls: 0, batters: [] },
      keyMoments: [],
      recentBalls: [],
      statusText: 'Waiting for first ball',
    };
  }

  const lastBall = loopBalls[loopBalls.length - 1];
  const innings1Balls = loopBalls.filter((b) => b.innings === 1);
  const innings2Balls = loopBalls.filter((b) => b.innings === 2);

  const innings1 = innings1Balls.length ? computeInningsSummary(innings1Balls) : null;
  const innings2 = innings2Balls.length ? computeInningsSummary(innings2Balls) : null;

  const active = lastBall.innings === 2 && innings2 ? innings2 : innings1;
  const target = innings1 && lastBall.innings === 2 ? innings1.runs + 1 : null;

  let requiredRunRate = null;
  if (target && !lastBall.matchEnded) {
    const need = Math.max(0, target - active.runs);
    const ballsLeft = Math.max(0, oversPerInnings * 6 - active.legalBalls);
    requiredRunRate = ballsLeft > 0 ? Number(((need * 6) / ballsLeft).toFixed(2)) : null;
  }

  let currentOver = lastBall.over;
  if (lastBall.legal && active.legalBalls % 6 === 0 && !lastBall.inningsEnded) {
    currentOver = lastBall.over + 1;
  }

  let statusText = `${active.battingTeam} batting`;
  if (lastBall.matchEnded && innings1 && innings2) {
    if (innings2.runs > innings1.runs) {
      statusText = `${innings2.battingTeam} won!`;
    } else if (innings1.runs > innings2.runs) {
      statusText = `${innings1.battingTeam} won by ${innings1.runs - innings2.runs} runs`;
    } else {
      statusText = 'Match tied!';
    }
  } else if (lastBall.inningsEnded && lastBall.innings === 1) {
    statusText = `Innings break — target ${innings1.runs + 1}`;
  } else if (target) {
    const need = Math.max(0, target - active.runs);
    const ballsLeft = Math.max(0, oversPerInnings * 6 - active.legalBalls);
    statusText = `${active.battingTeam} need ${need} run(s) in ${ballsLeft} ball(s)`;
  }

  const keyMoments = [
    ...(innings1?.keyMoments || []),
    ...(innings2?.keyMoments || []),
  ].sort((a, b) => b.seq - a.seq);

  return {
    loopNumber: lastBall.loopNumber || 1,
    innings: lastBall.innings,
    over: currentOver,
    oversPerInnings,
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    requiredRunRate,
    target,
    lastSeq: lastBall.seq,
    innings1,
    innings2,
    partnership: active.partnership,
    keyMoments,
    recentBalls: (lastBall.innings === 2 ? innings2Balls : innings1Balls).slice(-12),
    statusText,
  };
}
