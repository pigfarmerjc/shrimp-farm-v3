import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

export const PORT = Number(process.env.PORT || 5000);
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const DEV_JWT_SECRET = 'dev-only-change-me-shrimp-v3-secret';
const DEV_REGISTRATION_KEY = 'ShrimpFarm2026';

export const JWT_SECRET = process.env.JWT_SECRET || DEV_JWT_SECRET;
export const REGISTRATION_KEY = process.env.REGISTRATION_KEY || DEV_REGISTRATION_KEY;
export const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || '';

const CAPACITOR_ORIGINS = [
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost'
];

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (IS_PRODUCTION && (!process.env.JWT_SECRET || !process.env.REGISTRATION_KEY)) {
  throw new Error('Production requires JWT_SECRET and REGISTRATION_KEY.');
}

export const ALLOWED_ORIGINS = Array.from(new Set([...configuredOrigins, ...CAPACITOR_ORIGINS]));

const defaultDataDir = path.resolve(backendRoot, 'data');
export const DATABASE_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.resolve(defaultDataDir, 'shrimp_v3.sqlite');

export const DATA_DIR = path.dirname(DATABASE_PATH);
export const UPLOADS_DIR = process.env.UPLOADS_PATH
  ? path.resolve(process.env.UPLOADS_PATH)
  : path.resolve(DATA_DIR, 'uploads');

export const OTA_DIR = process.env.OTA_DIR
  ? path.resolve(process.env.OTA_DIR)
  : path.resolve(DATA_DIR, 'ota');

export const PUBLIC_DIR = path.resolve(backendRoot, 'public');

[DATA_DIR, UPLOADS_DIR, OTA_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});
