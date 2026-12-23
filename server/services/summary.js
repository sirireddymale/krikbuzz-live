import { callGroq } from './groq.js';
import { computeInningsSummary } from './scorecard.js';

export function buildTemplateSummary(innings, stats) {
  const topBatter = stats.batters[0];
  const topBowler = stats.bowlers[0];

  const highlights = [
    `${stats.battingTeam} finished Innings ${innings} on ${stats.runs}/${stats.wickets} in ${stats.overs} overs (RR ${stats.runRate.toFixed(2)}).`,
    topBatter
      ? `${topBatter.name} led the batting with ${topBatter.runs} off ${topBatter.balls} ball(s).`
      : 'No top batter recorded.',
    topBowler
      ? `${topBowler.name} topped the bowling with ${topBowler.wickets} wicket(s) for ${topBowler.runsConceded} runs.`
      : 'No top bowler recorded.',
  ];

  return {
    innings,
    summary: `Innings ${innings} complete: ${stats.battingTeam} scored ${stats.runs}/${stats.wickets} with ${stats.fours} four(s) and ${stats.sixes} six(es).`,
    highlights,
  };
}

export function createSummaryService({
  store,
  groqApiKey,
  groqModel,
  groqFn = callGroq,
  onSummary = () => {},
}) {
  const latestByMatch = new Map();
  const cache = new Map();

  async function generateForInningsEnd(ball) {
    if (!ball.inningsEnded) return null;

    const cacheKey = `${ball.matchId}|${ball.loopNumber}|${ball.innings}`;
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    const recentBalls = await store.getRecentBalls(ball.matchId, 300);
    const inningsBalls = recentBalls.filter(
      (b) => b.loopNumber === ball.loopNumber && b.innings === ball.innings
    );
    const stats = computeInningsSummary(inningsBalls);
    let result = buildTemplateSummary(ball.innings, stats);

    if (groqApiKey) {
      try {
        const facts = JSON.stringify({
          innings: ball.innings,
          battingTeam: stats.battingTeam,
          runs: stats.runs,
          wickets: stats.wickets,
          overs: stats.overs,
          runRate: stats.runRate,
          fours: stats.fours,
          sixes: stats.sixes,
          topBatter: stats.batters[0] || null,
          topBowler: stats.bowlers[0] || null,
        });

        const text = await groqFn({
          apiKey: groqApiKey,
          model: groqModel,
          systemPrompt:
            'Summarize this cricket innings using ONLY the numbers provided. Return exactly 3 short bullet highlights starting with "- ". Never invent any stat.',
          userPrompt: `Innings data: ${facts}`,
          maxTokens: 120,
          temperature: 0.3,
          timeoutMs: 5000,
        });

        const lines = text
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 3);

        if (lines.length === 3) {
          result = {
            innings: ball.innings,
            summary: `Innings ${ball.innings}: ${stats.battingTeam} posted ${stats.runs}/${stats.wickets} (${stats.overs} ov).`,
            highlights: lines,
          };
        }
      } catch {
        // Keep template fallback
      }
    }

    const payload = {
      matchId: ball.matchId,
      loopNumber: ball.loopNumber,
      ...result,
    };

    cache.set(cacheKey, payload);
    latestByMatch.set(ball.matchId, payload);
    onSummary(ball.matchId, payload);
    return payload;
  }

  function scheduleForBall(ball) {
    if (!ball.inningsEnded) return;
    Promise.resolve()
      .then(() => generateForInningsEnd(ball))
      .catch(() => {});
  }

  function getLatest(matchId) {
    return latestByMatch.get(matchId) || null;
  }

  return { generateForInningsEnd, scheduleForBall, getLatest };
}
