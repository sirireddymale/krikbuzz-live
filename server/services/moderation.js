import { callGroq } from './groq.js';

// Backup word-list used immediately and whenever the AI API is unavailable.
const BANNED_PATTERNS = [
  /\bidiot\b/i,
  /\bstupid\b/i,
  /\bmoron\b/i,
  /\bloser\b/i,
  /\bshut up\b/i,
  /\bfuck\w*\b/i,
  /\bshit\w*\b/i,
  /\bbitch\w*\b/i,
  /\basshole\b/i,
  /\bbastard\b/i,
  /\bkill yourself\b/i,
  /\bi will kill\b/i,
  /\bslur\b/i,
  /\bhate you\b/i,
  /\btrash human\b/i,
  /\bscam\b/i,
];

export function checkWordList(text) {
  for (const pattern of BANNED_PATTERNS) {
    if (pattern.test(text)) {
      return { blocked: true, source: 'wordlist', reason: 'Abusive or offensive language' };
    }
  }
  return { blocked: false, source: 'wordlist', reason: null };
}

export async function moderateMessage(text, { apiKey, model, groqFn = callGroq } = {}) {
  // 1. Fast local backup check first
  const localCheck = checkWordList(text);
  if (localCheck.blocked) {
    return localCheck;
  }

  // 2. Quick emoji-only reactions are safe and save AI quota (still rate-limited!)
  if (
    /\p{Extended_Pictographic}|\u20E3/u.test(text) &&
    /^[\p{Extended_Pictographic}\uFE0F\u20E3\s\d]+$/u.test(text)
  ) {
    return { blocked: false, source: 'emoji', reason: null };
  }

  // 3. If Groq is not configured, allow based on word list
  if (!apiKey) {
    return { blocked: false, source: 'wordlist', reason: null };
  }

  // 4. Ask Groq to classify strictly as ALLOW or BLOCK
  try {
    const reply = await groqFn({
      apiKey,
      model,
      systemPrompt:
        'You are a cricket match chat moderator. Reply with ONLY one word: BLOCK if the message contains abuse, insults, harassment, hate speech, threats, or explicit profanity; otherwise reply ALLOW. Normal cricket banter like "great shot", "oh no wicket", or "go India" must be ALLOW.',
      userPrompt: `Message: "${text}"`,
      maxTokens: 5,
      temperature: 0,
      timeoutMs: 4000,
      priority: 'high',
    });

    if (reply.toUpperCase().includes('BLOCK')) {
      return { blocked: true, source: 'ai', reason: 'Flagged as abusive by AI moderation' };
    }
    return { blocked: false, source: 'ai', reason: null };
  } catch (err) {
    // AI failed -> fall back to word list (already passed)
    console.warn('Moderation AI fallback:', err.message);
    return { blocked: false, source: 'wordlist-fallback', reason: null };
  }
}

// Sliding-window rate limiter: max 5 messages per 10 seconds per user.
export function createRateLimiter({ maxRequests = 5, windowMs = 10000, maxUsers = 1000 } = {}) {
  const hitsByUser = new Map();

  function pruneExpired(now) {
    for (const [id, timestamps] of hitsByUser.entries()) {
      const recent = timestamps.filter((t) => now - t < windowMs);
      if (recent.length === 0) {
        hitsByUser.delete(id);
      } else {
        hitsByUser.set(id, recent);
      }
    }
  }

  return function checkLimit(userId, now = Date.now()) {
    if (hitsByUser.size > maxUsers) {
      pruneExpired(now);
    }

    const timestamps = hitsByUser.get(userId) || [];
    const recent = timestamps.filter((t) => now - t < windowMs);

    if (recent.length >= maxRequests) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      hitsByUser.set(userId, recent);
      return { allowed: false, retryAfterSeconds };
    }

    recent.push(now);
    hitsByUser.set(userId, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  };
}
