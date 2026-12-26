import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createMemoryStore } from '../server/storage/memoryStore.js';
import { seedAdminAndMatches } from '../server/services/seed.js';

const JWT_SECRET = 'test-secret-key';

describe('Auth, roles, matches, and admin simulate', () => {
  let app;

  beforeEach(async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({
      store,
      adminEmail: 'admin@krikbuzz.live',
      adminPassword: 'strongpassword',
      adminName: 'Admin',
    });
    app = createApp({ store, jwtSecret: JWT_SECRET });
  });

  it('signup always assigns fan role even if admin is requested', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'password123',
      name: 'Ravi',
      role: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects duplicate signup emails', async () => {
    await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'password123',
      name: 'Ravi',
    });
    const res = await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'password123',
      name: 'Ravi Again',
    });
    expect(res.status).toBe(409);
  });

  it('logs in seeded admin and rejects bad passwords', async () => {
    const bad = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'wrong',
    });
    expect(bad.status).toBe(401);

    const good = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'strongpassword',
    });
    expect(good.status).toBe(200);
    expect(good.body.user.role).toBe('admin');
    expect(good.body.token).toBeTruthy();
  });

  it('lists matches including demo', async () => {
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches.length).toBeGreaterThanOrEqual(1);
    expect(res.body.matches[0].id).toBe('demo');
  });

  it('updates existing admin password when ADMIN_PASSWORD changes in env', async () => {
    const store = createMemoryStore();
    await seedAdminAndMatches({
      store,
      adminEmail: 'admin@krikbuzz.live',
      adminPassword: 'old-sample-password',
      adminName: 'Admin',
    });
    // Rotate password via env re-seed
    await seedAdminAndMatches({
      store,
      adminEmail: 'admin@krikbuzz.live',
      adminPassword: 'new-rotated-password',
      adminName: 'Admin',
    });
    const testApp = createApp({ store, jwtSecret: JWT_SECRET });

    const oldLogin = await request(testApp).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'old-sample-password',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(testApp).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'new-rotated-password',
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.user.role).toBe('admin');
  });

  it('enforces auth and admin role on POST /api/matches/:id/simulate', async () => {
    // No token -> 401
    const unauth = await request(app).post('/api/matches/demo/simulate');
    expect(unauth.status).toBe(401);

    // Fan token -> 403
    const signup = await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'password123',
      name: 'Fan One',
    });
    const forbidden = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${signup.body.token}`);
    expect(forbidden.status).toBe(403);

    // Admin token -> 200
    const login = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'strongpassword',
    });
    const ok = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(ok.status).toBe(200);
  });
});
