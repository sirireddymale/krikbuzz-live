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
    source: 'template',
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
  // Cache real AI summaries by matchId|innings|finalScore so demo loops never re-call Groq
  const aiCache = new Map();

  async function generateForInningsEnd(ball) {
    if (!ball.inningsEnded) return null;

    const recentBalls = await store.getRecentBalls(ball.matchId, 300);
    const inningsBalls = recentBalls.filter(
      (b) => b.loopNumber === ball.loopNumber && b.innings === ball.innings
    );
    const stats = computeInningsSummary(inningsBalls);
    const cacheKey = `${ball.matchId}|${ball.innings}|${stats.battingTeam}|${stats.runs}/${stats.wickets}|${stats.overs}`;

    let result = aiCache.get(cacheKey);

    if (!result) {
      result = buildTemplateSummary(ball.innings, stats);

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
              'Summarize this cricket innings using ONLY the numbers provided. Return exactly 3 short bullet highlights starting with "- ". Never invent any stat or fielder name.',
            userPrompt: `Innings data: ${facts}`,
            maxTokens: 160,
            temperature: 0.3,
            timeoutMs: 5000,
            retries: 0,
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
              source: 'ai',
            };
            aiCache.set(cacheKey, result);
          }
        } catch {
          // Keep template fallback (do NOT cache template permanently)
        }
      }
    }

    const payload = {
      matchId: ball.matchId,
      loopNumber: ball.loopNumber,
      battingTeam: stats.battingTeam,
      ...result,
    };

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
