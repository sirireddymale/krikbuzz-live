import { callGroq } from './groq.js';

export function buildTemplateCommentary(ball) {
  if (ball.isWicket) {
    return `Huge blow! ${ball.bowler} gets ${ball.batter} out (${ball.wicketKind})!`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler}, gifting an extra run to ${ball.battingTeam}.`;
  }
  if (ball.extraType === 'noball') {
    return ball.batterRuns > 0
      ? `No-ball by ${ball.bowler}! ${ball.batter} grabs ${ball.batterRuns} plus the extra.`
      : `Overstepped! No-ball from ${ball.bowler}, extra run added.`;
  }
  if (ball.batterRuns === 6) {
    return `BOOM! ${ball.batter} launches ${ball.bowler} straight over the rope for SIX!`;
  }
  if (ball.batterRuns === 4) {
    return `Crisp timing by ${ball.batter}, racing away for FOUR off ${ball.bowler}!`;
  }
  if (ball.batterRuns === 0) {
    return `Tight line from ${ball.bowler} — dot ball, no run for ${ball.batter}.`;
  }
  return `${ball.batter} works ${ball.bowler} for ${ball.batterRuns} run${ball.batterRuns === 1 ? '' : 's'}.`;
}

export function createCommentaryService({
  store,
  groqApiKey,
  groqModel,
  groqFn = callGroq,
  getWatcherCount = () => 1,
  onCommentary = () => {},
}) {
  // Cache keyed by ball.eventKey so repeated balls in the demo loop reuse commentary
  const cache = new Map();

  async function generateForBall(ball) {
    // Only generate commentary when at least one fan is watching
    if (getWatcherCount(ball.matchId) <= 0) {
      return null;
    }

    let line = cache.get(ball.eventKey);
    let fromCache = Boolean(line);

    if (!line) {
      if (groqApiKey) {
        try {
          const facts = JSON.stringify({
            batter: ball.batter,
            bowler: ball.bowler,
            battingTeam: ball.battingTeam,
            runs: ball.runs,
            batterRuns: ball.batterRuns,
            extraType: ball.extraType,
            isWicket: ball.isWicket,
            wicketKind: ball.wicketKind,
            over: `${ball.over - 1}.${ball.ballInOver}`,
          });

          const aiLine = await groqFn({
            apiKey: groqApiKey,
            model: groqModel,
            systemPrompt:
              'You are a lively cricket commentator. Write exactly ONE short line (max 18 words) using ONLY the facts provided. Never invent players, scores, venues, or extra stats.',
            userPrompt: `Ball data: ${facts}`,
            maxTokens: 40,
            temperature: 0.4,
            timeoutMs: 4000,
          });
          line = aiLine.replace(/^["']|["']$/g, '').trim();
        } catch {
          line = buildTemplateCommentary(ball);
        }
      } else {
        line = buildTemplateCommentary(ball);
      }

      if (line) {
        cache.set(ball.eventKey, line);
      }
    }

    if (line) {
      await store.updateBallCommentary(ball.matchId, ball.seq, line);
      onCommentary(ball.matchId, ball.seq, line);
    }

    return { commentary: line, cached: fromCache };
  }

  // Fire-and-forget helper so live feed is NEVER blocked waiting for AI
  function scheduleForBall(ball) {
    Promise.resolve()
      .then(() => generateForBall(ball))
      .catch(() => {
        // Never crash the server if commentary fails
      });
  }

  return { generateForBall, scheduleForBall, cacheSize: () => cache.size };
}
