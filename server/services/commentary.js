import { callGroq } from './groq.js';

const BANNED_ACTION_PATTERN =
  /\b(miss(es|ed|ing)?|beaten|edged?|nicks?|drops?|dropped|dives?|diving|direct hit|caught by|lbw appeal|umpire|crowd|stadium|stands)\b/i;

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

// Validate AI commentary against the actual ball data so it never says "over 0.4"
// or invents actions like "misses" / "caught by <bowler>" / wrong outcome.
export function validateCommentary(line, ball) {
  if (!line || typeof line !== 'string') return false;
  const clean = line.trim();
  if (!clean || clean.length > 160 || clean.includes('\n')) return false;

  // Never say "over 0.4" or "0.4 over" — must say "ball 0.4" or leave it out
  if (/\bover\s+\d+\.\d+/i.test(clean) || /\b\d+\.\d+\s+over\b/i.test(clean)) return false;

  // Never invent unrecorded actions or fielder names
  if (BANNED_ACTION_PATTERN.test(clean)) return false;

  // Check outcome consistency
  if (!ball.isWicket && /\b(wicket|bowled|lbw)\b/i.test(clean)) return false;
  if (ball.batterRuns !== 6 && /\bsix\b/i.test(clean)) return false;
  if (ball.batterRuns !== 4 && /\bfour\b/i.test(clean)) return false;
  if (ball.extraType !== 'wide' && /\bwide\b/i.test(clean)) return false;
  if (ball.extraType !== 'noball' && /\bno[\s-]?ball\b/i.test(clean)) return false;

  return true;
}

export function createCommentaryService({
  store,
  groqApiKey,
  groqModel,
  groqFn = callGroq,
  getWatcherCount = () => 1,
  onCommentary = () => {},
}) {
  // Persistent cache (warmed from MongoDB on startup) keyed by ball.eventKey, capped for memory safety.
  const MAX_CACHE_SIZE = 200;
  const cache = new Map();

  function setCache(key, value) {
    if (cache.has(key)) cache.delete(key);
    if (cache.size >= MAX_CACHE_SIZE) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    cache.set(key, value);
  }

  async function warmCacheFromStore(matchId) {
    if (!store.getCachedAiCommentary) return 0;
    const saved = await store.getCachedAiCommentary(matchId);
    for (const item of saved) {
      if (!item.eventKey || !item.commentary) continue;
      // Dedicated CommentaryCache rows may not carry full ball fields; Ball rows are strictly validated
      const isBallRow = typeof item.batterRuns === 'number';
      if (isBallRow) {
        if (
          item.commentary !== buildTemplateCommentary(item) &&
          validateCommentary(item.commentary, item)
        ) {
          setCache(item.eventKey, item.commentary);
        }
      } else if (!/\bover\s+\d+\.\d+/i.test(item.commentary) && !/\b\d+\.\d+\s+over\b/i.test(item.commentary)) {
        setCache(item.eventKey, item.commentary);
      }
    }
    return cache.size;
  }

  async function generateForBall(ball) {
    // Only generate commentary when at least one fan is watching
    if (getWatcherCount(ball.matchId) <= 0) {
      return null;
    }

    let line = cache.get(ball.eventKey);
    let source = line ? 'cache' : null;
    const fromCache = Boolean(line);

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
            ball: `${ball.over - 1}.${ball.ballInOver}`,
          });

          const aiLine = await groqFn({
            apiKey: groqApiKey,
            model: groqModel,
            systemPrompt:
              'You are a lively cricket commentator. Write exactly ONE short line (max 16 words) using ONLY the JSON facts. Say "ball X.Y" or omit the number — NEVER say "over X.Y". Never invent actions like "misses", "edged", "caught by", or fielder names.',
            userPrompt: `Ball data: ${facts}`,
            maxTokens: 180,
            temperature: 0.4,
            timeoutMs: 4000,
            retries: 0,
            priority: 'low', // Reserve daily quota for Ask & moderation
          });
          const candidate = aiLine.replace(/^["']|["']$/g, '').trim();
          if (validateCommentary(candidate, ball)) {
            line = candidate;
            source = 'ai';
            setCache(ball.eventKey, line);
            // Persist in dedicated MongoDB CommentaryCache so it survives restarts & ball pruning
            if (store.saveCommentaryCache) {
              store.saveCommentaryCache({
                matchId: ball.matchId,
                eventKey: ball.eventKey,
                commentary: line,
              }).catch(() => {});
            }
          } else {
            line = buildTemplateCommentary(ball);
            source = 'template';
          }
        } catch {
          line = buildTemplateCommentary(ball);
          source = 'template';
        }
      } else {
        line = buildTemplateCommentary(ball);
        source = 'template';
      }
    }

    if (line) {
      await store.updateBallCommentary(ball.matchId, ball.seq, line, source);
      onCommentary(ball.matchId, ball.seq, line, source);
    }

    return { commentary: line, cached: fromCache, source };
  }

  // Fire-and-forget helper so live feed is NEVER blocked waiting for AI
  function scheduleForBall(ball) {
    Promise.resolve()
      .then(() => generateForBall(ball))
      .catch(() => {
        // Never crash the server if commentary fails
      });
  }

  return { warmCacheFromStore, generateForBall, scheduleForBall, cacheSize: () => cache.size };
}
