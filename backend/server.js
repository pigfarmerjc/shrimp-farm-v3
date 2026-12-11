import express from 'express';
import compression from 'compression';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { ALLOWED_ORIGINS, IS_PRODUCTION, OTA_DIR, PORT, PUBLIC_DIR, UPLOADS_DIR } from './src/config.js';
import { getDb } from './src/db.js';
import authRoutes from './src/routes/auth.js';
import syncRoutes from './src/routes/sync.js';
import uploadRoutes from './src/routes/upload.js';
import weatherRoutes from './src/routes/weather.js';
import otaRoutes from './src/routes/ota.js';
import sewingRoutes from './src/routes/sewing.js';

const app = express();
app.disable('x-powered-by');
app.use(compression());

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || !IS_PRODUCTION || ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS origin not allowed: ${origin}`));
    }
  }
}));

app.use(express.json({ limit: '10mb' }));

app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '365d', immutable: true }));
app.use('/ota', express.static(OTA_DIR));

app.use('/api', authRoutes);
app.use('/api', syncRoutes);
app.use('/api', uploadRoutes);
app.use('/api', weatherRoutes);
app.use('/api', otaRoutes);
app.use('/api', sewingRoutes);

// Optional PubMed proxy for KnowledgeSheet
app.get('/api/literature/search', async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (!term) return res.json([]);
  try {
    const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
    const sRes = await fetch(`${base}/esearch.fcgi?db=pubmed&retmode=json&retmax=8&sort=relevance&term=${encodeURIComponent(term)}`, { signal: AbortSignal.timeout(7000) });
    const sData = await sRes.json();
    const ids = sData?.esearchresult?.idlist || [];
    if (ids.length === 0) return res.json([]);
    const sumRes = await fetch(`${base}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`, { signal: AbortSignal.timeout(7000) });
    const sumData = await sumRes.json();
    const result = sumData?.result || {};
    res.json(ids.map((id) => result[id]).filter(Boolean).map((s) => ({
      pmid: String(s.uid || ''),
      title: s.title || 'Untitled',
      source: s.fulljournalname || s.source || 'PubMed',
      pubdate: s.pubdate || '',
      url: `https://pubmed.ncbi.nlm.nih.gov/${s.uid}/`
    })));
  } catch {
    res.json([]);
  }
});

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      }
    }
  }));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/ota/')) return next();
    const indexPath = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexPath)) res.sendFile(indexPath);
    else res.status(404).send('Frontend build not found.');
  });
}

await getDb();
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Smart Shrimp Farm v3 running on http://0.0.0.0:${PORT}`);
});
