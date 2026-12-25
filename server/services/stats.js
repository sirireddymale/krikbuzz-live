// Pure server-side stats, streaks, and badges computed strictly from real predictions.

export function computeUserStats(predictions = []) {
  // Oldest first for streak calculation
  const chronological = [...predictions].sort((a, b) => {
    const la = a.loopNumber || 0;
    const lb = b.loopNumber || 0;
    if (la !== lb) return la - lb;
    if (a.innings !== b.innings) return a.innings - b.innings;
    return a.over - b.over;
  });

  const scored = chronological.filter((p) => p.scored);
  let points = 0;
  let exactHits = 0;
  let adjacentHits = 0;
  let running = 0;
  let bestStreak = 0;

  for (const p of scored) {
    points += p.points || 0;
    if (p.points === 10) exactHits += 1;
    else if (p.points === 3) adjacentHits += 1;

    if ((p.points || 0) > 0) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  // Current streak counts backwards from most recent scored prediction
  let currentStreak = 0;
  for (let i = scored.length - 1; i >= 0; i -= 1) {
    if ((scored[i].points || 0) > 0) currentStreak += 1;
    else break;
  }

  const accuracy =
    scored.length > 0 ? Math.round(((exactHits + adjacentHits) / scored.length) * 100) : 0;
  const exactAccuracy =
    scored.length > 0 ? Math.round((exactHits / scored.length) * 100) : 0;

  const badges = [];
  if (predictions.length >= 1) badges.push({ id: 'first_pick', label: 'First Pick' });
  if (exactHits >= 1) badges.push({ id: 'sharp_eye', label: 'Sharp Eye' });
  if (bestStreak >= 3) badges.push({ id: 'on_fire', label: 'Hot Streak' });
  if (predictions.length >= 10) badges.push({ id: 'regular', label: 'Regular' });
  if (points >= 100) badges.push({ id: 'century', label: 'Century Club' });

  return {
    totalPredictions: predictions.length,
    scoredPredictions: scored.length,
    exactHits,
    adjacentHits,
    points,
    accuracy,
    exactAccuracy,
    currentStreak,
    bestStreak,
    badges,
  };
}
