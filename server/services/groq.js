// Minimal helper for calling the Groq Chat Completions API.
// Uses native fetch (built into Node 18+) with a short timeout, header-based quota tracking,
// and reserved capacity so Ask & moderation always have priority over commentary.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Keep at least this many daily requests reserved for high-priority Ask & moderation.
export const RESERVED_FOR_PRIORITY = 30;

let dailyQuotaBlockedUntil = 0;
let lastLimitRequests = null;
let lastRemainingRequests = null;

export function isGroqQuotaBlocked() {
  return Date.now() < dailyQuotaBlockedUntil;
}

export function getGroqQuotaState() {
  return {
    blocked: isGroqQuotaBlocked(),
    limitRequests: lastLimitRequests,
    remainingRequests: lastRemainingRequests,
    reservedForPriority: RESERVED_FOR_PRIORITY,
  };
}

export function _setQuotaStateForTest({ limitRequests = null, remainingRequests = null, blockedUntil = 0 } = {}) {
  lastLimitRequests = limitRequests;
  lastRemainingRequests = remainingRequests;
  dailyQuotaBlockedUntil = blockedUntil;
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
  if (isGroqQuotaBlocked()) {
    const err = new Error('Groq daily quota exhausted');
    err.isDailyQuota = true;
    throw err;
  }

  // Reserve quota for Ask & moderation before spending calls on commentary/summary
  if (
    priority === 'low' &&
    lastRemainingRequests !== null &&
    lastRemainingRequests <= RESERVED_FOR_PRIORITY
  ) {
    const err = new Error('Groq quota reserved for Ask and moderation');
    err.isQuotaReserved = true;
    throw err;
  }

  // Reasoning models like openai/gpt-oss-20b spend tokens on internal thinking before
  // writing message.content, so ensure enough room and use low reasoning effort.
  const isReasoningModel = model.toLowerCase().includes('gpt-oss');
  const body = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: isReasoningModel ? Math.max(maxTokens, 120) : maxTokens,
    temperature,
  };
  if (isReasoningModel) {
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
        lastLimitRequests = limitHeader;
      }
      if (remHeader !== null && remHeader !== '' && Number.isFinite(Number(remHeader))) {
        lastRemainingRequests = Number(remHeader);
      }

      if (res.status === 429) {
        const retryHeader = Number(res.headers.get('retry-after'));
        if (remHeader === '0' || (Number.isFinite(retryHeader) && retryHeader > 10)) {
          const pauseMs =
            Number.isFinite(retryHeader) && retryHeader > 0
              ? Math.min(retryHeader * 1000, 15 * 60 * 1000)
              : 15 * 60 * 1000;
          dailyQuotaBlockedUntil = Date.now() + pauseMs;
          const err = new Error('Groq daily quota exhausted (429)');
          err.isDailyQuota = true;
          throw err;
        }

        if (attempt < retries) {
          const waitMs =
            Number.isFinite(retryHeader) && retryHeader > 0
              ? Math.min(retryHeader * 1000, 2000)
              : 900;
          clearTimeout(timer);
          await sleep(waitMs);
          continue;
        }
      }

      if (!res.ok) {
        throw new Error(`Groq API error (${res.status})`);
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error('Groq returned empty content');
      }
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Groq API error (429)');
}
