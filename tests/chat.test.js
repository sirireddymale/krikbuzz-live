import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';

describe('Fan chat, rate limit (429), and moderation (422)', () => {
  let app;
  let token;

  beforeEach(async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    app = createApp({
      store,
      jwtSecret: 'test-secret',
      groqApiKey: 'fake-key',
      groqFn: async ({ userPrompt }) => {
        if (userPrompt.includes('horrible cheat')) return 'BLOCK';
        return 'ALLOW';
      },
    });

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'chatter@example.com',
      password: 'password123',
      name: 'Meera',
    });
    token = signup.body.token;
  });

  it('allows normal cricket chat and returns it in GET /chat', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'What a cover drive by Kohli!' });

    expect(res.status).toBe(201);
    expect(res.body.message.userName).toBe('Meera');

    const list = await request(app).get('/api/matches/demo/chat');
    expect(list.status).toBe(200);
    expect(list.body.messages.length).toBe(1);
    expect(list.body.messages[0].text).toBe('What a cover drive by Kohli!');
  });

  it('blocks abusive chat via word-list backup with 422', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'You are such an idiot' });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/moderation/i);
  });

  it('blocks abusive chat via AI moderation with 422', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'You horrible cheat get out' });

    expect(res.status).toBe(422);
  });

  it('falls back gracefully to word list when AI fails', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({ store });
    const fallbackApp = createApp({
      store,
      jwtSecret: 'test-secret',
      groqApiKey: 'fake-key',
      groqFn: async () => {
        throw new Error('Groq down');
      },
    });
    const signup = await request(fallbackApp).post('/api/auth/signup').send({
      email: 'fb@example.com',
      password: 'password123',
      name: 'Kiran',
    });

    const ok = await request(fallbackApp)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${signup.body.token}`)
      .send({ text: 'Go India!' });
    expect(ok.status).toBe(201);

    const blocked = await request(fallbackApp)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${signup.body.token}`)
      .send({ text: 'You stupid player' });
    expect(blocked.status).toBe(422);
  });

  it('quick emoji reactions obey the exact same 5/10s rate limit (429)', async () => {
    for (let i = 1; i <= 5; i += 1) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: '🔥' });
      expect(ok.status).toBe(201);
    }

    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: '6️⃣' });
    expect(limited.status).toBe(429);
  });

  it('enforces rate limit of 5 messages per 10 seconds with HTTP 429', async () => {
    for (let i = 1; i <= 5; i += 1) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: `Nice ball ${i}` });
      expect(ok.status).toBe(201);
    }

    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Message 6 too fast' });
    expect(limited.status).toBe(429);
    expect(limited.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
