import jwt from 'jsonwebtoken';

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    favouriteTeam: user.favouriteTeam || null,
  };
}

export function createToken(user, jwtSecret) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    jwtSecret,
    { expiresIn: '7d' }
  );
}

export function readBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function createAuthMiddleware({ store, jwtSecret }) {
  async function requireAuth(req, res, next) {
    try {
      const token = readBearerToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const payload = jwt.verify(token, jwtSecret);
      const user = await store.findUserById(payload.sub);
      if (!user) {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      req.user = publicUser(user);
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  function requireAdmin(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    return next();
  }

  return { requireAuth, requireAdmin };
}
