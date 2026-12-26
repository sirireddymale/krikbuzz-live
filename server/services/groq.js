// Minimal helper for calling the Groq Chat Completions API with automatic model fallback.
// If the primary model returns 429, it tries openai/gpt-oss-120b, then qwen/qwen3.8-27b,
// before throwing so callers fall back to templates, the word list, or keyword matching.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const FALLBACK_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];

// Keep at least this many daily requests per model reserved for Ask & moderation.
export const RESERVED_FOR_PRIORITY = 30;

// Track rate limits per model since each Groq model has its own independent daily bucket.
const quotaByModel = new Map();

function getModelState(model) {
  if (!quotaByModel.has(model)) {
    quotaByModel.set(model, {
      blockedUntil: 0,
      limitRequests: null,
      remainingRequests: null,
    });
  }
  return quotaByModel.get(model);
}

export function buildModelChain(primaryModel = 'openai/gpt-oss-20b') {
  const chain = [];
  for (const m of [primaryModel, ...FALLBACK_MODELS]) {
    if (m && !chain.includes(m)) chain.push(m);
  }
  return chain;
}

export function isGroqQuotaBlocked(primaryModel = 'openai/gpt-oss-20b') {
  const now = Date.now();
  return buildModelChain(primaryModel).every((m) => now < getModelState(m).blockedUntil);
}

export function getGroqQuotaState(primaryModel = 'openai/gpt-oss-20b') {
  const chain = buildModelChain(primaryModel);
  const models = {};
  for (const m of chain) {
    const s = getModelState(m);
    models[m] = {
      blocked: Date.now() < s.blockedUntil,
      limitRequests: s.limitRequests,
      remainingRequests: s.remainingRequests,
    };
  }
  const primary = getModelState(chain[0]);
  return {
    blocked: isGroqQuotaBlocked(primaryModel),
    limitRequests: primary.limitRequests,
    remainingRequests: primary.remainingRequests,
    reservedForPriority: RESERVED_FOR_PRIORITY,
    models,
  };
}

export function _setQuotaStateForTest({
  model = null,
  limitRequests = null,
  remainingRequests = null,
  blockedUntil = 0,
} = {}) {
  if (!model) {
    quotaByModel.clear();
    return;
  }
  quotaByModel.set(model, { blockedUntil, limitRequests, remainingRequests });
}

export async function callGroq({
  apiKey,
  model = 'openai/gpt-oss-20b',
  systemPrompt,
  userPrompt,
  maxTokens = 120,
  temperature = 0.2,
  timeoutMs = 5000,
  retries = 1,
  priority = 'high', // 'high' = Ask & Moderation, 'low' = Commentary & Summary
}) {
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  const chain = buildModelChain(model);
  let lastError = null;
  let skippedForReserve = false;

  for (let mIdx = 0; mIdx < chain.length; mIdx += 1) {
    const currentModel = chain[mIdx];
    const hasNextModel = mIdx < chain.length - 1;
    const state = getModelState(currentModel);

    if (Date.now() < state.blockedUntil) {
      lastError = new Error(`Groq daily quota exhausted (${currentModel})`);
      lastError.isDailyQuota = true;
      continue;
    }

    // Reserve the last 30 daily requests on each model for Ask & moderation
    if (
      priority === 'low' &&
      state.remainingRequests !== null &&
      state.remainingRequests <= RESERVED_FOR_PRIORITY
    ) {
      skippedForReserve = true;
      lastError = new Error('Groq quota reserved for Ask and moderation');
      lastError.isQuotaReserved = true;
      continue;
    }

    const isOss = currentModel.toLowerCase().includes('gpt-oss');
    const isQwen = currentModel.toLowerCase().includes('qwen');
    const body = {
      model: currentModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: isOss || isQwen ? Math.max(maxTokens, 180) : maxTokens,
      temperature,
    };
    if (isOss) {
      body.reasoning_effort = 'low';
    }

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        const limitHeader = Number(res.headers.get('x-ratelimit-limit-requests'));
        const remHeader = res.headers.get('x-ratelimit-remaining-requests');
        if (Number.isFinite(limitHeader) && limitHeader > 0) {
          state.limitRequests = limitHeader;
        }
        if (remHeader !== null && remHeader !== '' && Number.isFinite(Number(remHeader))) {
          state.remainingRequests = Number(remHeader);
        }

        if (res.status === 429) {
          const retryHeader = Number(res.headers.get('retry-after'));
          if (remHeader === '0' || (Number.isFinite(retryHeader) && retryHeader > 10)) {
            const pauseMs =
              Number.isFinite(retryHeader) && retryHeader > 0
                ? Math.min(retryHeader * 1000, 15 * 60 * 1000)
                : 15 * 60 * 1000;
            state.blockedUntil = Date.now() + pauseMs;
          }

          // Immediately try the next fallback model on 429
          if (hasNextModel) {
            lastError = new Error(`Groq API error (429) on ${currentModel}`);
            break;
          }

          if (attempt < retries && Date.now() >= state.blockedUntil) {
            const waitMs =
              Number.isFinite(retryHeader) && retryHeader > 0
                ? Math.min(retryHeader * 1000, 2000)
                : 900;
            clearTimeout(timer);
            await sleep(waitMs);
            continue;
          }

          lastError = new Error(`Groq API error (429) on ${currentModel}`);
          lastError.isDailyQuota = Date.now() < state.blockedUntil;
          break;
        }

        if (!res.ok) {
          lastError = new Error(`Groq API error (${res.status}) on ${currentModel}`);
          break;
        }

        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content?.trim();
        if (!content) {
          lastError = new Error(`Groq returned empty content on ${currentModel}`);
          break;
        }

        return content;
      } catch (err) {
        lastError = err;
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  if (lastError) throw lastError;
  if (skippedForReserve) {
    const err = new Error('Groq quota reserved for Ask and moderation');
    err.isQuotaReserved = true;
    throw err;
  }
  throw new Error('Groq API error (429)');
}
