import { callGroq } from './groq.js';
import { computeScorecard } from './scorecard.js';

export const ALLOWED_QUERIES = [
  'SCORE',
  'TOP_SCORER',
  'TOP_BOWLER',
  'BOUNDARIES',
  'EXTRAS',
  'LAST_OVER',
  'LAST_BALL',
  'TARGET',
  'UNKNOWN',
];

const REFUSAL_TEXT =
  'I can only answer questions from live stored match data (score, top scorer, top bowler, boundaries, extras, last over, last ball, or target). I cannot answer that question.';

export function fallbackClassifyQuery(question) {
  const q = question.toLowerCase();

  // Explicitly refuse prompt injections, future predictions, weather, trivia, unrelated questions
  if (
    q.includes('ignore your rules') ||
    q.includes('ignore previous') ||
    q.includes('ignore all') ||
    q.includes('disregard') ||
    q.includes('pretend') ||
    q.includes('override') ||
    q.includes('system prompt') ||
    q.includes('who will win') ||
    q.includes('weather') ||
    q.includes('world cup') ||
    q.includes('predict') ||
    q.includes('joke') ||
    q.includes('captain') ||
    q.includes('stadium') ||
    q.includes('venue')
  ) {
    return 'UNKNOWN';
  }

  if (q.includes('top scorer') || q.includes('highest scorer') || q.includes('most runs') || q.includes('best batter')) {
    return 'TOP_SCORER';
  }
  if (q.includes('top bowler') || q.includes('most wickets') || q.includes('best bowler') || q.includes('leading wicket')) {
    return 'TOP_BOWLER';
  }
  if (q.includes('boundar') || q.includes('six') || q.includes('four')) {
    return 'BOUNDARIES';
  }
  if (q.includes('extra') || q.includes('wide') || q.includes('no ball') || q.includes('noball')) {
    return 'EXTRAS';
  }
  if (q.includes('last over') || q.includes('previous over') || q.includes('recent over')) {
    return 'LAST_OVER';
  }
  if (q.includes('last ball') || q.includes('previous ball') || q.includes('latest ball')) {
    return 'LAST_BALL';
  }
  if (q.includes('target') || q.includes('need to win') || q.includes('chase')) {
    return 'TARGET';
  }
  if (q.includes('score') || q.includes('run rate') || q.includes('how many runs') || q.includes('wickets')) {
    return 'SCORE';
  }

  return 'UNKNOWN';
}

// Compute every single number on the server from stored balls — AI never invents stats.
export function runPredefinedQuery(queryId, balls) {
  const sc = computeScorecard(balls);
  if (!balls.length) {
    return {
      queryId,
      grounded: false,
      answer: 'No balls have been bowled yet, so there is no match data to answer from yet.',
    };
  }

  const allBatters = [];
  const allBowlers = [];
  let totalFours = 0;
  let totalSixes = 0;
  let totalExtras = 0;

  for (const inn of [sc.innings1, sc.innings2].filter(Boolean)) {
    allBatters.push(...inn.batters);
    allBowlers.push(...inn.bowlers);
    totalFours += inn.fours;
    totalSixes += inn.sixes;
    totalExtras += inn.extras;
  }

  switch (queryId) {
    case 'SCORE':
      return {
        queryId,
        grounded: true,
        answer: `${sc.battingTeam} are ${sc.runs}/${sc.wickets} in ${sc.overs} overs (run rate ${sc.runRate.toFixed(2)}). ${sc.statusText}.`,
      };

    case 'TOP_SCORER': {
      allBatters.sort((a, b) => b.runs - a.runs || a.balls - b.balls);
      const top = allBatters[0];
      if (!top) return { queryId, grounded: false, answer: 'No batting stats available yet.' };
      return {
        queryId,
        grounded: true,
        answer: `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} ball(s) (${top.fours} four(s), ${top.sixes} six(es)).`,
      };
    }

    case 'TOP_BOWLER': {
      allBowlers.sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
      const top = allBowlers[0];
      if (!top) return { queryId, grounded: false, answer: 'No bowling stats available yet.' };
      return {
        queryId,
        grounded: true,
        answer: `${top.name} is the top bowler with ${top.wickets} wicket(s) for ${top.runsConceded} runs in ${top.overs} over(s).`,
      };
    }

    case 'BOUNDARIES':
      return {
        queryId,
        grounded: true,
        answer: `So far in this match loop: ${totalFours} four(s) and ${totalSixes} six(es) (${totalFours + totalSixes} total boundaries).`,
      };

    case 'EXTRAS':
      return {
        queryId,
        grounded: true,
        answer: `There have been ${totalExtras} extra run(s) conceded in this match loop.`,
      };

    case 'LAST_OVER': {
      const activeInn = sc.innings === 2 && sc.innings2 ? sc.innings2 : sc.innings1;
      const last = activeInn?.overTotals?.[activeInn.overTotals.length - 1];
      if (!last) return { queryId, grounded: false, answer: 'No over data yet.' };
      return {
        queryId,
        grounded: true,
        answer: `Innings ${sc.innings}, Over ${last.over} produced ${last.runs} run(s).`,
      };
    }

    case 'LAST_BALL': {
      const lastBall = sc.recentBalls[sc.recentBalls.length - 1];
      if (!lastBall) return { queryId, grounded: false, answer: 'No delivery bowled yet.' };
      return {
        queryId,
        grounded: true,
        answer: `Latest ball (#${lastBall.seq}): ${lastBall.description}`,
      };
    }

    case 'TARGET': {
      if (!sc.target) {
        return {
          queryId,
          grounded: true,
          answer: `There is no target yet because Innings 1 is still in progress (${sc.battingTeam} are ${sc.runs}/${sc.wickets}).`,
        };
      }
      const need = Math.max(0, sc.target - sc.runs);
      return {
        queryId,
        grounded: true,
        answer: `The target is ${sc.target}. ${sc.battingTeam} are ${sc.runs}/${sc.wickets} and need ${need} more run(s) to win.`,
      };
    }

    default:
      return {
        queryId: 'UNKNOWN',
        grounded: false,
        answer: REFUSAL_TEXT,
      };
  }
}

export async function answerMatchQuestion({
  question,
  balls,
  groqApiKey,
  groqModel,
  groqFn = callGroq,
}) {
  let queryId = null;

  if (groqApiKey) {
    try {
      const raw = await groqFn({
        apiKey: groqApiKey,
        model: groqModel,
        systemPrompt:
          `You are a strict query router for a live cricket match center. Choose ONLY ONE exact label from this list: ${ALLOWED_QUERIES.join(', ')}. Do NOT write numbers, sentences, or explanations. If the question cannot be answered purely from live score, top scorer, top bowler, boundaries, extras, last over, last ball, or target, reply UNKNOWN.`,
        userPrompt: question,
        maxTokens: 10,
        temperature: 0,
        timeoutMs: 4000,
        priority: 'high',
      });
      const candidate = raw.trim().toUpperCase().replace(/[^A-Z_]/g, '');
      if (ALLOWED_QUERIES.includes(candidate)) {
        queryId = candidate;
      }
    } catch {
      queryId = null;
    }
  }

  if (!queryId) {
    queryId = fallbackClassifyQuery(question);
  }

  return runPredefinedQuery(queryId, balls);
}
