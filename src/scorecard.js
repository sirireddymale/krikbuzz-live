export function computeClientScorecard(balls, oversPerInnings = 3) {
  const buildSlots = (maxOvers, loopBalls, currentLoop, matchEnded) => {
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
    const { slots, nextOpenOver } = buildSlots(oversPerInnings, [], 1, false);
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
      target: null,
      statusText: 'Waiting for first ball...',
      recentBalls: [],
      overSlots: slots,
      nextOpenOver,
      innings1OverTotals: [],
      innings2OverTotals: [],
      matchEnded: false,
    };
  }

  const maxLoop = Math.max(...balls.map((b) => b.loopNumber || 1));
  const loopBalls = balls.filter((b) => (b.loopNumber || 1) === maxLoop);
  const lastBall = loopBalls[loopBalls.length - 1];

  const summarize = (list) => {
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    const overRuns = new Map();
    for (const b of list) {
      runs += b.runs;
      if (b.isWicket) wickets += 1;
      if (b.legal) legalBalls += 1;
      overRuns.set(b.over, (overRuns.get(b.over) || 0) + b.runs);
    }
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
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
      overs,
      runRate,
      overTotals,
    };
  };

  const inn1 = loopBalls.filter((b) => b.innings === 1);
  const inn2 = loopBalls.filter((b) => b.innings === 2);
  const sum1 = inn1.length ? summarize(inn1) : null;
  const sum2 = inn2.length ? summarize(inn2) : null;
  const active = lastBall.innings === 2 && sum2 ? sum2 : sum1;
  const currentInningsBalls = lastBall.innings === 2 ? inn2 : inn1;
  const target = sum1 && lastBall.innings === 2 ? sum1.runs + 1 : null;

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
    statusText = `${active.battingTeam} need ${Math.max(0, target - active.runs)} runs to win`;
  }

  const { slots, nextOpenOver } = buildSlots(
    oversPerInnings,
    loopBalls,
    maxLoop,
    Boolean(lastBall.matchEnded)
  );

  return {
    loopNumber: maxLoop,
    innings: lastBall.innings,
    over: currentOver,
    oversPerInnings,
    ...active,
    target,
    statusText,
    // "Recent" balls show ONLY the current innings
    recentBalls: currentInningsBalls.slice(-8),
    innings1Summary: sum1,
    innings2Summary: sum2,
    innings1OverTotals: sum1?.overTotals || [],
    innings2OverTotals: sum2?.overTotals || [],
    overSlots: slots,
    nextOpenOver,
    matchEnded: Boolean(lastBall.matchEnded),
  };
}
