import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

const jwtSecret = process.env.JWT_SECRET || 'development-only-change-me';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '7d' });
}

export function hashApiKey(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function createApiKeyValue() {
  return `yd_${crypto.randomBytes(24).toString('hex')}`;
}

export function authenticate(req, res, next) {
  const value = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!value) return res.status(401).json({ error: '请先登录或提供 API Key' });

  try {
    let user;
    let apiKey = null;
    let via = 'web';
    if (value.startsWith('yd_')) {
      const key = db.prepare(`
        SELECT api_keys.id AS key_id, api_keys.scope AS key_scope, users.* FROM api_keys
        JOIN users ON users.id = api_keys.user_id
        WHERE api_keys.key_hash = ? AND api_keys.revoked_at IS NULL
      `).get(hashApiKey(value));
      if (!key) throw new Error('invalid key');
      user = key;
      apiKey = { id: key.key_id, scope: key.key_scope };
      via = 'api';
      db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(key.key_id);
    } else {
      const payload = jwt.verify(value, jwtSecret);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    }
    if (!user || user.status !== 'active') return res.status(403).json({ error: '账号已停用' });
    req.user = user;
    req.apiKey = apiKey;
    req.authVia = via;
    next();
  } catch {
    res.status(401).json({ error: '登录状态或 API Key 无效' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

export function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status, projectScope: user.project_scope, createdAt: user.created_at };
}
