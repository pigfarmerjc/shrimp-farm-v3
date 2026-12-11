import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import { UPLOADS_DIR } from '../config.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
});

function saveBufferWithHash(buffer, category, extHint = 'webp') {
  const cleanCategory = String(category || 'general').replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
  const hash = createHash('sha256').update(buffer).digest('hex');
  const ext = extHint === 'png' ? 'png' : extHint === 'jpg' || extHint === 'jpeg' ? 'jpg' : 'webp';
  const dir = path.resolve(UPLOADS_DIR, cleanCategory);
  if (!dir.startsWith(UPLOADS_DIR)) throw new Error('Invalid upload path');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filename = `${hash}.${ext}`;
  const fullPath = path.resolve(dir, filename);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buffer);
  }
  return `/uploads/${cleanCategory}/${filename}`;
}

// Supports both multipart/form-data binary file and legacy JSON base64
router.post('/upload', authenticateToken, upload.single('file'), (req, res) => {
  try {
    const category = req.body?.category || req.query?.category || 'general';
    if (req.file?.buffer) {
      const mime = req.file.mimetype || '';
      const ext = mime.includes('webp') ? 'webp' : mime.includes('png') ? 'png' : 'jpg';
      const url = saveBufferWithHash(req.file.buffer, category, ext);
      return res.json({ url, sizeBytes: req.file.buffer.length });
    }

    const base64 = req.body?.base64;
    if (!base64) return res.status(400).json({ error: '缺少上传文件或 base64 数据。' });
    const match = String(base64).match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    const ext = match ? match[1].toLowerCase() : 'jpg';
    const buffer = Buffer.from(match ? match[2] : base64, 'base64');
    const url = saveBufferWithHash(buffer, category, ext);
    res.json({ url, sizeBytes: buffer.length });
  } catch (err) {
    res.status(500).json({ error: `图片保存失败：${err.message}` });
  }
});

export default router;
