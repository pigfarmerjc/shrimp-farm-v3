import jwt from 'jsonwebtoken';
import { createHash } from 'crypto';
import { JWT_SECRET } from '../config.js';
import { dbGet } from '../db.js';

const authAttempts = new Map();

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function rateLimitAuth(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 30;
  const entry = authAttempts.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  authAttempts.set(key, entry);
  if (entry.count > maxAttempts) {
    return res.status(429).json({ error: '登录/注册尝试过于频繁，请稍后再试。' });
  }
  next();
}

export async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: '请先登录以访问云端数据。' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.sid) {
      const sess = await dbGet('SELECT id, revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ?', [decoded.sid, decoded.id]);
      if (!sess || sess.revoked_at || new Date(sess.expires_at).getTime() <= Date.now()) {
        return res.status(401).json({ error: '当前设备会话已注销或失效，请重新登录。' });
      }
    }
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: '登录令牌已过期，正在尝试续期或请重新登录。' });
  }
}
