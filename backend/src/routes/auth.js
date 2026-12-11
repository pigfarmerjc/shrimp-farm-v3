import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomUUID } from 'crypto';
import { JWT_SECRET, REGISTRATION_KEY } from '../config.js';
import { dbAll, dbGet, dbRun } from '../db.js';
import { authenticateToken, hashToken, rateLimitAuth } from '../middleware/auth.js';

const router = express.Router();

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

async function createSessionTokens(user, deviceName, platform) {
  const sessionId = `sess-${randomUUID()}`;
  const refreshToken = randomBytes(32).toString('hex');
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await dbRun(
    `INSERT INTO sessions (id, user_id, refresh_token_hash, device_name, platform, last_active_at, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, user.id, hashToken(refreshToken), String(deviceName || '移动设备').slice(0, 80), String(platform || 'web').slice(0, 32), nowIso, expiresIso, nowIso]
  );

  const accessToken = jwt.sign(
    { id: user.id, username: user.username, displayName: user.display_name || user.displayName, sid: sessionId },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  return {
    accessToken,
    refreshToken,
    sessionId,
    user: { id: user.id, username: user.username, displayName: user.display_name || user.displayName || user.username }
  };
}

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', database: 'SQLite3-WAL', version: '3.0.0', serverTime: new Date().toISOString() });
});

router.post('/auth/register', rateLimitAuth, async (req, res) => {
  try {
    const { username, password, displayName, regKey, deviceName, platform } = req.body;
    if (regKey !== REGISTRATION_KEY) {
      return res.status(400).json({ error: '系统注册密钥不正确，拒绝注册。' });
    }
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空。' });
    }
    if (!/^[a-zA-Z0-9_\-.@+\u4e00-\u9fa5]{3,40}$/.test(username)) {
      return res.status(400).json({ error: '账号长度需为 3-40 位。' });
    }
    if (!validatePassword(password)) {
      return res.status(400).json({ error: '密码至少 8 位，且需同时包含字母和数字。' });
    }

    const userId = 'u-' + Math.random().toString(36).substring(2, 11);
    const passwordHash = bcrypt.hashSync(password, 10);
    const nowIso = new Date().toISOString();
    const name = displayName || username;

    await dbRun(
      'INSERT INTO users (id, username, password_hash, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, username, passwordHash, name, nowIso.slice(0, 10), nowIso]
    );

    const payload = await createSessionTokens({ id: userId, username, display_name: name }, deviceName, platform);
    res.json({ message: '注册成功！', ...payload });
  } catch (err) {
    if (err.message?.includes('UNIQUE')) {
      return res.status(400).json({ error: '该用户名已被注册，请换一个用户名。' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.post('/auth/login', rateLimitAuth, async (req, res) => {
  try {
    const { username, password, deviceName, platform } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码为必填项。' });
    }
    const user = await dbGet('SELECT * FROM users WHERE username = ?', [username]);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(400).json({ error: '账号或密码错误，请核对后重试。' });
    }
    const payload = await createSessionTokens(user, deviceName, platform);
    res.json({ message: '登录成功！', ...payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/auth/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(401).json({ error: '缺少刷新令牌。' });

    const sess = await dbGet(
      `SELECT s.*, u.username, u.display_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = ?`,
      [hashToken(refreshToken)]
    );

    if (!sess || sess.revoked_at || new Date(sess.expires_at).getTime() <= Date.now()) {
      return res.status(401).json({ error: '设备会话已失效或已被管理员踢下线，请重新登录。' });
    }

    const nowIso = new Date().toISOString();
    await dbRun('UPDATE sessions SET last_active_at = ? WHERE id = ?', [nowIso, sess.id]);

    const accessToken = jwt.sign(
      { id: sess.user_id, username: sess.username, displayName: sess.display_name, sid: sess.id },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    res.json({
      accessToken,
      sessionId: sess.id,
      user: { id: sess.user_id, username: sess.username, displayName: sess.display_name || sess.username }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/auth/sessions', authenticateToken, async (req, res) => {
  try {
    const rows = await dbAll(
      `SELECT id, device_name, platform, last_active_at, expires_at, created_at
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL
       ORDER BY last_active_at DESC`,
      [req.user.id]
    );
    res.json(rows.map((r) => ({
      id: r.id,
      deviceName: r.device_name,
      platform: r.platform,
      lastActiveAt: r.last_active_at,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      isCurrent: r.id === req.user.sid
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/auth/sessions/:id', authenticateToken, async (req, res) => {
  try {
    const nowIso = new Date().toISOString();
    const result = await dbRun(
      'UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?',
      [nowIso, req.params.id, req.user.id]
    );
    res.json({ message: '已踢出该设备会话', changes: result.changes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/auth/logout', authenticateToken, async (req, res) => {
  try {
    if (req.user.sid) {
      await dbRun('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?', [new Date().toISOString(), req.user.sid, req.user.id]);
    }
    res.json({ message: '已安全退出登录' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
