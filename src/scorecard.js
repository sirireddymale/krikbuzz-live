// Client-side mirror of server/services/scorecard.js so offline PWA scorecard,
// full scorecard tables, key moments, partnership, RRR, and run race all work offline too.

function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function summarizeInnings(list) {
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

  for (const b of list) {
    runs += b.runs || 0;
    extras += b.extras || 0;
    if (b.extraType === 'wide') wides += b.extras || 1;
    if (b.extraType === 'noball') noballs += b.extras || 1;
    if (b.legal) legalBalls += 1;
    if (b.batterRuns === 4) fours += 1;
    if (b.batterRuns === 6) sixes += 1;

    overRuns.set(b.over, (overRuns.get(b.over) || 0) + (b.runs || 0));

    partnershipRuns += b.runs || 0;
    if (b.extraType !== 'wide') partnershipBalls += 1;
    if (Array.isArray(b.creaseBatters) && b.creaseBatters.length === 2) {
      partnershipBatters.clear();
      partnershipBatters.add(b.creaseBatters[0]);
      partnershipBatters.add(b.creaseBatters[1]);
    } else {
      if (b.batter) partnershipBatters.add(b.batter);
      if (b.nonStriker) partnershipBatters.add(b.nonStriker);
    }

    if (b.batter) {
      if (!batters.has(b.batter)) {
        batters.set(b.batter, {
          name: b.batter,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          out: false,
          dismissal: 'not out',
        });
      }
      const bs = batters.get(b.batter);
      bs.runs += b.batterRuns || 0;
      if (b.extraType !== 'wide') bs.balls += 1;
      if (b.batterRuns === 4) bs.fours += 1;
      if (b.batterRuns === 6) bs.sixes += 1;
    }

    if (b.bowler) {
      if (!bowlers.has(b.bowler)) {
        bowlers.set(b.bowler, {
          name: b.bowler,
          runsConceded: 0,
          wickets: 0,
          legalBalls: 0,
        });
      }
      const bo = bowlers.get(b.bowler);
      bo.runsConceded += b.runs || 0;
      if (b.legal) bo.legalBalls += 1;
    }

    const overLabel = formatOvers(legalBalls);
    if (b.isWicket) {
      wickets += 1;
      if (b.batter && batters.has(b.batter)) {
        const bs = batters.get(b.batter);
        bs.out = true;
        bs.dismissal = `${b.wicketKind || 'out'} b ${b.bowler || ''}`.trim();
      }
      if (b.bowler && bowlers.has(b.bowler)) {
        bowlers.get(b.bowler).wickets += 1;
      }
      fallOfWickets.push({
        wicket: wickets,
        score: runs,
        batter: b.batter || 'Batter',
        bowler: b.bowler || '',
        kind: b.wicketKind || 'out',
        over: overLabel,
      });
      keyMoments.push({
        seq: b.seq,
        innings: b.innings,
        kind: 'wicket',
        over: overLabel,
        title: `Wicket! ${b.batter || ''}`,
        detail: `${b.bowler || 'Bowler'} struck (${b.wicketKind || 'out'}) at ${runs}/${wickets}`,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
      partnershipBatters.clear();
      if (Array.isArray(b.creaseBatters) && b.creaseBatters.length === 2) {
        partnershipBatters.add(b.creaseBatters[0]);
        partnershipBatters.add(b.creaseBatters[1]);
      }
    } else if (b.batterRuns === 6) {
      keyMoments.push({
        seq: b.seq,
        innings: b.innings,
        kind: 'six',
        over: overLabel,
        title: `SIX by ${b.batter || ''}`,
        detail: `${b.batter || ''} launched ${b.bowler || ''} for 6`,
      });
    } else if (b.batterRuns === 4) {
      keyMoments.push({
        seq: b.seq,
        innings: b.innings,
        kind: 'four',
        over: overLabel,
        title: `FOUR by ${b.batter || ''}`,
        detail: `${b.batter || ''} hit ${b.bowler || ''} for 4`,
      });
    }

    if (b.batter && batters.has(b.batter)) {
      const bs = batters.get(b.batter);
      const hit = reachedBatterMilestones.get(b.batter) || 0;
      for (const m of [50, 25, 15]) {
        if (bs.runs >= m && hit < m) {
          reachedBatterMilestones.set(b.batter, m);
          keyMoments.push({
            seq: b.seq,
            innings: b.innings,
            kind: 'milestone',
            over: overLabel,
            title: `${b.batter} reaches ${m}!`,
            detail: `${bs.runs} runs off ${bs.balls} ball(s)`,
          });
          break;
        }
      }
    }
    for (const tm of [25, 50, 100]) {
      if (runs >= tm && !reachedTeamMilestones.has(tm)) {
        reachedTeamMilestones.add(tm);
        keyMoments.push({
          seq: b.seq,
          innings: b.innings,
          kind: 'milestone',
          over: overLabel,
          title: `${b.battingTeam || ''} pass ${tm} runs`,
          detail: `${runs}/${wickets} in ${overLabel} overs`,
        });
      }
    }

    if (b.legal) {
      progression.push({ legalBall: legalBalls, runs });
    }
  }

  const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;
  const overTotals = Array.from(overRuns.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([over, total]) => ({ over, runs: total }));

  return {
    battingTeam: list[0]?.battingTeam || 'IND',
    bowlingTeam: list[0]?.bowlingTeam || 'AUS',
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
    batters: Array.from(batters.values()).map((b) => ({
      ...b,
      sr: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
    })),
    bowlers: Array.from(bowlers.values()).map((bo) => ({
      ...bo,
      overs: formatOvers(bo.legalBalls),
      econ: bo.legalBalls > 0 ? Number(((bo.runsConceded * 6) / bo.legalBalls).toFixed(2)) : 0,
    })),
    overTotals,
  };
}

export function computeClientScorecard(balls, oversPerInnings = 3) {
  const buildSlots = (maxOvers, loopBalls, matchEnded) => {
    const slots = [];
    for (let inn = 1; inn <= 2; inn += 1) {
      for (let ov = 1; ov <= maxOvers; ov += 1) {
        let locked = false;
        if (!matchEnded && loopBalls.length > 0) {
          for (const b of loopBalls) {
            if (b.innings > inn) {
              locked = true;
              break;
            }
            if (b.innings === inn && b.over >= ov) {
              locked = true;
              break;
            }
          }
        }
        slots.push({ innings: inn, over: ov, locked });
      }
    }
    const firstOpen = slots.find((s) => !s.locked);
    if (!firstOpen) {
      // During the last over of the match, keep the next match's Innings 1 Over 1 open
      const nextMatchSlot = { innings: 1, over: 1, locked: false, isNextMatch: true };
      slots.push(nextMatchSlot);
      return { slots, nextOpenOver: nextMatchSlot };
    }
    return { slots, nextOpenOver: firstOpen };
  };

  if (!balls.length) {
    const { slots, nextOpenOver } = buildSlots(oversPerInnings, [], false);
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
      statusText: 'Waiting for first ball...',
      recentBalls: [],
      overSlots: slots,
      nextOpenOver,
      innings1Summary: null,
      innings2Summary: null,
      innings1OverTotals: [],
      innings2OverTotals: [],
      partnership: { runs: 0, balls: 0, batters: [] },
      keyMoments: [],
      matchEnded: false,
    };
  }

  const maxLoop = Math.max(...balls.map((b) => b.loopNumber || 1));
  const loopBalls = balls.filter((b) => (b.loopNumber || 1) === maxLoop);
  const lastBall = loopBalls[loopBalls.length - 1];

  const inn1 = loopBalls.filter((b) => b.innings === 1);
  const inn2 = loopBalls.filter((b) => b.innings === 2);
  const sum1 = inn1.length ? summarizeInnings(inn1) : null;
  const sum2 = inn2.length ? summarizeInnings(inn2) : null;
  const active = lastBall.innings === 2 && sum2 ? sum2 : sum1;
  const currentInningsBalls = lastBall.innings === 2 ? inn2 : inn1;
  const target = sum1 && lastBall.innings === 2 ? sum1.runs + 1 : null;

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
  if (lastBall.matchEnded && sum1 && sum2) {
    if (sum2.runs > sum1.runs) statusText = `${sum2.battingTeam} won! Next match starting...`;
    else if (sum1.runs > sum2.runs) statusText = `${sum1.battingTeam} won by ${sum1.runs - sum2.runs} runs`;
    else statusText = 'Match tied! Next match starting...';
  } else if (lastBall.inningsEnded && lastBall.innings === 1) {
    statusText = `Innings break — target ${sum1.runs + 1}`;
  } else if (target) {
    const need = Math.max(0, target - active.runs);
    const ballsLeft = Math.max(0, oversPerInnings * 6 - active.legalBalls);
    statusText = `${active.battingTeam} need ${need} run(s) in ${ballsLeft} ball(s)`;
  }

  const { slots, nextOpenOver } = buildSlots(
    oversPerInnings,
    loopBalls,
    Boolean(lastBall.matchEnded)
  );

  const keyMoments = [
    ...(sum1?.keyMoments || []),
    ...(sum2?.keyMoments || []),
  ].sort((a, b) => b.seq - a.seq);

  return {
    loopNumber: maxLoop,
    innings: lastBall.innings,
    over: currentOver,
    oversPerInnings,
    ...active,
    requiredRunRate,
    target,
    statusText,
    recentBalls: currentInningsBalls.slice(-8),
    innings1Summary: sum1,
    innings2Summary: sum2,
    innings1OverTotals: sum1?.overTotals || [],
    innings2OverTotals: sum2?.overTotals || [],
    keyMoments,
    overSlots: slots,
    nextOpenOver,
    matchEnded: Boolean(lastBall.matchEnded),
  };
}
