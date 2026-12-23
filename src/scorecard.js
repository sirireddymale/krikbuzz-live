export function computeClientScorecard(balls) {
  if (!balls.length) {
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
      statusText: 'Waiting for first ball...',
      recentBalls: [],
    };
  }

  const maxLoop = Math.max(...balls.map((b) => b.loopNumber || 1));
  const loopBalls = balls.filter((b) => (b.loopNumber || 1) === maxLoop);
  const lastBall = loopBalls[loopBalls.length - 1];

  const summarize = (list) => {
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    for (const b of list) {
      runs += b.runs;
      if (b.isWicket) wickets += 1;
      if (b.legal) legalBalls += 1;
    }
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;
    return {
      battingTeam: list[0]?.battingTeam || 'IND',
      bowlingTeam: list[0]?.bowlingTeam || 'AUS',
      runs,
      wickets,
      legalBalls,
      overs,
      runRate,
    };
  };

  const inn1 = loopBalls.filter((b) => b.innings === 1);
  const inn2 = loopBalls.filter((b) => b.innings === 2);
  const sum1 = inn1.length ? summarize(inn1) : null;
  const sum2 = inn2.length ? summarize(inn2) : null;
  const active = lastBall.innings === 2 && sum2 ? sum2 : sum1;
  const target = sum1 && lastBall.innings === 2 ? sum1.runs + 1 : null;

  let currentOver = lastBall.over;
  if (lastBall.legal && active.legalBalls % 6 === 0 && !lastBall.inningsEnded) {
    currentOver = lastBall.over + 1;
  }

  let statusText = `${active.battingTeam} batting`;
  if (lastBall.matchEnded && sum1 && sum2) {
    if (sum2.runs > sum1.runs) statusText = `${sum2.battingTeam} won! Next loop starting...`;
    else if (sum1.runs > sum2.runs) statusText = `${sum1.battingTeam} won by ${sum1.runs - sum2.runs} runs`;
    else statusText = 'Match tied! Next loop starting...';
  } else if (lastBall.inningsEnded && lastBall.innings === 1) {
    statusText = `Innings break — target ${sum1.runs + 1}`;
  } else if (target) {
    statusText = `${active.battingTeam} need ${Math.max(0, target - active.runs)} runs to win`;
  }

  return {
    loopNumber: maxLoop,
    innings: lastBall.innings,
    over: currentOver,
    ...active,
    target,
    statusText,
    recentBalls: loopBalls.slice(-8),
    innings1Summary: sum1,
    innings2Summary: sum2,
  };
}
