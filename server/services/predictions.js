export const BUCKETS = ['0-5', '6-10', '11+'];

export function isValidBucket(bucket) {
  return BUCKETS.includes(bucket);
}

export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  const predictedIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  const diff = Math.abs(predictedIdx - actualIdx);

  let points = 0;
  if (diff === 0) points = 10;
  else if (diff === 1) points = 3;

  return { actualBucket, points };
}

export function isOverLocked(recentBalls, innings, over, currentLoop) {
  const loopBalls = recentBalls.filter((b) => (b.loopNumber || 1) === currentLoop);
  if (!loopBalls.length) return false;

  for (const ball of loopBalls) {
    if (ball.innings > innings) return true;
    if (ball.innings === innings && ball.over >= over) return true;
  }
  return false;
}

export function getCurrentLoop(lastBall) {
  if (!lastBall) return 1;
  return lastBall.matchEnded ? (lastBall.loopNumber || 1) + 1 : lastBall.loopNumber || 1;
}

// During the last over of the match (innings 2, final over, not ended yet),
// keep the NEXT match's Innings 1 Over 1 open so fans always have an open pick.
export function resolvePredictionTargetLoop({ recentBalls, lastBall, innings, over, maxOvers }) {
  const currentLoop = getCurrentLoop(lastBall);
  if (!isOverLocked(recentBalls, innings, over, currentLoop)) {
    return { loopNumber: currentLoop, isNextMatch: false, locked: false };
  }

  const inLastOverOfMatch =
    Boolean(lastBall) &&
    !lastBall.matchEnded &&
    lastBall.innings === 2 &&
    lastBall.over >= maxOvers;

  if (inLastOverOfMatch && innings === 1 && over === 1) {
    return { loopNumber: currentLoop + 1, isNextMatch: true, locked: false };
  }

  return { loopNumber: currentLoop, isNextMatch: false, locked: true };
}

export async function scoreCompletedOverIfReady({ store, ball, onLeaderboardUpdate }) {
  // Only check when a legal ball completes an over (ballInOver === 6)
  if (!ball.legal || ball.ballInOver !== 6) {
    return { scoredCount: 0 };
  }

  const recentBalls = await store.getRecentBalls(ball.matchId, 200);
  const overBalls = recentBalls.filter(
    (b) =>
      b.loopNumber === ball.loopNumber &&
      b.innings === ball.innings &&
      b.over === ball.over
  );
  const overRuns = overBalls.reduce((sum, b) => sum + b.runs, 0);

  const pending = await store.getUnscoredPredictionsForOver({
    matchId: ball.matchId,
    loopNumber: ball.loopNumber,
    innings: ball.innings,
    over: ball.over,
  });

  if (!pending.length) {
    return { scoredCount: 0, overRuns };
  }

  for (const pred of pending) {
    const { actualBucket, points } = scorePrediction(pred.bucket, overRuns);
    await store.markPredictionScored(pred.id, {
      actualRuns: overRuns,
      actualBucket,
      points,
    });
  }

  const leaderboard = await store.getLeaderboard(ball.matchId);
  if (onLeaderboardUpdate) {
    onLeaderboardUpdate(ball.matchId, leaderboard);
  }

  return { scoredCount: pending.length, overRuns, leaderboard };
}
