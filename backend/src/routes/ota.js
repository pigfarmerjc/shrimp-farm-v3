import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { DEPLOY_API_KEY, OTA_DIR } from '../config.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const MANIFEST_PATH = path.resolve(OTA_DIR, 'manifest.json');

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return {
      webVersion: '3.0.0',
      webBundleUrl: '',
      webSha256: '',
      minNativeVersion: '3.0.0',
      apkUrl: '',
      releaseNotes: '当前为初始版本',
      updatedAt: new Date().toISOString()
    };
  }
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return { webVersion: '3.0.0', minNativeVersion: '3.0.0', releaseNotes: '' };
  }
}

router.get('/app/version', (_req, res) => {
  res.json(readManifest());
});

router.post('/app/ota/publish', upload.single('bundle'), (req, res) => {
  if (!DEPLOY_API_KEY) {
    return res.status(503).json({ error: '服务器尚未配置 DEPLOY_API_KEY，禁止发布 OTA 包。' });
  }
  const key = req.headers['x-deploy-key'];
  if (!key || key !== DEPLOY_API_KEY) {
    return res.status(403).json({ error: 'DEPLOY_API_KEY 无效。' });
  }

  try {
    const current = readManifest();
    const webVersion = String(req.body?.webVersion || '').trim();
    const minNativeVersion = String(req.body?.minNativeVersion || current.minNativeVersion || '3.0.0').trim();
    const releaseNotes = String(req.body?.releaseNotes || '线上功能与体验优化').trim();
    let webBundleUrl = current.webBundleUrl || '';
    let webSha256 = current.webSha256 || '';

    if (req.file?.buffer) {
      if (!webVersion) return res.status(400).json({ error: '上传热更包时必须指定 webVersion。' });
      const cleanVer = webVersion.replace(/[^a-zA-Z0-9._-]/g, '');
      const bundlesDir = path.resolve(OTA_DIR, 'bundles');
      if (!fs.existsSync(bundlesDir)) fs.mkdirSync(bundlesDir, { recursive: true });
      const filename = `web-v${cleanVer}.zip`;
      fs.writeFileSync(path.resolve(bundlesDir, filename), req.file.buffer);
      webSha256 = createHash('sha256').update(req.file.buffer).digest('hex');
      webBundleUrl = `/ota/bundles/${filename}`;
    }

    const nextManifest = {
      webVersion: webVersion || current.webVersion,
      webBundleUrl,
      webSha256,
      minNativeVersion,
      apkUrl: req.body?.apkUrl !== undefined ? String(req.body.apkUrl) : (current.apkUrl || ''),
      releaseNotes,
      updatedAt: new Date().toISOString()
    };

    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2));
    res.json({ message: 'OTA 版本清单已更新', manifest: nextManifest });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
