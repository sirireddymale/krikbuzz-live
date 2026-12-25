// Minimal helper for calling the Groq Chat Completions API.
// Uses native fetch (built into Node 18+) with a short timeout so the app never hangs.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// If Groq reports the daily request quota is exhausted (remaining === 0),
// skip useless calls until reset time so we stay cleanly inside free limits.
let dailyQuotaBlockedUntil = 0;

export function isGroqQuotaBlocked() {
  return Date.now() < dailyQuotaBlockedUntil;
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
}) {
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }
  if (isGroqQuotaBlocked()) {
    const err = new Error('Groq daily quota exhausted');
    err.isDailyQuota = true;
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

      const remainingReqs = res.headers.get('x-ratelimit-remaining-requests');
      if (res.status === 429) {
        const retryHeader = Number(res.headers.get('retry-after'));
        if (remainingReqs === '0' || (Number.isFinite(retryHeader) && retryHeader > 10)) {
          // Daily/long quota hit — pause calling Groq for 15 minutes (or until reset)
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
