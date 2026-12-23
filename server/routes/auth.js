import express from 'express';
import bcrypt from 'bcryptjs';
import { createToken, publicUser } from '../middleware/auth.js';

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function createAuthRouter({ store, jwtSecret, requireAuth }) {
  const router = express.Router();

  router.post('/signup', async (req, res) => {
    try {
      const { email, password, name } = req.body || {};

      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address' });
      }
      if (typeof password !== 'string' || password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      if (typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters' });
      }

      const cleanEmail = email.toLowerCase().trim();
      const existing = await store.findUserByEmail(cleanEmail);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      // Security rule: public signup is ALWAYS "fan", never trust role from client body.
      const user = await store.createUser({
        email: cleanEmail,
        name: name.trim(),
        passwordHash,
        role: 'fan',
      });

      const token = createToken(user, jwtSecret);
      return res.status(201).json({ token, user: publicUser(user) });
    } catch (err) {
      if (err && err.code === 11000) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }
      return res.status(500).json({ error: 'Could not create account' });
    }
  });

  router.post('/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const user = await store.findUserByEmail(email.toLowerCase().trim());
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const token = createToken(user, jwtSecret);
      return res.json({ token, user: publicUser(user) });
    } catch {
      return res.status(500).json({ error: 'Could not log in' });
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
