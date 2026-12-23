// Minimal helper for calling the Groq Chat Completions API.
// Uses native fetch (built into Node 18+) with a short timeout so the app never hangs.

export async function callGroq({
  apiKey,
  model = 'openai/gpt-oss-20b',
  systemPrompt,
  userPrompt,
  maxTokens = 120,
  temperature = 0.2,
  timeoutMs = 5000,
}) {
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: maxTokens,
        temperature,
      }),
      signal: controller.signal,
    });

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
