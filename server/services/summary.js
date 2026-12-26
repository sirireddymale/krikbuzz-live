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

// Strict validator: every number written by AI must match a real code-computed stat.
export function validateSummaryHighlights(lines, innings, stats) {
  if (!Array.isArray(lines) || lines.length !== 3) return false;

  const allowed = new Set();
  const addNum = (n) => {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return;
    allowed.add(String(Number(n)));
    allowed.add(Number(n).toFixed(2));
    allowed.add(Number(n).toFixed(1));
  };

  addNum(innings);
  addNum(stats.runs);
  addNum(stats.wickets);
  addNum(stats.runRate);
  addNum(stats.fours);
  addNum(stats.sixes);
  addNum(stats.extras);
  addNum(stats.wides);
  addNum(stats.noballs);
  if (stats.overs) {
    allowed.add(String(stats.overs));
    for (const part of String(stats.overs).split('.')) addNum(part);
  }
  const topBatter = stats.batters[0];
  if (topBatter) {
    addNum(topBatter.runs);
    addNum(topBatter.balls);
    addNum(topBatter.fours);
    addNum(topBatter.sixes);
    addNum(topBatter.sr);
  }
  const topBowler = stats.bowlers[0];
  if (topBowler) {
    addNum(topBowler.wickets);
    addNum(topBowler.runsConceded);
    addNum(topBowler.econ);
    if (topBowler.overs) {
      allowed.add(String(topBowler.overs));
      for (const part of String(topBowler.overs).split('.')) addNum(part);
    }
  }

  for (const line of lines) {
    if (/\b(caught by|misses|missed|dropped)\b/i.test(line)) return false;
    const nums = line.match(/\d+(?:\.\d+)?/g) || [];
    for (const num of nums) {
      const normalized = String(Number(num));
      if (!allowed.has(num) && !allowed.has(normalized)) {
        return false;
      }
    }
  }

  return true;
}

export function createSummaryService({
  store,
  groqApiKey,
  groqModel,
  groqFn = callGroq,
  onSummary = () => {},
}) {
  const latestByMatch = new Map();
  // Cache real AI summaries by matchId|innings|finalScore, capped for memory safety
  const MAX_AI_CACHE_SIZE = 50;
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
            extras: stats.extras,
            topBatter: stats.batters[0] || null,
            topBowler: stats.bowlers[0] || null,
          });

          const text = await groqFn({
            apiKey: groqApiKey,
            model: groqModel,
            systemPrompt:
              'Summarize this cricket innings using ONLY the numbers in the JSON. Return exactly 3 short bullet highlights starting with "- ". Do NOT invent any number, fielder name, or action.',
            userPrompt: `Innings data: ${facts}`,
            maxTokens: 160,
            temperature: 0.2,
            timeoutMs: 5000,
            retries: 0,
            priority: 'low', // Reserve daily quota for Ask & moderation
          });

          const lines = text
            .split('\n')
            .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
            .filter(Boolean)
            .slice(0, 3);

          if (validateSummaryHighlights(lines, ball.innings, stats)) {
            result = {
              innings: ball.innings,
              summary: `Innings ${ball.innings}: ${stats.battingTeam} posted ${stats.runs}/${stats.wickets} (${stats.overs} ov).`,
              highlights: lines,
              source: 'ai',
            };
            if (aiCache.size >= MAX_AI_CACHE_SIZE) {
              aiCache.delete(aiCache.keys().next().value);
            }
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
